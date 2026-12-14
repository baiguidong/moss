import { expect, spyOn, test } from 'bun:test'
import { DEFAULT_MAX_RESULT_SIZE_CHARS } from '../../constants/toolLimits.js'
import { MCPTool } from '../../tools/MCPTool/MCPTool.js'
import { getPersistenceThreshold } from '../../utils/toolResultStorage.js'
import * as tokenEstimation from '../tokenEstimation.js'
import { fetchToolsForClient, processMCPResult } from './client.js'

test('MCP tool discovery validates result size annotations and caps the persistence threshold at 500,000', async () => {
  const cases = [
    [undefined, undefined], [null, undefined], ['120000', undefined], [0, undefined],
    [-1, undefined], [512.5, 512.5], [120_000, 120_000], [500_001, 500_000],
  ] as const
  const name = 'result-size-fixture'
  const tools = await fetchToolsForClient({
    type: 'connected', name, config: { type: 'sdk', name, scope: 'dynamic' }, capabilities: { tools: {} },
    client: { request: async () => ({ tools: cases.map(([value], index) => ({
      name: 'sample' + index, inputSchema: { type: 'object', properties: {} },
      ...(value !== undefined && { _meta: { 'anthropic/maxResultSizeChars': value } }),
    })) }) },
  } as never)
  expect(tools).toHaveLength(cases.length)
  for (const [i, [, expected]] of cases.entries()) {
    const tool = tools[i]!
    expect(tool.persistenceThresholdCeiling).toBe(expected === undefined ? undefined : 500_000)
    expect(tool.maxResultSizeChars).toBe(expected ?? MCPTool.maxResultSizeChars)
    expect(getPersistenceThreshold(tool.name, tool.maxResultSizeChars, tool.persistenceThresholdCeiling))
      .toBe(expected ?? DEFAULT_MAX_RESULT_SIZE_CHARS)
  }
})

test('annotated text results reach character-based persistence without a token-count request', async () => {
  using counter = spyOn(tokenEstimation, 'countMessagesTokensWithAPI').mockResolvedValue(1)
  const originalLimit = process.env.MAX_MCP_OUTPUT_TOKENS
  process.env.MAX_MCP_OUTPUT_TOKENS = '100'
  try {
    const result = { content: [{ type: 'text' as const, text: 'sample text '.repeat(1_000) }] }
    const output = await processMCPResult(result, 'sample', 'local', true)
    expect(output).toEqual(result.content)
    expect(counter).not.toHaveBeenCalled()
    await processMCPResult(result, 'sample', 'local')
    expect(counter).toHaveBeenCalledTimes(1)
  } finally {
    if (originalLimit === undefined) delete process.env.MAX_MCP_OUTPUT_TOKENS
    else process.env.MAX_MCP_OUTPUT_TOKENS = originalLimit
  }
})
