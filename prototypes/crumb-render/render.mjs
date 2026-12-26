// Crumb renderer. It turns a graph document, the reasons, the evidence and the review record into
// the first screen of a review: one static HTML page. It takes documents and returns text.
// It reads no file, calls no network and draws with no script. README.md states the limits.
import Crumb from '../crumb-language/crumb.js'

const LABEL = {
  code: 'From the code',
  name: 'Name match',
  person: 'Written by a person',
}

const KEY = [
  {
    kind: 'code',
    says: 'The reader took it from the syntax of the two revisions of the code.',
  },
  {
    kind: 'name',
    says: 'A name appears in the source. It is not a recorded call.',
  },
  {
    kind: 'person',
    says:
      'A person wrote it. The rules check that the named step, line and test exist. ' +
      'They do not check that the sentence is true.',
  },
]

// The words of the page that the key explains. Each sentence follows the specification.
const WORDS = [
  { word: 'slice', says: 'A group of files with one purpose.' },
  { word: 'crust', says: 'A file of a slice that exports the public names of the slice.' },
  { word: 'thread', says: 'One path through the code, step by step, that a person wrote.' },
  {
    word: 'case',
    says: 'One situation on a thread, with the line that the person says decides it.',
  },
  { word: 'mark', says: 'What a person states about one step of a case.' },
  {
    word: 'the rules',
    says: 'The checks of the Crumb language: a named step, line and test must exist in the code.',
  },
  { word: 'Crumb', says: 'The tool that made this page.' },
]

const STEPS_NOTE =
  'The steps are in the order that the person wrote. A case can skip a step. ' +
  'A mark names a step by its short name.'

const PAST_CRUST = [
  'A call from outside the slice to a definition that no crust exports. ' +
    'An entry with the label Name match rests on name matches only.',
  "This is not the same as 'Past a crust' in the table of links, " +
    'which counts imports of a private module.',
  'The list holds changed definitions only. ' +
    'It can miss a method whose name two definitions share.',
]

const MOVED_FIELDS =
  'The reader does not compare the fields of a moved definition with its old place.'

const LIMITS = [
  'Crumb did not run the code or the tests.',
  'A name match is not a recorded call.',
  'The reader matches a call such as x.name() by name only when one definition has that name. ' +
    'A method whose name two definitions share is missing from the call lists.',
  'The conditions come from the syntax of one definition and one call site. ' +
    'A value that comes through a call or from SQL text is not followed.',
  'An exception that an earlier line raises is not shown as a condition.',
  'The reader writes each condition again from the syntax, ' +
    'so its quotes and spacing can differ from the source line.',
  'This page does not show egress points or outputs that must be recorded again.',
  'No person has tested whether this page helps a reviewer.',
]

const STAMP_NOTE =
  'This page does not change when the code changes. ' +
  'Compare the stamp with the head of the pull request. ' +
  'Each digest is the first 12 characters of the SHA-256 of one document. ' +
  'Line numbers are those of the head revision.'

// The change states of a name whose own text has no change of substance.
const QUIET = new Set(['same', 'doc', 'layout'])

// ---------------------------------------------------------------- the view
// An error that stops the page. Its `errors` field holds one sentence for each fault.
function stop(title, errors) {
  const error = new Error(title + '\n' + errors.join('\n'))
  error.errors = errors
  throw error
}

// One sentence for each id that names more than one thread or more than one case.
function repeated(kind, items) {
  const count = new Map()
  for (const item of items) count.set(item.id, (count.get(item.id) || 0) + 1)
  return [...count]
    .filter(([, times]) => times > 1)
    .map(([id, times]) => `The id ${id} names ${times} ${kind}.`)
}

// firstScreen binds the reasons and returns the content of each section as data.
export function firstScreen({ graph, reasons, evidence, review, stamp }) {
  const model = Crumb.check(graph, reasons)
  // The page uses each id as an anchor. A repeated id can also break other rules, so it comes first.
  const twice = [...repeated('threads', model.threads), ...repeated('cases', model.cases)]
  if (twice.length) stop('The reasons use an id more than once:', twice)
  if (model.errors.length) stop('The reasons do not match the graph:', model.errors)
  // The code lines must come from the revision of the graph.
  if (evidence && evidence.head && evidence.head !== graph.source.head) {
    stop('The evidence does not match the graph:', [
      `The evidence is from revision ${evidence.head}, ` +
        `but the graph is from revision ${graph.source.head}.`,
    ])
  }
  const query = Crumb.query(graph, model)
  const byId = new Map(graph.defs.map((def) => [def.id, def]))
  const bodies = (evidence && evidence.bodies) || {}
  const records = (review && review.risks) || {}

  // The lines first..last of one definition. A line that the evidence lacks has no text.
  function lines(id, first, last) {
    const body = bodies[id]
    const rows = []
    for (let n = first; n <= last; n += 1) {
      const at = body ? n - body.line : -1
      rows.push({ n, text: at >= 0 && at < body.text.length ? body.text[at] : null })
    }
    return rows
  }

  const change = (def) => {
    const state = def ? def.change : 'same'
    const [mark, words] = Crumb.CHANGE[state]
    return { state, mark, words }
  }
  const defRow = (def) => {
    const here = def.h || def.b
    return {
      name: def.qual,
      path: def.path,
      line: here ? here.line : null,
      slice: def.node,
      ...change(def),
    }
  }

  const conditionView = (id, found) => ({
    test: found.test,
    path: byId.get(id).path,
    at: found.at,
    how: found.how,
    holds: found.holds,
    // For `is`: the exit that ends the block. For `after`: the exit that was not taken.
    exit:
      found.how === 'is' ? found.exit : found.how === 'after' ? found.exit || found.exitNo : null,
    yes: found.how === 'is' && found.yes ? lines(id, found.yes[0], found.yes[1]) : [],
  })
  const inputView = (id, input) => ({
    name: input.name,
    from: input.at[0],
    to: input.at[1],
    lines: lines(id, input.at[0], input.at[1]),
  })

  function readerView(step, mark) {
    const found = step.def ? query.conditions(step.def, mark.at) : null
    if (!found) return null
    const callers = byId.get(step.def).callers.filter((caller) => caller.call)
    const same = (caller, call) => caller.def === call.def && caller.line === call.line
    return {
      conditions: found.conditions.map((item) => conditionView(step.def, item)),
      inputs: found.inputs.map((input) => inputView(step.def, input)),
      unread: found.unread,
      calls: found.calls.map((call) => {
        const from = callers.find((caller) => same(caller, call))
        return {
          path: call.path,
          line: call.line,
          name: byId.get(call.def).qual,
          nameMatch: !!from && from.conf === 'name',
          conditions: call.conditions.map((item) => conditionView(call.def, item)),
          unread: call.unread,
        }
      }),
      // Call sites that `calls` does not list. The change did not touch the caller, or it has no flow.
      unlisted: callers
        .filter((caller) => !found.calls.some((call) => same(caller, call)))
        .map((caller) => ({
          path: caller.path,
          line: caller.line,
          name: caller.qual,
          nameMatch: caller.conf === 'name',
        })),
    }
  }

  const endView = (end) => ({
    word: !end || end.end === '?' ? 'not traced' : end.end,
    says: (end && end.says) || '',
  })

  function caseView(item) {
    const thread = model.threads.find((entry) => entry.id === item.thread)
    const stepOf = (id) => thread.steps.find((step) => step.id === id)
    const marked = item.marks
      .filter((mark) => mark.kind === 'at')
      .map((mark) => {
        const step = stepOf(mark.step)
        const [first, last] = (step.def && query.conditions(step.def, mark.at)?.statement) || [
          mark.at,
          mark.at,
        ]
        return {
          step: step.id,
          name: step.qual,
          path: step.path,
          line: mark.at,
          says: mark.says,
          statement: lines(step.def, first, last),
          reader: readerView(step, mark),
        }
      })
    const others = item.marks
      .filter((mark) => mark.kind !== 'at')
      .map((mark) => {
        if (mark.kind === 'set') return `${mark.step}: ${mark.term} ${mark.from} -> ${mark.to}`
        if (mark.kind === 'keep') return `${mark.step}: keeps ${mark.term} ${mark.from}`
        return `skips ${mark.step}${mark.says ? ': ' + mark.says : ''}`
      })
    return {
      id: item.id,
      name: item.name,
      given: item.given,
      before: endView(item.before),
      after: endView(item.after),
      places: marked.map((mark) => ({ step: mark.step, path: mark.path, line: mark.line })),
      marked,
      others,
      tests: item.tests.map((test) => {
        const cut = test.ref.indexOf('::')
        return {
          path: test.ref.slice(0, cut),
          name: test.ref.slice(cut + 2),
          state: test.new ? 'new' : test.changed ? 'changed' : null,
        }
      }),
      // Only a key of the record itself counts. An inherited key such as `constructor` is no risk.
      risk: Object.hasOwn(records, item.id) ? records[item.id] : null,
    }
  }

  const threads = model.threads.map((thread) => ({
    id: thread.id,
    name: thread.name,
    steps: thread.steps.map((step, index) => ({
      n: index + 1,
      id: step.id,
      slice: step.node,
      name: step.qual,
      path: step.path,
      line: step.at[0],
      ...change(step.def ? byId.get(step.def) : null),
      says: step.says,
    })),
    cases: model.cases.filter((item) => item.thread === thread.id).map(caseView),
  }))

  const caseIds = new Set(model.cases.map((item) => item.id))
  const risks = Object.entries(records).map(([id, says]) => {
    const item = model.cases.find((entry) => entry.id === id)
    return { id, name: item ? item.name : id, says, linked: caseIds.has(id) }
  })

  // A member that the graph does not hold as a definition is shown by its id, with no change state.
  const memberRow = (id) =>
    byId.has(id) ? { name: byId.get(id).qual, ...change(byId.get(id)) } : { name: id, state: null }
  const surface = graph.nodes
    .map((node) => ({
      slice: node.name,
      names: graph.surface
        .filter((entry) => entry.node === node.name)
        .map((entry) => {
          const [mark, words] = Crumb.CHANGE[entry.state]
          const members = entry.members.map(memberRow)
          // A name with no change of substance in its own text is listed because a public member
          // changed. The chip has the style of a body change when a member has such a change.
          // A member without a change state does not count.
          const style = members.some((member) => member.state && !QUIET.has(member.state))
            ? 'body'
            : 'same'
          const chip =
            QUIET.has(entry.state) && members.length
              ? { state: style, mark: Crumb.CHANGE[style][0], words: 'members changed' }
              : { state: entry.state, mark, words }
          return { name: entry.name, path: entry.where, state: entry.state, chip, members }
        }),
    }))
    .filter((group) => group.names.length)
  const pastRows = query.pastCrust.map((def) => {
    const outside = def.callers.filter((c) => c.call && c.node !== def.node)
    return {
      ...defRow(def),
      from: [...new Set(outside.map((c) => c.node))].sort(),
      nameOnly: outside.every((c) => c.conf === 'name'),
    }
  })
  const pastCrust = graph.nodes
    .map((node) => ({
      slice: node.name,
      defs: pastRows.filter((item) => item.slice === node.name),
    }))
    .filter((group) => group.defs.length)

  const flagged = (link) => !link.allowed || link.deep[1] > link.deep[0]
  const links = graph.links
    .filter((link) => link.new.length || link.gone.length || link.deep[0] !== link.deep[1])
    .map((link) => ({
      from: link.from,
      to: link.to,
      before: link.before,
      after: link.after,
      allowed: link.allowed,
      deepBefore: link.deep[0],
      deepAfter: link.deep[1],
      added: link.new.length,
      removed: link.gone.length,
      flagged: flagged(link),
    }))
    .sort((a, b) => Number(b.flagged) - Number(a.flagged))

  const outside = graph.defs.filter((def) => !def.test)
  const models = outside
    .filter(
      (def) => def.fields && ['added', 'removed', 'changed'].some((key) => def.fields[key].length),
    )
    .map((def) => ({ ...defRow(def), fields: def.fields }))

  const coverOf = new Map(outside.map((def) => [def.id, query.cover(def)]))
  const counts = Object.entries(Crumb.COVER).map(([cover, words]) => ({
    cover,
    words,
    count: outside.filter((def) => coverOf.get(def.id) === cover).length,
  }))
  const none = graph.nodes
    .map((node) => ({
      slice: node.name,
      defs: outside
        .filter((def) => def.node === node.name && coverOf.get(def.id) === 'none')
        .map(defRow),
    }))
    .filter((group) => group.defs.length)

  const { src, tests } = graph.totals
  return {
    header: {
      title: review.title,
      url: pullLink(review),
      number: review.number,
      totals: {
        srcFiles: src[0],
        srcAdded: src[1],
        srcRemoved: src[2],
        testFiles: tests[0],
        testAdded: tests[1],
        testRemoved: tests[2],
        defs: graph.defs.length,
        testDefs: graph.defs.length - outside.length,
      },
      stamp,
      note: STAMP_NOTE,
    },
    key: KEY.map((item) => ({ label: LABEL[item.kind], kind: item.kind, says: item.says })),
    words: WORDS,
    risks,
    threads,
    crusts: {
      entries: graph.defs.filter((def) => def.entry).map(defRow),
      surface,
      pastCrust,
    },
    links,
    models,
    unexplained: { counts, none },
    limits: LIMITS,
  }
}

// The link to the pull request. A record without an https address gives no link.
function pullLink(review) {
  const url = String(review.url || '')
  return url.startsWith('https://') ? `${url.replace(/\/+$/, '')}/pull/${review.number}` : null
}

// ---------------------------------------------------------------- the page
// The equals sign is escaped too, so that source text can never read as an attribute.
const ENTITY = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '=': '&#61;' }
const esc = (value) => String(value).replace(/[&<>"'=]/g, (ch) => ENTITY[ch])

const chip = (item) =>
  `<span class="chg chg-${esc(item.state)}"><b aria-hidden="true">${esc(item.mark)}</b> ${esc(item.words)}</span>`
const label = (kind) => `<span class="label label-${kind}">${esc(LABEL[kind])}</span>`
const place = (path, line) => `<span class="mono">${esc(path)}:${esc(line)}</span>`
const section = (id, title, body) => `<section id="${id}"><h2>${esc(title)}</h2>${body}</section>`
const table = (head, rows, caption) =>
  `<div class="scroll"><table><caption>${esc(caption)}</caption><thead><tr>${head
    .map((cell) => `<th scope="col">${esc(cell)}</th>`)
    .join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
const row = (cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`

function code(rows, marked) {
  const body = rows
    .map((item) => {
      const text = item.text === null ? '<em class="gap">text not held</em>' : esc(item.text)
      const cls = item.n === marked ? 'row pin' : 'row'
      return `<span class="${cls}"><span class="ln">${item.n}</span>${text}</span>`
    })
    .join('')
  return `<pre class="code" tabindex="0"><code>${body}</code></pre>`
}

// What the last statement of a block does, for each kind of exit.
const EXIT = {
  return: 'Its last statement returns.',
  raise: 'Its last statement raises.',
  continue: 'Its last statement continues the loop.',
  break: 'Its last statement leaves the loop.',
}

// Why the list of conditions can be incomplete, for each word of `unread`.
const UNREAD = {
  loop: 'The line is inside a `for` loop. The reader does not state how often the loop body runs.',
  handler:
    'The line is inside an `except` or `else` part of a `try` statement. ' +
    'The reader does not state that condition.',
  match: 'The line is inside a `match` statement. The reader does not read its patterns.',
  nested:
    'The line is inside a nested function, lambda or class. ' +
    'The reader does not state when it runs.',
  operand:
    'The line is one part of an `and`, an `or` or a comprehension. ' +
    'The reader does not state the condition of that part.',
  part:
    'A conditional expression decides one part of this line. ' +
    'The line holds other code too, so the reader does not list that condition.',
  exit:
    'An earlier `return`, `raise`, `continue` or `break` in a nested block can skip this line. ' +
    'The reader does not state that condition.',
}
// The sentence for a word of `unread` that this renderer does not know.
const UNREAD_OTHER = 'The reader does not read every condition for this line.'

// The sentences for a marked line and for a call site.
// The reader does not read a decorator or the signature, so each sentence names the body.
const LINE = {
  none: 'No `if`, `while` or conditional expression in the body of this definition decides this line.',
  empty: 'The reader lists no condition for this line.',
}
const CALL = {
  none:
    'No `if`, `while` or conditional expression in the body of the calling definition ' +
    'decides this call.',
  empty: 'The reader lists no condition for this call.',
}

// A fixed sentence of the page. A word between backticks is code.
const prose = (text) => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>')

// The words of one row. A row after an exit says first what the test gives.
function howWords(found) {
  if (found.how === 'is') return 'this line is the condition'
  const holds = found.holds ? 'holds' : 'does not hold'
  if (found.how === 'inside') return holds
  const exit = Object.hasOwn(EXIT, found.exit || '') ? found.exit : 'exit'
  return `${holds}, so the earlier ${exit} was not taken`
}

// One row for each condition, in source order. The last row is the nearest condition.
function rowsHtml(conditions) {
  const rows = conditions.map((found, index) => {
    const at = found.at[0] === found.at[1] ? found.at[0] : `${found.at[0]}-${found.at[1]}`
    const last = index === conditions.length - 1 ? ' class="last"' : ''
    return (
      `<li${last}>${place(found.path, at)} <code class="test">${esc(found.test)}</code> ` +
      `<span class="how">${esc(howWords(found))}</span></li>`
    )
  })
  // The syntax says that the line is a condition. It does not say what the condition gives.
  const open = conditions.some((found) => found.how === 'is')
    ? '<p class="sub">The reader does not state whether the condition holds in this case.</p>'
    : ''
  return `<ol class="conds">${rows.join('')}</ol>${open}`
}

// The block of a condition that the line is. A conditional expression can have no such block.
function yesHtml(found) {
  if (found.how !== 'is' || !found.yes.length) return ''
  const exit = Object.hasOwn(EXIT, found.exit || '') ? ` ${EXIT[found.exit]}` : ''
  return `<p class="sub">The block that runs when the condition holds.${exit}</p>${code(found.yes)}`
}

function inputHtml(input) {
  const span = input.from === input.to ? `line ${input.from}` : `lines ${input.from}-${input.to}`
  return `<p><code>${esc(input.name)}</code> is set on ${span}.</p>${code(input.lines)}`
}

// A block with a border and a heading. It says why the reader can miss a condition.
// Each word gets a sentence, also a word that this renderer does not know. A sentence shows once.
function unreadHtml(unread) {
  if (!unread.length) return ''
  const says = unread.map((word) => (Object.hasOwn(UNREAD, word) ? UNREAD[word] : UNREAD_OTHER))
  const why = [...new Set(says)].map((text) => `<p>${prose(text)}</p>`).join('')
  return `<div class="unread"><h6>The list of conditions can be incomplete.</h6>${why}</div>`
}

// The conditions of one marked line or of one call site.
function conditionsHtml(site, words) {
  if (site.conditions.length) return unreadHtml(site.unread) + rowsHtml(site.conditions)
  if (site.unread.length) return unreadHtml(site.unread) + `<p>${esc(words.empty)}</p>`
  return `<p>${prose(words.none)}</p>`
}

// The label of a call site that the reader matched by name.
const matched = (site) => (site.nameMatch ? ` ${label('name')}` : '')

function callHtml(call) {
  return (
    `<li><p>Called at ${place(call.path, call.line)} in <b>${esc(call.name)}</b>${matched(call)}</p>` +
    `${conditionsHtml(call, CALL)}</li>`
  )
}

function readerHtml(reader) {
  if (!reader) return '<p>The reader has no conditions for this definition.</p>'
  const calls = reader.calls.length
    ? `<ul class="calls">${reader.calls.map(callHtml).join('')}</ul>`
    : ''
  const sites = reader.unlisted
    .map(
      (site) =>
        `<li>${place(site.path, site.line)} in <b>${esc(site.name)}</b>${matched(site)}</li>`,
    )
    .join('')
  const more = sites
    ? `<p>Call sites for which Crumb holds no conditions: ${reader.unlisted.length}.</p>` +
      `<ul class="plain">${sites}</ul>`
    : ''
  const none = calls || more ? '' : '<p>Crumb names no call site of this definition.</p>'
  return (
    conditionsHtml(reader, LINE) +
    reader.conditions.map(yesHtml).join('') +
    reader.inputs.map(inputHtml).join('') +
    `<details${reader.conditions.length ? '' : ' open'}><summary>How the code reaches this definition</summary>${calls}${more}${none}</details>`
  )
}

function caseHtml(item) {
  const marked = item.marked
    .map(
      (mark) =>
        `<div class="mark"><p>${place(mark.path, mark.line)} <span class="sub">step ${esc(mark.step)}, ${esc(mark.name)}</span></p>${code(mark.statement, mark.line)}<p>${esc(mark.says)}</p></div>`,
    )
    .join('')
  const code0 = item.marked.length
    ? item.marked
        .map(
          (mark) =>
            `<div class="mark"><p class="sub">Line ${place(mark.path, mark.line)}</p>${readerHtml(mark.reader)}</div>`,
        )
        .join('')
    : '<p>The case marks no line, so there are no conditions to show.</p>'
  const others = item.others.length
    ? `<ul class="plain">${item.others.map((text) => `<li>${esc(text)}</li>`).join('')}</ul><p class="sub">The rules do not check these marks.</p>`
    : ''
  const tests = item.tests.length
    ? `<h6>Tests</h6><ul class="plain">${item.tests
        .map(
          (test) =>
            `<li><span class="mono">${esc(test.path)}</span> ${esc(test.name)}${test.state ? ` <b class="state">${esc(test.state)}</b>` : ''}</li>`,
        )
        .join('')}</ul>`
    : ''
  const risk = item.risk ? `<p class="risk"><b>Needs a look.</b> ${esc(item.risk)}</p>` : ''
  return (
    `<article id="case-${esc(item.id)}" class="case"><h4>${esc(item.name)}</h4>` +
    `<p class="sub">Given: ${esc(item.given)}</p>` +
    `<div class="pair"><div class="side"><h5>What the code tests ${label('code')}</h5>${code0}</div>` +
    `<div class="side"><h5>The marked line ${label('person')}</h5>${marked}${others}` +
    `<p><b>Before the change:</b> ${esc(item.before.word)}. ${esc(item.before.says)}</p>` +
    `<p><b>After the change:</b> ${esc(item.after.word)}. ${esc(item.after.says)}</p>${tests}${risk}</div></div></article>`
  )
}

function threadHtml(thread) {
  const steps = thread.steps
    .map(
      (step) =>
        `<li><code>${esc(step.id)}</code> <span class="mono">${esc(step.slice)}</span> <b>${esc(step.name)}</b> ${place(step.path, step.line)} ${chip(step)}<br>${esc(step.says)}</li>`,
    )
    .join('')
  const rows = thread.cases.map((item) =>
    row([
      `<a href="#case-${esc(item.id)}">${esc(item.name)}</a>`,
      esc(item.given),
      esc(item.before.word),
      esc(item.after.word),
      item.places
        .map((at) => `<code>${esc(at.step)}</code> ${place(at.path, at.line)}`)
        .join('<br>') || 'none',
      item.tests.length,
    ]),
  )
  const summary = rows.length
    ? table(
        ['Case', 'Given', 'Before the change', 'After the change', 'Marked place', 'Tests'],
        rows,
        `Cases of thread ${thread.name}`,
      )
    : '<p>This thread has no case.</p>'
  return (
    `<section id="thread-${esc(thread.id)}" class="thread"><h3>${esc(thread.name)}</h3>` +
    `<p class="sub">${label('person')} The sentences of the steps.</p>` +
    `<p>${esc(STEPS_NOTE)}</p><ol class="steps">${steps}</ol>` +
    `<h4 class="quiet">Cases</h4>${summary}${thread.cases.map(caseHtml).join('')}</section>`
  )
}

function defList(items, extra = () => '') {
  return `<ul class="plain">${items
    .map(
      (item) =>
        `<li><b>${esc(item.name)}</b> ${place(item.path, item.line)} ${chip(item)}${extra(item)}</li>`,
    )
    .join('')}</ul>`
}

function crustsHtml(crusts) {
  const entries = crusts.entries.length
    ? `<h3>Entry points ${label('code')}</h3>${defList(crusts.entries)}`
    : `<h3>Entry points ${label('code')}</h3><p>No changed definition is an entry point.</p>`
  const members = (list) =>
    list.length
      ? `<br><span class="sub">Public members that changed:</span><ul class="plain">${list
          .map(
            (member) =>
              `<li><span class="mono">${esc(member.name)}</span>${member.state ? ' ' + chip(member) : ''}</li>`,
          )
          .join('')}</ul>`
      : ''
  const surface = crusts.surface
    .map(
      (group) =>
        `<h4>${esc(group.slice)}</h4><ul class="plain">${group.names
          .map(
            (name) =>
              `<li><b>${esc(name.name)}</b> <span class="mono">${esc(name.path)}</span> ${chip(name.chip)}${members(name.members)}</li>`,
          )
          .join('')}</ul>`,
    )
    .join('')
  const used = (item) =>
    ` ${label(item.nameOnly ? 'name' : 'code')}<br><span class="sub">Used by ${esc(item.from.join(', '))}.</span>`
  const past = crusts.pastCrust.length
    ? crusts.pastCrust
        .map((group) => `<h4>${esc(group.slice)}</h4>${defList(group.defs, used)}`)
        .join('')
    : '<p>No definition.</p>'
  return (
    entries +
    `<h3>Public names of the slices ${label('code')}</h3>${surface}` +
    `<h3>Called from outside its slice, but not exported</h3>` +
    `${PAST_CRUST.map((text) => `<p>${esc(text)}</p>`).join('')}${past}`
  )
}

function linksHtml(links) {
  if (!links.length) return '<p>No link between slices changed.</p>'
  const rows = links.map((link) =>
    row([
      esc(link.from),
      esc(link.to),
      `${link.before} to ${link.after}`,
      link.allowed ? 'allowed' : '<b>not allowed by the slice map</b>',
      `${link.deepBefore} to ${link.deepAfter}${link.deepAfter > link.deepBefore ? ' <b>(more)</b>' : ''}`,
      `${link.added} added, ${link.removed} removed`,
    ]),
  )
  return (
    `<p>${label('code')} A link that is not allowed, or that adds imports past a crust, comes first.</p>` +
    table(
      ['From', 'To', 'Imports', 'Slice map', 'Past a crust', 'Import sites'],
      rows,
      'Links that changed',
    )
  )
}

function modelsHtml(models) {
  const outside = `<p>${label('code')} Changed definitions outside the test group.</p>`
  if (!models.length) return outside + '<p>Crumb lists no field for these definitions.</p>'
  const part = (title, list) =>
    list.length
      ? `<li>${title}: ${list.map((text) => `<code>${esc(text)}</code>`).join(', ')}</li>`
      : ''
  // The reader holds each field of a moved definition as an added field.
  const fields = (item) => {
    const moved = item.state === 'moved'
    return (
      `<ul class="plain">${part(moved ? 'Fields' : 'Added', item.fields.added)}` +
      `${part('Removed', item.fields.removed)}${part('Changed', item.fields.changed)}</ul>` +
      (moved ? `<p class="sub">${esc(MOVED_FIELDS)}</p>` : '')
    )
  }
  return outside + defList(models, fields)
}

function unexplainedHtml(unexplained) {
  const rows = unexplained.counts.map((item) => row([esc(item.words), item.count]))
  const groups = unexplained.none
    .map(
      (group) =>
        `<details><summary>${esc(group.slice)}: ${group.defs.length} not explained</summary>${defList(group.defs)}</details>`,
    )
    .join('')
  return (
    `<p>${label('code')} Changed definitions outside the test group.</p>` +
    table(['How the reasons cover it', 'Definitions'], rows, 'Definitions by cover') +
    `<h3>Not explained, by slice</h3>${groups}`
  )
}

function headerHtml(header) {
  const { totals, stamp } = header
  const title = header.url
    ? `<a href="${esc(header.url)}">${esc(header.title)}</a>`
    : esc(header.title)
  const rows = [
    ['Repository', stamp.repo],
    ['Base', String(stamp.base).slice(0, 8)],
    ['Head', String(stamp.head).slice(0, 8)],
    ['Reader', stamp.reader],
    ['Graph digest', stamp.graphDigest],
    ['Reasons digest', stamp.reasonsDigest],
  ]
  // The page shows these two digests when the caller computed them.
  if (stamp.evidenceDigest) rows.push(['Evidence digest', stamp.evidenceDigest])
  if (stamp.reviewDigest) rows.push(['Review digest', stamp.reviewDigest])
  const stampRows = rows
    .map(([name, value]) => `<div><dt>${esc(name)}</dt><dd class="mono">${esc(value)}</dd></div>`)
    .join('')
  return (
    `<header><p class="kicker">Crumb · first screen of a review</p><h1>${title}</h1>` +
    `<p>${totals.srcFiles} source files (${totals.srcAdded} lines added, ${totals.srcRemoved} removed), ` +
    `${totals.testFiles} test files (${totals.testAdded} added, ${totals.testRemoved} removed), ` +
    `${totals.defs} changed definitions, ${totals.testDefs} of them in tests.</p>` +
    `<dl class="stamp">${stampRows}</dl><p class="sub">${esc(header.note)}</p></header>`
  )
}

const NAV = [
  ['key', 'Key'],
  ['needs-a-look', 'Needs a look'],
  ['threads', 'Threads'],
  ['crusts', 'Entry points and crusts'],
  ['links', 'Links between slices'],
  ['models', 'Models'],
  ['not-explained', 'Not explained'],
  ['limits', 'Limits'],
]

const STYLE = `
:root{--paper:#f6f5ef;--card:#fffefb;--ink:#1b2925;--sub:#55625d;--faint:#8b9590;--line:#d8dcd3;--line2:#e8eae2;--add:#00734f;--add-bg:#e2f3ea;--del:#c23d12;--del-bg:#fbe7de;--chg:#8a5a00;--chg-bg:#f8ecc9;--mov:#3a5a94;--mov-bg:#e5ebf7;--sans:Inter,'Segoe UI',system-ui,-apple-system,sans-serif;--serif:'Iowan Old Style','Palatino Linotype',Georgia,serif;--mono:'SFMono-Regular','JetBrains Mono',Consolas,'Liberation Mono',monospace;color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#f6f5ef;color:#1b2925;font:14px/1.5 var(--sans)}
main,header,nav{max-width:1240px;margin:0 auto;padding:0 20px}
header{padding-top:24px;padding-bottom:8px}
h1,h2,h3,h4,h5,h6,p,dl,dd,ul,ol{margin:0}
h1{font:600 28px/1.2 var(--serif);margin:4px 0 10px}
h2{font:600 22px/1.2 var(--serif);margin:0 0 12px;padding-top:6px;border-top:2px solid var(--ink)}
h3{font:600 17px/1.3 var(--serif);margin:18px 0 8px}
h4{font:600 15px/1.3 var(--sans);margin:0 0 4px}
h5{font:600 13px/1.3 var(--sans);margin:0 0 8px}
h6{font:600 12px/1.3 var(--sans);margin:10px 0 4px}
.quiet{margin:16px 0 6px}
#crusts h4{margin:12px 0 4px}
section{margin:0 0 36px}
a{color:inherit;text-underline-offset:3px}
a:focus-visible,pre:focus-visible,summary:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
code,.mono{font:12px/1.5 var(--mono)}
.sub{color:var(--sub)}
.kicker{color:var(--sub);font-size:12px;text-transform:uppercase;letter-spacing:.06em}
nav ul{display:flex;flex-wrap:wrap;gap:6px 16px;list-style:none;padding:8px 0 16px}
nav a{font-weight:600}
.stamp{display:flex;flex-wrap:wrap;gap:6px 24px;margin:10px 0;padding:10px 12px;background:var(--card);border:1px solid var(--line);border-radius:6px}
.stamp dt{color:var(--sub);font-size:12px}
.stamp dd{margin:0;overflow-wrap:anywhere}
.label{display:inline-block;padding:0 6px;border:1px solid var(--ink);border-radius:3px;font:600 11px/1.6 var(--sans);white-space:nowrap;vertical-align:middle}
.label-code{background:var(--mov-bg)}
.label-name{background:var(--chg-bg);border-style:dashed}
.label-person{background:var(--card);border-style:double;border-width:3px}
.chg{display:inline-block;padding:0 6px;border:1px solid currentColor;border-radius:3px;font-size:12px;white-space:nowrap}
.chg-added{color:var(--add);background:var(--add-bg)}
.chg-removed{color:var(--del);background:var(--del-bg)}
.chg-signature,.chg-body{color:var(--chg);background:var(--chg-bg)}
.chg-moved{color:var(--mov);background:var(--mov-bg)}
.chg-doc,.chg-layout,.chg-same{color:var(--sub);background:var(--line2)}
.plain{padding-left:20px}
.plain li{margin:4px 0}
.steps{padding-left:24px}
.steps li{margin:8px 0}
.steps>li>code,td>code{padding:1px 5px;border:1px solid var(--line);border-radius:3px;background:var(--card);font-weight:600}
.scroll{overflow-x:auto;margin:8px 0}
table{border-collapse:collapse;width:100%;background:var(--card)}
caption{text-align:left;color:var(--sub);font-size:12px;padding:0 0 4px}
th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
th{background:var(--line2)}
.case{margin:16px 0;padding:14px;background:var(--card);border:1px solid var(--line);border-radius:8px}
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr));gap:16px;margin-top:10px}
.side{min-width:0;padding:10px;border:1px solid var(--line2);border-radius:6px}
.side p{margin:6px 0}
.conds{list-style:none;padding:0;margin:6px 0}
.conds>li{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;padding:6px 8px;border:1px solid var(--line);border-top-width:0}
.conds>li:first-child{border-top-width:1px}
.conds>li.last{border-left:4px solid var(--ink);background:var(--chg-bg)}
.test{flex:1 1 100%;white-space:pre-wrap;overflow-wrap:anywhere}
.how{font-weight:600}
.calls{list-style:none;padding:0}
.calls>li{margin:10px 0}
.mark{margin:0 0 10px}
pre.code{margin:6px 0;padding:6px 0;background:#fff;border:1px solid var(--line);border-radius:4px;overflow-x:auto;max-width:100%}
pre.code code{display:block;min-width:max-content}
.row{display:block;padding:0 10px 0 0;white-space:pre;border-left:4px solid transparent}
.row.pin{border-left-color:var(--ink);background:var(--chg-bg);font-weight:700}
.ln{display:inline-block;width:4.5ch;margin-right:1ch;text-align:right;color:var(--sub);user-select:none}
.gap{color:var(--sub)}
.risk{margin-top:8px;padding:6px 10px;border:2px solid var(--del);background:var(--del-bg);border-radius:4px}
.unread{margin:8px 0;padding:6px 10px;border:2px solid var(--ink);border-left-width:6px;border-radius:4px;background:var(--card)}
.unread h6{margin:0 0 4px;font-size:13px}
.state{text-transform:uppercase;font-size:11px}
details{margin:6px 0;padding:6px 10px;background:var(--card);border:1px solid var(--line);border-radius:6px}
summary{cursor:pointer;font-weight:600}
footer{max-width:1240px;margin:0 auto;padding:0 20px 40px}
`

// A line break follows each of these blocks, so that a tool can show the page in lines.
// Each text from a document is escaped. So a code line holds no tag, and no break is in a <pre>.
const BLOCK_END = /<\/(?:section|article|li|tr|p|h[1-6]|details|summary|dl|pre)>/g

// toHtml returns one complete page. All style is in one element and the page has no script.
export function toHtml(view) {
  const risks = view.risks.length
    ? `<ul class="plain">${view.risks
        .map(
          (risk) =>
            `<li>${risk.linked ? `<a href="#case-${esc(risk.id)}">${esc(risk.name)}</a>` : esc(risk.name)}: ${esc(risk.says)}</li>`,
        )
        .join('')}</ul>`
    : '<p>The review record names no risk.</p>'
  const needs = `<p class="sub">${label('person')} The sentences of the review record.</p>${risks}`
  const labels = `<ul class="plain">${view.key
    .map((item) => `<li>${label(item.kind)} ${esc(item.says)}</li>`)
    .join('')}</ul>`
  const words = `<h3>Words</h3><ul class="plain">${view.words
    .map((item) => `<li><b>${esc(item.word)}</b>: ${esc(item.says)}</li>`)
    .join('')}</ul>`
  const key = labels + words
  const threads = view.threads.map(threadHtml).join('')
  const limits = `<ul class="plain">${view.limits.map((text) => `<li>${esc(text)}</li>`).join('')}</ul>`
  const nav = `<nav aria-label="Sections"><ul>${NAV.map(
    ([id, name]) => `<li><a href="#${id}">${esc(name)}</a></li>`,
  ).join('')}</ul></nav>`
  const page =
    '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<title>${esc(view.header.title)} · Crumb first screen</title><style>${STYLE}</style></head><body>` +
    headerHtml(view.header) +
    nav +
    '<main>' +
    section('key', 'Key', key) +
    section('needs-a-look', 'Needs a look', needs) +
    section('threads', 'Threads', threads) +
    section('crusts', 'Entry points and crusts', crustsHtml(view.crusts)) +
    section('links', 'Links between slices', linksHtml(view.links)) +
    section('models', 'Models', modelsHtml(view.models)) +
    section('not-explained', 'Not explained', unexplainedHtml(view.unexplained)) +
    section('limits', 'Limits', limits) +
    '</main></body></html>\n'
  return page.replace(BLOCK_END, '$&\n')
}
