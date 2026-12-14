import { expect, test } from 'bun:test'
import { firstReadPage } from './firstReadPage.js'

test('ordinary whole-file overflow preserves line boundaries, including uneven lines', () => {
  const lines = Array.from({ length: 100 }, (_, i) => i < 10 ? 'x'.repeat(20) : 'a')
  const text = lines.join('\n')
  const page = firstReadPage(text, 100, 30)
  expect(page.byCharacters).toBe(false)
  expect(page.count).toBeLessThan(25)
  expect(page.content).toBe(lines.slice(0, page.count).join('\n'))
  expect(page.content.length / (text.length / 100)).toBeLessThanOrEqual(30)
})

test('a character excerpt preserves leading whitespace and never splits a surrogate pair', () => {
  expect(firstReadPage('\n'.repeat(20) + 'x'.repeat(100), 120, 10)).toEqual({
    content: '\n'.repeat(8), count: 9, byCharacters: true,
  })
  expect(firstReadPage('😀'.repeat(50), 100, 9)).toEqual({
    content: '😀'.repeat(3), count: 1, byCharacters: true,
  })
})
