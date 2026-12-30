import { expect, spyOn, test } from 'bun:test'
import * as manager from '../../services/lsp/manager.js'
import { LSPTool } from './LSPTool.js'
import { lspToolInputSchema } from './schemas.js'

test('workspaceSymbol forwards an optional query and defaults to an empty string', async () => {
  const calls: unknown[] = []
  using server = spyOn(manager, 'getLspServerManager').mockReturnValue({
    isFileOpen: () => true,
    sendRequest: async (_file: string, method: string, params: unknown) => {
      calls.push([method, params])
      return []
    },
  } as never)
  const base = { operation: 'workspaceSymbol', filePath: import.meta.path, line: 1, character: 1 }
  for (const query of ['Example492', undefined]) {
    const input = LSPTool.inputSchema.parse({ ...base, query })
    expect(lspToolInputSchema().safeParse(input).success).toBe(true)
    await LSPTool.call(input, {} as never)
  }
  expect(calls).toEqual([
    ['workspace/symbol', { query: 'Example492' }],
    ['workspace/symbol', { query: '' }],
  ])
  expect(lspToolInputSchema().safeParse({ ...base, query: 4 }).success).toBe(false)
  expect(lspToolInputSchema().safeParse({ ...base, operation: 'hover', query: 'x' }).success).toBe(false)
})
