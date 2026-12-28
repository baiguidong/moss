import { getSessionRuntimeContext } from '../../utils/sessionIdContext.js'
import { DEFAULT_CRON_JITTER_CONFIG, getDesktopCronHostId, hasCronTasksSync } from '../../utils/cronTasks.js'
import { isEnvTruthy } from '../../utils/envUtils.js'

export const DEFAULT_MAX_AGE_DAYS =
  DEFAULT_CRON_JITTER_CONFIG.recurringMaxAgeMs / (24 * 60 * 60 * 1000)

/**
 * Local gate for cron scheduling. The build controls availability through
 * AGENT_TRIGGERS; this environment override can disable it at runtime.
 */
export function isCronEnabled(): boolean {
  return !isEnvTruthy(process.env.CLAUDE_CODE_DISABLE_CRON)
}

export function canManageCronTasks(): boolean {
  if (isCronEnabled()) return true
  // Disabled CLI sessions may clean up the current project's saved jobs.
  return !getSessionRuntimeContext()?.cron && !getDesktopCronHostId() && hasCronTasksSync()
}

/**
 * CLI feature gate for disk-persistent cron tasks. Desktop and cloud
 * scheduling persist independently of this flag.
 */
export function isDurableCronEnabled(): boolean {
  return isCronEnabled()
}

export const CRON_CREATE_TOOL_NAME = 'CronCreate'
export const CRON_DELETE_TOOL_NAME = 'CronDelete'
export const CRON_LIST_TOOL_NAME = 'CronList'

export function buildCronCreateDescription(durableEnabled: boolean): string {
  if (getSessionRuntimeContext()?.cron) return 'Schedule a persistent prompt on Moss Server, including when desktop is offline.'
  if (getDesktopCronHostId()) return 'Schedule a prompt through Moss Desktop. Survives app restarts by default; expires_at limits its validity without a separate cleanup task.'
  return durableEnabled
    ? 'Schedule a prompt to run at a future time — either recurring on a cron schedule, or once at a specific time. Pass durable: true to persist to .moss/scheduled_tasks.json; otherwise session-only.'
    : 'Schedule a prompt to run at a future time within this Claude session — either recurring on a cron schedule, or once at a specific time.'
}

export function buildCronCreatePrompt(durableEnabled: boolean): string {
  if (getSessionRuntimeContext()?.cron) return `Schedule a persistent cloud task on Moss Server. Use a standard five-field cron and timezone (IANA, e.g. Asia/Shanghai); if omitted, server timezone applies.
All cloud tasks survive session/server restarts regardless of durable. Recurring tasks continue until cancelled; there is no seven-day expiry. One-shot tasks are removed after successful completion.
Each task runs in its own reusable conversation with the source workspace and runtime configuration, without copying source chat history. Put all necessary instructions in prompt.
The desktop can be offline. Desktop-dependent tools are unavailable; operations requiring human confirmation pause the task. Missed occurrences coalesce into one run. Failed/interrupted runs pause for manual retry.
Returns a task ID for CronDelete. The desktop cloud task list shows status and the execution conversation.`
  if (getDesktopCronHostId()) {
    return `Schedule a recurring or one-shot prompt through Moss Desktop using a standard 5-field cron expression in the computer's local timezone.
The desktop app must be running, but its window may be closed. The scheduler creates a separate execution conversation with the owner's workspace, project, connectors and permission mode; include the instructions needed to perform the task in prompt.
All desktop tasks persist across app restarts. There is no session-only desktop task; durable is ignored. A short interval or "today only" does not change persistence.
For "today only", "until tonight", or another end date/time, create ONE task with expires_at (ISO 8601 including the local UTC offset). For example, every 5 minutes on 2026-11-04 in Asia/Shanghai: cron: "*/5 * * * *", recurring: true, durable: true, expires_at: "2026-11-05T00:00:00+08:00". The deadline is exclusive; the scheduler stops new runs at that instant, including after restart or missed occurrences, and retains the task as expired.
Do not create a second CronDelete/cleanup task or put date-checking instructions into the reminder prompt. Keep prompt focused on the requested reminder. Preserve the user's end date; never substitute an app restart for that date.
Missed occurrences are coalesced into one catch-up execution. A busy task waits until its execution conversation is free. A failed or interrupted execution pauses the task for manual review/retry; one-shot tasks are removed only after success.
recurring: false runs once at the next matching date. Pin the minute, hour, day and month for a specific reminder. Without expires_at, recurring tasks expire after ${DEFAULT_MAX_AGE_DAYS} days. Confirm the actual end time when supplied; otherwise tell the user about the default limit.
Returns a job ID for ${CRON_DELETE_TOOL_NAME}.`
  }
  const durabilitySection = durableEnabled
    ? `## Durability

By default (durable: false) the job lives only in this Claude session — nothing is written to disk, and the job is gone when Claude exits. Pass durable: true to write to .moss/scheduled_tasks.json so the job survives restarts. Only use durable: true when the user explicitly asks for the task to persist ("keep doing this every day", "set this up permanently"). Most "remind me in 5 minutes" / "check back in an hour" requests should stay session-only.`
    : `## Session-only

Jobs live only in this Claude session — nothing is written to disk, and the job is gone when Claude exits.`

  const durableRuntimeNote = durableEnabled
    ? 'Durable jobs persist to .moss/scheduled_tasks.json and survive session restarts — on next launch they resume automatically. One-shot durable tasks that were missed while the REPL was closed are surfaced for catch-up. Session-only jobs die with the process. '
    : ''

  return `Schedule a prompt to be enqueued at a future time. Use for both recurring schedules and one-shot reminders.

Uses standard 5-field cron in the user's local timezone: minute hour day-of-month month day-of-week. "0 9 * * *" means 9am local — no timezone conversion needed.

## One-shot tasks (recurring: false)

For "remind me at X" or "at <time>, do Y" requests — fire once then auto-delete.
Pin minute/hour/day-of-month/month to specific values:
  "remind me at 2:30pm today to check the deploy" → cron: "30 14 <today_dom> <today_month> *", recurring: false
  "tomorrow morning, run the smoke test" → cron: "57 8 <tomorrow_dom> <tomorrow_month> *", recurring: false

## Recurring jobs (recurring: true, the default)

For "every N minutes" / "every hour" / "weekdays at 9am" requests:
  "*/5 * * * *" (every 5 min), "0 * * * *" (hourly), "0 9 * * 1-5" (weekdays at 9am local)

## Avoid the :00 and :30 minute marks when the task allows it

Every user who asks for "9am" gets \`0 9\`, and every user who asks for "hourly" gets \`0 *\` — which means requests from across the planet land on the API at the same instant. When the user's request is approximate, pick a minute that is NOT 0 or 30:
  "every morning around 9" → "57 8 * * *" or "3 9 * * *" (not "0 9 * * *")
  "hourly" → "7 * * * *" (not "0 * * * *")
  "in an hour or so, remind me to..." → pick whatever minute you land on, don't round

Only use minute 0 or 30 when the user names that exact time and clearly means it ("at 9:00 sharp", "at half past", coordinating with a meeting). When in doubt, nudge a few minutes early or late — the user will not notice, and the fleet will.

${durabilitySection}

## Runtime behavior

Jobs only fire while the REPL is idle (not mid-query). ${durableRuntimeNote}The scheduler adds a small deterministic jitter on top of whatever you pick: recurring tasks fire up to 10% of their period late (max 15 min); one-shot tasks landing on :00 or :30 fire up to 90 s early. Picking an off-minute is still the bigger lever.

Recurring tasks auto-expire after ${DEFAULT_MAX_AGE_DAYS} days — they fire one final time, then are deleted. This bounds session lifetime. Tell the user about the ${DEFAULT_MAX_AGE_DAYS}-day limit when scheduling recurring jobs.

Returns a job ID you can pass to ${CRON_DELETE_TOOL_NAME}.`
}

export const CRON_DELETE_DESCRIPTION = 'Cancel a scheduled cron job by ID'
export function buildCronDeletePrompt(durableEnabled: boolean): string {
  if (getSessionRuntimeContext()?.cron) return 'Cancel a cloud scheduled task owned by this conversation.'
  if (getDesktopCronHostId()) return 'Cancel a scheduled task owned by this conversation in Moss Desktop.'
  return durableEnabled
    ? `Cancel a cron job previously scheduled with ${CRON_CREATE_TOOL_NAME}. Removes it from .moss/scheduled_tasks.json (durable jobs) or the in-memory session store (session-only jobs).`
    : `Cancel a cron job previously scheduled with ${CRON_CREATE_TOOL_NAME}. Removes it from the in-memory session store.`
}

export const CRON_LIST_DESCRIPTION = 'List scheduled cron jobs'
export function buildCronListPrompt(durableEnabled: boolean): string {
  if (getSessionRuntimeContext()?.cron) return 'List cloud scheduled tasks owned by this conversation, including paused tasks and errors.'
  if (getDesktopCronHostId()) return 'List tasks owned by this conversation in Moss Desktop, including paused and expired tasks. All tasks survive app restarts.'
  return durableEnabled
    ? `List all cron jobs scheduled via ${CRON_CREATE_TOOL_NAME}, both durable (.moss/scheduled_tasks.json) and session-only.`
    : `List all cron jobs scheduled via ${CRON_CREATE_TOOL_NAME} in this session.`
}
