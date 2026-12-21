import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { FileReadTool } from '../../tools/FileReadTool/FileReadTool.js'
import { FileEditTool } from '../../tools/FileEditTool/FileEditTool.js'
import { FileWriteTool } from '../../tools/FileWriteTool/FileWriteTool.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { runToolUse } from './toolExecution.js'

for (const [tool, args] of [
  [FileReadTool, {}],
  [FileEditTool, { old_string: 'a', new_string: 'b' }],
  [FileWriteTool, { content: 'b' }],
] as const) {
  test(`report path-scoped ${tool.name} denial once, without prompting or mutating input`, async () => {
    const input = { file_path: './blocked.txt', ...args }
    const call = { type: 'tool_use' as const, name: tool.name, id: 'test_id', caller: { type: 'direct' as const }, input }
    const reports: unknown[] = []
    const ctx = {
      options: { tools: [tool], mcpClients: [] },
      abortController: new AbortController(),
      getAppState: () => ({ toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        alwaysDenyRules: { session: ['Read(./blocked.txt)', 'Edit(./blocked.txt)'] },
      } }),
      reportPermissionDenial: (...values: unknown[]) => reports.push(values),
    } as unknown as ToolUseContext
    const generator = runToolUse(call, createAssistantMessage({ content: [call] }),
      async () => { throw new Error('unexpected prompt') }, ctx)
    for await (const _ of generator) { /* drain the rejected tool result */ }
    expect(reports).toEqual([[tool.name, call.id, {
      ...args, file_path: resolve('blocked.txt'), ...(tool === FileEditTool ? { replace_all: false } : {}),
    }]])
    expect(input.file_path).toBe('./blocked.txt')
  })
}
