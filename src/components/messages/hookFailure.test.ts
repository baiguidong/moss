import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hookFailureText } from './hookFailure.js'

test('compact hook failures show the exception rather than the stack header', () => {
  const python = 'Traceback (most recent call last):\n  File "bad.py"\nValueError: bad input'
  const node = 'bad.js:1\nthrow new Error()\n^\nTypeError: bad input\n    at main (bad.js:1)'
  assert.equal(hookFailureText(python, false), 'ValueError: bad input')
  assert.equal(hookFailureText('Failed with non-blocking status code: ' + node, false), 'TypeError: bad input')
  assert.equal(hookFailureText('plain failure\nsecond line', false), 'plain failure')
  assert.equal(hookFailureText('Failed with non-blocking status code: No stderr output', false), '')
})

test('expanded hook failures retain the trace without terminal controls and cap output', () => {
  const trace = 'Traceback\n  File "bad.py"\nException: bad input'
  assert.equal(hookFailureText('\x1b[31m' + trace + '\x1b[0m', true), trace)
  assert.equal(hookFailureText('x'.repeat(12000), true).length, 10000)
})
