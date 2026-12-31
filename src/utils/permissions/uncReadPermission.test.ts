import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { FileReadTool } from '../../tools/FileReadTool/FileReadTool.js'
import { hasPermissionsToUseTool } from './permissions.js'
import { containsVulnerableUncPath } from '../shell/readOnlyCommandValidation.js'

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

test.skipIf(process.platform !== 'win32')('recognizes device paths in commands without matching ordinary files or URLs', () => {
  expect(containsVulnerableUncPath('cat "\\??\\UNC\\127.0.0.1\\missing406\\test.txt"')).toBe(true)
  expect(containsVulnerableUncPath('cat C:\\notes\\file.txt')).toBe(false)
  expect(containsVulnerableUncPath('echo https://example.org/page')).toBe(false)
})

test.skipIf(process.platform !== 'win32')('NT device paths require the same approval as UNC reads', async () => {
  const context = {
    abortController: new AbortController(),
    getAppState: () => ({
      toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        mode: 'bypassPermissions',
      },
    }),
  } as never
  for (const file_path of ['\\??\\UNC\\127.0.0.1\\missing406\\test.txt', '\\??\\C:\\test.txt', '/??/C:/test.txt']) {
    const result = await hasPermissionsToUseTool(FileReadTool, { file_path }, context)
    expect(result.behavior).toBe('ask')
    expect(result.decisionReason?.type).toBe('safetyCheck')
  }
})
