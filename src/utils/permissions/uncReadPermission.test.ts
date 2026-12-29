import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { FileReadTool } from '../../tools/FileReadTool/FileReadTool.js'
import { hasPermissionsToUseTool } from './permissions.js'

test('UNC file reads remain prompts in bypass mode', async () => {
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
    FileReadTool,
    { file_path: '\\\\server\\share\\secret.txt' },
    context,
  )
  expect(result.behavior).toBe('ask')
  expect(result.decisionReason?.type).toBe('safetyCheck')
})
