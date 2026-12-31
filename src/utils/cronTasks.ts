// Scheduled prompts. Desktop uses <MOSS_CONFIG_DIR>/cron_tasks.json as its
// authoritative store. CLI uses <project>/.moss/scheduled_tasks.json for durable
// tasks and the private app inventory for resumable session tasks.
//
// Tasks come in two flavors:
//   - One-shot (recurring: false/undefined) — fire once, then auto-delete.
//   - Recurring (recurring: true) — fire on schedule, reschedule from now,
//     persist until explicitly deleted via CronDelete or auto-expire after
//     a configurable limit (DEFAULT_CRON_JITTER_CONFIG.recurringMaxAgeMs).
//
// File format:
//   { "tasks": [{ id, cron, prompt, createdAt, recurring? }] }
//
// CLI also mirrors tasks to the global file for app access.

import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import { mkdir, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import {
  addSessionCronTask,
  getProjectRoot,
  getSessionCronTasks,
  getSessionId,
  isSessionPersistenceDisabled,
  removeSessionCronTasks,
  setScheduledTasksEnabled,
} from '../bootstrap/state.js'
import { computeNextCronRun, parseCronExpression } from './cron.js'
import { logForDebugging } from './debug.js'
import { isENOENT, isFsInaccessible } from './errors.js'
import { getMossConfigHomeDir } from './envUtils.js'
import { getFsImplementation } from './fsOperations.js'
import { isProcessRunning } from './genericProcessUtils.js'
import { safeParseJSON } from './json.js'
import { logError } from './log.js'
import { jsonStringify } from './slowOperations.js'
import { getSessionRuntimeContext, getTaskScopeContext } from './sessionIdContext.js'
import { readCronTaskStore, readScheduledCronTasks, updateCronTaskStore, updateScheduledCronTasks } from '../../shared/cron-task-store.mjs'

export function getDesktopCronHostId(): string | undefined {
  const runtime = getSessionRuntimeContext()
  return runtime?.executionEnvironment === 'desktop' ? runtime.desktopCronHostId : undefined
}

export type CronTask = {
  id: string
  /** 5-field cron string (local time) — validated on write, re-validated on read. */
  cron: string
  /** Prompt to enqueue when the task fires. */
  prompt: string
  /** Epoch ms when the task was created. Anchor for missed-task detection. */
  createdAt: number
  /**
   * Epoch ms of the most recent fire. Written back by the scheduler after
   * each recurring fire so next-fire computation survives process restarts.
   * The scheduler anchors first-sight from `lastFiredAt ?? createdAt` — a
   * never-fired task uses createdAt (correct for pinned crons like
   * `30 14 27 2 *` whose next-from-now is next year); a fired-before task
   * reconstructs the same `nextFireAt` the prior process had in memory.
   * Desktop also records one-shot starts; it deletes them only on success.
   */
  lastFiredAt?: number
  /** When true, the task reschedules after firing instead of being deleted. */
  recurring?: boolean
  /**
   * Desktop always persists tasks, including legacy calls passing false.
   * CLI uses it at runtime only; project-file tasks are implicitly durable.
   */
  durable?: boolean
  plugin?: string
  ownerSessionId?: string
  desktopHostId?: string
  enabled?: boolean
  status?: string
  lastError?: string | null
  timezone?: string
  nextRunAt?: number | null
  /** Desktop: no new execution may start at or after this absolute deadline. */
  expiresAt?: number
  /**
   * Identifies the creating teammate. CLI routes fires to that teammate's
   * queue; desktop runs tasks in a separate execution conversation.
   */
  agentId?: string
}

type CronFile = { tasks: CronTask[] }

const CRON_FILE_REL = join('.moss', 'scheduled_tasks.json')

/**
 * Path to the cron file. `dir` defaults to getProjectRoot() — pass it
 * explicitly from contexts that don't run through main.tsx (e.g. the Agent
 * SDK daemon, which has no bootstrap state).
 */
export function getCronFilePath(dir?: string): string {
  if (dir === undefined && getDesktopCronHostId()) return getGlobalCronFilePath()
  return join(dir ?? getProjectRoot(), CRON_FILE_REL)
}

/**
 * Read and parse .moss/scheduled_tasks.json. Returns an empty task list if the file
 * is missing, empty, or malformed. Tasks with invalid cron strings are
 * silently dropped (logged at debug level) so a single bad entry never
 * blocks the whole file.
 */
export async function readCronTasks(dir?: string): Promise<CronTask[]> {
  return (await readProjectCronTasks(dir)) ?? []
}

export const CRON_FILE_UNREADABLE =
  'The scheduled tasks file (.moss/scheduled_tasks.json) could not be read as a list of tasks, so it was not changed. Check or repair that file, then try again.'

function canPreserveSkippedEntry(value: unknown, depth = 1): boolean {
  if (value === null || typeof value !== 'object') return true
  if (depth > 16) return false
  return Object.values(value).every(child => canPreserveSkippedEntry(child, depth + 1))
}

async function readProjectCronTasks(dir?: string, skipped?: unknown[]): Promise<CronTask[] | null> {
  const fs = getFsImplementation()
  let raw: string
  try {
    raw = await fs.readFile(getCronFilePath(dir), { encoding: 'utf-8' })
  } catch (e: unknown) {
    if (isENOENT(e)) return []
    if (!isFsInaccessible(e)) logError(e)
    return null
  }

  if (!raw.trim()) return []
  const parsed = safeParseJSON(raw, false)
  if (!parsed || typeof parsed !== 'object') return null
  const file = parsed as Partial<CronFile>
  if (!Array.isArray(file.tasks)) return null

  const out: CronTask[] = []
  for (const t of file.tasks) {
    const plugin: unknown = (t as { plugin?: unknown } | null)?.plugin
    if (plugin !== undefined && (
      typeof plugin !== 'string' || !plugin || plugin.length > 256 ||
      /[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/u.test(plugin)
    )) continue
    if (
      !t ||
      typeof t.id !== 'string' ||
      typeof t.cron !== 'string' ||
      typeof t.prompt !== 'string' ||
      typeof t.createdAt !== 'number'
    ) {
      logForDebugging('[ScheduledTasks] skipping malformed task')
      if (skipped && canPreserveSkippedEntry(t)) skipped.push(t)
      continue
    }
    if (!parseCronExpression(t.cron)) {
      logForDebugging(
        `[ScheduledTasks] skipping task ${t.id} with invalid cron '${t.cron}'`,
      )
      if (skipped && canPreserveSkippedEntry(t)) skipped.push(t)
      continue
    }
    out.push({
      id: t.id,
      cron: t.cron,
      prompt: t.prompt,
      createdAt: t.createdAt,
      ...(typeof plugin === 'string' ? { plugin } : {}),
      ...(typeof t.lastFiredAt === 'number'
        ? { lastFiredAt: t.lastFiredAt }
        : {}),
      ...(t.recurring ? { recurring: true } : {}),
    })
  }
  return out
}

/**
 * Sync check for whether the cron file has any valid tasks. Used by
 * cronScheduler.start() to decide whether to auto-enable. One file read.
 */
export function hasCronTasksSync(dir?: string): boolean {
  let raw: string
  try {
    // eslint-disable-next-line custom-rules/no-sync-fs -- called once from cronScheduler.start()
    raw = readFileSync(getCronFilePath(dir), 'utf-8')
  } catch {
    return false
  }
  const parsed = safeParseJSON(raw, false)
  if (!parsed || typeof parsed !== 'object') return false
  const tasks = (parsed as Partial<CronFile>).tasks
  return Array.isArray(tasks) && tasks.length > 0
}

/**
 * Overwrite .moss/scheduled_tasks.json with the given tasks. Creates .moss/ if
 * missing. Empty task list writes an empty file (rather than deleting) so
 * the file watcher sees a change event on last-task-removed.
 */
export async function writeCronTasks(
  tasks: CronTask[],
  dir?: string,
  skipped: readonly unknown[] = [],
): Promise<void> {
  const root = dir ?? getProjectRoot()
  await mkdir(join(root, '.moss'), { recursive: true })
  // Strip the runtime-only `durable` flag — everything on disk is durable
  // by definition, and keeping the flag out means readCronTasks() naturally
  // yields durable: undefined without having to set it explicitly.
  const body: CronFile = {
    tasks: tasks.map(({ durable: _durable, ...rest }) => rest),
  }
  let serialized: string | undefined
  if (skipped.length) {
    const combined = { tasks: [...body.tasks, ...skipped] }
    const maxBytes = 1024 * 1024
    if (Buffer.byteLength(jsonStringify(combined)) < maxBytes) {
      const pretty = jsonStringify(combined, null, 2) + '\n'
      if (Buffer.byteLength(pretty) <= maxBytes) serialized = pretty
    }
  }
  await writeFile(getCronFilePath(root), serialized ?? jsonStringify(body, null, 2) + '\n', 'utf-8')
}

/**
 * Append a task. Returns the generated id. Caller is responsible for having
 * already validated the cron string (the tool does this via validateInput).
 *
 * Desktop writes ownership and lifetime into its shared store atomically.
 * Session reminders can only be restored with the same project and conversation.
 * They are never added to the project schedule.
 */
export async function addCronTask(
  ...args: Parameters<typeof createCronTask>
): Promise<string> {
  return (await createCronTask(...args)).id
}

export async function createCronTask(
  cron: string,
  prompt: string,
  recurring: boolean,
  durable: boolean,
  agentId?: string,
  timezone?: string,
  expiresAt?: number,
): Promise<{ id: string; nextRunAt?: number | null }> {
  const provider = getSessionRuntimeContext()?.cron
  const desktopHostId = getDesktopCronHostId()
  if (expiresAt !== undefined) {
    if (provider || !desktopHostId) throw new Error('expires_at is supported by Moss Desktop scheduling only.')
    const now = Date.now()
    const next = nextCronRunMs(cron, now)
    if (!Number.isFinite(expiresAt) || expiresAt <= now || next === null || next >= expiresAt) {
      throw new Error('The task must have a scheduled run before its future expiry time.')
    }
  }
  if (provider) return provider.create({ cron, prompt, recurring, agentId, timezone })
  // Short ID — 8 hex chars is plenty for MAX_JOBS=50, avoids slice/prefix
  // juggling between the tool layer (shows short IDs) and disk.
  const id = randomUUID().slice(0, 8)
  const task = {
    id,
    cron,
    prompt,
    createdAt: Date.now(),
    ...(recurring ? { recurring: true } : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
  }
  if (desktopHostId) {
    const ownerSessionId = getTaskScopeContext()?.sessionId
    if (!ownerSessionId) throw new Error('Desktop cron requires an owning session.')
    await updateScheduledCronTasks(getGlobalCronFilePath(), tasks => {
      tasks.push({ ...task, durable: true, ownerSessionId, desktopHostId, ...(agentId ? { agentId } : {}) })
    })
    return { id }
  }
  if (!durable) {
    const saved = !agentId && !isSessionPersistenceDisabled() && !getSessionRuntimeContext()
    if (saved) {
      await updateCronTaskStore<SavedSessionCron>(getGlobalCronFilePath(), tasks => {
        tasks.push({
          ...task, cliSessionIds: [getSessionId()], cliProject: getProjectRoot(), cliPid: process.pid,
        })
      })
    }
    addSessionCronTask({ ...task, saved, ...(agentId ? { agentId } : {}) })
    return { id, nextRunAt: nextCliCronRun(task) }
  }
  const root = getProjectRoot()
  const skipped: unknown[] = []
  const tasks = await readProjectCronTasks(root, skipped)
  if (!tasks) throw new Error(CRON_FILE_UNREADABLE)
  tasks.push(task)
  await writeCronTasks(tasks, root, skipped)
  // Also write to global file so apps can list all tasks
  await addCronTaskToGlobalFile(task)
  return { id, nextRunAt: nextCliCronRun(task) }
}

/**
 * Remove tasks by id. No-op if none match (e.g. another session raced us).
 * Used for both fire-once cleanup and explicit CronDelete.
 *
 * When called with `dir` undefined (REPL path), also sweeps the in-memory
 * session store — the caller doesn't know which store an id lives in.
 * Daemon callers pass `dir` explicitly; they have no session, and the
 * `dir !== undefined` guard keeps this function from touching bootstrap
 * state on that path (tests enforce this).
 */
export async function removeCronTasks(
  ids: string[],
  dir?: string,
): Promise<void> {
  if (ids.length === 0) return
  if (dir === undefined && getSessionRuntimeContext()?.cron) {
    await getSessionRuntimeContext()!.cron!.remove(ids)
    return
  }
  if (dir === undefined && getDesktopCronHostId()) {
    const ownerSessionId = getTaskScopeContext()?.sessionId
    await updateScheduledCronTasks(getGlobalCronFilePath(), tasks => {
      for (let index = tasks.length - 1; index >= 0; index--) {
        if (ids.includes(tasks[index].id) && tasks[index].ownerSessionId === ownerSessionId) tasks.splice(index, 1)
      }
    })
    return
  }
  // Sweep session store first. If every id was accounted for there, we're
  // done — skip the file read entirely. removeSessionCronTasks is a no-op
  // (returns 0) on miss, so pre-existing durable-delete paths fall through
  // without allocating.
  if (dir === undefined) {
    const savedIds = getSessionCronTasks().filter(t => t.saved && ids.includes(t.id)).map(t => t.id)
    if (savedIds.length) {
      await updateCronTaskStore<SavedSessionCron>(getGlobalCronFilePath(), tasks => {
        for (let i = tasks.length - 1; i >= 0; i--) {
          if (savedIds.includes(tasks[i]!.id) && ownsReminder(tasks[i]!, getSessionId())) tasks.splice(i, 1)
        }
      })
    }
    if (removeSessionCronTasks(ids) === ids.length) return
  }
  const idSet = new Set(ids)
  const root = dir ?? getProjectRoot()
  const skipped: unknown[] = []
  const tasks = await readProjectCronTasks(root, skipped)
  if (!tasks) throw new Error(CRON_FILE_UNREADABLE)
  const remaining = tasks.filter(t => !idSet.has(t.id))
  if (remaining.length === tasks.length) return
  await writeCronTasks(remaining, root, skipped)
  // Also remove from global file so apps see accurate list
  await removeCronTasksFromGlobalFile(ids)
}

/**
 * Stamp `lastFiredAt` on the given recurring tasks and write back. Batched
 * so N fires in one scheduler tick = one read-modify-write, not N. Only
 * touches project tasks. No-op if none of the ids match (task was
 * deleted between fire and write — e.g. user ran CronDelete mid-tick).
 *
 * Scheduler lock means at most one process calls this; chokidar picks up
 * the write and triggers a reload which re-seeds `nextFireAt` from the
 * just-written `lastFiredAt` — idempotent (same computation, same answer).
 */
export async function markCronTasksFired(
  ids: string[],
  firedAt: number,
  dir?: string,
): Promise<void> {
  if (ids.length === 0) return
  const idSet = new Set(ids)
  const root = dir ?? getProjectRoot()
  const skipped: unknown[] = []
  const tasks = await readProjectCronTasks(root, skipped)
  if (!tasks) return
  let changed = false
  for (const t of tasks) {
    if (idSet.has(t.id)) {
      t.lastFiredAt = firedAt
      changed = true
    }
  }
  if (!changed) return
  await writeCronTasks(tasks, root, skipped)
}

/**
 * File-backed tasks + session-only tasks, merged. Session tasks get
 * `durable: false` so callers can distinguish them. File tasks are
 * returned as-is (durable undefined → truthy).
 *
 * Only merges when `dir` is undefined — daemon callers (explicit `dir`)
 * have no session store to merge with.
 */
export async function listAllCronTasks(dir?: string): Promise<CronTask[]> {
  return (await listCronTasksWithFileStatus(dir)).tasks
}

export async function listCronTasksWithFileStatus(dir?: string): Promise<{
  tasks: CronTask[]
  unreadable: boolean
}> {
  const provider = dir === undefined ? getSessionRuntimeContext()?.cron : undefined
  if (provider) return { tasks: await provider.list(), unreadable: false }
  const desktopHostId = dir === undefined ? getDesktopCronHostId() : undefined
  if (desktopHostId) {
    const ownerSessionId = getTaskScopeContext()?.sessionId
    const tasks = (await readScheduledCronTasks<CronTask>(getGlobalCronFilePath()))
      .filter(task => task.ownerSessionId === ownerSessionId)
      .map(task => ({ ...task, durable: true }))
    return { tasks, unreadable: false }
  }
  const fileTasks = await readProjectCronTasks(dir)
  const sessionTasks = dir !== undefined ? [] : getSessionCronTasks().map(t => ({
    ...t,
    durable: false as const,
  }))
  return { tasks: [...(fileTasks ?? []), ...sessionTasks], unreadable: fileTasks === null }
}

/**
 * Next fire time in epoch ms for a cron string, strictly after `fromMs`.
 * Returns null if invalid or no match in the next 366 days.
 */
export function nextCronRunMs(cron: string, fromMs: number): number | null {
  const fields = parseCronExpression(cron)
  if (!fields) return null
  const next = computeNextCronRun(fields, new Date(fromMs))
  return next ? next.getTime() : null
}

export function nextCliCronRun(task: CronTask, config?: CronJitterConfig): number | null {
  return task.recurring
    ? jitteredNextCronRunMs(task.cron, task.lastFiredAt ?? task.createdAt, task.id, config)
    : oneShotJitteredNextCronRunMs(task.cron, task.createdAt, task.id, config)
}

/**
 * Cron scheduler tuning knobs. Defaults preserve the original behavior.
 */
export type CronJitterConfig = {
  /** Recurring-task forward delay as a fraction of the interval between fires. */
  recurringFrac: number
  /** Upper bound on recurring forward delay regardless of interval length. */
  recurringCapMs: number
  /** One-shot backward lead: maximum ms a task may fire early. */
  oneShotMaxMs: number
  /**
   * One-shot backward lead: minimum ms a task fires early when the minute-mod
   * gate matches. 0 = taskIds hashing near zero fire on the exact mark. Raise
   * this to guarantee nobody lands on the wall-clock boundary.
   */
  oneShotFloorMs: number
  /**
   * Jitter fires landing on minutes where `minute % N === 0`. 30 → :00/:30
   * (the human-rounding hotspots). 15 → :00/:15/:30/:45. 1 → every minute.
   */
  oneShotMinuteMod: number
  /**
   * Recurring tasks auto-expire this many ms after creation. Cron is the
   * primary driver of multi-day sessions (p99
   * uptime 61min → 53h post-#19931), and unbounded recurrence lets Tier-1
   * heap leaks compound indefinitely. The default (7 days) covers "check
   * my PRs every hour this week" workflows while capping worst-case
   * `0` = unlimited (tasks never auto-expire).
   */
  recurringMaxAgeMs: number
}

export const DEFAULT_CRON_JITTER_CONFIG: CronJitterConfig = {
  recurringFrac: 0.1,
  recurringCapMs: 15 * 60 * 1000,
  oneShotMaxMs: 90 * 1000,
  oneShotFloorMs: 0,
  oneShotMinuteMod: 30,
  recurringMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
}

/**
 * taskId is an 8-hex-char UUID slice (see {@link addCronTask}) → parse as
 * u32 → [0, 1). Stable across restarts, uniformly distributed across the
 * fleet. Non-hex ids (hand-edited JSON) fall back to 0 = no jitter.
 */
function jitterFrac(taskId: string): number {
  const frac = parseInt(taskId.slice(0, 8), 16) / 0x1_0000_0000
  return Number.isFinite(frac) ? frac : 0
}

/**
 * Same as {@link nextCronRunMs}, plus a deterministic per-task delay to
 * avoid a thundering herd when many sessions schedule the same cron string
 * (e.g. `0 * * * *` → everyone hits inference at :00).
 *
 * The delay is proportional to the current gap between fires
 * ({@link CronJitterConfig.recurringFrac}, capped at
 * {@link CronJitterConfig.recurringCapMs}) so at defaults an hourly task
 * spreads across [:00, :06) but a per-minute task only spreads by a few
 * seconds.
 *
 * Only used for recurring tasks. One-shot tasks use
 * {@link oneShotJitteredNextCronRunMs} (backward jitter, minute-gated).
 */
export function jitteredNextCronRunMs(
  cron: string,
  fromMs: number,
  taskId: string,
  cfg: CronJitterConfig = DEFAULT_CRON_JITTER_CONFIG,
): number | null {
  const t1 = nextCronRunMs(cron, fromMs)
  if (t1 === null) return null
  const t2 = nextCronRunMs(cron, t1)
  // No second match in the next year (e.g. pinned date) → nothing to
  // proportion against, and near-certainly not a herd risk. Fire on t1.
  if (t2 === null) return t1
  const jitter = Math.min(
    jitterFrac(taskId) * cfg.recurringFrac * (t2 - t1),
    cfg.recurringCapMs,
  )
  return t1 + jitter
}

/**
 * Same as {@link nextCronRunMs}, minus a deterministic per-task lead time
 * when the fire time lands on a minute boundary matching
 * {@link CronJitterConfig.oneShotMinuteMod}.
 *
 * One-shot tasks are user-pinned ("remind me at 3pm") so delaying them
 * breaks the contract — but firing slightly early is invisible and spreads
 * the inference spike from everyone picking the same round wall-clock time.
 * At defaults (mod 30, max 90 s, floor 0) only :00 and :30 get jitter,
 * because humans round to the half-hour.
 *
 * Checks the computed fire time rather than the cron string so
 * `0 15 * * *`, step expressions, and `0,30 9 * * *` all get jitter
 * when they land on a matching minute. Clamped to `fromMs` so a task created
 * inside its own jitter window doesn't fire before it was created.
 */
export function oneShotJitteredNextCronRunMs(
  cron: string,
  fromMs: number,
  taskId: string,
  cfg: CronJitterConfig = DEFAULT_CRON_JITTER_CONFIG,
): number | null {
  const t1 = nextCronRunMs(cron, fromMs)
  if (t1 === null) return null
  // Cron resolution is 1 minute → computed times always have :00 seconds,
  // so a minute-field check is sufficient to identify the hot marks.
  // getMinutes() (local), not getUTCMinutes(): cron is evaluated in local
  // time, and "user picked a round time" means round in *their* TZ. In
  // half-hour-offset zones (India UTC+5:30) local :00 is UTC :30 — the
  // UTC check would jitter the wrong marks.
  if (new Date(t1).getMinutes() % cfg.oneShotMinuteMod !== 0) return t1
  // floor + frac * (max - floor) → uniform over [floor, max). With floor=0
  // this reduces to the original frac * max. With floor>0, even a taskId
  // hashing to 0 gets `floor` ms of lead — nobody fires on the exact mark.
  const lead =
    cfg.oneShotFloorMs +
    jitterFrac(taskId) * (cfg.oneShotMaxMs - cfg.oneShotFloorMs)
  // t1 > fromMs is guaranteed by nextCronRunMs (strictly after), so the
  // max() only bites when the task was created inside its own lead window.
  return Math.max(t1 - lead, fromMs)
}

/**
 * A task is "missed" when its next scheduled run (computed from createdAt)
 * is in the past. Surfaced to the user at startup. Works for both one-shot
 * and recurring tasks — a recurring task whose window passed while Claude
 * was down is still "missed".
 */
export function findMissedTasks(tasks: CronTask[], nowMs: number): CronTask[] {
  return tasks.filter(t => {
    const next = nextCronRunMs(t.cron, t.createdAt)
    return next !== null && next < nowMs
  })
}

// ============================================================================
// Global cron file for app access (<MOSS_CONFIG_DIR>/cron_tasks.json)
// All cron tasks are mirrored here (not just durable ones) so apps can read them.
// ============================================================================

const GLOBAL_CRON_FILE = 'cron_tasks.json'

function getGlobalCronFilePath(): string {
  return join(getMossConfigHomeDir(), GLOBAL_CRON_FILE)
}

type SavedSessionCron = CronTask & {
  cliSessionIds: string[]
  cliProject: string
  cliPid: number
}

function ownsReminder(task: SavedSessionCron, sessionId: string): boolean {
  return task.cliProject === getProjectRoot() &&
    Array.isArray(task.cliSessionIds) && task.cliSessionIds.includes(sessionId)
}

export async function releaseSessionCronTasks(): Promise<void> {
  if (!getSessionCronTasks().some(t => t.saved)) return
  const sessionId = getSessionId()
  try {
    await updateCronTaskStore<SavedSessionCron>(getGlobalCronFilePath(), tasks => {
      for (const t of tasks) {
        if (t.cliPid === process.pid && ownsReminder(t, sessionId)) t.cliPid = 0
      }
    })
  } catch {
    logForDebugging('[ScheduledTasks] unable to release session reminders', { level: 'error' })
  }
}

// Use only successful creates in the private inventory. Rewound transcripts
// and compact summaries are neither authoritative nor safe to execute.
export async function restoreSessionCronTasks(sourceId?: string): Promise<void> {
  if (!sourceId || getSessionRuntimeContext() || isSessionPersistenceDisabled()) return
  const path = getGlobalCronFilePath()
  const target = getSessionId()
  try {
    const belongs = (t: SavedSessionCron) => ownsReminder(t, sourceId)
    if (!(await readCronTaskStore<SavedSessionCron>(path)).some(belongs)) return
    const saved = await updateCronTaskStore<SavedSessionCron, CronTask[]>(path, tasks => {
      const found: CronTask[] = []
      for (const t of tasks) {
        if (!belongs(t) || t.enabled === false || t.agentId || t.ownerSessionId ||
            !Number.isFinite(t.createdAt) || typeof t.prompt !== 'string' ||
            typeof t.cron !== 'string' || !parseCronExpression(t.cron) ||
            (t.lastFiredAt !== undefined && !Number.isFinite(t.lastFiredAt))) continue
        if (t.cliPid !== process.pid && isProcessRunning(t.cliPid)) continue
        if (t.recurring && Date.now() - t.createdAt > DEFAULT_CRON_JITTER_CONFIG.recurringMaxAgeMs) continue
        if (!t.cliSessionIds.includes(target)) t.cliSessionIds.push(target)
        t.cliPid = process.pid
        const { id, cron, prompt, createdAt, recurring, lastFiredAt } = t
        found.push({ id, cron, prompt, createdAt, recurring, lastFiredAt })
      }
      return found
    })
    if (getSessionId() !== target) return
    for (const task of saved) {
      if (!getSessionCronTasks().some(t => t.id === task.id)) addSessionCronTask({ ...task, saved: true })
    }
    if (saved.length) setScheduledTasksEnabled(true)
  } catch {
    logForDebugging('[ScheduledTasks] cannot restore session reminders', { level: 'error' })
  }
}

// A second process may have cancelled the job since this scheduler loaded it.
// Claim one occurrence and its successor atomically, before enqueuing the prompt.
export async function claimSessionCronTask(task: CronTask, now: number, final: boolean): Promise<boolean> {
  const sessionId = getSessionId()
  return updateCronTaskStore<SavedSessionCron, boolean>(getGlobalCronFilePath(), tasks => {
    const index = tasks.findIndex(t => t.id === task.id && ownsReminder(t, sessionId))
    const saved = tasks[index]
    if (!saved || saved.cliPid !== process.pid || saved.enabled === false ||
        saved.lastFiredAt !== task.lastFiredAt || saved.createdAt !== task.createdAt ||
        saved.cron !== task.cron || saved.prompt !== task.prompt ||
        getSessionId() !== sessionId || !getSessionCronTasks().includes(task)) return false
    if (final) tasks.splice(index, 1)
    else saved.lastFiredAt = now
    return true
  })
}

/**
 * Add a task to the global cron file for app access.
 * Called alongside addSessionCronTask so apps can list all tasks.
 */
export async function addCronTaskToGlobalFile(task: CronTask): Promise<void> {
  try {
    await updateCronTaskStore(getGlobalCronFilePath(), tasks => { tasks.push(task) })
  } catch (e) {
    logForDebugging(`[GlobalCron] failed to add task: ${e}`)
  }
}

/**
 * Remove tasks from the global cron file.
 * Called alongside removeCronTasks so apps see accurate list.
 */
export async function removeCronTasksFromGlobalFile(ids: string[]): Promise<void> {
  try {
    await updateCronTaskStore(getGlobalCronFilePath(), tasks => {
      for (let index = tasks.length - 1; index >= 0; index--) {
        if (ids.includes(tasks[index].id)) tasks.splice(index, 1)
      }
    })
  } catch (e) {
    logForDebugging(`[GlobalCron] failed to remove tasks: ${e}`)
  }
}
