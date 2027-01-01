import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, open, readdir, readFile, realpath, rename, stat, unlink, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod/v4'
import { getSessionId } from '../bootstrap/state.js'
import { uniq } from './array.js'
import { withResolvers } from './withResolvers.js'
import { logForDebugging } from './debug.js'
import { getMossConfigHomeDir, getTeamsDir } from './envUtils.js'
import { errorMessage, getErrnoCode } from './errors.js'
import { lazySchema } from './lazySchema.js'
import * as lockfile from './lockfile.js'
import { logError } from './log.js'
import { createSignal } from './signal.js'
import { jsonParse, jsonStringify } from './slowOperations.js'
import { getTeamName } from './teammate.js'
import { getTeammateContext } from './teammateContext.js'
import { getSessionRuntimeContext, getTaskScopeContext, type TaskScope } from './sessionIdContext.js'

// Listeners for task list updates (used for immediate UI refresh in same process)
const tasksUpdated = createSignal()

const sessionTaskScopes = new Map<string, TaskScope>()

export { type TaskScope }

export function getTaskListIdForScope(scope: TaskScope): string {
  switch (scope.kind) {
    case 'project':
      // Task lists are session-scoped even for project sessions: each root
      // session (and the sub-agents that inherit its scope) gets its own list so
      // sibling sessions in a project don't pool into one shared checklist. The
      // `kind: 'project'` tag is retained purely for project resource scoping.
      return scope.sessionId
        ? `project-${scope.projectId}__session-${scope.sessionId}`
        : `project-${scope.projectId}`
    case 'team':
      return scope.projectId
        ? `project-${scope.projectId}__team-${sanitizeName(scope.teamId)}`
        : sanitizeName(scope.teamId)
    case 'session':
    default:
      return scope.projectId
        ? `project-${scope.projectId}__session-${scope.sessionId}`
        : scope.sessionId
  }
}

export function setSessionTaskScope(scope: TaskScope): void {
  const sessionId = getSessionId()
  const previous = sessionTaskScopes.get(sessionId)
  if (previous && getTaskListIdForScope(previous) === getTaskListIdForScope(scope)) {
    return
  }
  sessionTaskScopes.set(sessionId, scope)
  notifyTasksUpdated()
}

export function clearSessionTaskScope(): void {
  const sessionId = getSessionId()
  if (!sessionTaskScopes.has(sessionId)) return
  sessionTaskScopes.delete(sessionId)
  notifyTasksUpdated()
}

export function discardSessionTaskScope(sessionId: string): void {
  sessionTaskScopes.delete(sessionId)
}

export function getTaskListIdForSession(
  sessionId: string,
  fallbackScope?: TaskScope,
): string {
  const sessionScope = sessionTaskScopes.get(sessionId)
  if (sessionScope) {
    return getTaskListIdForScope(sessionScope)
  }
  if (fallbackScope) {
    return getTaskListIdForScope(fallbackScope)
  }
  return sessionId
}

type TeamListBinding = { team: string; incarnation: string }

function teamListFile(sessionId: string): string | undefined {
  if (getSessionRuntimeContext() || getTaskScopeContext() ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId)) return
  return join(getMossConfigHomeDir(), 'tasks', '.team-sessions', sessionId + '.json')
}

// A team name may be reused. Only reconnect the leader to the same incarnation.
function readTeamListBinding(sessionId: string): TeamListBinding | undefined {
  const path = teamListFile(sessionId)
  if (!path || !existsSync(path)) return
  try {
    const { team, incarnation } = jsonParse(readFileSync(path, 'utf8'))
    if (typeof team === 'string' && team && team === sanitizeName(team) &&
        typeof incarnation === 'string' && /^[a-zA-Z0-9_-]{8,120}$/.test(incarnation)) {
      return { team, incarnation }
    }
  } catch {
    // A missing or incomplete binding must fall back to the session's own list.
  }
}

function restoredTeamList(binding: TeamListBinding): string | undefined {
  const archive = 'interrupted_' + binding.incarnation
  if (existsSync(getTasksDir(archive))) return archive
  try {
    const config = join(getTeamsDir(), binding.team, 'config.json')
    const { incarnationId } = jsonParse(readFileSync(config, 'utf8'))
    if (incarnationId === binding.incarnation) return binding.team
  } catch {
    // Explicit TeamDelete removes the team and its list.
  }
}

export async function rememberTeamTaskList(teamName: string, incarnation: string): Promise<void> {
  const file = teamListFile(getSessionId())
  if (!file) return
  const tmp = file + '.' + randomUUID()
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(tmp, jsonStringify({ team: sanitizeName(teamName), incarnation }))
    await rename(tmp, file)
  } catch (error) {
    await unlink(tmp).catch(() => {})
    logError(error)
  }
}

export async function carryTeamListAfterClear(oldSessionId: string): Promise<void> {
  const binding = readTeamListBinding(oldSessionId)
  if (binding && restoredTeamList(binding) === binding.team) {
    await rememberTeamTaskList(binding.team, binding.incarnation)
    // Returning to the pre-clear session must recheck the team incarnation.
    discardSessionTaskScope(oldSessionId)
    notifyTasksUpdated()
  }
}

export async function preserveInterruptedTeamList(
  sessionId: string,
  team: string,
  incarnation: string,
): Promise<void> {
  const binding = readTeamListBinding(sessionId)
  if (binding?.team !== team || binding.incarnation !== incarnation) return
  // Keep the allocator's high water mark as well as the tasks themselves.
  await rename(getTasksDir(team), getTasksDir('interrupted_' + incarnation))
}

/**
 * Register a listener to be called when tasks are updated in this process.
 * Returns an unsubscribe function.
 */
export const onTasksUpdated = tasksUpdated.subscribe

/**
 * Notify listeners that tasks have been updated.
 * Called internally after createTask, updateTask, etc.
 * Wraps emit in try/catch so listener failures never propagate to callers
 * (task mutations must succeed from the caller's perspective).
 */
export function notifyTasksUpdated(): void {
  try {
    tasksUpdated.emit()
  } catch {
    // Ignore listener errors — task mutations must not fail due to notification issues
  }
}

export const TASK_STATUSES = ['pending', 'in_progress', 'completed'] as const

export const TaskStatusSchema = lazySchema(() =>
  z.enum(['pending', 'in_progress', 'completed']),
)
export type TaskStatus = z.infer<ReturnType<typeof TaskStatusSchema>>

export const TaskSchema = lazySchema(() =>
  z.object({
    id: z.string(),
    subject: z.string(),
    description: z.string(),
    activeForm: z.string().optional(), // present continuous form for spinner (e.g., "Running tests")
    owner: z.string().optional(), // agent ID
    status: TaskStatusSchema(),
    backgroundTaskId: z.string().nullable().optional(),
    blocks: z.array(z.string()), // task IDs this task blocks
    blockedBy: z.array(z.string()), // task IDs that block this task
    metadata: z.record(z.string(), z.unknown()).optional(), // arbitrary metadata
  }),
)
export type Task = z.infer<ReturnType<typeof TaskSchema>>

// High water mark file name - stores the maximum task ID ever assigned
const HIGH_WATER_MARK_FILE = '.highwatermark'

// Lock options: retry with backoff so concurrent callers (multiple Claudes
// in a swarm) wait for the lock instead of failing immediately. The sync
// lockSync API blocked the event loop; the async API needs explicit retries
// to achieve the same serialization semantics.
//
// Budget sized for ~10+ concurrent swarm agents: each critical section does
// readdir + N×readFile + writeFile (~50-100ms on slow disks), so the last
// caller in a 10-way race needs ~900ms. retries=30 gives ~2.6s total wait.
const LOCK_OPTIONS = {
  retries: {
    retries: 30,
    minTimeout: 5,
    maxTimeout: 100,
  },
}

function getHighWaterMarkPath(taskListId: string): string {
  return join(getTasksDir(taskListId), HIGH_WATER_MARK_FILE)
}

async function readHighWaterMark(taskListId: string): Promise<number> {
  const path = getHighWaterMarkPath(taskListId)
  try {
    const content = (await readFile(path, 'utf-8')).trim()
    const value = parseInt(content, 10)
    return isNaN(value) ? 0 : value
  } catch {
    return 0
  }
}

async function writeHighWaterMark(
  taskListId: string,
  value: number,
): Promise<void> {
  const path = getHighWaterMarkPath(taskListId)
  await writeFile(path, String(value))
}

/**
 * Resets the task list for a new swarm - clears any existing tasks.
 * Writes a high water mark file to prevent ID reuse after reset.
 * Should be called when a new swarm is created to ensure task numbering starts at 1.
 * Uses file locking to prevent race conditions when multiple Claudes run in parallel.
 */
export async function resetTaskList(taskListId: string): Promise<void> {
  const dir = getTasksDir(taskListId)
  const lockPath = await ensureTaskListLockFile(taskListId)

  let release: (() => Promise<void>) | undefined
  try {
    // Acquire exclusive lock on the task list
    release = await lockfile.lock(lockPath, LOCK_OPTIONS)

    // Find the current highest ID and save it to the high water mark file
    const currentHighest = await findHighestTaskIdFromFiles(taskListId)
    if (currentHighest > 0) {
      const existingMark = await readHighWaterMark(taskListId)
      if (currentHighest > existingMark) {
        await writeHighWaterMark(taskListId, currentHighest)
      }
    }

    // Delete all task files
    let files: string[]
    try {
      files = await readdir(dir)
    } catch {
      files = []
    }
    for (const file of files) {
      if (file.endsWith('.json') && !file.startsWith('.')) {
        const filePath = join(dir, file)
        try {
          await unlink(filePath)
        } catch {
          // Ignore errors, file may already be deleted
        }
      }
    }
    notifyTasksUpdated()
  } finally {
    if (release) {
      await release()
    }
  }
}

/**
 * Gets the task list ID based on the current execution scope.
 * Priority:
 * 1. In-process teammate context: teammates always share the team list.
 * 2. Session override: set by TeamCreate/TeamDelete for this session only.
 * 3. AsyncLocalStorage task scope: provided by embedded ClaudeSession.
 * 4. Dynamic team context: process-based teammate compatibility.
 * 5. Persisted team list for a returning CLI leader.
 * 6. Explicit shared list for standalone CLI sessions.
 * 7. Session ID.
 */
export function getTaskListId(): string {
  const teammateCtx = getTeammateContext()
  if (teammateCtx) {
    return getTaskListIdForScope({
      kind: 'team',
      teamId: teammateCtx.teamName,
    })
  }

  const sessionId = getSessionId()
  const sessionScope = sessionTaskScopes.get(sessionId)
  if (sessionScope) {
    return getTaskListIdForScope(sessionScope)
  }

  const contextScope = getTaskScopeContext()
  if (contextScope) {
    return getTaskListIdForScope(contextScope)
  }

  const teamName = getTeamName()
  if (teamName) {
    return getTaskListIdForScope({ kind: 'team', teamId: teamName })
  }

  const binding = readTeamListBinding(sessionId)
  const restored = binding && restoredTeamList(binding)
  if (restored) return restored

  // Don't map invalid IDs onto another list via path sanitization.
  const shared = process.env.CLAUDE_CODE_TASK_LIST_ID
  if (!getSessionRuntimeContext() && shared && shared.length <= 255 &&
      sanitizePathComponent(shared) === shared) {
    return shared
  }

  return sessionId
}

/**
 * Sanitizes a string for safe use in file paths.
 * Removes path traversal characters and other potentially dangerous characters.
 * Only allows alphanumeric characters, hyphens, and underscores.
 */
export function sanitizePathComponent(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '-')
}

export function getTasksDir(taskListId: string): string {
  return join(
    getMossConfigHomeDir(),
    'tasks',
    sanitizePathComponent(taskListId),
  )
}

export function getTaskPath(taskListId: string, taskId: string): string {
  return join(getTasksDir(taskListId), `${sanitizePathComponent(taskId)}.json`)
}

export async function ensureTasksDir(taskListId: string): Promise<void> {
  const dir = getTasksDir(taskListId)
  try {
    await mkdir(dir, { recursive: true })
  } catch {
    // Directory already exists or creation failed; callers will surface
    // errors from subsequent operations.
  }
}

/**
 * Finds the highest task ID from existing task files (not including high water mark).
 */
async function findHighestTaskIdFromFiles(taskListId: string): Promise<number> {
  const dir = getTasksDir(taskListId)
  let files: string[]
  try {
    files = await readdir(dir)
  } catch {
    return 0
  }
  let highest = 0
  for (const file of files) {
    if (!file.endsWith('.json')) {
      continue
    }
    const taskId = parseInt(file.replace('.json', ''), 10)
    if (!isNaN(taskId) && taskId > highest) {
      highest = taskId
    }
  }
  return highest
}

/**
 * Finds the highest task ID ever assigned, considering both existing files
 * and the high water mark (for deleted/reset tasks).
 */
async function findHighestTaskId(taskListId: string): Promise<number> {
  const [fromFiles, fromMark] = await Promise.all([
    findHighestTaskIdFromFiles(taskListId),
    readHighWaterMark(taskListId),
  ])
  return Math.max(fromFiles, fromMark)
}

/**
 * Creates a new task with a unique ID.
 * Uses file locking to prevent race conditions when multiple processes
 * create tasks concurrently.
 */
export async function createTask(
  taskListId: string,
  taskData: Omit<Task, 'id'>,
): Promise<string> {
  const lockPath = await ensureTaskListLockFile(taskListId)

  let release: (() => Promise<void>) | undefined
  try {
    // Acquire exclusive lock on the task list
    release = await lockfile.lock(lockPath, LOCK_OPTIONS)

    // Read highest ID from disk while holding the lock
    const highestId = await findHighestTaskId(taskListId)
    const id = String(highestId + 1)
    const task: Task = { id, ...taskData }
    const path = getTaskPath(taskListId, id)
    await writeFile(path, jsonStringify(task, null, 2))
    notifyTasksUpdated()
    return id
  } finally {
    if (release) {
      await release()
    }
  }
}

export async function getTask(
  taskListId: string,
  taskId: string,
): Promise<Task | null> {
  const path = getTaskPath(taskListId, taskId)
  try {
    const content = await readFile(path, 'utf-8')
    const data = jsonParse(content) as { status?: string }

    const parsed = TaskSchema().safeParse(data)
    if (!parsed.success) {
      logForDebugging(
        `[Tasks] Task ${taskId} failed schema validation: ${parsed.error.message}`,
      )
      return null
    }
    return parsed.data
  } catch (e) {
    const code = getErrnoCode(e)
    if (code === 'ENOENT') {
      return null
    }
    logForDebugging(`[Tasks] Failed to read task ${taskId}: ${errorMessage(e)}`)
    logError(e)
    return null
  }
}

type TaskPatch = Partial<Omit<Task, 'id'>>
type TaskUpdate = TaskPatch | ((current: Task) => TaskPatch)

const taskRenameDelays = [20, 40, 80, 160]

// Internal: no lock. Callers already holding a lock on taskPath must use this
// to avoid deadlock (claimTask, deleteTask cascade, etc.).
async function updateTaskUnsafe(
  taskListId: string,
  taskId: string,
  updates: TaskUpdate,
  matches?: (current: Task) => boolean,
): Promise<Task | null> {
  const path = getTaskPath(taskListId, taskId)
  try {
    const destination = await realpath(path)
    const original = await stat(destination, { bigint: true })
    const existing = await getTask(taskListId, taskId)
    if (!existing || (matches && !matches(existing))) return null

    const patch = typeof updates === 'function' ? updates(existing) : updates
    const updated: Task = { ...existing, ...patch, id: taskId }
    // Readers must see a complete record throughout dependency cleanup.
    const staging = `${destination}.${randomUUID()}.tmp`
    const mode = Number(original.mode & 0o777n)
    const handle = await open(staging, 'wx', mode)
    try {
      try {
        await handle.writeFile(jsonStringify(updated, null, 2))
        await handle.chmod(mode)
      } finally {
        await handle.close()
      }
      // A Windows reader can briefly prevent replacement. Recheck the task
      // after each wait since a deletion may have outlasted our lock.
      for (let attempt = 0; ; attempt++) {
        const current = await stat(path, { bigint: true })
        if (current.dev !== original.dev || current.ino !== original.ino) return null
        try {
          await rename(staging, destination)
          break
        } catch (error) {
          const code = getErrnoCode(error)
          const wait = taskRenameDelays[attempt]
          if (
            process.platform !== 'win32' || wait === undefined ||
            (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')
          ) throw error
          await delay(wait)
        }
      }
    } finally {
      await unlink(staging).catch(error => {
        if (getErrnoCode(error) !== 'ENOENT') throw error
      })
    }
    notifyTasksUpdated()
    return updated
  } catch (error) {
    if (getErrnoCode(error) === 'ENOENT') return null
    throw error
  }
}

// A writer and a deleter must use the same lock even if the task disappears
// between the initial read and lock acquisition.
function lockTaskFile(
  path: string,
  retries: typeof LOCK_OPTIONS.retries | number = LOCK_OPTIONS.retries,
) {
  return lockfile.lock(path + '.v5-lock-anchor', {
    realpath: false,
    lockfilePath: path + '.lock',
    retries,
    onCompromised: logError,
  })
}

export async function updateTask(
  taskListId: string,
  taskId: string,
  updates: TaskUpdate,
  matches?: (current: Task) => boolean,
): Promise<Task | null> {
  const path = getTaskPath(taskListId, taskId)

  // Avoid creating a lock for a missing task, then check again under the lock.
  const taskBeforeLock = await getTask(taskListId, taskId)
  if (!taskBeforeLock) {
    return null
  }

  let release: (() => Promise<void>) | undefined
  try {
    release = await lockTaskFile(path)
    return await updateTaskUnsafe(taskListId, taskId, updates, matches)
  } finally {
    await release?.()
  }
}

type DeleteLock = 'list' | 'task'
type DeleteLockTimeouts = Partial<Record<DeleteLock, number>>
const pendingDeletes = new Map<string, {
  unlinked: Promise<void>
  timeouts: DeleteLockTimeouts
}>()

// Limit repeated waits only for operations already queued behind a timeout.
async function acquireDeleteLock(
  taskListId: string,
  taskId: string,
  kind: DeleteLock,
  queuedAt: number,
  timeouts: DeleteLockTimeouts,
) {
  const earlierDeleteTimedOut = (timeouts[kind] ?? -Infinity) >= queuedAt
  const shortRetries = kind === 'list' ? 0 : { ...LOCK_OPTIONS.retries, retries: 4 }
  const retries = earlierDeleteTimedOut ? shortRetries : LOCK_OPTIONS.retries
  const start = performance.now()
  try {
    const release = kind === 'list'
      ? await lockfile.lock(await ensureTaskListLockFile(taskListId), { retries, onCompromised: logError })
      : await lockTaskFile(getTaskPath(taskListId, taskId), retries)
    delete timeouts[kind]
    return release
  } catch (error) {
    if (performance.now() - start > 2000) timeouts[kind] = performance.now()
    logForDebugging(`[Tasks] deleting task ${taskId} without a ${kind} lock: ${errorMessage(error)}`, { level: 'warn' })
    return undefined
  }
}

async function unlinkTaskFile(taskListId: string, taskId: string): Promise<void> {
  const dir = getTasksDir(taskListId)
  const queuedAt = performance.now()
  const previous = pendingDeletes.get(dir)
  const { promise: unlinked, resolve: next } = withResolvers<void>()
  const current = { unlinked, timeouts: previous?.timeouts ?? {} }
  pendingDeletes.set(dir, current)
  await previous?.unlinked

  try {
    const numericId = parseInt(taskId, 10)
    if (numericId > await readHighWaterMark(taskListId)) {
      const release = await acquireDeleteLock(taskListId, taskId, 'list', queuedAt, current.timeouts)
      try {
        if (numericId > await readHighWaterMark(taskListId)) {
          await writeHighWaterMark(taskListId, numericId)
        }
      } finally {
        await release?.()
      }
    }

    const release = await acquireDeleteLock(taskListId, taskId, 'task', queuedAt, current.timeouts)
    try {
      await unlink(getTaskPath(taskListId, taskId))
    } finally {
      await release?.()
    }
  } finally {
    next()
    if (pendingDeletes.get(dir) === current) pendingDeletes.delete(dir)
  }
}

export async function deleteTask(
  taskListId: string,
  taskId: string,
): Promise<boolean> {
  try {
    await unlinkTaskFile(taskListId, taskId)
    // Remove references to this task from other tasks
    const allTasks = await listTasks(taskListId)
    for (const task of allTasks) {
      if (task.blocks.includes(taskId) || task.blockedBy.includes(taskId)) {
        await updateTask(taskListId, task.id, current => ({
          blocks: current.blocks.filter(id => id !== taskId),
          blockedBy: current.blockedBy.filter(id => id !== taskId),
        }))
      }
    }

    notifyTasksUpdated()
    return true
  } catch {
    return false
  }
}

export async function listTasks(taskListId: string): Promise<Task[]> {
  const dir = getTasksDir(taskListId)
  let files: string[]
  try {
    files = await readdir(dir)
  } catch {
    return []
  }
  const taskIds = files
    .filter(f => f.endsWith('.json'))
    .map(f => f.replace('.json', ''))
  const results = await Promise.all(taskIds.map(id => getTask(taskListId, id)))
  return results.filter((t): t is Task => t !== null)
}

export async function blockTask(
  taskListId: string,
  fromTaskId: string,
  toTaskId: string,
): Promise<boolean> {
  const [fromTask, toTask] = await Promise.all([
    getTask(taskListId, fromTaskId),
    getTask(taskListId, toTaskId),
  ])
  if (!fromTask || !toTask) {
    return false
  }

  await appendTaskRelation(taskListId, fromTaskId, 'blocks', toTaskId)
  await appendTaskRelation(taskListId, toTaskId, 'blockedBy', fromTaskId)

  return true
}

async function appendTaskRelation(
  taskListId: string,
  taskId: string,
  field: 'blocks' | 'blockedBy',
  relatedTaskId: string,
): Promise<void> {
  const taskPath = getTaskPath(taskListId, taskId)
  let release: (() => Promise<void>) | undefined
  try {
    release = await lockTaskFile(taskPath)
    const task = await getTask(taskListId, taskId)
    if (!task || task[field].includes(relatedTaskId)) return
    await updateTaskUnsafe(taskListId, taskId, {
      [field]: [...task[field], relatedTaskId],
    })
  } finally {
    await release?.()
  }
}

export async function ensureTeamMemberTask(params: {
  teamName: string
  agentId: string
  agentName: string
  subject: string
  description: string
  taskId?: string
}): Promise<string> {
  const taskListId = getTaskListIdForScope({
    kind: 'team',
    teamId: params.teamName,
  })
  const tasks = await listTasks(taskListId)
  const requestedTask = params.taskId
    ? tasks.find(task => task.id === params.taskId)
    : undefined
  if (params.taskId && !requestedTask) {
    throw new Error(
      `Cannot spawn ${params.agentName}: shared team task #${params.taskId} does not exist.`,
    )
  }
  if (requestedTask?.status === 'completed') {
    throw new Error(
      `Cannot spawn ${params.agentName}: shared team task #${requestedTask.id} is already completed.`,
    )
  }
  if (
    requestedTask?.owner &&
    requestedTask.owner !== params.agentName &&
    requestedTask.owner !== params.agentId
  ) {
    throw new Error(
      `Cannot spawn ${params.agentName}: shared team task #${requestedTask.id} is owned by ${requestedTask.owner}.`,
    )
  }
  const existing = requestedTask ?? tasks.find(task => (
    task.status !== 'completed' &&
    (task.metadata?.agentTeamAgentId === params.agentId ||
      task.owner === params.agentName ||
      task.owner === params.agentId)
  ))
  const assignmentMetadata = {
    ...(existing?.metadata ?? {}),
    agentTeamAgentId: params.agentId,
    agentTeamAgentName: params.agentName,
    agentTeamAssignment: true,
  }

  const aggregateTask = tasks.find(task => (
    existing?.blocks.includes(task.id) &&
    task.status !== 'completed'
  )) ?? [...tasks].reverse().find(task => (
    task.id !== existing?.id &&
    task.status !== 'completed' &&
    (task.owner === 'team-lead' || task.metadata?.agentTeamAggregate === true) &&
    task.metadata?.agentTeamAssignment !== true
  ))

  if (existing) {
    await updateTask(taskListId, existing.id, {
      owner: params.agentName,
      status: 'in_progress',
      blocks: aggregateTask && !existing.blocks.includes(aggregateTask.id)
        ? [...existing.blocks, aggregateTask.id]
        : existing.blocks,
      metadata: assignmentMetadata,
    })
    if (aggregateTask) {
      await appendTaskRelation(
        taskListId,
        aggregateTask.id,
        'blockedBy',
        existing.id,
      )
      const refreshedAggregate = await getTask(taskListId, aggregateTask.id)
      if (refreshedAggregate?.status === 'in_progress') {
        await updateTask(taskListId, aggregateTask.id, { status: 'pending' })
      }
    }
    return existing.id
  }

  const taskId = await createTask(taskListId, {
    subject: params.subject || params.agentName,
    description: params.description,
    activeForm: params.subject || `Working as ${params.agentName}`,
    owner: params.agentName,
    status: 'in_progress',
    blocks: aggregateTask ? [aggregateTask.id] : [],
    blockedBy: [],
    metadata: assignmentMetadata,
  })
  if (aggregateTask) {
    await appendTaskRelation(
      taskListId,
      aggregateTask.id,
      'blockedBy',
      taskId,
    )
    const refreshedAggregate = await getTask(taskListId, aggregateTask.id)
    if (refreshedAggregate?.status === 'in_progress') {
      await updateTask(taskListId, aggregateTask.id, { status: 'pending' })
    }
  }
  return taskId
}

export type ClaimTaskResult = {
  success: boolean
  reason?:
    | 'task_not_found'
    | 'already_claimed'
    | 'already_resolved'
    | 'blocked'
    | 'agent_busy'
  task?: Task
  busyWithTasks?: string[] // task IDs the agent is busy with (when reason is 'agent_busy')
  blockedByTasks?: string[] // task IDs blocking this task (when reason is 'blocked')
}

/**
 * Gets the lock file path for a task list (used for list-level locking)
 */
function getTaskListLockPath(taskListId: string): string {
  return join(getTasksDir(taskListId), '.lock')
}

/**
 * Ensures the lock file exists for a task list
 */
async function ensureTaskListLockFile(taskListId: string): Promise<string> {
  await ensureTasksDir(taskListId)
  const lockPath = getTaskListLockPath(taskListId)
  // proper-lockfile requires the target file to exist. Create it with the
  // 'wx' flag (write-exclusive) so concurrent callers don't both create it,
  // and the first one to create wins silently.
  try {
    await writeFile(lockPath, '', { flag: 'wx' })
  } catch {
    // EEXIST or other — file already exists, which is fine.
  }
  return lockPath
}

export type ClaimTaskOptions = {
  /**
   * If true, checks whether the agent is already busy (owns other open tasks)
   * before allowing the claim. This check is performed atomically with the claim
   * using a task-list-level lock to prevent TOCTOU race conditions.
   */
  checkAgentBusy?: boolean
}

/**
 * Attempts to claim a task for an agent with file locking to prevent race conditions.
 * Returns success if the task was claimed, or a reason if it wasn't.
 *
 * When checkAgentBusy is true, uses a task-list-level lock to atomically check
 * if the agent owns any other open tasks before claiming.
 */
export async function claimTask(
  taskListId: string,
  taskId: string,
  claimantAgentId: string,
  options: ClaimTaskOptions = {},
): Promise<ClaimTaskResult> {
  const taskPath = getTaskPath(taskListId, taskId)

  // Check existence before locking — proper-lockfile.lock throws if the
  // target file doesn't exist, and we want a clean task_not_found result.
  const taskBeforeLock = await getTask(taskListId, taskId)
  if (!taskBeforeLock) {
    return { success: false, reason: 'task_not_found' }
  }

  // If we need to check agent busy status, use task-list-level lock
  // to prevent TOCTOU race conditions
  if (options.checkAgentBusy) {
    return claimTaskWithBusyCheck(taskListId, taskId, claimantAgentId)
  }

  // Otherwise, use task-level lock (original behavior)
  let release: (() => Promise<void>) | undefined
  try {
    // Acquire exclusive lock on the task file
    release = await lockTaskFile(taskPath)

    // Read current task state
    const task = await getTask(taskListId, taskId)
    if (!task) {
      return { success: false, reason: 'task_not_found' }
    }

    // Check if already claimed by another agent
    if (task.owner && task.owner !== claimantAgentId) {
      return { success: false, reason: 'already_claimed', task }
    }

    // Check if already resolved
    if (task.status === 'completed') {
      return { success: false, reason: 'already_resolved', task }
    }

    // Check for unresolved blockers (open or in_progress tasks block)
    const allTasks = await listTasks(taskListId)
    const unresolvedTaskIds = new Set(
      allTasks.filter(t => t.status !== 'completed').map(t => t.id),
    )
    const blockedByTasks = task.blockedBy.filter(id =>
      unresolvedTaskIds.has(id),
    )
    if (blockedByTasks.length > 0) {
      return { success: false, reason: 'blocked', task, blockedByTasks }
    }

    // Claim the task (already holding taskPath lock — use unsafe variant)
    const updated = await updateTaskUnsafe(taskListId, taskId, {
      owner: claimantAgentId,
    })
    return { success: true, task: updated! }
  } catch (error) {
    logForDebugging(
      `[Tasks] Failed to claim task ${taskId}: ${errorMessage(error)}`,
    )
    logError(error)
    return { success: false, reason: 'task_not_found' }
  } finally {
    if (release) {
      await release()
    }
  }
}

/**
 * Claims a task with an atomic check for agent busy status.
 * Uses a task-list-level lock to ensure the busy check and claim are atomic.
 */
async function claimTaskWithBusyCheck(
  taskListId: string,
  taskId: string,
  claimantAgentId: string,
): Promise<ClaimTaskResult> {
  const lockPath = await ensureTaskListLockFile(taskListId)

  let release: (() => Promise<void>) | undefined
  try {
    // Acquire exclusive lock on the task list
    release = await lockfile.lock(lockPath, LOCK_OPTIONS)

    // Read all tasks to check agent status and task state atomically
    const allTasks = await listTasks(taskListId)

    // Find the task we want to claim
    const task = allTasks.find(t => t.id === taskId)
    if (!task) {
      return { success: false, reason: 'task_not_found' }
    }

    // Check if already claimed by another agent
    if (task.owner && task.owner !== claimantAgentId) {
      return { success: false, reason: 'already_claimed', task }
    }

    // Check if already resolved
    if (task.status === 'completed') {
      return { success: false, reason: 'already_resolved', task }
    }

    // Check for unresolved blockers (open or in_progress tasks block)
    const unresolvedTaskIds = new Set(
      allTasks.filter(t => t.status !== 'completed').map(t => t.id),
    )
    const blockedByTasks = task.blockedBy.filter(id =>
      unresolvedTaskIds.has(id),
    )
    if (blockedByTasks.length > 0) {
      return { success: false, reason: 'blocked', task, blockedByTasks }
    }

    // Check if agent is busy with other unresolved tasks
    const agentOpenTasks = allTasks.filter(
      t =>
        t.status !== 'completed' &&
        t.owner === claimantAgentId &&
        t.id !== taskId,
    )
    if (agentOpenTasks.length > 0) {
      return {
        success: false,
        reason: 'agent_busy',
        task,
        busyWithTasks: agentOpenTasks.map(t => t.id),
      }
    }

    // Claim the task
    const updated = await updateTask(taskListId, taskId, {
      owner: claimantAgentId,
    })
    return { success: true, task: updated! }
  } catch (error) {
    logForDebugging(
      `[Tasks] Failed to claim task ${taskId} with busy check: ${errorMessage(error)}`,
    )
    logError(error)
    return { success: false, reason: 'task_not_found' }
  } finally {
    if (release) {
      await release()
    }
  }
}

/**
 * Team member info (subset of TeamFile member structure)
 */
export type TeamMember = {
  agentId: string
  name: string
  agentType?: string
}

/**
 * Agent status based on task ownership
 */
export type AgentStatus = {
  agentId: string
  name: string
  agentType?: string
  status: 'idle' | 'busy'
  currentTasks: string[] // task IDs the agent owns
}

/**
 * Sanitizes a name for use in file paths
 */
function sanitizeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()
}

/**
 * Reads team members from the team file
 */
async function readTeamMembers(
  teamName: string,
): Promise<{ leadAgentId: string; members: TeamMember[] } | null> {
  const teamsDir = getTeamsDir()
  const teamFilePath = join(teamsDir, sanitizeName(teamName), 'config.json')
  try {
    const content = await readFile(teamFilePath, 'utf-8')
    const teamFile = jsonParse(content) as {
      leadAgentId: string
      members: TeamMember[]
    }
    return {
      leadAgentId: teamFile.leadAgentId,
      members: teamFile.members.map(m => ({
        agentId: m.agentId,
        name: m.name,
        agentType: m.agentType,
      })),
    }
  } catch (e) {
    const code = getErrnoCode(e)
    if (code === 'ENOENT') {
      return null
    }
    logForDebugging(
      `[Tasks] Failed to read team file for ${teamName}: ${errorMessage(e)}`,
    )
    return null
  }
}

/**
 * Gets the status of all agents in a team based on task ownership.
 * An agent is considered "idle" if they don't own any open tasks.
 * An agent is considered "busy" if they own at least one open task.
 *
 * @param teamName - The name of the team
 * @returns Array of agent statuses, or null if team not found
 */
export async function getAgentStatuses(
  teamName: string,
): Promise<AgentStatus[] | null> {
  const teamData = await readTeamMembers(teamName)
  if (!teamData) {
    return null
  }

  const taskListId = getTaskListIdForScope({ kind: 'team', teamId: teamName })
  const allTasks = await listTasks(taskListId)

  // Get unresolved tasks grouped by owner (open or in_progress)
  const unresolvedTasksByOwner = new Map<string, string[]>()
  for (const task of allTasks) {
    if (task.status !== 'completed' && task.owner) {
      const existing = unresolvedTasksByOwner.get(task.owner) || []
      existing.push(task.id)
      unresolvedTasksByOwner.set(task.owner, existing)
    }
  }

  // Build status for each agent (leader is already in members)
  return teamData.members.map(member => {
    // Check both name (new) and agentId (legacy) for backwards compatibility
    const tasksByName = unresolvedTasksByOwner.get(member.name) || []
    const tasksById = unresolvedTasksByOwner.get(member.agentId) || []
    const currentTasks = uniq([...tasksByName, ...tasksById])
    return {
      agentId: member.agentId,
      name: member.name,
      agentType: member.agentType,
      status: currentTasks.length === 0 ? 'idle' : 'busy',
      currentTasks,
    }
  })
}

/**
 * Result of unassigning tasks from a teammate
 */
export type UnassignTasksResult = {
  unassignedTasks: Array<{ id: string; subject: string }>
  notificationMessage: string
}

/**
 * Unassigns all open tasks from a teammate and builds a notification message.
 * Used when a teammate is killed or gracefully shuts down.
 *
 * @param teamName - The team name
 * @param teammateId - The teammate's agent ID
 * @param teammateName - The teammate's display name
 * @param reason - How the teammate exited ('terminated' | 'shutdown')
 * @returns The unassigned tasks and a formatted notification message
 */
export async function unassignTeammateTasks(
  teamName: string,
  teammateId: string,
  teammateName: string,
  reason: 'terminated' | 'shutdown',
): Promise<UnassignTasksResult> {
  const taskListId = getTaskListIdForScope({ kind: 'team', teamId: teamName })
  const tasks = await listTasks(taskListId)
  const unresolvedAssignedTasks = tasks.filter(
    t =>
      t.status !== 'completed' &&
      (t.owner === teammateId || t.owner === teammateName),
  )

  // Unassign each task and reset status to open
  for (const task of unresolvedAssignedTasks) {
    await updateTask(taskListId, task.id, {
      owner: undefined,
      status: 'pending',
    })
  }

  if (unresolvedAssignedTasks.length > 0) {
    logForDebugging(
      `[Tasks] Unassigned ${unresolvedAssignedTasks.length} task(s) from ${teammateName}`,
    )
  }

  // Build notification message
  const actionVerb =
    reason === 'terminated' ? 'was terminated' : 'has shut down'
  let notificationMessage = `${teammateName} ${actionVerb}.`
  if (unresolvedAssignedTasks.length > 0) {
    const taskList = unresolvedAssignedTasks
      .map(t => `#${t.id} "${t.subject}"`)
      .join(', ')
    notificationMessage += ` ${unresolvedAssignedTasks.length} task(s) were unassigned: ${taskList}. Use TaskList to check availability and TaskUpdate with owner to reassign them to idle teammates.`
  }

  return {
    unassignedTasks: unresolvedAssignedTasks.map(t => ({
      id: t.id,
      subject: t.subject,
    })),
    notificationMessage,
  }
}

export const DEFAULT_TASKS_MODE_TASK_LIST_ID = 'tasklist'
