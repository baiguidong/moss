import { expect, test } from 'bun:test'
import { repairGrepInput } from './repairGrepInput.js'
import { GrepTool } from './GrepTool.js'

test('only unambiguous grep flags repair to valid public parameters', () => {
  const original = { pattern: 'needle', '-r': 'true', '-c': true }
  const result = repairGrepInput(original)
  expect(result?.input).toEqual({ pattern: 'needle', output_mode: 'count' })
  expect(original).toEqual({ pattern: 'needle', '-r': 'true', '-c': true })
  expect(result?.note).toBe('Note: `-c` is not a Grep parameter and was read as `output_mode: "count"`. `-r` was ignored: Grep always searches a directory recursively.')
  expect(repairGrepInput({ '-l': 'true', output_mode: 'files_with_matches' })?.note)
    .toBe('Note: `-l` repeated `output_mode` and was ignored.')
  for (const args of [{ '-l': true, '-c': true }, { '-l': true, output_mode: 'content' }, { '-c': false }, { '-c': 1 }, { '-r': 'TRUE' }]) {
    expect(repairGrepInput(args)).toBeUndefined()
  }
  const invalid = repairGrepInput({ ...original, typo: true })
  expect(GrepTool.inputSchema.safeParse(invalid?.input).success).toBe(false)
  expect(GrepTool.inputSchema.safeParse(original).success).toBe(false)
})

test('repair an unambiguous file_path before flags without changing the raw call or public schema', () => {
  const raw = Object.freeze({ pattern: 'needle', file_path: ' two ', '-c': true })
  expect(repairGrepInput(raw)).toEqual({
    input: { pattern: 'needle', path: ' two ', output_mode: 'count' },
    note: "Note: Grep's parameter for where to search is named `path`. `file_path` was read as `path`. `-c` is not a Grep parameter and was read as `output_mode: \"count\"`.",
  })
  expect(GrepTool.inputSchema.safeParse(raw).success).toBe(false)
  expect(repairGrepInput({ path: 'two', file_path: 'two' })?.note).toContain('repeated `path`')
  expect(repairGrepInput({ file_path: '  ' })?.input).toEqual({ path: '  ' })
  for (const args of [{ file_path: '' }, { file_path: null }, { file_path: 5 },
    { file_path: 'two', path: './two' }, { file_path: 'two', '-l': false }, { path: 'two' }]) {
    expect(repairGrepInput(args)).toBeUndefined()
  }
  const unknown = repairGrepInput({ ...raw, typo: true })
  expect(GrepTool.inputSchema.safeParse(unknown?.input).success).toBe(false)
})
