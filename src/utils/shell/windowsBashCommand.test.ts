import { expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { findGitBashPath } from '../windowsPaths.js'
import { prepareWindowsBashCommand } from './windowsBashCommand.js'

test('short commands are unchanged and oversized commands are rejected', () => {
  expect(prepareWindowsBashCommand('echo ok')).toEqual({ command: 'echo ok', env: {} })
  expect(prepareWindowsBashCommand('x'.repeat(32768))).toBeNull()
})

const gitBash = process.platform === 'win32' ? findGitBashPath() : null
test.skipIf(!gitBash)('Git Bash executes the entire long command or none of it', () => {
  const source = `echo FIRST; : '${'x'.repeat(30000)}'; echo '中文 "$HOME"'; echo LAST`
  const { command, env } = prepareWindowsBashCommand(source)!
  const run = () => spawnSync(gitBash!, ['--noprofile', '--norc', '-c', command], {
    encoding: 'utf8', env: { ...process.env, ...env },
  })
  const result = run()
  expect(result.status).toBe(0)
  expect(result.stdout.trim()).toBe('FIRST\n中文 "$HOME"\nLAST')
  const key = Object.keys(env)[0]!
  env[key] = env[key]!.slice(0, -8)
  const incomplete = run()
  expect(incomplete.status).not.toBe(0)
  expect(incomplete.stdout).toBe('')
}, 20000)
