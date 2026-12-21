import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import Crumb from '../prototypes/crumb-language/crumb.js'

const reader = fileURLToPath(new URL('../prototypes/crumb-reader-python/read.py', import.meta.url))

const MODULE = `"""Fixture."""


def ladder(a, b):
    if a > 1:
        x = 1
    elif b:
        x = 2
    else:
        x = 3
    return x


def guard(row):
    if row is None:
        return 0
    total = row.size
    return total


def strict(value):
    if value:
        out = value
    else:
        raise ValueError("no")
    return out


def pick(n, m):
    label = (
        "a"
        if n == 1
        else "b"
        if m
        else "c"
    )
    return label


def spin(items):
    k = 0
    while k < len(items):
        k += 1
    return k


def outer(flag):
    def inner(z):
        if z:
            return 1
        return 2
    return inner if flag else None


def mixed(rows):
    row = 0
    for row in rows:
        pass
    call(
        row,
        1,
    )
    return row


class Box:
    def size(self, n):
        return 1 if n else 0
`

// One function for each rule of the reader that a review found wrong or missing.
const MORE = `"""More fixtures."""


def param(limit=None):
    if limit is None:
        limit = 10
    if limit > 3:
        go()


def every(a, /, b, *rest, c, **more):
    return a


def comp(xs):
    x = 0
    return [1 if x > 0 else 2 for x in xs]


def shadow(v):
    helper = None
    if v:
        def helper():
            return 1
    if helper:
        return helper()
    return 0


def binds(v, fallback):
    handler = fallback
    match v:
        case {"h": handler}:
            pass
    if handler:
        return handler
    return None


def patterns(v):
    match v:
        case [first, *others]:
            pass
        case {"k": 1, **extra}:
            pass
        case str() as text:
            pass
    return v


def ife(flag):
    result = compute(1,
                     2) if flag else None
    return result


def wide(flag):
    label = (
        "éééééééééééééééééééé" if flag else None
    )
    return label


def noted(flag):
    value = call(
        first()  # the usual value
        if flag
        else second(),  # the other value
    )
    return value


def guarded(path):
    with open(path) as fh:
        if not fh:
            return None
    data = read(path)
    return data


def nested_exit(a, b):
    if a:
        if b:
            return 1
        else:
            return 2
    tail()


def each(rows):
    for row in rows:
        send(row)
    else:
        none()
    return 0


def tryer(a):
    try:
        if a:
            raise ValueError
        work()
    except ValueError:
        handle()
    else:
        fine()
    after()


def elifs(a, b):
    if a:
        return 1
    elif b:
        return 2
    last()


def plain(a, b):
    if a:
        return
    if b:
        return
    x = 1


def matcher(v):
    match v:
        case 1:
            if v:
                return 0
            z()
    return 1


def lam(a):
    f = lambda y: 1 if y else 2
    return f


def operands(a, b, xs):
    if (a and
            b):
        go()
    return [
        x
        for x in xs
    ]


def twice(a, b):
    with ctx():
        if a:
            return 1
    mid()
    with ctx():
        if b:
            return 2
    end()


def walk(items):
    for item in items:
        with open(item) as fh:
            if not fh:
                continue
        use(item)
    done()


def target(n):
    return n


def sender(items):
    for item in items:
        target(item)


def until(items):
    while items:
        if items.pop():
            break
    else:
        empty()
    return 0


def leave(items):
    while items:
        if items.pop():
            return 1
    else:
        empty()


def fail(items):
    while items:
        if items.pop():
            raise ValueError
    else:
        empty()


def again(items):
    while items:
        if items.pop():
            continue
        use(items)
    else:
        empty()


def scoped(items):
    while items:
        def stop():
            return 1
        items.pop()
    else:
        empty()


def mixed_first(c):
    result = compute(1,
                     2) if c else 0
    return result


def mixed_last(c):
    total = (first() if c else
             second()) + other()
    return total


def one_line(a, b, c):
    x = a if c else b
    return x


def nonlocal_bind():
    x = 0
    def bump():
        nonlocal x
        x = 1
    bump()
    if x:
        return 1
    return 0


def deco_bind():
    flag = False
    @register(flag := True)
    def f(): ...
    if flag:
        return 1
    return 0


def scope_binds():
    lim = 1
    base = object
    n = 0
    def f(v=(lim := 5)):
        return v
    class Holder((base := dict)):
        pass
    g = lambda v=(n := 2): v
    if lim and base and n:
        return g
    return f


def branch_only(a):
    if a:
        x = 1
    else:
        if x:
            return 1
    return 0


def same_part(a):
    if a:
        x = load()
        if x:
            return 1
    return 0
`

// A `type` statement needs Python 3.12. An older Python cannot read this file, so the fixture leaves it out.
const ALIAS = `def alias_bind():
    x = 1
    type x = int
    if x:
        return 1
    return 0
`
const minor = Number(
  /^Python 3\.(\d+)/.exec(spawnSync('python3', ['--version'], { encoding: 'utf8' }).stdout)?.[1],
)
const hasTypeAlias = minor >= 12

const SLICES = `[[slice]]
name = "pkg"
paths = ["src/pkg"]
crust = ["src/pkg/__init__.py"]
`

// The fixture must not depend on the Git configuration of the machine, or on a Git hook that runs the tests.
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
for (const name of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE']) delete env[name]

function run(folder, ...args) {
  const done = spawnSync(args[0], args.slice(1), { cwd: folder, encoding: 'utf8', env })
  assert.equal(done.status, 0, done.stderr)
  return done.stdout
}

// In `shadowed` the parameter hides the import. In `plain` the name is the import.
const SHADOW = `from .mod import guard


def shadowed(guard):
    return guard(1)


def plain():
    return guard(None)
`
function put(folder, path, text) {
  mkdirSync(dirname(join(folder, path)), { recursive: true })
  writeFileSync(join(folder, path), text)
}

function readChange() {
  const folder = mkdtempSync(join(tmpdir(), 'crumb-reader-'))
  try {
    const git = (...args) =>
      run(folder, 'git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args)
    git('init', '-q')
    put(folder, 'slices.toml', SLICES)
    put(folder, 'src/pkg/__init__.py', '"""Package."""\n')
    put(folder, 'src/pkg/mod.py', 'def gone(a):\n    if a:\n        return 1\n    return 2\n')
    put(folder, 'tests/test_mod.py', 'def test_old():\n    assert True\n')
    git('add', '.')
    git('commit', '-q', '-m', 'base')
    put(folder, 'src/pkg/mod.py', MODULE)
    put(folder, 'src/pkg/more.py', MORE)
    if (hasTypeAlias) put(folder, 'src/pkg/alias.py', ALIAS)
    // Git writes this path in quotes in the diff header, because it has a byte above 127.
    put(folder, 'src/pkg/café.py', 'def brew():\n    return 1\n')
    put(folder, 'src/pkg/shadow.py', SHADOW)
    put(folder, 'tests/test_mod.py', 'def test_new(a):\n    return 1 if a else 2\n')
    git('add', '.')
    git('commit', '-q', '-m', 'head')
    const out = join(folder, 'out')
    mkdirSync(out)
    const graphFile = join(out, 'graph.json')
    const evidenceFile = join(out, 'evidence.json')
    run(
      folder,
      'python3',
      reader,
      '--repo',
      folder,
      '--base',
      'HEAD~1',
      '--head',
      'HEAD',
      '--name',
      'pkg',
      '--graph',
      graphFile,
      '--evidence',
      evidenceFile,
    )
    return {
      graph: JSON.parse(readFileSync(graphFile, 'utf8')),
      evidence: JSON.parse(readFileSync(evidenceFile, 'utf8')),
    }
  } finally {
    rmSync(folder, { recursive: true })
  }
}

const { graph, evidence } = readChange()
const flowOf = (name, file = 'mod') =>
  graph.defs.find((def) => def.id === `src/pkg/${file}.py::${name}`).flow
const decision = (fields) => ({
  kind: 'if',
  exit: null,
  exitNo: null,
  rest: null,
  no: null,
  ...fields,
})

// A function of MORE: its flow, the number of one of its lines, and the answer of the language for a line.
const more = (name) => flowOf(name, 'more')
const rows = MORE.split('\n')
function line(name, text) {
  const start = rows.findIndex((row) => row.startsWith(`def ${name}(`))
  const offset = rows.slice(start).findIndex((row) => row.trim() === text)
  assert.ok(start >= 0 && offset >= 0, `${name}: ${text}`)
  return start + offset + 1
}
const { conditions } = Crumb.query(graph, { threads: [] })
const ask = (name, text) => conditions(`src/pkg/more.py::${name}`, line(name, text))
const brief = (found) => found.conditions.map((c) => [c.test, c.how, c.holds])

test('the reader writes the version 0.3 and keeps the format', () => {
  assert.equal(graph.format, 'crumb-graph/1')
  assert.equal(graph.reader.version, '0.3')
  assert.deepEqual(Object.keys(evidence), ['format', 'base', 'head', 'hunks', 'bodies'])
})

test('if, elif and else are three assignments and two decisions', () => {
  assert.deepEqual(flowOf('ladder'), {
    decisions: [
      decision({ at: [5, 5], test: 'a > 1', reads: ['a'], yes: [6, 6], no: [7, 10] }),
      decision({ at: [7, 7], test: 'b', reads: ['b'], yes: [8, 8], no: [10, 10] }),
    ],
    assigns: [
      { name: 'x', at: [6, 6] },
      { name: 'x', at: [8, 8] },
      { name: 'x', at: [10, 10] },
    ],
    rebinds: ['a', 'b'],
    spans: [],
    unread: [],
  })
})

test('a guard with an early return states the lines after it', () => {
  assert.deepEqual(flowOf('guard'), {
    decisions: [
      decision({
        at: [15, 15],
        test: 'row is None',
        reads: ['row'],
        yes: [16, 16],
        exit: 'return',
        rest: [17, 18],
      }),
    ],
    assigns: [{ name: 'total', at: [17, 17] }],
    rebinds: ['row'],
    spans: [],
    unread: [],
  })
})

test('an else part that raises sets exitNo', () => {
  assert.deepEqual(flowOf('strict'), {
    decisions: [
      decision({
        at: [22, 22],
        test: 'value',
        reads: ['value'],
        yes: [23, 23],
        no: [25, 25],
        exitNo: 'raise',
        rest: [26, 26],
      }),
    ],
    assigns: [{ name: 'out', at: [23, 23] }],
    rebinds: ['value'],
    spans: [],
    unread: [],
  })
})

test('a conditional expression over several lines is one span with two decisions', () => {
  assert.deepEqual(flowOf('pick'), {
    decisions: [
      decision({
        kind: 'expr',
        at: [32, 32],
        test: 'n == 1',
        reads: ['n'],
        yes: [31, 31],
        no: [33, 35],
      }),
      decision({
        kind: 'expr',
        at: [34, 34],
        test: 'm',
        reads: ['m'],
        yes: [33, 33],
        no: [35, 35],
      }),
    ],
    assigns: [{ name: 'label', at: [30, 36] }],
    rebinds: ['m', 'n'],
    spans: [[30, 36]],
    unread: [],
  })
})

test('a while statement is a decision, and an augmented assignment is a rebind', () => {
  assert.deepEqual(flowOf('spin'), {
    decisions: [
      decision({
        kind: 'while',
        at: [42, 42],
        test: 'k < len(items)',
        reads: ['items', 'k', 'len'],
        yes: [43, 43],
      }),
    ],
    assigns: [{ name: 'k', at: [41, 41] }],
    rebinds: ['items', 'k'],
    spans: [],
    unread: [],
  })
})

test('a nested definition is not read. Its name is a rebind and its lines are marked', () => {
  assert.deepEqual(flowOf('outer'), {
    decisions: [
      decision({
        kind: 'expr',
        at: [52, 52],
        test: 'flag',
        reads: ['flag'],
        yes: null,
        no: null,
      }),
    ],
    assigns: [],
    rebinds: ['flag', 'inner'],
    spans: [],
    unread: [{ at: [48, 51], why: 'nested' }],
  })
})

test('a name bound by a for loop is listed as a rebind next to its plain assignment', () => {
  assert.deepEqual(flowOf('mixed'), {
    decisions: [],
    assigns: [{ name: 'row', at: [56, 56] }],
    rebinds: ['row', 'rows'],
    spans: [[59, 62]],
    unread: [{ at: [58, 58], why: 'loop' }],
  })
})

test('each parameter is a rebind, so a parameter is not an input', () => {
  assert.deepEqual(more('every').rebinds, ['a', 'b', 'c', 'more', 'rest'])
  assert.deepEqual(more('param').rebinds, ['limit'])
  assert.deepEqual(more('param').assigns, [
    { name: 'limit', at: [line('param', 'limit = 10'), line('param', 'limit = 10')] },
  ])
  const found = ask('param', 'go()')
  assert.deepEqual(brief(found), [['limit > 3', 'inside', true]])
  assert.deepEqual(found.inputs, [])
})

test('a nested definition, a match pattern and a comprehension bind names', () => {
  assert.deepEqual(more('shadow').rebinds, ['helper', 'v'])
  assert.deepEqual(more('binds').rebinds, ['fallback', 'handler', 'v'])
  assert.deepEqual(more('patterns').rebinds, ['extra', 'first', 'others', 'text', 'v'])
  assert.deepEqual(more('comp').rebinds, ['x', 'xs'])
  // Each name has one plain assignment. That assignment is not the only source of the value.
  for (const [name, text, test] of [
    ['shadow', 'return helper()', 'helper'],
    ['binds', 'return handler', 'handler'],
    ['comp', 'return [1 if x > 0 else 2 for x in xs]', 'x > 0'],
  ]) {
    const found = ask(name, text)
    assert.deepEqual(
      found.conditions.map((c) => c.test),
      [test],
      name,
    )
    assert.deepEqual(found.inputs, [], name)
  }
})

test('the branch lines of a conditional expression hold only the branch', () => {
  // The first line also holds the assignment, and the last line also holds the condition.
  const [shared] = more('ife').decisions
  assert.deepEqual(shared.at, [
    line('ife', '2) if flag else None'),
    line('ife', '2) if flag else None'),
  ])
  assert.deepEqual([shared.yes, shared.no], [null, null])
  assert.deepEqual(brief(ask('ife', 'result = compute(1,')), [])
  assert.deepEqual(brief(ask('ife', '2) if flag else None')), [['flag', 'is', null]])
  // The reader cuts the line at a byte offset. A cut at a character offset loses the text after the branch.
  const [wide] = more('wide').decisions
  assert.deepEqual([wide.yes, wide.no], [null, null])
  // A comment or a comma after the branch, and `else` before it, are not other code.
  const [noted] = more('noted').decisions
  const yes = line('noted', 'first()  # the usual value')
  const no = line('noted', 'else second(),  # the other value')
  assert.deepEqual(
    [noted.yes, noted.no],
    [
      [yes, yes],
      [no, no],
    ],
  )
  assert.deepEqual(brief(conditions('src/pkg/more.py::noted', no)), [['flag', 'inside', false]])
  // A method on one line, from the first fixture.
  const [size] = flowOf('Box.size').decisions
  assert.deepEqual([size.yes, size.no], [null, null])
})

// One range of `unread` in a function of MORE, from the text of its first and last line.
const mark = (name, why, first, last) => ({
  at: [line(name, first), line(name, last ?? first)],
  why,
})

test('the reader marks the lines for which its conditions can be incomplete', () => {
  assert.deepEqual(more('guarded').unread, [
    mark('guarded', 'exit', 'data = read(path)', 'return data'),
  ])
  assert.deepEqual(more('nested_exit').unread, [mark('nested_exit', 'exit', 'tail()')])
  assert.deepEqual(more('each').unread, [mark('each', 'loop', 'send(row)', 'none()')])
  assert.deepEqual(more('tryer').unread, [
    mark('tryer', 'handler', 'except ValueError:', 'handle()'),
    mark('tryer', 'handler', 'fine()'),
    mark('tryer', 'exit', 'after()'),
  ])
  assert.deepEqual(more('elifs').unread, [mark('elifs', 'exit', 'last()')])
  assert.deepEqual(more('plain').unread, [])
  assert.deepEqual(more('matcher').unread, [
    mark('matcher', 'match', 'case 1:', 'z()'),
    mark('matcher', 'exit', 'return 1'),
  ])
  assert.deepEqual(more('lam').unread, [mark('lam', 'nested', 'f = lambda y: 1 if y else 2')])
  assert.deepEqual(more('lam').decisions, [])
  assert.deepEqual(more('operands').unread, [
    mark('operands', 'operand', 'b):'),
    mark('operands', 'operand', 'x', ']'),
  ])
  // Two ranges with the same word that overlap are one range.
  assert.deepEqual(more('twice').unread, [mark('twice', 'exit', 'mid()', 'end()')])
  // Two ranges with different words stay apart, in the order of their first line.
  assert.deepEqual(more('walk').unread, [
    mark('walk', 'loop', 'with open(item) as fh:', 'use(item)'),
    mark('walk', 'exit', 'use(item)', 'done()'),
  ])
  assert.deepEqual(more('shadow').unread, [mark('shadow', 'nested', 'def helper():', 'return 1')])
})

test('the answer for a line says where the reader can miss a condition', () => {
  const unread = (name, text) => ask(name, text).unread
  // A guard that leaves a nested block decides the lines after that block. No decision states it.
  const after = ask('guarded', 'data = read(path)')
  assert.deepEqual([brief(after), after.unread], [[], ['exit']])
  const both = ask('nested_exit', 'tail()')
  assert.deepEqual([brief(both), both.unread], [[], ['exit']])
  const chain = ask('elifs', 'last()')
  assert.deepEqual([brief(chain), chain.unread], [[['a', 'after', false]], ['exit']])
  assert.deepEqual(unread('each', 'send(row)'), ['loop'])
  assert.deepEqual(unread('tryer', 'handle()'), ['handler'])
  assert.deepEqual(unread('tryer', 'fine()'), ['handler'])
  assert.deepEqual(unread('matcher', 'z()'), ['match'])
  assert.deepEqual(unread('lam', 'f = lambda y: 1 if y else 2'), ['nested'])
  assert.deepEqual(unread('operands', 'b):'), ['operand'])
  assert.deepEqual(unread('operands', 'if (a and'), [])
  // A line can be in ranges of several kinds. The words have a fixed order.
  assert.deepEqual(unread('walk', 'use(item)'), ['loop', 'exit'])
  // A plain ladder of guards at the level of the function is read in full.
  const ladder = ask('plain', 'x = 1')
  assert.deepEqual(brief(ladder), [
    ['a', 'after', false],
    ['b', 'after', false],
  ])
  assert.deepEqual(ladder.unread, [])
  assert.deepEqual(unread('tryer', 'work()'), [])
  // A call site states the same field for the line of the call.
  const called = conditions('src/pkg/more.py::target', line('target', 'return n'))
  assert.deepEqual(called.unread, [])
  assert.deepEqual(called.calls, [
    {
      def: 'src/pkg/more.py::sender',
      path: 'src/pkg/more.py',
      line: line('sender', 'target(item)'),
      conditions: [],
      inputs: [],
      unread: ['loop'],
    },
  ])
})

test('the else part of a while statement is marked when the loop can end in another way', () => {
  // The else part runs only when the condition is false. A break, a return or a raise ends the loop before that.
  assert.deepEqual(more('until').unread, [mark('until', 'exit', 'empty()', 'return 0')])
  assert.deepEqual(more('leave').unread, [mark('leave', 'exit', 'empty()')])
  assert.deepEqual(more('fail').unread, [mark('fail', 'exit', 'empty()')])
  for (const name of ['until', 'leave', 'fail']) {
    const found = ask(name, 'empty()')
    assert.deepEqual([brief(found), found.unread], [[['items', 'inside', false]], ['exit']], name)
  }
  // A continue goes back to the condition, so the condition alone decides the else part.
  assert.deepEqual(more('again').unread, [])
  const whole = ask('again', 'empty()')
  assert.deepEqual([brief(whole), whole.unread], [[['items', 'inside', false]], []])
  // A return in a nested function does not end the loop.
  assert.deepEqual(more('scoped').unread, [mark('scoped', 'nested', 'def stop():', 'return 1')])
  assert.deepEqual(ask('scoped', 'empty()').unread, [])
})

test('a line that holds a branch of a conditional expression and other code is marked', () => {
  // The first line holds the assignment and the start of the first branch. The last line holds the condition.
  const start = 'result = compute(1,'
  assert.deepEqual(more('mixed_first').unread, [mark('mixed_first', 'part', start)])
  const first = ask('mixed_first', start)
  assert.deepEqual([brief(first), first.unread], [[], ['part']])
  const held = ask('mixed_first', '2) if c else 0')
  assert.deepEqual([brief(held), held.unread], [[['c', 'is', null]], []])
  assert.deepEqual(ask('mixed_first', 'return result').unread, [])
  // The last line holds the end of the second branch and a call that always runs.
  const end = 'second()) + other()'
  assert.deepEqual(more('mixed_last').unread, [mark('mixed_last', 'part', end)])
  const last = ask('mixed_last', end)
  assert.deepEqual([brief(last), last.unread], [[], ['part']])
  // A conditional expression on one line gets no mark, because the line is the condition.
  assert.deepEqual(more('one_line').unread, [])
  const one = ask('one_line', 'x = a if c else b')
  assert.deepEqual([brief(one), one.unread], [[['c', 'is', null]], []])
  assert.deepEqual(more('wide').unread, [])
  // A line that holds only a branch gets no mark.
  assert.deepEqual(more('noted').unread, [])
  // The older fixture has the same form as the first one.
  assert.deepEqual(ask('ife', start).unread, ['part'])
})

test('a nested function, lambda or class can bind a name of the definition', () => {
  // A `nonlocal` statement inside a nested function binds a name of the definition.
  assert.deepEqual(more('nonlocal_bind').rebinds, ['bump', 'x'])
  // A decorator, a default and a base of a nested scope run in the definition. So does a walrus in them.
  assert.deepEqual(more('deco_bind').rebinds, ['f', 'flag'])
  assert.deepEqual(more('scope_binds').rebinds, ['Holder', 'base', 'f', 'lim', 'n'])
  // Each name has one plain assignment. That assignment is not the only source of the value.
  for (const [name, text, test] of [
    ['nonlocal_bind', 'if x:', 'x'],
    ['deco_bind', 'if flag:', 'flag'],
    ['scope_binds', 'if lim and base and n:', 'lim and base and n'],
  ]) {
    const found = ask(name, text)
    assert.deepEqual(brief(found), [[test, 'is', null]], name)
    assert.deepEqual(found.inputs, [], name)
  }
})

test(
  'a type alias statement binds a name of the definition',
  { skip: hasTypeAlias ? false : 'python3 is older than 3.12' },
  () => {
    assert.deepEqual(flowOf('alias_bind', 'alias').rebinds, ['x'])
    const found = conditions('src/pkg/alias.py::alias_bind', 4)
    assert.deepEqual(brief(found), [['x', 'is', null]])
    // The one plain assignment is not the only source of the value.
    assert.deepEqual(found.inputs, [])
  },
)

test('an assignment in one part of a decision is no input for a condition in the other part', () => {
  // The line `x = 1` never runs before the condition in the other part.
  const other = ask('branch_only', 'if x:')
  assert.deepEqual(brief(other), [
    ['a', 'inside', false],
    ['x', 'is', null],
  ])
  assert.deepEqual(other.inputs, [])
  // In the same part, the assignment is the input.
  const same = ask('same_part', 'if x:')
  const at = line('same_part', 'x = load()')
  assert.deepEqual(same.inputs, [{ name: 'x', at: [at, at] }])
})

test('a method has flow. A class, a test and a removed function have none', () => {
  assert.deepEqual(flowOf('Box.size').decisions.length, 1)
  const byQual = Object.fromEntries(graph.defs.map((def) => [def.qual, def]))
  assert.equal(byQual.Box.kind, 'class')
  assert.equal('flow' in byQual.Box, false)
  assert.equal(byQual.gone.change, 'removed')
  assert.equal('flow' in byQual.gone, false)
  assert.equal(byQual.test_new.test, true)
  assert.equal('flow' in byQual.test_new, false)
})

test('a path that Git writes in quotes is read', () => {
  assert.ok(graph.files.some((file) => file.path === 'src/pkg/café.py'))
  assert.ok(graph.defs.some((def) => def.id === 'src/pkg/café.py::brew'))
})

test('a parameter with the name of an import is not a call of the import', () => {
  const callers = graph.defs
    .find((def) => def.id === 'src/pkg/mod.py::guard')
    .callers.map((item) => item.def)
  assert.deepEqual(callers, ['src/pkg/shadow.py::plain'])
})

test('the evidence holds the text of each definition that has flow', () => {
  const withFlow = graph.defs.filter((def) => def.flow).map((def) => def.id)
  assert.deepEqual(Object.keys(evidence.bodies).sort(), withFlow.sort())
  // The 3 are brew in café.py, and shadowed and plain in shadow.py.
  assert.equal(withFlow.length, 8 + MORE.split('\ndef ').length - 1 + (hasTypeAlias ? 1 : 0) + 3)
  assert.deepEqual(evidence.bodies['src/pkg/mod.py::guard'], {
    line: 14,
    text: [
      'def guard(row):',
      '    if row is None:',
      '        return 0',
      '    total = row.size',
      '    return total',
    ],
  })
  assert.equal(evidence.bodies['src/pkg/mod.py::Box.size'].line, 67)
})
