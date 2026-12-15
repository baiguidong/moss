import type { UUID } from 'node:crypto'
import type { ToolUseContext } from '../Tool.js'
import { getSessionId } from '../bootstrap/state.js'
import { getSessionRuntimeContext } from '../utils/sessionIdContext.js'
import { stopHookBlockLimit } from './stopHookLimit.js'

const limitedEvents = new Set([
  'UserPromptSubmit', 'SessionStart', 'InstructionsLoaded', 'PreCompact',
  'PostCompact', 'SubagentStop', 'MessageDisplay', 'Stop', 'StopFailure',
])

export class HookWakeState {
  private readonly counts = new Map<string, number>()
  private readonly pending = new Set<string>()
  private readonly held: { uuid: UUID; value: string }[] = []
  private notify?: ToolUseContext['addNotification']

  resetCounts(): void {
    this.counts.clear()
  }

  shouldWake(event: string, command: string, elapsed: number, limit: number): boolean {
    if (limit <= 0 || !limitedEvents.has(event)) return true
    const key = `${event} ${command}`
    if (elapsed >= 2000) this.counts.delete(key)
    else this.counts.set(key, (this.counts.get(key) ?? 0) + 1)
    let total = 0
    for (const count of this.counts.values()) total += count
    return total <= limit || elapsed >= 60000
  }

  register(event: string, command: string, elapsed: number, uuid: UUID, value: string): boolean {
    const limit = stopHookBlockLimit(process.env.CLAUDE_CODE_STOP_HOOK_BLOCK_CAP)
    if (!this.shouldWake(event, command, elapsed, limit)) {
      this.held.push({ uuid, value })
      if (this.held.length === 1) {
        this.notify?.({
          key: 'hook-wake-limit',
          priority: 'immediate',
          text: 'Background hooks reached their wake limit. Output will be included with your next message.',
        })
      }
      return false
    }
    this.pending.add(uuid)
    return true
  }

  beginTurn(messages: readonly { type: string; uuid: string }[], notify?: ToolUseContext['addNotification']) {
    this.notify = notify
    // Use the local receipt identity, never text supplied by the model or user.
    let active = false
    for (let i = messages.length - 1; this.pending.size && i >= 0; i--) {
      const message = messages[i]!
      if (message.type === 'assistant') break
      if (message.type === 'user' && this.pending.delete(message.uuid)) active = true
    }
    if (!active) this.resetCounts()
    return { active, held: this.held.splice(0) }
  }
}

let cli: { id: string; state: HookWakeState } | undefined
const inboxStates = new WeakMap<object, HookWakeState>()

export function hookWakeState(): HookWakeState {
  const runtime = getSessionRuntimeContext()
  const scope = runtime?.taskInbox?.hookWakeScope
  if (scope) {
    let state = inboxStates.get(scope)
    if (!state) {
      state = new HookWakeState()
      inboxStates.set(scope, state)
    }
    return state
  }
  if (runtime?.hookWakes) return runtime.hookWakes
  const id = getSessionId()
  if (cli?.id !== id) cli = { id, state: new HookWakeState() }
  return cli.state
}
