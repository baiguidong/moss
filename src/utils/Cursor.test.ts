import { expect, test } from 'bun:test'
import { executeOperatorFind } from '../vim/operators.js'
import {
  clearKillRing, Cursor, getKillRingEdit, pushToKillRing, recordYank,
  resetKillAccumulation, yankPop,
} from './Cursor.js'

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

test('backspace before a picture deletes the preceding grapheme and Delete removes the picture', () => {
  const chip = '[Image #1]'
  for (const prefix of ['', 'L', '👍']) {
    const cursor = Cursor.fromText(prefix + chip, 80, prefix.length)
    expect((cursor.deleteTokenBefore() ?? cursor.backspace()).text).toBe(chip)
    expect(cursor.del().text).toBe(prefix)
    const after = cursor.right()
    expect((after.deleteTokenBefore() ?? after.backspace()).text).toBe(prefix)
  }
})

test('yanking identical placeholders identifies the original cut, even when cycling', () => {
  clearKillRing()
  try {
    pushToKillRing('[Image #1]')
    const first = getKillRingEdit()!
    expect(first.action).toBe('cut')
    resetKillAccumulation()
    pushToKillRing('[Image #1]')
    const second = getKillRingEdit()!
    expect(second.entry).not.toBe(first.entry)
    resetKillAccumulation()
    recordYank(0, second.entry.text.length)
    expect(getKillRingEdit()!.entry).toBe(second.entry)
    yankPop()
    expect(getKillRingEdit()!.action).toBe('yank')
    expect(getKillRingEdit()!.entry).toBe(first.entry)
  } finally {
    clearKillRing()
  }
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

test('endOfLine stays on the current visual line for multiline Ctrl+E', () => {
  const cursor = Cursor.fromText('one\ntwo', 80, 3)

  expect(cursor.endOfLine().offset).toBe(3)
  expect(cursor.endOfLine().endOfLine().offset).toBe(3)
})
