import { expect, test } from 'bun:test'
import { restrictHookPermissionUpdates } from '../hooks.js'

test('hook updates cannot enable unavailable bypass or persist it for later', () => {
  const input = { file_path: 'new.txt' }
  const allowed = { type: 'setMode', mode: 'default', destination: 'session' } as const
  const decision = {
    behavior: 'allow' as const, updatedInput: input,
    updatedPermissions: [
      allowed,
      { type: 'setMode', mode: 'bypassPermissions', destination: 'session' } as const,
      { type: 'setMode', mode: 'bypassPermissions', destination: 'userSettings' } as const,
    ],
  }
  expect(restrictHookPermissionUpdates(decision, false)).toEqual({
    behavior: 'allow', updatedInput: input, updatedPermissions: [allowed],
  })
  expect(restrictHookPermissionUpdates(decision, true)).toBe(decision)
  expect(decision.updatedPermissions).toHaveLength(3)
})
