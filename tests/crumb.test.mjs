import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const read = (name) => readFileSync(new URL('../prototypes/crumb/' + name, import.meta.url), 'utf8')

// Exercise the same parser as the downloadable HTML. Only run the checked-in
// script here. The .crumb files are inputs to compile, never JavaScript.
const html = read('index.html')
const script = html.match(/<script id="crumb-model">([\s\S]*?)<\/script>/)[1]
const { compile, examples } = runInNewContext(script + '\n;({compile, examples})')
const checkout = read('checkout.crumb').trimEnd()
const retry = read('retry.crumb').trimEnd()

test('the offline editor starts with the published examples', () => {
  assert.equal(examples.checkout, checkout)
  assert.equal(examples.retry, retry)
})

test('the same crusts can yield a different recovery when payment moves first', () => {
  const original = compile(checkout)
  const { before, after } = original.cases.get('decline')
  assert.equal(before.steps.at(-1).source, 'hold')
  assert.deepEqual(
    Array.from(after.steps, (s) => [s.id, s.kind]),
    [
      ['pay', 'failed'],
      ['hold', 'skipped'],
      ['undo', 'missing'],
    ],
  )
  const fixed = compile(checkout.replace('after pay hold', 'after hold pay'))
  assert.deepEqual(fixed.offers, original.offers)
  assert.deepEqual(fixed.cases.get('decline').after.steps, before.steps)
})

test('a same-named term from another owner cannot supply the missing hold', () => {
  const model = checkout
    .replace('term Stock.Hold', 'term Orders.Hold "Other hold"\nterm Stock.Hold')
    .replace('given Orders.Order', 'given Orders.Order Orders.Hold')
  const recovery = compile(model).cases.get('decline').after.steps.at(-1)
  assert.equal(recovery.op.input, 'Stock.Hold')
  assert.equal(recovery.kind, 'missing')
})

test('a second attempt supplies completion without replacing the first failure', () => {
  const { steps } = compile(retry).cases.get('retry').after
  assert.equal(steps[1].op, steps[3].op)
  assert.equal(steps[2].source, 'open')
  assert.equal(steps[2].effect.reply, 'pending')
  assert.equal(steps[4].source, 'again')
})

test('an unknown baseline and an explicit no-write are different facts', () => {
  const { before, after } = compile(retry).cases.get('unknown')
  assert.equal(before.unknown, true)
  assert.equal(before.steps.length, 0)
  const { reply, changes } = after.steps.at(-1).effect
  assert.equal(reply, 'unknown_start')
  assert.deepEqual(
    Array.from(changes, (c) => [c.term, c.from, c.to]),
    [
      ['Graph.Attempt', 'active', undefined],
      ['Graph.Task', 'running', undefined],
    ],
  )
})

test('invalid edits identify the line instead of inventing a crossing or a write', () => {
  assert.throws(
    () => compile(checkout.replace('-> Stock.reserve', '-> Stock.private')),
    /Line \d+: Stock.private is not offered/,
  )
  assert.throws(
    () => compile(retry.replace('set decide', 'set run')),
    /Line \d+: Only the term owner/,
  )
  assert.throws(
    () =>
      compile(
        checkout.replace('after pay hold', 'after pay hold\n    set hold Stock.Hold new -> held'),
      ),
    /Line \d+: Do not assign an outcome to hold on this skipped step/,
  )
})
