import { expect, test } from 'bun:test'
import { createLSPClient } from './LSPClient.js'

test('reports an initialized server that exits cleanly as a crash', async () => {
  const crashes: Error[] = []
  const client = createLSPClient('fixture', error => crashes.push(error))
  await client.start(process.execPath, ['-e', `
    const rpc = require('vscode-jsonrpc/node.js')
    const connection = rpc.createMessageConnection(process.stdin, process.stdout)
    connection.onRequest('initialize', () => ({ capabilities: {} }))
    connection.onNotification('initialized', () => setTimeout(() => process.exit(0), 30))
    connection.listen()
  `])
  await client.initialize({ processId: process.pid, capabilities: {} })
  for (let i = 0; i < 30 && crashes.length === 0; i++) await Bun.sleep(20)
  expect(crashes).toHaveLength(1)
  expect(crashes[0]?.message).toMatch(/unexpectedly/)
  await client.stop()
})
