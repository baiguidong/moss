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
import { isLocalShellTask } from './guards.js'
import type { ShellCommand } from '../../utils/ShellCommand.js'

type SetAppStateFn = (updater: (prev: AppState) => AppState) => void

const pendingKills = new Set<string>()

export async function killTask(
  taskId: string,
  setAppState: SetAppStateFn,
  getAppState?: () => AppState,
): Promise<boolean> {
  if (pendingKills.has(taskId)) return false
  pendingKills.add(taskId)

  if (getAppState && getAppState().tasks?.[taskId]?.status !== 'running') {
    pendingKills.delete(taskId)
    return false
  }

  let shellCommand: ShellCommand | null = null
  let canKill = false
  updateTaskState(taskId, setAppState, task => {
    if (task.status !== 'running' || !isLocalShellTask(task)) {
      return task
    }
    shellCommand = task.shellCommand
    canKill = true
    return { ...task, stopRequested: true }
  })

  if (!canKill) {
    pendingKills.delete(taskId)
    return false
  }

  try {
    logForDebugging(`LocalShellTask ${taskId} kill requested`)
    if (shellCommand?.stopForShutdown) {
      const stopped = await shellCommand.stopForShutdown()
      if (!stopped) {
        logForDebugging(`LocalShellTask ${taskId} could not confirm process termination`)
        updateTaskState(taskId, setAppState, task =>
          isLocalShellTask(task) && task.status === 'running'
            ? { ...task, stopRequested: undefined }
            : task,
        )
        return false
      }
    } else {
      shellCommand?.kill()
    }

    updateTaskState(taskId, setAppState, task => {
      if (task.status !== 'running' || !isLocalShellTask(task)) return task
      task.unregisterCleanup?.()
      if (task.cleanupTimeoutId) clearTimeout(task.cleanupTimeoutId)
      try {
        task.shellCommand?.cleanup()
      } catch (error) {
        logError(error)
      }
      return {
        ...task,
        status: 'killed',
        notified: true,
        shellCommand: null,
        stopRequested: undefined,
        unregisterCleanup: undefined,
        cleanupTimeoutId: undefined,
        endTime: Date.now(),
      }
    })
    void evictTaskOutput(taskId)
    return true
  } catch (error) {
    logError(error)
    updateTaskState(taskId, setAppState, task =>
      isLocalShellTask(task) && task.status === 'running'
        ? { ...task, stopRequested: undefined }
        : task,
    )
    return false
  } finally {
    pendingKills.delete(taskId)
  }
}

export function killHandedOffShells(state: AppState, setAppState: SetAppStateFn): void {
  for (const task of Object.values(state.tasks)) {
    if (isLocalShellTask(task) && task.queuedHandoff && task.status === 'running') {
      void killTask(task.id, setAppState, () => state)
    }
  }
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
