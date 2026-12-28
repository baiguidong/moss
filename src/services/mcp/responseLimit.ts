const MAX_RESPONSE_BYTES = 16 * 1024 * 1024

export class McpResponseTooLargeError extends Error {
  constructor() {
    super('MCP response exceeded 16 MB. The tool may have run. Check for changes before retrying.')
    this.name = 'McpResponseTooLargeError'
  }
}

// Count the decoded bytes as they arrive. Content-Length may be absent or
// describe the compressed transfer, not the amount the SDK will parse.
export function limitMcpResponse(response: Response, onFrameLimit?: () => void): Response {
  if (!response.body) return response
  const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  const sse = type === 'text/event-stream'
  let bytes = 0
  let emptyLine = true
  let afterCR = false
  const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (sse) {
        // A blank line ends an SSE frame. CR, LF and CRLF are legal, and
        // the two bytes of CRLF can arrive in separate network chunks.
        for (const byte of chunk) {
          const pairedLF = byte === 10 && afterCR
          afterCR = byte === 13
          if (pairedLF && bytes === 0) continue
          if (!pairedLF && (byte === 10 || afterCR)) {
            if (emptyLine) {
              bytes = 0
              continue
            }
            emptyLine = true
          } else if (!pairedLF) {
            emptyLine = false
          }
          if (++bytes > MAX_RESPONSE_BYTES) {
            onFrameLimit?.()
            throw new McpResponseTooLargeError()
          }
        }
      } else {
        bytes += chunk.byteLength
        if (bytes > MAX_RESPONSE_BYTES) throw new McpResponseTooLargeError()
      }
      controller.enqueue(chunk)
    },
  }))
  return new Response(body, response)
}
