import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchTestInstance } from '../src/app-testing/instance.mjs'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-thinking-fallback-cdp-'))
const home = path.join(root, 'home')
const workspace = path.join(root, 'workspace')
const output = path.resolve('output/thinking-fallback-cdp')
await fs.mkdir(workspace, { recursive: true })
await fs.mkdir(output, { recursive: true })

const requests = []
let requestFailure
const model = createServer(async (req, res) => {
  try {
    if (req.method === 'GET') return res.end(JSON.stringify({ data: [{ id: 'fixture-model' }] }))
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks))
    requests.push(body)
    if (body.thinking && requests.filter(request => request.messages).length === 1) {
      res.writeHead(400, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'thinking: Extra inputs are not permitted' } }))
    }
    assert.equal(body.thinking, undefined, 'recovered request must omit the rejected thinking field')
    const events = [
      { type: 'message_start', message: { id: randomUUID(), type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'THINKING_RECOVERED' } },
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
    if (await check()) return
    await delay(100)
  }
  throw new Error(`Timed out: ${label}`)
}

let target, browser, failed = true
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
      thinkingMode: 'disabled',
      appearance: { themeMode: 'light' },
      autoMemory: { enabled: false, extractionEnabled: false },
      managedRuntimes: { node: false, python: false, git: false },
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
  const session = (await page.evaluate(async workspace => (await window.agentDesktop.createSession({ title: 'Thinking fallback CDP', workspace, permissionMode: 'bypassPermissions' })).summary, workspace))
  const send = page.evaluate(({ sessionId }) => window.agentDesktop.send({ sessionId, prompt: '触发 thinking 兼容重试' }), { sessionId: session.id })
  await until(() => requests.filter(request => request.messages).length >= 2, 'thinking retry requests')
  const result = await send
  await page.getByText('Thinking fallback CDP', { exact: true }).first().click().catch(() => {})
  await until(() => page.getByText('THINKING_RECOVERED', { exact: true }).count().then(count => count > 0), 'visible recovered reply')
  const cdp = {
    platform: `${process.platform} ${process.arch} Electron`,
    result: 'passed',
    requests: requests.filter(request => request.messages).map((request, attempt) => ({ attempt: attempt + 1, thinking: request.thinking ?? null })),
    visibleText: 'THINKING_RECOVERED',
    sessionResult: result?.status || result?.type || 'ok',
    notes: 'Isolated Electron launched with launchTestInstance and connected through Playwright chromium.connectOverCDP. The gateway rejected the disabled thinking field on the first request, and the same desktop session retried without that field and rendered the recovered reply.',
  }
  await fs.writeFile(path.join(output, 'CDP-验收.json'), JSON.stringify(cdp, null, 2) + '\n')
  console.log(JSON.stringify(cdp, null, 2))
  failed = false
} finally {
  await browser?.close().catch(() => {})
  await target?.close().catch(() => {})
  model.close()
  if (failed) console.error('isolated artifacts:', root)
  else await fs.rm(root, { recursive: true, force: true })
}
