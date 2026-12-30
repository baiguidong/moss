import { expect, test } from 'bun:test'
import { DEFAULT_GLOBAL_CONFIG, normalizeBooleanPreferences } from './config.js'

test('legacy toggle preferences fall back only for non-boolean input', () => {
  for (const key of [
    'autoCompactEnabled', 'fileCheckpointingEnabled', 'terminalProgressBarEnabled',
    'showTurnDuration', 'respectGitignore', 'copyFullResponse',
  ] as const) {
    for (const value of [true, false, 'false', null, 1, {}]) {
      const config = { ...DEFAULT_GLOBAL_CONFIG, [key]: value }
      expect(normalizeBooleanPreferences(config)[key]).toBe(
        typeof value === 'boolean' ? value : DEFAULT_GLOBAL_CONFIG[key],
      )
    }
  }
})

test('normalizing preferences leaves unrelated fields and input untouched', () => {
  const config = JSON.parse('{"autoCompactEnabled":null,"bypassPermissionsModeAccepted":"false","other":42}')
  const original = { ...DEFAULT_GLOBAL_CONFIG, ...config }
  const normalized = normalizeBooleanPreferences(original)
  expect(original.autoCompactEnabled).toBeNull()
  expect(normalized.autoCompactEnabled).toBe(true)
  expect(normalized.bypassPermissionsModeAccepted as unknown).toBe('false')
  expect(normalized).toHaveProperty('other', 42)
})
