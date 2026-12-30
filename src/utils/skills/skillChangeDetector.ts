import chokidar, { type FSWatcher } from 'chokidar'
import { AsyncResource } from 'node:async_hooks'
import * as platformPath from 'path'
import { getAdditionalDirectoriesForMossMd } from '../../bootstrap/state.js'
import {
  clearCommandMemoizationCaches,
  clearCommandsCache,
  invalidateProjectCommands,
} from '../../commands.js'
import {
  type AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
  logEvent,
} from '../../services/analytics/index.js'
import {
  clearSkillCaches,
  getSkillsPath,
  managedSkillSources,
  onDynamicSkillsLoaded,
} from '../../skills/loadSkillsDir.js'
import { registerCleanup } from '../cleanupRegistry.js'
import { logForDebugging } from '../debug.js'
import { getFsImplementation } from '../fsOperations.js'
import { executeConfigChangeHooks, hasBlockingResult } from '../hooks.js'
import { getProjectDirsUpToHome } from '../markdownConfigLoader.js'
import { isSettingSourceEnabled } from '../settings/constants.js'
import { createSignal } from '../signal.js'
import {
  MOSS_SKILLS_DIR,
} from './localSkillDirectories.js'

/**
 * Time in milliseconds to wait for file writes to stabilize before processing.
 */
const FILE_STABILITY_THRESHOLD_MS = 1000

/**
 * Polling interval in milliseconds for checking file stability.
 */
const FILE_STABILITY_POLL_INTERVAL_MS = 500

/**
 * Time in milliseconds to debounce rapid skill change events into a single
 * reload. Prevents cascading reloads when many skill files change at once
 * (e.g. during bulk sync or when another session modifies skill directories).
 * Without this, each file change triggers a full clearSkillCaches() +
 * clearCommandsCache() + listener notification cycle, which can deadlock the
 * event loop when dozens of events fire in rapid succession.
 */
const RELOAD_DEBOUNCE_MS = 300

/**
 * Polling interval for chokidar when usePolling is enabled.
 * Skill files change rarely (manual edits, git operations), so a 2s interval
 * trades negligible latency for far fewer stat() calls than the default 100ms.
 */
const POLLING_INTERVAL_MS = 2000

/**
 * Bun's native fs.watch() has a PathWatcherManager deadlock (oven-sh/bun#27469,
 * #26385): closing a watcher on the main thread while the File Watcher thread
 * is delivering events can hang both threads in __ulock_wait2 forever. Chokidar
 * with depth: 2 on large skill trees (hundreds of subdirs) triggers this
 * reliably when a git operation touches many directories at once — chokidar
 * internally closes/reopens per-directory FSWatchers as dirs are added/removed.
 *
 * Workaround: use stat() polling under Bun. No FSWatcher = no deadlock.
 * The fix is pending upstream; remove this once the Bun PR lands.
 */
// Native Windows directory handles can block moving a watched skills tree.
const USE_POLLING = typeof Bun !== 'undefined' || process.platform === 'win32'

let watcher: FSWatcher | null = null
let reloadTimer: ReturnType<typeof setTimeout> | null = null
const pendingChangedPaths = new Set<string>()
let initialized = false
let disposed = false
let dynamicSkillsCallbackRegistered = false
let unregisterCleanup: (() => void) | null = null
const skillsChanged = createSignal()

// Test overrides for timing constants
let testOverrides: {
  stabilityThreshold?: number
  pollInterval?: number
  reloadDebounce?: number
  /** Chokidar fs.stat polling interval when USE_POLLING is active. */
  chokidarInterval?: number
} | null = null

/**
 * Initialize file watching for skill directories
 */
export async function initialize(): Promise<void> {
  if (initialized || disposed) return
  initialized = true

  // Register callback for when dynamic skills are loaded (only once)
  if (!dynamicSkillsCallbackRegistered) {
    dynamicSkillsCallbackRegistered = true
    onDynamicSkillsLoaded(() => {
      // Clear memoization caches so new skills are picked up
      // Note: we use clearCommandMemoizationCaches (not clearCommandsCache)
      // because clearCommandsCache would call clearSkillCaches which
      // wipes out the dynamic skills we just loaded
      clearCommandMemoizationCaches()
      // Notify listeners that skills changed
      skillsChanged.emit()
    })
  }

  const paths = await getWatchablePaths()
  if (paths.length === 0) return

  logForDebugging(
    `Watching for changes in skill/command directories: ${paths.join(', ')}...`,
  )

  watcher = watchSkillDirectories(paths)
  watcher.on('add', handleChange)
  watcher.on('change', handleChange)
  watcher.on('unlink', handleChange)

  unregisterCleanup = registerCleanup(async () => {
    await dispose()
  })
}

export function watchSkillDirectories(
  paths: string[],
  timing = testOverrides,
): FSWatcher {
  // Watch the parent so moving a root away and back does not lose its watcher.
  const parents = new Set(paths.map(path => platformPath.dirname(path)))
  return chokidar.watch([...parents], {
    persistent: true,
    ignoreInitial: true,
    depth: 3, // parent/skills/skill-name/SKILL.md
    awaitWriteFinish: {
      stabilityThreshold:
        timing?.stabilityThreshold ?? FILE_STABILITY_THRESHOLD_MS,
      pollInterval:
        timing?.pollInterval ?? FILE_STABILITY_POLL_INTERVAL_MS,
    },
    // Ignore special file types (sockets, FIFOs, devices) - they cannot be watched
    // and will error with EOPNOTSUPP on macOS. Only allow regular files and directories.
    ignored: (candidate, stats) => {
      if (stats && !stats.isFile() && !stats.isDirectory()) return true
      // Chokidar passes forward slashes to its filters even on Windows.
      const path = platformPath.normalize(candidate)
      if (parents.has(path)) return false
      return !paths.some(root => {
        if (path === root) return true
        if (!path.startsWith(root + platformPath.sep)) return false
        const parts = path.slice(root.length + 1).split(platformPath.sep)
        if (parts[0] === '.trash' && platformPath.basename(root) === 'skills') return false
        // Only skip Git metadata inside this root, not an ancestor worktree.
        return !parts.includes('.git')
      })
    },
    ignorePermissionErrors: true,
    usePolling: USE_POLLING,
    interval: timing?.chokidarInterval ?? POLLING_INTERVAL_MS,
    atomic: true,
  })
}

// Embedded sessions share a process, but each has its own project and hook context.
export function watchProjectSkills(
  cwd: string,
  signal: AbortSignal,
  onReload: () => void | Promise<void>,
  timing = testOverrides,
): FSWatcher | undefined {
  if (signal.aborted || managedSkillSources() || !isSettingSourceEnabled('projectSettings')) return
  const roots = [
    ...getProjectDirsUpToHome('skills', cwd),
    ...getProjectDirsUpToHome('commands', cwd),
  ]
  if (!roots.length) return
  const localWatcher = watchSkillDirectories(roots, timing)
  let timer: ReturnType<typeof setTimeout> | undefined
  const reload = async (path: string) => {
    const results = await executeConfigChangeHooks('skills', path)
    if (signal.aborted || hasBlockingResult(results)) return
    invalidateProjectCommands(cwd)
    await onReload()
  }
  const schedule = AsyncResource.bind((path: string) => {
    if (signal.aborted) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      void reload(path).catch(error => logForDebugging(`Skill reload failed: ${error}`))
    }, timing?.reloadDebounce ?? RELOAD_DEBOUNCE_MS)
  })
  localWatcher.on('add', schedule).on('change', schedule).on('unlink', schedule)
  localWatcher.on('error', error => logForDebugging(`Skill watcher failed: ${error}`))
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    void localWatcher.close()
  }, { once: true })
  return localWatcher
}

/**
 * Clean up file watcher
 */
export function dispose(): Promise<void> {
  disposed = true
  if (unregisterCleanup) {
    unregisterCleanup()
    unregisterCleanup = null
  }
  let closePromise: Promise<void> = Promise.resolve()
  if (watcher) {
    closePromise = watcher.close()
    watcher = null
  }
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  pendingChangedPaths.clear()
  skillsChanged.clear()
  return closePromise
}

/**
 * Subscribe to skill changes
 */
export const subscribe = skillsChanged.subscribe

async function getWatchablePaths(): Promise<string[]> {
  const fs = getFsImplementation()
  const paths: string[] = []
  const seenPaths = new Set<string>()

  async function addWatchablePath(inputPath: string | undefined): Promise<void> {
    if (!inputPath) return
    const absolutePath = platformPath.resolve(inputPath)
    if (seenPaths.has(absolutePath)) return
    try {
      await fs.stat(absolutePath)
      seenPaths.add(absolutePath)
      paths.push(absolutePath)
    } catch {
      // Path doesn't exist, skip it
    }
  }

  // User skills directory (~/.moss/skills)
  await addWatchablePath(getSkillsPath('userSettings', 'skills'))
  await addWatchablePath(MOSS_SKILLS_DIR)

  // User commands directory (~/.moss/commands)
  await addWatchablePath(getSkillsPath('userSettings', 'commands'))

  // Project skills directory (.moss/skills)
  await addWatchablePath(getSkillsPath('projectSettings', 'skills'))

  // Project commands directory (.moss/commands)
  await addWatchablePath(getSkillsPath('projectSettings', 'commands'))

  // Additional directories (--add-dir) skills
  for (const dir of getAdditionalDirectoriesForMossMd()) {
    await addWatchablePath(platformPath.join(dir, '.moss', 'skills'))
  }

  return paths
}

function handleChange(path: string): void {
  logForDebugging(`Detected skill change: ${path}`)
  logEvent('tengu_skill_file_changed', {
    source:
      'chokidar' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
  })

  scheduleReload(path)
}

/**
 * Debounce rapid skill changes into a single reload. When many skill files
 * change at once (e.g. bulk sync touches files and a new session
 * touches skill directories), each file fires its own chokidar event. Without
 * debouncing, each event triggers clearSkillCaches() + clearCommandsCache() +
 * listener notification — 30 events means 30 full reload cycles, which can
 * deadlock the Bun event loop via rapid FSWatcher watch/unwatch churn.
 */
function scheduleReload(changedPath: string): void {
  pendingChangedPaths.add(changedPath)
  if (reloadTimer) clearTimeout(reloadTimer)
  reloadTimer = setTimeout(async () => {
    reloadTimer = null
    const paths = [...pendingChangedPaths]
    pendingChangedPaths.clear()
    // Fire ConfigChange hook once for the batch — the hook query is always
    // 'skills' so firing per-path (which can be hundreds during a git
    // operation) just spams the hook matcher with identical queries. Pass the
    // first path as a representative; hooks can inspect all paths via the
    // skills directory if they need the full set.
    const results = await executeConfigChangeHooks('skills', paths[0]!)
    if (hasBlockingResult(results)) {
      logForDebugging(
        `ConfigChange hook blocked skill reload (${paths.length} paths)`,
      )
      return
    }
    clearSkillCaches()
    clearCommandsCache()
    skillsChanged.emit()
  }, testOverrides?.reloadDebounce ?? RELOAD_DEBOUNCE_MS)
}

/**
 * Reset internal state for testing purposes only.
 */
export async function resetForTesting(overrides?: {
  stabilityThreshold?: number
  pollInterval?: number
  reloadDebounce?: number
  chokidarInterval?: number
}): Promise<void> {
  // Clean up existing watcher if present to avoid resource leaks
  if (watcher) {
    await watcher.close()
    watcher = null
  }
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  pendingChangedPaths.clear()
  skillsChanged.clear()
  initialized = false
  disposed = false
  testOverrides = overrides ?? null
}

export const skillChangeDetector = {
  initialize,
  dispose,
  subscribe,
  resetForTesting,
}
