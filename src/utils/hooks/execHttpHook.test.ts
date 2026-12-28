import { expect, test } from 'bun:test'
import { execHttpHook } from './execHttpHook.js'
// Keep cold module loading outside the local HTTP request's two-second budget.
import '../sandbox/sandbox-adapter.js'

test('HTTP hooks derive framing from the body and keep unrelated headers', async () => {
  const body = JSON.stringify({ message: '你好' })
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      return Response.json({
        length: request.headers.get('content-length'),
        transfer: request.headers.get('transfer-encoding'),
        custom: request.headers.get('x-content-length'),
        body: await request.text(),
      })
    },
  })
  try {
    const result = await execHttpHook(
      {
        type: 'http',
        url: server.url.href,
        headers: {
          ' cOntent-Length ': '1',
          'TRANSFER-encoding': 'chunked',
          'X-Content-Length': 'preserved',
        },
        timeout: 2,
      },
      'PreToolUse',
      body,
    )
    expect(result.ok).toBe(true)
    expect(JSON.parse(result.body)).toEqual({
      length: String(Buffer.byteLength(body)),
      transfer: null,
      custom: 'preserved',
      body,
    })
  } finally {
    server.stop(true)
  }
})
