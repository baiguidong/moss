import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { cloneFileStateCache, createFileStateCacheWithSizeLimit, mergeFileStateCaches } from '../../utils/fileStateCache.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { FileWriteTool } from './FileWriteTool.js'

test('a ranged reread cannot authorize replacing a file shown only in part', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-start-only-'))
  const path = join(dir, 'MOSS.md')
  try {
    await writeFile(path, 'start\nend')
    const state = createFileStateCacheWithSizeLimit(1)
    const ctx = {
      readFileState: state,
      getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
    } as unknown as ToolUseContext
    const input = { file_path: path, content: 'replacement' }
    const validate = () => FileWriteTool.validateInput!(input, ctx)
    const run = () => FileWriteTool.call(input, ctx, hasPermissionsToUseTool, createAssistantMessage({ content: 'write' }))
    const full = { content: 'start\nend', timestamp: Date.now() + 1000, offset: 1, limit: undefined }
    state.markStartOnly(path)
    for (const read of [
      { ...full, isPartialView: true },
      { ...full, contentNotInModelContext: true },
      { ...full, limit: 2 },
      { ...full, offset: 2, content: 'end' },
    ]) {
      state.set(path, read)
      expect(await validate()).toMatchObject({ result: false, errorCode: 19 })
    }
    await expect(run()).rejects.toThrow('allow_large')
    expect(await readFile(path, 'utf8')).toBe(full.content)
    state.set('other', full)
    expect(state.has(path)).toBe(false)
    expect(cloneFileStateCache(state).holdsOnlyStartOf(path)).toBe(true)
    expect(mergeFileStateCaches(createFileStateCacheWithSizeLimit(1), state).holdsOnlyStartOf(path)).toBe(true)
    state.set(path, { ...full, limit: 3 })
    expect(await validate()).toEqual({ result: true })
    state.set(path, full)
    expect(await validate()).toEqual({ result: true })
    await run()
    expect(await readFile(path, 'utf8')).toBe('replacement')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
