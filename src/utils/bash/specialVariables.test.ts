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
