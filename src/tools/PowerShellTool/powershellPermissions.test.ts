import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { powershellToolCheckPermission } from './powershellPermissions.js'

function permissions(rule: string) {
  return {
    ...getEmptyToolPermissionContext(),
    alwaysAllowRules: { session: [rule] },
  }
}

test('explicit PowerShell prefix and wildcard rules allow native programs and scripts', async () => {
  for (const [rule, command] of [
    ['PowerShell(node.exe:*)', 'node.exe --version'],
    ['PowerShell(.\\probe.ps1:*)', '.\\probe.ps1 ok'],
  ]) {
    const result = powershellToolCheckPermission({ command }, permissions(rule))
    expect(result.behavior).toBe('allow')
  }
})

test('a cmdlet allow rule does not widen to a same-named script', () => {
  const result = powershellToolCheckPermission(
    { command: './Get-Content secret.txt' },
    permissions('PowerShell(Get-Content:*)'),
  )
  expect(result.behavior).not.toBe('allow')
})
