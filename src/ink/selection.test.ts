import { expect, test } from 'bun:test'
import {
  CellWidth,
  CharPool,
  HyperlinkPool,
  StylePool,
  createScreen,
  setCellAt,
} from './screen.js'
import { createSelectionState, getSelectedText } from './selection.js'

function writeRow(screen: ReturnType<typeof createScreen>, row: number, text: string) {
  for (let col = 0; col < text.length; col++) {
    setCellAt(screen, col, row, {
      char: text[col]!,
      styleId: 0,
      width: CellWidth.Narrow,
    })
  }
}

test('fullscreen selection joins wrapped URL rows without inserting spaces', () => {
  const screen = createScreen(20, 2, new StylePool(), new CharPool(), new HyperlinkPool())
  const first = 'https://exam'
  const second = 'ple.example/path'
  writeRow(screen, 0, first)
  writeRow(screen, 1, second)
  // The continuation marker stores the previous row's content end.
  screen.softWrap[1] = first.length

  const selection = createSelectionState()
  selection.anchor = { col: 0, row: 0 }
  selection.focus = { col: second.length - 1, row: 1 }

  expect(getSelectedText(selection, screen)).toBe(first + second)
})

