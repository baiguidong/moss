import { expect, test } from 'bun:test'
import { narrowPreview } from './narrowPreview.js'

test('narrow code previews show the omitted count without altering wider previews', () => {
  const line = 'test'.repeat(2000)
  expect(narrowPreview(line, 6)).toBe(line.slice(0, 2000) + '\n... [+6000 chars]')
  expect(narrowPreview(line, 80)).toBe(line)
  expect(narrowPreview(line.slice(0, 2000), 2)).toBe(line.slice(0, 2000))
})

test('a narrow preview does not split a surrogate pair', () => {
  const prefix = '\u4e2d'.repeat(1999)
  expect(narrowPreview(prefix + '\u{20000}', 1)).toBe(prefix + '\n... [+2 chars]')
})
