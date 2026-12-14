import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ToolUseContext } from '../../Tool.js'
import { createFileStateCacheWithSizeLimit } from '../../utils/fileStateCache.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { readNotebook } from '../../utils/notebook.js'
import { NotebookEditTool } from './NotebookEditTool.js'

let dir: string
let path: string
let context: ToolUseContext
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'moss-notebook-'))
  path = join(dir, 'file.ipynb')
  context = { readFileState: createFileStateCacheWithSizeLimit(4), updateFileHistoryState() {} } as unknown as ToolUseContext
})
afterEach(() => rm(dir, { recursive: true, force: true }))

function notebook(extra: Record<string, unknown> = {}) {
  return JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [
    { cell_type: 'markdown', id: 'original', source: 'prior', metadata: { tags: ['retain'] }, ...extra },
  ] })
}

const edit = (cell_type?: 'markdown' | 'code') => NotebookEditTool.call({
  notebook_path: path, cell_id: 'original', new_source: 'updated', cell_type,
}, context, hasPermissionsToUseTool, createAssistantMessage({ content: [] }))

test('converting notebook cells preserves metadata, drops type-specific fields and protects attachments', async () => {
  const tagged = notebook({ attachments: { note: { 'text/plain': 'sample' } } })
  await writeFile(path, tagged)
  await expect(edit('code')).rejects.toThrow('attachments')
  expect(await readFile(path, 'utf8')).toBe(tagged)
  await writeFile(path, notebook({ attachments: {} }))
  await edit('code')
  expect(JSON.parse(await readFile(path, 'utf8')).cells[0]).toStrictEqual({
    id: 'original', source: 'updated', metadata: { tags: ['retain'] }, cell_type: 'code', outputs: [], execution_count: null,
  })
  await edit('markdown')
  expect(JSON.parse(await readFile(path, 'utf8')).cells[0]).toStrictEqual({
    id: 'original', source: 'updated', metadata: { tags: ['retain'] }, cell_type: 'markdown',
  })
})

test('Read and NotebookEdit preserve UTF-8 BOM notebooks', async () => {
  await writeFile(path, '\uFEFF' + notebook())
  expect((await readNotebook(path))[0].source).toBe('prior')
  await edit()
  expect((await readFile(path)).subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]))
  expect((await readNotebook(path))[0].source).toBe('updated')
})

test('editing preserves the presence and style of the final notebook newline', async () => {
  for (const ending of ['', '\n', '\r\n']) {
    await writeFile(path, JSON.stringify(JSON.parse(notebook()), null, 1).replaceAll('\n', ending || '\n') + ending)
    context.readFileState.clear()
    await edit()
    const raw = await readFile(path, 'utf8')
    expect(raw.match(/(?:\r?\n)*$/)?.[0]).toBe(ending)
  }
})

test('the tool result reports the original Markdown type when the model omits it', async () => {
  await writeFile(path, notebook())
  expect((await edit()).data.cell_type).toBe('markdown')
  expect((await edit('code')).data.cell_type).toBe('code')
})

test('rejects missing and malformed notebooks so the runtime can dispatch failure hooks', async () => {
  await expect(edit()).rejects.toThrow('Notebook file does not exist.')
  await writeFile(path, '{invalid notebook')
  await expect(edit()).rejects.toThrow('Notebook is not valid JSON.')
  expect(await readFile(path, 'utf8')).toBe('{invalid notebook')
})

test('refuses an edit when the notebook changes after validation', async () => {
  const original = notebook()
  await writeFile(path, original)
  context.readFileState.set(path, { content: original, timestamp: Date.now(), offset: undefined, limit: undefined })
  const input = { notebook_path: path, cell_id: 'cell-0', new_source: 'agent edit' }
  expect(await NotebookEditTool.validateInput!(input, context)).toEqual({ result: true })
  const changed = JSON.parse(original)
  changed.cells.unshift({ cell_type: 'markdown', id: 'neighbour', metadata: {}, source: 'user cell' })
  await writeFile(path, JSON.stringify(changed))
  const later = new Date(Date.now() + 2000)
  await utimes(path, later, later)
  await expect(NotebookEditTool.call(input, context, hasPermissionsToUseTool, createAssistantMessage({ content: [] })))
    .rejects.toThrow('File has been modified since read')
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(changed)
})

test('refuses deletion when the named cell disappeared even with the same timestamp', async () => {
  await writeFile(path, notebook())
  const input = { notebook_path: path, cell_id: 'original', edit_mode: 'delete' as const, new_source: '' }
  const future = Date.now() + 5000
  context.readFileState.set(path, { content: notebook(), timestamp: future, offset: undefined, limit: undefined })
  expect(await NotebookEditTool.validateInput!(input, context)).toEqual({ result: true })
  const changed = notebook({ id: 'other' })
  await writeFile(path, changed)
  await utimes(path, future / 1000, future / 1000)
  await expect(NotebookEditTool.call(input, context, hasPermissionsToUseTool, createAssistantMessage({ content: [] })))
    .rejects.toThrow('Cell with ID "original" not found')
  expect(await readFile(path, 'utf8')).toBe(changed)
})

test('deleting a Markdown cell reports its stored type even if the input says code', async () => {
  await writeFile(path, notebook())
  const result = await NotebookEditTool.call({
    notebook_path: path, cell_id: 'original', edit_mode: 'delete', new_source: '', cell_type: 'code',
  }, context, hasPermissionsToUseTool, createAssistantMessage({ content: [] }))
  expect(result.data.cell_type).toBe('markdown')
  expect(JSON.parse(await readFile(path, 'utf8')).cells).toEqual([])
})

test('execution protects the first cell when a replace or delete has no cell ID', async () => {
  const original = notebook()
  await writeFile(path, original)
  const message = createAssistantMessage({ content: [] })
  // Network paths can reach execution without the usual file preflight.
  for (const edit_mode of [undefined, 'replace', 'delete'] as const) {
    await expect(NotebookEditTool.call(
      { notebook_path: path, edit_mode, new_source: 'updated' },
      context, hasPermissionsToUseTool, message,
    )).rejects.toThrow('Cell ID must be specified when not inserting a new cell.')
    expect(await readFile(path, 'utf8')).toBe(original)
  }
  await NotebookEditTool.call(
    { notebook_path: path, edit_mode: 'insert', cell_type: 'markdown', new_source: 'new cell' },
    context, hasPermissionsToUseTool, message,
  )
  const saved = JSON.parse(await readFile(path, 'utf8'))
  expect(saved.cells.map((cell: { source: string }) => cell.source)).toEqual(['new cell', 'prior'])
})
