import { afterAll, beforeAll, describe, expect, mock, spyOn, test } from 'bun:test'
import { createHash, randomUUID, type UUID } from 'crypto'
import { writeFileSync } from 'fs'
import { link, lstat, mkdir, readdir, mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'

mock.module('color-diff-napi', () => ({
  ColorDiff: {},
  ColorFile: {},
  getSyntaxTheme: () => ({}),
}))

import { getIsInteractive, getSessionId, getSessionEngineDir, setIsInteractive, switchSession } from '../bootstrap/state.js'
import { asSessionId } from '../types/ids.js'
import type { LogOption } from '../types/logs.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import type { FileHistoryState } from './fileHistory.js'

const { copyFileHistoryForResume, fileHistoryRewind, fileHistoryTrackEdit, writeWithFileHistory } = await import('./fileHistory.js')

const originalInteractive = getIsInteractive()
let root = ''

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'moss-file-rewind-test-'))
  setIsInteractive(false)
})

afterAll(async () => {
  setIsInteractive(originalInteractive)
  await rm(root, { recursive: true, force: true })
})

function backupName(filePath: string, version: number): string {
  const hash = createHash('sha256').update(filePath).digest('hex').slice(0, 16)
  return `${hash}@v${version}`
}

describe('file history rewind', () => {
  test('rewind checks real parents before restoring or removing files', async () => {
    const messageId = randomUUID()
    const dir = await mkdtemp(join(root, 'rewind-parent-'))
    const nested = join(dir, 'nested')
    const other = join(dir, 'other')
    const file = join(nested, 'old')
    const created = join(nested, 'new')
    let state: FileHistoryState = {
      snapshots: [{ messageId, timestamp: new Date(), trackedFileBackups: {} }],
      trackedFiles: new Set(), snapshotSequence: 1,
    }
    const update = (fn: (prev: FileHistoryState) => FileHistoryState) => { state = fn(state) }
    await mkdir(nested)
    await writeFile(file, 'original')
    await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
      await writeWithFileHistory(update, file, messageId, false, () => writeFileSync(file, 'changed'))
      await writeWithFileHistory(update, created, messageId, true, () => writeFileSync(created, 'new'))
      await rm(nested, { recursive: true })
      await symlink(other, nested, process.platform === 'win32' ? 'junction' : 'dir')
      const skipped: number[] = []
      const restore = () => fileHistoryRewind(update, messageId, n => skipped.push(n))
      expect(await restore()).toEqual([])
      await mkdir(other)
      await writeFile(file, 'keep old')
      await writeFile(created, 'keep new')
      expect(await restore()).toEqual([])
      const earlier = randomUUID()
      state.snapshots.unshift({ messageId: earlier, timestamp: new Date(), trackedFileBackups: {} })
      expect(await fileHistoryRewind(update, earlier, n => skipped.push(n))).toEqual([])
      expect(await readFile(file, 'utf8')).toBe('keep old')
      expect(await readFile(created, 'utf8')).toBe('keep new')
      await unlink(nested)
      expect(await restore()).toEqual([file])
      expect(await readFile(file, 'utf8')).toBe('original')
      expect(skipped).toEqual([2, 2, 2])
    }, undefined, { MOSS_CONFIG_DIR: root, CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1' })
  })

  for (const kind of ['hard', 'symbolic']) {
    test.skipIf(kind === 'symbolic' && process.platform === 'win32')(`skips ${kind} links on restore and deletion`, async () => {
      const messageId = randomUUID()
      const dir = await mkdtemp(join(root, 'links-'))
      const original = join(dir, 'original')
      const restore = join(dir, 'restore')
      const remove = join(dir, 'remove')
      const plain = join(dir, 'plain')
      await writeFile(original, 'untouched')
      await writeFile(plain, 'new')
      for (const file of [restore, remove]) {
        if (kind === 'hard') await link(original, file)
        else await symlink(original, file)
      }
      const created = { backupFileName: null, version: 1, backupTime: new Date() }
      const trackedFileBackups = {
        [restore]: { ...created, backupFileName: backupName(restore, 1) },
        [remove]: created, [plain]: created,
      }
      const state = {
        trackedFiles: new Set(Object.keys(trackedFileBackups)), snapshotSequence: 1,
        snapshots: [{ messageId, timestamp: new Date(), trackedFileBackups }],
      }
      const skipped: number[] = []
      await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
        expect(await fileHistoryRewind(fn => { fn(state) }, messageId, n => skipped.push(n))).toEqual([plain])
      }, undefined, { CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1' })
      expect(skipped).toEqual([2])
      expect(await readFile(original, 'utf8')).toBe('untouched')
      for (const file of [restore, remove]) {
        expect((await lstat(file)).isSymbolicLink()).toBe(kind === 'symbolic')
        expect(await readFile(file, 'utf8')).toBe('untouched')
      }
      expect(await Bun.file(plain).exists()).toBe(false)
    })
  }

  test('publishes complete backups once and refuses to rewind from a truncated copy', async () => {
    const source = randomUUID()
    const target = asSessionId(randomUUID())
    const from = join(root, 'file-history', source)
    const to = join(root, 'file-history', target)
    const file = join(root, 'working.txt')
    const good = backupName(file, 1)
    const bad = backupName(file, 2)
    const snapshot = (backupFileName: string) => ({
      messageId: randomUUID(), timestamp: new Date(),
      trackedFileBackups: { [file]: { backupFileName, version: 1, backupTime: new Date() } },
    })
    const first = snapshot(good)
    const incomplete = snapshot(bad)
    const last = snapshot(good)
    const log = {
      messages: [{ sessionId: source }],
      fileHistorySnapshots: [first, incomplete, last],
    } as LogOption
    await mkdir(from, { recursive: true })
    await writeFile(join(from, good), 'original')
    await writeFile(join(from, bad), 'another version')
    await writeFile(file, 'current')
    const storage = await import('./sessionStorage.js')
    const fs = await import('fs/promises')
    const { copyFile, rename } = fs
    const record = spyOn(storage, 'recordFileHistorySnapshot').mockResolvedValue(undefined)
    const link = spyOn(fs, 'link').mockRejectedValue(Object.assign(new Error(), { code: 'EXDEV' }))
    const copy = spyOn(fs, 'copyFile').mockImplementation(async (src, dest, flags) => {
      if (src === join(from, bad)) return writeFile(dest, 'ano')
      return copyFile(src, dest, flags)
    })
    const publish = spyOn(fs, 'rename')
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'EBUSY' }))
      .mockImplementation(rename)
    try {
      await runWithSessionIdContext(target, root, async () => {
        await copyFileHistoryForResume(log)
        expect(copy).toHaveBeenCalledTimes(2)
        expect(publish).toHaveBeenCalledTimes(2)
        expect(record.mock.calls.map(([id]) => id)).toEqual([first.messageId, last.messageId])
        expect(await readdir(to)).toEqual([good])
        expect(await readFile(join(to, good), 'utf8')).toBe('original')
        const state = { snapshots: [incomplete], trackedFiles: new Set([file]), snapshotSequence: 1 }
        await expect(fileHistoryRewind(fn => { fn(state) }, incomplete.messageId)).rejects.toThrow('backup not found')
        expect(await readFile(file, 'utf8')).toBe('current')
      }, undefined, { MOSS_CONFIG_DIR: root, CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1' })
    } finally {
      publish.mockRestore()
      copy.mockRestore()
      link.mockRestore()
      record.mockRestore()
    }
  })

  test('requires the saved copy of a missing file only if the file existed at the checkpoint', async () => {
    const messageId = randomUUID()
    const file = join(root, 'absent-at-rewind.txt')
    const backup = { backupFileName: backupName(file, 1) as string | null, version: 1, backupTime: new Date() }
    const state: FileHistoryState = {
      snapshots: [{ messageId, trackedFileBackups: { [file]: backup }, timestamp: new Date() }],
      trackedFiles: new Set([file]),
      snapshotSequence: 1,
    }
    await runWithSessionIdContext(asSessionId(randomUUID()), null, async () => {
      const rewind = () => fileHistoryRewind(fn => { fn(state) }, messageId)
      await expect(rewind()).rejects.toThrow('backup not found')
      backup.backupFileName = null
      expect(await rewind()).toEqual([])
      expect(await Bun.file(file).exists()).toBe(false)
    }, undefined, { MOSS_CONFIG_DIR: root, CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1' })
  })

  test('CLI resume finds earlier backups while desktop reads from its own session directory', async () => {
    const file = join(root, 'resume.txt')
    const sid = asSessionId(randomUUID())
    const mid = randomUUID()
    const transcriptDir = join(root, 'projects', 'resume')
    const globalBackups = join(root, 'file-history', sid)
    const scopedBackups = join(transcriptDir, 'file-history', sid)
    const name = backupName(file, 1)
    const state: FileHistoryState = {
      snapshots: [{ messageId: mid, trackedFileBackups: {
        [file]: { backupFileName: name, version: 1, backupTime: new Date() },
      }, timestamp: new Date() }],
      trackedFiles: new Set([file]), snapshotSequence: 1,
    }
    const rewind = () => fileHistoryRewind(fn => { fn(state) }, mid)
    const env = { MOSS_CONFIG_DIR: root, CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1' }
    const previousId = getSessionId()
    const previousDir = getSessionEngineDir()
    try {
      switchSession(sid, transcriptDir)
      await mkdir(globalBackups, { recursive: true })
      await writeFile(join(globalBackups, name), 'original CLI content')
      await writeFile(file, 'edited')
      await expect(runWithSessionIdContext(sid, transcriptDir, rewind, undefined, env)).rejects.toThrow('backup not found')
      await runWithSessionIdContext(sid, undefined, rewind, undefined, env)
      expect(await readFile(file, 'utf8')).toBe('original CLI content')
      await mkdir(scopedBackups, { recursive: true })
      await writeFile(join(scopedBackups, name), 'project copy')
      await runWithSessionIdContext(sid, undefined, rewind, undefined, env)
      expect(await readFile(file, 'utf8')).toBe('project copy')
    } finally {
      switchSession(previousId, previousDir)
    }
  })

  test('keeps a file put back after a non-creating edit found it missing', async () => {
    const messageId = randomUUID()
    const restored = join(root, 'put-back.txt')
    const created = join(root, 'new.txt')
    let state: FileHistoryState = {
      snapshots: [{ messageId, trackedFileBackups: {}, timestamp: new Date() }],
      trackedFiles: new Set(),
      snapshotSequence: 1,
    }
    const update = (updater: (prev: FileHistoryState) => FileHistoryState) => {
      state = updater(state)
    }
    await runWithSessionIdContext(asSessionId(randomUUID()), null, async () => {
      await fileHistoryTrackEdit(update, restored, messageId, false)
      await fileHistoryTrackEdit(update, created, messageId, true)
      await writeFile(restored, 'user restored this file')
      await writeFile(created, 'agent created this file')
      expect(await fileHistoryRewind(update, messageId)).toEqual([created])
      expect(await readFile(restored, 'utf8')).toBe('user restored this file')
      expect(await Bun.file(created).exists()).toBe(false)
    }, undefined, { MOSS_CONFIG_DIR: root, CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1' })
  })

  test('rechecks the first backup before writing and keeps the backup on a write error', async () => {
    const messageId = randomUUID()
    const sessionId = asSessionId(randomUUID())
    const file = join(root, 'first-write.txt')
    const backups = join(root, 'file-history', sessionId)
    let state: FileHistoryState = {
      snapshots: [{ messageId, trackedFileBackups: {}, timestamp: new Date() }],
      trackedFiles: new Set(),
      snapshotSequence: 1,
    }
    const update = (fn: (prev: FileHistoryState) => FileHistoryState) => { state = fn(state) }
    await writeFile(file, 'before')
    await runWithSessionIdContext(sessionId, null, async () => {
      const pending = writeWithFileHistory(update, file, messageId, false, () => {
        writeFileSync(file, 'stale agent edit')
      })
      writeFileSync(file, 'user changed the file while the backup was in progress')
      await expect(pending).rejects.toThrow('unexpectedly modified')
      expect(state.trackedFiles.size).toBe(0)
      expect(await readdir(backups)).toEqual([])
      const original = await readFile(file, 'utf8')
      await expect(writeWithFileHistory(update, file, messageId, false, () => {
        throw new Error('write failed')
      })).rejects.toThrow('write failed')
      expect(state.trackedFiles.size).toBe(1)
      await writeFile(file, 'later')
      await fileHistoryRewind(update, messageId)
      expect(await readFile(file, 'utf8')).toBe(original)
    }, undefined, { MOSS_CONFIG_DIR: root, CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1' })
  })

  test('restores every original file when a later backup cannot be applied', async () => {
    const configDir = join(root, 'config')
    const workspace = join(root, 'workspace')
    const firstPath = join(workspace, 'first.txt')
    const secondPath = join(workspace, 'second.txt')
    const sessionId = asSessionId(randomUUID())
    const messageId = randomUUID() as UUID
    const firstBackup = backupName(firstPath, 1)
    const missingBackup = backupName(secondPath, 1)
    await mkdir(join(configDir, 'file-history', sessionId), { recursive: true })
    await mkdir(workspace, { recursive: true })
    await Promise.all([
      writeFile(firstPath, 'current first\n'),
      writeFile(secondPath, 'current second\n'),
      writeFile(join(configDir, 'file-history', sessionId, firstBackup), 'target first\n'),
    ])

    const state = {
      snapshots: [{
        messageId,
        trackedFileBackups: {
          [firstPath]: { backupFileName: firstBackup, version: 1, backupTime: new Date() },
          [secondPath]: { backupFileName: missingBackup, version: 1, backupTime: new Date() },
        },
        timestamp: new Date(),
      }],
      trackedFiles: new Set([firstPath, secondPath]),
      snapshotSequence: 1,
    }

    await expect(runWithSessionIdContext(
      sessionId,
      null,
      () => fileHistoryRewind((updater) => { updater(state) }, messageId),
      undefined,
      {
        MOSS_CONFIG_DIR: configDir,
        CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1',
      },
    )).rejects.toThrow('File history backup not found')

    expect(await readFile(firstPath, 'utf8')).toBe('current first\n')
    expect(await readFile(secondPath, 'utf8')).toBe('current second\n')
  })
})
