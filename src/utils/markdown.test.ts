import { describe, expect, test } from 'bun:test'
import stripAnsi from 'strip-ansi'
import { BLOCKQUOTE_BAR } from '../constants/figures.js'
import { applyMarkdown } from './markdown.js'

describe('markdown blockquotes', () => {
  test('keeps the left bar on every wrapped blockquote line', () => {
    const output = stripAnsi(applyMarkdown('> first line\n> second line', 'dark'))
    expect(output).toContain(`${BLOCKQUOTE_BAR} first line\n${BLOCKQUOTE_BAR} second line`)
  })
})
