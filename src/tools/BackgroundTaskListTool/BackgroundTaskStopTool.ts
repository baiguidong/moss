import { z } from 'zod/v4'
import { buildTool, type ToolDef } from '../../Tool.js'
import { recoveredShell } from '../../tasks/backgroundShells.js'
import { isLocalShellTask } from '../../tasks/LocalShellTask/guards.js'
import { stopTask } from '../../tasks/stopTask.js'
import { lazySchema } from '../../utils/lazySchema.js'

const schema = lazySchema(() => z.strictObject({
  task_ids: z.array(z.string().min(1)).min(1).max(20)
    .describe('Explicit IDs returned by BackgroundTaskList for your own shell tasks'),
}))

type Result = { id: string; status: string; error?: string }

export const BackgroundTaskStopTool = buildTool({
  name: 'BackgroundTaskStop',
  searchHint: 'stop one or more of your own managed shell tasks',
  maxResultSizeChars: 10000,
  get inputSchema() { return schema() },
  userFacingName: () => 'Stop background commands',
  async description() { return 'Stop selected shell tasks started by this agent.' },
  async prompt() {
    return 'Only stop tasks you own, by explicit task IDs. Verify each result. Do not restart tasks with unknown or stop_failed status.'
  },
  isConcurrencySafe: () => false,
  renderToolUseMessage(input) { return input.task_ids?.join(', ') || null },
  async call(input, context) {
    const tasks = context.getAppState().tasks ?? {}
    const owner = context.agentId || 'root'
    const targets = [...new Set(input.task_ids)].map(id => ({ id, task: tasks[id] }))
    const results = await Promise.all(targets.map(async ({ id, task }): Promise<Result> => {
      const missing = { id, status: 'unavailable', error: 'No matching background shell in this scope' }
      try {
        if (!task) {
          const saved = await recoveredShell(id, owner)
          if (!saved) return missing
          return { id, status: (await saved.stop()).status }
        }
        if (!isLocalShellTask(task) || !task.isBackgrounded || (task.agentId || 'root') !== owner) return missing
        const current = context.getAppState().tasks[id]
        if (!isLocalShellTask(current) || current.shellCommand !== task.shellCommand) return missing
        const result = await stopTask(id, context)
        return { id, status: result.status || 'unknown' }
      } catch {
        const current = context.getAppState().tasks[id]
        return { id, status: isLocalShellTask(current) ? current.stopStatus || 'unknown' : 'unknown',
          error: 'Could not verify termination. Check BackgroundTaskList.' }
      }
    }))
    return { data: { results } }
  },
  mapToolResultToToolResultBlockParam(data, tool_use_id) {
    return { type: 'tool_result', tool_use_id, content: JSON.stringify(data) }
  },
} satisfies ToolDef<ReturnType<typeof schema>, { results: Result[] }>)
