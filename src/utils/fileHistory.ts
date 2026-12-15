import { createHash, randomUUID, type UUID } from 'crypto'
import { diffLines } from 'diff'
import { constants, renameSync, statSync, type Stats } from 'fs'
import {
  chmod,
  copyFile,
  link,
  lstat,
  lutimes,
  mkdtemp,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  unlink,
} from 'fs/promises'
import { tmpdir } from 'os'
import { dirname, isAbsolute, join, relative } from 'path'
import { setTimeout as delay } from 'node:timers/promises'
import pMap from 'p-map'
import {
  getIsNonInteractiveSession,
  getOriginalCwd,
  getSessionEngineDir,
  getSessionId,
} from 'src/bootstrap/state.js'
import { FILE_UNEXPECTEDLY_MODIFIED_ERROR } from '../tools/FileEditTool/constants.js'
import { logEvent } from 'src/services/analytics/index.js'
import { notifyVscodeFileUpdated } from 'src/services/mcp/vscodeSdkMcp.js'
import type { LogOption } from 'src/types/logs.js'
import { inspect } from 'util'
import { getGlobalConfig } from './config.js'
import { logForDebugging } from './debug.js'
import { getMossConfigHomeDir, isEnvTruthy } from './envUtils.js'
import { getErrnoCode, isENOENT } from './errors.js'
import { pathExists } from './file.js'
import { logError } from './log.js'
import { recordFileHistorySnapshot } from './sessionStorage.js'
import { getSessionEngineDirContext, getSessionEnvironmentContext } from './sessionIdContext.js'
import { validateUuid } from './uuid.js'

type BackupFileName = string | null // The null value means the file does not exist in this version

export type FileHistoryBackup = {
  realParentDir?: string
  backupFileName: BackupFileName
  version: number
  backupTime: Date
}

export type FileHistorySnapshot = {
  messageId: UUID // The associated message ID for this snapshot
  trackedFileBackups: Record<string, FileHistoryBackup> // Map of file paths to backup versions
  timestamp: Date
}

export type FileHistoryState = {
  snapshots: FileHistorySnapshot[]
  trackedFiles: Set<string>
  // Monotonically-increasing counter incremented on every snapshot, even when
  // old snapshots are evicted.  Used by useGitDiffStats as an activity signal
  // (snapshots.length plateaus once the cap is reached).
  snapshotSequence: number
}

const MAX_SNAPSHOTS = 100
export type DiffStats =
  | {
      filesChanged?: string[]
      insertions: number
      deletions: number
    }
  | undefined

export function fileHistoryEnabled(): boolean {
  if (getIsNonInteractiveSession()) {
    return fileHistoryEnabledSdk()
  }
  return (
    getGlobalConfig().fileCheckpointingEnabled !== false &&
    !isEnvTruthy(process.env.CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING)
  )
}

function fileHistoryEnabledSdk(): boolean {
  const sessionEnvironment = getSessionEnvironmentContext()
  return (
    isEnvTruthy(
      sessionEnvironment?.CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING ??
        process.env.CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING,
    ) &&
    !isEnvTruthy(
      sessionEnvironment?.CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING ??
        process.env.CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING,
    )
  )
}

/**
 * Tracks a file edit (and add) by creating a backup of its current contents (if necessary).
 *
 * This must be called before the file is actually added or edited, so we can save
 * its contents before the edit.
 */
export function fileHistoryTrackEdit(
  updateFileHistoryState: (updater: (prev: FileHistoryState) => FileHistoryState) => void,
  filePath: string,
  messageId: UUID,
  canCreateFile = true,
): Promise<void> {
  return writeWithFileHistory(updateFileHistoryState, filePath, messageId, canCreateFile, () => {})
}

/** Call after content validation. Capture the preimage before attempting the actual write. */
export async function writeWithFileHistory(
  updateFileHistoryState: (updater: (prev: FileHistoryState) => FileHistoryState) => void,
  filePath: string,
  messageId: UUID,
  canCreateFile: boolean,
  write: () => void,
): Promise<void> {
  if (!fileHistoryEnabled()) return write()

  const trackingPath = maybeShortenFilePath(filePath)

  // Phase 1: check if backup is needed. Speculative writes would overwrite
  // the deterministic {hash}@v1 backup on every repeat call — a second
  // trackEdit after an edit would corrupt v1 with post-edit content.
  let captured: FileHistoryState | undefined
  updateFileHistoryState(state => {
    captured = state
    return state
  })
  if (!captured) return write()
  const mostRecent = captured.snapshots.at(-1)
  if (!mostRecent) {
    logError(new Error('FileHistory: Missing most recent snapshot'))
    logEvent('tengu_file_history_track_edit_failed', {})
    return write()
  }
  if (mostRecent.trackedFileBackups[trackingPath]) return write()

  // Keep concurrent first edits from overwriting one another's v1 copy. The
  // final identity check, publication and write run in the same JS turn.
  const backupPath = resolveBackupPath(getBackupFileName(filePath, 1))
  const pendingPath = backupPath + '.' + randomUUID() + '.tmp'
  const readIdentity = () => statSync(filePath, { bigint: true, throwIfNoEntry: false })
  const before = readIdentity()
  let backup: FileHistoryBackup | undefined
  let published = false
  if (!before) {
    if (canCreateFile) {
      const realParentDir = await resolveHistoryParent(filePath)
      if (readIdentity()) throw new Error(FILE_UNEXPECTEDLY_MODIFIED_ERROR)
      registerEdit({ backupFileName: null, version: 1, backupTime: new Date(), realParentDir })
    }
    return write()
  }
  try {
    try {
      backup = await createBackup(filePath, 1, pendingPath)
    } catch (error) {
      logError(error)
      logEvent('tengu_file_history_track_edit_failed', {})
    }
    const current = readIdentity()
    if (
      !current || before.dev !== current.dev || before.ino !== current.ino ||
      before.size !== current.size || before.mtimeNs !== current.mtimeNs ||
      before.ctimeNs !== current.ctimeNs || backup?.backupFileName === null
    ) {
      throw new Error(FILE_UNEXPECTEDLY_MODIFIED_ERROR)
    }
    if (backup) registerEdit(backup)
    write()
  } finally {
    if (!published) await rm(pendingPath, { force: true }).catch(logError)
  }

  function registerEdit(backup: FileHistoryBackup): void {
    // The state may have advanced while the backup was being copied.
    updateFileHistoryState((state: FileHistoryState) => {
      try {
        const mostRecentSnapshot = state.snapshots.at(-1)
        if (
          !mostRecentSnapshot ||
          mostRecentSnapshot.trackedFileBackups[trackingPath]
        ) {
          return state
        }

        if (backup.backupFileName !== null && !published) {
          renameSync(pendingPath, backupPath)
          published = true
        }

        // This file has not already been tracked in the most recent snapshot, so we
        // need to retroactively track a backup there.
        const updatedTrackedFiles = state.trackedFiles.has(trackingPath)
          ? state.trackedFiles
          : new Set(state.trackedFiles).add(trackingPath)

        // Shallow-spread is sufficient: backup values are never mutated after
        // insertion, so we only need fresh top-level + trackedFileBackups refs
        // for React change detection. A deep clone would copy every existing
        // backup's Date/string fields — O(n) cost to add one entry.
        const updatedMostRecentSnapshot = {
          ...mostRecentSnapshot,
          trackedFileBackups: {
            ...mostRecentSnapshot.trackedFileBackups,
            [trackingPath]: backup,
          },
        }

        const updatedState = {
          ...state,
          snapshots: (() => {
            const copy = state.snapshots.slice()
            copy[copy.length - 1] = updatedMostRecentSnapshot
            return copy
          })(),
          trackedFiles: updatedTrackedFiles,
        }
        maybeDumpStateForDebug(updatedState)

        // Record a snapshot update since it has changed.
        void recordFileHistorySnapshot(
          messageId,
          updatedMostRecentSnapshot,
          true, // isSnapshotUpdate
        ).catch(error => {
          logError(new Error(`FileHistory: Failed to record snapshot: ${error}`))
        })

        logEvent('tengu_file_history_track_edit_success', {
          isNewFile: backup.backupFileName === null,
          version: backup.version,
        })
        logForDebugging(`FileHistory: Tracked file modification for ${filePath}`)

        return updatedState
      } catch (error) {
        logError(error)
        logEvent('tengu_file_history_track_edit_failed', {})
        return state
      }
    })
  }
}

/**
 * Adds a snapshot in the file history and backs up any modified tracked files.
 */
export async function fileHistoryMakeSnapshot(
  updateFileHistoryState: (
    updater: (prev: FileHistoryState) => FileHistoryState,
  ) => void,
  messageId: UUID,
): Promise<void> {
  if (!fileHistoryEnabled()) {
    return undefined
  }

  // Phase 1: capture current state with a no-op updater so we know which
  // files to back up. Returning the same reference keeps this a true no-op
  // for any wrapper that honors same-ref returns
  // rule). Wrappers that unconditionally spread will trigger one extra
  // re-render; acceptable for a once-per-turn call.
  let captured: FileHistoryState | undefined
  updateFileHistoryState(state => {
    captured = state
    return state
  })
  if (!captured) return // updateFileHistoryState was a no-op stub (e.g. mcp.ts)

  // Phase 2: do all IO async, outside the updater.
  const trackedFileBackups: Record<string, FileHistoryBackup> = {}
  const mostRecentSnapshot = captured.snapshots.at(-1)
  if (mostRecentSnapshot) {
    logForDebugging(`FileHistory: Making snapshot for message ${messageId}`)
    await Promise.all(
      Array.from(captured.trackedFiles, async trackingPath => {
        try {
          const filePath = maybeExpandFilePath(trackingPath)
          const latestBackup =
            mostRecentSnapshot.trackedFileBackups[trackingPath]
          const nextVersion = latestBackup ? latestBackup.version + 1 : 1

          // Stat the file once; ENOENT means the tracked file was deleted.
          let fileStats: Stats | undefined
          try {
            fileStats = await stat(filePath)
          } catch (e: unknown) {
            if (!isENOENT(e)) throw e
          }

          if (!fileStats) {
            trackedFileBackups[trackingPath] = {
              backupFileName: null, // Use null to denote missing tracked file
              realParentDir: await resolveHistoryParent(filePath),
              version: nextVersion,
              backupTime: new Date(),
            }
            logEvent('tengu_file_history_backup_deleted_file', {
              version: nextVersion,
            })
            logForDebugging(
              `FileHistory: Missing tracked file: ${trackingPath}`,
            )
            return
          }

          // File exists - check if it needs to be backed up
          if (
            latestBackup &&
            latestBackup.backupFileName !== null &&
            !(await checkOriginFileChanged(
              filePath,
              latestBackup.backupFileName,
              fileStats,
            ))
          ) {
            // File hasn't been modified since the latest version, reuse it
            trackedFileBackups[trackingPath] = latestBackup
            return
          }

          // File is newer than the latest backup, create a new backup
          trackedFileBackups[trackingPath] = await createBackup(
            filePath,
            nextVersion,
          )
        } catch (error) {
          logError(error)
          logEvent('tengu_file_history_backup_file_failed', {})
        }
      }),
    )
  }

  // Phase 3: commit the new snapshot to state. Read state.trackedFiles FRESH
  // — if fileHistoryTrackEdit added a file during phase 2's async window, it
  // wrote the backup to state.snapshots[-1].trackedFileBackups. Inherit those
  // so the new snapshot covers every currently-tracked file.
  updateFileHistoryState((state: FileHistoryState) => {
    try {
      const lastSnapshot = state.snapshots.at(-1)
      if (lastSnapshot) {
        for (const trackingPath of state.trackedFiles) {
          if (trackingPath in trackedFileBackups) continue
          const inherited = lastSnapshot.trackedFileBackups[trackingPath]
          if (inherited) trackedFileBackups[trackingPath] = inherited
        }
      }
      const now = new Date()
      const newSnapshot: FileHistorySnapshot = {
        messageId,
        trackedFileBackups,
        timestamp: now,
      }

      const allSnapshots = [...state.snapshots, newSnapshot]
      const updatedState: FileHistoryState = {
        ...state,
        snapshots:
          allSnapshots.length > MAX_SNAPSHOTS
            ? allSnapshots.slice(-MAX_SNAPSHOTS)
            : allSnapshots,
        snapshotSequence: (state.snapshotSequence ?? 0) + 1,
      }
      maybeDumpStateForDebug(updatedState)

      void notifyVscodeSnapshotFilesUpdated(state, updatedState).catch(logError)

      // Record the file history snapshot to session storage for resume support
      void recordFileHistorySnapshot(
        messageId,
        newSnapshot,
        false, // isSnapshotUpdate
      ).catch(error => {
        logError(new Error(`FileHistory: Failed to record snapshot: ${error}`))
      })

      logForDebugging(
        `FileHistory: Added snapshot for ${messageId}, tracking ${state.trackedFiles.size} files`,
      )
      logEvent('tengu_file_history_snapshot_success', {
        trackedFilesCount: state.trackedFiles.size,
        snapshotCount: updatedState.snapshots.length,
      })

      return updatedState
    } catch (error) {
      logError(error)
      logEvent('tengu_file_history_snapshot_failed', {})
      return state
    }
  })
}

/**
 * Rewinds the file system to a previous snapshot.
 */
export async function fileHistoryRewind(
  updateFileHistoryState: (
    updater: (prev: FileHistoryState) => FileHistoryState,
  ) => void,
  messageId: UUID,
  reportSkipped?: (count: number) => void,
): Promise<string[]> {
  if (!fileHistoryEnabled()) {
    return []
  }

  // Rewind is a pure filesystem side-effect and does not mutate
  // FileHistoryState. Capture state with a no-op updater, then do IO async.
  let captured: FileHistoryState | undefined
  updateFileHistoryState(state => {
    captured = state
    return state
  })
  if (!captured) return []

  const targetSnapshot = captured.snapshots.findLast(
    snapshot => snapshot.messageId === messageId,
  )
  if (!targetSnapshot) {
    logError(new Error(`FileHistory: Snapshot for ${messageId} not found`))
    logEvent('tengu_file_history_rewind_failed', {
      trackedFilesCount: captured.trackedFiles.size,
      snapshotFound: false,
    })
    throw new Error('The selected snapshot was not found')
  }

  let rollbackSnapshot: Awaited<ReturnType<typeof captureRollbackSnapshot>> | undefined
  try {
    logForDebugging(
      `FileHistory: [Rewind] Rewinding to snapshot for ${messageId}`,
    )
    const skipped = new Set<string>()
    rollbackSnapshot = await captureRollbackSnapshot(captured, targetSnapshot, skipped)
    const filesChanged = await applySnapshot(captured, targetSnapshot, skipped)
    if (skipped.size) reportSkipped?.(skipped.size)

    logForDebugging(`FileHistory: [Rewind] Finished rewinding to ${messageId}`)
    logEvent('tengu_file_history_rewind_success', {
      trackedFilesCount: captured.trackedFiles.size,
      filesChangedCount: filesChanged.length,
    })
    return filesChanged
  } catch (error) {
    let rollbackError: unknown
    if (rollbackSnapshot) {
      try {
        await restoreRollbackSnapshot(rollbackSnapshot)
      } catch (restoreError) {
        rollbackError = restoreError
        logError(restoreError)
      }
    }
    logError(error)
    logEvent('tengu_file_history_rewind_failed', {
      trackedFilesCount: captured.trackedFiles.size,
      snapshotFound: true,
    })
    if (rollbackError) {
      throw new Error(
        `File rewind failed and the original files could not be fully restored: ${String(rollbackError)}`,
      )
    }
    throw error
  } finally {
    if (rollbackSnapshot) {
      await rm(rollbackSnapshot.directory, { recursive: true, force: true }).catch(
        logError,
      )
    }
  }
}

type RollbackFile = {
  realParentDir?: string
  filePath: string
  backupPath: string | null
  mode: number | null
}

type RollbackSnapshot = {
  directory: string
  files: RollbackFile[]
}

// Reconstruct missing directories from the nearest existing ancestor. A
// dangling symlink must not be mistaken for a directory we can recreate.
async function resolveHistoryParent(filePath: string): Promise<string> {
  const parent = dirname(filePath)
  let cursor = parent
  for (;;) {
    try {
      const resolved = await realpath(cursor)
      return join(resolved, relative(cursor, parent))
    } catch (error) {
      if (!isENOENT(error) || cursor === dirname(cursor)) throw error
      const entry = await lstat(cursor).catch(err => {
        if (!isENOENT(err)) throw err
        return undefined
      })
      if (entry) throw error
      cursor = dirname(cursor)
    }
  }
}

// Check the directory entry itself before copying, restoring or deleting.
async function canRewindPath(filePath: string, realParentDir?: string): Promise<boolean> {
  try {
    const entry = await lstat(filePath).catch(error => {
      if (!isENOENT(error)) throw error
      return undefined
    })
    if (entry && (!entry.isFile() || entry.nlink !== 1)) return false
    if (realParentDir === undefined) return true
    if (await resolveHistoryParent(filePath) !== realParentDir) return false
    return await stat(dirname(filePath)).then(s => s.isDirectory(), error => {
      if (!isENOENT(error)) throw error
      return true
    })
  } catch (error) {
    if (isENOENT(error)) return false
    if (['ENOTDIR', 'ELOOP'].includes(getErrnoCode(error) ?? '')) return false
    throw error
  }
}

async function captureRollbackSnapshot(
  state: FileHistoryState,
  target: FileHistorySnapshot,
  skipped: Set<string>,
): Promise<RollbackSnapshot> {
  const directory = await mkdtemp(join(tmpdir(), 'moss-file-rewind-'))
  const files: RollbackFile[] = []
  try {
    let index = 0
    for (const trackingPath of state.trackedFiles) {
      const filePath = maybeExpandFilePath(trackingPath)
      const backup = target.trackedFileBackups[trackingPath] ?? firstBackup(trackingPath, state)
      const realParentDir = backup?.realParentDir
      if (!(await canRewindPath(filePath, realParentDir))) {
        skipped.add(filePath)
        continue
      }
      const backupPath = join(directory, String(index++))
      try {
        const sourceStats = await stat(filePath)
        await copyFile(filePath, backupPath)
        await chmod(backupPath, sourceStats.mode)
        files.push({ filePath, backupPath, mode: sourceStats.mode, realParentDir })
      } catch (error) {
        if (!isENOENT(error)) throw error
        files.push({ filePath, backupPath: null, mode: null, realParentDir })
      }
    }
    return { directory, files }
  } catch (error) {
    await rm(directory, { recursive: true, force: true }).catch(logError)
    throw error
  }
}

async function restoreRollbackSnapshot(snapshot: RollbackSnapshot): Promise<void> {
  const failures: unknown[] = []
  for (const file of snapshot.files) {
    try {
      if (!(await canRewindPath(file.filePath, file.realParentDir))) {
        throw new Error('FileHistory: rollback target is no longer a regular file')
      }
      if (file.backupPath === null) {
        await unlink(file.filePath).catch((error: unknown) => {
          if (!isENOENT(error)) throw error
        })
        continue
      }
      await mkdir(dirname(file.filePath), { recursive: true })
      await copyFile(file.backupPath, file.filePath)
      if (file.mode !== null) await chmod(file.filePath, file.mode)
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, 'Unable to restore the pre-rewind files')
  }
}

export function fileHistoryCanRestore(
  state: FileHistoryState,
  messageId: UUID,
): boolean {
  if (!fileHistoryEnabled()) {
    return false
  }

  return state.snapshots.some(snapshot => snapshot.messageId === messageId)
}

/**
 * Computes diff stats for a file snapshot by counting the number of files that would be changed
 * if reverting to that snapshot.
 */
export async function fileHistoryGetDiffStats(
  state: FileHistoryState,
  messageId: UUID,
): Promise<DiffStats> {
  if (!fileHistoryEnabled()) {
    return undefined
  }

  const targetSnapshot = state.snapshots.findLast(
    snapshot => snapshot.messageId === messageId,
  )

  if (!targetSnapshot) {
    return undefined
  }

  const results = await Promise.all(
    Array.from(state.trackedFiles, async trackingPath => {
      try {
        const filePath = maybeExpandFilePath(trackingPath)
        const targetBackup = targetSnapshot.trackedFileBackups[trackingPath]

        const backupFileName: BackupFileName | undefined = targetBackup
          ? targetBackup.backupFileName
          : getBackupFileNameFirstVersion(trackingPath, state)

        if (backupFileName === undefined) {
          // Error resolving the backup, so don't touch the file
          logError(
            new Error('FileHistory: Error finding the backup file to apply'),
          )
          logEvent('tengu_file_history_rewind_restore_file_failed', {
            dryRun: true,
          })
          return null
        }

        const stats = await computeDiffStatsForFile(
          filePath,
          backupFileName === null ? undefined : backupFileName,
        )
        if (stats?.insertions || stats?.deletions) {
          return { filePath, stats }
        }
        if (backupFileName === null && (await pathExists(filePath))) {
          // Zero-byte file created after snapshot: counts as changed even
          // though diffLines reports 0/0.
          return { filePath, stats }
        }
        return null
      } catch (error) {
        logError(error)
        logEvent('tengu_file_history_rewind_restore_file_failed', {
          dryRun: true,
        })
        return null
      }
    }),
  )

  const filesChanged: string[] = []
  let insertions = 0
  let deletions = 0
  for (const r of results) {
    if (!r) continue
    filesChanged.push(r.filePath)
    insertions += r.stats?.insertions || 0
    deletions += r.stats?.deletions || 0
  }
  return { filesChanged, insertions, deletions }
}

/**
 * Lightweight boolean-only check: would rewinding to this message change any
 * file on disk? Uses the same stat/content comparison as the non-dry-run path
 * of applySnapshot (checkOriginFileChanged) instead of computeDiffStatsForFile,
 * so it never calls diffLines. Early-exits on the first changed file. Use when
 * the caller only needs a yes/no answer; fileHistoryGetDiffStats remains for
 * callers that display insertions/deletions.
 */
export async function fileHistoryHasAnyChanges(
  state: FileHistoryState,
  messageId: UUID,
): Promise<boolean> {
  if (!fileHistoryEnabled()) {
    return false
  }

  const targetSnapshot = state.snapshots.findLast(
    snapshot => snapshot.messageId === messageId,
  )
  if (!targetSnapshot) {
    return false
  }

  for (const trackingPath of state.trackedFiles) {
    try {
      const filePath = maybeExpandFilePath(trackingPath)
      const targetBackup = targetSnapshot.trackedFileBackups[trackingPath]
      const backupFileName: BackupFileName | undefined = targetBackup
        ? targetBackup.backupFileName
        : getBackupFileNameFirstVersion(trackingPath, state)

      if (backupFileName === undefined) {
        continue
      }
      if (backupFileName === null) {
        // Backup says file did not exist; probe via stat (operate-then-catch).
        if (await pathExists(filePath)) return true
        continue
      }
      if (await checkOriginFileChanged(filePath, backupFileName)) return true
    } catch (error) {
      logError(error)
    }
  }
  return false
}

/**
 * Applies the given file snapshot state to the tracked files (writes/deletes
 * on disk), returning the list of changed file paths. Async IO only.
 */
async function applySnapshot(
  state: FileHistoryState,
  targetSnapshot: FileHistorySnapshot,
  skipped: Set<string>,
): Promise<string[]> {
  const filesChanged: string[] = []
  for (const trackingPath of state.trackedFiles) {
    try {
      const filePath = maybeExpandFilePath(trackingPath)
      const targetBackup = targetSnapshot.trackedFileBackups[trackingPath] ?? firstBackup(trackingPath, state)
      const realParentDir = targetBackup?.realParentDir
      if (skipped.has(filePath) || !(await canRewindPath(filePath, realParentDir))) {
        skipped.add(filePath)
        continue
      }

      const backupFileName = targetBackup?.backupFileName
      if (backupFileName === undefined) {
        // Error resolving the backup, so don't touch the file
        logError(
          new Error('FileHistory: Error finding the backup file to apply'),
        )
        logEvent('tengu_file_history_rewind_restore_file_failed', {
          dryRun: false,
        })
        continue
      }

      if (backupFileName === null) {
        // File did not exist at the target version; delete it if present.
        try {
          await unlink(filePath)
          logForDebugging(`FileHistory: [Rewind] Deleted ${filePath}`)
          filesChanged.push(filePath)
        } catch (e: unknown) {
          if (!isENOENT(e)) throw e
          // Already absent; nothing to do.
        }
        continue
      }

      // File should exist at a specific version. Restore only if it differs.
      if (await checkOriginFileChanged(filePath, backupFileName)) {
        if (!(await restoreBackup(filePath, backupFileName, realParentDir))) {
          skipped.add(filePath)
          continue
        }
        logForDebugging(
          `FileHistory: [Rewind] Restored ${filePath} from ${backupFileName}`,
        )
        filesChanged.push(filePath)
      } else if (await isPathGone(filePath)) {
        const backupPath = await resolveStoredBackupPath(backupFileName)
        if (!(await pathExists(backupPath))) {
          throw new Error(`File history backup not found: ${backupPath}`)
        }
      }
    } catch (error) {
      logError(error)
      logEvent('tengu_file_history_rewind_restore_file_failed', {
        dryRun: false,
      })
      throw error
    }
  }
  return filesChanged
}

async function isPathGone(filePath: string): Promise<boolean> {
  try {
    await lstat(filePath)
    return false
  } catch (error) {
    return isENOENT(error) || getErrnoCode(error) === 'ENOTDIR'
  }
}

/**
 * Checks if the original file has been changed compared to the backup file.
 * Optionally reuses a pre-fetched stat for the original file (when the caller
 * already stat'd it to check existence, we avoid a second syscall).
 *
 * Exported for testing.
 */
export async function checkOriginFileChanged(
  originalFile: string,
  backupFileName: string,
  originalStatsHint?: Stats,
): Promise<boolean> {
  const backupPath = await resolveStoredBackupPath(backupFileName)

  let originalStats: Stats | null = originalStatsHint ?? null
  if (!originalStats) {
    try {
      originalStats = await stat(originalFile)
    } catch (e: unknown) {
      if (!isENOENT(e)) return true
    }
  }
  let backupStats: Stats | null = null
  try {
    backupStats = await stat(backupPath)
  } catch (e: unknown) {
    if (!isENOENT(e)) return true
  }

  return compareStatsAndContent(originalStats, backupStats, async () => {
    try {
      const [originalContent, backupContent] = await Promise.all([
        readFile(originalFile, 'utf-8'),
        readFile(backupPath, 'utf-8'),
      ])
      return originalContent !== backupContent
    } catch {
      // File deleted between stat and read -> treat as changed.
      return true
    }
  })
}

/**
 * Shared stat/content comparison logic for sync and async change checks.
 * Returns true if the file has changed relative to the backup.
 */
function compareStatsAndContent<T extends boolean | Promise<boolean>>(
  originalStats: Stats | null,
  backupStats: Stats | null,
  compareContent: () => T,
): T | boolean {
  // One exists, one missing -> changed
  if ((originalStats === null) !== (backupStats === null)) {
    return true
  }
  // Both missing -> no change
  if (originalStats === null || backupStats === null) {
    return false
  }

  // Check file stats like permission and file size
  if (
    originalStats.mode !== backupStats.mode ||
    originalStats.size !== backupStats.size
  ) {
    return true
  }

  // This is an optimization that depends on the correct setting of the modified
  // time. If the original file's modified time was before the backup time, then
  // we can skip the file content comparison.
  if (originalStats.mtimeMs < backupStats.mtimeMs) {
    return false
  }

  // Use the more expensive file content comparison. The callback handles its
  // own read errors — a try/catch here is dead for async callbacks anyway.
  return compareContent()
}

/**
 * Computes the number of lines changed in the diff.
 */
async function computeDiffStatsForFile(
  originalFile: string,
  backupFileName?: string,
): Promise<DiffStats> {
  const filesChanged: string[] = []
  let insertions = 0
  let deletions = 0
  try {
    const backupPath = backupFileName
      ? await resolveStoredBackupPath(backupFileName)
      : undefined

    const [originalContent, backupContent] = await Promise.all([
      readFileAsyncOrNull(originalFile),
      backupPath ? readFileAsyncOrNull(backupPath) : null,
    ])

    if (originalContent === null && backupContent === null) {
      return {
        filesChanged,
        insertions,
        deletions,
      }
    }

    filesChanged.push(originalFile)

    // Compute the diff
    const changes = diffLines(originalContent ?? '', backupContent ?? '')
    changes.forEach(c => {
      if (c.added) {
        insertions += c.count || 0
      }
      if (c.removed) {
        deletions += c.count || 0
      }
    })
  } catch (error) {
    logError(new Error(`FileHistory: Error generating diffStats: ${error}`))
  }

  return {
    filesChanged,
    insertions,
    deletions,
  }
}

function getBackupFileName(filePath: string, version: number): string {
  const fileNameHash = createHash('sha256')
    .update(filePath)
    .digest('hex')
    .slice(0, 16)
  return `${fileNameHash}@v${version}`
}

function resolveBackupPath(
  backupFileName: string,
  sessionId: string = getSessionId(),
  engineDir = getSessionEngineDir(),
): string {
  return join(engineDir ?? getMossConfigHomeDir(), 'file-history', sessionId, backupFileName)
}

const backupNamePattern = /^[0-9a-f]{16}(?:[0-9a-f]{48})?@v\d+$/

async function resolveStoredBackupPath(
  backupFileName: string,
  sessionId: string = getSessionId(),
  sourceDir = getSessionEngineDir(),
): Promise<string> {
  const scoped = resolveBackupPath(backupFileName, sessionId, sourceDir)
  // Desktop supplies its storage directory explicitly. CLI resume also sets
  // an engine directory for its transcript, while earlier backups live in
  // the config directory under the same session ID.
  if (!sourceDir || getSessionEngineDirContext() != null) return scoped
  if (!validateUuid(sessionId) || !backupNamePattern.test(backupFileName)) return scoped
  try {
    await stat(scoped)
    return scoped
  } catch (error) {
    if (!isENOENT(error)) throw error
    return resolveBackupPath(backupFileName, sessionId, null)
  }
}

/**
 * Creates a backup of the file at filePath. If the file does not exist
 * (ENOENT), records a null backup (file-did-not-exist marker). All IO is
 * async. Lazy mkdir: tries copyFile first, creates the directory on ENOENT.
 */
async function createBackup(
  filePath: string | null,
  version: number,
  pendingPath?: string,
): Promise<FileHistoryBackup> {
  if (filePath === null) {
    return { backupFileName: null, version, backupTime: new Date() }
  }

  const backupFileName = getBackupFileName(filePath, version)
  const realParentDir = await resolveHistoryParent(filePath)
  const backupPath = pendingPath ?? resolveBackupPath(backupFileName)

  // Stat first: if the source is missing, record a null backup and skip the
  // copy. Separates "source missing" from "backup dir missing" cleanly —
  // sharing a catch for both meant a file deleted between copyFile-success
  // and stat would leave an orphaned backup with a null state record.
  let srcStats: Stats
  try {
    srcStats = await stat(filePath)
  } catch (e: unknown) {
    if (isENOENT(e)) {
      return { backupFileName: null, version, backupTime: new Date(), realParentDir }
    }
    throw e
  }

  if (!srcStats.isFile()) {
    throw new Error('FileHistory: tracked path is not a regular file')
  }

  // copyFile preserves content and avoids reading the whole file into the JS
  // heap (which the previous readFileSync+writeFileSync pipeline did, OOMing
  // on large tracked files). Lazy mkdir: 99% of calls hit the fast path
  // (directory already exists); on ENOENT, mkdir then retry.
  try {
    await copyFile(filePath, backupPath)
  } catch (e: unknown) {
    if (!isENOENT(e)) throw e
    await mkdir(dirname(backupPath), { recursive: true })
    await copyFile(filePath, backupPath)
  }

  // Preserve file permissions on the backup.
  await chmod(backupPath, srcStats.mode)

  logEvent('tengu_file_history_backup_file_created', {
    version: version,
    fileSize: srcStats.size,
  })

  return {
    backupFileName,
    realParentDir,
    version,
    backupTime: new Date(),
  }
}

/**
 * Restores a file from its backup path with proper directory creation and permissions.
 * Lazy mkdir: tries copyFile first, creates the directory on ENOENT.
 */
async function restoreBackup(
  filePath: string,
  backupFileName: string,
  realParentDir?: string,
): Promise<boolean> {
  const backupPath = await resolveStoredBackupPath(backupFileName)

  // Stat first: if the backup is missing, log and bail before attempting
  // the copy. Separates "backup missing" from "destination dir missing".
  let backupStats: Stats
  try {
    backupStats = await stat(backupPath)
  } catch (e: unknown) {
    if (isENOENT(e)) {
      logEvent('tengu_file_history_rewind_restore_file_failed', {})
      logError(
        new Error(`FileHistory: [Rewind] Backup file not found: ${backupPath}`),
      )
      throw new Error(`File history backup not found: ${backupPath}`)
    }
    throw e
  }

  // Lazy mkdir: 99% of calls hit the fast path (destination dir exists).
  if (!(await canRewindPath(filePath, realParentDir))) return false
  try {
    await copyFile(backupPath, filePath)
  } catch (e: unknown) {
    if (!isENOENT(e)) throw e
    await mkdir(dirname(filePath), { recursive: true })
    if (!(await canRewindPath(filePath, realParentDir))) return false
    await copyFile(backupPath, filePath)
  }

  // Restore the file permissions
  await chmod(filePath, backupStats.mode)
  return true
}

/**
 * Gets the first (earliest) backup version for a file, used when rewinding
 * to a target backup point where the file has not been tracked yet.
 *
 * @returns The backup file name for the first version, or null if the file
 * did not exist in the first version, or undefined if we cannot find a
 * first version at all
 */
function getBackupFileNameFirstVersion(
  trackingPath: string,
  state: FileHistoryState,
): BackupFileName | undefined {
  return firstBackup(trackingPath, state)?.backupFileName
}

function firstBackup(trackingPath: string, state: FileHistoryState): FileHistoryBackup | undefined {
  for (const snapshot of state.snapshots) {
    const backup = snapshot.trackedFileBackups[trackingPath]
    if (backup !== undefined && backup.version === 1) {
      return backup
    }
  }

  // The undefined means there was an error resolving the first version.
  return undefined
}

/**
 * Use the relative path as the key to reduce session storage space for tracking.
 */
function maybeShortenFilePath(filePath: string): string {
  if (!isAbsolute(filePath)) {
    return filePath
  }
  const cwd = getOriginalCwd()
  if (filePath.startsWith(cwd)) {
    return relative(cwd, filePath)
  }
  return filePath
}

function maybeExpandFilePath(filePath: string): string {
  if (isAbsolute(filePath)) {
    return filePath
  }
  return join(getOriginalCwd(), filePath)
}

/**
 * Restores file history snapshot state for a given log option.
 */
export function fileHistoryRestoreStateFromLog(
  fileHistorySnapshots: FileHistorySnapshot[],
  onUpdateState: (newState: FileHistoryState) => void,
): void {
  if (!fileHistoryEnabled()) {
    return
  }
  // Make a copy of the snapshots as we migrate from absolute path to
  // shortened relative tracking path.
  const snapshots: FileHistorySnapshot[] = []
  // Rebuild the tracked files from the snapshots
  const trackedFiles = new Set<string>()
  for (const snapshot of fileHistorySnapshots) {
    const trackedFileBackups: Record<string, FileHistoryBackup> = {}
    for (const [path, backup] of Object.entries(snapshot.trackedFileBackups)) {
      const trackingPath = maybeShortenFilePath(path)
      trackedFiles.add(trackingPath)
      trackedFileBackups[trackingPath] = backup
    }
    snapshots.push({
      ...snapshot,
      trackedFileBackups: trackedFileBackups,
    })
  }
  onUpdateState({
    snapshots: snapshots,
    trackedFiles: trackedFiles,
    snapshotSequence: snapshots.length,
  })
}

const retryableBackupRename = new Set(['EPERM', 'EBUSY', 'EACCES'])
const backupRenameDelays = [100, 200, 400, 800]

async function publishBackup(temp: string, destination: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(temp, destination)
      return
    } catch (error) {
      const code = getErrnoCode(error)
      if (code === 'EEXIST') return
      const wait = backupRenameDelays[attempt]
      if (wait === undefined || !code || !retryableBackupRename.has(code)) throw error
      await delay(wait)
    }
  }
}

async function migrateBackup(source: string, destination: string): Promise<void> {
  const original = await lstat(source)
  if (!original.isFile()) throw new Error('FileHistory: backup source is not a regular file')
  try {
    await link(source, destination)
    return
  } catch (error) {
    if (getErrnoCode(error) === 'EEXIST') return
    if (isENOENT(error)) throw error
  }

  // Rewind can see the destination immediately. Only publish a complete copy.
  const temp = destination + '.' + randomUUID() + '.tmp'
  try {
    await copyFile(source, temp, constants.COPYFILE_EXCL)
    if ((await lstat(temp)).size !== original.size) {
      throw new Error('FileHistory: backup copy is incomplete')
    }
    await lutimes(temp, original.atime, original.mtime)
    await publishBackup(temp, destination)
  } finally {
    await unlink(temp).catch(() => {})
  }
}

/**
 * Copy file history snapshots for a given log option.
 */
export async function copyFileHistoryForResume(log: LogOption): Promise<void> {
  if (!fileHistoryEnabled()) {
    return
  }

  const fileHistorySnapshots = log.fileHistorySnapshots
  if (!fileHistorySnapshots || log.messages.length === 0) {
    return
  }
  const lastMessage = log.messages[log.messages.length - 1]
  const previousSessionId = lastMessage?.sessionId
  if (!previousSessionId || !validateUuid(previousSessionId)) {
    logError(
      new Error(
        `FileHistory: Failed to copy backups on restore (invalid previous session id)`,
      ),
    )
    return
  }

  const sessionId = getSessionId()
  if (!validateUuid(sessionId)) return
  if (previousSessionId === sessionId) {
    logForDebugging(
      `FileHistory: No need to copy file history for resuming with same session id: ${sessionId}`,
    )
    return
  }

  try {
    const sourceDir = getSessionEngineDirContext() ??
      (log.fullPath ? dirname(log.fullPath) : getSessionEngineDir())
    // Backups are scoped to the current session runtime; the global path is
    // retained only for non-desktop CLI sessions without a session engine.
    // Create it once upfront instead of once per backup file
    const newBackupDir = dirname(resolveBackupPath('__directory_probe__', sessionId))
    await mkdir(newBackupDir, { recursive: true })

    const snapshots = fileHistorySnapshots.flatMap(snapshot => {
      const backups = snapshot?.trackedFileBackups
      if (!backups || typeof backups !== 'object') return []
      const entries = Object.values(backups)
      if (entries.some(entry => !entry || typeof entry !== 'object')) return []
      const names = entries.map(entry => entry.backupFileName).filter(name => name !== null)
      return [{ snapshot, names }]
    })
    const names = new Set(snapshots.flatMap(item => item.names))
    const migrated = new Set<string>()
    await pMap(names, async name => {
      try {
        if (typeof name !== 'string' || !backupNamePattern.test(name)) {
          throw new Error('Invalid file history backup name')
        }
        const source = await resolveStoredBackupPath(name, previousSessionId, sourceDir)
        await migrateBackup(source, join(newBackupDir, name))
        migrated.add(name)
      } catch (error) {
        logForDebugging(`FileHistory: failed to migrate backup ${name}: ${error}`, { level: 'error' })
      }
    }, { concurrency: 16 })

    let failedSnapshots = 0
    for (const { snapshot, names } of snapshots) {
      if (!names.every(name => migrated.has(name))) {
        failedSnapshots++
        continue
      }
      void recordFileHistorySnapshot(snapshot.messageId, snapshot, false).catch(() => {
        logError(new Error('FileHistory: Failed to record copy backup snapshot'))
      })
    }

    if (failedSnapshots > 0) {
      logEvent('tengu_file_history_resume_copy_failed', {
        numSnapshots: fileHistorySnapshots.length,
        failedSnapshots,
      })
    }
  } catch (error) {
    logError(error)
  }
}

/**
 * Notifies VSCode about files that have changed between snapshots.
 * Compares the previous snapshot with the new snapshot and sends file_updated
 * notifications for any files whose content has changed.
 * Fire-and-forget (void-dispatched from fileHistoryMakeSnapshot).
 */
async function notifyVscodeSnapshotFilesUpdated(
  oldState: FileHistoryState,
  newState: FileHistoryState,
): Promise<void> {
  const oldSnapshot = oldState.snapshots.at(-1)
  const newSnapshot = newState.snapshots.at(-1)

  if (!newSnapshot) {
    return
  }

  for (const trackingPath of newState.trackedFiles) {
    const filePath = maybeExpandFilePath(trackingPath)
    const oldBackup = oldSnapshot?.trackedFileBackups[trackingPath]
    const newBackup = newSnapshot.trackedFileBackups[trackingPath]

    // Skip if both backups reference the same version (no change)
    if (
      oldBackup?.backupFileName === newBackup?.backupFileName &&
      oldBackup?.version === newBackup?.version
    ) {
      continue
    }

    // Get old content from the previous backup
    let oldContent: string | null = null
    if (oldBackup?.backupFileName) {
      const backupPath = await resolveStoredBackupPath(oldBackup.backupFileName)
      oldContent = await readFileAsyncOrNull(backupPath)
    }

    // Get new content from the new backup or current file
    let newContent: string | null = null
    if (newBackup?.backupFileName) {
      const backupPath = await resolveStoredBackupPath(newBackup.backupFileName)
      newContent = await readFileAsyncOrNull(backupPath)
    }
    // If newBackup?.backupFileName === null, the file was deleted; newContent stays null.

    // Only notify if content actually changed
    if (oldContent !== newContent) {
      notifyVscodeFileUpdated(filePath, oldContent, newContent)
    }
  }
}

/** Async read that swallows all errors and returns null (best-effort). */
async function readFileAsyncOrNull(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf-8')
  } catch {
    return null
  }
}

const ENABLE_DUMP_STATE = false
function maybeDumpStateForDebug(state: FileHistoryState): void {
  if (ENABLE_DUMP_STATE) {
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.error(inspect(state, false, 5))
  }
}
