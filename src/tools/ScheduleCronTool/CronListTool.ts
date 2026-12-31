import { z } from 'zod/v4'
import { buildTool, type ToolDef } from '../../Tool.js'
import { cronToHuman } from '../../utils/cron.js'
import { getDesktopCronHostId, listAllCronTasks, nextCliCronRun } from '../../utils/cronTasks.js'
import { getSessionRuntimeContext } from '../../utils/sessionIdContext.js'
import { truncate } from '../../utils/format.js'
import { lazySchema } from '../../utils/lazySchema.js'
import { getTeammateContext } from '../../utils/teammateContext.js'
import {
  buildCronListPrompt,
  canManageCronTasks,
  CRON_LIST_DESCRIPTION,
  CRON_LIST_TOOL_NAME,
  isDurableCronEnabled,
  isCronEnabled,
} from './prompt.js'
import { formatNextRun, renderListResultMessage, renderListToolUseMessage } from './UI.js'

const inputSchema = lazySchema(() => z.strictObject({}))
type InputSchema = ReturnType<typeof inputSchema>

const outputSchema = lazySchema(() =>
  z.object({
    jobs: z.array(
      z.object({
        id: z.string(),
        cron: z.string(),
        humanSchedule: z.string(),
        prompt: z.string(),
        recurring: z.boolean().optional(),
        durable: z.boolean().optional(),
        enabled: z.boolean().optional(),
        status: z.string().optional(),
        timezone: z.string().optional(),
        nextRunAt: z.number().nullable().optional(),
        expiresAt: z.number().optional(),
        lastError: z.string().nullable().optional(),
      }),
    ),
  }),
)
type OutputSchema = ReturnType<typeof outputSchema>
export type ListOutput = z.infer<OutputSchema>

export const CronListTool = buildTool({
  name: CRON_LIST_TOOL_NAME,
  searchHint: 'list active cron jobs',
  maxResultSizeChars: 100_000,
  get inputSchema(): InputSchema {
    return inputSchema()
  },
  get outputSchema(): OutputSchema {
    return outputSchema()
  },
  isEnabled() {
    return canManageCronTasks()
  },
  isConcurrencySafe() {
    return true
  },
  isReadOnly() {
    return true
  },
  async description() {
    return CRON_LIST_DESCRIPTION
  },
  async prompt() {
    return buildCronListPrompt(isDurableCronEnabled())
  },
  async call() {
    const allTasks = await listAllCronTasks()
    // Teammates only see their own crons; team lead (no ctx) sees all.
    const ctx = getTeammateContext()
    const tasks = ctx
      ? allTasks.filter(t => t.agentId === ctx.agentId)
      : allTasks
    const cli = !getSessionRuntimeContext()?.cron && !getDesktopCronHostId()
    const jobs = tasks.map(t => ({
      id: t.id,
      cron: t.cron,
      humanSchedule: cronToHuman(t.cron),
      prompt: t.prompt,
      ...(t.recurring ? { recurring: true } : {}),
      ...(t.durable === false ? { durable: false } : {}),
      ...(t.enabled !== undefined ? { enabled: t.enabled } : {}),
      ...(t.timezone ? { timezone: t.timezone } : {}),
      ...(cli ? { nextRunAt: nextCliCronRun(t) } : t.nextRunAt !== undefined ? { nextRunAt: t.nextRunAt } : {}),
      ...(t.expiresAt !== undefined ? { expiresAt: t.expiresAt } : {}),
      ...(t.status ? { status: t.status } : {}),
      ...(t.lastError ? { lastError: t.lastError } : {}),
    }))
    return { data: { jobs } }
  },
  mapToolResultToToolResultBlockParam(output, toolUseID) {
    const warning = isCronEnabled()
      ? ''
      : 'Scheduled tasks are turned off in this session, so these jobs will not run here. CronDelete can remove them.\n'
    return {
      tool_use_id: toolUseID,
      type: 'tool_result',
      content:
        output.jobs.length > 0
          ? warning + output.jobs
              .map(
                j =>
                  `${j.id} — ${j.humanSchedule}${j.recurring ? ' (recurring)' : ' (one-shot)'}${j.durable === false ? ' [session-only]' : ''}${j.timezone ? ` [${j.timezone}]` : ''}${j.expiresAt !== undefined ? ` [expires ${new Date(j.expiresAt).toISOString()}]` : ''}${j.enabled === false ? ' [paused]' : ''}${j.status ? ` [${j.status}]` : ''}${j.nextRunAt != null && j.enabled !== false && isCronEnabled() ? `, next run ${formatNextRun(j.nextRunAt)}` : ''}: ${truncate(j.prompt, 80, true)}${j.lastError ? `; error: ${j.lastError}` : ''}`,
              )
              .join('\n')
          : 'No scheduled jobs.',
    }
  },
  renderToolUseMessage: renderListToolUseMessage,
  renderToolResultMessage: renderListResultMessage,
} satisfies ToolDef<InputSchema, ListOutput>)
