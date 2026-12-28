import assert from 'node:assert/strict'
import { test } from 'node:test'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { createRequire } from 'node:module'

const cjs = createRequire(import.meta.url)('@modelcontextprotocol/sdk/client/stdio.js') as {
  StdioClientTransport: typeof StdioClientTransport
}

for (const [format, Transport] of [
  ['esm', StdioClientTransport],
  ['cjs', cjs.StdioClientTransport],
] as const) {
  test(`${format} stdio yields between bursts without losing or reordering messages`, async () => {
    const transport = new Transport({
      command: 'node',
      args: ['-e', `
        process.stdout.write(Array.from({ length: 4096 }, (_, id) =>
          JSON.stringify({ jsonrpc: '2.0', id, result: {} }) + '\\n'
        ).join(''))
      `],
    })
    const ids: unknown[] = []
    let countAtYield = 0
    transport.onmessage = message => {
      if ('id' in message) ids.push(message.id)
      if (ids.length === 1) setImmediate(() => { countAtYield = ids.length })
    }
    const closed = new Promise<void>(resolve => { transport.onclose = resolve })
    try {
      await transport.start()
      await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 3000).unref())])
      assert.deepEqual(ids, Array.from({ length: 4096 }, (_, i) => i))
      assert.ok(countAtYield > 0 && countAtYield < ids.length)
    } finally {
      await transport.close()
    }
  })

  test(`${format} stdio counts bytes per line and closes on unterminated oversized output`, async () => {
    const transport = new Transport({
      command: 'node',
      args: ['-e', `
        const max = 16 * 1024 * 1024
        const line = JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\\n'
        process.stdout.write(line.padStart(max, ' ') + line + line)
        process.stdout.write('界'.repeat(Math.ceil(max / 3)))
        process.stdin.resume()
      `],
    })
    const messages: string[] = []
    const errors: string[] = []
    transport.onmessage = m => { if ('method' in m) messages.push(m.method) }
    transport.onerror = err => { errors.push(err.message) }
    const closed = new Promise<void>(resolve => { transport.onclose = resolve })
    try {
      await transport.start()
      await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 3000).unref())])
      assert.equal(transport.pid, null)
      assert.deepEqual(errors, ['MCP stdout line exceeded 16 MiB'])
      assert.deepEqual(messages, Array(3).fill('notifications/initialized'))
    } finally {
      await transport.close()
    }
  })
}
