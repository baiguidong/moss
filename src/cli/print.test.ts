import { expect, test } from 'bun:test'
import { joinPromptValues } from './print.js'

const text = (value: string) => ({ type: 'text' as const, text: value })

test('separate queued prompts at text boundaries without changing their input blocks', () => {
  const blocks = [text('a'), text('b\n')]
  expect(joinPromptValues([blocks, 'c', [text('d')]])).toEqual([
    text('a'), text('b\n\n'), text('c\n'), text('d'),
  ])
  expect(blocks[1]?.text).toBe('b\n')
  expect(joinPromptValues([blocks])).toBe(blocks)
  expect(joinPromptValues(['a', 'b'])).toBe('a\nb')
})

test('non-text boundaries do not gain text or separators', () => {
  const image = { type: 'image', source: { type: 'url', url: 'https://example.org/image' } } as const
  expect(joinPromptValues(['a', [image], 'b'])).toEqual([text('a'), image, text('b')])
})
