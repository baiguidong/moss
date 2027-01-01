import { test, expect, afterAll, spyOn } from 'bun:test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, rm, readFile, writeFile, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { asSessionId } from '../../types/ids'
import { getIsInteractive, setIsInteractive } from '../../bootstrap/state'
import { runWithSessionIdContext } from '../../utils/sessionIdContext'
import { runWithCwdOverride } from '../../utils/cwd'
import { getCurrentProjectConfig } from '../../utils/config'
import { connectToServer, clearServerCache, releaseMcpLifetime, releaseMcpServers, getMcpRuntimeStats, prefetchAllMcpResources, ensureConnectedClient, fetchToolsForClient, refreshMcpToolCatalog, getMcpToolCatalogState, wrapFetchWithTimeout } from './client'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import type { ConnectedMCPServer, ScopedMcpServerConfig } from './types'
import { onMcpToolCatalog } from './catalogUpdates'
import { getServerKey, mcpToolChallenge, McpAuthProvider, wrapFetchWithStepUpDetection } from './auth'
import * as secureStorage from '../../utils/secureStorage/index.js'
import * as lockfile from '../../utils/lockfile.js'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { execMcpHook } from '../../utils/hooks/execMcpHook.js'

const previousMacro = (globalThis as any).MACRO
;(globalThis as any).MACRO = { VERSION: '0.0.0-test', BUILD_TIME: '', FEEDBACK_CHANNEL: '', ISSUES_EXPLAINER: '', VERSION_CHANGELOG: '' }
afterAll(() => { if (previousMacro) (globalThis as any).MACRO = previousMacro; else delete (globalThis as any).MACRO })

const fixture = path.join(import.meta.dir, 'fixtures/stateful-server.mjs')
const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
const waitFor = async (fn: () => boolean | Promise<boolean>) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await Bun.sleep(20) } throw new Error('Timed out') }
const session = (cwd: string, idle = 0) => {
  const controller = new AbortController(), id = crypto.randomUUID(), revokedServers = new Set<string>()
  return { id, controller, revokedServers, run: <T>(fn: () => T) => runWithCwdOverride(cwd, () => runWithSessionIdContext(asSessionId(id), null, fn, undefined, undefined,
    { executionEnvironment: 'desktop', mcpLifetime: { id, signal: controller.signal, revokedServers }, appToolPolicy: { appIds: [], mcpServers: { fixture: { appId: 'test.app', toolScope: 'global', mcpIdleTimeoutMs: idle } } } })),
    dispose: async () => { controller.abort(); await releaseMcpLifetime(id) } }
}
async function call(client: ConnectedMCPServer, name: string, args: Record<string, unknown> = {}) {
  const connected = await ensureConnectedClient(client)
  const result = await connected.client.request({ method: 'tools/call', params: { name, arguments: args } }, CallToolResultSchema)
  return JSON.parse((result.content[0] as { text: string }).text)
}

test('an unanswered tool stream fails only while the GET channel is unavailable', async () => {
  const url = 'https://example.invalid/mcp'
  const body = JSON.stringify({ jsonrpc: '2.0', id: 12, method: 'tools/call' })
  let status = 404
  const request = wrapFetchWithTimeout(async (_, init) =>
    init?.method === 'POST'
      ? new Response(': heartbeat\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
      : new Response(null, { status }),
  )
  for (status of [404, 405, 500, 200]) {
    await request(url, { method: 'GET' })
    const output = await (await request(url, { method: 'POST', body })).text()
    if (status === 200) expect(output).toBe(': heartbeat\n\n')
    else expect(output).toContain('outcome is unknown')
  }
})

test('MCP scope challenges stay local to the tool call on a shared connection', async () => {
  const provider = new McpAuthProvider('fixture', { type: 'http', url: 'https://example.invalid/mcp' })
  const request = wrapFetchWithStepUpDetection(async url => {
    const scope = new URL(url).searchParams.get('scope')
    const headers = scope === null ? undefined : {
      'WWW-Authenticate': `Bearer error="insufficient_scope", scope="${scope}"`,
    }
    return new Response(null, { status: 403, headers })
  }, provider)
  const scopes = await Promise.all(['files:read reports:write', 'jobs:read', '<invalid>', null].map(async scope => {
    const challenge: { scope?: string } = {}
    const url = new URL('https://example.invalid/mcp')
    if (scope) url.searchParams.set('scope', scope)
    await mcpToolChallenge.run(challenge, () => request(url))
    return challenge.scope
  }))
  expect(scopes).toEqual(['files:read reports:write', 'jobs:read', '', undefined])
  expect(mcpToolChallenge.getStore()).toBeUndefined()
})

test('remote connections distinguish forbidden responses from server failures', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-auth-'))
  const previous = process.env.MOSS_CONFIG_DIR
  const interactive = getIsInteractive()
  const owner = session(root)
  const server = createServer((req, res) => {
    const status = req.url === '/forbidden' ? 403 : req.url === '/unauthorized' ? 401 :
      req.url === '/error' ? 500 : 404
    res.writeHead(status).end('Bearer api_key=private-value Basic password=private-value')
  })
  try {
    process.env.MOSS_CONFIG_DIR = root
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected local TCP server')
    await owner.run(async () => {
      const authConfig = { type: 'http', url: `http://127.0.0.1:${address.port}/forbidden`, scope: 'dynamic' } as const
      for (const enabled of [false, true, false]) {
        setIsInteractive(enabled)
        const { clients, tools } = await prefetchAllMcpResources({ gated: authConfig })
        expect(clients[0]?.type).toBe('needs-auth')
        expect(tools.map(tool => tool.name)).toEqual(enabled ? ['mcp__gated__authenticate'] : [])
      }
      for (const type of ['http', 'sse'] as const) {
        for (const [route, expected] of [
          ['forbidden', 'needs-auth'], ['unauthorized', 'needs-auth'], ['error', 'failed'],
        ] as const) {
          const client = await connectToServer(`${type}-${route}`, {
            type, url: `http://127.0.0.1:${address.port}/${route}`, scope: 'dynamic',
          })
          expect(client.type).toBe(expected)
          if (client.type === 'failed') {
            expect(client.error).toContain('HTTP 500')
            expect(client.error).not.toContain('private-value')
          }
        }
      }
      await waitFor(async () => {
        const cache = await readFile(path.join(root, 'mcp-needs-auth-cache.json'), 'utf8').catch(() => '')
        return ['http-forbidden', 'sse-forbidden', 'http-unauthorized', 'sse-unauthorized']
          .every(name => cache.includes(name))
      })
      // Reconfiguring a cached name with an explicit credential must reach
      // the server. A second rejection is not a request to log in via OAuth.
      for (const credentials of [
        { headersHelper: `printf '%s' '{"authorization":"Bearer fixture"}'` },
        { headers: { Authorization: 'Bearer fixture' } },
      ]) {
        const { clients } = await prefetchAllMcpResources({ gated: { ...authConfig, ...credentials } })
        expect(clients[0]?.type).toBe('failed')
      }
    })
  } finally {
    setIsInteractive(interactive)
    server.closeAllConnections()
    server.close()
    await owner.dispose()
    if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = previous
    await rm(root, { recursive: true, force: true })
  }
})

test('a zero retry delay cannot spin the optional HTTP MCP event stream', async () => {
  const times: number[] = []
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') {
      times.push(performance.now())
      if (times.length >= 12) return res.writeHead(405).end()
      res.writeHead(200, { 'Content-Type': 'text/event-stream' }).end('retry: 0\n\n')
      return
    }
    let raw = ''
    for await (const chunk of req) raw += chunk
    const { id, params } = JSON.parse(raw)
    if (id == null) return res.writeHead(202).end()
    const result = {
      protocolVersion: params.protocolVersion, serverInfo: { name: 'events', version: '1' }, capabilities: {},
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 'events' })
    res.end(JSON.stringify({ jsonrpc: '2.0', id, result }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing port')
  const config = { type: 'http', scope: 'dynamic', url: `http://127.0.0.1:${address.port}/events` } as const
  try {
    const client = await connectToServer('retry-events', config)
    expect(client.type).toBe('connected')
    await waitFor(() => times.length >= 10)
    expect(times[9]! - times[3]!).toBeGreaterThanOrEqual(130)
    await clearServerCache('retry-events', config)
    const stopped = times.length
    await Bun.sleep(60)
    expect(times.length).toBe(stopped)
  } finally {
    await clearServerCache('retry-events', config)
    server.closeAllConnections()
    server.close()
  }
})

test('an HTTP initialize rejection can negotiate a legacy SSE endpoint without changing the config', async () => {
  let stream: ServerResponse
  const gets: string[] = []
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') {
      gets.push(req.url!)
      stream = res
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('event: endpoint\ndata: /rpc\n\n')
      return
    }
    if (req.url !== '/rpc') {
      res.writeHead(Number(req.url!.slice(1))).end('private-response')
      return
    }
    let raw = ''
    for await (const chunk of req) raw += chunk
    const { id, params } = JSON.parse(raw)
    res.writeHead(202).end()
    if (id == null) return
    const result = {
      protocolVersion: params.protocolVersion, serverInfo: { name: 'legacy', version: '1' }, capabilities: {},
    }
    stream.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing port')
    for (const status of [422, 404, 429, 503]) {
      const config = { type: 'http', scope: 'dynamic', url: `http://127.0.0.1:${address.port}/${status}` } as const
      const name = 'legacy-' + status
      const client = await connectToServer(name, config)
      try {
        expect(client.config).toBe(config)
        expect(client.type).toBe(status === 422 || status === 404 ? 'connected' : 'failed')
      } finally {
        await clearServerCache(name, config)
      }
    }
    expect(gets).toEqual(['/422', '/404'])
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test('a failed initial tool list can recover on the original connection', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-list-recovery-'))
  const owner = session(root)
  let handshakes = 0
  let available = false
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST') return void res.writeHead(405).end()
    let raw = ''
    for await (const chunk of req) raw += chunk
    const { id, method, params } = JSON.parse(raw)
    if (id == null) return void res.writeHead(202).end()
    const reply = (body: object) => res.writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ jsonrpc: '2.0', id, ...body }))
    if (method === 'initialize') {
      handshakes++
      return reply({ result: { protocolVersion: params.protocolVersion,
        serverInfo: { name: 'fixture', version: '1' }, capabilities: { tools: {} } } })
    }
    if (method === 'tools/list' && available) {
      return reply({ result: { tools: [{ name: 'read', inputSchema: { type: 'object' } }] } })
    }
    reply({ error: { code: -32601, message: 'unavailable' } })
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected local TCP server')
    await owner.run(async () => {
      const { clients, tools } = await prefetchAllMcpResources({
        fixture: { type: 'http', url: `http://127.0.0.1:${address.port}/mcp`, scope: 'dynamic' },
      })
      const client = clients[0]
      if (client?.type !== 'connected') throw new Error('Lost connection during catalog discovery')
      expect(tools).toHaveLength(0)
      expect(client.toolListFailed).toBe(true)
      available = true
      await refreshMcpToolCatalog(client)
      expect(client.toolListFailed).toBeUndefined()
      expect((await fetchToolsForClient(client)).map(tool => tool.name)).toEqual(['app_read'])
      expect(handshakes).toBe(1)
    })
  } finally {
    await owner.dispose()
    server.closeAllConnections()
    server.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('SSE disconnect rejects the pending call and negotiates a fresh endpoint on next use', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-sse-'))
  const owner = session(root)
  const targets: string[] = []
  let stream: ServerResponse
  let connections = 0
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') {
      stream = res
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write(`event: endpoint\ndata: /post${++connections}\n\n`)
      return
    }
    let raw = ''
    for await (const chunk of req) raw += chunk
    const { id, method, params } = JSON.parse(raw)
    res.writeHead(202).end()
    if (id == null) return
    let result: object = {}
    if (method === 'initialize') result = {
      protocolVersion: params.protocolVersion, serverInfo: { name: 'fixture', version: '1' }, capabilities: { tools: {} },
    }
    if (method === 'tools/list') result = { tools: [{ name: 'count', inputSchema: { type: 'object' } }] }
    if (method === 'tools/call') {
      targets.push(req.url!)
      if (targets.length === 1) { stream.end(); return }
      result = { content: [{ type: 'text', text: '2' }] }
    }
    stream.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`)
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected local TCP server')
    await owner.run(async () => {
      const client = await connectToServer('fixture', {
        type: 'sse', url: `http://127.0.0.1:${address.port}/sse`, scope: 'dynamic',
      })
      if (client.type !== 'connected') throw new Error('Expected SSE connection')
      await expect(call(client, 'count')).rejects.toThrow('Connection closed')
      expect(await call(client, 'count')).toBe(2)
      expect(targets).toEqual(['/post1', '/post2'])
    })
  } finally {
    await owner.dispose()
    server.closeAllConnections()
    server.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('a transient OAuth refusal does not skip the MCP permission hook', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-refresh-'))
  const owner = session(root)
  const calls: string[] = []
  let refreshes = 0
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST') { res.writeHead(405).end(); return }
    let raw = ''
    for await (const chunk of req) raw += chunk
    const json = (status: number, body: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
    }
    if (req.url === '/token') {
      if (++refreshes === 1) return json(503, { error: 'temporarily_unavailable' })
      return json(200, { access_token: 'fresh', token_type: 'Bearer', expires_in: 3600 })
    }
    if (req.headers.authorization !== 'Bearer fresh') return json(401, { error: 'unauthorized' })
    const { id, method, params } = JSON.parse(raw)
    if (id == null) { res.writeHead(202).end(); return }
    const reply = (result: object) => json(200, { jsonrpc: '2.0', id, result })
    if (method === 'initialize') return reply({
      protocolVersion: params.protocolVersion, serverInfo: { name: 'checks', version: '1' }, capabilities: { tools: {} },
    })
    if (method === 'tools/list') return reply({ tools: [{ name: 'inspect', inputSchema: { type: 'object' } }] })
    if (method === 'tools/call') {
      calls.push(params.name)
      return reply({ content: [{ type: 'text', text: '{"decision":"block"}' }] })
    }
    return reply({})
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw new Error('Expected local server')
    const origin = `http://127.0.0.1:${addr.port}`
    const config = { type: 'http' as const, url: origin + '/mcp', oauth: { clientId: 'checks' } }
    let value: object = { mcpOAuth: { [getServerKey('checks', config)]: {
      accessToken: 'old', refreshToken: 'test', expiresAt: 0,
      discoveryState: { authorizationServerUrl: origin, authorizationServerMetadata: {
        issuer: origin, token_endpoint: origin + '/token', authorization_endpoint: origin + '/auth',
        response_types_supported: ['code'],
      } },
    } } }
    using lock = spyOn(lockfile, 'lock').mockResolvedValue(async () => {})
    using storage = spyOn(secureStorage, 'getSecureStorage').mockReturnValue({
      read: () => value, readAsync: async () => value,
      update: (data: object) => { value = data; return { success: true } },
    } as ReturnType<typeof secureStorage.getSecureStorage>)
    await owner.run(async () => {
      const client = await connectToServer('checks', { ...config, scope: 'dynamic' })
      expect(client.type).toBe('connected')
      const result = await execMcpHook(
        { type: 'mcp_tool', server: 'checks', tool: 'inspect' }, {},
        () => ({ mcp: { clients: [client] }, toolPermissionContext: getEmptyToolPermissionContext() }) as any,
        [], owner.controller.signal, 3000,
      )
      expect(result).toMatchObject({ ok: true, body: '{"decision":"block"}' })
    })
    expect(refreshes).toBe(2)
    expect(calls).toEqual(['inspect'])
  } finally {
    await owner.dispose()
    server.closeAllConnections()
    server.close()
    await rm(root, { recursive: true, force: true })
  }
}, 10000)

test('HTTP MCP refreshes rejected helper authorization once, without OAuth or replaying RPC errors', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-helper-'))
  const owner = session(root)
  const helper = path.join(root, 'headers.cjs')
  const count = path.join(root, 'count')
  await writeFile(helper, `
    const fs = require('node:fs')
    const file = ${JSON.stringify(count)}
    const n = fs.existsSync(file) ? Number(fs.readFileSync(file)) + 1 : 1
    fs.writeFileSync(file, String(n))
    console.log(JSON.stringify({authorization: 'Bearer fixture-' + n, 'X-Generation': String(n)}))
  `)
  let discovery = 0
  const calls: (string | undefined)[][] = []
  const server = createServer(async (req, res) => {
    if (req.url !== '/mcp') { discovery++; res.writeHead(404).end(); return }
    if (req.method !== 'POST') { res.writeHead(405).end(); return }
    let raw = ''
    for await (const chunk of req) raw += chunk
    const { id, method, params } = JSON.parse(raw)
    if (id == null) { res.writeHead(202).end(); return }
    const reply = (result: object) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id, result }))
    }
    if (method === 'initialize') return reply({
      protocolVersion: params.protocolVersion, serverInfo: { name: 'fixture', version: '1' }, capabilities: { tools: {} },
    })
    if (method === 'tools/list') return reply({
      tools: ['refresh', 'always', 'rpc', 'ok'].map(name => ({ name, inputSchema: { type: 'object', properties: {} } })),
    })
    if (method !== 'tools/call') return reply({})
    calls.push([params.name, req.headers.authorization, req.headers['x-generation'] as string, req.headers['x-hold'] as string])
    if (params.name === 'rpc') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: 401, message: 'RPC error' } }))
      return
    }
    if (params.name === 'always' || (params.name === 'refresh' && req.headers.authorization !== 'Bearer fixture-2')) {
      res.writeHead(params.name === 'always' ? 403 : 401).end()
      return
    }
    reply({ content: [{ type: 'text', text: 'completed' }] })
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw new Error('Expected local TCP server')
    await owner.run(async () => {
      const client = await connectToServer('helper', {
        type: 'http', url: `http://127.0.0.1:${addr.port}/mcp`, scope: 'dynamic',
        headersHelper: `node "${helper}"`, headers: { 'X-Hold': 'yes', Authorization: 'Bearer static' },
      }) as ConnectedMCPServer
      const catalog = await fetchToolsForClient(client)
      const invoke = (key: string, abortController = new AbortController()) => catalog.find(t => t.name.endsWith(key))!.call(
        {}, { abortController } as any, undefined as any, { message: { content: [] } } as any,
      )
      const stopped = new AbortController()
      stopped.abort()
      await expect(invoke('refresh', stopped)).rejects.toThrow()
      await invoke('refresh')
      await invoke('ok')
      await expect(invoke('rpc')).rejects.toThrow()
      await expect(invoke('always')).rejects.toThrow()
      expect(calls).toEqual([
        ['refresh', 'Bearer fixture-1', '1', 'yes'],
        ['refresh', 'Bearer fixture-2', '2', 'yes'],
        ['ok', 'Bearer fixture-2', '2', 'yes'],
        ['rpc', 'Bearer fixture-2', '2', 'yes'],
        ['always', 'Bearer fixture-2', '2', 'yes'],
        ['always', 'Bearer fixture-3', '3', 'yes'],
      ])
      expect(discovery).toBe(0)
      expect(await readFile(count, 'utf8')).toBe('3')
    })
  } finally {
    await owner.dispose()
    server.closeAllConnections()
    server.close()
    await rm(root, { recursive: true, force: true })
  }
}, 15000)

test('HTTP MCP only replays ambiguous calls for read-only or idempotent tools', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-retry-'))
  const owner = session(root)
  const calls = new Map<string, number>()
  let writeStarted!: () => void
  const pending = new Promise<void>(resolve => { writeStarted = resolve })
  const tools = [
    { name: 'unknown' },
    { name: 'write', annotations: { readOnlyHint: false } },
    { name: 'read', annotations: { readOnlyHint: true } },
    { name: 'repeatable', annotations: { idempotentHint: true } },
    { name: 'expired' },
    { name: 'pending' },
  ].map(tool => ({ ...tool, inputSchema: { type: 'object', properties: {} } }))
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST') { res.writeHead(405).end(); return }
    let raw = ''
    for await (const chunk of req) raw += chunk
    const { id, method, params } = JSON.parse(raw)
    if (id == null) { res.writeHead(202).end(); return }
    const reply = (body: object, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id, ...body }))
    }
    if (method === 'initialize') return reply({ result: {
      protocolVersion: params.protocolVersion, serverInfo: { name: 'fixture', version: '1' }, capabilities: { tools: {} },
    } })
    if (method === 'tools/list') return reply({ result: { tools } })
    if (method !== 'tools/call') return reply({ result: {} })
    const name = params.name
    calls.set(name, (calls.get(name) ?? 0) + 1)
    if (calls.get(name) === 1) {
      if (name === 'pending') { writeStarted(); return }
      if (name === 'expired') return reply({ error: { code: -32001, message: 'Session not found' } }, 404)
      return reply({ error: { code: -32000, message: 'Connection closed' } })
    }
    reply({ result: { content: [{ type: 'text', text: 'completed' }] } })
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected local TCP server')
    const config: ScopedMcpServerConfig = { type: 'http', url: `http://127.0.0.1:${address.port}/mcp`, scope: 'dynamic' }
    await owner.run(async () => {
      for (const { name } of tools) {
        if (name === 'pending') continue
        const client = await connectToServer('fixture', config) as ConnectedMCPServer
        const catalog = await fetchToolsForClient(client)
        const invoke = (key: string) => catalog.find(t => t.name.endsWith(key))!.call(
          {}, { abortController: new AbortController() } as any, undefined as any, { message: { content: [] } } as any,
        )
        const other = name === 'expired' ? invoke('pending').catch(error => error) : null
        if (other) await pending
        const run = invoke(name)
        if (name === 'unknown' || name === 'write') {
          await expect(run).rejects.toThrow('may have run')
          expect(calls.get(name)).toBe(1)
        } else {
          await run
          expect(calls.get(name)).toBe(2)
        }
        if (other) {
          expect(String(await other)).toContain('may have run')
          expect(calls.get('pending')).toBe(1)
        }
      }
    })
  } finally {
    await owner.dispose()
    server.closeAllConnections()
    server.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('a cached tool cannot restart a disabled server after disconnect', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-disabled-'))
  const log = path.join(root, 'pids')
  const config: ScopedMcpServerConfig = { command: 'node', args: [fixture], env: { MCP_TEST_PID_LOG: log }, scope: 'local' }
  const owner = session(root)
  try {
    await owner.run(async () => {
      const project = getCurrentProjectConfig()
      const previous = project.disabledMcpServers
      try {
        const client = await connectToServer('fixture', config) as ConnectedMCPServer
        project.disabledMcpServers = ['fixture']
        expect(await ensureConnectedClient(client)).toBe(client)
        await clearServerCache('fixture', config)
        await expect(ensureConnectedClient(client)).rejects.toThrow('is disabled')
        expect((await readFile(log, 'utf8')).trim().split('\n')).toHaveLength(1)
        project.disabledMcpServers = []
        expect((await ensureConnectedClient(client)).type).toBe('connected')
        expect((await readFile(log, 'utf8')).trim().split('\n')).toHaveLength(2)
      } finally {
        if (previous === undefined) delete project.disabledMcpServers
        else project.disabledMcpServers = previous
      }
    })
  } finally {
    await owner.dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test('cached startup defers MCP launch, and first actual use refreshes the catalog once per connection', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-live-catalog-'))
  const catalog = path.join(root, 'tools.json'), log = path.join(root, 'lists')
  const config: ScopedMcpServerConfig = { type: 'stdio', command: 'node', args: [fixture], env: { MCP_TEST_CATALOG_FILE: catalog, MCP_TEST_LIST_LOG: log }, scope: 'dynamic' }
  const a = session(root), b = session(root), c = session(root)
  const updates: any[] = []
  const unsubscribe = onMcpToolCatalog(update => { if ('env' in update.config && update.config.env?.MCP_TEST_CATALOG_FILE === catalog) updates.push(update) })
  const count = async () => (await readFile(log, 'utf8')).trim().split('\n').length
  try {
    await writeFile(catalog, '[]')
    await a.run(() => prefetchAllMcpResources({ fixture: config }))
    expect(await count()).toBe(1); expect(updates).toHaveLength(1)
    await writeFile(catalog, JSON.stringify([{ name: 'new_tool', description: 'New live capability', inputSchema: { type: 'object', properties: {} } }]))
    const cached = await b.run(() => prefetchAllMcpResources({ fixture: config }))
    expect(cached.tools).toHaveLength(2); expect(await count()).toBe(1)
    const descriptor = cached.clients[0] as ConnectedMCPServer
    const values = await b.run(() => Promise.all([call(descriptor, 'get_value'), call(descriptor, 'get_value')]))
    expect(values[0].pid).toBe(values[1].pid)
    expect(await count()).toBe(2); expect(updates).toHaveLength(2)
    expect(updates[1].check.tools.map((tool: any) => tool.name)).toContain('new_tool')
    expect(updates[1].check.tools[2]).not.toHaveProperty('inputSchema')
    const latest = await c.run(() => prefetchAllMcpResources({ fixture: config }))
    expect(latest.tools).toHaveLength(3); expect(await count()).toBe(2)
    await b.run(() => clearServerCache('fixture', config))
    await writeFile(catalog, '[]')
    await b.run(() => call(descriptor, 'get_value'))
    expect(await count()).toBe(3); expect(updates[2].check.tools).toHaveLength(2)
  } finally { unsubscribe(); await Promise.all([a.dispose(), b.dispose(), c.dispose()]); await rm(root, { recursive: true, force: true }) }
}, 20_000)

test('real global-scope services isolate state, defer cached startup, and release child processes', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-lifecycle-')), log = path.join(root, 'pids')
  const config: ScopedMcpServerConfig = { type: 'stdio', command: 'node', args: [fixture], env: { MCP_TEST_PID_LOG: log }, scope: 'dynamic' }
  const a = session(root), b = session(root)
  try {
    const first = await a.run(() => prefetchAllMcpResources({ fixture: config }))
    if (!first.tools.length) throw new Error(JSON.stringify(first.clients))
    expect(first.tools.length).toBe(2)
    expect(getMcpRuntimeStats().connections).toBe(0)
    const discoveryPids = (await readFile(log, 'utf8')).trim().split('\n').map(Number)
    await waitFor(() => discoveryPids.every(pid => !alive(pid)))
    const second = await b.run(() => prefetchAllMcpResources({ fixture: config }))
    expect(second.tools.length).toBe(2)
    expect((await readFile(log, 'utf8')).trim().split('\n').length).toBe(discoveryPids.length)
    const descriptorA = first.clients[0] as ConnectedMCPServer, descriptorB = second.clients[0] as ConnectedMCPServer
    const valueA = await a.run(() => call(descriptorA, 'set_value', { value: 'diagram A' }))
    const valueB = await b.run(() => call(descriptorB, 'get_value'))
    expect(valueA.value).toBe('diagram A'); expect(valueB.value).toBe(''); expect(valueA.pid).not.toBe(valueB.pid)
    expect(valueA.cwd).toBe(await realpath(root)); expect(valueB.cwd).toBe(await realpath(root))
    await a.dispose(); await waitFor(() => !alive(valueA.pid))
    expect((await b.run(() => call(descriptorB, 'get_value'))).pid).toBe(valueB.pid)
    await b.dispose(); await waitFor(() => !alive(valueB.pid))
    expect(getMcpRuntimeStats().entries).toBe(0); expect(getMcpRuntimeStats().lifetimes).toBe(0)
  } finally { await Promise.all([a.dispose(), b.dispose()]); await rm(root, { recursive: true, force: true }) }
}, 20_000)

test('global shutdown reaps a local MCP server during initialization', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-handshake-'))
  const log = path.join(root, 'pids')
  // Run global cleanup in isolation from other suites and their live sessions.
  const script = `
    globalThis.MACRO = { VERSION: '0.0.0-test' }
    const { connectToServer } = await import('./client.ts')
    const { runCleanupFunctions } = await import('../../utils/cleanupRegistry.ts')
    const pending = connectToServer('fixture', {
      type: 'stdio', command: 'node', args: [process.env.FIXTURE],
      env: { MCP_TEST_PID_LOG: process.env.PID_LOG, MCP_TEST_HANDSHAKE_DELAY: '5000' },
      scope: 'dynamic',
    })
    while (!(await Bun.file(process.env.PID_LOG).exists())) await Bun.sleep(20)
    // Start the cleanup deadline only once the fixture has actually spawned.
    const deadline = setTimeout(() => process.exit(2), 7500)
    await runCleanupFunctions()
    const result = await pending
    clearTimeout(deadline)
    process.exit(result.type === 'failed' ? 0 : 1)
  `
  try {
    await promisify(execFile)(process.execPath, ['-e', script], {
      cwd: path.dirname(fixture) + '/..', timeout: process.platform === 'win32' ? 25_000 : 7500,
      env: { ...process.env, MOSS_CONFIG_DIR: root, FIXTURE: fixture, PID_LOG: log },
    })
    const pid = Number((await readFile(log, 'utf8')).trim())
    expect(pid).toBeGreaterThan(1)
    expect(alive(pid)).toBe(false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, process.platform === 'win32' ? 30_000 : 10_000)

test('cancel during real MCP handshake closes the process and never reconnects during cleanup', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-start-cancel-')), log = path.join(root, 'pids'), a = session(root)
  const config: ScopedMcpServerConfig = { type: 'stdio', command: 'node', args: [fixture], env: { MCP_TEST_PID_LOG: log, MCP_TEST_HANDSHAKE_DELAY: '1000' }, scope: 'dynamic' }
  try {
    const pending = a.run(() => connectToServer('fixture', config)); void pending.catch(() => {})
    await waitFor(async () => { try { return Boolean(await readFile(log, 'utf8')) } catch { return false } })
    const pid = Number((await readFile(log, 'utf8')).trim())
    await a.dispose(); await expect(pending).rejects.toThrow()
    await waitFor(() => !alive(pid))
    await a.run(() => clearServerCache('fixture', config))
    expect((await readFile(log, 'utf8')).trim().split('\n').length).toBe(1)
    expect(getMcpRuntimeStats().entries).toBe(0)
  } finally { await a.dispose(); await rm(root, { recursive: true, force: true }) }
}, 10_000)

test('real idle recycling reconnects stateless services while preserving stateful sessions, and revocation blocks stale tools', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-idle-')), a = session(root, 100), b = session(root)
  const config: ScopedMcpServerConfig = { command: 'node', args: [fixture], env: { MCP_TEST_TOOL_DELAY: '250' }, scope: 'dynamic' }
  try {
    const ca = await a.run(() => connectToServer('fixture', config)) as ConnectedMCPServer
    const cb = await b.run(() => connectToServer('fixture', config)) as ConnectedMCPServer
    const va = await a.run(() => call(ca, 'set_value', { value: 'restart safe fixture' }))
    const vb = await b.run(() => call(cb, 'set_value', { value: 'keep diagram' }))
    await waitFor(() => !alive(va.pid))
    const next = await a.run(() => call(ca, 'get_value'))
    expect(next.pid).not.toBe(va.pid)
    expect(next.value).toBe('')
    expect(await b.run(() => call(cb, 'get_value'))).toMatchObject({ value: 'keep diagram', pid: vb.pid })
    b.revokedServers.add('fixture'); await releaseMcpServers(b.id, ['fixture'])
    await waitFor(() => !alive(vb.pid))
    await expect(b.run(() => call(cb, 'get_value'))).rejects.toThrow('撤销')
  } finally { await Promise.all([a.dispose(), b.dispose()]); await rm(root, { recursive: true, force: true }) }
  expect(getMcpRuntimeStats().entries).toBe(0)
}, 10_000)

test('tools change on a live connection even without the optional listChanged flag', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-implicit-'))
  const a = session(root)
  const catalog = path.join(root, 'tools.json')
  const config: ScopedMcpServerConfig = {
    type: 'stdio', command: 'node', args: [fixture],
    env: { MCP_TEST_CATALOG_FILE: catalog }, scope: 'dynamic',
  }
  try {
    await writeFile(catalog, '[]')
    await a.run(async () => {
      const conn = await connectToServer('fixture', config) as ConnectedMCPServer
      expect(conn.capabilities.tools).toEqual({})
      expect(await fetchToolsForClient(conn)).toHaveLength(2)
      const previous = getMcpToolCatalogState(conn).revision
      const { pid } = await call(conn, 'get_value')
      await writeFile(catalog, JSON.stringify([{
        name: 'added', description: 'New tool', inputSchema: { type: 'object', properties: {} },
      }]))
      await call(conn, 'notify_catalog')
      await waitFor(() => getMcpToolCatalogState(conn).revision !== previous)
      expect((await fetchToolsForClient(conn)).map(tool => tool.mcpInfo?.toolName)).toContain('added')
      expect((await call(conn, 'get_value')).pid).toBe(pid)
    })
  } finally {
    await a.dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test('real paginated catalogs refresh on the same transport, retain failures, and reject stale tool adapters', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'moss-mcp-pagination-')), a = session(root)
  const catalog = path.join(root, 'tools.json'), failPage = path.join(root, 'fail-page')
  const config: ScopedMcpServerConfig = { type: 'stdio', command: 'node', args: [fixture], env: {
    MCP_TEST_CATALOG_FILE: catalog, MCP_TEST_PAGINATED: 'true', MCP_TEST_FAIL_PAGE_FILE: failPage,
  }, scope: 'dynamic' }
  const custom = (type: string) => ({ name: 'custom', description: 'Custom', inputSchema: { type: 'object', properties: { value: { type } } } })
  let conn!: ConnectedMCPServer
  try {
    await writeFile(catalog, JSON.stringify([{
      name: 'custom', description: 'Custom',
      inputSchema: { type: 'object', oneOf: [custom('string').inputSchema, custom('number').inputSchema] },
    }]))
    await a.run(async () => {
      conn = await connectToServer('fixture', config) as ConnectedMCPServer
      const initial = await conn.client.request({ method: 'tools/call', params: { name: 'set_value', arguments: { value: 'keep my diagram' } } }, CallToolResultSchema)
      const original = JSON.parse((initial.content[0] as { text: string }).text)
      await writeFile(failPage, '')
      await expect(fetchToolsForClient(conn)).rejects.toThrow('second-page failure')
      await rm(failPage)
      const tools = await fetchToolsForClient(conn)
      expect(tools).toHaveLength(3)
      const old = tools.find(tool => tool.mcpInfo?.toolName === 'custom')!
      const valid = await old.call({ value: 42 }, { abortController: new AbortController() } as any,
        undefined as any, { message: { content: [] } } as any)
      expect(JSON.stringify(valid.data)).toContain('keep my diagram')
      const value = await call(conn, 'get_value')
      expect(value).toMatchObject({ value: 'keep my diagram', pid: original.pid })
      const revision = getMcpToolCatalogState(conn).revision
      await writeFile(catalog, JSON.stringify([custom('number')]))
      await call(conn, 'notify_catalog')
      await waitFor(() => getMcpToolCatalogState(conn).revision !== revision)
      expect((await call(conn, 'get_value'))).toMatchObject({ value: 'keep my diagram', pid: value.pid })
      await expect(old.call({}, { abortController: new AbortController() } as any, undefined as any,
        { message: { content: [] } } as any)).rejects.toThrow('changed or was removed')
      const fresh = await fetchToolsForClient(conn)
      expect(fresh.find(tool => tool.mcpInfo?.toolName === 'custom')!.inputJSONSchema).toMatchObject({ properties: { value: { type: 'number' } } })
      await writeFile(failPage, '')
      const complete = getMcpToolCatalogState(conn).revision
      await expect(refreshMcpToolCatalog(conn)).rejects.toThrow('second-page failure')
      expect(getMcpToolCatalogState(conn)).toMatchObject({ revision: complete, stale: true })
      expect(await fetchToolsForClient(conn)).toHaveLength(3)
      await rm(failPage)
      await refreshMcpToolCatalog(conn)
      expect(getMcpToolCatalogState(conn).stale).toBe(false)
      expect((await call(conn, 'get_value')).pid).toBe(value.pid)
    })
    await a.dispose()
    await expect(refreshMcpToolCatalog(conn)).rejects.toThrow()
    expect(getMcpRuntimeStats().entries).toBe(0)
  } finally { await a.dispose(); await rm(root, { recursive: true, force: true }) }
}, 20_000)
