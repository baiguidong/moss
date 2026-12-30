import { z } from 'zod/v4'
import { buildTool, type ToolDef } from '../../Tool.js'
import { readShells, type BackgroundShell } from '../../tasks/backgroundShells.js'
import { lazySchema } from '../../utils/lazySchema.js'

const schema = lazySchema(() => z.strictObject({
  task_id: z.string().optional().describe('Look up one task, including recently finished tasks'),
  include_children: z.boolean().optional().describe('Main session only. Include tasks owned by child agents'),
  history: z.boolean().optional().describe('Include recently finished tasks'),
  status: z.enum(['starting', 'running', 'stopping', 'stop_failed', 'unknown', 'completed', 'failed', 'stopped']).optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}))

type Output = {
  state: 'available' | 'unknown'
  tasks: BackgroundShell[]
  counts: Record<string, number>
  total: number | null
  more: boolean
}

export const BackgroundTaskListTool = buildTool({
  name: 'BackgroundTaskList',
  searchHint: 'check running background shell tasks, downloads, installations and stop status',
  maxResultSizeChars: 50000,
  get inputSchema() { return schema() },
  userFacingName: () => 'Background tasks',
  async description() { return 'List or check managed background shell tasks in this session.' },
  async prompt() {
    return 'Check here before reporting progress or retrying a long-running command. Use task_id for status and BackgroundTaskStop to stop your own shell tasks. A running process does not prove bytes are advancing. A missing marker or failed monitor does not prove a download ended. Never treat unknown as zero tasks or permission to restart.'
  },
  isReadOnly: () => true,
  isConcurrencySafe: () => true,
  renderToolUseMessage: () => null,
  async call(input, context) {
    const result = await readShells(context, input.include_children, !!(input.task_id || input.history), input.task_id)
    const rows = result.tasks.filter(row => (!input.task_id || row.id === input.task_id) &&
      (!input.status || row.status === input.status))
    const counts: Record<string, number> = {}
    for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1
    const first = input.offset ?? 0
    const end = first + (input.limit ?? 25)
    return { data: {
      state: result.unavailable ? 'unknown' as const : 'available' as const,
      tasks: rows.slice(first, end), counts, total: result.unavailable ? null : rows.length,
      more: result.more || end < rows.length,
    } }
  },
  mapToolResultToToolResultBlockParam(data, tool_use_id) {
    return { type: 'tool_result', tool_use_id, content: JSON.stringify(data) }
  },
} satisfies ToolDef<ReturnType<typeof schema>, Output>)
