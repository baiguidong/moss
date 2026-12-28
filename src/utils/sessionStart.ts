import { dirname } from 'path'
import { withPrintResumeSession } from '../cli/printResume.js'
import { getMainThreadAgentType } from '../bootstrap/state.js'
import type { HookResultMessage, Message } from '../types/message.js'
import { createAttachmentMessage } from './attachments.js'
import { isBareMode } from './envUtils.js'
import { invalidateSessionEnvCache } from './sessionEnvironment.js'
import { updateWatchPaths } from './hooks/fileChangedWatcher.js'
import { executeSessionStartHooks, executeSetupHooks } from './hooks.js'

type SessionStartHooksOptions = {
  sessionId?: string
  agentType?: string
  model?: string
  forceSyncExecution?: boolean
}

// Set by processSessionStartHooks when a hook emits initialUserMessage;
// consumed once by takeInitialUserMessage. This side channel avoids changing
// the Promise<HookResultMessage[]> return type that main.tsx and print.ts
// both already await on (sessionStartHooksPromise is kicked in main.tsx and
// joined later — rippling a structural return-type change through that
// handoff would touch five callsites for what is a print-mode-only value).
let pendingInitialUserMessage: string | undefined

export function takeInitialUserMessage(): string | undefined {
  const v = pendingInitialUserMessage
  pendingInitialUserMessage = undefined
  return v
}

export function runCliForkHooks() {
  // --fork-session keeps the fresh session ID selected at CLI startup.
  return processSessionStartHooks('fork')
}

export function runCliResumeHooks(
  sessionId: string,
  fullPath?: string,
  options?: Pick<SessionStartHooksOptions, 'agentType' | 'model'> & { fork?: boolean },
) {
  // The CLI switches the active session only after loading its history.
  return withPrintResumeSession(sessionId, fullPath ? dirname(fullPath) : null, async () => {
    try {
      return await processSessionStartHooks(options?.fork ? 'fork' : 'resume', {
        sessionId, agentType: options?.agentType, model: options?.model,
      })
    } finally {
      invalidateSessionEnvCache()
    }
  })
}

function startContext(message: Message): string | undefined {
  if (message.type !== 'attachment') return
  const a = message.attachment
  if ((a.type === 'hook_success' || a.type === 'hook_additional_context') &&
      a.hookEvent === 'SessionStart' && a.content.length) {
    return JSON.stringify([a.type, a.content])
  }
}

// Hooks still run on every resume. Only suppress context already present in
// the latest SessionStart group, never output from an earlier compacted turn.
export function appendResumeHooks(messages: Message[], hooks: HookResultMessage[]): void {
  if (!hooks.length) return
  const previous = new Map<string, number>()
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!
    if (m.type === 'system' && m.subtype === 'compact_boundary') break
    if (previous.size && (m.type === 'user' || m.type === 'assistant')) break
    const key = startContext(m)
    if (key) previous.set(key, (previous.get(key) ?? 0) + 1)
  }
  for (const hook of hooks) {
    const key = startContext(hook)
    const count = key ? previous.get(key) : 0
    if (key && count) previous.set(key, count - 1)
    else messages.push(hook)
  }
}

// Note to CLAUDE: do not add ANY "warmup" logic. It is **CRITICAL** that you do not add extra work on startup.
export async function processSessionStartHooks(
  source: 'startup' | 'resume' | 'fork' | 'clear' | 'compact',
  {
    sessionId,
    agentType,
    model,
    forceSyncExecution,
  }: SessionStartHooksOptions = {},
): Promise<HookResultMessage[]> {
  if (isBareMode()) {
    return []
  }
  const hookMessages: HookResultMessage[] = []
  const additionalContexts: string[] = []
  const allWatchPaths: string[] = []

  // Execute SessionStart hooks, ignoring blocking errors
  // Use the provided agentType or fall back to the one stored in bootstrap state
  const resolvedAgentType = agentType ?? getMainThreadAgentType()
  for await (const hookResult of executeSessionStartHooks(
    source,
    sessionId,
    resolvedAgentType,
    model,
    undefined,
    undefined,
    forceSyncExecution,
  )) {
    if (hookResult.message) {
      hookMessages.push(hookResult.message)
    }
    if (
      hookResult.additionalContexts &&
      hookResult.additionalContexts.length > 0
    ) {
      additionalContexts.push(...hookResult.additionalContexts)
    }
    if (hookResult.initialUserMessage) {
      pendingInitialUserMessage = hookResult.initialUserMessage
    }
    if (hookResult.watchPaths && hookResult.watchPaths.length > 0) {
      allWatchPaths.push(...hookResult.watchPaths)
    }
  }

  if (allWatchPaths.length > 0) {
    updateWatchPaths(allWatchPaths)
  }

  // If hooks provided additional context, add it as a message
  if (additionalContexts.length > 0) {
    const contextMessage = createAttachmentMessage({
      type: 'hook_additional_context',
      content: additionalContexts,
      hookName: 'SessionStart',
      toolUseID: 'SessionStart',
      hookEvent: 'SessionStart',
    })
    hookMessages.push(contextMessage)
  }

  return hookMessages
}

export async function processSetupHooks(
  trigger: 'init' | 'maintenance',
  { forceSyncExecution }: { forceSyncExecution?: boolean } = {},
): Promise<HookResultMessage[]> {
  if (isBareMode()) {
    return []
  }
  const hookMessages: HookResultMessage[] = []
  const additionalContexts: string[] = []

  for await (const hookResult of executeSetupHooks(
    trigger,
    undefined,
    undefined,
    forceSyncExecution,
  )) {
    if (hookResult.message) {
      hookMessages.push(hookResult.message)
    }
    if (
      hookResult.additionalContexts &&
      hookResult.additionalContexts.length > 0
    ) {
      additionalContexts.push(...hookResult.additionalContexts)
    }
  }

  if (additionalContexts.length > 0) {
    const contextMessage = createAttachmentMessage({
      type: 'hook_additional_context',
      content: additionalContexts,
      hookName: 'Setup',
      toolUseID: 'Setup',
      hookEvent: 'Setup',
    })
    hookMessages.push(contextMessage)
  }

  return hookMessages
}
