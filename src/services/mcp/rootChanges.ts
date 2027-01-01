import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { AppState } from '../../state/AppStateStore.js'

type RootClient = { sendRootsListChanged(): Promise<void> }
const sessionRoots = new WeakMap<RootClient, { uri: string }[]>()

export function trackSessionRoots(client: RootClient, roots: { uri: string }[]) {
  sessionRoots.set(client, roots)
}

export function notifyRegisteredRoots(clients: Iterable<RootClient>) {
  for (const client of new Set(clients)) {
    if (sessionRoots.has(client)) void client.sendRootsListChanged().catch(() => {})
  }
}

export function updateSessionRoots({
  oldState, newState,
}: { oldState: AppState; newState: AppState }) {
  const before = oldState.toolPermissionContext.additionalWorkingDirectories
  const after = newState.toolPermissionContext.additionalWorkingDirectories
  if (before === after) return

  // Apply only changes. Embedded hosts have additional private directories
  // that were intentionally excluded from the initial roots list.
  const removed = new Set<string>()
  const added = new Set<string>()
  for (const dir of before.keys()) {
    if (!after.has(dir) && isAbsolute(dir)) removed.add(pathToFileURL(dir).href)
  }
  for (const dir of after.keys()) {
    if (!before.has(dir) && isAbsolute(dir)) added.add(pathToFileURL(dir).href)
  }
  if (!added.size && !removed.size) return

  for (const connection of newState.mcp.clients) {
    if (connection.type !== 'connected') continue
    const roots = sessionRoots.get(connection.client)
    if (!roots?.length) continue
    const next = new Set(roots.slice(1).map(root => root.uri))
    for (const uri of removed) next.delete(uri)
    for (const uri of added) if (uri !== roots[0]!.uri) next.add(uri)
    if (next.size === roots.length - 1 && roots.slice(1).every(root => next.has(root.uri))) continue
    roots.splice(1, roots.length - 1, ...[...next].sort().map(uri => ({ uri })))
    void connection.client.sendRootsListChanged().catch(() => {})
  }
}
