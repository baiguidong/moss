import { expect, test } from 'bun:test'
import { applyPatch } from 'diff'
import { getPatchFromContents } from './diff.js'

test('large replacements keep a complete patch and line counts', () => {
  const filePath = 'example.txt'
  const oldContent = 'a\n'.repeat(6000)
  const newContent = 'b\n'.repeat(6000)
  const hunks = getPatchFromContents({ filePath, oldContent, newContent })
  expect(hunks).toHaveLength(1)
  expect(hunks[0]!.lines.filter(line => line.startsWith('+'))).toHaveLength(6000)
  expect(hunks[0]!.lines.filter(line => line.startsWith('-'))).toHaveLength(6000)
  expect(applyPatch(oldContent, { hunks })).toBe(newContent)
}, 10000)

test('bulk replacements preserve unchanged lines and an unterminated final line', () => {
  const oldContent = 'keep\na\n'.repeat(1100) + 'last'
  const newContent = 'keep\nb\n'.repeat(1100) + 'end'
  const hunks = getPatchFromContents({ filePath: 'test.txt', oldContent, newContent })
  expect(hunks.flatMap(h => h.lines).filter(line => line.startsWith('+'))).toHaveLength(1101)
  expect(applyPatch(oldContent, { hunks })).toBe(newContent)
})

test('bulk insertion and deletion preserve empty files and trailing context', () => {
  for (const tail of ['', 'first\nlast\n']) {
    const text = 'hello\n'.repeat(2000) + tail
    for (const [oldContent, newContent] of [[tail, text], [text, tail]] as const) {
      const hunks = getPatchFromContents({ filePath: 'test.txt', oldContent, newContent })
      expect(applyPatch(oldContent, { hunks })).toBe(newContent)
    }
  }
})
