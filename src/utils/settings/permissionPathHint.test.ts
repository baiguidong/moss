import { expect, test } from 'bun:test'
import { validatePermissionRule } from './permissionValidation.js'

test('ambiguous escaped parentheses explain how to spell a file path', () => {
  for (const rule of ['Edit(C:\\dir\\(name)\\**)', 'Read(foo\\(bar))', 'Write(a(b\\))']) {
    const result = validatePermissionRule(rule)
    expect(result.valid).toBe(false)
    expect(result.suggestion).toContain('forward slashes')
    expect(result.suggestion).toContain('[(]')
  }
  expect(validatePermissionRule('Bash(test \\(foo))').suggestion).toContain('pairs')
  expect(validatePermissionRule('Bash(ls').error).toBe('Mismatched parentheses')
  for (const rule of ['Edit(C:/dir/(name)/**)', 'Edit(C:\\dir\\(name\\)\\**)', 'Edit(dir/(name)/**)', 'Edit(C:\\dir\\[(]name[)]\\**)']) {
    expect(validatePermissionRule(rule).valid).toBe(true)
  }
})
