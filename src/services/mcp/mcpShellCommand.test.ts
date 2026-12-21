import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mcpShellCommand } from './mcpShellCommand.js'

test('MCP command paths and arguments are quoted independently', () => {
  expect(mcpShellCommand('/bin/tool name', ['two words', ''])).toBe("'/bin/tool name' 'two words' ''")
})

test.skipIf(process.platform === 'win32')('POSIX shell prefix preserves argument boundaries', () => {
  const args = ['two words', "one'two", '$HOME', '', '甲 乙', 'a;b', 'one\ntwo', '"quoted"']
  const command = mcpShellCommand('printf', ['%s\\0', ...args])
  expect(execFileSync('/bin/sh', ['-c', command], { encoding: 'utf8' })).toBe(args.join('\0') + '\0')
})
