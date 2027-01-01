import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import {
  powershellToolCheckPermission,
  powershellToolHasPermission,
} from './powershellPermissions.js'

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

test('DNS cache inspection is not auto-allowed', () => {
  const context = getEmptyToolPermissionContext()
  for (const command of ['Get-DnsClientCache', 'ipconfig /displaydns']) {
    const result = powershellToolCheckPermission({ command }, context)
    expect(result.behavior).not.toBe('allow')
  }
})

test('parser startup failure still honors deny and ask rules', async () => {
  const previous = process.env.CLAUDE_CODE_PWSH_PARSE_TIMEOUT_MS
  process.env.CLAUDE_CODE_PWSH_PARSE_TIMEOUT_MS = '1'
  const context = (rules: string[], behavior: 'deny' | 'ask') => ({
    getAppState: () => ({
      toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        ...(behavior === 'deny'
          ? { alwaysDenyRules: { session: rules } }
          : { alwaysAskRules: { session: rules } }),
      },
    }),
  }) as never
  try {
    const denied = await powershellToolHasPermission(
      { command: 'Write-Output B4536_DENY; Invoke-Expression B4536_PAYLOAD' },
      context(['PowerShell(Invoke-Expression *)'], 'deny'),
    )
    const asked = await powershellToolHasPermission(
      { command: 'Write-Output B4536_ASK' },
      context(['PowerShell(Write-Output *)'], 'ask'),
    )
    expect(denied.behavior).toBe('deny')
    expect(asked.behavior).toBe('ask')
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CODE_PWSH_PARSE_TIMEOUT_MS
    else process.env.CLAUDE_CODE_PWSH_PARSE_TIMEOUT_MS = previous
  }
})
