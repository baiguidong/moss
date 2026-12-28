import { expect, test } from 'bun:test'
import { captureSessionCost, readSessionSnapshot, restoreSessionCost, restoreSessionSnapshot } from './sessionCostState'
import { getTotalCostUSD, resetCostState } from '../bootstrap/state'

test('gateway resume uses the requested model from the latest matching snapshot', () => {
  const initial = captureSessionCost('initial')
  try {
    const source = { ...captureSessionCost('source', 'gateway-route'), totalCostUSD: 9 }
    const tail = [source, captureSessionCost('other', 'wrong')].map(row => JSON.stringify(row)).join('\n')
    expect(readSessionSnapshot('source', tail)?.requestedModel).toBe('gateway-route')
    const terminal = JSON.stringify({ type: 'gateway-model', requestedModel: 'tty-route', sessionId: 'source' })
    expect(readSessionSnapshot('source', terminal)?.requestedModel).toBe('tty-route')
    expect(readSessionSnapshot('source', tail + '\n' + terminal)?.requestedModel).toBe('tty-route')
    expect(readSessionSnapshot('source', terminal + '\n' + tail)?.requestedModel).toBe('gateway-route')
    expect(getTotalCostUSD()).toBe(initial.totalCostUSD)
    expect(restoreSessionSnapshot('source', tail)?.requestedModel).toBe('gateway-route')
    expect(restoreSessionSnapshot('missing', tail)).toBeUndefined()
    expect(restoreSessionSnapshot('source', tail + '\n' + JSON.stringify(captureSessionCost('source')))?.requestedModel).toBeUndefined()
  } finally {
    resetCostState()
    restoreSessionCost('initial', JSON.stringify(initial))
  }
})

test('restore the latest valid cost snapshot for the source session only', () => {
  const initial = captureSessionCost('initial')
  try {
    resetCostState()
    const snapshot = { ...captureSessionCost('source'), totalCostUSD: 1.25 }
    const first = JSON.stringify(snapshot)
    expect(restoreSessionCost('branch', first)).toBe(false)
    expect(restoreSessionCost('source', '{"type":"cost-state"')).toBe(false)
    expect(restoreSessionCost('source', JSON.stringify({ ...snapshot, totalCostUSD: 'bad' }))).toBe(false)
    expect(getTotalCostUSD()).toBe(0)
    const tail = [
      first,
      JSON.stringify({ ...snapshot, totalCostUSD: 2.5 }),
      JSON.stringify({ ...snapshot, sessionId: 'other', totalCostUSD: 10 }),
      '{"type":"cost-state"',
    ].join('\n')
    expect(restoreSessionCost('source', tail)).toBe(true)
    expect(getTotalCostUSD()).toBe(2.5)
  } finally {
    resetCostState()
    restoreSessionCost('initial', JSON.stringify(initial))
  }
})
