import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { powershellToolHasPermission } from './powershellPermissions.js'

test.skipIf(process.platform !== 'win32')('Windows distinguishes literal quotes in a file name from PowerShell delimiters', async () => {
  const check = (command: string, deny: string[] = []) => {
    const toolPermissionContext = {
      ...getEmptyToolPermissionContext(),
      alwaysDenyRules: { session: deny },
    }
    return powershellToolHasPermission({ command }, {
      getAppState: () => ({ toolPermissionContext }),
    } as ToolUseContext)
  }
  const quoted = 'Get-Content "team\'s398.txt"'
  expect((await check(quoted)).behavior).toBe('ask')
  expect((await check("Get-Content -LiteralPath 'team''s398.txt'")).behavior).toBe('ask')
  expect((await check("Get-Content 'plain398.txt'")).behavior).toBe('allow')
  expect((await check(quoted, ["Read(./team's398.txt)"])).behavior).toBe('deny')
  expect((await check("Get-Content -Path:'plain398.txt'")).behavior).toBe('allow')
  expect((await check("Get-Content -Path:'team''s398.txt'")).behavior).toBe('ask')
  expect((await check(`Get-Content "'plain398.txt'"`)).behavior).toBe('ask')
  expect((await check("Write-Output test > 'plain398.txt'", ['Edit(./plain398.txt)'])).behavior).toBe('deny')
}, 60000)
