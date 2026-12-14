import { expect, test } from 'bun:test'
import { FileWriteTool } from './FileWriteTool.js'
import { repairWriteInput } from './repairWriteInput.js'

test('unambiguous Write aliases recover on a copy and preserve empty text', () => {
  const raw = Object.freeze({ path: 'notes.txt', file_content: '', description: null })
  const repaired = repairWriteInput(raw)
  expect(repaired?.input).toStrictEqual({ file_path: 'notes.txt', content: '' })
  expect(repaired?.note).toBe("Note: Write's parameters are named `file_path` and `content`. `path` was read as `file_path`. `file_content` was read as `content`. `description` was ignored.")
  expect(FileWriteTool.inputSchema.safeParse(raw).success).toBe(false)
  expect(FileWriteTool.inputSchema.safeParse(repaired?.input).success).toBe(true)
  for (const invalid of [
    { path: 'one', file_path: 'two', content: 'ok' }, { path: 'one', file_text: 42 },
    { path: 'one', file_text: 'x', file_content: 'x' }, { ...raw, unknown: false },
  ]) {
    expect(FileWriteTool.inputSchema.safeParse(repairWriteInput(invalid)?.input ?? invalid).success).toBe(false)
  }
})

test('Write accepts only exact string duplicates, keeping aliases distinct from replacement fields', () => {
  const base = { file_path: 'file.txt', content: 'A\n' }
  for (const [canonical, aliases] of [
    ['file_path', ['file', 'path']], ['content', ['file_text', 'file_content', 'new_text', 'text', 'body', 'contents']],
  ] as const) {
    for (const alias of aliases) {
      const raw = { ...base, [alias]: base[canonical] }
      expect(repairWriteInput(raw)?.input).toStrictEqual(base)
      for (const value of [base[canonical].toUpperCase() + ' ', 1, null]) {
        const conflict = { ...raw, [alias]: value }
        expect(FileWriteTool.inputSchema.safeParse(repairWriteInput(conflict)?.input ?? conflict).success).toBe(false)
      }
    }
  }
  expect(repairWriteInput({ file_path: 'a.txt', content: '', body: '' })?.input).toStrictEqual({ file_path: 'a.txt', content: '' })
})
