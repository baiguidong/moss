import { expect, test } from 'bun:test'
import { createRewindEscapeGuard } from './rewindEscape.js'

test('a held Escape cannot open rewind after clearing the prompt', () => {
  const guard = createRewindEscapeGuard()
  guard.cleared(1000)
  for (let ms = 1033; ms < 3000; ms += 33) {
    expect(guard.isRepeat(ms)).toBe(true)
  }
  expect(guard.isRepeat(3200)).toBe(false)
  expect(guard.isRepeat(3233)).toBe(false)
})

test('empty prompt double presses work even at repeat speed', () => {
  const guard = createRewindEscapeGuard()
  expect(guard.isRepeat(0)).toBe(false)
  expect(guard.isRepeat(33)).toBe(false)
  guard.cleared(200)
  expect(guard.isRepeat(340)).toBe(true)
  expect(guard.isRepeat(490)).toBe(false)
  expect(guard.isRepeat(530)).toBe(false)
})
