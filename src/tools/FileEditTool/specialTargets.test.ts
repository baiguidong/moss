import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { lstat, mkdtemp, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { createFileStateCacheWithSizeLimit } from '../../utils/fileStateCache.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { FileWriteTool } from '../FileWriteTool/FileWriteTool.js'
import { FileEditTool } from './FileEditTool.js'

test('creating files with Write and Edit triggers scoped project instructions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-nested-write-'))
  const written = join(dir, 'written.ts')
  const edited = join(dir, 'edited.ts')
  const nestedMemoryAttachmentTriggers = new Set<string>()
  const ctx = {
    readFileState: createFileStateCacheWithSizeLimit(10),
    nestedMemoryAttachmentTriggers,
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as ToolUseContext
  const parent = createAssistantMessage({ content: 'create' })
  try {
    await FileWriteTool.call({ file_path: written, content: 'first' }, ctx, hasPermissionsToUseTool, parent)
    await FileEditTool.call({
      file_path: edited, old_string: '', new_string: 'second', replace_all: false,
    }, ctx, hasPermissionsToUseTool, parent)
    expect([...nestedMemoryAttachmentTriggers]).toEqual([written, edited])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test.skipIf(process.platform === 'win32')('Edit and Write recheck special targets after approval', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-edit-target-'))
  const path = join(dir, 'target')
  const ctx = {
    nestedMemoryAttachmentTriggers: new Set<string>(),
    readFileState: createFileStateCacheWithSizeLimit(10),
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as ToolUseContext
  const edit = { file_path: path, old_string: 'before', new_string: 'after', replace_all: false }
  const write = { file_path: path, content: 'after' }
  const parent = createAssistantMessage({ content: 'edit' })
  try {
    await writeFile(path, 'before')
    ctx.readFileState.set(path, { content: 'before', timestamp: Date.now() + 1000, offset: 1, limit: undefined })
    expect((await FileEditTool.validateInput!(edit, ctx)).result).toBe(true)
    expect((await FileWriteTool.validateInput!(write, ctx)).result).toBe(true)
    await unlink(path)
    await symlink('/dev/null', path)
    await expect(FileEditTool.call(edit, ctx, hasPermissionsToUseTool, parent)).rejects.toThrow('Not a regular file')
    await expect(FileWriteTool.call(write, ctx, hasPermissionsToUseTool, parent)).rejects.toThrow('Not a regular file')
    expect(ctx.nestedMemoryAttachmentTriggers?.size).toBe(0)
    expect((await lstat(path)).isSymbolicLink()).toBe(true)
    for (const kind of ['device', 'fifo']) {
      if (kind === 'fifo') {
        await unlink(path)
        execFileSync('mkfifo', [path])
      }
      expect(await FileEditTool.validateInput!(edit, ctx)).toMatchObject({ result: false, errorCode: 16 })
      expect(await FileWriteTool.validateInput!(write, ctx)).toMatchObject({ result: false, errorCode: 18 })
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
