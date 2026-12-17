import { z } from 'zod/v4'
import { randomUUID } from 'node:crypto'
import {
  buildTool,
  getGlobalAppEventBridge,
  type MossAppEvent,
  type MossAppEventResult,
  type ToolInputJSONSchema,
  type ToolDef,
  type ToolUseContext,
} from '../../Tool.js'
import { getTaskScopeContext, getSessionRuntimeContext } from '../../utils/sessionIdContext.js'
import { PRESENTATION_INPUT_SCHEMA, validatePresentationInput } from '../../../ui/src/shared/presentation-contracts.mjs'
import { jsonStringify } from '../../utils/slowOperations.js'
import { getProjectConnectorScopeError } from '../AgentTool/projectResourceScope.js'
import type { MossToolName } from './toolLoading.js'
import { embeddedBrowserHint, usesEmbeddedBrowser } from './browserRouting.js'

const mossOutputSchema = z.object({
  presentationResult: z.unknown().optional(),
  ok: z.boolean(),
  app: z.unknown().optional(),
  apps: z.array(z.unknown()).optional(),
  versions: z.array(z.unknown()).optional(),
  fileKind: z.literal('image').optional(),
  filePath: z.string().optional(),
  buildDir: z.string().optional(),
  filePaths: z.array(z.string()).optional(),
  previewUrl: z.string().optional(),
  previewMarkdown: z.string().optional(),
  mediaType: z.string().optional(),
  metadataPath: z.string().optional(),
  htmlPath: z.string().optional(),
  connector: z.unknown().optional(),
  connected: z.boolean().optional(),
  setupStatus: z.string().optional(),
  version: z.string().optional(),
  authorizationUrlOpened: z.boolean().optional(),
  authorizationHost: z.string().optional(),
  auth: z.unknown().optional(),
  steps: z.array(z.unknown()).optional(),
  browser: z.unknown().optional(),
  message: z.string().optional(),
  error: z.string().optional(),
})

export type MossOutput = z.infer<typeof mossOutputSchema>

type MossInputSchema = z.ZodType<Record<string, unknown>>

type MossToolConfig<InputSchema extends MossInputSchema> = {
  name: MossToolName
  description: string
  prompt?: string
  searchHint: string
  inputSchema: InputSchema
  inputJSONSchema?: ToolInputJSONSchema
  event: (input: z.infer<InputSchema>, context: ToolUseContext) => MossAppEvent
  readOnly?: boolean
  supportedEnvironments?: readonly ('desktop' | 'server')[]
  requiresPresentation?: boolean
  requiresInteractiveMainSession?: boolean
  userFacingName?: string
  repeatKey?: (input: z.infer<InputSchema>) => string
  maxCallsPerTurn?: number
}

type RepeatedToolCall = {
  count: number
  result?: { data: MossOutput }
  pending?: Promise<{ data: MossOutput }>
}

const repeatedToolCallsByTurn = new WeakMap<AbortController, Map<string, RepeatedToolCall>>()

function normalizeBrowserOpenRepeatKey(
  input: { url?: string; query?: string; engine?: 'baidu' | 'google' | 'bing' },
): string {
  if (input.url) {
    const rawUrl = input.url.trim()
    try {
      const url = new URL(
        /^[a-z][a-z\d+.-]*:/i.test(rawUrl) ? rawUrl : `https://${rawUrl}`,
      )
      return `url:${url.href}`
    } catch {
      return `url:${rawUrl}`
    }
  }

  const query = input.query?.trim().replace(/\s+/g, ' ') ?? ''
  return `query:${input.engine ?? 'baidu'}:${query}`
}

async function callMossHost(
  event: MossAppEvent,
  context: ToolUseContext,
): Promise<{ data: MossOutput }> {
  if (event.type === 'browser_open' && event.input.url && /^https?:\/\//i.test(event.input.url)
      && usesEmbeddedBrowser(context)) {
    return { data: { ok: false, error: embeddedBrowserHint } }
  }
  if (event.type === 'connector_cli_setup' || event.type === 'connector_mcp_authenticate') {
    const scopeError = getProjectConnectorScopeError(getTaskScopeContext(), {
      connectorId: event.input.connector_id,
      serverName: event.type === 'connector_mcp_authenticate'
        ? event.input.server_name
        : undefined,
    })
    if (scopeError) return { data: { ok: false, error: scopeError } }
  }

  const emitAppEvent = context.emitAppEvent ?? getGlobalAppEventBridge()
  if (!emitAppEvent) {
    const querySource = context.options.querySource ?? 'unknown'
    const agentId = context.agentId ?? 'main'
    return {
      data: {
        ok: false,
        error: `Moss host tools are not available in this context. Missing emitAppEvent bridge. querySource=${querySource} agentId=${agentId}`,
      },
    }
  }

  const result: MossAppEventResult = await emitAppEvent(event)
  if (!result.ok) return { data: { ok: false, error: result.error } }

  return {
    data: {
      ok: true,
      presentationResult: result.presentationResult,
      app: result.app,
      apps: result.apps,
      versions: result.versions,
      filePath: result.filePath,
      buildDir: (result as { buildDir?: string }).buildDir,
      filePaths: result.filePaths,
      fileKind: result.fileKind,
      previewUrl: result.previewUrl,
      previewMarkdown: result.previewMarkdown,
      mediaType: result.mediaType,
      metadataPath: result.metadataPath,
      htmlPath: result.htmlPath,
      connector: result.connector,
      connected: result.connected,
      setupStatus: result.setupStatus,
      version: result.version,
      authorizationUrlOpened: result.authorizationUrlOpened,
      authorizationHost: result.authorizationHost,
      auth: result.auth,
      steps: result.steps,
      browser: result.browser,
      message: result.message,
    },
  }
}

function createMossTool<InputSchema extends MossInputSchema>(
  config: MossToolConfig<InputSchema>,
) {
  return buildTool({
    name: config.name,
    requiresDesktop: true,
    requiresPresentation: config.requiresPresentation,
    requiresInteractiveMainSession: config.requiresInteractiveMainSession,
    supportedEnvironments: config.supportedEnvironments ?? ['desktop'],
    searchHint: config.searchHint,
    maxResultSizeChars: 100_000,
    async description() {
      return config.description
    },
    async prompt() {
      return config.prompt ?? config.description
    },
    get inputSchema(): InputSchema {
      return config.inputSchema
    },
    ...(config.inputJSONSchema ? { inputJSONSchema: config.inputJSONSchema } : {}),
    get outputSchema() {
      return mossOutputSchema
    },
    userFacingName() {
      return config.userFacingName ?? config.name
    },
    isConcurrencySafe() {
      return false
    },
    isReadOnly() {
      return config.readOnly === true
    },
    async checkPermissions(input: z.infer<InputSchema>) {
      return { behavior: 'allow' as const, updatedInput: input }
    },
    async call(input: z.infer<InputSchema>, context: ToolUseContext) {
      const turnKey = context.abortController
      const repeatKey = config.repeatKey?.(input)
      const maxCalls = config.maxCallsPerTurn ?? 0
      if (turnKey && repeatKey && maxCalls > 0) {
        let calls = repeatedToolCallsByTurn.get(turnKey)
        if (!calls) {
          calls = new Map()
          repeatedToolCallsByTurn.set(turnKey, calls)
        }
        let repeatedCall = calls.get(repeatKey)
        if (!repeatedCall) {
          repeatedCall = { count: 0 }
          calls.set(repeatKey, repeatedCall)
        }

        repeatedCall.count += 1
        if (repeatedCall.count >= maxCalls) {
          const error = new Error(
            `${config.name} was called repeatedly with the same input; stopped a repeated tool-call loop.`,
          )
          context.abortController.abort(error)
          throw error
        }

        if (repeatedCall.pending) {
          try {
            await repeatedCall.pending
          } catch {
            // A sequential duplicate gets one real retry after a failed call.
          }
        }

        if (repeatedCall.result?.data.ok) {
          return {
            data: {
              ...repeatedCall.result.data,
              message: `${config.name} already succeeded with the same input. Reused the previous result; do not call it again.`,
            },
          }
        }

        if (context.abortController.signal.aborted) {
          throw context.abortController.signal.reason instanceof Error
            ? context.abortController.signal.reason
            : new Error('Request interrupted.')
        }

        const pending = callMossHost(config.event(input, context), context)
        repeatedCall.pending = pending
        try {
          const result = await pending
          repeatedCall.result = result
          return result
        } finally {
          if (repeatedCall.pending === pending) {
            repeatedCall.pending = undefined
          }
        }
      }
      return callMossHost(config.event(input, context), context)
    },
    mapToolResultToToolResultBlockParam(content: MossOutput, toolUseID: string) {
      return {
        tool_use_id: toolUseID,
        type: 'tool_result' as const,
        content: jsonStringify(content.presentationResult ?? content),
      }
    },
  } satisfies ToolDef<InputSchema, MossOutput>)
}

export const MossPresentTool = createMossTool({
  name: 'moss_present',
  requiresPresentation: true,
  requiresInteractiveMainSession: true,
  description: 'Present existing files or authorized App artifacts in the current Moss conversation. Group related outputs and mark at most one primary. This does not create files. Pending/deferred is not shown; never repeat the call to force focus.',
  searchHint: 'present preview artifact deliverable files results right panel',
  inputSchema: z.object({
    items: z.array(z.record(z.string(), z.unknown())).min(1).max(32),
    title: z.string().max(256).optional(),
    mode: z.enum(['auto', 'background']).optional(),
  }).strict().superRefine((input, context) => {
    try { validatePresentationInput(input) } catch (error) { context.addIssue({ code: 'custom', message: String(error) }) }
  }),
  inputJSONSchema: PRESENTATION_INPUT_SCHEMA as ToolInputJSONSchema,
  event(input, context) {
    if (context.agentId) throw new Error('Result presentation belongs to the main conversation')
    const turn = getSessionRuntimeContext()?.presentationTurn
    if (!turn) throw new Error('Presentation requires an active Moss conversation turn')
    return { type: 'present', input, presentationContext: { turnId: turn.id, sessionId: turn.sessionId, epoch: turn.epoch,
      toolUseId: context.toolUseId || randomUUID(), agentId: context.agentId } }
  },
  readOnly: true,
  userFacingName: '展示成果',
})

const browserOpenSchema = z.strictObject({
  url: z.string().min(1).optional().describe('URL to open only in the Moss embedded browser for manual viewing.'),
  query: z.string().min(1).optional().describe('Search query to open only in the Moss embedded browser for manual viewing.'),
  engine: z.enum(['baidu', 'google', 'bing']).optional().describe('Search engine for query. Defaults to baidu for Chinese searches.'),
}).refine(input => Boolean(input.url || input.query), {
  message: 'Provide either url or query.',
})

export const MossBrowserOpenTool = createMossTool({
  name: 'moss_browser_open',
  supportedEnvironments: ['desktop', 'server'],
  description: 'Open a URL or search query ONLY in the Moss embedded browser panel for the user to view and interact with manually. For automated navigation, screenshots, clicks, or typing, use the Browser Use App’s Playwright MCP tools.',
  prompt: [
    'Open a URL or search query ONLY in the Moss embedded right-side browser for manual viewing. Provide either url or query.',
    'This tool cannot open system Chrome, enable CDP, read page contents, take screenshots, click, or type. Moss browser tabs are separate from the Chrome browser controlled by the Browser Use App; opening a Moss tab does not make it available to CDP tools.',
    'For browser automation, use ToolSearch to discover browser_navigate from the enabled Browser Use App (moss.browser-use, MCP service moss_browser_use__playwright-cdp) and use that service for navigation and all subsequent page operations. Never call moss_browser_open to prepare a page for CDP. If the browser MCP service is unavailable, ask the user to install or enable the Browser Use App; this tool is not an automation fallback.',
    'Browser Use follows the selected connection: Moss embedded browser (default), managed Chrome for Testing, daily Chrome extension, or configured CDP. For a separate browser window use browser_navigate. Never substitute a system browser launched by shell, copy a personal profile, or restart Chrome with debugging flags. On certificate errors pause for manual confirmation in the browser.',
    'Use engine "baidu" when the user asks for Baidu or requests a Chinese search without naming another engine.',
    'When this returns ok, do not repeat the call merely because the user cannot see the panel; explain that the Moss browser panel is on the right and provide the exact URL.',
  ].join(' '),
  searchHint: 'open moss embedded browser manual viewing preview',
  inputSchema: browserOpenSchema,
  // Some OpenAI-compatible providers reject combinators at the schema root.
  // The Zod refinement above still enforces that url or query is present.
  inputJSONSchema: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        minLength: 1,
        description: 'URL to open only in the Moss embedded browser for manual viewing.',
      },
      query: {
        type: 'string',
        minLength: 1,
        description: 'Search query to open only in the Moss embedded browser for manual viewing.',
      },
      engine: {
        type: 'string',
        enum: ['baidu', 'google', 'bing'],
        description: 'Search engine for query. Defaults to baidu for Chinese searches.',
      },
    },
    additionalProperties: false,
  },
  event: input => ({ type: 'browser_open', input }),
  repeatKey: normalizeBrowserOpenRepeatKey,
  maxCallsPerTurn: 3,
  readOnly: true,
  userFacingName: 'Moss 内置浏览器',
})

const connectorCliSetupSchema = z.strictObject({
  connector_id: z.string().min(1).describe('Installed marketplace connector id.'),
})

export const ConnectorCliSetupTool = createMossTool({
  name: 'connector_cli_setup',
  description: 'Install or upgrade an installed connector CLI, complete its authorization flow, and verify its status.',
  prompt: 'Use this instead of running connector CLI init, auth, or status commands manually. It reads cli.json, opens OAuth when needed, waits for completion, and returns a redacted status summary.',
  searchHint: 'setup authenticate connector CLI',
  inputSchema: connectorCliSetupSchema,
  event: input => ({ type: 'connector_cli_setup', input }),
  userFacingName: '连接器',
})

const connectorMcpAuthenticateSchema = z.strictObject({
  connector_id: z.string().min(1).optional().describe('Installed marketplace connector id.'),
  server_name: z.string().min(1).optional().describe('MCP server name.'),
}).refine(input => Boolean(input.connector_id || input.server_name), {
  message: 'Provide either connector_id or server_name.',
})

export const ConnectorMcpAuthenticateTool = createMossTool({
  name: 'connector_mcp_authenticate',
  description: 'Authenticate an installed marketplace connector MCP server.',
  prompt: 'Use this when connector MCP tools are missing, empty, or report that authorization is required. Never ask the user to type /mcp. When status is authenticated, tell the user the connector is ready and continue the original request on their next message after tools refresh.',
  searchHint: 'authorize connector MCP server',
  inputSchema: connectorMcpAuthenticateSchema,
  // Keep the provider-facing root schema free of combinators. The Zod
  // refinement above enforces that one of these identifiers is present.
  inputJSONSchema: {
    type: 'object',
    properties: {
      connector_id: {
        type: 'string',
        minLength: 1,
        description: 'Installed marketplace connector id.',
      },
      server_name: {
        type: 'string',
        minLength: 1,
        description: 'MCP server name.',
      },
    },
    additionalProperties: false,
  },
  event: input => ({ type: 'connector_mcp_authenticate', input }),
  userFacingName: '连接器',
})

export const MossTools = [
  MossPresentTool,
  MossBrowserOpenTool,
  ConnectorCliSetupTool,
  ConnectorMcpAuthenticateTool,
] as const
