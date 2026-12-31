import { expect, test } from 'bun:test'
import { HookOutputBuffer } from './hookOutputBuffer.js'

test('hook output keeps the prefix and marks overflow just once', () => {
  const buf = new HookOutputBuffer(6)
  expect(buf.append('abc')).toBe('abc')
  expect(buf.append('def')).toBe('def')
  expect(buf.value).toBe('abcdef')
  expect(buf.append('g')).toBe('')
  const capped = buf.value
  expect(capped).toBe('abcdef\n[Hook output truncated]')
  for (let i = 0; i < 10000; i++) buf.append('more')
  expect(buf.value).toBe(capped)
})

test('partial input cannot leave a valid JSON prefix after overflow', () => {
  const buf = new HookOutputBuffer(2)
  expect(buf.append('{}more')).toBe('{}')
  expect(() => JSON.parse(buf.value)).toThrow()
})
