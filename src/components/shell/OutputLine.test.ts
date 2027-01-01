import { expect, test } from 'bun:test'
import { tryFormatJson, tryJsonFormatContent } from './OutputLine.js'

test('tool output keeps deeply nested JSON compact without hiding its contents', () => {
  for (const depth of [100, 400, 1800, 10000]) {
    const text = '['.repeat(depth) + '"visible"' + ']'.repeat(depth)
    expect(tryJsonFormatContent(text)).toBe(text)
  }
})

test('ordinary JSON still formats, including quoted brackets and escaped quotes', () => {
  const value = { message: '"['.repeat(120), status: { count: 2 } }
  expect(tryFormatJson(JSON.stringify(value))).toBe(JSON.stringify(value, null, 2))
  expect(tryFormatJson('{"id":9007199254740993}')).toBe('{"id":9007199254740993}')
  expect(tryFormatJson('[[')).toBe('[[')
})
