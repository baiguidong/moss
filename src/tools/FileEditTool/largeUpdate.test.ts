import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ToolUseContext } from '../../Tool.js'
import { getTotalLinesAdded, getTotalLinesRemoved } from '../../cost-tracker.js'
import { getFileModificationTime } from '../../utils/file.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { FileEditTool } from './FileEditTool.js'
import { renderToolResultMessage } from './UI.js'
import type { FileEditOutput } from './types.js'

test('Edit omits the pre-edit snapshot above the diff limit and still counts changed lines', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-edit-diff-'))
  const file = join(dir, 'large.txt')
  const limit = 10 * 1024 * 1024
  try {
    for (const size of [limit, limit + 1]) {
      const original = '界\n' + 'x'.repeat(size - 2)
      await writeFile(file, original)
      const context = {
        readFileState: new Map([[file, { content: original, timestamp: getFileModificationTime(file) }]]),
      } as unknown as ToolUseContext
      const added = getTotalLinesAdded()
      const removed = getTotalLinesRemoved()
      const { data } = await FileEditTool.call(
        { file_path: file, old_string: '界', new_string: 'one\ntwo' },
        context,
        hasPermissionsToUseTool,
        createAssistantMessage({ content: 'update' }),
      )
      expect(data.originalFile?.length ?? null).toBe(size === limit ? size : null)
      expect(data.structuredPatch.length).toBe(size === limit ? 1 : 0)
      expect(getTotalLinesAdded() - added).toBe(size === limit ? 2 : 3)
      expect(getTotalLinesRemoved() - removed).toBe(size === limit ? 1 : 2)
      expect(await readFile(file, 'utf8')).toBe('one\ntwo\n' + 'x'.repeat(size - 2))
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Edit result rendering tolerates an omitted large pre-edit snapshot', () => {
  expect(() => renderToolResultMessage({
    filePath: '/tmp/large.txt',
    oldString: 'old',
    newString: 'new',
    originalFile: null,
    structuredPatch: [],
    userModified: false,
    replaceAll: false,
  } as FileEditOutput, [], { verbose: false })).not.toThrow()
})
