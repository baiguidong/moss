import { expect, test } from 'bun:test'
import { getBashCommandTimeoutMs } from './timeouts.js'

test('Bash applies the configured foreground ceiling without extending shorter requests', () => {
  const env = { BASH_DEFAULT_TIMEOUT_MS: '180', BASH_MAX_TIMEOUT_MS: '300' }
  expect(getBashCommandTimeoutMs(undefined, false, env)).toBe(180)
  expect(getBashCommandTimeoutMs(130, false, env)).toBe(130)
  expect(getBashCommandTimeoutMs(1600, false, env)).toBe(300)
  expect(getBashCommandTimeoutMs(1600, true, env)).toBe(1600)
})

test('Bash defaults to ten minutes in the foreground and honors longer configured deadlines', () => {
  expect(getBashCommandTimeoutMs(640000, false, {})).toBe(600000)
  expect(getBashCommandTimeoutMs(640000, true, {})).toBe(640000)
  expect(getBashCommandTimeoutMs(640000, false, { BASH_MAX_TIMEOUT_MS: 'invalid' })).toBe(600000)
  expect(getBashCommandTimeoutMs(640000, false, { BASH_MAX_TIMEOUT_MS: '660000' })).toBe(640000)
  expect(getBashCommandTimeoutMs(900000, false, { BASH_MAX_TIMEOUT_MS: '800000' })).toBe(800000)
  expect(getBashCommandTimeoutMs(900000, false, {
    BASH_DEFAULT_TIMEOUT_MS: '830000', BASH_MAX_TIMEOUT_MS: '800000',
  })).toBe(830000)
})
