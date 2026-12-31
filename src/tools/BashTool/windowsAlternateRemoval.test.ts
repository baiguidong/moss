import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { bashToolCheckPermission } from './bashPermissions.js'

test('Windows alternate and short removal paths require approval', () => {
  const context = { ...getEmptyToolPermissionContext(), mode: 'bypassPermissions' }
  for (const command of [
    'rm -rf C:\\PROGRA~1',
    'rm -rf C:\\Users\\Y7000~1',
    'rm -rf /c/Users/Y7000~1',
  ]) {
    const result = bashToolCheckPermission({ command }, context)
    expect(result.behavior).toBe('ask')
  }
})
