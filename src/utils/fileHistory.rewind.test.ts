import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test'
import { createHash, randomUUID, type UUID } from 'crypto'
import { writeFileSync } from 'fs'
import { mkdir, readdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'

mock.module('color-diff-napi', () => ({
  ColorDiff: {},
  ColorFile: {},
  getSyntaxTheme: () => ({}),
}))

import { getIsInteractive, getSessionId, getSessionEngineDir, setIsInteractive, switchSession } from '../bootstrap/state.js'
import { asSessionId } from '../types/ids.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import type { FileHistoryState } from './fileHistory.js'

const { fileHistoryRewind, fileHistoryTrackEdit, writeWithFileHistory } = await import('./fileHistory.js')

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
