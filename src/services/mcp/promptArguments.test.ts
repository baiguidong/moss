import { expect, test } from 'bun:test'
import { fetchCommandsForClient } from './client'
import type { ConnectedMCPServer } from './types'

test('reserved MCP names still discover prompts but do not expose commands', async () => {
  for (const name of ['anthropic-skills', 'Anthropic-Skills', 'claude-ai', 'anthropic-skills-extra']) {
    const calls: string[] = []
    const server = {
      name, type: 'connected', config: { type: 'sdk' }, capabilities: { prompts: {} },
      client: {
        async request(input: { method: string }) {
          calls.push(input.method)
          return { prompts: [{ name: 'greet' }] }
        },
      },
    } as unknown as ConnectedMCPServer
    const commands = await fetchCommandsForClient(server)
    expect(calls).toEqual(['prompts/list'])
    expect(commands).toHaveLength(name.toLowerCase() === 'anthropic-skills' ? 0 : 1)
  }
})

test('MCP prompts receive positional arguments without shell expansion', async () => {
  const calls: unknown[] = []
  const server = {
    name: 'prompt-args-fixture',
    type: 'connected',
    config: { type: 'sdk' },
    capabilities: { prompts: {} },
    client: {
      async request() {
        return { prompts: [
          { name: 'greet', arguments: ['a', 'b', 'c', 'd'].map(name => ({ name })) },
          { name: 'need', arguments: ['who', 'note', 'where'].map(name => ({ name, required: name !== 'note' })) },
        ] }
      },
      async getPrompt(input: { arguments: unknown }) {
        calls.push(JSON.parse(JSON.stringify(input.arguments)))
        return { messages: [] }
      },
    },
  } as unknown as ConnectedMCPServer
  const [command, required] = await fetchCommandsForClient(server)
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
  if (required?.type !== 'prompt') throw new Error('Missing prompt')
  await expect(required.getPromptForCommand('', {} as never)).rejects.toThrow(
    'Missing required arguments: who, where. Usage: /mcp__prompt-args-fixture__need who note where',
  )
  await expect(required.getPromptForCommand('hello', {} as never)).rejects.toThrow(
    'Missing required argument: where.',
  )
  expect(calls).toHaveLength(0)
  await required.getPromptForCommand('"" note world', {} as never)
  expect(calls).toEqual([{ who: '', note: 'note', where: 'world' }])
})
