import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { firstScreen, toHtml } from '../prototypes/crumb-render/render.mjs'

const here = (name) => fileURLToPath(new URL('../' + name, import.meta.url))
const read = (name) => readFileSync(here('prototypes/' + name), 'utf8')

// data.js is one assignment of a JSON value. The tests read it as text and do not run it.
const PREFIX = 'window.CRUMB_REVIEW = '
const bundle = JSON.parse(read('crumb-review/data.js').trimEnd().slice(PREFIX.length, -1))
const { review, reasons, graph, evidence } = bundle
const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12)
const stamp = {
  repo: graph.source.repo,
  base: graph.source.base,
  head: graph.source.head,
  reader: `${graph.reader.name} ${graph.reader.version}`,
  graphDigest: digest(JSON.stringify(graph)),
  reasonsDigest: digest(reasons),
  evidenceDigest: digest(JSON.stringify(evidence)),
  reviewDigest: digest(JSON.stringify(review)),
}
const input = { graph, reasons, evidence, review, stamp }
const view = firstScreen(input)
const html = toHtml(view)
// The page of the sample with some documents replaced.
const page = (change) => toHtml(firstScreen({ ...input, ...change }))

// The block of one case, from its id to its closing tag.
function block(id, made = html) {
  const start = made.indexOf(`<article id="case-${id}"`)
  assert.ok(start >= 0, `case ${id} has a block`)
  return made.slice(start, made.indexOf('</article>', start))
}
// One top section of the page, from its id to the next top section.
const SECTIONS = ['key', 'needs-a-look', 'threads', 'crusts', 'links', 'models', 'not-explained']
function section(id, made = html) {
  const ids = [...SECTIONS, 'limits']
  const next = ids[ids.indexOf(id) + 1]
  const start = made.indexOf(`<section id="${id}"`)
  assert.ok(start >= 0, `section ${id}`)
  return made.slice(start, next ? made.indexOf(`<section id="${next}"`) : undefined)
}

// The text of a part of the page, without tags, entities and the line breaks between blocks.
const ENTITY = { lt: '<', gt: '>', quot: '"', '#39': "'", '#61': '=', amp: '&' }
// Removing one tag can join the two halves of another, so the tags go until none is left.
function untagged(part) {
  let rest = part
  let before
  do {
    before = rest
    rest = rest.replace(/<[^>]+>/g, '')
  } while (rest !== before)
  return rest
}
const text = (part) =>
  untagged(part.replace(/\n/g, '')).replace(
    /&(lt|gt|quot|#39|#61|amp);/g,
    (_, name) => ENTITY[name],
  )
// A part without its folded parts, and the folded part that holds some words.
const FOLD = /<details[\s\S]*?<\/details>/g
const unfolded = (part) => part.replace(FOLD, '')
function folded(part, words) {
  const hit = (part.match(FOLD) || []).find((item) => text(item).includes(words))
  assert.ok(hit, `a folded part holds: ${words}`)
  return { open: /^<details[^>]* open/.test(hit) }
}
// The rows of conditions in a part: place, test and words.
const rows = (part) =>
  [
    ...part.matchAll(
      /<li(?: class="last")?><span class="mono">[^<]*<\/span> <code class="test">[\s\S]*?<\/li>/g,
    ),
  ].map((match) => text(match[0]))
// The part of one call site, from its place to the next call site.
function callSite(part, at) {
  const start = part.indexOf(`Called at <span class="mono">${at}</span>`)
  assert.ok(start >= 0, `call site ${at}`)
  const next = part.indexOf('Called at', start + 1)
  return part.slice(start, next < 0 ? part.indexOf('</details>', start) : next)
}
// The blocks that say why a list of conditions can be incomplete: heading and sentences.
const warnings = (part) =>
  [...part.matchAll(/<div class="unread"><h6>([^<]*)<\/h6>([\s\S]*?)<\/div>/g)].map((match) => ({
    heading: match[1],
    says: match[2].split('</p>').map(text).filter(Boolean),
  }))

const attempts = 'domains/graph/_task_attempts.py'
const startup = attempts + '::_finish_startup_failure'
const counted = attempts + '::_finish_counted_failure'
// A copy of the graph with one definition changed.
function graphWith(id, edit) {
  const copy = structuredClone(graph)
  edit(
    copy.defs.find((def) => def.id === id),
    copy,
  )
  return copy
}
const decisionAt = (def, line) => def.flow.decisions.find((item) => item.at[0] === line)
const caseOf = (made, id) => made.threads.flatMap((thread) => thread.cases).find((c) => c.id === id)
// The reasons with the mark of case nostart moved to a line that no condition decides.
const plain = reasons.replace('at startup 193', 'at startup 190')
const INCOMPLETE = 'The list of conditions can be incomplete.'
const WHY = {
  loop: 'The line is inside a for loop. The reader does not state how often the loop body runs.',
  handler:
    'The line is inside an except or else part of a try statement. The reader does not state that condition.',
  match: 'The line is inside a match statement. The reader does not read its patterns.',
  nested:
    'The line is inside a nested function, lambda or class. The reader does not state when it runs.',
  operand:
    'The line is one part of an and, an or or a comprehension. The reader does not state the condition of that part.',
  part: 'A conditional expression decides one part of this line. The line holds other code too, so the reader does not list that condition.',
  exit: 'An earlier return, raise, continue or break in a nested block can skip this line. The reader does not state that condition.',
}
// The sentence for a word of `unread` that the renderer does not know.
const UNKNOWN = 'The reader does not read every condition for this line.'

test('the view holds the threads, cases, risks, cover counts and crust names of the sample', () => {
  assert.deepEqual(
    view.threads.map((thread) => thread.steps.length),
    [13, 3, 3],
  )
  assert.equal(view.threads.flatMap((thread) => thread.cases).length, 9)
  assert.equal(view.risks.length, 2)
  const cover = Object.fromEntries(view.unexplained.counts.map((row) => [row.cover, row.count]))
  assert.equal(cover.thread, 16)
  assert.equal(cover.reach, 27)
  assert.equal(cover.test, 60)
  assert.equal(cover.none, 123)
  assert.equal(view.crusts.pastCrust.flatMap((group) => group.defs).length, 7)
})

test('the sections follow the locked order', () => {
  const ids = ['key', 'needs-a-look', 'thread-fail', 'thread-reclaim', 'thread-reset', 'crusts']
  const at = [...ids, 'links', 'models', 'not-explained', 'limits'].map((id) =>
    html.indexOf(`id="${id}"`),
  )
  assert.ok(at.every((index) => index > 0))
  assert.deepEqual(
    [...at].sort((a, b) => a - b),
    at,
  )
  const needs = html.slice(at[1], at[2])
  assert.ok(needs.includes('href="#case-unknown"') && needs.includes('href="#case-held"'))
  const thread = html.slice(at[2], at[3])
  assert.ok(thread.indexOf('<table') < thread.indexOf('<article'))
})

test('case retry shows the condition, the marked line and the lines that set the input', () => {
  const part = block('retry')
  assert.ok(text(part).includes('graph.release(request.node_id, request.owner_run_id)'))
  assert.ok(part.includes('<span class="row pin"><span class="ln">232</span>'))
  assert.deepEqual(rows(unfolded(part)), [`${attempts}:233 status is NodeStatus.PENDING holds`])
  assert.deepEqual(warnings(part), [])
  assert.ok(text(part).includes('status is set on lines 224-230'))
  assert.ok(part.includes('if count &lt; budget'))
  for (let n = 224; n <= 230; n += 1) {
    assert.ok(part.includes(`<span class="ln">${n}</span>`), `line ${n}`)
  }
})

test('case default shows two conditions that do not hold', () => {
  assert.deepEqual(rows(unfolded(block('default'))), [
    `${attempts}:233 status is NodeStatus.PENDING does not hold`,
    `${attempts}:235 status is NodeStatus.BLOCKED does not hold`,
  ])
})

test('case unknown names each earlier exit and shows the line as a condition', () => {
  const part = unfolded(block('unknown'))
  const found = rows(part)
  assert.equal(found.length, 6)
  assert.ok(found[0].endsWith(' does not hold, so the earlier raise was not taken'), found[0])
  for (const row of found.slice(1, 5)) {
    assert.ok(row.endsWith(' does not hold, so the earlier return was not taken'), row)
  }
  assert.ok(found[5].startsWith(`${attempts}:181 `), found[5])
  assert.ok(found[5].endsWith('this line is the condition'), found[5])
  assert.ok(part.includes('<li class="last"><span class="mono">' + attempts + ':181<'))
  const words = text(part)
  assert.ok(words.includes('The reader does not state whether the condition holds in this case.'))
  assert.ok(
    words.includes('The block that runs when the condition holds. Its last statement returns.182'),
  )
  assert.ok(!html.includes('these lines run') && !html.includes('earlier exit not taken'))
  // The row says what the test gives first. It has no colon and no second "not" before the test.
  assert.ok(!html.includes('was not taken:') && !html.includes('an earlier return'))
})

test('case nostart shows the condition and folds the call site', () => {
  const part = block('nostart')
  const found = rows(unfolded(part))
  assert.equal(found.length, 1)
  assert.ok(found[0].startsWith(`${attempts}:193 `), found[0])
  assert.ok(found[0].endsWith('this line is the condition'), found[0])
  assert.equal(folded(part, `Called at ${attempts}:272`).open, false)
})

test('the block of a condition says how it ends, and a condition without a block shows none', () => {
  const ends = {
    return: ' Its last statement returns.',
    raise: ' Its last statement raises.',
    continue: ' Its last statement continues the loop.',
    break: ' Its last statement leaves the loop.',
    none: '',
  }
  for (const [exit, words] of Object.entries(ends)) {
    const made = graphWith(startup, (def) => {
      decisionAt(def, 193).exit = exit === 'none' ? null : exit
    })
    const part = text(unfolded(block('nostart', page({ graph: made }))))
    assert.ok(part.includes(`The block that runs when the condition holds.${words}194`), exit)
  }
  // A conditional expression can have no line that holds only its first branch.
  const bare = graphWith(startup, (def) => {
    decisionAt(def, 193).yes = null
  })
  const part = text(unfolded(block('nostart', page({ graph: bare }))))
  assert.ok(!part.includes('The block that runs'))
  assert.ok(part.includes('this line is the condition'))
  assert.ok(part.includes('The reader does not state whether the condition holds in this case.'))
})

test('a condition after an exit in the other part names that exit and holds', () => {
  const made = graphWith(attempts + '::_failure_record', (def) => {
    Object.assign(decisionAt(def, 163), { exit: null, exitNo: 'continue' })
    decisionAt(def, 165).exit = 'break'
  })
  const found = rows(unfolded(block('unknown', page({ graph: made }))))
  assert.ok(found[0].endsWith(' holds, so the earlier continue was not taken'), found[0])
  assert.ok(!found[0].includes('does not hold'), found[0])
  assert.ok(found[1].endsWith(' does not hold, so the earlier break was not taken'), found[1])
  // An exit that the renderer does not know keeps the same form.
  const odd = structuredClone(view)
  caseOf(odd, 'unknown').marked[0].reader.conditions[0].exit = 'yield'
  const other = rows(unfolded(block('unknown', toHtml(odd))))
  assert.ok(other[0].endsWith(' does not hold, so the earlier exit was not taken'), other[0])
})

test('a line that no condition decides says what the reader looked for and opens the call sites', () => {
  const made = firstScreen({ ...input, reasons: plain })
  assert.deepEqual(caseOf(made, 'nostart').marked[0].reader.unread, [])
  const part = block('nostart', toHtml(made))
  assert.ok(part.includes('No <code>if</code>, <code>while</code> or conditional expression'))
  assert.ok(
    text(unfolded(part)).includes(
      'No if, while or conditional expression in the body of this definition decides this line.',
    ),
  )
  assert.deepEqual(warnings(part), [])
  assert.equal(folded(part, `Called at ${attempts}:272`).open, true)
})

test('a line in a loop keeps its conditions and says that the list can be incomplete', () => {
  const part = unfolded(block('reopen'))
  assert.deepEqual(warnings(part), [{ heading: INCOMPLETE, says: [WHY.loop] }])
  assert.equal(rows(part).length, 2)
  assert.ok(part.indexOf('class="unread"') < part.indexOf('class="conds"'))
  assert.ok(!text(part).includes('decides this line'))
  // The block stands out by a border and a heading, not by colour alone.
  assert.match(html, /\.unread\{[^}]*border:2px solid/)
})

test('each reason for an incomplete list has its sentence, in a fixed order', () => {
  const words = ['exit', 'part', 'operand', 'nested', 'match', 'handler', 'loop']
  const made = graphWith(startup, (def) => {
    def.flow.unread = words.map((why) => ({ at: [190, 190], why }))
  })
  const part = unfolded(block('nostart', page({ graph: made, reasons: plain })))
  assert.deepEqual(warnings(part), [
    {
      heading: INCOMPLETE,
      says: [WHY.loop, WHY.handler, WHY.match, WHY.nested, WHY.operand, WHY.part, WHY.exit],
    },
  ])
  assert.ok(!text(part).includes('decides this line'))
  assert.ok(text(part).includes('The reader lists no condition for this line.'))
})

test('a reason that the renderer does not know still gets a sentence', () => {
  const odd = structuredClone(firstScreen({ ...input, reasons: plain }))
  const reader = caseOf(odd, 'nostart').marked[0].reader
  const shown = () => unfolded(block('nostart', toHtml(odd)))
  reader.unread = ['later']
  assert.deepEqual(warnings(shown()), [{ heading: INCOMPLETE, says: [UNKNOWN] }])
  assert.ok(!text(shown()).includes('decides this line'))
  assert.ok(text(shown()).includes('The reader lists no condition for this line.'))
  // A known word keeps its sentence. A key that each object inherits is not a known word.
  reader.unread = ['loop', 'constructor', 'later']
  assert.deepEqual(warnings(shown()), [{ heading: INCOMPLETE, says: [WHY.loop, UNKNOWN] }])
  // The same rule holds for a call site.
  reader.unread = []
  reader.calls[0].unread = ['later']
  const site = callSite(block('nostart', toHtml(odd)), `${attempts}:272`)
  assert.deepEqual(warnings(site), [{ heading: INCOMPLETE, says: [UNKNOWN] }])
})

test('a call site follows the same two rules', () => {
  const held = block('held')
  const nested = callSite(held, 'domains/graph/_status.py:259')
  assert.deepEqual(warnings(nested), [{ heading: INCOMPLETE, says: [WHY.nested] }])
  assert.deepEqual(rows(nested), [])
  assert.ok(!text(nested).includes('decides this call'))
  assert.ok(text(nested).includes('The reader lists no condition for this call.'))
  const listed = callSite(held, 'domains/graph/_status_reclaim.py:44')
  assert.deepEqual(warnings(listed), [{ heading: INCOMPLETE, says: [WHY.nested] }])
  assert.equal(rows(listed).length, 3)
  const free = callSite(block('unknown'), `${attempts}:261`)
  assert.deepEqual(warnings(free), [])
  assert.ok(
    text(free).includes(
      'No if, while or conditional expression in the body of the calling definition decides this call.',
    ),
  )
  assert.ok(!html.includes('in this definition decides') && !html.includes('in the calling def'))
})

// The call sites that a part lists below the count: the text of each list item.
function unlisted(part) {
  const start = part.indexOf('Call sites for which Crumb holds no conditions')
  assert.ok(start >= 0, 'the part counts call sites')
  const list = part.slice(start, part.indexOf('</ul>', start))
  return [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) => match[1])
}

test('the page counts and lists each call site for which Crumb holds no conditions', () => {
  const status = 'domains/graph/_status.py'
  const mono = (at) => `<span class="mono">${at}</span>`
  // Two callers that the change did not touch.
  const reopen = block('reopen')
  assert.ok(text(reopen).includes('Call sites for which Crumb holds no conditions: 2.'))
  assert.deepEqual(unlisted(reopen), [
    `${mono(status + ':147')} in <b>set_todo_status</b>`,
    `${mono(status + ':169')} in <b>set_subtree_status</b>`,
  ])
  assert.ok(reopen.includes('holds no conditions: 2.</p>\n<ul class="plain"><li>'))
  // A caller that the reader matched by name carries the label. Its name is escaped.
  const named = graphWith(status + '::_apply_subtree_status', (def) => {
    Object.assign(def.callers[1], { conf: 'name', qual: 'a<b' })
  })
  assert.deepEqual(unlisted(block('reopen', page({ graph: named }))), [
    `${mono(status + ':147')} in <b>set_todo_status</b>`,
    `${mono(status + ':169')} in <b>a&lt;b</b> <span class="label label-name">Name match</span>`,
  ])
  // A caller that the change touched, but that has no flow.
  const bare = graphWith(attempts + '::_finish_failure', (def) => {
    delete def.flow
  })
  const retry = block('retry', page({ graph: bare }))
  assert.ok(text(retry).includes('Call sites for which Crumb holds no conditions: 1.'))
  assert.deepEqual(unlisted(retry), [`${mono(attempts + ':273')} in <b>_finish_failure</b>`])
  assert.ok(!text(retry).includes('Called at'))
  assert.ok(!text(block('retry')).includes('Call sites for which'))
  const alone = graphWith(counted, (def) => {
    def.callers = []
  })
  assert.ok(
    text(block('retry', page({ graph: alone }))).includes(
      'Crumb names no call site of this definition.',
    ),
  )
  assert.ok(!html.includes('The graph holds no') && !html.includes('The graph names no'))
})

test('a step that the change did not touch has no conditions and no text', () => {
  const other = reasons.replace('at count 232', 'at claim 140')
  assert.notEqual(other, reasons)
  const part = text(block('retry', page({ reasons: other })))
  assert.ok(part.includes('The reader has no conditions for this definition.'))
  assert.ok(part.includes('140text not held'))
})

test('a case that marks no line says so in the code column and in the table', () => {
  const bare = reasons.replace(
    '  at count 236 "The budget is 1, so the graph writes failed."\n',
    '',
  )
  assert.notEqual(bare, reasons)
  const made = page({ reasons: bare })
  assert.ok(
    text(block('default', made)).includes(
      'What the code tests From the codeThe case marks no line, so there are no conditions to show.',
    ),
  )
  const start = made.indexOf('<a href="#case-default">', made.indexOf('<table'))
  const cells = made.slice(start, made.indexOf('</tr>', start)).split('</td>').map(text)
  assert.equal(cells[4], 'none')
})

test('a public name lists its changed members, and says so when only they changed', () => {
  const names = view.crusts.surface.flatMap((group) => group.names)
  const item = (name, made = html) =>
    made.match(new RegExp(`<li><b>${name}</b>[\\s\\S]*?(?=<li><b>|<h[34]>)`))[0]
  for (const [name, member] of [
    ['RunLoop', 'RunLoop.state'],
    ['ExecutionGroupStore', 'ExecutionGroupStore.finish_task'],
  ]) {
    const entry = names.find((found) => found.name === name)
    assert.equal(entry.state, 'same')
    assert.deepEqual(entry.chip, { state: 'body', mark: '~', words: 'members changed' })
    const def = graph.defs.find((found) => found.qual === member)
    assert.deepEqual(
      entry.members.map((found) => [found.name, found.state]),
      [[member, def.change]],
    )
    const part = item(name)
    assert.ok(
      part.includes('<span class="chg chg-body"><b aria-hidden="true">~</b> members changed'),
    )
    assert.ok(!text(part).includes('not changed'), name)
    assert.ok(
      part.includes(`<span class="mono">${member}</span> <span class="chg chg-${def.change}">`),
    )
  }
  // A layout change of the name itself does not hide the body changes of its members.
  const loud = '<span class="chg chg-body"><b aria-hidden="true">~</b> members changed</span>'
  const calm = '<span class="chg chg-same"><b aria-hidden="true">&#61;</b> members changed</span>'
  const executor = names.find((found) => found.name === 'Executor')
  assert.equal(executor.state, 'layout')
  assert.deepEqual(executor.chip, { state: 'body', mark: '~', words: 'members changed' })
  assert.deepEqual(
    executor.members.map((found) => found.state),
    ['body', 'body', 'body'],
  )
  assert.ok(item('Executor').includes(`</span> ${loud}`))
  assert.ok(!text(item('Executor')).includes('layout only'))
  assert.equal(count(item('Executor'), '<li><span class="mono">Executor.'), 3)
  // A name with a change of its own text keeps its own state.
  const own = names.find((found) => found.name === 'MikadoGraph')
  assert.deepEqual([own.state, own.members.length, own.chip.words], ['body', 1, 'body changed'])

  // A name with no changed member keeps its own state. A member that the graph lacks shows its id.
  const members = (name) => graph.surface.find((found) => found.name === name).members
  const made = graphWith(members('Executor')[1], (def, copy) => {
    const entry = { node: 'graph', state: 'same', def: null, where: 'x.py' }
    copy.surface.push({ ...entry, name: 'Quiet', members: [] })
    copy.surface.push({ ...entry, name: 'Plain', state: 'layout', members: [] })
    copy.surface.push({ ...entry, name: 'Odd', members: ['x.py::Odd.gone'] })
    // Each member of these two names has a comment change or a layout change only.
    def.change = 'doc'
    copy.defs.find((found) => found.id === members('RunLoop')[0]).change = 'layout'
    copy.surface.push({ ...entry, name: 'Calm', state: 'doc', members: [def.id] })
  })
  const other = page({ graph: made })
  assert.ok(text(item('Quiet', other)).endsWith('= not changed'))
  assert.ok(!item('Quiet', other).includes('Public members'))
  assert.ok(text(item('Plain', other)).endsWith('· layout only'))
  assert.ok(
    text(item('Odd', other)).endsWith('members changedPublic members that changed:x.py::Odd.gone'),
  )
  // The chip has the style of a body change only when a member has more than a minor change.
  for (const name of ['Odd', 'Calm', 'RunLoop']) {
    assert.ok(item(name, other).includes(`</span> ${calm}`), name)
    assert.ok(!item(name, other).includes('chg-body'), name)
  }
  assert.ok(text(item('Calm', other)).endsWith('Executor.fail · comment only'))
  assert.ok(!text(item('Calm', other)).includes('· comment onlyPublic members'))
  // Two members of Executor still have a changed body.
  assert.ok(item('Executor', other).includes(`</span> ${loud}`))
})
const count = (part, words) => part.split(words).length - 1

test('a case id that is an inherited key of the review record gets no risk', () => {
  for (const id of ['constructor', 'toString', '__proto__']) {
    const made = firstScreen({
      ...input,
      reasons: reasons.replace('case default fail', `case ${id} fail`),
    })
    assert.equal(caseOf(made, id).risk, null, id)
    assert.ok(!block(id, toHtml(made)).includes('Needs a look.'), id)
  }
  assert.equal(caseOf(view, 'unknown').risk, review.risks.unknown)
  assert.ok(block('unknown').includes('Needs a look.'))
})

test('an id that names two cases or two threads stops the renderer', () => {
  const errors = (change) => {
    let found = null
    assert.throws(
      () => firstScreen({ ...input, ...change }),
      (error) => (found = error.errors) && error instanceof Error,
    )
    return found
  }
  const cases = reasons.replace('case default fail', 'case retry fail')
  assert.deepEqual(errors({ reasons: cases }), ['The id retry names 2 cases.'])
  const step = 'domains/dispatch/lifecycle.py::dispatch_node_sync'
  const threads = `${reasons}\nthread fail "Again"\n  step again ${step} "Again."\n`
  assert.deepEqual(errors({ reasons: threads }), ['The id fail names 2 threads.'])
  const both = threads.replace('case default fail', 'case retry fail')
  assert.deepEqual(errors({ reasons: both }), [
    'The id fail names 2 threads.',
    'The id retry names 2 cases.',
  ])
})

test('evidence from another revision stops the renderer', () => {
  const other = '0'.repeat(40)
  assert.equal(evidence.head, graph.source.head)
  assert.throws(
    () => firstScreen({ ...input, evidence: { ...evidence, head: other } }),
    (error) =>
      error.errors.length === 1 &&
      error.errors[0].includes(other) &&
      error.errors[0].includes(graph.source.head),
  )
  // Evidence that names no revision is accepted.
  assert.equal(page({ evidence: { bodies: evidence.bodies } }), html)
})

test('the stamp shows the short revisions and each digest that it holds', () => {
  const head = (made) => made.slice(made.indexOf('<header>'), made.indexOf('id="key"'))
  for (const part of [
    graph.source.base.slice(0, 8),
    graph.source.head.slice(0, 8),
    `Graph digest</dt><dd class="mono">${stamp.graphDigest}<`,
    `Reasons digest</dt><dd class="mono">${stamp.reasonsDigest}<`,
    `Evidence digest</dt><dd class="mono">${stamp.evidenceDigest}<`,
    `Review digest</dt><dd class="mono">${stamp.reviewDigest}<`,
    'This page does not change when the code changes.',
    'Each digest is the first 12 characters of the SHA-256 of one document. ' +
      'Line numbers are those of the head revision.</p>\n</header>',
  ]) {
    assert.ok(head(html).includes(part), part)
  }
  assert.ok(!head(html).includes(graph.source.head))
  assert.equal(
    new Set(Object.values(stamp).filter((value) => /^[0-9a-f]{12}$/.test(value))).size,
    4,
  )
  const { evidenceDigest, reviewDigest, ...short } = stamp
  const old = head(page({ stamp: short }))
  assert.ok(old.includes('Reasons digest') && !old.includes('Evidence digest'))
  assert.ok(!old.includes('Review digest') && !old.includes(evidenceDigest + reviewDigest))
})

test('each section with statements carries a label, and the header and the limits carry none', () => {
  const needs = section('needs-a-look')
  assert.ok(needs.includes('<span class="label label-person">Written by a person</span>'))
  assert.ok(needs.indexOf('class="label') < needs.indexOf('<ul'))
  for (const id of SECTIONS) assert.ok(section(id).includes('class="label'), id)
  assert.ok(!section('limits').includes('class="label'))
  assert.ok(!html.slice(html.indexOf('<header>'), html.indexOf('<main>')).includes('class="label'))
  const key = section('key')
  assert.ok(!key.slice(key.indexOf('<h3>Words</h3>')).includes('class="label'))
  // The README names the parts that carry no label.
  assert.ok(
    read('crumb-render/README.md').includes(
      'These parts carry no label: the header totals, the stamp, the words of the key and the limits.',
    ),
  )
})

test('each block ends a line, no line is long and no code block holds a line break', () => {
  const lines = html.split('\n')
  const longest = Math.max(...lines.map((line) => line.length))
  assert.ok(longest <= 4000, `the longest line has ${longest} characters`)
  const blocks = [
    'section',
    'article',
    'li',
    'tr',
    'p',
    'details',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
  ]
  for (const tag of blocks) {
    const after = html.split(`</${tag}>`).slice(1)
    assert.ok(after.length > 0, tag)
    assert.ok(
      after.every((rest) => rest.startsWith('\n')),
      tag,
    )
  }
  // A source line that holds the text of a closing tag gets no line break.
  const bodies = structuredClone(evidence.bodies)
  bodies[counted].text[232 - bodies[counted].line] = 'x = "</p></li></section>"'
  const hostile = page({ evidence: { ...evidence, bodies } })
  assert.ok(text(block('retry', hostile)).includes('232x = "</p></li></section>"'))
  for (const made of [html, hostile]) {
    const code = made.match(/<pre[\s\S]*?<\/pre>/g)
    assert.ok(code.length >= 20)
    assert.ok(code.every((pre) => !pre.includes('\n')))
  }
  assert.equal(hostile.split('\n').length, lines.length)
})

test('the step list shows the short name of each step and says how a mark names a step', () => {
  const part = section('threads')
  const fail = part.slice(part.indexOf('id="thread-fail"'), part.indexOf('id="thread-reclaim"'))
  const list = fail.slice(fail.indexOf('<ol class="steps">'), fail.indexOf('</ol>'))
  const steps = [
    ...list.matchAll(/<li><code>([^<]*)<\/code> <span class="mono">[^<]*<\/span> <b>([^<]*)<\/b>/g),
  ].map((match) => [match[1], match[2]])
  assert.deepEqual(
    steps.map(([id]) => id),
    'claim run open row confirm finish settle ask tx check startup count free'.split(' '),
  )
  assert.deepEqual(steps[10], ['startup', '_finish_startup_failure'])
  assert.deepEqual(steps[11], ['count', '_finish_counted_failure'])
  const note =
    '<p>The steps are in the order that the person wrote. A case can skip a step. ' +
    'A mark names a step by its short name.</p>'
  assert.equal(count(part, note), 3)
  assert.ok(fail.indexOf(note) > 0 && fail.indexOf(note) < fail.indexOf('<ol class="steps">'))
  // Each step that a mark of a case names is in the step list of its thread.
  for (const thread of view.threads) {
    const ids = thread.steps.map((step) => step.id)
    const named = thread.cases.flatMap((item) => item.places.map((at) => at.step))
    assert.ok(named.length > 0 && named.every((id) => ids.includes(id)), thread.id)
  }
  const odd = structuredClone(view)
  odd.threads[0].steps[0].id = 'a<b'
  assert.ok(toHtml(odd).includes('<li><code>a&lt;b</code> '))

  // The table of cases shows the short name of a marked step in the same element.
  const marked = (id, made) => {
    const start = made.indexOf(`<a href="#case-${id}">`, made.indexOf('<table'))
    return made.slice(start, made.indexOf('</tr>', start)).split('</td>')[4]
  }
  const at = (line) => `<span class="mono">${attempts}:${line}</span>`
  assert.equal(marked('retry', html), `<td><code>count</code> ${at(232)}`)
  assert.equal(marked('unknown', html), `<td><code>check</code> ${at(181)}`)
  const two = structuredClone(view)
  caseOf(two, 'retry').places = [
    { step: 'a<b', path: attempts, line: 1 },
    { step: 'c', path: attempts, line: 2 },
  ]
  assert.equal(
    marked('retry', toHtml(two)),
    `<td><code>a&lt;b</code> ${at(1)}<br><code>c</code> ${at(2)}`,
  )
})

test('the results of a case say that they are before and after the change', () => {
  const part = section('threads')
  const head = '<th scope="col">Before the change</th><th scope="col">After the change</th>'
  assert.equal(count(part, head), 3)
  assert.equal(count(part, '<p><b>Before the change:</b> '), 9)
  assert.equal(count(part, '<p><b>After the change:</b> '), 9)
  assert.ok(!/>(Before|After)[:<]/.test(html))
  assert.ok(text(block('default')).includes('Before the change: failed.'))
})

test('the key explains the words of the page with one sentence each', () => {
  const key = section('key')
  assert.ok(key.indexOf('<h3>Words</h3>') > key.indexOf('class="label label-person"'))
  const found = [
    ...key.slice(key.indexOf('<h3>Words</h3>')).matchAll(/<li><b>([^<]*)<\/b>: ([^<]*)<\/li>/g),
  ].map((match) => [match[1], match[2]])
  assert.deepEqual(found, [
    ['slice', 'A group of files with one purpose.'],
    ['crust', 'A file of a slice that exports the public names of the slice.'],
    ['thread', 'One path through the code, step by step, that a person wrote.'],
    ['case', 'One situation on a thread, with the line that the person says decides it.'],
    ['mark', 'What a person states about one step of a case.'],
    [
      'the rules',
      'The checks of the Crumb language: a named step, line and test must exist in the code.',
    ],
    ['Crumb', 'The tool that made this page.'],
  ])
  for (const [word, says] of found) {
    assert.ok(says.endsWith('.') && !says.slice(0, -1).includes('. '), word)
  }
})

test('the definitions that code outside their slice calls stand by slice, under three notes', () => {
  assert.deepEqual(
    view.crusts.pastCrust.map((group) => [group.slice, group.defs.length]),
    [
      ['graph', 6],
      ['loop', 1],
    ],
  )
  const heading = 'Called from outside its slice, but not exported'
  const past = (made) => {
    const part = section('crusts', made)
    return part.slice(part.indexOf(heading))
  }
  const part = past(html)
  assert.ok(part.startsWith(heading + '</h3>'))
  const notes = [
    'A call from outside the slice to a definition that no crust exports. ' +
      'An entry with the label Name match rests on name matches only.',
    "This is not the same as 'Past a crust' in the table of links, " +
      'which counts imports of a private module.',
    'The list holds changed definitions only. ' +
      'It can miss a method whose name two definitions share.',
  ]
  const says = notes.join('')
  assert.ok(text(part).startsWith(heading + says + 'graph'))
  const paragraphs = notes.map((note) => `<p>${note.replaceAll("'", '&#39;')}</p>\n`)
  assert.ok(part.includes(`</h3>\n${paragraphs.join('')}<h4>`))
  assert.ok(!section('crusts').includes('another slice'))
  // A caller can be in a node that is not a slice.
  const kind = (name) => graph.nodes.find((node) => node.name === name).kind
  const release = view.crusts.pastCrust[0].defs.find(
    (def) => def.name === 'TaskAttemptFacade.finish_release',
  )
  assert.deepEqual(release.from.map(kind), ['spine'])
  assert.deepEqual(
    [...part.matchAll(/<h4>([^<]*)<\/h4>/g)].map((match) => match[1]),
    ['graph', 'loop'],
  )
  const loop = part.slice(part.indexOf('<h4>loop</h4>'))
  assert.equal(count(part.slice(0, part.indexOf('<h4>loop</h4>')), '<li><b>'), 6)
  assert.equal(count(loop, '<li><b>'), 1)
  assert.ok(loop.includes('<li><b>ProtectionContext</b>'))
  assert.ok(text(loop).includes('Used by adapters.'))
  // The label of an entry says how the reader found its callers outside the slice.
  const [facade, context] = [view.crusts.pastCrust[0].defs[0], view.crusts.pastCrust[1].defs[0]]
  assert.deepEqual([facade.nameOnly, context.nameOnly], [true, false])
  assert.equal(count(part.slice(0, part.indexOf('<h4>loop</h4>')), 'label-name'), 6)
  assert.deepEqual([count(loop, 'label-name'), count(loop, 'label-code')], [0, 1])
  // The three notes stay when no definition is in the list.
  const open = graphWith(startup, (def, copy) => {
    for (const other of copy.defs) other.public = true
  })
  assert.equal(text(past(page({ graph: open }))), heading + says + 'No definition.')
})

test('the header counts the changed definitions and those in tests', () => {
  const head = (made) => text(made.slice(made.indexOf('<header>'), made.indexOf('</header>')))
  const inTests = graph.defs.filter((def) => def.test).length
  assert.deepEqual([graph.defs.length, inTests], [612, 369])
  assert.ok(head(html).includes(', 612 changed definitions, 369 of them in tests.'))
  // The table of the section "Not explained" counts the other definitions.
  const others = view.unexplained.counts.reduce((sum, row) => sum + row.count, 0)
  assert.equal(others, 612 - 369)
  const more = graphWith(startup, (def, copy) => {
    const extra = structuredClone(copy.defs.find((found) => found.test))
    copy.defs.push({ ...extra, id: 'tests/extra.py::extra', qual: 'extra' })
  })
  assert.ok(head(page({ graph: more })).includes('613 changed definitions, 370 of them in tests.'))
})

test('the models leave out the test group and do not call the fields of a moved model added', () => {
  const lists = (def) => def.fields && Object.values(def.fields).some((list) => list.length)
  const withFields = graph.defs.filter(lists)
  assert.equal(withFields.filter((def) => def.test).length, 7)
  assert.equal(view.models.length, withFields.length - 7)
  const part = section('models')
  assert.ok(text(part).includes('From the code Changed definitions outside the test group.'))
  assert.equal(count(part, '<li><b>'), view.models.length)
  for (const name of ['_Fixture', '_Pause', '_SyncRequest', '_Git', '_Sessions']) {
    assert.ok(!part.includes(`<b>${name}</b>`), name)
  }
  const item = (name) => part.match(new RegExp(`<li><b>${name}</b>[\\s\\S]*?(?=<li><b>|$)`))[0]
  const note = 'The reader does not compare the fields of a moved definition with its old place.'
  for (const [name, fields] of [
    ['AsyncRunRequest', 11],
    ['AsyncWorkerContext', 7],
  ]) {
    const moved = item(name)
    assert.ok(moved.includes('class="chg chg-moved"'), name)
    assert.ok(moved.includes('<li>Fields: <code>') && !moved.includes('Added:'), name)
    assert.equal(count(moved, '<code>'), fields, name)
    assert.ok(text(moved).endsWith(note), name)
  }
  assert.equal(count(part, note), 2)
  const added = item('AttemptRef')
  assert.ok(added.includes('<li>Added: <code>') && !added.includes('Fields:'))
  // Only the test group has fields.
  const bare = graphWith(startup, (def, copy) => {
    for (const other of copy.defs) if (!other.test) delete other.fields
  })
  assert.equal(
    text(section('models', page({ graph: bare }))),
    'ModelsFrom the code Changed definitions outside the test group.Crumb lists no field for these definitions.',
  )
})

test('the limits name what the conditions and the call lists leave out', () => {
  const part = text(section('limits'))
  for (const words of [
    'Crumb did not run the code or the tests.',
    'A name match is not a recorded call.',
    'The reader matches a call such as x.name() by name only when one definition has that name. A method whose name two definitions share is missing from the call lists.',
    'The conditions come from the syntax of one definition and one call site. A value that comes through a call or from SQL text is not followed.',
    'An exception that an earlier line raises is not shown as a condition.',
    'The reader writes each condition again from the syntax, so its quotes and spacing can differ from the source line.',
    'This page does not show egress points or outputs that must be recorded again.',
    'No person has tested whether this page helps a reviewer.',
  ]) {
    assert.ok(part.includes(words), words)
  }
  assert.equal(view.limits.length, 8)
})

test('the same input gives the same page, with no script and no outside file', () => {
  assert.equal(toHtml(firstScreen(input)), html)
  assert.ok(!html.includes('<script'))
  assert.ok(!html.includes('src='))
  assert.ok(!html.includes('<link'))
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1])
  assert.ok(hrefs.length >= 20)
  assert.equal(view.header.url, 'https://github.com/paulnsorensen/milknado/pull/532')
  for (const href of hrefs) {
    if (href.startsWith('#')) assert.ok(html.includes(`id="${href.slice(1)}"`), href)
    else assert.equal(href, view.header.url)
  }
  assert.ok(html.includes('lang="en"') && html.includes('name="viewport"'))
  assert.ok(Buffer.byteLength(html) < 400000)
})

test('text from the documents is escaped', () => {
  const risky = reasons.replace('Dispatch claims the node for one run.', 'A <b>& claim')
  assert.notEqual(risky, reasons)
  const made = page({ reasons: risky })
  assert.ok(made.includes('A &lt;b&gt;&amp; claim'))
  assert.ok(!made.includes('A <b>'))
  const title = page({ review: { ...review, title: '<i>t</i>' } })
  assert.ok(title.includes('&lt;i&gt;t&lt;/i&gt;') && !title.includes('<i>'))

  // Source text with an element that loads a file stays text. The publisher would refuse it.
  const bodies = structuredClone(evidence.bodies)
  bodies[counted].text[232 - bodies[counted].line] = '<script src="x.js"></script>'
  const hostile = page({ evidence: { ...evidence, bodies } })
  assert.ok(!hostile.includes('<script') && !hostile.includes('src='))
  assert.ok(text(block('retry', hostile)).includes('<script src="x.js"></script>'))

  // The name of a changed member comes from the graph, so it is escaped too.
  const named = graphWith('domains/execution/run_loop/__init__.py::RunLoop.state', (def) => {
    def.qual = 'RunLoop.<b>state'
  })
  const member = page({ graph: named })
  assert.ok(member.includes('RunLoop.&lt;b&gt;state') && !member.includes('RunLoop.<b>'))
})

test('the pull request link cannot leave its attribute and needs an https address', () => {
  const links = (made) => [...made.matchAll(/href="([^"]*)"/g)].map((match) => match[1])
  const url = 'https://example.com/a"onclick="x'
  const quoted = page({ review: { ...review, url } })
  assert.ok(quoted.includes('href="https://example.com/a&quot;onclick&#61;&quot;x/pull/532"'))
  assert.ok(!quoted.includes('onclick='))
  for (const other of ['javascript:alert(1)', 'http://example.com/a', '']) {
    assert.ok(
      links(page({ review: { ...review, url: other } })).every((href) => href.startsWith('#')),
      other,
    )
  }
})

function scratch() {
  return mkdtempSync(join(tmpdir(), 'crumb-render-'))
}
const command = here('prototypes/crumb-review/first-screen.mjs')
// Run the command on some text of a data file. An older page is in the place of the output.
function runCommand(dir, data) {
  const file = join(dir, 'data.js')
  const out = join(dir, 'out.html')
  writeFileSync(file, data)
  writeFileSync(out, 'an older page')
  return { file, out, ...spawnSync('node', [command, file, out], { encoding: 'utf8' }) }
}

test('reasons that do not match the graph stop the renderer and the command', () => {
  const broken = reasons.replace('::_finish_counted_failure "', '::_no_such_function "')
  assert.notEqual(broken, reasons)
  assert.throws(() => firstScreen({ ...input, reasons: broken }), /_no_such_function/)
  const dir = scratch()
  try {
    const run = runCommand(dir, PREFIX + JSON.stringify({ ...bundle, reasons: broken }) + ';\n')
    assert.equal(run.status, 1)
    assert.ok(run.stderr.includes('_no_such_function'))
    assert.ok(!existsSync(run.out), 'the older page is removed')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command reads the data file as text and refuses a file of another shape', () => {
  const dir = scratch()
  try {
    const json = JSON.stringify(bundle)
    for (const [name, data] of [
      ['code that gives the bundle', `${PREFIX}(${json});\n`],
      ['another value', `${PREFIX}{"graph": {}};\n`],
      ['no assignment', json],
      ['no final semicolon', PREFIX + json],
    ]) {
      const run = runCommand(dir, data)
      assert.equal(run.status, 1, name)
      assert.equal(run.stderr, `error: ${run.file} is not a Crumb review bundle.\n`, name)
      assert.ok(!existsSync(run.out), name)
    }
    // Evidence from another revision is a fault of the documents, so it gives one line.
    const stale = { ...bundle, evidence: { ...evidence, head: '0'.repeat(40) } }
    const run = runCommand(dir, PREFIX + JSON.stringify(stale) + ';\n')
    assert.equal(run.status, 1)
    assert.match(run.stderr, /^error: The evidence is from revision 0{40}, but .*\n$/)
    assert.ok(!existsSync(run.out))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command writes the page that the renderer returns', () => {
  const dir = scratch()
  try {
    const out = join(dir, 'first-screen.html')
    const run = spawnSync('node', [command, here('prototypes/crumb-review/data.js'), out], {
      encoding: 'utf8',
    })
    assert.equal(run.status, 0, run.stderr)
    assert.equal(readFileSync(out, 'utf8'), html)
    assert.ok(statSync(out).size < 400000)
    assert.ok(run.stdout.includes(`evidence ${stamp.evidenceDigest}, review ${stamp.reviewDigest}`))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  // The README joins the two commands, so that a failed run publishes nothing.
  assert.match(read('crumb-review/README.md'), /first-screen\.mjs data\.js \S+ &&\n/)
})

test('the renderer stays pure', () => {
  const code = read('crumb-render/render.mjs')
  for (const word of [
    /\bwindow\b/,
    /\bdocument\.\w/,
    /localStorage/,
    /fetch\(/,
    /XMLHttpRequest/,
    /node:/,
    /\bDate\b/,
    /Math\.random/,
    /crumb-review/,
  ]) {
    assert.ok(!word.test(code), String(word))
  }
  const imports = [...code.matchAll(/^import .* from '([^']+)'/gm)].map((match) => match[1])
  assert.deepEqual(imports, ['../crumb-language/crumb.js'])
})

// The link between the renderer and the publisher. tests/crumb-publish.test.mjs tests the publisher.
test('the publisher accepts the page of the sample in a dry run and sends nothing', () => {
  const dir = scratch()
  try {
    const gh = join(dir, 'gh')
    writeFileSync(gh, '#!/bin/sh\necho "gh was called" >&2\nexit 1\n')
    chmodSync(gh, 0o755)
    const file = join(dir, 'first-screen.html')
    writeFileSync(file, html)
    const run = spawnSync(
      'bash',
      [here('prototypes/crumb-publish/publish.sh'), '--dry-run', file, 'o/r', '7', 'crumb'],
      { encoding: 'utf8', env: { PATH: `${dir}:/usr/bin:/bin` } },
    )
    assert.equal(run.status, 0, run.stderr)
    assert.ok(!run.stderr.includes('gh was called'))
    assert.ok(run.stdout.includes('repos/o/r/pulls/7/artifacts/crumb'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
