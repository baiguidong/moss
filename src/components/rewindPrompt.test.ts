import { expect, test } from 'bun:test'
import { rewindPrompt } from './rewindPrompt.js'

const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'opaque' } } as const

test('rewind keeps pasted image labels in the original prompt order', () => {
  for (const text of ['[Image #5] what is this', 'explain [Image #5]', '[Image #5] [Image #8]']) {
    expect(rewindPrompt({ message: { role: 'user', content: [{ type: 'text', text }, image] } })).toBe(text)
  }
  expect(rewindPrompt({ message: { role: 'user', content: [image, image] }, imagePasteIds: [5, 8] }))
    .toBe('[Image #5] [Image #8]')
  expect(rewindPrompt({ message: { role: 'user', content: [image] } })).toBe('[Image]')
  expect(rewindPrompt({ message: { role: 'user', content: '  plain ' } })).toBe('plain')
  expect(rewindPrompt({ message: { role: 'user', content: [] } })).toBe('(no prompt)')
})
