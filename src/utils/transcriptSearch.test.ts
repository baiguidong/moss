import { expect, test } from 'bun:test'
import { nextTranscriptOccurrence, nextTranscriptPrompt } from './transcriptSearch.js'

test('prompt jumps are relative to the first row, skip replies and stop at the ends', () => {
  const offsets = [0, 2, 6, 19, 21, 90, 94, 101]
  const move = (top: number, d: -1 | 1, count = 1) =>
    nextTranscriptPrompt(offsets, 7, i => i === 1 || i === 3 || i === 5, top, d, count)
  expect(move(98, -1)).toBe(5)
  expect(move(90, -1)).toBe(3)
  expect(move(89, 1)).toBe(5)
  expect(move(19, 1)).toBe(5)
  expect(move(19, -1)).toBe(1)
  expect(move(2, -1)).toBeNull()
  expect(move(90, 1)).toBeNull()
  expect(move(15, 1, 8)).toBe(5)
  expect(move(98, -1, 2)).toBe(3)
  expect(nextTranscriptPrompt([], 0, () => true, 10, -1, 1)).toBeNull()
})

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
