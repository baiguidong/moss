import { expect, test } from 'bun:test'
import { transcriptHelpLines } from './transcriptHelp.js'

test('short transcript help keeps the exit binding on its first row', () => {
  expect(transcriptHelpLines(7, 34, 'ctrl+o')).toEqual(['q/ctrl+o to exit'])
  expect(transcriptHelpLines(5, 28, 'ctrl+t')).toEqual(['q/ctrl+t to exit'])
  expect(transcriptHelpLines(8, 28, 'ctrl+o')).toHaveLength(2)
})

test('full transcript help fits the terminal and lists search navigation', () => {
  const lines = transcriptHelpLines(12, 85, 'ctrl+o')
  expect(lines).toHaveLength(4)
  expect(lines.join('\n')).toContain('n/N to cycle matches')
  expect(lines.join('\n')).toContain('? to close')
  expect(lines.every(line => line.length <= 81)).toBe(true)
})
