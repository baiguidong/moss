import { expect, test } from 'bun:test'
import { expandPastedTextRefs } from '../../history.js'
import { expandRepeatedPaste, maybeTruncateInput } from './inputPaste.js'

test('pasting again replaces the same reference while keeping later edits', () => {
  const text = 'é'.repeat(910)
  const paste = { id: 1, type: 'text', content: text } as const
  const input = 'abc[Pasted text #1]xyz'
  expect(expandRepeatedPaste(input, paste, text.normalize('NFD'))).toEqual({
    text: 'abc' + text + 'xyz', offset: 3 + text.length,
  })
  expect(expandRepeatedPaste(input, paste, 'other')).toBeUndefined()
  expect(expandRepeatedPaste('abcxyz', paste, text)).toBeUndefined()
})

test('truncation does not bury previously pasted text inside another placeholder', () => {
  const contents = { 1: { id: 1, type: 'text' as const, content: 'original' } }
  const side = 'x'.repeat(5100)
  const { newInput, newPastedContents } = maybeTruncateInput(side + '[Pasted text #1]' + side, contents)
  expect(expandPastedTextRefs(newInput, newPastedContents)).toEqual(side + 'original' + side)
})
