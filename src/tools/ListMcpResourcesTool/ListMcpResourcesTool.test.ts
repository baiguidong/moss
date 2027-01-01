import { expect, test } from 'bun:test'
import { getEventListeners } from 'node:events'
import { ListMcpResourcesTool } from './ListMcpResourcesTool.js'
import type { ToolUseContext } from '../../Tool.js'

test('interrupting one reader leaves the shared resource request available to another', async () => {
  const page = Promise.withResolvers<{ resources: { name: string; uri: string }[] }>()
  const started = Promise.withResolvers<void>()
  let requests = 0
  const server = {
    name: 'readers',
    type: 'connected',
    config: { type: 'sdk' },
    capabilities: { resources: {} },
    client: {
      request() {
        requests++
        started.resolve()
        return page.promise
      },
    },
  }
  const read = (abortController: AbortController) =>
    ListMcpResourcesTool.call({}, {
      options: { mcpClients: [server] },
      abortController,
    } as unknown as ToolUseContext)
  const first = new AbortController()
  const second = new AbortController()
  const pending = read(first)
  await started.promise
  const other = read(second)
  first.abort()
  try {
    const status = await Promise.race([
      pending.then(() => 'completed', () => 'aborted'),
      Bun.sleep(200).then(() => 'waiting'),
    ])
    expect(status).toBe('aborted')
  } finally {
    page.resolve({ resources: [{ name: 'file', uri: 'file:///example' }] })
  }
  expect((await other).data).toEqual([{ server: 'readers', name: 'file', uri: 'file:///example' }])
  expect(requests).toBe(1)
  expect(getEventListeners(second.signal, 'abort')).toHaveLength(0)
})
