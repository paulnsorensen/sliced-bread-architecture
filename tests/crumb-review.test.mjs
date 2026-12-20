import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const read = (name) =>
  readFileSync(new URL('../prototypes/crumb-review/' + name, import.meta.url), 'utf8')

// extract.py writes data.js from a Milknado clone, which these tests do not have.
// They check that the committed data.js still agrees with the files beside it.
const window = {}
runInNewContext(read('data.js'), { window })
const data = JSON.parse(JSON.stringify(window.CRUMB_REVIEW))

// Read only the bindings of the review file: the definition that a step names,
// the line that decides a case, and the tests of a case.
const review = { threads: [], cases: [] }
for (const line of read('milknado-532.crumb').split('\n')) {
  const [word, id, target] = line.trim().split(/\s+/)
  if (word === 'thread') review.threads.push({ id, steps: [] })
  else if (word === 'step') review.threads.at(-1).steps.push({ id, ref: target })
  else if (word === 'case') review.cases.push({ id, thread: target, at: [], tests: [] })
  else if (word === 'at') review.cases.at(-1).at.push({ step: id, line: Number(target) })
  else if (word === 'test') review.cases.at(-1).tests.push(id)
}
const written = (c) => review.cases.find((w) => w.id === c.id && w.thread === c.thread)

// The text of one line after the change, when the diff shows that line.
function headLine(path, number) {
  for (const hunk of data.files.find((f) => f.path === path).hunks) {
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
  assert.ok(build.includes('--base ' + data.meta.base))
  assert.ok(build.includes('--head ' + data.meta.head))
})

test('the diff lines of each file add up to the totals of the change', () => {
  const totals = { src: [0, 0, 0], tests: [0, 0, 0] }
  for (const file of data.files) {
    const marks = file.hunks.flatMap((hunk) => hunk.lines.map((line) => line[0]))
    assert.equal(marks.filter((m) => m === '+').length, file.added, file.path)
    assert.equal(marks.filter((m) => m === '-').length, file.removed, file.path)
    const sum = totals[file.test ? 'tests' : 'src']
    sum[0] += 1
    sum[1] += file.added
    sum[2] += file.removed
  }
  assert.deepEqual(totals, { src: data.meta.totals.src, tests: data.meta.totals.tests })
  // git diff --shortstat gives these numbers for the two revisions.
  assert.deepEqual(totals, { src: [72, 2866, 749], tests: [86, 6300, 310] })
})

test('each step of the review file names one definition after the change', () => {
  assert.deepEqual(
    data.threads.map((t) => ({ id: t.id, steps: t.steps.map((s) => ({ id: s.id, ref: s.ref })) })),
    review.threads,
  )
  const changed = new Set(data.defs.map((d) => d.id))
  for (const step of data.threads.flatMap((t) => t.steps)) {
    assert.equal(step.ref, `${step.path}::${step.qual}`)
    assert.ok(step.at[0] <= step.at[1], step.ref)
    if (step.def) assert.ok(changed.has(step.def), step.def)
  }
})

test('the line that decides each case is inside its step and matches the diff', () => {
  assert.equal(data.cases.length, review.cases.length)
  for (const c of data.cases) {
    const steps = data.threads.find((t) => t.id === c.thread).steps
    const decided = c.marks.filter((m) => m.kind === 'at')
    assert.deepEqual(
      decided.map((m) => ({ step: m.step, line: m.at })),
      written(c).at,
    )
    for (const mark of decided) {
      const step = steps.find((s) => s.id === mark.step)
      assert.ok(step.at[0] <= mark.at && mark.at <= step.at[1], `${c.id}: line ${mark.at}`)
      assert.equal(headLine(step.path, mark.at), mark.text, `${c.id}: line ${mark.at}`)
    }
  }
})

test('each test of a case is a test after the change', () => {
  for (const c of data.cases) {
    assert.deepEqual(
      c.tests.map((t) => t.ref),
      written(c).tests,
    )
    for (const t of c.tests) assert.ok(Number.isInteger(t.at) && t.at > 0, t.ref)
  }
})

test('every file and every import belongs to a slice on the slice map', () => {
  const names = new Set(data.nodes.map((n) => n.name))
  for (const file of data.files) assert.ok(names.has(file.node), file.path)
  for (const link of data.links) {
    assert.ok(names.has(link.from) && names.has(link.to), `${link.from} -> ${link.to}`)
  }
})
