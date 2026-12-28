const MAX_RESPONSE_BYTES = 16 * 1024 * 1024

export class McpResponseTooLargeError extends Error {
  constructor() {
    super('MCP response exceeded 16 MB. The tool may have run. Check for changes before retrying.')
    this.name = 'McpResponseTooLargeError'
  }
}

// Count the decoded bytes as they arrive. Content-Length may be absent or
// describe the compressed transfer, not the amount the SDK will parse.
export function limitMcpResponse(response: Response): Response {
  if (!response.body) return response
  const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  if (type === 'text/event-stream') return response
  let bytes = 0
  const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength
      if (bytes > MAX_RESPONSE_BYTES) throw new McpResponseTooLargeError()
      controller.enqueue(chunk)
    },
  }))
  return new Response(body, response)
}
