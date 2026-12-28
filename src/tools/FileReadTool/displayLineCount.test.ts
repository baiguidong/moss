import assert from 'node:assert/strict'
import { test } from 'node:test'
import { displayLineCount } from './displayLineCount.js'

test('a final newline ends the last displayed line without erasing real blank lines', () => {
  const count = (content: string, numLines: number, totalLines = numLines, startLine = 1) =>
    displayLineCount({ content, numLines, totalLines, startLine })
  assert.equal(count('one\ntwo\n', 3), 2)
  assert.equal(count('one\ntwo', 2), 2)
  assert.equal(count('one\n\n', 3), 2)
  assert.equal(count('one\r\n', 2), 1)
  assert.equal(count('\n', 2), 1)
  assert.equal(count('', 1), 1)
  assert.equal(count('', 0, 2, 4), 0)
  assert.equal(count('one\n', 2, 4), 2)
  assert.equal(count('two\n', 2, 3, 2), 1)
})
