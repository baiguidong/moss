import { expect, test } from 'bun:test'
import { isRateLimitErrorMessage } from './rateLimitMessages.js'

test('rate limit styling leaves ordinary assistant responses alone', () => {
  for (const text of [
    "You've hit your stride.",
    "You've used a valid API in your app.",
    "You've used 20% of your disk space",
    "You're close to the right answer",
    "You've hit your limit for this variable.",
  ]) expect(isRateLimitErrorMessage(text, false)).toBe(false)
  for (const text of [
    "You've hit your session limit · resets 5pm (UTC)",
    "You've used 92% of your weekly limit",
    "You've hit your limit",
    "You're out of extra usage",
    "You're now using extra usage · Your Opus limit resets 5pm",
  ]) {
    expect(isRateLimitErrorMessage(text, false)).toBe(false)
    expect(isRateLimitErrorMessage(text, true)).toBe(true)
  }
})
