import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ToolUseContext } from '../../Tool.js'
import { getTotalLinesAdded, getTotalLinesRemoved } from '../../cost-tracker.js'
import { getFileModificationTime } from '../../utils/file.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { FileWriteTool } from './FileWriteTool.js'

test('Write skips the diff above the old text limit and still counts the replaced lines', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-write-diff-'))
  const file = join(dir, 'large.txt')
  const limit = 10 * 1024 * 1024
  try {
    for (const size of [limit, limit + 1]) {
      const original = '界\n' + 'x'.repeat(size - 2)
      await writeFile(file, original)
      const context = {
        readFileState: new Map([[file, { content: original, timestamp: getFileModificationTime(file) }]]),
      } as unknown as ToolUseContext
      const added = getTotalLinesAdded(), removed = getTotalLinesRemoved()
      const { data } = await FileWriteTool.call(
        { file_path: file, content: 'one\ntwo' }, context, hasPermissionsToUseTool,
        createAssistantMessage({ content: 'update' }),
      )
      expect(data.type).toBe('update')
      expect(data.originalFile?.length ?? null).toBe(size === limit ? limit : null)
      expect(data.structuredPatch.length).toBe(size === limit ? 1 : 0)
      expect(getTotalLinesAdded() - added).toBe(2)
      expect(getTotalLinesRemoved() - removed).toBe(2)
      expect(await readFile(file, 'utf8')).toBe('one\ntwo')
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
