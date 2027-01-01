import type { ToolResultBlockParam } from '@anthropic-ai/sdk/resources/index.mjs'
import memoize from 'lodash-es/memoize.js'
import { z } from 'zod/v4'
import { failedToolLists, toolListFailureNotice } from '../../services/mcp/toolListStatus.js'
import {
  type AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
  logEvent,
} from '../../services/analytics/index.js'
import {
  buildTool,
  findToolByName,
  type Tool,
  type ToolDef,
  type Tools,
} from '../../Tool.js'
import { logForDebugging } from '../../utils/debug.js'
import { lazySchema } from '../../utils/lazySchema.js'
import { escapeRegExp } from '../../utils/stringUtils.js'
import { isToolSearchEnabledOptimistic } from '../../utils/toolSearch.js'
import { getMossToolGroupMembers } from '../MossTool/toolLoading.js'
import { TOOL_SEARCH_RESULT_TYPE } from './constants.js'
import { getPrompt, isDeferredTool, TOOL_SEARCH_TOOL_NAME } from './prompt.js'

export const inputSchema = lazySchema(() =>
  z.object({
    query: z
      .string()
      .describe(
        'Query to find deferred tools. Use "select:<tool_name>" for direct selection, or keywords to search.',
      ),
    max_results: z
      .number()
      .optional()
      .default(5)
      .describe('Maximum number of search matches before expanding their tool groups (default: 5). Activated groups are returned in full.'),
  }),
)
type InputSchema = ReturnType<typeof inputSchema>

export const outputSchema = lazySchema(() =>
  z.object({
    matches: z.array(z.string()),
    query: z.string(),
    total_deferred_tools: z.number(),
    pending_mcp_servers: z.array(z.string()).optional(),
    failed_mcp_tool_lists: z.array(z.string()).optional(),
  }),
)
type OutputSchema = ReturnType<typeof outputSchema>

export type Output = z.infer<OutputSchema>

// Track deferred tool names to detect when cache should be cleared
let cachedDeferredToolNames: string | null = null

/**
 * Get a cache key representing the current set of deferred tools.
 */
function getDeferredToolsCacheKey(deferredTools: Tools): string {
  return deferredTools
    .map(t => t.name)
    .sort()
    .join(',')
}

/**
 * Get tool description, memoized by tool name.
 * Used for keyword search scoring.
 */
const getToolDescriptionMemoized = memoize(
  async (toolName: string, tools: Tools): Promise<string> => {
    const tool = findToolByName(tools, toolName)
    if (!tool) {
      return ''
    }
    return tool.prompt({
      getToolPermissionContext: async () => ({
        mode: 'default' as const,
        additionalWorkingDirectories: new Map(),
        alwaysAllowRules: {},
        alwaysDenyRules: {},
        alwaysAskRules: {},
        isBypassPermissionsModeAvailable: false,
      }),
      tools,
      agents: [],
    })
  },
  (toolName: string) => toolName,
)

/**
 * Invalidate the description cache if deferred tools have changed.
 */
function maybeInvalidateCache(deferredTools: Tools): void {
  const currentKey = getDeferredToolsCacheKey(deferredTools)
  if (cachedDeferredToolNames !== currentKey) {
    logForDebugging(
      `ToolSearchTool: cache invalidated - deferred tools changed`,
    )
    getToolDescriptionMemoized.cache.clear?.()
    cachedDeferredToolNames = currentKey
  }
}

export function clearToolSearchDescriptionCache(): void {
  getToolDescriptionMemoized.cache.clear?.()
  cachedDeferredToolNames = null
}

/**
 * Build the search result output structure.
 */
function buildSearchResult(
  matches: string[],
  query: string,
  totalDeferredTools: number,
  unavailable?: Pick<Output, 'pending_mcp_servers' | 'failed_mcp_tool_lists'>,
): { data: Output } {
  return {
    data: {
      matches,
      query,
      total_deferred_tools: totalDeferredTools,
      ...unavailable,
    },
  }
}

function getProviderGroup(tool: Tool): string | undefined {
  if (tool.isMcp) {
    return tool.mcpInfo?.serverName ? `mcp:${tool.mcpInfo.serverName}` : undefined
  }
  if (tool.appInfo?.toolSelection === 'services' && tool.appInfo.serviceId) return `app-service:${JSON.stringify([tool.appInfo.appId, tool.appInfo.serviceId])}`
  return tool.appInfo?.appId ? `app:${tool.appInfo.appId}` : undefined
}

export function expandMatchesWithConfiguredGroups(
  matches: string[],
  tools: Tools,
): string[] {
  const availableTools = new Map(tools.map(tool => [tool.name, tool]))
  const providerGroups = new Map<string, string[]>()
  // Use provider metadata, not normalized name prefixes: App IDs and MCP
  // server names can contain separators, and SDK MCP tools can be unprefixed.
  for (const tool of tools) {
    const group = getProviderGroup(tool)
    if (!group) continue
    const members = providerGroups.get(group) ?? []
    members.push(tool.name)
    providerGroups.set(group, members)
  }
  const expanded: string[] = []
  const seen = new Set<string>()

  for (const match of matches) {
    const tool = availableTools.get(match)
    if (!tool) continue
    const group = getProviderGroup(tool)
    const candidates = group ? providerGroups.get(group)!
      : tool.isMcp || tool.appInfo ? [match]
        : (getMossToolGroupMembers(match) ?? [match]).filter(name => {
          const member = availableTools.get(name)
          return member && !member.isMcp && !member.appInfo
        })
    for (const name of candidates) {
      if (!availableTools.has(name) || seen.has(name)) continue
      seen.add(name)
      expanded.push(name)
    }
  }
  return expanded
}

/**
 * Parse tool name into searchable parts.
 * Handles both MCP tools (mcp__server__action) and regular tools (CamelCase).
 */
function parseToolName(tool: Pick<Tool, 'name' | 'isMcp'>): {
  parts: string[]
  full: string
  isMcp: boolean
} {
  const name = tool.name
  if (tool.isMcp || name.startsWith('mcp__')) {
    const withoutPrefix = name.replace(/^mcp__/, '').toLowerCase()
    const parts = withoutPrefix.split('__').flatMap(p => p.split('_'))
    return {
      parts: parts.filter(Boolean),
      full: withoutPrefix.replace(/__/g, ' ').replace(/_/g, ' '),
      isMcp: true,
    }
  }

  // Regular tool - split by CamelCase and underscores
  const parts = name
    .replace(/([a-z])([A-Z])/g, '$1 $2') // CamelCase to spaces
    .replace(/_/g, ' ')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  return {
    parts,
    full: parts.join(' '),
    isMcp: false,
  }
}

/**
 * Pre-compile word-boundary regexes for all search terms.
 * Called once per search instead of tools×terms×2 times.
 */
function compileTermPatterns(terms: string[]): Map<string, RegExp> {
  const patterns = new Map<string, RegExp>()
  for (const term of terms) {
    if (!patterns.has(term)) {
      patterns.set(term, new RegExp(`\\b${escapeRegExp(term)}\\b`))
    }
  }
  return patterns
}

/**
 * Keyword-based search over tool names and descriptions.
 * Handles both MCP tools (mcp__server__action) and regular tools (CamelCase).
 *
 * The model typically queries with:
 * - Server names when it knows the integration (e.g., "slack", "github")
 * - Action words when looking for functionality (e.g., "read", "list", "create")
 * - Tool-specific terms (e.g., "notebook", "shell", "kill")
 */
async function searchToolsWithKeywords(
  query: string,
  deferredTools: Tools,
  tools: Tools,
  maxResults: number,
): Promise<string[]> {
  const queryLower = query.toLowerCase().trim()

  // Fast path: if query matches a tool name exactly, return it directly.
  // Handles models using a bare tool name instead of select: prefix (seen
  // from subagents/post-compaction). Checks deferred first, then falls back
  // to the full tool set — selecting an already-loaded tool is a harmless
  // no-op that lets the model proceed without retry churn.
  const exactMatch =
    deferredTools.find(t => t.name.toLowerCase() === queryLower) ??
    tools.find(t => t.name.toLowerCase() === queryLower)
  if (exactMatch) {
    return [exactMatch.name]
  }

  // Allow the original name shown by the MCP App, such as browser_navigate.
  const mcpNameMatches = tools.filter(tool => tool.isMcp
    && tool.mcpInfo?.toolName.toLowerCase() === queryLower)
  if (mcpNameMatches.length > 0) {
    return mcpNameMatches.slice(0, maxResults).map(tool => tool.name)
  }

  // If query looks like an MCP tool prefix (mcp__server), find matching tools.
  // Handles models searching by server name with mcp__ prefix.
  if (queryLower.startsWith('mcp__') && queryLower.length > 5) {
    const prefixMatches = deferredTools
      .filter(t => t.name.toLowerCase().startsWith(queryLower))
      .slice(0, maxResults)
      .map(t => t.name)
    if (prefixMatches.length > 0) {
      return prefixMatches
    }
  }

  const queryTerms = queryLower.split(/\s+/).filter(term => term.length > 0)

  // Partition into required (+prefixed) and optional terms
  const requiredTerms: string[] = []
  const optionalTerms: string[] = []
  for (const term of queryTerms) {
    if (term.startsWith('+') && term.length > 1) {
      requiredTerms.push(term.slice(1))
    } else {
      optionalTerms.push(term)
    }
  }

  const allScoringTerms =
    requiredTerms.length > 0 ? [...requiredTerms, ...optionalTerms] : queryTerms
  const termPatterns = compileTermPatterns(allScoringTerms)
  const matchesName = (tool: Tool, term: string) =>
    tool.name.toLowerCase() === term ||
    tool.mcpInfo?.toolName.toLowerCase() === term ||
    tool.appInfo?.appDisplayName?.toLowerCase() === term

  // Pre-filter to tools matching ALL required terms in name or description
  let candidateTools = deferredTools
  if (requiredTerms.length > 0) {
    const matches = await Promise.all(
      deferredTools.map(async tool => {
        const parsed = parseToolName(tool)
        const description = await getToolDescriptionMemoized(tool.name, tools)
        const descNormalized = description.toLowerCase()
        const hintNormalized = tool.searchHint?.toLowerCase() ?? ''
        const matchesAll = requiredTerms.every(term => {
          const pattern = termPatterns.get(term)!
          return (
            matchesName(tool, term) ||
            parsed.parts.includes(term) ||
            parsed.parts.some(part => part.includes(term)) ||
            pattern.test(descNormalized) ||
            (hintNormalized && pattern.test(hintNormalized))
          )
        })
        return matchesAll ? tool : null
      }),
    )
    candidateTools = matches.filter((t): t is Tool => t !== null)
  }

  // Keep explicit identifiers intact in mixed queries like "computer_use browser".
  // Otherwise splitting on underscores can activate a whole unrelated group.
  const identifiers = allScoringTerms.filter(term => term.includes('_'))
  const named = candidateTools.filter(tool =>
    identifiers.some(term => matchesName(tool, term)) ||
    tool.appInfo?.appDisplayName?.toLowerCase() === queryLower,
  )
  if (named.length) return named.slice(0, maxResults).map(tool => tool.name)

  const scored = await Promise.all(
    candidateTools.map(async tool => {
      const parsed = parseToolName(tool)
      const description = await getToolDescriptionMemoized(tool.name, tools)
      const descNormalized = description.toLowerCase()
      const hintNormalized = tool.searchHint?.toLowerCase() ?? ''

      let score = 0
      for (const term of allScoringTerms) {
        const pattern = termPatterns.get(term)!

        if (tool.appInfo?.appDisplayName?.toLowerCase() === term) score += 16

        // Exact part match (high weight for MCP server names, tool name parts)
        if (parsed.parts.includes(term)) {
          score += parsed.isMcp ? 12 : 10
        } else if (parsed.parts.some(part => part.includes(term))) {
          score += parsed.isMcp ? 6 : 5
        }

        // Full name fallback (for edge cases)
        if (parsed.full.includes(term) && score === 0) {
          score += 3
        }

        // searchHint match — curated capability phrase, higher signal than prompt
        if (hintNormalized && pattern.test(hintNormalized)) {
          score += 4
        }

        // Description match - use word boundary to avoid false positives
        if (pattern.test(descNormalized)) {
          score += 2
        }
      }

      return { name: tool.name, score }
    }),
  )

  return scored
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map(item => item.name)
}

export const ToolSearchTool = buildTool({
  isEnabled() {
    return isToolSearchEnabledOptimistic()
  },
  isConcurrencySafe() {
    return true
  },
  isReadOnly() {
    return true
  },
  name: TOOL_SEARCH_TOOL_NAME,
  maxResultSizeChars: 100_000,
  async description() {
    return getPrompt()
  },
  async prompt() {
    return getPrompt()
  },
  get inputSchema(): InputSchema {
    return inputSchema()
  },
  get outputSchema(): OutputSchema {
    return outputSchema()
  },
  async call(input, { options, getAppState }) {
    const { query, max_results = 5 } = input

    const tools = options.refreshTools?.() ?? options.tools
    const deferredTools = tools.filter(isDeferredTool)
    maybeInvalidateCache(deferredTools)

    function noMatches() {
      const { clients } = getAppState().mcp
      const pending = clients.filter(c => c.type === 'pending').map(c => c.name)
      const failed = failedToolLists(clients)
      return buildSearchResult([], query, deferredTools.length, {
        ...(pending.length ? { pending_mcp_servers: pending } : {}),
        ...(failed.length ? { failed_mcp_tool_lists: failed } : {}),
      })
    }

    // Helper to log search outcome
    function logSearchOutcome(
      matches: string[],
      queryType: 'select' | 'keyword',
    ): void {
      logEvent('tengu_tool_search_outcome', {
        query:
          query as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        queryType:
          queryType as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        matchCount: matches.length,
        totalDeferredTools: deferredTools.length,
        maxResults: max_results,
        hasMatches: matches.length > 0,
      })
    }

    // Check for select: prefix — direct tool selection.
    // Supports comma-separated multi-select: `select:A,B,C`.
    // If a name isn't in the deferred set but IS in the full tool set,
    // we still return it — the tool is already loaded, so "selecting" it
    // is a harmless no-op that lets the model proceed without retry churn.
    const selectMatch = query.match(/^select:(.+)$/i)
    if (selectMatch) {
      const requested = selectMatch[1]!
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)

      const found: string[] = []
      const missing: string[] = []
      for (const toolName of requested) {
        const tool =
          findToolByName(deferredTools, toolName) ??
          findToolByName(tools, toolName)
        if (tool) {
          if (!found.includes(tool.name)) found.push(tool.name)
          continue
        }
        // The same short name can belong to several permitted MCP servers.
        const matches = tools.filter(
          t => t.isMcp && t.mcpInfo?.toolName === toolName,
        )
        if (!matches.length) missing.push(toolName)
        for (const match of matches) {
          if (!found.includes(match.name)) found.push(match.name)
        }
      }

      if (found.length === 0) {
        logForDebugging(
          `ToolSearchTool: select failed — none found: ${missing.join(', ')}`,
        )
        logSearchOutcome([], 'select')
        return noMatches()
      }

      if (missing.length > 0) {
        logForDebugging(
          `ToolSearchTool: partial select — found: ${found.join(', ')}, missing: ${missing.join(', ')}`,
        )
      } else {
        logForDebugging(`ToolSearchTool: selected ${found.join(', ')}`)
      }
      const activated = expandMatchesWithConfiguredGroups(found, tools)
      logSearchOutcome(activated, 'select')
      return buildSearchResult(activated, query, deferredTools.length)
    }

    // Keyword search
    const matches = await searchToolsWithKeywords(
      query,
      deferredTools,
      tools,
      max_results,
    )

    logForDebugging(
      `ToolSearchTool: keyword search for "${query}", found ${matches.length} matches`,
    )

    const activated = expandMatchesWithConfiguredGroups(matches, tools)

    logSearchOutcome(activated, 'keyword')
    // Include pending server info when search finds no matches
    if (matches.length === 0) {
      return noMatches()
    }

    return buildSearchResult(activated, query, deferredTools.length)
  },
  renderToolUseMessage() {
    return null
  },
  userFacingName: () => '',
  mapToolResultToToolResultBlockParam(
    content: Output,
    toolUseID: string,
  ): ToolResultBlockParam {
    let message = content.matches.length > 0
      ? `Activated tools: ${content.matches.join(', ')}. Their schemas will be available in the next model turn.`
      : content.pending_mcp_servers && content.pending_mcp_servers.length > 0
        ? `No matching deferred tools found. Some MCP servers are still connecting: ${content.pending_mcp_servers.join(', ')}. Try searching again shortly.`
        : 'No matching deferred tools found.'
    if (!content.matches.length && content.failed_mcp_tool_lists?.length) {
      message += ' ' + toolListFailureNotice(content.failed_mcp_tool_lists)
    }
    return {
      type: 'tool_result',
      tool_use_id: toolUseID,
      content: `${JSON.stringify({
        type: TOOL_SEARCH_RESULT_TYPE,
        matches: content.matches,
        query: content.query,
        total_deferred_tools: content.total_deferred_tools,
        ...(content.pending_mcp_servers
          ? { pending_mcp_servers: content.pending_mcp_servers }
          : {}),
        ...(content.failed_mcp_tool_lists?.length
          ? { failed_mcp_tool_lists: content.failed_mcp_tool_lists }
          : {}),
      })}\n${message}`,
    }
  },
} satisfies ToolDef<InputSchema, Output>)
