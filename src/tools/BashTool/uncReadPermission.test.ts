import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { bashToolCheckPermission } from './bashPermissions.js'

test('Bash UNC reads remain prompts in bypass mode', () => {
  const hasMacro = 'MACRO' in globalThis
  if (!hasMacro) Reflect.set(globalThis, 'MACRO', { VERSION: 'test' })
  try {
    const result = bashToolCheckPermission(
      { command: 'cat //127.0.0.1/missing_moss_2240/secret.txt' },
      { ...getEmptyToolPermissionContext(), mode: 'bypassPermissions' },
    )
    expect(result.behavior).toBe('ask')
  } finally {
    if (!hasMacro) Reflect.deleteProperty(globalThis, 'MACRO')
  }
})
