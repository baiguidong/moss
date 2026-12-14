import { expect, test } from 'bun:test'
import { repairGrepCommandFlags } from './commandFlags.js'
import { GrepTool } from './GrepTool.js'

test('only unambiguous grep flags repair to valid public parameters', () => {
  const original = { pattern: 'needle', '-r': 'true', '-c': true }
  const result = repairGrepCommandFlags(original)
  expect(result?.input).toEqual({ pattern: 'needle', output_mode: 'count' })
  expect(original).toEqual({ pattern: 'needle', '-r': 'true', '-c': true })
  expect(result?.note).toBe('Note: `-c` is not a Grep parameter and was read as `output_mode: "count"`. `-r` was ignored: Grep always searches a directory recursively.')
  expect(repairGrepCommandFlags({ '-l': 'true', output_mode: 'files_with_matches' })?.note)
    .toBe('Note: `-l` repeated `output_mode` and was ignored.')
  for (const args of [{ '-l': true, '-c': true }, { '-l': true, output_mode: 'content' }, { '-c': false }, { '-c': 1 }, { '-r': 'TRUE' }]) {
    expect(repairGrepCommandFlags(args)).toBeUndefined()
  }
  const invalid = repairGrepCommandFlags({ ...original, typo: true })
  expect(GrepTool.inputSchema.safeParse(invalid?.input).success).toBe(false)
  expect(GrepTool.inputSchema.safeParse(original).success).toBe(false)
})
