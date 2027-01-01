import { expect, test } from 'bun:test'
import { canGenerateAwaySummary } from './useAwaySummary.js'

type Message = Parameters<typeof canGenerateAwaySummary>[0][number]
const turn = { type: 'user' } as Message
const recap = { type: 'system', subtype: 'away_summary' } as Message

test('a pending draft suppresses an away summary until cleared', () => {
  expect(canGenerateAwaySummary([turn], 'unsent')).toBe(false)
  expect(canGenerateAwaySummary([turn], '草稿\n')).toBe(false)
  expect(canGenerateAwaySummary([turn], '')).toBe(true)
})

test('only a new user turn makes a conversation eligible for another recap', () => {
  expect(canGenerateAwaySummary([turn, recap], '')).toBe(false)
  expect(canGenerateAwaySummary([turn, recap, { ...turn, isMeta: true } as Message], '')).toBe(false)
  expect(canGenerateAwaySummary([turn, recap, turn], '')).toBe(true)
  expect(canGenerateAwaySummary([turn, recap, turn], 'unsent')).toBe(false)
})
