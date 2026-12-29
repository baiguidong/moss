import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../../../../bin/cli.js', import.meta.url))

for (const action of ['interrupt', 'clear']) {
  const home = await mkdtemp(join(tmpdir(), 'moss-title-'))
  const sid = randomUUID()
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw && JSON.parse(raw)
    res.setHeader('Content-Type', 'application/json')
    if (!body) return res.end('{"data":[]}')
    if (req.url.includes('count_tokens')) return res.end('{"input_tokens":50}')
    assert.ok(JSON.stringify(body.messages).includes('Fixture topic'))
    if (action === 'interrupt') control('interrupt')
    else send({ type: 'user', message: { role: 'user', content: '/clear' } })
    // Hold the response until the action has actually completed.
    await actionDone
    res.end(JSON.stringify({
      id: 'title-response', type: 'message', role: 'assistant', model: body.model,
      content: [{ type: 'text', text: JSON.stringify({ title: 'Fixture result' }) }],
      usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: 'end_turn',
    }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  const child = spawn(process.execPath, [cli, '-p', '--verbose', '--session-id', sid,
    '--input-format', 'stream-json', '--output-format', 'stream-json'], {
    cwd: home, timeout: 15000, stdio: ['pipe', 'pipe', 'inherit'],
    env: { PATH: process.env.PATH, HOME: home, MOSS_CONFIG_DIR: home, MOSS_HOME: home,
      ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'fixture', MOSS_MODEL_BASE_URL: url,
      MOSS_MODEL_AUTH_TOKEN: 'fixture', DISABLE_TELEMETRY: '1',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
  })
  const closed = once(child, 'close')
  const send = value => child.stdin.write(JSON.stringify(value) + '\n')
  const control = (subtype, fields = {}) => send({
    type: 'control_request', request_id: subtype, request: { subtype, ...fields },
  })
  let release
  const actionDone = new Promise(resolve => { release = resolve })
  let title
  try {
    // Start a real turn first so there is a live turn controller to interrupt.
    send({ type: 'user', message: { role: 'user', content: '/cost' } })
    let initialized = false
    for await (const line of createInterface({ input: child.stdout })) {
      const event = JSON.parse(line)
      if (event.type === 'result' && !initialized) {
        initialized = true
        control('generate_session_title', { description: 'Fixture topic', persist: true })
      } else if (event.response?.request_id === 'interrupt' || event.type === 'result') {
        if (action === 'clear') assert.notEqual(event.session_id, sid)
        release()
      } else if (event.response?.request_id === 'generate_session_title') {
        title = event.response.response?.title
        child.stdin.end()
      }
    }
    assert.equal((await closed)[0], 0)
    assert.equal(title, action === 'interrupt' ? 'Fixture result' : null)
    const files = await readdir(home, { recursive: true })
    for (const file of files.filter(f => f.endsWith('.jsonl'))) {
      const log = await readFile(join(home, file), 'utf8')
      if (action === 'clear') assert.ok(!log.includes('Fixture result'))
    }
  } finally {
    release()
    if (child.exitCode === null && child.signalCode === null) child.kill()
    await closed
    server.closeAllConnections()
    server.close()
    await rm(home, { recursive: true, force: true })
  }
}
