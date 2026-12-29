import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { powershellToolHasPermission } from './powershellPermissions.js'

test.skipIf(process.platform !== 'win32')('common parameters cannot silently change PowerShell defaults', async () => {
  const check = (args: string, deny = false) => {
    const toolPermissionContext = {
      ...getEmptyToolPermissionContext(),
      alwaysAllowRules: { session: ['PowerShell(Write-Output:*)'] },
      alwaysDenyRules: deny ? { session: ['PowerShell(Write-Output:*)'] } : {},
    }
    return powershellToolHasPermission({ command: 'Write-Output TEST398 ' + args }, {
      getAppState: () => ({ toolPermissionContext }),
    } as ToolUseContext)
  }
  for (const args of [
    '-OutVariable PSDefaultParameterValues',
    '-WarningVariable PSDefaultParameterValues',
    '-ov:PSDefaultParameterValues',
    "-ErrorVar '+global:psdefaultparametervalues'",
    '-InformationVariable script:PSDefaultParameterValues',
    '-pv PSDefaultParameterValues',
  ]) {
    expect((await check(args)).behavior).toBe('ask')
  }
  expect((await check('-OutVariable local398')).behavior).toBe('allow')
  expect((await check("'-OutVariable' PSDefaultParameterValues")).behavior).toBe('allow')
  expect((await check('-OutVariable PSDefaultParameterValues', true)).behavior).toBe('deny')
}, 60000)
