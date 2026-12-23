import { expect, test } from 'bun:test'
import { detectListPrompt } from './listOptionPrompt.js'

const check = (...args: string[]) =>
  detectListPrompt(args, new Set(['Read', 'Bash', 'Grep']))

test('ambiguous tool grants stop before consuming piped input', () => {
  for (const flag of ['--allowedTools', '--allowed-tools', '--tools']) {
    for (const tail of [['check my project'], ['检查项目'], ['do', 'this'], ['Check This']]) {
      const issue = check(flag, 'Read', ...tail, '-p')
      expect(issue?.stop).toBe(true)
      expect(issue?.message).toContain(flag)
    }
  }
})

test('other lists warn and preserve input', () => {
  expect(check('--add-dir', '../one', 'check this')?.stop).toBe(false)
  expect(check('--disallowedTools', 'Bash', '检查')?.stop).toBe(false)
  expect(check('--add-dir', '../one', 'check this', '--tools', 'Read', 'do this')?.stop).toBe(true)
})

test('a path mixed with a known tool is ambiguous', () => {
  expect(check('--allowedTools', 'Read', 'Read,./foo')?.stop).toBe(true)
  expect(check('--allowedTools', 'Read', 'Read,Bash(git status)')).toBeUndefined()
  expect(check('--allowedTools', 'Read', 'x,Write')).toBeUndefined()
})

test('valid lists, repeated flags and explicit boundaries remain distinct', () => {
  for (const tail of [
    ['Bash(git status)'], ['mcp__demo__one'], ['hello'], ['Read Grep'],
    ['Bash', 'Grep'], ['--allowedTools', 'do this'], ['--', 'do this'],
  ]) expect(check('--allowedTools', 'Read', ...tail)).toBeUndefined()
  expect(check('--add-dir', '../one', './a b')).toBeUndefined()
  expect(check('--add-dir', '../one', '../two')).toBeUndefined()
})

test('a diagnostic cannot replay terminal escapes or an unbounded prompt', () => {
  const issue = check('--tools', 'Read', '\u001b[32mcheck this ' + 'x'.repeat(200))
  expect(issue?.message).not.toContain('\u001b')
  expect(issue?.message).not.toContain('x'.repeat(41))
})
