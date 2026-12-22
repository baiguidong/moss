import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { trackSessionRoots, updateSessionRoots } from './rootChanges.js'

test('only changed ordinary roots notify once and keep the workspace first', () => {
  const root = resolve('work')
  const extra = resolve('other work')
  const internal = resolve('internal')
  const uri = (dir: string) => pathToFileURL(dir).href
  const notifications: string[] = []
  const client = { sendRootsListChanged: async () => { notifications.push('ordinary') } }
  const fixed = { sendRootsListChanged: async () => { notifications.push('fixed') } }
  const roots = [{ uri: uri(root) }]
  trackSessionRoots(client, roots)
  const state = (dirs: string[]) => ({
    toolPermissionContext: { additionalWorkingDirectories: new Map(dirs.map(d => [d, {}])) },
    mcp: { clients: [client, fixed].map(client => ({ type: 'connected', client })) },
  }) as never
  const before = state([internal])
  const after = state([internal, extra, root])
  updateSessionRoots({ oldState: before, newState: after })
  updateSessionRoots({ oldState: after, newState: state([root, extra, internal]) })
  expect(roots).toEqual([{ uri: uri(root) }, { uri: uri(extra) }])
  expect(notifications).toEqual(['ordinary'])
  updateSessionRoots({ oldState: after, newState: before })
  expect(roots).toEqual([{ uri: uri(root) }])
  expect(notifications).toEqual(['ordinary', 'ordinary'])
})
