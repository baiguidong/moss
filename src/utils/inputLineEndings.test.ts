import { expect, test } from 'bun:test'
import { normalizeInputLineEndings } from './inputLineEndings.js'

test('pasted CRLF is one newline and intentional blank lines survive', () => {
  expect(normalizeInputLineEndings('\r\na\r\nb\r\n\r\nc\r\n')).toBe('\na\nb\n\nc\n')
  expect(normalizeInputLineEndings('a\rb\nc\r\r\nd')).toBe('a\nb\nc\n\nd')
  expect(normalizeInputLineEndings('\na\n\n    b\n')).toBe('\na\n\n    b\n')
})
