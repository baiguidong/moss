import { createParser } from 'eventsource-parser'

// Without a GET channel the SDK cannot receive a late result after POST EOF.
// Report the uncertain outcome on the original request without replaying it.
export function guardToolStream(response: Response, body: unknown): Response {
  if (!response.ok || !response.body || typeof body !== 'string' ||
      !response.headers.get('content-type')?.startsWith('text/event-stream')) return response
  let request
  try {
    request = JSON.parse(body)
  } catch {
    return response
  }
  if (request?.method !== 'tools/call' || request.id == null) return response
  const { id } = request
  let answered = false
  const decoder = new TextDecoder()
  const parser = createParser({
    onEvent(event) {
      if (event.event && event.event !== 'message') return
      try {
        const message = JSON.parse(event.data)
        if (message?.id === id && ('result' in message || 'error' in message)) answered = true
      } catch {
        // The transport reports malformed events.
      }
    },
  })
  const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (!answered) parser.feed(decoder.decode(chunk, { stream: true }))
      controller.enqueue(chunk)
    },
    flush(controller) {
      if (answered) return
      const error = {
        code: -32603,
        message: 'The MCP tool stream closed without a reply. The outcome is unknown. Check for changes before retrying.',
      }
      const reply = JSON.stringify({ jsonrpc: '2.0', id, error })
      controller.enqueue(new TextEncoder().encode('\n\ndata: ' + reply + '\n\n'))
    },
  }))
  return new Response(stream, response)
}
