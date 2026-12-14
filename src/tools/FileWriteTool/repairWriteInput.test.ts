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
