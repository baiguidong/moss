import { expect, test } from 'bun:test'
import { createInputHistory } from './useInputBuffer.js'

test('undo restores the last words immediately after a deletion', () => {
  const history = createInputHistory(50, 1000)
  const pastedContents = {}
  const push = (text: string, time: number, discrete = false) =>
    history.push({ text, cursorOffset: text.length, pastedContents, timestamp: time }, discrete)
  push('', 0)
  push('first', 750)
  push('first wor', 900)
  push('first word', 950, true)
  expect(history.undo()).toEqual({
    text: 'first word', cursorOffset: 10, pastedContents, timestamp: 950,
  })
  expect(history.undo()?.text).toBe('')
  expect(history.undo()).toBeUndefined()
})

test('undo history is bounded and new edits after undo start a new group', () => {
  const history = createInputHistory(2, 100)
  const push = (text: string, timestamp: number) =>
    history.push({ text, cursorOffset: 0, pastedContents: {}, timestamp }, false)
  push('one', 10)
  push('two', 110)
  push('three', 210)
  expect(history.undo()?.text).toBe('three')
  push('replacement', 215)
  expect(history.undo()?.text).toBe('replacement')
  expect(history.undo()?.text).toBe('two')
  expect(history.undo()).toBeUndefined()
  push('draft', 220)
  history.clear()
  expect(history.undo()).toBeUndefined()
})
