import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import Crumb from '../prototypes/crumb-language/crumb.js'

const read = (name) =>
  readFileSync(new URL('../prototypes/crumb-review/' + name, import.meta.url), 'utf8')

// build.sh writes data.js from a Milknado clone, which these tests do not have.
// They check that the committed data.js still agrees with the files beside it.
const window = {}
runInNewContext(read('data.js'), { window })
const { review, reasons, graph, evidence } = JSON.parse(JSON.stringify(window.CRUMB_REVIEW))
const model = Crumb.check(graph, reasons)

// The text of one line after the change, when the diff shows that line.
function headLine(path, number) {
  for (const hunk of evidence.hunks[path] || []) {
    let n = hunk.n
    for (const [mark, text] of hunk.lines) {
      if (mark === '-') continue
      if (n === number) return text.trim()
      n += 1
    }
  }
}

test('data.js comes from the revisions that build.sh names', () => {
  const build = read('build.sh')
  assert.ok(build.includes('--base ' + graph.source.base))
  assert.ok(build.includes('--head ' + graph.source.head))
  assert.deepEqual([evidence.base, evidence.head], [graph.source.base, graph.source.head])
})

test('data.js holds the reasons and the review record of the files beside it', () => {
  assert.equal(reasons, read('milknado-532.crumb'))
  assert.deepEqual(review, JSON.parse(read('milknado-532.review.json')))
  assert.deepEqual(model.errors, [])
})

test('the diff lines of each file add up to the totals of the change', () => {
  const totals = { src: [0, 0, 0], tests: [0, 0, 0] }
  for (const file of graph.files) {
    const marks = evidence.hunks[file.path].flatMap((hunk) => hunk.lines.map((line) => line[0]))
    assert.equal(marks.filter((m) => m === '+').length, file.added, file.path)
    assert.equal(marks.filter((m) => m === '-').length, file.removed, file.path)
    const sum = totals[file.test ? 'tests' : 'src']
    sum[0] += 1
    sum[1] += file.added
    sum[2] += file.removed
  }
  assert.equal(Object.keys(evidence.hunks).length, graph.files.length)
  assert.deepEqual(totals, { src: graph.totals.src, tests: graph.totals.tests })
  // git diff --shortstat gives these numbers for the two revisions.
  assert.deepEqual(totals, { src: [72, 2866, 749], tests: [86, 6300, 310] })
})

test('the diff shows the line that decides each case', () => {
  const shown = {}
  for (const item of model.cases) {
    const steps = model.threads.find((thread) => thread.id === item.thread).steps
    for (const mark of item.marks.filter((m) => m.kind === 'at')) {
      const step = steps.find((s) => s.id === mark.step)
      shown[item.id] = headLine(step.path, mark.at)
      assert.ok(shown[item.id], `${item.id}: line ${mark.at} of ${step.path}`)
    }
  }
  assert.equal(Object.keys(shown).length, 9)
  assert.equal(shown.retry, 'graph.release(request.node_id, request.owner_run_id)')
  assert.match(shown.held, /NOT EXISTS \(SELECT 1 FROM task_attempts/)
  // Two exits of this function have the same text. The line before tells the owner check from the first one.
  const lost = model.cases.find((item) => item.id === 'lost')
  const mark = lost.marks.find((m) => m.kind === 'at')
  const path = model.threads
    .find((t) => t.id === lost.thread)
    .steps.find((s) => s.id === mark.step).path
  assert.equal(headLine(path, mark.at - 1), 'reason = "task attempt owner fence lost"')
})

test('each risk of the review record names a case of the reasons', () => {
  const cases = new Set(model.cases.map((item) => item.id))
  assert.deepEqual(Object.keys(review.risks), ['unknown', 'held'])
  for (const id of Object.keys(review.risks)) assert.ok(cases.has(id), id)
})

test('every file and every import belongs to a slice on the slice map', () => {
  const names = new Set(graph.nodes.map((n) => n.name))
  for (const file of graph.files) assert.ok(names.has(file.node), file.path)
  for (const link of graph.links) {
    assert.ok(names.has(link.from) && names.has(link.to), `${link.from} -> ${link.to}`)
  }
})
