import { ImageTools } from '../tools/ImageTool/ImageTool.js'
import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import * as tokenEstimation from '../services/tokenEstimation.js'
import { countToolDefinitionTokens } from './analyzeContext.js'
import { getEmptyToolPermissionContext } from '../Tool.js'
import { BashTool } from '../tools/BashTool/BashTool.js'
import { EnterPlanModeTool } from '../tools/EnterPlanModeTool/EnterPlanModeTool.js'
import { EnterWorktreeTool } from '../tools/EnterWorktreeTool/EnterWorktreeTool.js'
import { MossTools } from '../tools/MossTool/MossTool.js'
import { NotebookEditTool } from '../tools/NotebookEditTool/NotebookEditTool.js'
import { TaskCreateTool } from '../tools/TaskCreateTool/TaskCreateTool.js'
import {
  expandMatchesWithConfiguredGroups,
  ToolSearchTool,
} from '../tools/ToolSearchTool/ToolSearchTool.js'
import { isDeferredTool } from '../tools/ToolSearchTool/prompt.js'
import { WebFetchTool } from '../tools/WebFetchTool/WebFetchTool.js'
import {
  extractDiscoveredToolNames,
  getDeferredToolsDelta,
  getToolSearchMode,
  isToolSearchEnabled,
} from './toolSearch.js'

const originalEnableToolSearch = process.env.ENABLE_TOOL_SEARCH
const originalDisableBetas = process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS

afterEach(() => {
  if (originalEnableToolSearch === undefined) {
    delete process.env.ENABLE_TOOL_SEARCH
  } else {
    process.env.ENABLE_TOOL_SEARCH = originalEnableToolSearch
  }
  if (originalDisableBetas === undefined) {
    delete process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS
  } else {
    process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS = originalDisableBetas
  }
})

describe('generic ToolSearch', () => {
  test('tool list diagnostics follow the current connection and clear after recovery', async () => {
    const { createAttachmentMessage, getMcpToolListStatus } = await import('./attachments.js')
    process.env.ENABLE_TOOL_SEARCH = 'true'
    const tools = [ToolSearchTool] as never
    const clients = [{ type: 'connected', name: 'demo', toolListFailed: true }] as never
    const first = getMcpToolListStatus(clients, tools, [])
    expect(first).toEqual([{ type: 'mcp_tool_list_status', failed: ['demo'] }])
    const history = first.map(item => createAttachmentMessage(item))
    expect(getMcpToolListStatus(clients, tools, history)).toEqual([])
    expect(getMcpToolListStatus([], tools, history)).toEqual([{ type: 'mcp_tool_list_status', failed: [] }])
    expect(getMcpToolListStatus(clients, [], [])).toEqual([])
    process.env.ENABLE_TOOL_SEARCH = 'false'
    expect(getMcpToolListStatus(clients, tools, [])).toEqual([])
  })

  test('keeps MCP announcements in history and appends only connection changes', async () => {
    const { createAttachmentMessage, getDeferredToolsDeltaAttachment, getMcpInstructionsDeltaAttachment } =
      await import('./attachments.js')
    const { cleanMessagesForLogging } = await import('./sessionStorage.js')
    process.env.ENABLE_TOOL_SEARCH = 'true'
    const tools = [ToolSearchTool, { name: 'mcp__demo__read', isMcp: true }] as never
    const clients = [{ type: 'connected', name: 'demo', instructions: 'example' }] as never
    const first = [
      ...getDeferredToolsDeltaAttachment(tools, 'sonnet', []),
      ...getMcpInstructionsDeltaAttachment(clients, tools, 'sonnet', []),
    ].map(a => createAttachmentMessage(a))
    const history = cleanMessagesForLogging(first)
    expect(history).toHaveLength(2)
    expect(getDeferredToolsDeltaAttachment(tools, 'sonnet', history)).toEqual([])
    expect(getMcpInstructionsDeltaAttachment(clients, tools, 'sonnet', history)).toEqual([])
    const removed = [
      ...getDeferredToolsDeltaAttachment([ToolSearchTool], 'sonnet', history),
      ...getMcpInstructionsDeltaAttachment([], [], 'sonnet', history),
    ]
    expect(removed).toMatchObject([
      { removedNames: ['mcp__demo__read'], addedNames: [] },
      { removedNames: ['demo'], addedNames: [] },
    ])
    const resumed = [...history, ...removed.map(a => createAttachmentMessage(a))]
    expect(getMcpInstructionsDeltaAttachment([], [], 'sonnet', resumed)).toEqual([])
    expect(getMcpInstructionsDeltaAttachment(clients, tools, 'sonnet', resumed)).toHaveLength(1)
    process.env.ENABLE_TOOL_SEARCH = 'false'
    expect(getDeferredToolsDeltaAttachment(tools, 'sonnet', [])).toEqual([])
    expect(getMcpInstructionsDeltaAttachment(clients, tools, 'sonnet', [])).toHaveLength(1)
  })

  test('is enabled by default independently of experimental API betas', () => {
    delete process.env.ENABLE_TOOL_SEARCH
    process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS = '1'
    expect(getToolSearchMode()).toBe('tst')
  })

  test('keeps the explicit environment kill switch', () => {
    process.env.ENABLE_TOOL_SEARCH = 'false'
    expect(getToolSearchMode()).toBe('standard')
  })

  test('auto search uses schema size when counting fails, even after a context estimate', async () => {
    process.env.ENABLE_TOOL_SEARCH = 'auto'
    using count = spyOn(tokenEstimation, 'countMessagesTokensWithAPI').mockResolvedValue(null)
    using estimate = spyOn(tokenEstimation, 'countTokensViaFastModelFallback').mockResolvedValue(100)
    const permissions = async () => getEmptyToolPermissionContext()
    const tools = Array.from({ length: 8 }, (_, i) => ({
      ...BashTool,
      name: 'mcp__auto__large_' + i,
      isMcp: true,
      prompt: async () => 'test',
      inputJSONSchema: {
        type: 'object' as const,
        properties: { q: { type: 'string', description: 'x'.repeat(40000) } },
      },
    }))
    expect(await countToolDefinitionTokens(tools, permissions, null, 'sonnet')).toBe(100)
    const enabled = (n: number) => isToolSearchEnabled(
      'sonnet', [ToolSearchTool, ...tools.slice(0, n)], permissions, [],
    )
    expect(await enabled(tools.length)).toBe(true)
    expect(await enabled(1)).toBe(false)
    expect(estimate).toHaveBeenCalledTimes(1)
    expect(count).toHaveBeenCalledTimes(3)
  })

  test('does not restrict discovery by model name', async () => {
    delete process.env.ENABLE_TOOL_SEARCH
    expect(await isToolSearchEnabled(
      'claude-haiku-or-any-compatible-model',
      [ToolSearchTool],
      async () => getEmptyToolPermissionContext(),
      [],
    )).toBe(true)
  })

  test('keeps built-in task, plan, network, notebook, shell, and worktree tools resident', () => {
    expect(isDeferredTool(TaskCreateTool)).toBe(false)
    expect(isDeferredTool(EnterPlanModeTool)).toBe(false)
    expect(isDeferredTool(WebFetchTool)).toBe(false)
    expect(isDeferredTool(NotebookEditTool)).toBe(false)
    expect(isDeferredTool(BashTool)).toBe(false)
    expect(isDeferredTool(EnterWorktreeTool)).toBe(false)
  })

  test('continues to defer MCP tools unless they opt out', () => {
    expect(isDeferredTool({ name: 'mcp__demo__read', isMcp: true } as never))
      .toBe(true)
    expect(isDeferredTool({
      name: 'mcp__demo__read',
      isMcp: true,
      alwaysLoad: true,
    } as never)).toBe(false)
  })

  test('restores activated tools from an ordinary ToolSearch result', () => {
    const result = ToolSearchTool.mapToolResultToToolResultBlockParam({
      matches: ['moss_browser_open', 'connector_mcp_authenticate'],
      query: 'preview browser',
      total_deferred_tools: 12,
    }, 'tool-use-search')

    expect(typeof result.content).toBe('string')
    expect(result.content).not.toContain('tool_reference')

    const messages = [
      {
        type: 'assistant',
        message: {
          content: [{
            type: 'tool_use',
            id: 'tool-use-search',
            name: 'ToolSearch',
            input: { query: 'preview browser' },
          }],
        },
      },
      {
        type: 'user',
        message: {
          content: [{
            type: 'tool_result',
            tool_use_id: 'tool-use-search',
            content: result.content,
          }],
        },
      },
    ]

    expect([...extractDiscoveredToolNames(messages as never)])
      .toEqual(['moss_browser_open', 'connector_mcp_authenticate'])
    const tools = [
      { name: 'connector_mcp_authenticate', isMcp: true },
      { name: 'mcp__new__read', isMcp: true },
    ]
    expect(getDeferredToolsDelta(tools as never, messages as never)).toEqual({
      addedNames: ['mcp__new__read'],
      addedLines: ['mcp__new__read'],
      removedNames: [],
    })
  })

  test('keeps activated groups loaded after conversation compaction', () => {
    const messages = [{
      type: 'system',
      subtype: 'compact_boundary',
      compactMetadata: {
        preCompactDiscoveredTools: ['connector_cli_setup', 'connector_mcp_authenticate'],
      },
    }]

    expect([...extractDiscoveredToolNames(messages as never)])
      .toEqual(['connector_cli_setup', 'connector_mcp_authenticate'])
    const tools = [{ name: 'connector_cli_setup', isMcp: true }]
    expect(getDeferredToolsDelta(tools as never, messages as never)).toBeNull()
    const prior = {
      type: 'attachment',
      attachment: {
        type: 'deferred_tools_delta',
        addedNames: ['mcp__gone__read'],
        removedNames: [],
      },
    }
    expect(getDeferredToolsDelta(tools as never, [...messages, prior] as never))
      .toEqual({ addedNames: [], addedLines: [], removedNames: ['mcp__gone__read'] })
  })

  test('activates the complete settings group for a matched host tool', () => {
    expect(expandMatchesWithConfiguredGroups(
      ['moss_browser_open'],
      MossTools,
    )).toEqual(['moss_browser_open'])
    expect(expandMatchesWithConfiguredGroups(
      ['connector_mcp_authenticate'],
      MossTools,
    )).toEqual(['connector_cli_setup', 'connector_mcp_authenticate'])
    expect(expandMatchesWithConfiguredGroups(
      ['image_gen'],
      ImageTools,
    )).toEqual(['image_gen'])
  })

  test('only activates group members present in the permitted tool pool', () => {
    const availableTools = MossTools.filter(tool =>
      ['connector_cli_setup', 'connector_mcp_authenticate'].includes(tool.name),
    )
    expect(expandMatchesWithConfiguredGroups(
      ['connector_cli_setup'],
      availableTools,
    )).toEqual(['connector_cli_setup', 'connector_mcp_authenticate'])
  })

  test('keeps tools outside configured groups scoped to the individual match', () => {
    expect(expandMatchesWithConfiguredGroups(
      ['custom_deferred_tool'],
      [{ name: 'custom_deferred_tool' }] as never,
    )).toEqual(['custom_deferred_tool'])
  })

  test('ignores identical JSON returned by a different tool', () => {
    const payload = JSON.stringify({
      type: 'moss_tool_search_result',
      matches: ['moss_browser_open'],
    })
    const messages = [
      {
        type: 'assistant',
        message: {
          content: [{
            type: 'tool_use',
            id: 'tool-use-other',
            name: 'Read',
            input: {},
          }],
        },
      },
      {
        type: 'user',
        message: {
          content: [{
            type: 'tool_result',
            tool_use_id: 'tool-use-other',
            content: payload,
          }],
        },
      },
    ]

    expect([...extractDiscoveredToolNames(messages as never)]).toEqual([])
  })
})
