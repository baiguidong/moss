import { expect, test } from 'bun:test'
import { validatePermissionRule } from './permissionValidation.js'
import { filterSettingsForLoad } from './validation.js'

test('permission patterns must end at an unescaped closing parenthesis', () => {
  for (const rule of ['Bash(ls) x', 'Bash(ls)x', 'Bash(ls) ', 'Read(foo) x', 'Bash(echo \\))x', 'Read(foo)\\)']) {
    const permissions = { deny: ['Bash', rule] }
    const errors = filterSettingsForLoad({ permissions }, 'settings.json')
    expect(permissions.deny).toEqual(['Bash'])
    expect(errors[0]?.message).toContain('closing parenthesis')
    expect(errors[0]?.preserveOnWrite).toBe(true)
  }
  for (const rule of ['Bash(ls)', 'Bash(ls) (x)', 'Bash(ls)(x)', 'Read(foo(bar)/a)', 'Read(foo\\(bar\\)/a)', 'Bash(echo \\))']) {
    expect(validatePermissionRule(rule).valid).toBe(true)
  }
})
