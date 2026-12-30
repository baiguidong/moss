// Pure (non-React) kill helpers for LocalShellTask.
// Extracted so runAgent.ts can kill agent-scoped bash tasks without pulling
// React/Ink into its module graph (same rationale as guards.ts).

import type { AppState } from '../../state/AppState.js'
import type { AgentId } from '../../types/ids.js'
import { getSessionIdContext } from '../../utils/sessionIdContext.js'
import { logForDebugging } from '../../utils/debug.js'
import { logError } from '../../utils/log.js'
import { dequeueAllMatching } from '../../utils/messageQueueManager.js'
import { evictTaskOutput } from '../../utils/task/diskOutput.js'
import { updateTaskState } from '../../utils/task/framework.js'
import { emitTaskTerminatedSdk } from '../../utils/sdkEventQueue.js'
import { isLocalShellTask } from './guards.js'
import type { ShellCommand } from '../../utils/ShellCommand.js'

type SetAppStateFn = (updater: (prev: AppState) => AppState) => void

const pendingKills = new WeakMap<ShellCommand, Promise<boolean>>()

export function killTask(
  taskId: string,
  setAppState: SetAppStateFn,
  getAppState?: () => AppState,
): Promise<boolean> {
  let current = getAppState?.().tasks?.[taskId]
  if (!getAppState) {
    setAppState(state => {
      current = state.tasks?.[taskId]
      return state
    })
  }
  if (!isLocalShellTask(current) || current.status !== 'running') {
    return Promise.resolve(current?.status === 'killed')
  }
  const command = current.shellCommand
  if (!command) return Promise.resolve(false)
  const pending = pendingKills.get(command)
  if (pending) return pending

  const result = Promise.resolve().then(async () => {
    let stopped = false
    let detail = 'Unable to verify that the process group stopped'
    try {
      stopped = !!(await command.stopForShutdown?.())
    } catch (error) {
      logError(error)
      if (error instanceof Error) detail = error.message
    }
    const row = command.managed?.row
    const failed = row?.status === 'stop_failed'
    let committed = false
    updateTaskState(taskId, setAppState, task => {
      if (!isLocalShellTask(task) || task.shellCommand !== command || task.status !== 'running') return task
      if (!stopped) {
        return {
          ...task, stopRequested: undefined, stopStatus: failed ? 'stop_failed' : 'unknown',
          stopError: row?.error || detail,
        }
      }
      committed = true
      const status = row?.status === 'completed' || row?.status === 'failed' ? row.status : 'killed'
      return {
        ...task, status, notified: true, shellCommand: null, stopRequested: undefined,
        stopError: undefined, stopStatus: undefined,
        unregisterCleanup: undefined, cleanupTimeoutId: undefined, endTime: row?.endTime ?? Date.now(),
        ...(row?.exitCode != null && { result: { code: row.exitCode, interrupted: status === 'killed' } }),
      }
    })
    if (committed) {
      emitTaskTerminatedSdk(taskId, row?.status === 'completed' || row?.status === 'failed' ? row.status : 'stopped', {
        toolUseId: current.toolUseId,
        summary: row?.description || current.description,
      })
      current?.unregisterCleanup?.()
      if (current?.cleanupTimeoutId) clearTimeout(current.cleanupTimeoutId)
      try { command.cleanup() } catch (error) { logError(error) }
      void evictTaskOutput(taskId)
    }
    return stopped && committed
  }).finally(() => { pendingKills.delete(command) })
  pendingKills.set(command, result)
  updateTaskState(taskId, setAppState, task =>
    isLocalShellTask(task) && task.shellCommand === command && task.status === 'running'
      ? { ...task, stopRequested: true, stopStatus: undefined, stopError: undefined }
      : task,
  )
  return result
}

export async function killHandedOffShells(state: AppState, setAppState: SetAppStateFn): Promise<void> {
  const stops: Promise<boolean>[] = []
  for (const task of Object.values(state.tasks)) {
    if (isLocalShellTask(task) && task.queuedHandoff && task.status === 'running') {
      stops.push(killTask(task.id, setAppState, () => state))
    }
  }
  await Promise.all(stops)
}

/**
 * Kill all running bash tasks spawned by a given agent.
 * Called from runAgent.ts finally block so background processes don't outlive
 * the agent that started them (prevents 10-day fake-logs.sh zombies).
 */
export async function killShellTasksForAgent(
  agentId: AgentId,
  getAppState: () => AppState,
  setAppState: SetAppStateFn,
): Promise<void> {
  const tasks = getAppState().tasks ?? {}
  for (const [taskId, task] of Object.entries(tasks)) {
    if (
      isLocalShellTask(task) &&
      task.agentId === agentId &&
      task.status === 'running'
    ) {
      logForDebugging(
        `killShellTasksForAgent: killing orphaned shell task ${taskId} (agent ${agentId} exiting)`,
      )
      await killTask(taskId, setAppState, getAppState)
    }
  }
  // Purge any queued notifications addressed to this agent. Its query loop
  // has exited and will not drain them, and late notifications have no live
  // consumer to match the agent ID.
  const owner = getSessionIdContext()
  dequeueAllMatching(cmd => cmd.agentId === agentId && (!owner || cmd.sessionId === owner))
}
