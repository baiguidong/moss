import { expect, test } from 'bun:test'
import { tablePreview } from './MarkdownTable.js'

test('table previews bound rows before layout and retain the original rows', () => {
  const rows = Array.from({ length: 205 }, (_, i) => i + 1)
  expect(tablePreview(rows.slice(0, 200)).suffix).toBe('')
  expect(tablePreview(rows.slice(0, 201)).suffix).toBe('\n… 1 more row not shown')
  const preview = tablePreview(rows)
  expect(preview.rows).toEqual(rows.slice(0, 200))
  expect(preview.suffix).toBe('\n… 5 more rows not shown')
  expect(rows.length).toBe(205)
})
