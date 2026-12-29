import { expect, test } from 'bun:test'
import { executeOperatorFind } from '../vim/operators.js'
import { Cursor } from './Cursor.js'

const paste = '[Pasted text #1 +200 lines]'
const text = 'left ' + paste + ' right'
const at = (offset: number) => Cursor.fromText(text, 100, offset)

test('arrow keys cross a whole paste and word deletion keeps the paste intact', () => {
  const before = at(5 + paste.length).left()
  expect(before.offset).toBe(5)
  expect(before.right().offset).toBe(5 + paste.length)
  expect(before.deleteWordBefore().cursor.text).toBe(paste + ' right')
  expect(before.deleteWordAfter().text).toBe('left  right')
  expect(Cursor.fromText('[Pasted text #2]', 80).right().offset).toBe(16)
  expect(Cursor.fromText('[ordinary]', 80).right().offset).toBe(1)
})

test('deletions starting inside a paste include the entire placeholder in the cut', () => {
  const inner = at(14)
  expect(inner.deleteWordBefore().killed).toBe(paste)
  expect(inner.deleteToLineStart().killed).toBe('left ' + paste)
  expect(inner.deleteToLineEnd().killed).toBe(paste + ' right')
  expect(inner.deleteWordAfter().text).toBe('left  right')
})

test('vim df and dt include the entire paste when finding a character inside it', () => {
  for (const find of ['f', 't'] as const) {
    let result = ''
    let register = ''
    executeOperatorFind('delete', find, '#', 1, {
      cursor: at(0), text,
      setText: value => { result = value },
      setRegister: value => { register = value },
      getRegister: () => register,
      getLastFind: () => null,
      setOffset() {}, enterInsert() {}, setLastFind() {}, recordChange() {},
    })
    expect(result).toBe(' right')
    expect(register).toBe('left ' + paste)
  }
})
