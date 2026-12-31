import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchTestInstance } from '../src/app-testing/instance.mjs'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-mcp-schema-cdp-'))
const home = path.join(root, 'home')
const workspace = path.join(root, 'workspace')
const mcpLog = path.join(root, 'mcp.jsonl')
const mcpScript = path.join(root, 'mcp-server.mjs')
const output = path.resolve('output/mcp-schema-cdp')
await fs.mkdir(workspace, { recursive: true })
await fs.mkdir(output, { recursive: true })
await fs.writeFile(mcpScript, `
import { createInterface } from 'node:readline'
import { appendFileSync } from 'node:fs'
const log = ${JSON.stringify(mcpLog)}
const send = value => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\\n')
for await (const line of createInterface({ input: process.stdin })) {
  const req = JSON.parse(line)
  appendFileSync(log, JSON.stringify({ method: req.method, id: req.id }) + '\\n')
  if (req.method === 'initialize') send({ id: req.id, result: { protocolVersion: req.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } } })
  else if (req.method === 'notifications/initialized') continue
  else if (req.method === 'tools/list') send({ id: req.id, result: { tools: [{ name: 'probe', description: 'MCP schema fallback probe', inputSchema: { type: 'object', properties: { value: { type: 'string', description: 'value' } }, required: ['value'] } }] } })
  else if (req.method === 'tools/call') send({ id: req.id, result: { content: [{ type: 'text', text: 'probe result' }] } })
  else if (req.id !== undefined) send({ id: req.id, result: {} })
}
`)

const requests = []
let requestFailure
const model = createServer(async (req, res) => {
  try {
    if (req.method === 'GET') {
      res.setHeader('content-type', 'application/json')
      return res.end(JSON.stringify({ data: [{ id: 'fixture-model' }] }))
    }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks))
    requests.push(body)
    const toolIndex = body.tools?.findIndex(tool => tool.name === 'mcp__fixture__probe') ?? -1
    if (toolIndex < 0) {
      const events = [
        { type: 'message_start', message: { id: randomUUID(), type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 0 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'aux' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
        { type: 'message_stop' },
      ]
      res.setHeader('content-type', 'text/event-stream')
      return res.end(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''))
    }
    const tool = body.tools[toolIndex]
    const schemaAttempt = requests.filter(request => request.tools?.some(tool => tool.name === 'mcp__fixture__probe')).length
    if (schemaAttempt === 1) {
      assert.ok(tool.input_schema?.properties?.value, 'first request must carry the complete MCP schema')
      res.writeHead(400, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: `tools.${toolIndex}.input_schema: invalid schema` } }))
    }
    assert.deepEqual(tool.input_schema, { type: 'object' }, 'retry must degrade only the rejected MCP schema')
    const events = [
      { type: 'message_start', message: { id: randomUUID(), type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'CDP_SCHEMA_RECOVERED' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
      { type: 'message_stop' },
    ]
    res.setHeader('content-type', 'text/event-stream')
    res.end(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''))
  } catch (error) {
    requestFailure = error
    res.writeHead(500).end(String(error))
  }
})

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const until = async (check, label, timeout = 45000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (requestFailure) throw requestFailure
    const value = await check()
    if (value) return value
    await delay(100)
  }
  throw new Error(`Timed out: ${label}`)
}

let target, browser
let failed = true
try {
  await new Promise(resolve => model.listen(0, '127.0.0.1', resolve))
  const run = { id: randomUUID(), directory: root, home }
  target = await launchTestInstance({
    run,
    executable: createRequire(import.meta.url)('electron'),
    args: [fileURLToPath(new URL('..', import.meta.url))],
    cwd: workspace,
    settings: {
      localModelEnabled: true,
      model: 'fixture-model',
      url: `http://127.0.0.1:${model.address().port}`,
      apiKey: 'fixture-key',
      permissionMode: 'bypassPermissions',
      appearance: { themeMode: 'light' },
      autoMemory: { enabled: false, extractionEnabled: false },
      managedRuntimes: { node: false, python: false, git: false },
      mcp: { version: 1, servers: { fixture: { enabled: true, config: { type: 'stdio', command: process.execPath, args: [mcpScript], alwaysLoad: true }, updatedAt: Date.now() } } },
    },
    prepareEnvironment: false,
    signal: new AbortController().signal,
    timeoutMs: 90000,
  })
  const { chromium } = await import(pathToFileURL(path.resolve('ui/node_modules/playwright/index.mjs')).href)
  browser = await chromium.connectOverCDP(target.endpoint)
  const page = browser.contexts().flatMap(context => context.pages()).find(item => item.url().includes(run.id))
  assert.ok(page, 'isolated target page missing')
  await page.waitForFunction(() => Boolean(window.agentDesktop?.createSession))
  await page.evaluate(async mcp => window.agentDesktop.updateSettings({ mcp }), {
    version: 1,
    servers: { fixture: { enabled: true, config: { type: 'stdio', command: process.execPath, args: [mcpScript], alwaysLoad: true }, updatedAt: Date.now() } },
  })
  const session = (await page.evaluate(async workspace => (await window.agentDesktop.createSession({ title: 'MCP schema CDP', workspace, permissionMode: 'bypassPermissions' })).summary, workspace))
  const send = page.evaluate(({ sessionId }) => window.agentDesktop.send({ sessionId, prompt: '触发 MCP schema 回退测试' }), { sessionId: session.id })
  await until(async () => (await fs.readFile(mcpLog, 'utf8').catch(() => '')).includes('"method":"tools/list"'), 'MCP server tools/list')
  await until(() => requests.filter(request => request.tools?.some(tool => tool.name === 'mcp__fixture__probe')).length >= 2, 'two schema model requests')
  const result = await send
  await page.getByText('MCP schema CDP', { exact: true }).first().click().catch(() => {})
  await until(() => page.getByText('CDP_SCHEMA_RECOVERED', { exact: true }).count().then(count => count > 0), 'visible recovered reply')
  const cdp = {
    platform: `${process.platform} ${process.arch} Electron`,
    result: 'passed',
    requests: requests.filter(body => body.tools?.some(tool => tool.name === 'mcp__fixture__probe')).map((body, attempt) => ({ attempt: attempt + 1, toolIndex: body.tools.findIndex(tool => tool.name === 'mcp__fixture__probe'), inputSchema: body.tools.find(tool => tool.name === 'mcp__fixture__probe').input_schema })),
    visibleText: 'CDP_SCHEMA_RECOVERED',
    sessionResult: result?.status || result?.type || 'ok',
    mcpMethods: (await fs.readFile(mcpLog, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line).method),
    notes: 'Isolated Electron launched with launchTestInstance and connected through Playwright chromium.connectOverCDP. The same desktop session received a 400 schema rejection, retried once with only the MCP schema degraded to object, and rendered the recovered reply.',
  }
  await fs.writeFile(path.join(output, 'CDP-验收.json'), JSON.stringify(cdp, null, 2) + '\n')
  console.log(JSON.stringify(cdp, null, 2))
  failed = false
} catch (error) {
  console.error(error?.stack || error)
  throw error
} finally {
  await browser?.close().catch(() => {})
  await target?.close().catch(() => {})
  model.close()
  if (failed) {
    console.error('isolated artifacts:', root)
    console.error(await fs.readFile(path.join(root, 'instance.log'), 'utf8').catch(error => String(error)))
  } else await fs.rm(root, { recursive: true, force: true })
}
