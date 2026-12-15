import { expect, test } from 'bun:test'
import type { ToolUseContext } from '../Tool.js'
import { expandPath } from '../utils/path.js'
import { FileEditTool } from './FileEditTool/FileEditTool.js'
import { FileReadTool } from './FileReadTool/FileReadTool.js'
import { FileWriteTool } from './FileWriteTool/FileWriteTool.js'
import { NotebookEditTool } from './NotebookEditTool/NotebookEditTool.js'

const invalid = 'file\0name'
const ctx = {} as ToolUseContext

test('path backfill preserves invalid input for validation and expands ordinary paths', () => {
  for (const tool of [FileReadTool, FileWriteTool, FileEditTool]) {
    const input = { file_path: invalid }
    tool.backfillObservableInput!(input)
    expect(input.file_path).toBe(invalid)
    input.file_path = 'file'
    tool.backfillObservableInput!(input)
    expect(input.file_path).toBe(expandPath('file'))
  }
})

test('invalid paths fail the tool before pages, permissions, or filesystem access', async () => {
  const results = [
    await FileReadTool.validateInput!({ file_path: invalid, pages: 'bad' }, ctx),
    await FileWriteTool.validateInput!({ file_path: invalid, content: 'new' }, ctx),
    await FileEditTool.validateInput!({ file_path: invalid, old_string: 'a', new_string: 'a', replace_all: false }, ctx),
    await NotebookEditTool.validateInput!({ notebook_path: invalid, new_source: 'a', edit_mode: 'replace' }, ctx),
  ]
  expect(results).toEqual(['Read', 'Write', 'Edit', 'NotebookEdit'].map(name => ({
    result: false, errorCode: 2,
    message: `${name} ${name === 'NotebookEdit' ? 'notebook_path' : 'file_path'} cannot contain null bytes (\\0). Remove the null byte and try again.`,
  })))
})
