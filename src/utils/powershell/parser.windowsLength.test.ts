import { expect, test } from 'bun:test'
import { parsePowerShellCommand } from './parser.js'

test.skipIf(process.platform !== 'win32')('PowerShell returns Unicode arguments and localized parse errors intact', async () => {
  const path = '文档-\u{1F4C4}.txt'
  const command = "Get-Content '" + path + "'"
  const parsed = await parsePowerShellCommand(command)
  expect(parsed.valid).toBe(true)
  expect(JSON.stringify(parsed.statements)).toContain(path)
  const malformed = await parsePowerShellCommand('Get-Content )')
  expect(malformed.valid).toBe(false)
  expect(malformed.errors[0]?.message).not.toContain('\uFFFD')
}, 30000)

test.skipIf(process.platform !== 'win32')('PowerShell parses the final statement at the Windows byte limit', async () => {
  const tail = "\nWrite-Output 'last'"
  const start = "Write-Output 'first' # "
  const command = start + 'a'.repeat(32767 - start.length - tail.length) + tail
  const result = await parsePowerShellCommand(command)
  expect(result.valid).toBe(true)
  expect(result.originalCommand).toBe(command)
  expect(result.statements).toHaveLength(2)
  const tooLong = await parsePowerShellCommand(command.slice(0, -1) + '中')
  expect(tooLong.errors[0]?.errorId).toBe('CommandTooLong')
}, 25000)
