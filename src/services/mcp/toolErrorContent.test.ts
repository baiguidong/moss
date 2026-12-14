import { expect, test } from 'bun:test'
import { callMCPToolWithUrlElicitationRetry } from './client.js'
import type { ConnectedMCPServer } from './types.js'

const text = (value: string) => ({ type: 'text', text: value })
const link = { type: 'resource_link', name: 'notes', uri: 'file:///notes' }
const resource = { type: 'resource', resource: { uri: 'file:///notes', text: 'nested' } }

test('local MCP errors retain ordered details, links, blank lines and metadata', async () => {
  const cases = [
    [{ content: [resource, text('first'), text(''), { ...link, description: 'context' }, text('最后')] },
      'first\n\n[Resource link: notes] file:///notes (context)\n最后'],
    [{ content: [link] }, '[Resource link: notes] file:///notes'],
    [{ content: [text('')] }, ''],
    [{ content: [resource], error: 'legacy' }, 'Unknown error'],
    [{ content: [], error: 'legacy' }, 'legacy'],
    [{ content: [] }, 'Unknown error'],
  ] as const
  for (const [result, message] of cases) {
    const metadata = { retryable: false }
    const client = {
      name: 'fixture',
      type: 'connected',
      config: { type: 'sdk', name: 'fixture', scope: 'dynamic' },
      client: { callTool: async () => ({ ...result, isError: true, _meta: metadata }) },
    } as unknown as ConnectedMCPServer
    await expect(callMCPToolWithUrlElicitationRetry({
      client, clientConnection: client, tool: 'sample', args: {},
      signal: new AbortController().signal, setAppState: () => {},
    })).rejects.toMatchObject({ name: 'McpToolCallError', message, mcpMeta: { _meta: metadata } })
  }
})
