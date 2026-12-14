import { expect, test } from 'bun:test'
import { runWithCwdOverride } from '../../utils/cwd.js'
import { ripGrep, ripGrepStream } from '../../utils/ripgrep.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { GlobTool } from './GlobTool.js'

test('Glob validates pattern then path before path expansion', async () => {
  for (const [input, field] of [
    [{ pattern: 'a\0b', path: 'x\0y' }, 'pattern'],
    [{ pattern: '*.txt', path: '\0' }, 'path'],
  ] as const) {
    expect(await GlobTool.validateInput?.(input, {} as ToolUseContext)).toStrictEqual({
      result: false, errorCode: 2,
      message: `Glob ${field} cannot contain null bytes (\\0). Remove the null byte and try again.`,
    })
  }
})

test('the search process rejects invalid working directories, targets and caller arguments', async () => {
  const abortController = new AbortController()
  const context = { abortController, getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }) } as ToolUseContext
  await expect(runWithCwdOverride('bad\0dir', () => GlobTool.call(
    { pattern: '*' }, context, hasPermissionsToUseTool, createAssistantMessage({ content: 'glob' }),
  )))
    .rejects.toThrow('Cannot spawn ripgrep: the session working directory contains a null byte (\\0)')
  await expect(ripGrep(['x\0'], 'y\0', abortController.signal))
    .rejects.toThrow('the target path contains a null byte')
  await expect(ripGrepStream(['-g', 'x\0'], '.', abortController.signal, () => {}))
    .rejects.toThrow('caller argument 1 contains a null byte')
})
