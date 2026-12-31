import { expect, test } from 'bun:test'
import { parseForSecurityFromAst } from './ast.js'
import { parseCommandRaw } from './parser.js'

async function analyze(command: string) {
  const root = await parseCommandRaw(command, true)
  if (!root || typeof root === 'symbol') throw new Error('Expected a Bash syntax tree')
  return parseForSecurityFromAst(command, root)
}

test('a redirected assignment does not establish the next command argument', async () => {
  for (const prefix of ['', 'export LABEL=old; ']) {
    const result = await analyze(prefix + 'export LABEL=new < input; echo "$LABEL"')
    expect(result.kind).toBe('too-complex')
  }
})

test('unaffected variables keep their known values across redirects', async () => {
  for (const command of ['export LABEL=new; echo "$LABEL"', 'export LABEL=new; export OTHER=value < input; echo "$LABEL"']) {
    const result = await analyze(command)
    expect(result.kind).toBe('simple')
    if (result.kind === 'simple') expect(result.commands.at(-1)?.argv).toEqual(['echo', 'new'])
  }
})
