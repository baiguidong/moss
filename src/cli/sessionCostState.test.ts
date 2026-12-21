import { expect, test } from 'bun:test'
import { captureSessionCost, restoreSessionCost } from './sessionCostState'
import { getTotalCostUSD, resetCostState } from '../bootstrap/state'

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
