import { z } from 'zod/v4'
import type { AppState } from '../../state/AppState.js'
import { buildTool, type ToolDef } from '../../Tool.js'
import { stopTask } from '../../tasks/stopTask.js'
import { recoveredShell, visibleToCaller } from '../../tasks/backgroundShells.js'
import { lazySchema } from '../../utils/lazySchema.js'
import { jsonStringify } from '../../utils/slowOperations.js'
import { DESCRIPTION, TASK_STOP_TOOL_NAME } from './prompt.js'
import { renderToolResultMessage, renderToolUseMessage } from './UI.js'

const inputSchema = lazySchema(() =>
  z.strictObject({
    task_id: z
      .string()
      .optional()
      .describe('The ID of the background task or name of the background agent to stop'),
    // shell_id is accepted for backward compatibility with the deprecated KillShell tool
    shell_id: z.string().optional().describe('Deprecated: use task_id instead'),
  }),
)
type InputSchema = ReturnType<typeof inputSchema>

const outputSchema = lazySchema(() =>
  z.object({
    message: z.string().describe('Status message about the operation'),
    task_id: z.string().describe('The ID of the task that was stopped'),
    task_type: z.string().describe('The type of the task that was stopped'),
    // Optional: tool outputs are persisted to transcripts and replayed on --resume
    // without re-validation, so sessions from before this field was added lack it.
    command: z
      .string()
      .optional()
      .describe('The command or description of the stopped task'),
  }),
)
type OutputSchema = ReturnType<typeof outputSchema>

export type Output = z.infer<OutputSchema>

function resolveTaskId(id: string, state: AppState): string {
  if (!state.tasks || Object.hasOwn(state.tasks, id)) return id
  const agentId = state.agentNameRegistry?.get(id)
  if (!agentId || !Object.hasOwn(state.tasks, agentId)) return id
  const task = state.tasks[agentId]
  return task?.type === 'local_agent' && task.isBackgrounded ? agentId : id
}

function backgroundAgentHint(state: AppState): string {
  if (!state.tasks) return ''
  const names = new Map<string, string>()
  for (const [name, id] of state.agentNameRegistry ?? []) {
    if (!Object.hasOwn(state.tasks, name)) names.set(id, name)
  }
  const named: string[] = []
  const anonymous: string[] = []
  for (const id of Object.keys(state.tasks)) {
    const task = state.tasks[id]
    if (task?.type !== 'local_agent' || !task.isBackgrounded || task.status !== 'running') continue
    const name = names.get(id)
    if (name) named.push(name)
    else anonymous.push(`${id} (${task.description})`)
  }
  return (named.length ? `. Named agents running or waiting: ${named.join(', ')}` : '') +
    (anonymous.length ? `. Background agents running or waiting: ${anonymous.join(', ')}` : '')
}

export const TaskStopTool = buildTool({
  name: TASK_STOP_TOOL_NAME,
  searchHint: 'kill a running background task',
  // KillShell is the deprecated name - kept as alias for backward compatibility
  // with existing transcripts and SDK users
  aliases: ['KillShell'],
  maxResultSizeChars: 100_000,
  userFacingName: () => 'Stop Task',
  get inputSchema(): InputSchema {
    return inputSchema()
  },
  get outputSchema(): OutputSchema {
    return outputSchema()
  },
  isConcurrencySafe() {
    return true
  },
  async validateInput({ task_id, shell_id }, { getAppState, agentId }) {
    // Support both task_id and shell_id (deprecated KillShell compat)
    const id = task_id ?? shell_id
    if (!id) {
      return {
        result: false,
        message: 'Missing required parameter: task_id',
        errorCode: 1,
      }
    }

    const appState = getAppState()
    const taskId = resolveTaskId(id, appState)
    const task = appState.tasks && Object.hasOwn(appState.tasks, taskId)
      ? appState.tasks[taskId]
      : undefined

    if (!task && await recoveredShell(taskId, agentId)) return { result: true }
    if (!task || !visibleToCaller(task, agentId)) {
      return {
        result: false,
        message: `No task found with ID: ${id}${backgroundAgentHint(appState)}`,
        errorCode: 1,
      }
    }

    if (task.status !== 'running' && !(task.type === 'local_bash' && task.status === 'killed')) {
      return {
        result: false,
        message: `Task ${id} is not running (status: ${task.status})`,
        errorCode: 3,
      }
    }

    return { result: true }
  },
  async description() {
    return 'Stop a running background task by ID or agent name'
  },
  async prompt() {
    return DESCRIPTION
  },
  mapToolResultToToolResultBlockParam(output, toolUseID) {
    return {
      tool_use_id: toolUseID,
      type: 'tool_result',
      content: jsonStringify(output),
    }
  },
  renderToolUseMessage,
  renderToolResultMessage,
  async call(
    { task_id, shell_id },
    { getAppState, setAppState, agentId },
  ) {
    // Support both task_id and shell_id (deprecated KillShell compat)
    const id = task_id ?? shell_id
    if (!id) {
      throw new Error('Missing required parameter: task_id')
    }

    const resolvedId = resolveTaskId(id, getAppState())
    const task = getAppState().tasks?.[resolvedId]
    if (!visibleToCaller(task, agentId)) throw new Error('No task found')
    if (!task) {
      const recovered = await recoveredShell(resolvedId, agentId)
      if (!recovered) throw new Error('No task found')
      const row = await recovered.stop()
      return { data: { task_id: row.id, task_type: 'local_bash', message: 'Task ' + row.id + ' is ' + row.status } }
    }
    const result = await stopTask(resolvedId, {
      getAppState,
      setAppState,
    })

    return {
      data: {
        message: result.status && result.status !== 'stopped'
          ? `Task ${result.taskId} already ${result.status}`
          : `Successfully stopped task: ${result.taskId} (${result.command})`,
        task_id: result.taskId,
        task_type: result.taskType,
        command: result.command,
      },
    }
  },
} satisfies ToolDef<InputSchema, Output>)
