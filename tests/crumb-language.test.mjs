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
  const at = graph.defs.findIndex((def) => def.flow)
  const flawed = structuredClone(graph)
  flawed.defs[at].flow.decisions[0].guess = true
  assert.match(problems(flawed, schema, schema)[0], /guess is not in the schema/)
  const odd = structuredClone(graph)
  odd.defs[at].flow.extra = []
  assert.match(problems(odd, schema, schema)[0], /extra is not in the schema/)
  // The flow says where its conditions can be incomplete. The reason is one of seven words.
  const silent = structuredClone(graph)
  delete silent.defs[at].flow.unread
  assert.match(problems(silent, schema, schema)[0], /unread is missing/)
  const vague = structuredClone(graph)
  vague.defs[at].flow.unread = [{ at: [1, 2], why: 'guess' }]
  assert.match(problems(vague, schema, schema)[0], /guess is not allowed/)
  const shared = structuredClone(graph)
  shared.defs[at].flow.unread = [{ at: [1, 1], why: 'part' }]
  assert.deepEqual(problems(shared, schema, schema), [])
  // A conditional expression on one line has no line that holds only a branch.
  const decisions = graph.defs.flatMap((def) => (def.flow ? def.flow.decisions : []))
  assert.ok(decisions.some((decision) => decision.kind === 'expr' && decision.yes === null))
  assert.ok(decisions.every((decision) => decision.kind === 'expr' || decision.yes !== null))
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
      ['back to pending."', 'back to pending.', /Line \d+: `"A` starts a text that has no closing/],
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

test('a text in quotes that does not end is an error', () => {
  // Without the rule, the first word of the text becomes the name and the other words are dropped.
  const from = 'case reopen reset "A person sets a blocked node back to pending."'
  const number = reasons.split('\n').indexOf(from) + 1
  assert.ok(number > 0, from)
  const model = Crumb.check(graph, reasons.replace(from, from.slice(0, -1)))
  assert.equal(model.errors[0], `Line ${number}: \`"A\` starts a text that has no closing quote.`)
  assert.equal(
    model.cases.some((item) => item.id === 'reopen'),
    false,
  )
  const errors = (text) => Crumb.parse(text).errors
  assert.deepEqual(errors('purpose graph "Owns task state.'), [
    'Line 1: `"Owns` starts a text that has no closing quote.',
  ])
  // One lone quote starts a text and does not end it.
  assert.deepEqual(errors('# a comment\npurpose graph "'), [
    'Line 2: `"` starts a text that has no closing quote.',
  ])
  assert.deepEqual(errors('purpose graph "Owns task state." "'), [
    'Line 1: `"` starts a text that has no closing quote.',
  ])
  // A quote inside a word starts no text, so the words after it would become values.
  assert.deepEqual(errors('purpose graph x"Owns task state.'), [
    'Line 1: `x"Owns` holds a quote that does not start a text.',
  ])
  assert.deepEqual(errors('purpose graph"Owns task state."'), [
    'Line 1: `graph"Owns` holds a quote that does not start a text.',
  ])
  // A text that ends is correct, also when it is empty.
  assert.deepEqual(errors('purpose graph ""\npurpose common "Shared values."'), [])
  assert.deepEqual(Crumb.parse('purpose graph "Owns task state."').purposes, {
    graph: 'Owns task state.',
  })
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

test('pastCrust takes a caller in another node of the graph, slice or not', () => {
  const call = (node, isCall = true) => ({ path: 'x.py', line: 1, call: isCall, node, def: null })
  const def = (id, node, callers, more = {}) => ({
    id,
    node,
    test: false,
    public: false,
    change: 'body',
    callers,
    ...more,
  })
  const small = {
    nodes: [
      { name: 'a', kind: 'slice', may: [] },
      { name: 'b', kind: 'slice', may: [] },
      { name: 'shared', kind: 'spine', may: [] },
    ],
    defs: [
      def('a.py::from_slice', 'a', [call('b')]),
      // The caller is in a spine. A spine is a node, but not a slice.
      def('a.py::from_spine', 'a', [call('shared')]),
      def('a.py::from_own_slice', 'a', [call('a')]),
      // A name that is not a call does not count.
      def('a.py::named_only', 'a', [call('b', false)]),
      def('a.py::exported', 'a', [call('b')], { public: true }),
      def('a.py::removed', 'a', [call('b')], { change: 'removed' }),
      // The definition itself must be in a slice.
      def('s.py::in_spine', 'shared', [call('a')]),
    ],
  }
  const { pastCrust } = Crumb.query(small, { threads: [] })
  assert.deepEqual(
    pastCrust.map((found) => found.id),
    ['a.py::from_slice', 'a.py::from_spine'],
  )
})

test('conditions state what decides whether one line of a definition runs', () => {
  const { conditions } = Crumb.query(graph, Crumb.check(graph, reasons))
  const file = 'domains/graph/_task_attempts.py::'
  const counted = file + '_finish_counted_failure'
  const brief = (found) => found.conditions.map((c) => [c.test, c.at, c.how, c.holds])
  const pending = ['status is NodeStatus.PENDING', [233, 233]]
  const blocked = ['status is NodeStatus.BLOCKED', [235, 235]]

  // The call sites of a definition are listed for each line, with or without a condition.
  const finish = file + '_finish_failure'
  const sites = (found) =>
    found.calls.map((call) => [
      `${call.def} ${call.path}:${call.line}`,
      call.conditions.map((c) => [c.at[0], c.how, c.holds]),
      call.inputs,
    ])
  const earlier = [
    [262, 'after', false],
    [264, 'after', false],
    [268, 'after', false],
  ]
  const run = [{ name: 'run', at: [267, 267] }]

  const at232 = conditions(counted, 232)
  assert.deepEqual(at232.statement, [231, 237])
  assert.deepEqual(brief(at232), [[...pending, 'inside', true]])
  assert.deepEqual(at232.inputs, [{ name: 'status', at: [224, 230] }])
  assert.deepEqual(at232.unread, [])
  assert.deepEqual(sites(at232), [
    [`${finish} domains/graph/_task_attempts.py:273`, [...earlier, [271, 'after', false]], run],
  ])
  assert.deepEqual(brief(conditions(counted, 234)), [
    [...pending, 'inside', false],
    [...blocked, 'inside', true],
  ])
  assert.deepEqual(brief(conditions(counted, 236)), [
    [...pending, 'inside', false],
    [...blocked, 'inside', false],
  ])
  const at226 = conditions(counted, 226)
  assert.deepEqual(brief(at226), [['budget == 1', [226, 226], 'is', null]])
  assert.deepEqual(at226.statement, [224, 230])
  assert.equal(at226.conditions[0].kind, 'expr')

  // The line of a condition is the condition. The lines after a guard that raises are not in it.
  const startup = file + '_finish_startup_failure'
  const guard = conditions(startup, 193)
  assert.deepEqual(
    brief(guard).map((c) => c.slice(2)),
    [['is', null]],
  )
  const fromFinish = [
    [`${finish} domains/graph/_task_attempts.py:272`, [...earlier, [271, 'inside', true]], run],
  ]
  assert.deepEqual(sites(guard), fromFinish)
  const signature = conditions(startup, 190)
  assert.deepEqual(signature.conditions, [])
  assert.deepEqual(sites(signature), fromFinish)
  assert.deepEqual(Object.keys(signature.calls[0]), [
    'def',
    'path',
    'line',
    'conditions',
    'inputs',
    'unread',
  ])
  assert.deepEqual(signature.calls[0].unread, [])

  // Several call sites are in the order of path, then line. Only a changed definition counts.
  const settle = conditions('domains/dispatch/_attempt_completion.py::settle_counted_failure', 24)
  assert.deepEqual(
    settle.calls.map((call) => `${call.path}:${call.line}`),
    [
      'domains/dispatch/_sync_completion.py:69',
      'domains/dispatch/async_run.py:100',
      'domains/dispatch/lifecycle.py:120',
      'domains/dispatch/reconcile.py:257',
    ],
  )
  const apply = 'domains/graph/_status.py::_apply_subtree_status'
  const outside = graph.defs.find((def) => def.id === apply).callers
  assert.deepEqual(
    outside.map((caller) => [caller.call, caller.def]),
    [
      [true, null],
      [true, null],
    ],
  )
  const inLoop = conditions(apply, 53)
  assert.deepEqual(inLoop.calls, [])
  // Line 53 is in the body of a `for` loop. The two conditions are not the whole answer.
  assert.deepEqual(
    inLoop.conditions.map((c) => [c.at[0], c.how, c.holds]),
    [
      [49, 'after', false],
      [52, 'inside', true],
    ],
  )
  assert.deepEqual(inLoop.unread, ['loop'])
  // Line 18 holds only the first branch of a conditional expression. Each call is inside a lambda.
  const release = conditions('domains/graph/_owner_release.py::release', 18)
  assert.deepEqual(
    release.conditions.map((c) => [c.test, c.how, c.holds]),
    [['reclaim', 'inside', true]],
  )
  assert.deepEqual(release.inputs, [])
  assert.deepEqual(release.unread, [])
  assert.deepEqual(
    release.calls.map((call) => call.unread),
    [['nested'], ['nested']],
  )

  // A ladder of guards with an early return. The text of each line is in evidence.bodies.
  const failure = file + '_failure_record'
  const body = bundle.evidence.bodies[failure]
  const text = (line) => body.text[line - body.line].trim()
  assert.match(text(174), /^if record\.outcome != "active" or record\.owner_run_id/)
  assert.equal(
    text(176),
    'return record, FailureDisposition("lost_fence", failed_count(conn, node_id), reason)',
  )
  assert.match(text(181), /^if record\.max_node_attempts > 1 and record\.start_state not in/)
  const guards = [
    [163, 'after', false],
    [165, 'after', false],
    [171, 'after', false],
  ]
  const at176 = conditions(failure, 176)
  assert.deepEqual(
    brief(at176).map((c) => [c[1][0], c[2], c[3]]),
    [...guards, [174, 'inside', true]],
  )
  assert.deepEqual(
    at176.conditions.map((c) => c.exit),
    ['raise', 'return', 'return', 'return'],
  )
  assert.deepEqual(at176.inputs, [{ name: 'record', at: [162, 162] }])
  assert.deepEqual(at176.unread, [])
  const at181 = conditions(failure, 181)
  assert.deepEqual(
    brief(at181).map((c) => [c[1][0], c[2], c[3]]),
    [...guards, [174, 'after', false], [178, 'after', false], [181, 'is', null]],
  )
  assert.deepEqual(at181.inputs, [
    { name: 'record', at: [162, 162] },
    { name: 'node_id', at: [170, 170] },
    { name: 'query', at: [177, 177] },
  ])
  assert.deepEqual(sites(at181), [[`${finish} domains/graph/_task_attempts.py:261`, [], []]])
  assert.deepEqual(at181.unread, [])

  // A class, a test, an unknown id and a line outside the definition have no answer.
  const klass = graph.defs.find((def) => def.kind === 'class' && !def.test)
  const unit = graph.defs.find((def) => def.test && def.kind !== 'class')
  assert.equal(conditions(klass.id, klass.h.line), null)
  assert.equal(conditions(unit.id, unit.h.line), null)
  assert.equal(conditions(file + '_no_such_function', 200), null)
  assert.equal(conditions(counted, 1), null)
})

test('conditions name each reason once, in a fixed order, and list only callers that have flow', () => {
  const flow = (unread) => ({ decisions: [], assigns: [], rebinds: [], spans: [], unread })
  const place = { path: 'a.py', line: 1, end: 9, sig: '' }
  const caller = (def, line) => ({ path: 'a.py', line, call: true, def })
  const small = {
    nodes: [],
    defs: [
      {
        id: 'a.py::callee',
        h: place,
        flow: flow([
          { at: [2, 6], why: 'exit' },
          { at: [3, 4], why: 'loop' },
          { at: [4, 4], why: 'nested' },
          { at: [6, 6], why: 'loop' },
          ...['exit', 'part', 'operand', 'nested', 'match', 'handler', 'loop'].map((why) => ({
            at: [8, 8],
            why,
          })),
        ]),
        callers: [caller('a.py::Holder', 12), caller(null, 30), caller('a.py::user', 22)],
      },
      { id: 'a.py::user', h: { ...place, line: 20, end: 25 }, flow: flow([]), callers: [] },
      // A changed class has no flow, so a call in its body is not listed.
      { id: 'a.py::Holder', h: { ...place, line: 10, end: 15 }, callers: [] },
    ],
  }
  const { conditions } = Crumb.query(small, { threads: [] })
  const unread = (line) => conditions('a.py::callee', line).unread
  assert.deepEqual(unread(1), [])
  assert.deepEqual(unread(2), ['exit'])
  assert.deepEqual(unread(3), ['loop', 'exit'])
  assert.deepEqual(unread(4), ['loop', 'nested', 'exit'])
  assert.deepEqual(unread(6), ['loop', 'exit'])
  assert.deepEqual(unread(7), [])
  // The seven words of one line come back in the order of the language, not in the order of the document.
  assert.deepEqual(unread(8), ['loop', 'handler', 'match', 'nested', 'operand', 'part', 'exit'])
  assert.deepEqual(conditions('a.py::callee', 1).calls, [
    { def: 'a.py::user', path: 'a.py', line: 22, conditions: [], inputs: [], unread: [] },
  ])
})

test('a flow without unread comes from an older reader and gives no answer', () => {
  const old = { decisions: [], assigns: [], rebinds: [], spans: [] }
  const place = { path: 'a.py', line: 1, end: 9, sig: '' }
  const small = {
    nodes: [],
    defs: [
      { id: 'a.py::old', h: place, flow: old, callers: [] },
      {
        id: 'a.py::new',
        h: { ...place, line: 20, end: 25 },
        flow: { ...old, unread: [] },
        callers: [{ path: 'a.py', line: 3, call: true, def: 'a.py::old' }],
      },
    ],
  }
  const { conditions } = Crumb.query(small, { threads: [] })
  // The document cannot say where a condition is missing, so the language states no list.
  assert.equal(conditions('a.py::old', 3), null)
  // A call site in such a definition is not listed.
  const found = conditions('a.py::new', 21)
  assert.deepEqual([found.conditions, found.unread, found.calls], [[], [], []])
})

test('the graph holds flow for each definition that has a body in head', () => {
  const withFlow = graph.defs.filter((def) => def.flow)
  assert.ok(withFlow.length > 0)
  for (const def of graph.defs) {
    const has = def.kind !== 'class' && !def.test && !!def.h
    assert.equal(!!def.flow, has, def.id)
  }
  const ids = withFlow.map((def) => def.id).sort()
  assert.deepEqual(Object.keys(bundle.evidence.bodies).sort(), ids)
  for (const def of withFlow) {
    const body = bundle.evidence.bodies[def.id]
    assert.equal(body.line, def.h.line, def.id)
    assert.equal(body.text.length, def.h.end - def.h.line + 1, def.id)
  }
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
  assert.deepEqual(Object.keys(bundle.evidence), ['format', 'base', 'head', 'hunks', 'bodies'])
  assert.equal(bundle.reasons, reasons)
})
