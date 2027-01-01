import { expect, test } from 'bun:test'
import wrapText from './wrap-text.js'
import { stringWidth } from './stringWidth.js'

test('wrap keeps Devanagari graphemes together at narrow widths', () => {
  const input = 'नमस्ते दुनिया'
  const output = wrapText(input, 3, 'wrap')
  const lines = output.split('\n')

  expect(lines.join('')).toBe(input)
  expect(lines.every(line => stringWidth(line) <= 3)).toBe(true)
  expect(lines.some(line => /^\p{M}/u.test(line))).toBe(false)
})

test('wrap keeps combining accents together and trims only in wrap-trim mode', () => {
  const input = 'a\u0303bc a\u0301d'
  const output = wrapText(input, 3, 'wrap-trim')
  const lines = output.split('\n')

  expect(lines.join('')).toBe(input)
  expect(lines.every(line => stringWidth(line) <= 3)).toBe(true)
  expect(lines.some(line => /^\p{M}/u.test(line))).toBe(false)
})
