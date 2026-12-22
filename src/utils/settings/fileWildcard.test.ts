import { expect, test } from 'bun:test'
import { filterSettingsForLoad } from './validation.js'
import { validatePermissionRule } from './permissionValidation.js'

test('file patterns can contain a wildcard inside a directory or filename', () => {
  const patterns = ['Read(secrets-*/config.json)', 'Edit(src/part-*-data/file)', 'Write(out/a*b)']
  for (const behavior of ['allow', 'ask', 'deny']) {
    const permissions = { [behavior]: [...patterns] }
    expect(filterSettingsForLoad({ permissions }, 'settings.json')).toEqual([])
    expect(permissions[behavior]).toEqual(patterns)
  }
  expect(validatePermissionRule('Read(secrets:*)').valid).toBe(false)
})
