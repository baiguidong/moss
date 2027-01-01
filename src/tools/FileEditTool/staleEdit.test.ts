import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { createFileStateCacheWithSizeLimit } from '../../utils/fileStateCache.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { FileEditTool } from './FileEditTool.js'
import { getSnippetForTwoFileDiff } from './utils.js'

test('diff truncation counts the omitted lines without counting the boundary twice', () => {
  const rows = Array.from({ length: 300 }, (_, i) => 'row-' + i + '-' + 'x'.repeat(44))
  const snippet = getSnippetForTwoFileDiff('', rows.join('\n'))
  const [visible, notice] = snippet.split('\n\n... ')
  expect(notice).toBe('[' + (rows.length - visible!.split('\n').length) + ' lines truncated] ...')
  expect(getSnippetForTwoFileDiff('', 'x'.repeat(9000))).toEndWith('[1 lines truncated] ...')
  expect(getSnippetForTwoFileDiff('', 'x'.repeat(9000) + '\nlast')).toEndWith('[2 lines truncated] ...')
})

test('resume diff snippets stay bounded for edits larger than 10KB', () => {
  const rows = Array.from({ length: 700 }, (_, i) => `line-${i}-${'x'.repeat(32)}`)
  const snippet = getSnippetForTwoFileDiff('', rows.join('\n'))
  expect(Buffer.byteLength(snippet)).toBeLessThan(9000)
  expect(snippet).toContain('lines truncated')
})

test('external changes number later hunks using the current file', () => {
  const original = Array.from({ length: 64 }, (_, i) => 'row-' + (i + 1))
  for (const [removed, added, expected] of [[0, 2, 52], [2, 0, 48], [1, 1, 50]] as const) {
    const changed = [...original]
    changed[49] = 'target'
    changed.splice(3, removed, ...Array<string>(added).fill('added'))
    const snippet = getSnippetForTwoFileDiff(original.join('\n'), changed.join('\n'))
    expect(snippet.split('\n')).toContain(`${expected}\ttarget`)
  }
})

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

test('Edit rejects or recovers external content changes when mtime is unchanged', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-edit-same-mtime-'))
  const file = join(root, 'example.txt')
  const ctx = {
    readFileState: createFileStateCacheWithSizeLimit(10),
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as ToolUseContext
  const readTimestamp = Date.now()
  try {
    ctx.readFileState.set(file, {
      content: 'old\ninitial\n', offset: 1, limit: undefined, timestamp: readTimestamp,
    })
    await writeFile(file, 'old\nexternal\n')
    await utimes(file, readTimestamp / 1000, readTimestamp / 1000)
    const { data } = await FileEditTool.call(
      { file_path: file, old_string: 'old', new_string: 'new' },
      ctx, hasPermissionsToUseTool, createAssistantMessage({ content: 'edit' }),
    )
    expect(data).toMatchObject({ staleRecovered: true, contentNotInModelContext: true })
    expect(await readFile(file, 'utf8')).toBe('new\nexternal\n')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('Edit preserves untouched line endings in mixed files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-edit-mixed-'))
  const ctx = {
    readFileState: createFileStateCacheWithSizeLimit(10),
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as ToolUseContext
  try {
    for (const [raw, old, replacement, expected] of [
      ['a\r\nold\nb\r\nc\n', 'old', 'new', 'a\r\nnew\nb\r\nc\n'],
      ['a\nold\r\nb\nc\r\n', 'old', 'new', 'a\nnew\nb\nc\r\n'],
      ['old\r\nx\r\nold\ny\n', 'old', 'new', 'new\nx\r\nnew\ny\n'],
      ['a\r\nold\nb', 'old', 'one\ntwo', 'a\r\none\ntwo\nb'],
      ['a\nold\r\nb\r\nc\n', 'old', '', 'a\nb\r\nc\n'],
      ['a\nold\r\nb\r\nc\n', 'old\nb', 'new', 'a\nnew\nc\n'],
      ['a\r\nold\r\nb\r\n', 'old', 'new', 'a\r\nnew\r\nb\r\n'],
    ] as const) {
      const file = join(root, 'mixed.txt')
      await writeFile(file, raw)
      ctx.readFileState.set(file, {
        content: raw.replaceAll('\r\n', '\n'), timestamp: Date.now(), offset: 1, limit: undefined,
      })
      await FileEditTool.call(
        { file_path: file, old_string: old, new_string: replacement, replace_all: true },
        ctx, hasPermissionsToUseTool, createAssistantMessage({ content: 'edit' }),
      )
      expect(await readFile(file, 'utf8')).toBe(expected)
      expect(ctx.readFileState.get(file)?.content).toBe(expected.replaceAll('\r\n', '\n'))
    }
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
