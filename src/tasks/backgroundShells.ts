import type { ToolUseContext } from '../Tool.js'
import { currentShellHost, shellTarget, type ShellRecord, type ShellSnapshot, type ShellStatus } from '../utils/shell/managedShell.js'
import { isLocalShellTask } from './LocalShellTask/guards.js'

type Context = Pick<ToolUseContext, 'agentId' | 'getAppState'>

export type BackgroundShell = {
  id: string
  description: string
  agentId: string
  status: ShellStatus
  updatedAt: number
  error?: string
  exitCode?: number
  progress: 'unknown'
}

export function visibleToCaller(task: unknown, agentId?: string) {
  return !isLocalShellTask(task) || !agentId || task.agentId === agentId
}

export async function readShells(context: Context, includeChildren = false, history = false, id?: string) {
  const owner = context.agentId || (includeChildren ? undefined : 'root')
  const host = currentShellHost()
  let snapshot: ShellSnapshot | null = null
  let unavailable = false
  if (host) {
    try {
      const query = { agentId: owner, history, id }
      snapshot = await host.request<ShellSnapshot>('list', query)
      // Finished records have immutable versions. Only fetch older pages
      // for explicit history requests, never for the per-turn summary.
      while (history && snapshot?.more) {
        const beforeVersion = snapshot.tasks.at(-1)?.version
        if (!beforeVersion) throw new Error('Missing task history cursor')
        const older = await host.request<ShellSnapshot>('list', { ...query, beforeVersion })
        if (!older || older.instanceId !== snapshot.instanceId ||
          older.tasks.some(row => row.version >= beforeVersion) || older.more && !older.tasks.length) {
          throw new Error('Task history changed during retrieval')
        }
        snapshot.tasks.push(...older.tasks)
        snapshot.more = older.more
      }
    } catch { unavailable = true }
  }
  const items = new Map<string, BackgroundShell>()
  for (const task of Object.values(context.getAppState().tasks ?? {})) {
    if (!isLocalShellTask(task) || !task.isBackgrounded || id && task.id !== id ||
      owner && (task.agentId || 'root') !== owner) continue
    const row = task.shellCommand?.managed?.row
    if (!history && task.status !== 'running') continue
    const status = task.status === 'killed' ? 'stopped' : task.status === 'pending' ? 'starting' : task.status
    items.set(task.id, {
      id: task.id, agentId: task.agentId || 'root',
      description: (task.description && task.description !== task.command ? task.description : row?.description || 'Shell command').slice(0, 120),
      status: row && (!snapshot || unavailable) ? 'unknown' : task.stopRequested ? 'stopping' : task.stopStatus || row?.status || status,
      error: task.stopError || row?.error, progress: 'unknown',
      updatedAt: row?.updatedAt ?? task.endTime ?? task.startTime, exitCode: task.result?.code,
    })
  }
  for (const row of snapshot?.tasks ?? []) {
    if (!row.isBackgrounded || row.sessionId !== host?.session || owner && row.agentId !== owner || id && row.id !== id) continue
    if (row.endTime && !history) { items.delete(row.id); continue }
    items.set(row.id, {
      id: row.id, agentId: row.agentId, description: items.get(row.id)?.description || row.description,
      status: row.status, progress: 'unknown', updatedAt: row.updatedAt, exitCode: row.exitCode, error: row.error,
    })
  }
  return {
    unavailable, more: !!snapshot?.more,
    tasks: [...items.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)),
  }
}

export async function recoveredShell(id: string, agentId?: string) {
  const host = currentShellHost()
  if (!host) return undefined
  const snapshot = await host.request<ShellSnapshot>('list', { id, agentId, history: true })
  const row = snapshot?.tasks.find(item => item.id === id && item.sessionId === host.session &&
    item.isBackgrounded && (!agentId || item.agentId === agentId))
  if (!row) return undefined
  return {
    row,
    async stop() {
      const stopped = await host.request<ShellRecord>('stop', shellTarget(row))
      if (!stopped?.confirmed) throw new Error(stopped?.error || 'Shell exit is unconfirmed')
      return stopped
    },
  }
}
