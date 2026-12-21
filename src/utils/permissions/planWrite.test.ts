import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { z } from 'zod/v4'
import type { Tool, ToolUseContext } from '../../Tool.js'
import { checkWritePermissionForTool } from './filesystem.js'
import { checkRuleBasedPermissions, hasPermissionsToUseTool } from './permissions.js'

test('plan writes still ask after allow rules, hook approval or a switch from bypass', async () => {
  const input = { file_path: join(process.cwd(), 'plan-write.txt') }
  const tool = {
    name: 'Write',
    inputSchema: z.object({ file_path: z.string() }),
    getPath: () => input.file_path,
    checkPermissions: () => checkWritePermissionForTool(tool, input, permissions),
  } as unknown as Tool
  const permissions = {
    mode: 'plan' as const,
    additionalWorkingDirectories: new Map(),
    alwaysAllowRules: { session: ['Edit(./plan-write.txt)', 'Write'] },
    alwaysAskRules: {},
    alwaysDenyRules: { session: [] as string[] },
    isBypassPermissionsModeAvailable: true,
  }
  const ctx = {
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext: permissions }),
  } as unknown as ToolUseContext
  const ask = { behavior: 'ask', decisionReason: { type: 'mode', mode: 'plan' } }
  expect(await checkRuleBasedPermissions(tool, input, ctx)).toMatchObject(ask)
  expect(await hasPermissionsToUseTool(tool, input, ctx, {} as never, 'id')).toMatchObject(ask)
  permissions.alwaysDenyRules.session.push('Edit(./plan-write.txt)')
  expect(checkWritePermissionForTool(tool, input, permissions).behavior).toBe('deny')
})
