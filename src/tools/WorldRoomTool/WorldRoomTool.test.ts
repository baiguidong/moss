import { expect, test } from 'bun:test'
import type { ToolUseContext } from '../../Tool'
import { createWorldRoomTools, roomOperations } from './WorldRoomTool'

const room = { roomId: 'saved', name: '书房', version: 2 }
function session(mode: 'default' | 'plan') {
  return {
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext: { mode } }),
  } as unknown as ToolUseContext
}

test('room reads work in plan mode and changes require leaving it', async () => {
  const [list, query, save, remove] = createWorldRoomTools(async () => ({}))
  for (const tool of [list, query]) {
    expect(tool.isReadOnly()).toBe(true)
    expect((await tool.checkPermissions({}, session('plan'))).behavior).toBe('allow')
  }
  for (const tool of [save, remove]) {
    expect(tool.isReadOnly()).toBe(false)
    expect(await tool.checkPermissions(room, session('plan'))).toMatchObject({
      behavior: 'deny', decisionReason: { type: 'mode', mode: 'plan' },
    })
    expect((await tool.checkPermissions(room, session('default'))).behavior).toBe('allow')
  }
})

test('room operations cannot supply an owner, bypass consent, or run from a subagent', async () => {
  expect(roomOperations.WorldQuery.safeParse({ owner: 'other' }).success).toBe(false)
  expect(roomOperations.WorldDelete.safeParse({ ...room, confirmed: true }).success).toBe(false)
  expect(roomOperations.WorldSave.safeParse({ ...room, projectId: 'other' }).success).toBe(false)
  const controller = session('default')
  const calls: AbortSignal[] = []
  const [, , , remove] = createWorldRoomTools(async (_operation, _input, signal) => {
    calls.push(signal)
    return { cancelled: true }
  })
  const worker = { ...controller, agentId: 'worker' } as ToolUseContext
  await expect(remove.call(room, worker)).rejects.toThrow('主会话')
  expect(calls).toHaveLength(0)
  expect(await remove.call(room, controller)).toEqual({ data: '{"cancelled":true}' })
  expect(calls[0]).toBe(controller.abortController.signal)
})
