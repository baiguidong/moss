import type { Readable } from 'node:stream'
import type { HOOK_EVENTS } from '../../entrypoints/sdk/coreTypes.js'
import type { SchemaHookJSONOutput } from '../../types/hooks.js'

type HookEvent = (typeof HOOK_EVENTS)[number]

const QUIET_WINDOW_MS = 500
const MAX_DRAIN_MS = 10_000

function waitForStream(stream: Readable): Promise<void> {
  return new Promise(resolve => {
    const settled = () => {
      stream.off('end', settled)
      stream.off('close', settled)
      resolve()
    }
    if (stream.readableEnded || stream.closed) return settled()
    stream.once('end', settled)
    stream.once('close', settled)
  })
}

// A child of the hook can inherit both pipes. Its next write is not part of
// the synchronous hook result once the hook has exited and the pipes go quiet.
export function observeHookStreams(stdout: Readable, stderr: Readable) {
  const streamsSettled = Promise.all([waitForStream(stdout), waitForStream(stderr)]).then(() => true)
  let generation = 0
  return {
    recordData() { generation++ },
    async drain() {
      const started = Date.now()
      for (;;) {
        const snapshot = generation
        let timer: ReturnType<typeof setTimeout> | undefined
        const quietWindow = new Promise<boolean>(resolve => {
          timer = setTimeout(resolve, QUIET_WINDOW_MS, false)
        })
        const settled = await Promise.race([streamsSettled, quietWindow])
        clearTimeout(timer)
        if (settled || Date.now() - started >= MAX_DRAIN_MS) break
        if (generation !== snapshot) continue
        await new Promise<void>(resolve => setImmediate(resolve))
        if (generation === snapshot) break
      }
      return {
        stdioIncomplete: !stdout.readableEnded || !stderr.readableEnded,
        closedWithoutEnd: (stdout.closed && !stdout.readableEnded) || (stderr.closed && !stderr.readableEnded),
      }
    },
  }
}

export const blockingIncompleteHookEvents = new Set<HookEvent>([
  'PreToolUse', 'PermissionRequest', 'UserPromptSubmit', 'ConfigChange', 'Elicitation',
  'ElicitationResult', 'TaskCreated', 'PreCompact',
])
const topLevelFields = new Set([
  'continue', 'suppressOutput', 'stopReason', 'decision', 'systemMessage', 'terminalSequence',
  'reason', 'metrics', 'rewakeSummary', 'hookSpecificOutput',
])
const eventFields = new Set([
  'hookEventName', 'permissionDecision', 'permissionDecisionReason', 'additionalContext', 'decision',
  'action', 'content', 'suppressOriginalPrompt', 'retry',
])
const stopOrPostEvents = new Set<HookEvent>([
  'Stop', 'SubagentStop', 'StopFailure', 'TaskCompleted', 'TeammateIdle', 'PostToolUse', 'PostToolUseFailure',
])

// An incomplete capture can still contain a complete, restrictive document.
// Check the parsed protocol fields before allowing it to control the turn.
export function canUseIncompleteDocument(json: SchemaHookJSONOutput, event: HookEvent, status: number): boolean {
  if ('async' in json) return true
  if (json.decision === 'approve' || (json.decision === 'block' && stopOrPostEvents.has(event))) return false
  if (Object.keys(json).some(key => !topLevelFields.has(key))) return false
  const fields = json.hookSpecificOutput
  if (!fields) return true
  if ('permissionDecision' in fields && fields.permissionDecision === 'allow') return false
  if ('decision' in fields && fields.decision?.behavior === 'allow') return false
  if ('action' in fields && fields.action === 'accept') return false
  if ('retry' in fields && fields.retry === true) return false
  if ('additionalContext' in fields && fields.additionalContext !== undefined &&
      !(status === 0 && (event === 'UserPromptSubmit' || event === 'SessionStart'))) return false
  return Object.keys(fields).every(key => eventFields.has(key))
}

export function incompleteHookError(
  text: string,
  json: SchemaHookJSONOutput | undefined,
  event: HookEvent,
  status: number,
  closedWithoutEnd?: boolean,
): string | undefined {
  if (status === 2 || (json && canUseIncompleteDocument(json, event, status))) return
  if (closedWithoutEnd) return 'hook stdio closed before end-of-stream, so part of its output may have been discarded; refusing to read the capture as a clean verdict'
  if (json) return 'hook output parsed as a document that grants, rewrites or injects, but its stdio went quiet before end-of-stream and a dropped later document could have changed it; refusing to honor the suspect capture'
  if (text.trimStart().startsWith('{')) return 'hook output opens a JSON payload that never completed before its stdio went quiet; refusing to read the partial capture as a verdict'
}
