import { expect, test } from 'bun:test'
import { nextTranscriptOccurrence } from './transcriptSearch.js'

test('transcript search wraps both ways within the only matching message', () => {
  let index = 6
  const visited = [...'nnnNNn'].map(key => {
    index = nextTranscriptOccurrence(index, key === 'n' ? 1 : -1, 7, 1)!
    return index
  })
  expect(visited).toEqual([0, 1, 2, 1, 0, 1])
  expect(nextTranscriptOccurrence(0, -1, 7, 1)).toBe(6)
  expect(nextTranscriptOccurrence(0, 1, 1, 1)).toBe(0)
})

test('cross-message navigation and empty scans defer to the message search', () => {
  expect(nextTranscriptOccurrence(1, 1, 2, 2)).toBeNull()
  expect(nextTranscriptOccurrence(0, -1, 2, 2)).toBeNull()
  expect(nextTranscriptOccurrence(0, 1, 2, 2)).toBe(1)
  expect(nextTranscriptOccurrence(0, -1, 0, 1)).toBeNull()
  expect(nextTranscriptOccurrence(0, 1, 0, 1)).toBeNull()
})
