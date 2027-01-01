import { expect, test } from 'bun:test'
import { getConnectionTimeoutMs } from './client.js'

test('nonblocking print MCP connections are capped at five seconds', () => {
  const previous = process.env.MCP_CONNECTION_NONBLOCKING
  const previousTimeout = process.env.MCP_TIMEOUT
  try {
    process.env.MCP_CONNECTION_NONBLOCKING = 'true'
    process.env.MCP_TIMEOUT = '30000'
    expect(getConnectionTimeoutMs()).toBe(5000)
    process.env.MCP_TIMEOUT = '1000'
    expect(getConnectionTimeoutMs()).toBe(1000)
  } finally {
    if (previous === undefined) delete process.env.MCP_CONNECTION_NONBLOCKING
    else process.env.MCP_CONNECTION_NONBLOCKING = previous
    if (previousTimeout === undefined) delete process.env.MCP_TIMEOUT
    else process.env.MCP_TIMEOUT = previousTimeout
  }
})
