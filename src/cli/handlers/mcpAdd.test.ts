import { expect, test } from 'bun:test'
import { mcpConfigFromArgs } from './mcpAdd'

test('stdio preserves child flags, empty values and the last environment assignment', () => {
  const args = ['--scope', 'user', 'file with spaces']
  expect(mcpConfigFromArgs('node', args, { env: ['X=a', 'EMPTY=', 'X=b=c'] }))
    .toEqual({ type: 'stdio', command: 'node', args, env: { X: 'b=c', EMPTY: '' } })
  expect(() => mcpConfigFromArgs('node', [], { env: ['no-value'] })).toThrow()
})

test('HTTP accepts the alias, repeated headers and OAuth settings', () => {
  const url = 'http://localhost/mcp'
  expect(mcpConfigFromArgs(url, [], { transport: 'streamable-http',
    header: ['X: original', 'X: value:two'], clientId: 'test', callbackPort: '1234',
  })).toEqual({ type: 'http', url, headers: { X: 'value:two' },
    oauth: { clientId: 'test', callbackPort: 1234 } })
  expect(mcpConfigFromArgs(url, [], {}).type).toBe('stdio')
  for (const callbackPort of ['0', '65536', 'bad']) {
    expect(() => mcpConfigFromArgs(url, [], { transport: 'sse', callbackPort })).toThrow()
  }
})
