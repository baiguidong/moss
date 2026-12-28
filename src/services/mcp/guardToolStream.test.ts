import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guardToolStream } from './guardToolStream.js'

const call = JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'tools/call' })

function events(text: string) {
  const bytes = new TextEncoder().encode(text)
  return new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  }), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
}

test('a result or error for the tool completes its own split SSE stream', async () => {
  for (const payload of [{ result: { content: [] } }, { error: { code: -32001, message: 'test' } }]) {
    const text = 'data: ' + JSON.stringify({ jsonrpc: '2.0', id: 0, ...payload }) + '\r\n\r\n'
    assert.equal(await guardToolStream(events(text), call).text(), text)
  }
})

test('progress and other responses cannot resolve an unanswered tool request', async () => {
  for (const text of ['', ': hello\n\n', 'data: {"id":1,"result":{}}\n\n',
    'data: {"method":"notifications/progress","params":{"progress":1}}\n\n']) {
    const result = await guardToolStream(events(text), call).text()
    assert.ok(result.startsWith(text))
    assert.match(result, /"id":0/)
    assert.match(result, /outcome is unknown/)
  }
})

test('a socket reset reports uncertainty while cancellation propagates', async () => {
  const failed = (error: Error) => guardToolStream(new Response(new ReadableStream({
    start(controller) { controller.error(error) },
  }), { headers: { 'content-type': 'text/event-stream' } }), call).text()
  assert.match(await failed(new TypeError('terminated')), /outcome is unknown/)
  await assert.rejects(failed(new DOMException('cancelled', 'AbortError')), { name: 'AbortError' })
})

test('an HTTP JSON reply must contain an answer for the current call', async () => {
  for (const data of ['{', '[]', '{"id":1,"result":{}}', '{"method":"notifications/progress"}']) {
    const response = new Response(data, { headers: { 'content-type': 'application/json' } })
    const message = await guardToolStream(response, call).json()
    assert.equal(message.id, 0)
    assert.match(message.error.message, /outcome is unknown/)
  }
  for (const data of [{ id: 0, result: {} }, [{ id: 0, error: { code: -32001 } }]]) {
    assert.deepEqual(await guardToolStream(Response.json(data), call).json(), data)
  }
})

test('other RPC methods and unrelated response types pass through', () => {
  const stream = events('')
  for (const request of ['{', undefined, '{"method":"tools/list","id":1}']) {
    assert.equal(guardToolStream(stream, request), stream)
  }
  const text = new Response('unrelated')
  assert.equal(guardToolStream(text, call), text)
})
