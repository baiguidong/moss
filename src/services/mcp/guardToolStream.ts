import { createParser } from 'eventsource-parser'
import { McpResponseTooLargeError } from './responseLimit.js'

// Without a GET channel the SDK cannot receive a late result after POST EOF.
// Report the uncertain outcome on the original request without replaying it.
export function guardToolStream(response: Response, body: unknown, requireReply = true): Response {
  if (!response.ok || !response.body || typeof body !== 'string') return response
  const type = response.headers.get('content-type')?.split(';')[0]?.trim()
  if (type !== 'text/event-stream' && type !== 'application/json') return response
  let request
  try {
    request = JSON.parse(body)
  } catch {
    return response
  }
  if (request?.method !== 'tools/call' || request.id == null) return response
  const { id } = request
  if (type === 'application/json') {
    // Validate at the SDK's JSON read so large tool results are parsed only once.
    const read = response.json.bind(response)
    response.json = async () => {
      let data
      try {
        data = await read()
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') throw error
        if (error instanceof McpResponseTooLargeError) {
          return { jsonrpc: '2.0', id, error: { code: -32603, message: error.message } }
        }
        if (!requireReply) throw error
      }
      if (!requireReply) return data
      const entries = Array.isArray(data) ? data : [data]
      if (entries.some(entry => entry?.id === id && ('result' in entry || 'error' in entry))) {
        return data
      }
      return {
        jsonrpc: '2.0', id,
        error: {
          code: -32603,
          message: 'No matching MCP tool result could be read. The outcome is unknown. Check for changes before retrying.',
        },
      }
    }
    return response
  }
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
  const reader = response.body.getReader()
  let cancelled = false
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      let part
      let oversized = false
      try {
        part = await reader.read()
      } catch (error) {
        oversized = error instanceof McpResponseTooLargeError
        if (!requireReply && !oversized) throw error
        if (answered || (error instanceof Error && error.name === 'AbortError')) throw error
      }
      if (cancelled) return
      if (part && !part.done) {
        if (!answered) parser.feed(decoder.decode(part.value, { stream: true }))
        controller.enqueue(part.value)
        return
      }
      if (!answered && (requireReply || oversized)) {
        const error = {
          code: -32603,
          message: oversized ? new McpResponseTooLargeError().message :
            'The MCP tool stream closed without a reply. The outcome is unknown. Check for changes before retrying.',
        }
        const reply = JSON.stringify({ jsonrpc: '2.0', id, error })
        controller.enqueue(new TextEncoder().encode('\n\ndata: ' + reply + '\n\n'))
      }
      controller.close()
    },
    cancel(reason) {
      cancelled = true
      return reader.cancel(reason)
    },
  })
  return new Response(stream, response)
}
