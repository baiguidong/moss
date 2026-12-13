import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { OpenEditorsTool } from './OpenEditorsTool.js'

test('open file metadata honors whole-tool rules, path rules and main-session scope', async () => {
  const path = resolve('package.json')
  const file = {path,visible:true,active:true,group:1,unsaved:false,diff:false}
  let policy = getEmptyToolPermissionContext()
  const context = { getAppState:()=>({toolPermissionContext:policy}),emitAppEvent:async()=>({ok:true,editors:[file]}) } as unknown as ToolUseContext
  expect((await OpenEditorsTool.call({},context)).data.files).toEqual([file])
  for (const key of ['alwaysAskRules','alwaysDenyRules'] as const) {
    for (const rule of ['Read','Read(**)']) {
      policy = {...getEmptyToolPermissionContext(), [key]:{session:[rule]}}
      expect((await OpenEditorsTool.call({},context)).data.files).toEqual([])
    }
  }
  expect(OpenEditorsTool.requiresInteractiveMainSession).toBe(true)
  await expect(OpenEditorsTool.call({}, {...context,agentId:'worker'} as ToolUseContext)).rejects.toThrow('主会话')
})
