import { expect, test } from 'bun:test'
import { parsePowerShellCommand } from './parser.js'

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
