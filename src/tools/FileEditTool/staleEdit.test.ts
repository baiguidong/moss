import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { createFileStateCacheWithSizeLimit } from '../../utils/fileStateCache.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { FileEditTool } from './FileEditTool.js'

test('Edit rechecks file contents and notebook type when it applies the edit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-edit-guards-'))
  const ctx = {
    readFileState: createFileStateCacheWithSizeLimit(10),
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as ToolUseContext
  async function prepare(name: string, before: string, current: string, oldString: string) {
    const file = join(root, name)
    ctx.readFileState.set(file, { content: before, timestamp: Number.MAX_SAFE_INTEGER, offset: 1, limit: undefined })
    await writeFile(file, current)
    return {
      file,
      edit: (replaceAll = false) => FileEditTool.call(
        { file_path: file, old_string: oldString, new_string: 'new', replace_all: replaceAll },
        ctx, hasPermissionsToUseTool, createAssistantMessage({ content: 'edit' }),
      ),
    }
  }
  try {
    const duplicate = await prepare('duplicate.txt', 'old', 'old\nold', 'old')
    await expect(duplicate.edit()).rejects.toThrow('Found 2 matches')
    expect(await readFile(duplicate.file, 'utf8')).toBe('old\nold')
    await duplicate.edit(true)
    expect(await readFile(duplicate.file, 'utf8')).toBe('new\nnew')

    const occupied = await prepare('occupied.txt', '', 'user text', '')
    await expect(occupied.edit()).rejects.toThrow('Cannot create new file')
    expect(await readFile(occupied.file, 'utf8')).toBe('user text')

    const notebook = await prepare('example.ipynb', '{"cells":[]}', '{"cells":[]}', 'cells')
    await expect(notebook.edit()).rejects.toThrow('Use the NotebookEdit')
    expect(await readFile(notebook.file, 'utf8')).toBe('{"cells":[]}')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('Edit rechecks the current text at write time and preserves unrelated external lines', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-stale-edit-'))
  const file = join(root, 'example.txt')
  const ctx = {
    readFileState: createFileStateCacheWithSizeLimit(10),
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as ToolUseContext
  const input = { file_path: file, old_string: 'old', new_string: 'new' }
  const call = () => FileEditTool.call(input, ctx, hasPermissionsToUseTool, createAssistantMessage({ content: 'edit' }))
  try {
    ctx.readFileState.set(file, { content: 'old\ninitial\n', offset: 1, limit: undefined, timestamp: 0 })
    await writeFile(file, 'old\r\nexternal\r\n')
    expect((await FileEditTool.validateInput!(input, ctx)).result).toBe(true)
    await writeFile(file, 'old\r\nexternal\r\nold\r\n')
    await expect(call()).rejects.toThrow('modified')
    expect(await readFile(file, 'utf8')).toBe('old\r\nexternal\r\nold\r\n')
    await writeFile(file, 'old\r\nexternal\r\n')
    const { data } = await call()
    expect(data).toMatchObject({ staleRecovered: true, contentNotInModelContext: true })
    expect(await readFile(file, 'utf8')).toBe('new\r\nexternal\r\n')
    expect(FileEditTool.mapToolResultToToolResultBlockParam(data, 'edit').content).toContain('edit applied cleanly')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
