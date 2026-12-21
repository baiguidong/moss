import { expect, test } from 'bun:test'
import { ndjsonSafeStringify } from './ndjsonSafeStringify.js'

test('JSON escapes controls and format characters without changing parsed values', () => {
  const value = { text: 'A\u007f\u0085\u009f\u200b\u2060\u2028\u2029\u{e0001}Z文🙂' }
  const json = ndjsonSafeStringify(value)
  expect(json).toBe('{"text":"A\\u007f\\u0085\\u009f\\u200b\\u2060\\u2028\\u2029\\udb40\\udc01Z文🙂"}')
  expect(JSON.parse(json)).toEqual(value)
})
