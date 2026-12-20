import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import Crumb from '../prototypes/crumb-language/crumb.js'

const at = (path) => new URL('../prototypes/' + path, import.meta.url)
const read = (path) => readFileSync(at(path), 'utf8')

// The sample is the graph of Milknado change 532 and the reasons that a person wrote for it.
// The review page keeps both in data.js. The language must work without the page.
const window = {}
runInNewContext(read('crumb-review/data.js'), { window })
const bundle = JSON.parse(JSON.stringify(window.CRUMB_REVIEW))
const { graph } = bundle
const reasons = read('crumb-review/milknado-532.crumb')

// The part of JSON Schema that graph.schema.json uses.
function problems(value, schema, root, where = 'graph') {
  if (schema.$ref) return problems(value, root.$defs[schema.$ref.split('/').pop()], root, where)
  const kind = Array.isArray(value)
    ? 'array'
    : value === null
      ? 'null'
      : Number.isInteger(value)
        ? 'integer'
        : typeof value
  const out = []
  if ('const' in schema && value !== schema.const) out.push(`${where}: not ${schema.const}`)
  if (schema.enum && !schema.enum.includes(value)) out.push(`${where}: ${value} is not allowed`)
  if (schema.type && ![schema.type].flat().includes(kind)) out.push(`${where}: is ${kind}`)
  if (kind === 'object') {
    for (const key of schema.required || []) {
      if (!(key in value)) out.push(`${where}: ${key} is missing`)
    }
    for (const [key, item] of Object.entries(value)) {
      const known = schema.properties && schema.properties[key]
      const other = schema.additionalProperties
      if (known) out.push(...problems(item, known, root, `${where}.${key}`))
      else if (other === false) out.push(`${where}: ${key} is not in the schema`)
      else if (other) out.push(...problems(item, other, root, `${where}.${key}`))
    }
  }
  if (kind === 'array') {
    if (value.length < (schema.minItems || 0)) out.push(`${where}: too few items`)
    value.forEach((item, index) => {
      const rule = (schema.prefixItems && schema.prefixItems[index]) || schema.items
      if (rule) out.push(...problems(item, rule, root, `${where}[${index}]`))
    })
  }
  return out
}

test('the graph document matches the written schema', () => {
  const schema = JSON.parse(read('crumb-language/graph.schema.json'))
  assert.deepEqual(problems(graph, schema, schema).slice(0, 5), [])
  assert.equal(graph.format, Crumb.FORMAT)
  const withEvidence = { ...graph, files: [{ ...graph.files[0], hunks: [] }] }
  assert.match(problems(withEvidence, schema, schema)[0], /hunks is not in the schema/)
})

test('the reasons of the sample match the graph', () => {
  const model = Crumb.check(graph, reasons)
  assert.deepEqual(model.errors, [])
  const steps = model.threads.flatMap((thread) => thread.steps)
  assert.deepEqual(
    [model.threads.length, steps.length, model.cases.length, model.terms.length],
    [3, 19, 9, 5],
  )
  const claim = steps.find((step) => step.id === 'claim')
  assert.equal(claim.def, null, 'the change did not touch this step')
  assert.deepEqual([claim.node, claim.at], ['dispatch', [135, 156]])
  const count = steps.find((step) => step.id === 'count')
  assert.equal(count.def, 'domains/graph/_task_attempts.py::_finish_counted_failure')
  assert.deepEqual(model.onThread[count.def], ['fail'])
})

test('the command line checker rejects reasons that do not match the code', () => {
  const folder = mkdtempSync(join(tmpdir(), 'crumb-'))
  const graphFile = join(folder, 'graph.json')
  writeFileSync(graphFile, JSON.stringify(graph))
  const run = (text) => {
    const file = join(folder, 'reasons.crumb')
    writeFileSync(file, text)
    const cli = fileURLToPath(at('crumb-language/crumb.js'))
    return spawnSync(process.execPath, [cli, 'check', graphFile, file], { encoding: 'utf8' })
  }
  try {
    const good = run(reasons)
    assert.equal(good.status, 0, good.stderr)
    assert.match(good.stdout, /3 threads, 19 steps, 9 cases and 5 terms match milknado/)
    const broken = [
      [
        '::_finish_counted_failure "',
        '::_no_such_function "',
        /Line \d+: .*_no_such_function is not/,
      ],
      ['at count 232', 'at count 9232', /Line \d+: line 9232 is outside/],
      ['::test_exception_after_exec_counts_once', '::test_missing', /Line \d+: .* is not a test/],
      ['skip startup', 'skip nostep', /Line \d+: step nostep is not in thread fail/],
      ['case retry fail', 'case retry nothread', /Line \d+: thread nothread is not declared/],
      ['  given "budget 1', '  risk "x"\n  given "budget 1', /Line \d+: `risk` is not a keyword/],
    ]
    for (const [from, to, message] of broken) {
      assert.ok(reasons.includes(from), from)
      const result = run(reasons.replace(from, to))
      assert.equal(result.status, 1, to)
      assert.match(result.stderr, message)
      assert.equal(result.stdout, '')
    }
  } finally {
    rmSync(folder, { recursive: true })
  }
})

test('a missing name in a partial index is reported as not held, not as absent', () => {
  assert.equal(graph.partial, true)
  const other = reasons.replace('lifecycle.py::dispatch_node_sync', 'no_file.py::f')
  assert.match(Crumb.check(graph, other).errors[0], /holds a part of the index/)
  const whole = { ...graph, partial: false }
  assert.match(Crumb.check(whole, other).errors[0], /is not in the source after the change/)
})

test('the questions give the same answers as the review of the sample', () => {
  const { cover, pastCrust, depth } = Crumb.query(graph, Crumb.check(graph, reasons))
  const counts = {}
  for (const def of graph.defs) {
    if (!def.test) counts[cover(def)] = (counts[cover(def)] || 0) + 1
  }
  assert.deepEqual([counts.thread, counts.reach, counts.test, counts.none], [16, 27, 60, 123])
  assert.equal(pastCrust.length, 7)
  assert.equal(pastCrust.filter((def) => def.node === 'graph').length, 6)
  assert.equal(depth('common'), 0)
  assert.ok(depth('cli') > depth('graph'))
})

test('the language, the reader and the review product stay apart', () => {
  // The language draws nothing and holds no diff line.
  const language = read('crumb-language/crumb.js')
  assert.doesNotMatch(language, /\bwindow\b|\bdocument\.\w|localStorage|hunks/)
  // The reader takes facts from code. It reads nothing that a person wrote about the code.
  const reader = read('crumb-reader-python/read.py')
  assert.doesNotMatch(reader, /parse_review|--review|\bthreads?\b|\bcases?\b|\brisk\b/)
  // The page asks the language. It has no parser and no rule of its own.
  const page = read('crumb-review/app.js')
  for (const call of ['Crumb.parse(', 'Crumb.bind(', 'Crumb.query(']) {
    assert.ok(page.includes(call), call)
  }
  // The review record and the diff lines are not in the graph or in the reasons.
  assert.deepEqual(Object.keys(bundle), ['review', 'reasons', 'graph', 'evidence'])
  assert.deepEqual(Object.keys(bundle.review), ['title', 'url', 'number', 'risks'])
  assert.deepEqual(Object.keys(bundle.evidence), ['format', 'base', 'head', 'hunks'])
  assert.equal(bundle.reasons, reasons)
})
