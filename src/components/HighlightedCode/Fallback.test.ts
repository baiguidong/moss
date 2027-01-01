import { describe, expect, test } from 'bun:test'
import { normalizeHighlightLanguage } from './Fallback.js'

describe('normalizeHighlightLanguage', () => {
  test('uses Rust grammar for Cedar policy files', () => {
    expect(normalizeHighlightLanguage('cedar')).toBe('rust')
    expect(normalizeHighlightLanguage('cedarpolicy')).toBe('rust')
    expect(normalizeHighlightLanguage('TypeScript')).toBe('TypeScript')
  })
})
