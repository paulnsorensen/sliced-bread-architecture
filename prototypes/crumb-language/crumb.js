'use strict'
// Crumb, the language. This file reads the text notation, applies the rules that bind it to a
// graph document, and answers questions about the graph. SPEC.md defines each part.
// It runs in Node and in a browser. It has no dependency, draws nothing and knows no review.
;(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.Crumb = factory()
})(typeof self !== 'undefined' ? self : this, function () {
  const FORMAT = 'crumb-graph/1'

  // The change state of a node: its mark and its words.
  const CHANGE = {
    added: ['+', 'new'],
    removed: ['−', 'removed'],
    moved: ['→', 'moved'],
    signature: ['~', 'signature changed'],
    body: ['~', 'body changed'],
    doc: ['·', 'comment only'],
    layout: ['·', 'layout only'],
    same: ['=', 'not changed'],
  }
  // A change of these kinds needs no explanation.
  const MINOR = new Set(['doc', 'layout'])
  // How the reasons cover one changed definition.
  const COVER = {
    thread: 'A step on a thread',
    reach: 'Called from a thread step',
    test: 'Named by a test',
    none: 'Not explained',
    gone: 'Removed',
    minor: 'Comment or layout only',
  }

  // ---------------------------------------------------------------- the text notation
  // Each keyword: the block it belongs to and the number of values it needs.
  const WORDS = {
    purpose: ['top', 2],
    term: ['top', 3],
    thread: ['top', 2],
    case: ['top', 3],
    step: ['thread', 3],
    given: ['case', 1],
    before: ['case', 1],
    after: ['case', 1],
    at: ['case', 3],
    set: ['case', 5],
    keep: ['case', 3],
    skip: ['case', 1],
    test: ['case', 1],
  }

  // Read the reasons that a person wrote. Each error starts with the line number.
  function parse(text) {
    const reasons = { purposes: {}, terms: [], threads: [], cases: [], errors: [] }
    let block = null
    let open = null
    text.split('\n').forEach((raw, index) => {
      const line = raw.trim()
      if (!line || line.startsWith('#')) return
      const number = index + 1
      const [key, ...quoted] = line.match(/"[^"]*"|\S+/g)
      const args = quoted.map((word) => word.replace(/^"+|"+$/g, ''))
      const fail = (message) => reasons.errors.push(`Line ${number}: ${message}`)
      const word = Object.hasOwn(WORDS, key) ? WORDS[key] : null
      if (!word) return fail(`\`${key}\` is not a keyword.`)
      const [where, needs] = word
      if (where !== 'top' && where !== block) return fail(`\`${key}\` must follow a ${where}.`)
      if (args.length < needs) return fail(`\`${key}\` needs ${needs} values.`)
      const [a, b, c, d, e] = args
      if (key === 'purpose') reasons.purposes[a] = b
      else if (key === 'term') {
        const ref = d === 'at' && e ? e : null
        reasons.terms.push({ name: a, owner: b, says: c, ref, line: number })
      } else if (key === 'thread') {
        block = 'thread'
        reasons.threads.push((open = { id: a, name: b, steps: [], line: number }))
      } else if (key === 'case') {
        block = 'case'
        open = { id: a, thread: b, name: c, given: '', before: null, after: null }
        reasons.cases.push(Object.assign(open, { marks: [], tests: [], line: number }))
      } else if (key === 'step') open.steps.push({ id: a, ref: b, says: c, line: number })
      else if (key === 'given') open.given = a
      else if (key === 'before' || key === 'after') open[key] = { end: a, says: b || '' }
      else if (key === 'test') open.tests.push({ ref: a, line: number })
      else if (key === 'skip') open.marks.push({ kind: key, step: a, says: b || '', line: number })
      else if (key === 'keep')
        open.marks.push({ kind: key, step: a, term: b, from: c, line: number })
      else if (key === 'at') {
        if (!/^\d+$/.test(b)) return fail('`at` needs a line number after the step.')
        open.marks.push({ kind: key, step: a, at: Number(b), says: c, line: number })
      } else {
        if (d !== '->') return fail('`set` needs `->` between the two states.')
        open.marks.push({ kind: key, step: a, term: b, from: c, to: e, line: number })
      }
    })
    return reasons
  }

  // ---------------------------------------------------------------- the rules
  // Bind the reasons to a graph document. A name that the graph does not hold is an error.
  function bind(graph, reasons) {
    const errors = [...reasons.errors]
    const changed = new Map(graph.defs.map((def) => [def.id, def]))
    const kindOf = new Map(graph.nodes.map((node) => [node.name, node.kind]))
    const scope = graph.partial
      ? 'in this graph document, which holds a part of the index'
      : 'after the change'
    const find = (ref) => {
      const cut = ref.indexOf('::')
      const path = ref.slice(0, cut)
      const qual = ref.slice(cut + 2)
      const file = cut > 0 && Object.hasOwn(graph.index, path) ? graph.index[path] : null
      const row = file && file.defs.find((entry) => entry[0] === qual)
      if (!row) return null
      return { path, qual, node: file.node, start: row[2], end: row[3], ...(row[4] || {}) }
    }

    const onThread = {}
    const threads = reasons.threads.map((thread) => ({
      ...thread,
      steps: thread.steps.map((step) => {
        const hit = find(step.ref)
        if (!hit) {
          errors.push(`Line ${step.line}: ${step.ref} is not in the source ${scope}.`)
          return step
        }
        ;(onThread[step.ref] = onThread[step.ref] || []).push(thread.id)
        return {
          ...step,
          def: changed.has(step.ref) ? step.ref : null,
          node: hit.node,
          at: [hit.start, hit.end],
          sig: hit.sig,
          path: hit.path,
          qual: hit.qual,
        }
      }),
    }))

    const threadBy = new Map(threads.map((thread) => [thread.id, thread]))
    const cases = reasons.cases.map((item) => {
      const thread = threadBy.get(item.thread)
      if (!thread) {
        errors.push(`Line ${item.line}: thread ${item.thread} is not declared.`)
        return item
      }
      const stepBy = new Map(thread.steps.map((step) => [step.id, step]))
      for (const mark of item.marks) {
        const step = stepBy.get(mark.step)
        if (!step) {
          errors.push(`Line ${mark.line}: step ${mark.step} is not in thread ${thread.id}.`)
        } else if (mark.kind === 'at' && step.at) {
          const [first, last] = step.at
          if (mark.at < first || mark.at > last) {
            const range = `${step.ref} (${first}-${last})`
            errors.push(`Line ${mark.line}: line ${mark.at} is outside ${range}.`)
          }
        }
      }
      const tests = item.tests.map((test) => {
        const hit = find(test.ref)
        if (!hit || kindOf.get(hit.node) !== 'tests') {
          errors.push(`Line ${test.line}: ${test.ref} is not a test ${scope}.`)
          return test
        }
        const def = changed.get(test.ref)
        return { ...test, at: hit.start, changed: !!def, new: !!def && def.change === 'added' }
      })
      return { ...item, tests }
    })

    const terms = reasons.terms.map((term) => {
      if (!term.ref) return term
      const hit = find(term.ref)
      if (!hit) {
        errors.push(`Line ${term.line}: ${term.ref} is not in the source ${scope}.`)
        return term
      }
      return {
        ...term,
        def: changed.has(term.ref) ? term.ref : null,
        at: hit.start,
        fields: hit.fields || {},
        model: hit.model || null,
      }
    })

    return { purposes: reasons.purposes, terms, threads, cases, onThread, errors }
  }

  const check = (graph, text) => bind(graph, parse(text))

  // ---------------------------------------------------------------- questions about the graph
  function query(graph, model) {
    const byId = new Map(graph.defs.map((def) => [def.id, def]))
    const nodeBy = new Map(graph.nodes.map((node) => [node.name, node]))

    // The changed definitions that are a step on a thread, and those a step calls.
    const stepDefs = new Set()
    for (const thread of model.threads) {
      for (const step of thread.steps) if (step.def) stepDefs.add(step.def)
    }
    const reach = new Set(stepDefs)
    for (const stack = [...stepDefs]; stack.length;) {
      const def = byId.get(stack.pop())
      for (const use of (def && def.uses) || []) {
        if (!reach.has(use)) {
          reach.add(use)
          stack.push(use)
        }
      }
    }
    const cover = (def) => {
      if (MINOR.has(def.change)) return 'minor'
      if (def.change === 'removed') return 'gone'
      if (stepDefs.has(def.id)) return 'thread'
      if (reach.has(def.id)) return 'reach'
      return def.testCount[1] ? 'test' : 'none'
    }

    // Another slice calls these definitions, but no crust exports them.
    const pastCrust = graph.defs.filter(
      (def) =>
        !def.test &&
        !def.public &&
        def.change !== 'removed' &&
        (nodeBy.get(def.node) || {}).kind === 'slice' &&
        def.callers.some((caller) => caller.call && caller.node !== def.node),
    )

    // How many layers of allowed dependencies are below a slice.
    const depths = new Map()
    function depth(name, seen = new Set()) {
      if (depths.has(name)) return depths.get(name)
      if (seen.has(name)) return 0
      seen.add(name)
      const node = nodeBy.get(name)
      const below = node && node.may.length ? node.may.map((may) => depth(may, seen)) : []
      const value = below.length ? 1 + Math.max(...below) : 0
      depths.set(name, value)
      return value
    }

    return { stepDefs, reach, cover, pastCrust, depth }
  }

  return { FORMAT, CHANGE, MINOR, COVER, parse, bind, check, query }
})

// Command line: node crumb.js check <graph.json> <file.crumb>
if (typeof require === 'function' && typeof module === 'object' && require.main === module) {
  const fs = require('node:fs')
  const [command, graphFile, textFile] = process.argv.slice(2)
  if (command !== 'check' || !graphFile || !textFile) {
    console.error('Usage: node crumb.js check <graph.json> <file.crumb>')
    process.exit(2)
  }
  const graph = JSON.parse(fs.readFileSync(graphFile, 'utf8'))
  if (graph.format !== module.exports.FORMAT) {
    console.error(`error: ${graphFile} is not a ${module.exports.FORMAT} document.`)
    process.exit(1)
  }
  const model = module.exports.check(graph, fs.readFileSync(textFile, 'utf8'))
  for (const error of model.errors) console.error('error: ' + error)
  if (model.errors.length) process.exit(1)
  const steps = model.threads.reduce((sum, thread) => sum + thread.steps.length, 0)
  console.log(
    `${model.threads.length} threads, ${steps} steps, ${model.cases.length} cases and ` +
      `${model.terms.length} terms match ${graph.source.repo} at ${graph.source.head.slice(0, 8)}.`,
  )
}
