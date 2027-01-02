import { describe, expect, test } from 'bun:test'
import { hasExplicitDebugFlag } from './debugMode.js'

describe('hasExplicitDebugFlag', () => {
  test('recognizes explicit Node inspector flags', () => {
    expect(hasExplicitDebugFlag(['--inspect=127.0.0.1:9229'], false)).toBe(true)
    expect(hasExplicitDebugFlag(['--debug-brk'], false)).toBe(true)
  })

  test('does not treat NODE_OPTIONS as an explicit launch argument', () => {
    expect(hasExplicitDebugFlag([], false)).toBe(false)
    expect(hasExplicitDebugFlag(['--require', 'fixture.js'], false)).toBe(false)
  })

  test('keeps Bun debug flag behavior', () => {
    expect(hasExplicitDebugFlag(['--inspect-brk'], true)).toBe(true)
    expect(hasExplicitDebugFlag(['--debug-brk'], true)).toBe(false)
  })
})
