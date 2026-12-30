import { expect, test } from 'bun:test'
import { PowerShellTool } from '../../tools/PowerShellTool/PowerShellTool.js'

test('PowerShell hook conditions match commands and distinguish arguments', async () => {
  const match = await PowerShellTool.preparePermissionMatcher!({ command: 'git --version' })
  expect(match('git --version*')).toBe(true)
  expect(match('git status*')).toBe(false)
  expect(match('git --version')).toBe(true)
  expect(match('git')).toBe(false)
  expect(match('git:*')).toBe(true)
  expect(match('git --ver:*')).toBe(false)
  expect(match('*')).toBe(true)
})
