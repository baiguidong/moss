import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { bashToolCheckPermission } from './bashPermissions.js'
import { BashTool } from './BashTool.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'

test('protected project settings remain an explicit prompt in bypass mode', async () => {
  const context = {
    abortController: new AbortController(),
    getAppState: () => ({
      toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        mode: 'bypassPermissions',
      },
    }),
  } as never
  const result = await hasPermissionsToUseTool(
    BashTool,
    { command: 'printf x > .moss/settings.json' },
    context,
  )
  expect(result.behavior).toBe('ask')
  expect(result.decisionReason?.type).toBe('safetyCheck')
})

test('Windows Git Bash user-directory removal still asks in bypass mode', () => {
  const result = bashToolCheckPermission(
    { command: 'rm -rf /c/Users/B4539' },
    { ...getEmptyToolPermissionContext(), mode: 'bypassPermissions' },
  )
  expect(result.behavior).toBe('ask')
})

test('dangerous Windows removal remains a prompt in bypass mode', async () => {
  const context = {
    abortController: new AbortController(),
    getAppState: () => ({
      toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        mode: 'bypassPermissions',
      },
    }),
  } as never
  const result = await hasPermissionsToUseTool(
    BashTool,
    { command: 'rm -rf /c/Users/B4539' },
    context,
  )
  expect(result.behavior).toBe('ask')
})
