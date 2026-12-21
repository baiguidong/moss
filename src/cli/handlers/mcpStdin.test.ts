import { expect, test } from 'bun:test'
import { readMcpConfig } from './mcpStdin.js'

test('MCP JSON stdin counts bytes before decoding split UTF-8', async () => {
  const input = Buffer.from('{"command":"测试"}')
  const rest = Buffer.alloc(1048576 - input.length, 32)
  async function* chunks() {
    yield input.subarray(0, 13)
    yield input.subarray(13)
    yield rest
  }
  expect((await readMcpConfig(chunks(), false)).trim()).toBe(input.toString())
  async function* over() { yield* chunks(); yield Buffer.from(' ') }
  await expect(readMcpConfig(over(), false)).rejects.toThrow('1 MiB')
})

test('MCP stdin refuses child sessions before consuming input', async () => {
  let read = false
  async function* empty() { read = true; yield Buffer.from('  ') }
  await expect(readMcpConfig(empty(), true)).rejects.toThrow('session')
  expect(read).toBe(false)
  await expect(readMcpConfig(empty(), false)).rejects.toThrow('no JSON')
})
