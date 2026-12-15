// Gateways sometimes serve the Messages response as text/plain. The SDK
// leaves that body as a string, so validate it before accepting it as a reply.
export function parseNonStreamingReply(data: unknown): unknown {
  if (typeof data !== 'string') return data
  const body = data.trim()
  if (!body.startsWith('{') && !body.startsWith('[')) return data
  try {
    const reply = JSON.parse(body)
    if (
      Array.isArray(reply.content) &&
      typeof reply.model === 'string' &&
      typeof reply.usage === 'object'
    ) return reply
  } catch {
    // Preserve the original value for the normal fallback error path.
  }
  return data
}
