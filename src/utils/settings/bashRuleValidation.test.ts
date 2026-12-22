import { expect, test } from 'bun:test'
import { validatePermissionRule } from './permissionValidation.js'
import { filterSettingsForLoad } from './validation.js'

test('mid-pattern Bash :* is retained with a literal colon warning', () => {
  const rule = 'Bash(node sample.cjs test:* OK151)'
  for (const behavior of ['allow', 'deny', 'ask']) {
    const settings = { permissions: { [behavior]: [rule, 'Bash(node:*)'] } }
    const warnings = filterSettingsForLoad(settings, 'settings.json')
    expect(settings.permissions[behavior]).toEqual([rule, 'Bash(node:*)'])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]?.severity).toBe('warning')
    expect(warnings[0]?.message).toContain('literal')
  }
  expect(validatePermissionRule('Bash(:*)').valid).toBe(false)
  expect(validatePermissionRule('Read(test:* foo)').valid).toBe(false)
})
