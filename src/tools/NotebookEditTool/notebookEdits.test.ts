import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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

test('deleting a Markdown cell reports its stored type even if the input says code', async () => {
  await writeFile(path, notebook())
  const result = await NotebookEditTool.call({
    notebook_path: path, cell_id: 'original', edit_mode: 'delete', new_source: '', cell_type: 'code',
  }, context, hasPermissionsToUseTool, createAssistantMessage({ content: [] }))
  expect(result.data.cell_type).toBe('markdown')
  expect(JSON.parse(await readFile(path, 'utf8')).cells).toEqual([])
})
