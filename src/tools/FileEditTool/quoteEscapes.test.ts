import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findActualString, preserveQuoteStyle } from './utils.js'

test('escaped quotes match their actual spelling without changing new code', () => {
  const code = "const name = 'one' + \"two\""
  for (const [search, original] of [
    ['don\\u2019t', 'don’t'],
    ['\\u2018test\\u2019', '‘test’'],
    ['\\u201Ctest\\u201d', '“test”'],
  ] as const) {
    assert.equal(findActualString('before ' + original + ' after', search), original)
    assert.equal(preserveQuoteStyle(search, original, code), code)
  }
})

test('exact source escapes win and other backslash sequences stay literal', () => {
  const literal = 'don\\u2019t'
  assert.equal(findActualString('don’t ' + literal, literal), literal)
  assert.equal(findActualString('don’t', 'don\\\\u2019t'), null)
  assert.equal(findActualString('don’t', 'don\\u{2019}t'), null)
  assert.equal(findActualString('don’t', 'don\\U2019t'), null)
  assert.equal(preserveQuoteStyle("don't", 'don’t', "won't"), 'won’t')
})
