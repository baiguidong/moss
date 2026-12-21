import { expect, test } from 'bun:test'
import { fetchCommandsForClient } from './client'
import type { ConnectedMCPServer } from './types'

test('MCP prompts receive positional arguments without shell expansion', async () => {
  const calls: unknown[] = []
  const server = {
    name: 'prompt-args-fixture',
    type: 'connected',
    config: { type: 'sdk' },
    capabilities: { prompts: {} },
    client: {
      async request() {
        return { prompts: [{ name: 'greet', arguments: ['a', 'b', 'c', 'd'].map(name => ({ name })) }] }
      },
      async getPrompt(input: { arguments: unknown }) {
        calls.push(JSON.parse(JSON.stringify(input.arguments)))
        return { messages: [] }
      },
    },
  } as unknown as ConnectedMCPServer
  const [command] = await fetchCommandsForClient(server)
  if (command?.type !== 'prompt') throw new Error('Missing prompt')
  for (const [args, expected] of [
    ['"hello world" \'你好 世界\'', { a: 'hello world', b: '你好 世界' }],
    ['"" beta', { a: '', b: 'beta' }],
    ['', {}],
    ['one   two\tthree z extra', { a: 'one', b: 'two', c: 'three', d: 'z' }],
    ['a\\ b "hi $USER" | ;', { a: 'a b', b: 'hi $USER', c: '|', d: ';' }],
    ['C:\\Users\\abc\\x "C:\\foo bar"', { a: 'C:\\Users\\abc\\x', b: 'C:\\foo bar' }],
    ['--title="hello world" ab""cd', { a: '--title=hello world', b: 'abcd' }],
    ['one "two three', { a: 'one', b: '"two three' }],
    ["don't stop", { a: "don't", b: 'stop' }],
  ] as const) {
    await command.getPromptForCommand(args, {} as never)
    expect(calls.pop()).toEqual(expected)
  }
})
