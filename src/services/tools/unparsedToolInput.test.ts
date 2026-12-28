import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod/v4'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { FileReadTool } from '../../tools/FileReadTool/FileReadTool.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { runToolUse } from './toolExecution.js'

test('unparseable tool arguments fail before permissive schemas and authorization', async () => {
  let prompts = 0
  const tool = { ...FileReadTool, inputSchema: z.object({}) }
  const call = {
    type: 'tool_use' as const, name: tool.name, id: 'invalid', caller: { type: 'direct' as const },
    input: { __unparsedToolInput: { raw: 'x'.repeat(200) + 'hidden', len: 206 } },
  }
  const ctx = {
    options: { tools: [tool], mcpClients: [] },
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as unknown as ToolUseContext
  const updates = []
  for await (const event of runToolUse(call, createAssistantMessage({ content: [call] }),
    async () => { prompts++; throw new Error('unexpected prompt') }, ctx)) updates.push(event)
  const text = JSON.stringify(updates)
  assert.equal(prompts, 0)
  assert.match(text, /could not be parsed as JSON/)
  assert.match(text, /200 of 206/)
  assert.doesNotMatch(text, /hidden/)
})
