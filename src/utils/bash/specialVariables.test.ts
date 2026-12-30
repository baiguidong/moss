import { expect, test } from 'bun:test'
import { parseForSecurityFromAst } from './ast.js'
import { parseCommandRaw } from './parser.js'

async function kind(command: string) {
  const root = await parseCommandRaw(command, true)
  if (!root || typeof root === 'symbol') throw new Error('Expected a Bash syntax tree')
  return parseForSecurityFromAst(command, root).kind
}

test('BASH_ARGV0 cannot establish a known value for subsequent expansions', async () => {
  expect(await kind('BASH_ARGV0=demo; echo "$BASH_ARGV0"')).toBe('too-complex')
  expect(await kind('LABEL=demo; echo "$LABEL"')).toBe('simple')
})

test('BASHPID assignments require review even when the value looks numeric', async () => {
  expect(await kind('BASHPID=2+3; echo ok')).toBe('too-complex')
  expect(await kind('BASHPID=42; echo ok')).toBe('too-complex')
  expect(await kind('COUNT=2+3; echo ok')).toBe('simple')
})

test('special loop variables do not bypass assignment checks', async () => {
  for (const name of ['BASHPID', 'BASH_ARGV0']) {
    expect(await kind(`for ${name} in 42; do echo ok; done`)).toBe('too-complex')
  }
  expect(await kind('for COUNT in 42; do echo ok; done')).toBe('simple')
})
