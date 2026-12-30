// Pure type + type guard for LocalShellTask state.
// Extracted from LocalShellTask.tsx so non-React consumers (stopTask.ts via
// print.ts) don't pull React/ink into the module graph.

import type { SetAppState, TaskStateBase } from '../../Task.js'
import type { AgentId } from '../../types/ids.js'
import type { ShellCommand } from '../../utils/ShellCommand.js'

export type LocalShellTaskState = TaskStateBase & {
  type: 'local_bash' // Keep as 'local_bash' for backward compatibility with persisted session state
  command: string
  result?: {
    code: number
    interrupted: boolean
  }
  completionStatusSentInAttachment: boolean
  shellCommand: ShellCommand | null
  unregisterCleanup?: () => void
  cleanupTimeoutId?: NodeJS.Timeout
  // Track what we last reported for computing deltas (total lines from TaskOutput)
  lastReportedTotalLines: number
  // Whether the task has been backgrounded (false = foreground running, true = backgrounded)
  isBackgrounded: boolean
  queuedHandoff?: boolean
  /** Stop has been requested and completion handlers must wait for confirmation. */
  stopRequested?: boolean
  stopStatus?: 'stop_failed' | 'unknown'
  stopError?: string
  // Agent that spawned this task. Used to kill orphaned bash tasks when the
  // agent exits (see killShellTasksForAgent). Undefined = main thread.
  agentId?: AgentId
}

export function isLocalShellTask(task: unknown): task is LocalShellTaskState {
  return (
    typeof task === 'object' &&
    task !== null &&
    'type' in task &&
    task.type === 'local_bash'
  )
}

export function markShellUnconfirmed(id: string, command: ShellCommand, setAppState: SetAppState) {
  setAppState(state => {
    const task = state.tasks[id]
    if (!isLocalShellTask(task) || task.shellCommand !== command || task.status !== 'running') return state
    return { ...state, tasks: { ...state.tasks, [id]: {
      ...task, stopStatus: 'unknown' as const, stopError: command.managed?.row.error,
    } } }
  })
}
