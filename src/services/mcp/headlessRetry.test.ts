import { expect, test } from 'bun:test'
import { retryHeadlessMcpConnection } from './headlessRetry.js'
import type { FailedMCPServer, MCPServerConnection } from './types.js'

function failed(httpStatus?: number): FailedMCPServer {
  return {
    name: 'retry-fixture',
    type: 'failed',
    config: { type: 'http', url: 'https://example.invalid/mcp', scope: 'dynamic' },
    error: 'HTTP 503',
    httpStatus,
  }
}

async function replay(initial: MCPServerConnection, replies: MCPServerConnection[], replace?: 'before' | 'during') {
  const delays: number[] = []
  const results: MCPServerConnection[] = []
  let current = initial
  let attempts = 0
  await retryHeadlessMcpConnection(initial, {
    current: () => current,
    publish: ({ client }) => {
      current = client
      results.push(client)
    },
    wait: async ms => {
      delays.push(ms)
      if (replace === 'before') current = { ...initial }
    },
    connect: async publish => {
      if (replace === 'during') current = { ...initial }
      publish({ client: replies[attempts++] ?? failed(503), tools: [], commands: [] })
    },
  })
  return { delays, results, attempts }
}

test('retries only transient HTTP handshake statuses, never error text', async () => {
  for (const status of [undefined, 400, 403, 404, 408, 429, 501, 505, 529, 599]) {
    expect((await replay(failed(status), [])).attempts).toBe(0)
  }
  expect((await replay({
    ...failed(503), config: { type: 'sse', url: 'https://example.invalid', scope: 'dynamic' },
  }, [])).attempts).toBe(0)
  for (const status of [500, 502, 503, 504]) {
    const { attempts, delays } = await replay(failed(status), [])
    expect(attempts).toBe(3)
    expect(delays).toEqual([500, 1500, 4000])
  }
})

test('stops when a later handshake requires auth or returns a permanent failure', async () => {
  const initial = failed(503)
  const auth = { name: initial.name, config: initial.config, type: 'needs-auth' as const }
  expect((await replay(initial, [auth])).results).toEqual([auth])
  expect((await replay(initial, [failed(502), failed(404)])).attempts).toBe(2)
})

test('replacement before or during a handshake wins even for an identical config', async () => {
  const initial = failed(503)
  expect((await replay(initial, [], 'before')).attempts).toBe(0)
  let cleaned = 0
  const connected = {
    ...initial, type: 'connected', cleanup: async () => { cleaned++ },
  } as unknown as MCPServerConnection
  expect((await replay(initial, [connected], 'during')).results).toEqual([])
  expect(cleaned).toBe(1)
  expect((await replay(initial, [connected])).results).toEqual([connected])
  expect(cleaned).toBe(1)
})

test('a concurrent SDK server removal takes precedence over a completed retry', async () => {
  const initial = failed(503)
  let current: MCPServerConnection | undefined = initial
  let pending: Promise<void> | undefined
  let published = false
  await retryHeadlessMcpConnection(initial, {
    current: () => current,
    publish: () => { published = true },
    wait: async () => {},
    pendingChanges: () => pending,
    connect: async publish => {
      pending = Bun.sleep(10).then(() => { current = undefined })
      publish({ client: failed(404), tools: [], commands: [] })
    },
  })
  expect(current).toBeUndefined()
  expect(published).toBe(false)
})
