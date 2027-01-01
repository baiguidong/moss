import { expect, test } from 'bun:test'
import { StructuredIO } from './structuredIO.js'
import { readStreamJsonStdin } from '../utils/process.js'
import { SDKControlResponseSchema } from '../entrypoints/sdk/controlSchemas.js'

test.each(['ECONNRESET', 'ERR_STREAM_PREMATURE_CLOSE'])('drains a complete final line once after %s', async code => {
  const request = { type: 'control_request', request_id: 'end', request: { subtype: 'interrupt' } }
  const line = JSON.stringify(request)
  async function* chunks() {
    yield line.slice(0, 7)
    yield line.slice(7)
    throw Object.assign(new Error('closed'), { code })
  }
  const io = new StructuredIO(readStreamJsonStdin(chunks()))
  const messages = []
  for await (const message of io.structuredInput) messages.push(message)
  expect(messages).toEqual([request])
})

test('unrelated stdin errors still propagate', async () => {
  async function* chunks(): AsyncGenerator<string> {
    throw Object.assign(new Error('read failed'), { code: 'EIO' })
  }
  await expect(readStreamJsonStdin(chunks()).next()).rejects.toThrow('read failed')
})

test('malformed stream input reports the type and size without echoing the payload', () => {
  const line = '{"type":"user","text":"PRIVATE_FIXTURE",'
  const child = Bun.spawnSync([process.execPath, '-e', `
    import { StructuredIO } from './structuredIO.ts'
    import { registerCleanup } from '../utils/cleanupRegistry.ts'
    registerCleanup(async () => { process.stdout.write('cleaned') })
    async function* input() { yield ${JSON.stringify(line)} }
    await new StructuredIO(input()).structuredInput.next()
  `], { cwd: import.meta.dir })
  expect(child.exitCode).toBe(1)
  expect(child.stdout.toString()).toBe('cleaned')
  expect(child.stderr.toString().trim()).toBe(
    `Error parsing streaming input line (type=user, ${line.length} chars): SyntaxError`,
  )
})

test('model error responses preserve the request, rejection code and unchanged model', () => {
  const reply = {
    type: 'control_response',
    response: {
      subtype: 'error',
      request_id: 'model-change',
      error: 'set_model: model must be a string',
      error_code: 'invalid_request',
      model: 'local',
    },
  } as const
  expect(SDKControlResponseSchema().parse(reply)).toEqual(reply)
})

test('blank CRLF and whitespace lines do not interrupt stream-json input', async () => {
  const request = {
    type: 'control_request',
    request_id: 'next',
    request: { subtype: 'set_model', model: ' local ' },
  }
  async function* chunks() {
    yield '\r'
    yield '\n \t \n\u3000\n' + JSON.stringify(request) + '\r'
    yield '\n \r'
  }
  const io = new StructuredIO(chunks())
  const messages = []
  for await (const message of io.structuredInput) messages.push(message)
  expect(messages).toEqual([request])
})

test('measure the unfinished line, not the whole chunk, and drain a final line without LF', async () => {
  const request = { type: 'control_request', request_id: 'tail', request: { subtype: 'interrupt' } }
  const line = JSON.stringify(request)
  async function* chunks() {
    yield line + '\n' + line + '\n' + line.slice(0, 4)
    yield line.slice(4, 6)
    yield line.slice(6)
  }
  const io = new StructuredIO(chunks(), false, line.length)
  const messages = []
  for await (const message of io.structuredInput) messages.push(message)
  expect(messages).toEqual([request, request, request])
})

test('prepend during a fragmented message keeps the original input intact', async () => {
  const request = { type: 'control_request', request_id: 'old', request: { subtype: 'interrupt' } }
  const line = JSON.stringify(request)
  async function* chunks() {
    yield line.slice(0, 10)
    io.prependUserMessage('first')
    yield line.slice(10, 12)
    yield line.slice(12) + '\n'
  }
  const io = new StructuredIO(chunks())
  const messages = []
  for await (const message of io.structuredInput) messages.push(message)
  expect(messages[0]).toMatchObject({ type: 'user', message: { content: 'first' } })
  expect(messages[1]).toEqual(request)
})

test('auto-approved sandbox network requests do not ask the SDK host', async () => {
  const io = new StructuredIO((async function* () {})())
  const ask = io.createSandboxAskCallback(() => true)
  await expect(ask({ host: 'api.example.test', port: 443 })).resolves.toBe(true)
  expect(Reflect.get(io.outbound, 'queue')).toEqual([])
})
