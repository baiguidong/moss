import { expect, test } from 'bun:test'
import {
  nextMcpTimeout,
  configuredToolTimeoutMs,
  getMcpToolTimeoutPolicy,
  toolTimeoutMs,
  waitForMcpElicitation,
} from './mcpTimeout.js'

test('configured tool timeouts reach the first byte and progress clocks', () => {
  expect(getMcpToolTimeoutPolicy(undefined, {})).toEqual({
    firstByteTimeoutMs: 30000, idleProgressTimeoutMs: 30000, maxTotalTimeoutMs: 100000000,
  })
  expect(getMcpToolTimeoutPolicy(undefined, { MCP_TOOL_TIMEOUT: '95000' })).toEqual({
    firstByteTimeoutMs: 95000, idleProgressTimeoutMs: 95000, maxTotalTimeoutMs: 95000,
  })
  expect(getMcpToolTimeoutPolicy(360000, { MCP_TOOL_TIMEOUT: '1200' })).toEqual({
    firstByteTimeoutMs: 360000, idleProgressTimeoutMs: 360000, maxTotalTimeoutMs: 360000,
  })
  expect(getMcpToolTimeoutPolicy(360000, {
    MCP_TOOL_FIRST_BYTE_TIMEOUT: '2000', MCP_TOOL_IDLE_TIMEOUT: '3100',
  })).toEqual({ firstByteTimeoutMs: 2000, idleProgressTimeoutMs: 3100, maxTotalTimeoutMs: 360000 })
  expect(getMcpToolTimeoutPolicy(999, { MCP_TOOL_TIMEOUT: '-1' }).firstByteTimeoutMs).toBe(30000)
})

test('only a valid explicit total can extend the transport deadline', () => {
  for (const value of [undefined, '', '-1', '90000ms', 'NaN', 'Infinity']) {
    expect(configuredToolTimeoutMs(999, { MCP_TOOL_TIMEOUT: value })).toBeUndefined()
  }
  const env = { MCP_TOOL_FIRST_BYTE_TIMEOUT: '1000', MCP_TOOL_TIMEOUT: '95000' }
  expect(configuredToolTimeoutMs(undefined, env)).toBe(95000)
  const policy = getMcpToolTimeoutPolicy(undefined, env)
  expect(nextMcpTimeout(policy, { startedAt: 0, firstByteAt: 200 }, 250)).toEqual({
    at: 95000, reason: 'total',
  })
})

test('the reported deadline matches the timer that actually limits the tool', () => {
  const p = getMcpToolTimeoutPolicy(1200, { MCP_TOOL_FIRST_BYTE_TIMEOUT: '30000' })
  expect(nextMcpTimeout(p, { startedAt: 100 }, 100)).toEqual({ at: 1300, reason: 'total' })
})

test('server timeouts take precedence from 1000ms and stay within timer limits', () => {
  expect(toolTimeoutMs(999, 3300)).toBe(3300)
  expect(toolTimeoutMs(1000, 3300)).toBe(1000)
  expect(toolTimeoutMs(2500, 1100)).toBe(2500)
  expect(toolTimeoutMs(undefined, 300)).toBe(1000)
  expect(toolTimeoutMs(2 ** 32, 3300)).toBe(2147483647)
})

const policy = {
  firstByteTimeoutMs: 10_000,
  idleProgressTimeoutMs: 30_000,
  maxTotalTimeoutMs: 120_000,
}

test('progress timeout resets idle deadline but never moves total deadline', () => {
  const state = { startedAt: 0, firstByteAt: 5_000, lastProgressAt: 50_000 }
  expect(nextMcpTimeout(policy, state, 50_000)).toEqual({
    at: 80_000,
    reason: 'idle_progress',
  })
  expect(nextMcpTimeout(policy, { ...state, lastProgressAt: 110_000 }, 110_000)).toEqual({
    at: 120_000,
    reason: 'total',
  })
  expect(nextMcpTimeout(policy, { ...state, lastProgressAt: 110_000 }, 120_000).reason).toBe('total')
})

test('first-byte deadline is used before any progress arrives', () => {
  expect(nextMcpTimeout(policy, { startedAt: 2_000 }, 2_000)).toEqual({
    at: 12_000,
    reason: 'first_byte',
  })
})

test('elicitation timeout is distinguishable from an accepted response', async () => {
  const controller = new AbortController()
  const timeout = await waitForMcpElicitation({
    promise: new Promise(resolve => setTimeout(() => resolve('late'), 30)),
    signal: controller.signal,
    timeoutMs: 5,
  })
  expect(timeout).toEqual({ kind: 'timeout' })

  const accepted = await waitForMcpElicitation({
    promise: Promise.resolve('accept'),
    signal: controller.signal,
    timeoutMs: 100,
  })
  expect(accepted).toEqual({ kind: 'resolved', value: 'accept' })
})

