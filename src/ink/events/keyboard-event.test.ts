import { describe, expect, test } from 'bun:test'
import type { ParsedKey } from '../parse-keypress.js'
import { KeyboardEvent } from './keyboard-event.js'

const key = (overrides: Partial<ParsedKey>): ParsedKey => ({
  kind: 'key',
  fn: false,
  name: undefined,
  ctrl: false,
  meta: false,
  shift: false,
  option: false,
  super: false,
  sequence: undefined,
  raw: undefined,
  isPasted: false,
  ...overrides,
})

describe('KeyboardEvent printable modified keys', () => {
  test('keeps Shift+Space as a literal space', () => {
    const event = new KeyboardEvent(key({
      name: 'space',
      shift: true,
      sequence: '\u001b[32;2u',
    }))
    expect(event.key).toBe(' ')
    expect(event.shift).toBe(true)
  })

  test('keeps Ctrl+Space as a named control key', () => {
    const event = new KeyboardEvent(key({
      name: 'space',
      ctrl: true,
      sequence: '\u0000',
    }))
    expect(event.key).toBe('space')
    expect(event.ctrl).toBe(true)
  })
})
