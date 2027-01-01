import { validateFormContent } from './desktopForm.js'
import { normalizeToolSchema, toolRejection } from './normalizeToolSchema.js'
import { AsyncResource } from 'node:async_hooks'
import { setTimeout as delay } from 'node:timers/promises'
import { LiveToolCatalog, catalogRevision } from './liveToolCatalog.js'
import { listChangeHandler } from './listChangeHandler.js'
import { McpConnectionPool, type ConnectionControls } from './connectionPool.js'
import { mcpToolCatalogCache, McpToolCatalogCache } from './toolCatalogCache.js'
import { publishMcpToolCatalog } from './catalogUpdates.js'
import { terminateMcpProcessTree } from './processCleanup.js'
import { feature } from 'bun:bundle'
import { prepareMcpDirectoryLaunch } from '../../../packages/app-sdk/src/mcp/directories.mjs'
import { prepareMcpPython } from '../../../packages/app-sdk/src/mcp/python-runtime.mjs'
import { installMcpPathBindings, mcpLocalEnvironment } from '../../../packages/app-sdk/src/mcp/path-bindings.mjs'
import { getSessionRoots, withRegisteredRoots } from './sessionRoots.js'
import { trackSessionRoots } from './rootChanges.js'
import type {
  ContentBlockParam,
  ImageBlockParam,
  MessageParam,
} from '@anthropic-ai/sdk/resources/index.mjs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import {
  SseError,
  SSEClientTransport,
  type SSEClientTransportOptions,
} from '@modelcontextprotocol/sdk/client/sse.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { mcpShellCommand } from './mcpShellCommand.js'
import { discoveryPages } from './discoveryPages.js'
import { guardToolStream } from './guardToolStream.js'
import { limitMcpResponse } from './responseLimit.js'
import { parsePromptArguments } from './promptArguments.js'
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
  type StreamableHTTPClientTransportOptions,
} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {
  createFetchWithInit,
  type FetchLike,
  type Transport,
} from '@modelcontextprotocol/sdk/shared/transport.js'
import {
  CallToolResultSchema,
  ElicitRequestSchema,
  type ElicitRequestURLParams,
  type ElicitResult,
  ErrorCode,
  type JSONRPCMessage,
  ListPromptsResultSchema,
  ListResourcesResultSchema,
  ListRootsRequestSchema,
  type ListToolsResult,
  ListToolsResultSchema,
  ToolListChangedNotificationSchema,
  McpError,
  type PromptMessage,
  type ResourceLink,
} from '@modelcontextprotocol/sdk/types.js'
import zipObject from 'lodash-es/zipObject.js'
import pMap from 'p-map'
import { getIsInteractive, getOriginalCwd, getSessionId } from '../../bootstrap/state.js'
import type { Command } from '../../commands.js'
import { PRODUCT_URL } from '../../constants/product.js'
import type { AppState } from '../../state/AppState.js'
import {
  type Tool,
  type ToolCallProgress,
  toolMatchesName,
} from '../../Tool.js'
import { ListMcpResourcesTool } from '../../tools/ListMcpResourcesTool/ListMcpResourcesTool.js'
import { type MCPProgress, MCPTool } from '../../tools/MCPTool/MCPTool.js'
import { createMcpAuthTool } from '../../tools/McpAuthTool/McpAuthTool.js'
import { ReadMcpResourceTool } from '../../tools/ReadMcpResourceTool/ReadMcpResourceTool.js'
import { createAbortController } from '../../utils/abortController.js'
import { count } from '../../utils/array.js'
import { registerCleanup } from '../../utils/cleanupRegistry.js'
import { detectCodeIndexingFromMcpServerName } from '../../utils/codeIndexing.js'
import { logForDebugging } from '../../utils/debug.js'
import { isEnvDefinedFalsy, isEnvTruthy } from '../../utils/envUtils.js'
import {
  errorMessage,
  TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
} from '../../utils/errors.js'
import { getMCPUserAgent } from '../../utils/http.js'
import { maybeNotifyIDEConnected } from '../../utils/ide.js'
import { ImageResizeError, resizeImageBlockFromBuffer, sniffImageFormat } from '../../utils/imageResizer.js'
import { logMCPDebug, logMCPError } from '../../utils/log.js'
import {
  getBinaryBlobSavedMessage,
  getFormatDescription,
  getLargeOutputInstructions,
  persistBinaryContent,
  resolveBinaryMimeType,
} from '../../utils/mcpOutputStorage.js'
import {
  getContentSizeEstimate,
  type MCPToolResult,
  mcpContentNeedsTruncation,
  truncateMcpContentIfNeeded,
} from '../../utils/mcpValidation.js'
import { WebSocketTransport } from '../../utils/mcpWebSocketTransport.js'
import { memoizeWithLRU } from '../../utils/memoize.js'
import { getWebSocketTLSOptions } from '../../utils/mtls.js'
import {
  getModelFetchOptions,
  getProxyFetchOptions,
  getWebSocketProxyAgent,
  getWebSocketProxyUrl,
} from '../../utils/proxy.js'
import { recursivelySanitizeUnicode } from '../../utils/sanitization.js'
import { getSessionIngressAuthToken } from '../../utils/sessionIngressAuth.js'
import { subprocessEnv } from '../../utils/subprocessEnv.js'
import {
  isPersistError,
  persistToolResult,
} from '../../utils/toolResultStorage.js'
import {
  type AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
  logEvent,
} from '../analytics/index.js'
import {
  type ElicitationWaitingState,
  runElicitationHooks,
  runElicitationResultHooks,
} from './elicitationHandler.js'
import { buildMcpToolName } from './mcpStringUtils.js'
import { normalizeNameForMCP } from './normalization.js'
import { getLoggingSafeMcpBaseUrl } from './utils.js'

/* eslint-disable @typescript-eslint/no-require-imports */
const fetchMcpSkillsForClient = feature('MCP_SKILLS')
  ? (
      require('../../skills/mcpSkills.js') as typeof import('../../skills/mcpSkills.js')
    ).fetchMcpSkillsForClient
  : null

import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import type { AssistantMessage } from 'src/types/message.js'
/* eslint-enable @typescript-eslint/no-require-imports */
import { classifyMcpToolForCollapse } from '../../tools/MCPTool/classifyForCollapse.js'
import { clearKeychainCache } from '../../utils/secureStorage/macOsKeychainHelpers.js'
import { sleep } from '../../utils/sleep.js'
import { getSessionIdContext, getSessionRuntimeContext } from '../../utils/sessionIdContext.js'
import {
  McpToolTimeoutError,
  configuredToolTimeoutMs,
  getMcpToolTimeoutPolicy,
  nextMcpTimeout,
  waitForMcpElicitation,
} from './mcpTimeout.js'
import {
  McpAuthProvider,
  canRetryMcpAuthentication,
  getServerKey,
  mcpToolChallenge,
  wrapFetchWithStepUpDetection,
} from './auth.js'
import { getAllMcpConfigs, getMcpReconnectBlockReason, isMcpServerDisabled, WORKSPACE_MCP_WARNING } from './config.js'
import { getMcpServerHeaders } from './headersHelper.js'
import { SdkControlClientTransport } from './SdkControlTransport.js'
import type {
  ConnectedMCPServer,
  MCPServerConnection,
  McpSdkServerConfig,
  ScopedMcpServerConfig,
  ServerResource,
} from './types.js'

/**
 * Custom error class to indicate that an MCP tool call failed due to
 * authentication issues (e.g., expired OAuth token returning 401).
 * This error should be caught at the tool execution layer to update
 * the client's status to 'needs-auth'.
 */
export class McpAuthError extends Error {
  serverName: string
  constructor(serverName: string, message: string) {
    super(message)
    this.name = 'McpAuthError'
    this.serverName = serverName
  }
}

/**
 * The cached session has been cleared. A closed connection, unlike an
 * explicit session rejection, can leave the outcome of a call unknown.
 */
class McpSessionExpiredError extends Error {
  constructor(serverName: string, readonly outcomeUnknown: boolean) {
    super(outcomeUnknown
      ? `MCP server "${serverName}" connection closed. The tool may have run. Check the result before retrying.`
      : `MCP server "${serverName}" session expired`)
    this.name = 'McpSessionExpiredError'
  }
}

// Only the HTTP transport can establish that the server rejected a call
// before running it. A tool's JSON-RPC error with the same code cannot.
class McpHelperRejectedError extends Error {}

/**
 * Thrown when an MCP tool returns `isError: true`. Carries the result's `_meta`
 * so SDK consumers can still receive it — per the MCP spec, `_meta` is on the
 * base Result type and is valid on error results.
 */
export class McpToolCallError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS extends TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS {
  constructor(
    message: string,
    telemetryMessage: string,
    readonly mcpMeta?: { _meta?: Record<string, unknown> },
    readonly images: ImageBlockParam[] = [],
  ) {
    super(message, telemetryMessage)
    this.name = 'McpToolCallError'
  }
}

/**
 * Detects whether an error is an MCP "Session not found" error (HTTP 404 + JSON-RPC code -32001).
 * Per the MCP spec, servers return 404 when a session ID is no longer valid.
 * We check both signals to avoid false positives from generic 404s (wrong URL, server gone, etc.).
 */
export function isMcpSessionExpiredError(error: Error): boolean {
  const httpStatus =
    'code' in error ? (error as Error & { code?: number }).code : undefined
  if (httpStatus !== 404) {
    return false
  }
  // The SDK embeds the response body text in the error message.
  // MCP servers return: {"error":{"code":-32001,"message":"Session not found"},...}
  // Check for the JSON-RPC error code to distinguish from generic web server 404s.
  return (
    error.message.includes('"code":-32001') ||
    error.message.includes('"code": -32001')
  )
}

const DEFAULT_MCP_ELICITATION_TIMEOUT_MS = 120_000

/**
 * Cap on MCP tool descriptions and server instructions sent to the model.
 * OpenAPI-generated MCP servers have been observed dumping 15-60KB of endpoint
 * docs into tool.description; this caps the p95 tail without losing the intent.
 */
const MAX_MCP_DESCRIPTION_LENGTH = 4096

export function truncateMcpDescription(text: string): string {
  if (text.length <= MAX_MCP_DESCRIPTION_LENGTH) return text
  let end = MAX_MCP_DESCRIPTION_LENGTH
  const last = text.charCodeAt(end - 1)
  if (last >= 0xd800 && last <= 0xdbff) end--
  return text.slice(0, end) + '… [truncated]'
}
const MAX_MCP_ANNOTATED_RESULT_CHARS = 500_000

function getPositiveTimeout(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function getMcpElicitationTimeoutMs(): number {
  return getPositiveTimeout(
    'MCP_ELICITATION_TIMEOUT',
    DEFAULT_MCP_ELICITATION_TIMEOUT_MS,
  )
}

import { mkdir, readFile, unlink, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { getMossConfigHomeDir } from '../../utils/envUtils.js'
import { jsonParse, jsonStringify } from '../../utils/slowOperations.js'

const MCP_AUTH_CACHE_TTL_MS = 15 * 60 * 1000 // 15 min

type McpAuthCacheData = Record<string, { timestamp: number }>

function getMcpAuthCachePath(): string {
  return join(getMossConfigHomeDir(), 'mcp-needs-auth-cache.json')
}

// Memoized so N concurrent isMcpAuthCached() calls during batched connection
// share a single file read instead of N reads of the same file. Invalidated
// on write (setMcpAuthCacheEntry) and clear (clearMcpAuthCache). Not using
// lodash memoize because we need to null out the cache, not delete by key.
let authCachePromise: Promise<McpAuthCacheData> | null = null

function getMcpAuthCache(): Promise<McpAuthCacheData> {
  if (!authCachePromise) {
    authCachePromise = readFile(getMcpAuthCachePath(), 'utf-8')
      .then(data => {
        const cache = jsonParse(data)
        return cache && typeof cache === 'object' && !Array.isArray(cache)
          ? cache as McpAuthCacheData : {}
      })
      .catch(() => ({}))
  }
  return authCachePromise
}

async function isMcpAuthCached(serverId: string): Promise<boolean> {
  const cache = await getMcpAuthCache()
  const entry = cache[serverId]
  if (!entry) {
    return false
  }
  return Date.now() - entry.timestamp < MCP_AUTH_CACHE_TTL_MS
}

// Serialize cache writes through a promise chain to prevent concurrent
// read-modify-write races when multiple servers return 401 in the same batch
let writeChain = Promise.resolve()

function setMcpAuthCacheEntry(serverId: string): void {
  writeChain = writeChain
    .then(async () => {
      const cache = await getMcpAuthCache()
      cache[serverId] = { timestamp: Date.now() }
      const cachePath = getMcpAuthCachePath()
      await mkdir(dirname(cachePath), { recursive: true })
      await writeFile(cachePath, jsonStringify(cache))
      // Invalidate the read cache so subsequent reads see the new entry.
      // Safe because writeChain serializes writes: the next write's
      // getMcpAuthCache() call will re-read the file with this entry present.
      authCachePromise = null
    })
    .catch(() => {
      // Best-effort cache write
    })
}

export function clearMcpAuthCache(name?: string): Promise<void> {
  writeChain = writeChain.then(async () => {
    const file = getMcpAuthCachePath()
    if (name === undefined) {
      authCachePromise = null
      await unlink(file)
      return
    }
    const cache = await getMcpAuthCache()
    const keys = Object.keys(cache).filter(key =>
      key === name || (key.startsWith(name + '|') && key.length === name.length + 17),
    )
    if (!keys.length) return
    for (const key of keys) delete cache[key]
    await writeFile(file, jsonStringify(cache))
    authCachePromise = null
  }).catch(() => {})
  return writeChain
}

/**
 * Spread-ready analytics field for the server's base URL. Calls
 * getLoggingSafeMcpBaseUrl once (not twice like the inline ternary it replaces).
 * Typed as AnalyticsMetadata since the URL is query-stripped and safe to log.
 */
function mcpBaseUrlAnalytics(serverRef: ScopedMcpServerConfig): {
  mcpServerBaseUrl?: AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS
} {
  const url = getLoggingSafeMcpBaseUrl(serverRef)
  return url
    ? {
        mcpServerBaseUrl:
          url as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
      }
    : {}
}

/**
 * Shared handler for sse/http auth failures during connect:
 * emits tengu_mcp_server_needs_auth, caches the needs-auth entry, and returns
 * the needs-auth connection result.
 */
function handleRemoteAuthFailure(
  name: string,
  serverRef: ScopedMcpServerConfig,
  transportType: 'sse' | 'http',
): MCPServerConnection {
  logEvent('tengu_mcp_server_needs_auth', {
    transportType:
      transportType as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
    ...mcpBaseUrlAnalytics(serverRef),
  })
  const label: Record<typeof transportType, string> = {
    sse: 'SSE',
    http: 'HTTP',
  }
  logMCPDebug(
    name,
    `Authentication required for ${label[transportType]} server`,
  )
  if (serverRef.type === 'sse' || serverRef.type === 'http') {
    setMcpAuthCacheEntry(getServerKey(name, serverRef))
  }
  return { name, type: 'needs-auth', config: serverRef }
}


// Minimal interface for WebSocket instances passed to mcpWebSocketTransport
type WsClientLike = {
  readonly readyState: number
  close(): void
  send(data: string): void
}

/**
 * Create a ws.WebSocket client with the MCP protocol.
 * Bun's ws shim types lack the 3-arg constructor (url, protocols, options)
 * that the real ws package supports, so we cast the constructor here.
 */
async function createNodeWsClient(
  url: string,
  options: Record<string, unknown>,
): Promise<WsClientLike> {
  const wsModule = await import('ws')
  const WS = wsModule.default as unknown as new (
    url: string,
    protocols: string[],
    options: Record<string, unknown>,
  ) => WsClientLike
  return new WS(url, ['mcp'], options)
}

const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
])

export function getConnectionTimeoutMs(): number {
  const configured = parseInt(process.env.MCP_TIMEOUT || '', 10) || 30000
  return process.env.MCP_CONNECTION_NONBLOCKING === 'true'
    ? Math.min(configured, 5000)
    : configured
}

/**
 * Default timeout for individual MCP requests (auth, tool calls, etc.)
 */
const MCP_REQUEST_TIMEOUT_MS = 60000

/**
 * MCP Streamable HTTP spec requires clients to advertise acceptance of both
 * JSON and SSE on every POST. Servers that enforce this strictly reject
 * requests without it (HTTP 406).
 * https://modelcontextprotocol.io/specification/2025-03-26/basic/transports#sending-messages-to-the-server
 */
const MCP_STREAMABLE_HTTP_ACCEPT = 'application/json, text/event-stream'

/**
 * Wraps a fetch function to apply a fresh timeout signal to each request.
 * This avoids the bug where a single AbortSignal.timeout() created at connection
 * time becomes stale after 60 seconds, causing all subsequent requests to fail
 * immediately with "The operation timed out." Tool calls can explicitly
 * extend the 60-second transport deadline.
 *
 * Also ensures the Accept header required by the MCP Streamable HTTP spec is
 * present on POSTs. The MCP SDK sets this inside StreamableHTTPClientTransport.send(),
 * but it is attached to a Headers instance that passes through an object spread here,
 * and some runtimes/agents have been observed dropping it before it reaches the wire.
 * See https://github.com/anthropics/claude-agent-sdk-typescript/issues/202.
 * Normalizing here (the last wrapper before fetch()) guarantees it is sent.
 *
 * GET requests are excluded from the timeout since, for MCP transports, they are
 * long-lived SSE streams meant to stay open indefinitely. (Auth-related GETs use
 * a separate fetch wrapper with its own timeout in auth.ts.)
 *
 * @param baseFetch - The fetch function to wrap
 */
export function wrapFetchWithTimeout(baseFetch: FetchLike, serverTimeout?: number): FetchLike {
  let getUnavailable = false
  return async (url: string | URL, init?: RequestInit) => {
    const method = (init?.method ?? 'GET').toUpperCase()

    // Skip timeout for GET requests - in MCP transports, these are long-lived SSE streams.
    // (OAuth discovery GETs in auth.ts use a separate createAuthFetch() with its own timeout.)
    if (method === 'GET') {
      const response = await baseFetch(url, init)
      // Without a working GET stream, an unanswered POST cannot deliver a
      // late result. A successful reconnect restores that possibility.
      getUnavailable = !response.ok
      return limitMcpResponse(response)
    }

    // Normalize headers and guarantee the Streamable-HTTP Accept value. new Headers()
    // accepts HeadersInit | undefined and copies from plain objects, tuple arrays,
    // and existing Headers instances — so whatever shape the SDK handed us, the
    // Accept value survives the spread below as an own property of a concrete object.
    // eslint-disable-next-line eslint-plugin-n/no-unsupported-features/node-builtins
    const headers = new Headers(init?.headers)
    if (!headers.has('accept')) {
      headers.set('accept', MCP_STREAMABLE_HTTP_ACCEPT)
    }

    // Use setTimeout instead of AbortSignal.timeout() so we can clearTimeout on
    // completion. AbortSignal.timeout's internal timer is only released when the
    // signal is GC'd, which in Bun is lazy — ~2.4KB of native memory per request
    // lingers for the full 60s even when the request completes in milliseconds.
    let requestTimeout = MCP_REQUEST_TIMEOUT_MS
    const toolTimeout = configuredToolTimeoutMs(serverTimeout)
    if (
      toolTimeout !== undefined && toolTimeout > requestTimeout &&
      method === 'POST' && typeof init?.body === 'string'
    ) {
      try {
        if (JSON.parse(init.body)?.method === 'tools/call') {
          // Progress can arrive on a separate channel before the POST completes.
          requestTimeout = toolTimeout
        }
      } catch {
        // Non-JSON requests retain the transport deadline.
      }
    }
    const controller = new AbortController()
    const timer = setTimeout(
      c =>
        c.abort(new DOMException('The operation timed out.', 'TimeoutError')),
      requestTimeout,
      controller,
    )
    timer.unref?.()

    const parentSignal = init?.signal
    const abort = () => controller.abort(parentSignal?.reason)
    parentSignal?.addEventListener('abort', abort)
    if (parentSignal?.aborted) {
      controller.abort(parentSignal.reason)
    }

    const cleanup = () => {
      clearTimeout(timer)
      parentSignal?.removeEventListener('abort', abort)
    }

    try {
      const response = limitMcpResponse(await baseFetch(url, {
        ...init,
        ...(requestTimeout > MCP_REQUEST_TIMEOUT_MS
          ? getModelFetchOptions(requestTimeout, requestTimeout) : {}),
        headers,
        signal: controller.signal,
      }))
      cleanup()
      return method === 'POST'
        ? guardToolStream(response, init?.body, getUnavailable)
        : response
    } catch (error) {
      cleanup()
      throw error
    }
  }
}

export function getMcpServerConnectionBatchSize(): number {
  return parseInt(process.env.MCP_SERVER_CONNECTION_BATCH_SIZE || '', 10) || 3
}

function getRemoteMcpServerConnectionBatchSize(): number {
  return (
    parseInt(process.env.MCP_REMOTE_SERVER_CONNECTION_BATCH_SIZE || '', 10) ||
    20
  )
}

function isLocalMcpServer(config: ScopedMcpServerConfig): boolean {
  return !config.type || config.type === 'stdio' || config.type === 'sdk'
}

// For the IDE MCP servers, we only include specific tools
const ALLOWED_IDE_TOOLS = ['mcp__ide__executeCode', 'mcp__ide__getDiagnostics']
function isIncludedMcpTool(tool: Tool): boolean {
  return (
    !tool.name.startsWith('mcp__ide__') || ALLOWED_IDE_TOOLS.includes(tool.name)
  )
}

/**
 * Generates the cache key for a server connection
 * @param name Server name
 * @param serverRef Server configuration
 * @returns Cache key string
 */
export function getServerCacheKey(
  name: string,
  serverRef: ScopedMcpServerConfig,
): string {
  return `${getMcpCacheSessionId()}-${name}-${jsonStringify(serverRef)}`
}

function getMcpCacheSessionId(): string {
  return getSessionRuntimeContext()?.mcpLifetime?.id ?? getSessionIdContext() ?? 'global'
}

export function getMcpClientFetchCacheKey(
  clientOrName: Pick<MCPServerConnection, 'name'> & {
    cacheSessionId?: string
  },
): string {
  const id = clientOrName.cacheSessionId ?? getMcpCacheSessionId()
  const lifetime = getSessionRuntimeContext()?.mcpLifetime
  lifetime?.signal.throwIfAborted()
  if (lifetime && lifetime.id === id) {
    if (!lifetimeFetchKeys.has(id)) lifetimeFetchKeys.set(id, new Set())
    lifetimeFetchKeys.get(id)!.add(clientOrName.name)
  }
  return `${id}-${clientOrName.name}`
}

const lifetimeFetchKeys = new Map<string, Set<string>>()
const connectionFetchKeys = new Map<string, { fetchKey: string; name: string }>()
const connectionPool = new McpConnectionPool<MCPServerConnection>({
  maxConnections: 64, maxStarting: 4, maxQueued: 128,
  retired(key) {
    const entry = connectionFetchKeys.get(key)
    if (!entry) return
    connectionFetchKeys.delete(key)
    fetchToolsForClient.cache.delete(entry.fetchKey)
    fetchResourcesForClient.cache.delete(entry.fetchKey)
    fetchCommandsForClient.cache.delete(entry.fetchKey)
    if (feature('MCP_SKILLS')) fetchMcpSkillsForClient!.cache.delete(entry.name)
  },
})
export const getMcpRuntimeStats = () => ({ ...connectionPool.stats(), lifetimes: lifetimeFetchKeys.size, catalog: mcpToolCatalogCache.stats() })
export const getMcpLifetimeStats = (id: string) => connectionPool.ownerStats(id)
export const updateMcpLifetimeIdle = (id: string, ms: number) => connectionPool.updateOwnerIdle(id, ms)
export async function releaseMcpLifetime(id: string) {
  await connectionPool.closeOwner(id)
  for (const name of lifetimeFetchKeys.get(id) || []) {
    const key = `${id}-${name}`
    fetchToolsForClient.cache.delete(key); fetchResourcesForClient.cache.delete(key); fetchCommandsForClient.cache.delete(key)
  }
  lifetimeFetchKeys.delete(id)
}

export async function releaseMcpServers(id: string, names: readonly string[]) {
  const keys = new Set(names.map(name => `${id}-${name}`))
  await Promise.all([...connectionFetchKeys].filter(([, entry]) => keys.has(entry.fetchKey)).map(([key]) => connectionPool.close(key)))
  for (const key of keys) {
    fetchToolsForClient.cache.delete(key); fetchResourcesForClient.cache.delete(key); fetchCommandsForClient.cache.delete(key)
  }
  for (const name of names) lifetimeFetchKeys.get(id)?.delete(name)
}

export function mcpCatalogKey(name: string, config: ScopedMcpServerConfig): string {
  // Sharing schemas never shares transports. Credentials, workspace and inherited launch env
  // participate in the hash; none are retained as plaintext in the catalog cache.
  const { scope: _scope, ...launch } = config
  return McpToolCatalogCache.key([name, launch, getOriginalCwd(), subprocessEnv()])
}

export function connectToServer(name: string, serverRef: ScopedMcpServerConfig, serverStats?: {
  totalServers: number; stdioCount: number; sseCount: number; httpCount: number; sseIdeCount: number; wsIdeCount: number
}): Promise<MCPServerConnection> {
  if (name === 'workspace') {
    return Promise.resolve({ name, type: 'failed', config: serverRef, error: WORKSPACE_MCP_WARNING })
  }
  const key = getServerCacheKey(name, serverRef), runtime = getSessionRuntimeContext()
  if (runtime?.mcpLifetime?.revokedServers?.has(name)) return Promise.reject(new Error('此 MCP 服务已从会话撤销，请更新会话工具后重试。'))
  connectionFetchKeys.set(key, { fetchKey: getMcpClientFetchCacheKey({ name }), name })
  const pending = connectionPool.acquire(key, runtime?.mcpLifetime,
    controls => openMcpConnection(name, serverRef, controls, serverStats),
    runtime?.appToolPolicy?.mcpServers[name]?.mcpIdleTimeoutMs || 0)
  void pending.catch(() => { if (!connectionPool.has(key)) connectionFetchKeys.delete(key) })
  return pending
}

function connectionErrorMessage(error: unknown, config: ScopedMcpServerConfig): string {
  const origin = getLoggingSafeMcpBaseUrl(config)
  // The transport SDK includes untrusted response bodies in its error text.
  if (error instanceof StreamableHTTPError || error instanceof SseError) {
    const status = error.code && error.code >= 100 && error.code <= 599
      ? `HTTP ${error.code}`
      : 'Transport error'
    return origin ? `${status} from ${origin}` : status
  }
  const message = errorMessage(error)
  return 'url' in config && config.url
    ? message.replaceAll(config.url, origin ?? '[REDACTED]')
    : message
}

async function openMcpConnection(name: string, serverRef: ScopedMcpServerConfig, controls: ConnectionControls, serverStats?: {
  totalServers: number; stdioCount: number; sseCount: number; httpCount: number; sseIdeCount: number; wsIdeCount: number
}, legacySse = false): Promise<MCPServerConnection> {
    const connectStartTime = Date.now()
    const timeoutMs = legacySse ? Math.min(5000, getConnectionTimeoutMs()) : getConnectionTimeoutMs()
    const serverOrigin = getLoggingSafeMcpBaseUrl(serverRef)
    const cacheSessionId = getMcpCacheSessionId()
    let inProcessServer:
      | { connect(t: Transport): Promise<void>; close(): Promise<void> }
      | undefined
    let transport: Transport | undefined, client: Client | undefined
    let directoryLaunch: Awaited<ReturnType<typeof prepareMcpDirectoryLaunch>> = null
    let localEnvironment: NodeJS.ProcessEnv | undefined
    let retained = false, transportClose: Promise<void> | undefined
    let unregisterHandshakeCleanup: (() => void) | undefined
    // OAuth discovery can replace the initial 401 with a metadata error.
    // Only the configured endpoint can set or clear this challenge.
    let authChallenge = false
    let authorizationSource: 'static' | 'helper' | undefined
    let initializeRejected = false
    let eventStreamOpens = 0
    let lastEventStreamOpen = 0
    const fetchRemote: FetchLike = async (url, init) => {
      // A server can close each event stream with retry: 0. Allow the initial
      // burst, then space out GETs without delaying any tool POSTs.
      if (serverRef.type === 'http' && !legacySse && init?.method === 'GET' &&
          new URL(url).href === new URL(serverRef.url).href &&
          new Headers(init.headers).get('accept') === 'text/event-stream') {
        if (++eventStreamOpens > 4) {
          const waitMs = Math.ceil(lastEventStreamOpen + 25 - performance.now())
          if (waitMs > 0) await delay(waitMs, undefined, { signal: init.signal ?? controls.signal })
        }
        lastEventStreamOpen = performance.now()
      }
      const response = await fetch(url, {
        ...init,
        ...(typeof Bun !== 'undefined' && getProxyFetchOptions(url)),
      })
      if (
        authorizationSource === 'helper' && (response.status === 401 || response.status === 403) &&
        init?.method === 'POST' && typeof init.body === 'string' &&
        jsonParse(init.body)?.method === 'tools/call'
      ) {
        await response.body?.cancel().catch(() => {})
        throw new McpHelperRejectedError(`MCP server "${name}" rejected headersHelper authorization (HTTP ${response.status})`)
      }
      if (
        (serverRef.type === 'http' || serverRef.type === 'sse') &&
        new URL(url).href === new URL(serverRef.url).href
      ) {
        authChallenge = response.status === 401
        if (!retained && serverRef.type === 'http' && !legacySse && response.status >= 400 &&
            response.status < 500 && ![401, 403, 429].includes(response.status) &&
            typeof init?.body === 'string') {
          initializeRejected = jsonParse(init.body)?.method === 'initialize'
        }
      }
      return response
    }
    const closeTransport = () => !transport && !client ? Promise.resolve() : transportClose ??= (async () => {
      if (transport instanceof StdioClientTransport) await terminateMcpProcessTree(transport.pid)
      await transport?.close().catch(() => {})
      await client?.close().catch(() => {})
    })()
    const abortTransport = () => { void closeTransport() }
    controls.signal.addEventListener('abort', abortTransport, { once: true })
    try {
      controls.signal.throwIfAborted()

      // If we have the session ingress JWT, we will connect via the session ingress rather than
      // to remote MCP's directly.
      const sessionIngressToken = getSessionIngressAuthToken()

      const enterpriseFetch = getSessionRuntimeContext()?.serverAppFetch?.(name)
      if (serverRef.type === 'http' && enterpriseFetch) {
        transport = new StreamableHTTPClientTransport(new URL(serverRef.url), { fetch: enterpriseFetch })
      } else if (serverRef.type === 'sse' || (legacySse && serverRef.type === 'http')) {
        // Create an auth provider for this server
        const authProvider = new McpAuthProvider(name, serverRef)

        // Get combined headers (static + dynamic)
        const resolved = await getMcpServerHeaders(name, serverRef)
        const combinedHeaders = resolved.headers
        authorizationSource = resolved.authorizationSource

        // Use the auth provider with SSEClientTransport
        const transportOptions: SSEClientTransportOptions = {
          authProvider: authorizationSource ? undefined : authProvider,
          // Use fresh timeout per request to avoid stale AbortSignal bug.
          // Step-up detection wraps innermost so the 403 is seen before the
          // SDK's handler calls auth() → tokens().
          fetch: wrapFetchWithTimeout(
            wrapFetchWithStepUpDetection(createFetchWithInit(fetchRemote), authProvider),
            serverRef.timeout,
          ),
          requestInit: {
            headers: {
              'User-Agent': getMCPUserAgent(),
              ...combinedHeaders,
            },
          },
        }

        // IMPORTANT: Always set eventSourceInit with a fetch that does NOT use the
        // timeout wrapper. The EventSource connection is long-lived (stays open indefinitely
        // to receive server-sent events), so applying a 60-second timeout would kill it.
        // The timeout is only meant for individual API requests (POST, auth refresh), not
        // the persistent SSE stream.
        transportOptions.eventSourceInit = {
          fetch: async (url: string | URL, init?: RequestInit) => {
            // Get auth headers from the auth provider
            const authHeaders: Record<string, string> = {}
            const tokens = !authorizationSource && await authProvider.tokens()
            if (tokens) {
              authHeaders.Authorization = `Bearer ${tokens.access_token}`
            }

            const proxyOptions = getProxyFetchOptions(url)
            // eslint-disable-next-line eslint-plugin-n/no-unsupported-features/node-builtins
            return limitMcpResponse(await fetchRemote(url, {
              ...init,
              ...proxyOptions,
              headers: {
                'User-Agent': getMCPUserAgent(),
                ...authHeaders,
                ...init?.headers,
                ...combinedHeaders,
                Accept: 'text/event-stream',
              },
            }), () => {
              // EventSource retries a broken stream without settling the
              // pending RPCs. Close this transport to release those callers.
              void closeTransport()
            })
          },
        }

        transport = new SSEClientTransport(
          new URL(serverRef.url),
          transportOptions,
        )
        logMCPDebug(name, `SSE transport initialized, awaiting connection`)
      } else if (serverRef.type === 'sse-ide') {
        logMCPDebug(name, `Setting up SSE-IDE transport to ${serverOrigin}`)
        // IDE servers don't need authentication
        // TODO: Use the auth token provided in the lockfile
        const proxyOptions = getProxyFetchOptions(serverRef.url)
        const transportOptions: SSEClientTransportOptions =
          proxyOptions.dispatcher || typeof Bun !== 'undefined'
            ? {
                eventSourceInit: {
                  fetch: async (url: string | URL, init?: RequestInit) => {
                    // eslint-disable-next-line eslint-plugin-n/no-unsupported-features/node-builtins
                    return fetch(url, {
                      ...init,
                      ...getProxyFetchOptions(url),
                      headers: {
                        'User-Agent': getMCPUserAgent(),
                        ...init?.headers,
                      },
                    })
                  },
                },
              }
            : {}

        transport = new SSEClientTransport(
          new URL(serverRef.url),
          Object.keys(transportOptions).length > 0
            ? transportOptions
            : undefined,
        )
      } else if (serverRef.type === 'ws-ide') {
        const tlsOptions = getWebSocketTLSOptions()
        const wsHeaders = {
          'User-Agent': getMCPUserAgent(),
          ...(serverRef.authToken && {
            'X-Claude-Code-Ide-Authorization': serverRef.authToken,
          }),
        }

        let wsClient: WsClientLike
        if (typeof Bun !== 'undefined') {
          // Bun's WebSocket supports headers/proxy/tls options but the DOM typings don't
          // eslint-disable-next-line eslint-plugin-n/no-unsupported-features/node-builtins
          wsClient = new globalThis.WebSocket(serverRef.url, {
            protocols: ['mcp'],
            headers: wsHeaders,
            proxy: getWebSocketProxyUrl(serverRef.url),
            tls: tlsOptions || undefined,
          } as unknown as string[])
        } else {
          wsClient = await createNodeWsClient(serverRef.url, {
            headers: wsHeaders,
            agent: getWebSocketProxyAgent(serverRef.url),
            ...(tlsOptions || {}),
          })
        }
        transport = new WebSocketTransport(wsClient)
      } else if (serverRef.type === 'ws') {
        logMCPDebug(
          name,
          `Initializing WebSocket transport to ${serverOrigin}`,
        )

        const { headers: combinedHeaders } = await getMcpServerHeaders(name, serverRef)

        const tlsOptions = getWebSocketTLSOptions()
        const wsHeaders = {
          'User-Agent': getMCPUserAgent(),
          ...(sessionIngressToken && {
            Authorization: `Bearer ${sessionIngressToken}`,
          }),
          ...combinedHeaders,
        }

        logMCPDebug(
          name,
          `WebSocket transport options: ${jsonStringify({
            url: serverOrigin,
            headerNames: Object.keys(wsHeaders),
            hasSessionAuth: !!sessionIngressToken,
          })}`,
        )

        let wsClient: WsClientLike
        if (typeof Bun !== 'undefined') {
          // Bun's WebSocket supports headers/proxy/tls options but the DOM typings don't
          // eslint-disable-next-line eslint-plugin-n/no-unsupported-features/node-builtins
          wsClient = new globalThis.WebSocket(serverRef.url, {
            protocols: ['mcp'],
            headers: wsHeaders,
            proxy: getWebSocketProxyUrl(serverRef.url),
            tls: tlsOptions || undefined,
          } as unknown as string[])
        } else {
          wsClient = await createNodeWsClient(serverRef.url, {
            headers: wsHeaders,
            agent: getWebSocketProxyAgent(serverRef.url),
            ...(tlsOptions || {}),
          })
        }
        transport = new WebSocketTransport(wsClient)
      } else if (serverRef.type === 'http') {
        logMCPDebug(name, `Initializing HTTP transport to ${serverOrigin}`)
        logMCPDebug(
          name,
          `Node version: ${process.version}, Platform: ${process.platform}`,
        )
        logMCPDebug(
          name,
          `Environment: ${jsonStringify({
            NODE_OPTIONS: process.env.NODE_OPTIONS || 'not set',
            UV_THREADPOOL_SIZE: process.env.UV_THREADPOOL_SIZE || 'default',
            HTTP_PROXY: process.env.HTTP_PROXY || 'not set',
            HTTPS_PROXY: process.env.HTTPS_PROXY || 'not set',
            NO_PROXY: process.env.NO_PROXY || 'not set',
          })}`,
        )

        // Create an auth provider for this server
        const authProvider = new McpAuthProvider(name, serverRef)

        // Get combined headers (static + dynamic)
        const resolved = await getMcpServerHeaders(name, serverRef)
        const combinedHeaders = resolved.headers
        authorizationSource = resolved.authorizationSource

        // Check if this server has stored OAuth tokens. If so, the SDK's
        // authProvider will set Authorization — don't override with the
        // session ingress token (SDK merges requestInit AFTER authProvider).
        // Proxied MCP URLs have no stored OAuth, so they still
        // get the ingress token. See PR #24454 discussion.
        const hasOAuthTokens = !authorizationSource && !!(await authProvider.tokens())

        // Use the auth provider with StreamableHTTPClientTransport
        const proxyOptions = getProxyFetchOptions(serverRef.url)
        logMCPDebug(
          name,
          `Proxy options: ${proxyOptions.dispatcher ? 'custom dispatcher' : 'default'}`,
        )

        const transportOptions: StreamableHTTPClientTransportOptions = {
          authProvider: authorizationSource ? undefined : authProvider,
          // Use fresh timeout per request to avoid stale AbortSignal bug.
          // Step-up detection wraps innermost so the 403 is seen before the
          // SDK's handler calls auth() → tokens().
          fetch: wrapFetchWithTimeout(
            wrapFetchWithStepUpDetection(createFetchWithInit(fetchRemote), authProvider),
            serverRef.timeout,
          ),
          requestInit: {
            ...proxyOptions,
            headers: {
              'User-Agent': getMCPUserAgent(),
              ...(sessionIngressToken &&
                !hasOAuthTokens && {
                  Authorization: `Bearer ${sessionIngressToken}`,
                }),
              ...combinedHeaders,
            },
          },
        }

        logMCPDebug(
          name,
          `HTTP transport options: ${jsonStringify({
            url: serverOrigin,
            headerNames: Object.keys(transportOptions.requestInit?.headers ?? {}),
            hasAuthProvider: !!transportOptions.authProvider,
            timeoutMs: MCP_REQUEST_TIMEOUT_MS,
          })}`,
        )

        transport = new StreamableHTTPClientTransport(
          new URL(serverRef.url),
          transportOptions,
        )
        logMCPDebug(name, `HTTP transport created successfully`)
      } else if (serverRef.type === 'sdk') {
        throw new Error('SDK servers should be handled in print.ts')
      } else if (serverRef.type === 'stdio' || !serverRef.type) {
        directoryLaunch = await prepareMcpDirectoryLaunch(serverRef, serverRef.env?.MOSS_SESSION_WORKSPACE ?? getOriginalCwd())
        localEnvironment = mcpLocalEnvironment(serverRef, {
          ...subprocessEnv(),
          CLAUDE_PROJECT_DIR: serverRef.env?.MOSS_SESSION_WORKSPACE ?? getOriginalCwd(),
        })
        if (localEnvironment.AWS_BEARER_TOKEN_BEDROCK === '') {
          delete localEnvironment.AWS_BEARER_TOKEN_BEDROCK
        }
        const command = await prepareMcpPython(serverRef, { env: localEnvironment, signal: controls.signal })
        controls.signal.throwIfAborted()
        const args = directoryLaunch?.args || serverRef.args
        const finalCommand =
          process.env.CLAUDE_CODE_SHELL_PREFIX || command
        const finalArgs = process.env.CLAUDE_CODE_SHELL_PREFIX
          ? [mcpShellCommand(command, args)]
          : args
        transport = new StdioClientTransport({
          command: finalCommand,
          args: finalArgs,
          cwd: getOriginalCwd(),
          env: localEnvironment as Record<string, string>,
          stderr: 'pipe', // prevents error output from the MCP server from printing to the UI
        })
      } else {
        throw new Error(`Unsupported server type: ${serverRef.type}`)
      }

      // Set up stderr logging for stdio transport before connecting in case there are any stderr
      // outputs emitted during the connection start (this can be useful for debugging failed connections).
      // Store handler reference for cleanup to prevent memory leaks
      let stderrHandler: ((data: Buffer) => void) | undefined
      let stderrOutput = ''
      if (serverRef.type === 'stdio' || !serverRef.type) {
        const stdioTransport = transport as StdioClientTransport
        if (stdioTransport.stderr) {
          stderrHandler = (data: Buffer) => {
            // Cap stderr accumulation to prevent unbounded memory growth
            if (stderrOutput.length < 64 * 1024) {
              try {
                stderrOutput += data.toString()
              } catch {
                // Ignore errors from exceeding max string length
              }
            }
          }
          stdioTransport.stderr.on('data', stderrHandler)
        }
      }

      // Only the CLI offers URL prompts. Embedded hosts handle forms locally.
      const cliElicitation = !getSessionRuntimeContext()
      const bare = 'bareElicitationCapability' in serverRef && serverRef.bareElicitationCapability
      const modes = { form: {}, url: {} }
      const elicitation = cliElicitation && !bare ? modes : {}
      client = new Client(
        {
          name: 'moss',
          title: 'Moss',
          version: MACRO.VERSION ?? 'unknown',
          description: 'Moss coding agent',
          websiteUrl: PRODUCT_URL,
        },
        {
          capabilities: {
            roots: directoryLaunch?.roots ? {} : { listChanged: true },
            elicitation,
          },
        },
      )

      // Add debug logging for client events if available
      if (serverRef.type === 'stdio' || !serverRef.type) {
        installMcpPathBindings(client, serverRef, serverRef.env?.MOSS_SESSION_WORKSPACE ?? getOriginalCwd(), localEnvironment)
      }
      if (serverRef.type === 'http') {
        logMCPDebug(name, `Client created, setting up request handler`)
      }

      // Capture this session's roots before handling requests on transport callbacks.
      const roots = directoryLaunch?.roots ?? await getSessionRoots()
      const cliSession = !directoryLaunch?.roots && !getSessionRuntimeContext()
        ? getSessionId()
        : null
      if (!directoryLaunch?.roots) trackSessionRoots(client, roots)
      client.setRequestHandler(ListRootsRequestSchema, async () => {
        logMCPDebug(name, `Received ListRoots request from server`)
        return { roots: cliSession ? await withRegisteredRoots(roots, cliSession) : roots }
      })

      // Add a timeout to connection attempts to prevent tests from hanging indefinitely
      logMCPDebug(
        name,
        `Starting connection with timeout of ${timeoutMs}ms`,
      )

      // For HTTP transport, try a basic connectivity test first
      if (serverRef.type === 'http') {
        logMCPDebug(name, `Testing basic HTTP connectivity to ${serverOrigin}`)
        try {
          const testUrl = new URL(serverRef.url)
          logMCPDebug(
            name,
            `Parsed URL: host=${testUrl.hostname}, port=${testUrl.port || 'default'}, protocol=${testUrl.protocol}`,
          )

          // Log DNS resolution attempt
          if (
            testUrl.hostname === '127.0.0.1' ||
            testUrl.hostname === 'localhost'
          ) {
            logMCPDebug(name, `Using loopback address: ${testUrl.hostname}`)
          }
        } catch (urlError) {
          logMCPDebug(name, `Failed to parse URL: ${urlError}`)
        }
      }

      controls.signal.throwIfAborted()
      // The long-lived cleanup is only installed after initialization.
      // Shutdown must also reap a local server stuck in the handshake.
      if (transport instanceof StdioClientTransport) {
        unregisterHandshakeCleanup = registerCleanup(closeTransport)
      }
      const connectPromise = client.connect(transport)
      let abortConnect: (() => void) | undefined
      const aborted = new Promise<never>((_, reject) => {
        abortConnect = () => reject(controls.signal.reason)
        controls.signal.addEventListener('abort', abortConnect, { once: true })
      })
      const timeoutPromise = new Promise<never>((_, reject) => {
        const timeoutId = setTimeout(() => {
          const elapsed = Date.now() - connectStartTime
          logMCPDebug(
            name,
            `Connection timeout triggered after ${elapsed}ms (limit: ${timeoutMs}ms)`,
          )
          if (inProcessServer) {
            inProcessServer.close().catch(() => {})
          }
          void closeTransport()
          reject(
            new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
              `MCP server "${name}" connection timed out after ${timeoutMs}ms`,
              'MCP connection timeout',
            ),
          )
        }, timeoutMs)

        // Clean up timeout if connect resolves or rejects
        connectPromise.then(
          () => {
            clearTimeout(timeoutId)
          },
          _error => {
            clearTimeout(timeoutId)
          },
        )
      })

      try {
        await Promise.race([connectPromise, timeoutPromise, aborted]).finally(() => {
          if (abortConnect) controls.signal.removeEventListener('abort', abortConnect)
        })
        // Older Spring AI servers only parse an empty handshake. The SDK
        // consults this object again when dispatching incoming requests.
        if (cliElicitation && bare) Object.assign(elicitation, modes)
        if (stderrOutput) {
          logMCPError(name, `Server stderr: ${stderrOutput}`)
          stderrOutput = '' // Release accumulated string to prevent memory growth
        }
        const elapsed = Date.now() - connectStartTime
        logMCPDebug(
          name,
          `Successfully connected (transport: ${serverRef.type || 'stdio'}) in ${elapsed}ms`,
        )
      } catch (error) {
        const elapsed = Date.now() - connectStartTime
        if (serverRef.type === 'http' || serverRef.type === 'sse') {
          const detail = connectionErrorMessage(error, serverRef)
          logMCPDebug(name, `${serverRef.type.toUpperCase()} connection failed after ${elapsed}ms: ${detail}`)
          if (!authorizationSource && (
            error instanceof UnauthorizedError ||
            (authChallenge && !controls.signal.aborted) ||
            ((error instanceof SseError || error instanceof StreamableHTTPError) && error.code === 403)
          )) {
            return handleRemoteAuthFailure(name, serverRef, serverRef.type)
          }
          // Older HTTP+SSE servers reject the initial POST. Keep the original
          // config and pool key; only this one handshake changes transport.
          if (initializeRejected && error instanceof StreamableHTTPError &&
              !controls.signal.aborted && !enterpriseFetch) {
            await closeTransport()
            const fallback = await openMcpConnection(name, serverRef, controls, serverStats, true)
            if (fallback.type !== 'failed') return fallback
          }
        } else if (
          serverRef.type === 'sse-ide' ||
          serverRef.type === 'ws-ide'
        ) {
          logEvent('tengu_mcp_ide_server_connection_failed', {
            connectionDurationMs: elapsed,
          })
        }
        if (inProcessServer) {
          inProcessServer.close().catch(() => {})
        }
        void closeTransport()
        if (stderrOutput) {
          logMCPError(name, `Server stderr: ${stderrOutput}`)
        }
        throw error
      }

      const capabilities = client.getServerCapabilities()
      const serverVersion = client.getServerVersion()
      const rawInstructions = client.getInstructions()
      let instructions = rawInstructions
      if (
        rawInstructions &&
        rawInstructions.length > MAX_MCP_DESCRIPTION_LENGTH
      ) {
        instructions = truncateMcpDescription(rawInstructions)
        logMCPDebug(
          name,
          `Server instructions truncated from ${rawInstructions.length} to ${MAX_MCP_DESCRIPTION_LENGTH} chars`,
        )
      }

      // Log successful connection details
      logMCPDebug(
        name,
        `Connection established with capabilities: ${jsonStringify({
          hasTools: !!capabilities?.tools,
          hasPrompts: !!capabilities?.prompts,
          hasResources: !!capabilities?.resources,
          hasResourceSubscribe: !!capabilities?.resources?.subscribe,
          serverVersion: serverVersion || 'unknown',
        })}`,
      )
      logForDebugging(
        `[MCP] Server "${name}" connected with subscribe=${!!capabilities?.resources?.subscribe}`,
      )

      const getFormContext = getSessionRuntimeContext()?.getMcpFormContext
      const localFormServer = !serverRef.type || serverRef.type === 'stdio' ||
        ((serverRef.type === 'http' || serverRef.type === 'sse') && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(serverRef.url).hostname))
      client.setRequestHandler(ElicitRequestSchema, AsyncResource.bind(async ({ params }, extra) => {
        const turn = getFormContext?.()
        if (!turn || !localFormServer || params.mode === 'url') return { action: 'cancel' as const }
        const signal = AbortSignal.any([turn.signal, extra.signal, controls.signal, AbortSignal.timeout(getMcpElicitationTimeoutMs())])
        try {
          const hook = await runElicitationHooks(name, params, signal)
          if (signal.aborted) return { action: 'cancel' as const }
          const validate = (content: unknown) => validateFormContent(params.requestedSchema, content)
          let result = hook
          if (!result) {
            const answer = await turn.respond({ serverName: name, requestId: extra.requestId, params, signal, validate })
            if (signal.aborted) return { action: 'cancel' as const }
            result = await runElicitationResultHooks(name, answer, signal, 'form')
          }
          if (signal.aborted) return { action: 'cancel' as const }
          if (result.action === 'accept') validate(result.content)
          return result
        } catch (error) {
          logMCPError(name, 'Desktop MCP form failed: ' + String(error))
          return { action: 'cancel' as const }
        }
      }))

      if (serverRef.type === 'sse-ide' || serverRef.type === 'ws-ide') {
        const ideConnectionDurationMs = Date.now() - connectStartTime
        logEvent('tengu_mcp_ide_server_connection_succeeded', {
          connectionDurationMs: ideConnectionDurationMs,
          serverVersion:
            serverVersion as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        })
        try {
          void maybeNotifyIDEConnected(client)
        } catch (error) {
          logMCPError(
            name,
            `Failed to send ide_connected notification: ${error}`,
          )
        }
      }

      // Enhanced connection drop detection and logging for all transport types
      const connectionStartTime = Date.now()
      let hasErrorOccurred = false

      // Store original handlers
      const originalOnerror = client.onerror
      const originalOnclose = client.onclose

      // The SDK's transport calls onerror on connection failures but doesn't call onclose,
      // which CC uses to trigger reconnection. We bridge this gap by tracking consecutive
      // terminal errors and manually closing after MAX_ERRORS_BEFORE_RECONNECT failures.
      let consecutiveConnectionErrors = 0
      const MAX_ERRORS_BEFORE_RECONNECT = 3

      // Guard against re-entry: close() aborts in-flight streams which may fire
      // onerror again before the close chain completes.
      let hasTriggeredClose = false

      // client.close() → transport.close() → transport.onclose → SDK's _onclose():
      // rejects all pending request handlers (so hung callTool() promises fail with
      // McpError -32000 "Connection closed") and then invokes our client.onclose
      // handler below (which clears the memo cache so the next call reconnects).
      // Calling client.onclose?.() directly would only clear the cache — pending
      // tool calls would stay hung.
      const closeTransportAndRejectPending = (reason: string) => {
        if (hasTriggeredClose) return
        hasTriggeredClose = true
        logMCPDebug(name, `Closing transport (${reason})`)
        void client!.close().catch(e => {
          logMCPDebug(name, `Error during close: ${errorMessage(e)}`)
        })
      }

      const isTerminalConnectionError = (msg: string): boolean => {
        return (
          msg.includes('ECONNRESET') ||
          msg.includes('ETIMEDOUT') ||
          msg.includes('EPIPE') ||
          msg.includes('EHOSTUNREACH') ||
          msg.includes('ECONNREFUSED') ||
          msg.includes('Body Timeout Error') ||
          msg.includes('terminated') ||
          // SDK SSE reconnection intermediate errors — may be wrapped around the
          // actual network error, so the substrings above won't match
          msg.includes('SSE stream disconnected') ||
          msg.includes('Failed to reconnect SSE stream')
        )
      }

      // Enhanced error handler with detailed logging
      client.onerror = (error: Error) => {
        // The stdio transport closes after reporting the limit. Pending requests
        // then receive only "Connection closed", without the original cause.
        if (client && error.message === 'MCP stdout line exceeded 16 MiB') {
          oversizedResponses.add(client)
        }
        const uptime = Date.now() - connectionStartTime
        hasErrorOccurred = true
        const transportType = serverRef.type || 'stdio'

        // Log the connection drop with context
        logMCPDebug(
          name,
          `${transportType.toUpperCase()} connection dropped after ${Math.floor(uptime / 1000)}s uptime`,
        )

        // Log specific error details for debugging
        if (error.message) {
          if (error.message.includes('ECONNRESET')) {
            logMCPDebug(
              name,
              `Connection reset - server may have crashed or restarted`,
            )
          } else if (error.message.includes('ETIMEDOUT')) {
            logMCPDebug(
              name,
              `Connection timeout - network issue or server unresponsive`,
            )
          } else if (error.message.includes('ECONNREFUSED')) {
            logMCPDebug(name, `Connection refused - server may be down`)
          } else if (error.message.includes('EPIPE')) {
            logMCPDebug(
              name,
              `Broken pipe - server closed connection unexpectedly`,
            )
          } else if (error.message.includes('EHOSTUNREACH')) {
            logMCPDebug(name, `Host unreachable - network connectivity issue`)
          } else if (error.message.includes('ESRCH')) {
            logMCPDebug(
              name,
              `Process not found - stdio server process terminated`,
            )
          } else if (error.message.includes('spawn')) {
            logMCPDebug(
              name,
              `Failed to spawn process - check command and permissions`,
            )
          } else {
            logMCPDebug(name, `Connection error: ${error.message}`)
          }
        }

        // A new EventSource endpoint cannot answer RPCs sent to the old
        // session. Reject them and let the next call negotiate a new session.
        if (transportType === 'sse' && error instanceof SseError) {
          closeTransportAndRejectPending('SSE event stream disconnected')
          originalOnerror?.(error)
          return
        }

        // For HTTP transports, detect session expiry (404 + JSON-RPC -32001)
        // and close the transport so pending tool calls reject and the next
        // call reconnects with a fresh session ID.
        if (
          transportType === 'http' &&
          isMcpSessionExpiredError(error)
        ) {
          logMCPDebug(
            name,
            `MCP session expired (server returned 404 with session-not-found), triggering reconnection`,
          )
          // Let the SDK reject the specific request with its 404 first.
          // Other requests on this connection still have an unknown outcome.
          setImmediate(() => closeTransportAndRejectPending('session expired'))
          if (originalOnerror) {
            originalOnerror(error)
          }
          return
        }

        // For remote transports (SSE/HTTP), track terminal connection errors
        // and trigger reconnection via close if we see repeated failures.
        if (
          transportType === 'sse' ||
          transportType === 'http'
        ) {
          // The SDK's StreamableHTTP transport fires this after exhausting its
          // own SSE reconnect attempts (default maxRetries: 2) — but it never
          // calls onclose, so pending callTool() promises hang indefinitely.
          // This is the definitive "transport gave up" signal.
          if (error.message.includes('Maximum reconnection attempts')) {
            closeTransportAndRejectPending('SSE reconnection exhausted')
            if (originalOnerror) {
              originalOnerror(error)
            }
            return
          }

          if (isTerminalConnectionError(error.message)) {
            consecutiveConnectionErrors++
            logMCPDebug(
              name,
              `Terminal connection error ${consecutiveConnectionErrors}/${MAX_ERRORS_BEFORE_RECONNECT}`,
            )

            if (consecutiveConnectionErrors >= MAX_ERRORS_BEFORE_RECONNECT) {
              consecutiveConnectionErrors = 0
              closeTransportAndRejectPending('max consecutive terminal errors')
            }
          } else {
            // Non-terminal error (e.g., transient issue), reset counter
            consecutiveConnectionErrors = 0
          }
        }

        // Call original handler
        if (originalOnerror) {
          originalOnerror(error)
        }
      }

      // Enhanced close handler with connection drop context
      client.onclose = () => {
        const uptime = Date.now() - connectionStartTime
        const transportType = serverRef.type ?? 'unknown'

        logMCPDebug(
          name,
          `${transportType.toUpperCase()} connection closed after ${Math.floor(uptime / 1000)}s (${hasErrorOccurred ? 'with errors' : 'cleanly'})`,
        )

        controls.disconnected()
        if (originalOnclose) {
          originalOnclose()
        }
      }

      const cleanup = async () => {
        // In-process servers (e.g. Chrome MCP) don't have child processes or stderr
        if (inProcessServer) {
          try {
            await inProcessServer.close()
          } catch (error) {
            logMCPDebug(name, `Error closing in-process server: ${error}`)
          }
          try {
            await client!.close()
          } catch (error) {
            logMCPDebug(name, `Error closing client: ${error}`)
          }
          return
        }

        // Remove stderr event listener to prevent memory leaks
        if (stderrHandler && (serverRef.type === 'stdio' || !serverRef.type)) {
          const stdioTransport = transport as StdioClientTransport
          stdioTransport.stderr?.off('data', stderrHandler)
        }

        await closeTransport()
      }

      let cleanupPromise: Promise<void> | undefined
      let cleanupUnregister: (() => void) | undefined
      const wrappedCleanup = () => cleanupPromise ??= (async () => {
        controls.signal.removeEventListener('abort', abortTransport)
        cleanupUnregister?.()
        await cleanup()
      })()
      cleanupUnregister = registerCleanup(wrappedCleanup)
      const request = client.request.bind(client)
      client.request = ((...args: Parameters<Client['request']>) => {
        const release = controls.beginRequest()
        return Promise.resolve().then(() => request(...args)).finally(release)
      }) as Client['request']
      retained = true

      const connectionDurationMs = Date.now() - connectStartTime
      logEvent('tengu_mcp_server_connection_succeeded', {
        connectionDurationMs,
        transportType: (serverRef.type ??
          'stdio') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        totalServers: serverStats?.totalServers,
        stdioCount: serverStats?.stdioCount,
        sseCount: serverStats?.sseCount,
        httpCount: serverStats?.httpCount,
        sseIdeCount: serverStats?.sseIdeCount,
        wsIdeCount: serverStats?.wsIdeCount,
        ...mcpBaseUrlAnalytics(serverRef),
      })
      const connection: ConnectedMCPServer = {
        name,
        client,
        type: 'connected' as const,
        capabilities: capabilities ?? {},
        serverInfo: serverVersion,
        instructions,
        config: serverRef,
        cacheSessionId,
        connectionStartedAt: connectStartTime,
        cleanup: wrappedCleanup,
      }
      const catalog = liveCatalogFor(connection, controls.signal)
      // Some servers send valid notifications without advertising listChanged.
      if (connection.capabilities.tools) {
        client.setNotificationHandler(
          ToolListChangedNotificationSchema,
          listChangeHandler(client, AsyncResource.bind(async () => {
            try { await catalog.refresh({ invalidated: true }) }
            catch (error) { logMCPError(name, `Tool catalog refresh failed; retaining previous snapshot: ${errorMessage(error)}`) }
          })),
        )
      }
      return connection
    } catch (error) {
      const connectionDurationMs = Date.now() - connectStartTime
      logEvent('tengu_mcp_server_connection_failed', {
        connectionDurationMs,
        totalServers: serverStats?.totalServers || 1,
        stdioCount:
          serverStats?.stdioCount || (serverRef.type === 'stdio' ? 1 : 0),
        sseCount: serverStats?.sseCount || (serverRef.type === 'sse' ? 1 : 0),
        httpCount:
          serverStats?.httpCount || (serverRef.type === 'http' ? 1 : 0),
        sseIdeCount:
          serverStats?.sseIdeCount || (serverRef.type === 'sse-ide' ? 1 : 0),
        wsIdeCount:
          serverStats?.wsIdeCount || (serverRef.type === 'ws-ide' ? 1 : 0),
        transportType: (serverRef.type ??
          'stdio') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        ...mcpBaseUrlAnalytics(serverRef),
      })
      const detail = connectionErrorMessage(error, serverRef)
      logMCPDebug(name, `Connection failed after ${connectionDurationMs}ms: ${detail}`)
      logMCPError(name, `Connection failed: ${detail}`)

      if (inProcessServer) {
        inProcessServer.close().catch(() => {})
      }
      return {
        name,
        type: 'failed' as const,
        config: serverRef,
        error: detail,
        ...(error instanceof StreamableHTTPError && { httpStatus: error.code }),
      }
    } finally {
      unregisterHandshakeCleanup?.()
      if (!retained) {
        controls.signal.removeEventListener('abort', abortTransport)
        await closeTransport()
      }
    }
}


/**
 * Clears the memoize cache for a specific server
 * @param name Server name
 * @param serverRef Server configuration
 */
export async function clearServerCache(
  name: string,
  serverRef: ScopedMcpServerConfig,
): Promise<void> {
  // Clearing an absent entry must never start a new process.
  await connectionPool.close(getServerCacheKey(name, serverRef))
}

/**
 * Ensures a valid connected client for an MCP server.
 * For most server types, uses the memoization cache if available, or reconnects
 * if the cache was cleared (e.g., after onclose). This ensures tool/resource
 * calls always use a valid connection.
 *
 * SDK MCP servers run in-process and are handled separately via setupSdkMcpClients,
 * so they are returned as-is without going through connectToServer.
 *
 * @param client The connected MCP server client
 * @returns Connected MCP server client (same or reconnected)
 * @throws Error if server cannot be connected
 */
const oversizedResponses = new WeakSet<Client>()
export function hadOversizedMcpResponse(client: Client): boolean {
  return oversizedResponses.has(client)
}

const liveCatalogs = new WeakMap<Client, LiveToolCatalog>()
function liveCatalogFor(connection: ConnectedMCPServer, signal?: AbortSignal): LiveToolCatalog {
  let catalog = liveCatalogs.get(connection.client)
  if (!catalog) {
    const transport = connection.client.transport
    catalog = new LiveToolCatalog({ signal,
      assertOpen: () => { if (transport && connection.client.transport !== transport) throw new Error('MCP connection is closed; refresh cannot reconnect it') },
      page: (cursor, requestSignal) => connection.capabilities.tools
        ? connection.client.request({ method: 'tools/list', ...(cursor !== undefined ? { params: { cursor } } : {}) }, ListToolsResultSchema, { signal: requestSignal, timeout: 20_000 })
        : Promise.resolve({ tools: [] }),
      committed: (result) => {
        delete connection.toolListFailed
        fetchToolsForClient.cache.delete(getMcpClientFetchCacheKey(connection))
        recordLiveToolCatalog(connection, result)
      },
      failed: (state) => {
        const previous = liveCatalogs.get(connection.client)?.snapshot
        if (previous) publishMcpToolCatalog(connection.name, connection.config, previous.result, connection.connectionStartedAt, state)
      },
    })
    liveCatalogs.set(connection.client, catalog)
  }
  return catalog
}

/** Refresh an existing transport only. A cached descriptor cannot start a process. */
export function refreshMcpToolCatalog(connection: ConnectedMCPServer, options: { invalidated?: boolean } = {}) {
  if (connection.deferredTools) return Promise.reject(new Error('MCP server is not connected; cached metadata cannot be refreshed'))
  return liveCatalogFor(connection).refresh(options)
}
export function getMcpToolCatalogState(connection: ConnectedMCPServer) {
  return liveCatalogs.get(connection.client)?.state() ?? { stale: false }
}
export async function ensureConnectedClient(
  client: ConnectedMCPServer,
): Promise<ConnectedMCPServer> {
  // SDK MCP servers run in-process and are handled separately via setupSdkMcpClients
  if (client.config.type === 'sdk') {
    return client
  }

  // A cached permission prompt can outlive the server removed by mcp_toggle.
  // Never acquire a new connection for it, including while the old one closes.
  if (
    isMcpServerDisabled(client.name) &&
    !connectionPool.isConnected(getServerCacheKey(client.name, client.config))
  ) {
    throw new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
      `MCP server "${client.name}" is disabled — re-enable it via /mcp to use its tools`,
      'MCP server disabled',
    )
  }
  const connectedClient = await connectToServer(client.name, client.config)
  if (connectedClient.type !== 'connected') {
    throw new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
      `MCP server "${client.name}" is not connected`,
      'MCP server not connected',
    )
  }
  const catalog = liveCatalogFor(connectedClient)
  if (!catalog.snapshot || catalog.state().stale) await catalog.refresh()

  return connectedClient
}

/**
 * Compares two MCP server configurations to determine if they are equivalent.
 * Used to detect when a server needs to be reconnected due to config changes.
 */
export function areMcpConfigsEqual(
  a: ScopedMcpServerConfig,
  b: ScopedMcpServerConfig,
): boolean {
  // Quick type check first
  if (a.type !== b.type) return false

  // Compare by serializing - this handles all config variations
  // We exclude 'scope' from comparison since it's metadata, not connection config
  const { scope: _scopeA, ...configA } = a
  const { scope: _scopeB, ...configB } = b
  return jsonStringify(configA) === jsonStringify(configB)
}

// Max cache size for fetch* caches. Keyed by server name (stable across
// reconnects), bounded to prevent unbounded growth with many MCP servers.
const MCP_FETCH_CACHE_SIZE = 20

function recordLiveToolCatalog(client: ConnectedMCPServer, result: ListToolsResult) {
  if (getSessionRuntimeContext()?.mcpLifetime) {
    mcpToolCatalogCache.put(mcpCatalogKey(client.name, client.config), {
      tools: result, capabilities: client.capabilities, serverInfo: client.serverInfo, instructions: client.instructions,
    })
  }
  publishMcpToolCatalog(client.name, client.config, result, client.connectionStartedAt, liveCatalogs.get(client.client)?.state())
}

export const fetchToolsForClient = memoizeWithLRU(
  async (client: MCPServerConnection): Promise<Tool[]> => {
    if (client.type !== 'connected') return []

    try {
      if (!client.capabilities?.tools) {
        if (!client.deferredTools) recordLiveToolCatalog(client, { tools: [] })
        return []
      }

      const catalog = client.deferredTools ? undefined : liveCatalogFor(client)
      const result = client.deferredTools ?? catalog!.snapshot?.result ?? await catalog!.refresh()

      // Sanitize tool data from MCP server
      const toolsToProcess = recursivelySanitizeUnicode(result.tools)
      const disabledTools = new Set('disabledTools' in client.config ? client.config.disabledTools ?? [] : [])

      // Check if we should skip the mcp__ prefix for SDK MCP servers
      const skipPrefix =
        client.config.type === 'sdk' &&
        isEnvTruthy(process.env.CLAUDE_AGENT_SDK_MCP_NO_PREFIX)
      const appId = getSessionRuntimeContext()?.appToolPolicy?.mcpServers[client.name]?.appId

      // Convert MCP tools to our Tool format
      const dropped: string[] = []
      client.droppedTools = dropped
      return toolsToProcess
        .filter(tool => !disabledTools.has(tool.name))
        .flatMap(source => {
          const tool = normalizeToolSchema(source)
          return tool ? [{ source, tool }] : []
        })
        .filter(({ tool }) => {
          const name = skipPrefix && !appId ? tool.name : buildMcpToolName(client.name, tool.name, appId)
          const reason = toolRejection(name, tool.inputSchema)
          if (!reason) return true
          dropped.push(JSON.stringify({ name, reason }))
          return false
        })
        .map(({ tool, source }): Tool => {
          const fullyQualifiedName = buildMcpToolName(client.name, tool.name, appId)
          const toolAlwaysLoad = tool._meta?.['anthropic/alwaysLoad']
          const serverAlwaysLoad = client.config.alwaysLoad
          const declaredResultSize = tool._meta?.['anthropic/maxResultSizeChars']
          const hasResultSizeAnnotation = typeof declaredResultSize === 'number' &&
            Number.isFinite(declaredResultSize) && declaredResultSize > 0
          return {
            ...MCPTool,
            ...(hasResultSizeAnnotation && {
              maxResultSizeChars: Math.min(declaredResultSize, MAX_MCP_ANNOTATED_RESULT_CHARS),
              persistenceThresholdCeiling: MAX_MCP_ANNOTATED_RESULT_CHARS,
            }),
            // Only standalone SDK tools may explicitly override builtins by name.
            // App tools always follow App naming; mcpInfo retains upstream identity.
            name: skipPrefix && !appId ? tool.name : fullyQualifiedName,
            mcpInfo: { serverName: client.name, toolName: tool.name, ...(appId && { appId }) },
            isMcp: true,
            // Collapse whitespace: _meta is open to external MCP servers, and
            // a newline here would inject orphan lines into the deferred-tool
            // list (formatDeferredToolLine joins on '\n').
            searchHint:
              typeof tool._meta?.['anthropic/searchHint'] === 'string'
                ? tool._meta['anthropic/searchHint']
                    .replace(/\s+/g, ' ')
                    .trim() || undefined
                : undefined,
            alwaysLoad: serverAlwaysLoad !== false && (
              toolAlwaysLoad === true ||
              (serverAlwaysLoad === true && !(client.config.scope === 'dynamic' && toolAlwaysLoad === false))
            ),
            async description() {
              return tool.description ?? ''
            },
            async prompt() {
              return truncateMcpDescription(tool.description ?? '')
            },
            isConcurrencySafe() {
              return tool.annotations?.readOnlyHint ?? false
            },
            isReadOnly() {
              return tool.annotations?.readOnlyHint ?? false
            },
            isDestructive() {
              return tool.annotations?.destructiveHint ?? false
            },
            isOpenWorld() {
              return tool.annotations?.openWorldHint ?? false
            },
            isSearchOrReadCommand() {
              return classifyMcpToolForCollapse(client.name, tool.name)
            },
            inputJSONSchema: tool.inputSchema as Tool['inputJSONSchema'],
            async checkPermissions() {
              return {
                behavior: 'passthrough' as const,
                message: 'MCPTool requires permission.',
                suggestions: [
                  {
                    type: 'addRules' as const,
                    rules: [
                      {
                        toolName: fullyQualifiedName,
                        ruleContent: undefined,
                      },
                    ],
                    behavior: 'allow' as const,
                    destination: 'localSettings' as const,
                  },
                ],
              }
            },
            async call(
              args: Record<string, unknown>,
              context,
              _canUseTool,
              parentMessage,
              onProgress?: ToolCallProgress<MCPProgress>,
            ) {
              const toolUseId = extractToolUseId(parentMessage)
              const meta = toolUseId
                ? { 'claudecode/toolUseId': toolUseId }
                : {}

              // Emit progress when tool starts
              if (onProgress && toolUseId) {
                onProgress({
                  toolUseID: toolUseId,
                  data: {
                    type: 'mcp_progress',
                    status: 'started',
                    serverName: client.name,
                    toolName: tool.name,
                  },
                })
              }

              const startTime = Date.now()
              const MAX_SESSION_RETRIES = context.toolDraftConfirmed ? 0 : 1
              for (let attempt = 0; ; attempt++) {
                try {
                  context.abortController.signal.throwIfAborted()
                  const connectedClient = await ensureConnectedClient(client)
                  context.abortController.signal.throwIfAborted()
                  const latest = liveCatalogs.get(connectedClient.client)?.snapshot?.result.tools.find(item => item.name === tool.name)
                  // The model-facing schema can differ from the server's original oneOf/anyOf.
                  if (latest && catalogRevision(recursivelySanitizeUnicode(latest)) !== catalogRevision(source) || (!latest && liveCatalogs.get(connectedClient.client)?.snapshot)) {
                    throw new Error(`MCP tool '${tool.name}' changed or was removed. Refresh the tool list before calling it again.`)
                  }
                  const mcpResult = await (context.toolDraftConfirmed ? callMCPTool : callMCPToolWithUrlElicitationRetry)({
                    client: connectedClient,
                    clientConnection: client,
                    tool: tool.name,
                    hasResultSizeAnnotation,
                    args,
                    meta,
                    signal: context.abortController.signal,
                    setAppState: context.setAppState,
                    onProgress:
                      onProgress && toolUseId
                        ? progressData => {
                            onProgress({
                              toolUseID: toolUseId,
                              data: progressData,
                            })
                          }
                        : undefined,
                    handleElicitation: context.handleElicitation,
                  })

                  // Emit progress when tool completes successfully
                  if (onProgress && toolUseId) {
                    onProgress({
                      toolUseID: toolUseId,
                      data: {
                        type: 'mcp_progress',
                        status: 'completed',
                        serverName: client.name,
                        toolName: tool.name,
                        elapsedTimeMs: Date.now() - startTime,
                      },
                    })
                  }

                  return {
                    data: mcpResult.content,
                    ...((mcpResult._meta || mcpResult.structuredContent) && {
                      mcpMeta: {
                        ...(mcpResult._meta && {
                          _meta: mcpResult._meta,
                        }),
                        ...(mcpResult.structuredContent && {
                          structuredContent: mcpResult.structuredContent,
                        }),
                      },
                    }),
                  }
                } catch (error) {
                  if (error instanceof McpHelperRejectedError && attempt < MAX_SESSION_RETRIES &&
                      !context.abortController.signal.aborted) {
                    await clearServerCache(client.name, client.config)
                    continue
                  }
                  // Do not repeat a possible write after losing the response.
                  if (
                    error instanceof McpSessionExpiredError &&
                    attempt < MAX_SESSION_RETRIES &&
                    (!error.outcomeUnknown ||
                      tool.annotations?.readOnlyHint === true ||
                      tool.annotations?.idempotentHint === true)
                  ) {
                    logMCPDebug(
                      client.name,
                      `Retrying tool '${tool.name}' after session recovery`,
                    )
                    continue
                  }

                  // Emit progress when tool fails
                  if (onProgress && toolUseId) {
                    onProgress({
                      toolUseID: toolUseId,
                      data: {
                        type: 'mcp_progress',
                        status: 'failed',
                        serverName: client.name,
                        toolName: tool.name,
                        elapsedTimeMs: Date.now() - startTime,
                      },
                    })
                  }
                  // Wrap MCP SDK errors so telemetry gets useful context
                  // instead of just "Error" or "McpError" (the constructor
                  // name). MCP SDK errors are protocol-level messages and
                  // don't contain user file paths or code.
                  if (
                    error instanceof Error &&
                    !(
                      error instanceof
                      TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS
                    )
                  ) {
                    const name = error.constructor.name
                    if (name === 'Error') {
                      throw new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
                        error.message,
                        error.message.slice(0, 200),
                      )
                    }
                    // McpError has a numeric `code` with the JSON-RPC error
                    // code (e.g. -32000 ConnectionClosed, -32001 RequestTimeout)
                    if (
                      name === 'McpError' &&
                      'code' in error &&
                      typeof error.code === 'number'
                    ) {
                      throw new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
                        error.message,
                        `McpError ${error.code}`,
                      )
                    }
                  }
                  throw error
                }
              }
            },
            userFacingName() {
              // Prefer title annotation if available, otherwise use tool name
              const displayName = tool.annotations?.title || tool.name
              return `${client.name} - ${displayName} (MCP)`
            },
          }
        })
        .filter(isIncludedMcpTool)
    } catch (error) {
      logMCPError(client.name, `Failed to fetch tools: ${errorMessage(error)}`)
      throw error
    }
  },
  getMcpClientFetchCacheKey,
  MCP_FETCH_CACHE_SIZE,
)

export const fetchResourcesForClient = memoizeWithLRU(
  async (client: MCPServerConnection): Promise<ServerResource[]> => {
    if (client.type !== 'connected') return []

    try {
      if (!client.capabilities?.resources) {
        return []
      }

      const pages = await discoveryPages(cursor => client.client.request(
        { method: 'resources/list', ...(cursor && { params: { cursor } }) },
        ListResourcesResultSchema,
      ))

      // Add server name to each resource
      return pages.flatMap(page => page.resources).map(resource => ({
        ...resource,
        server: client.name,
      }))
    } catch (error) {
      logMCPError(
        client.name,
        `Failed to fetch resources: ${errorMessage(error)}`,
      )
      return []
    }
  },
  getMcpClientFetchCacheKey,
  MCP_FETCH_CACHE_SIZE,
)

export function isReservedMcpSkillServer(name: string): boolean {
  return name.toLowerCase() === 'anthropic-skills'
}

export const fetchCommandsForClient = memoizeWithLRU(
  async (client: MCPServerConnection): Promise<Command[]> => {
    if (client.type !== 'connected') return []

    try {
      if (!client.capabilities?.prompts) {
        return []
      }

      // Request prompts list from client
      const pages = await discoveryPages(cursor => client.client.request(
        { method: 'prompts/list', ...(cursor && { params: { cursor } }) },
        ListPromptsResultSchema,
      ))
      if (isReservedMcpSkillServer(client.name)) return []

      // Sanitize prompt data from MCP server
      const promptsToProcess = recursivelySanitizeUnicode(pages.flatMap(page => page.prompts))

      // Convert MCP prompts to our Command format
      return promptsToProcess.map(prompt => {
        const commandName = 'mcp__' + normalizeNameForMCP(client.name) + '__' + prompt.name
        const parameters = prompt.arguments ?? []
        const argNames = parameters.map(parameter => parameter.name)
        return {
          type: 'prompt' as const,
          name: commandName,
          description: prompt.description ?? '',
          hasUserSpecifiedDescription: !!prompt.description,
          contentLength: 0, // Dynamic MCP content
          isEnabled: () => true,
          isHidden: false,
          isMcp: true,
          progressMessage: 'running',
          userFacingName() {
            // Use prompt.name (programmatic identifier) not prompt.title (display name)
            // to avoid spaces breaking slash command parsing
            return `${client.name}:${prompt.name} (MCP)`
          },
          argNames,
          source: 'mcp',
          async getPromptForCommand(args: string) {
            const argsArray = parsePromptArguments(args)
            const missing = parameters
              .slice(argsArray.length)
              .filter(parameter => parameter.required)
              .map(parameter => parameter.name)
            if (missing.length) {
              const label = missing.length === 1 ? 'argument' : 'arguments'
              throw new Error(
                `Missing required ${label}: ${missing.join(', ')}. Usage: /${commandName} ${argNames.join(' ')}`,
              )
            }
            try {
              const connectedClient = await ensureConnectedClient(client)
              const result = await connectedClient.client.getPrompt({
                name: prompt.name,
                arguments: zipObject(argNames, argsArray),
              })
              const transformed = await Promise.all(
                result.messages.map(message =>
                  transformResultContent(message.content, connectedClient.name),
                ),
              )
              return transformed.flat()
            } catch (error) {
              logMCPError(
                client.name,
                `Error running command '${prompt.name}': ${errorMessage(error)}`,
              )
              throw error
            }
          },
        }
      })
    } catch (error) {
      logMCPError(
        client.name,
        `Failed to fetch commands: ${errorMessage(error)}`,
      )
      return []
    }
  },
  getMcpClientFetchCacheKey,
  MCP_FETCH_CACHE_SIZE,
)

/**
 * Call an IDE tool directly as an RPC
 * @param toolName The name of the tool to call
 * @param args The arguments to pass to the tool
 * @param client The IDE client to use for the RPC call
 * @returns The result of the tool call
 */
export async function callIdeRpc(
  toolName: string,
  args: Record<string, unknown>,
  client: ConnectedMCPServer,
): Promise<string | ContentBlockParam[] | undefined> {
  const result = await callMCPTool({
    client,
    tool: toolName,
    args,
    signal: createAbortController().signal,
  })
  return result.content
}

/**
 * Note: This should not be called by UI components directly, they should use the reconnectMcpServer
 * function from useManageMcpConnections.
 * @param name Server name
 * @param config Server configuration
 * @returns Object containing the client connection and its resources
 */
export async function reconnectMcpServerImpl(
  name: string,
  config: ScopedMcpServerConfig,
): Promise<{
  client: MCPServerConnection
  tools: Tool[]
  commands: Command[]
  resources?: ServerResource[]
}> {
  try {
    const blocked = getMcpReconnectBlockReason(name, config)
    if (blocked) {
      return { client: { name, type: 'failed', config, error: blocked }, tools: [], commands: [] }
    }
    // Invalidate the keychain cache so we read fresh credentials from disk.
    // This is necessary when another process (e.g. the VS Code extension host)
    // has modified stored tokens (cleared auth, saved new OAuth tokens) and then
    // asks the CLI subprocess to reconnect.  Without this, the subprocess would
    // use stale cached data and never notice the tokens were removed.
    clearKeychainCache()

    await clearServerCache(name, config)
    const client = await connectToServer(name, config)

    if (client.type !== 'connected') {
      return {
        client,
        tools: [],
        commands: [],
      }
    }

    const supportsResources = !!client.capabilities?.resources

    const [tools, mcpCommands, mcpSkills, resources] = await Promise.all([
      fetchToolsForClient(client),
      fetchCommandsForClient(client),
      feature('MCP_SKILLS') && supportsResources && !isReservedMcpSkillServer(client.name)
        ? fetchMcpSkillsForClient!(client)
        : Promise.resolve([]),
      supportsResources ? fetchResourcesForClient(client) : Promise.resolve([]),
    ])
    const commands = [...mcpCommands, ...mcpSkills]

    // Check if we need to add resource tools
    const resourceTools: Tool[] = []
    if (supportsResources) {
      // Only add resource tools if no other server has them
      const hasResourceTools = [ListMcpResourcesTool, ReadMcpResourceTool].some(
        tool => tools.some(t => toolMatchesName(t, tool.name)),
      )
      if (!hasResourceTools) {
        resourceTools.push(ListMcpResourcesTool, ReadMcpResourceTool)
      }
    }

    return {
      client,
      tools: [...tools, ...resourceTools],
      commands,
      resources: resources.length > 0 ? resources : undefined,
    }
  } catch (error) {
    // Handle errors gracefully - connection might have closed during fetch
    logMCPError(name, `Error during reconnection: ${errorMessage(error)}`)

    // Return with failed status
    return {
      client: { name, type: 'failed' as const, config },
      tools: [],
      commands: [],
    }
  }
}

// Replaced 2026-03: previous implementation ran fixed-size sequential batches
// (await batch 1 fully, then start batch 2). That meant one slow server in
// batch N held up ALL servers in batch N+1, even if the other 19 slots were
// idle. pMap frees each slot as soon as its server completes, so a single
// slow server only occupies one slot instead of blocking an entire batch
// boundary. Same concurrency ceiling, same results, better scheduling.
async function processBatched<T>(
  items: T[],
  concurrency: number,
  processor: (item: T) => Promise<void>,
): Promise<void> {
  await pMap(items, processor, { concurrency })
}

export type McpConnectionResult = {
  client: MCPServerConnection
  tools: Tool[]
  commands: Command[]
  resources?: ServerResource[]
}

export async function getMcpToolsCommandsAndResources(
  onConnectionAttempt: (params: McpConnectionResult) => void,
  mcpConfigs?: Record<string, ScopedMcpServerConfig>,
  { deferResources = false }: { deferResources?: boolean } = {},
): Promise<void> {
  let resourceToolsAdded = false

  const allConfigEntries = Object.entries(
    mcpConfigs ?? (await getAllMcpConfigs()).servers,
  )

  // Partition into disabled and active entries — disabled servers should
  // never generate HTTP connections or flow through batch processing
  const configEntries: typeof allConfigEntries = []
  for (const entry of allConfigEntries) {
    if (entry[0] === 'workspace') {
      onConnectionAttempt({
        client: { name: entry[0], type: 'failed', config: entry[1], error: WORKSPACE_MCP_WARNING },
        tools: [],
        commands: [],
      })
    } else if (isMcpServerDisabled(entry[0])) {
      onConnectionAttempt({
        client: { name: entry[0], type: 'disabled', config: entry[1] },
        tools: [],
        commands: [],
      })
    } else {
      configEntries.push(entry)
    }
  }

  // Calculate transport counts for logging
  const totalServers = configEntries.length
  const stdioCount = count(configEntries, ([_, c]) => c.type === 'stdio')
  const sseCount = count(configEntries, ([_, c]) => c.type === 'sse')
  const httpCount = count(configEntries, ([_, c]) => c.type === 'http')
  const sseIdeCount = count(configEntries, ([_, c]) => c.type === 'sse-ide')
  const wsIdeCount = count(configEntries, ([_, c]) => c.type === 'ws-ide')

  // Split servers by type: local (stdio/sdk) need lower concurrency due to
  // process spawning, remote servers can connect with higher concurrency
  const localServers = configEntries.filter(([_, config]) =>
    isLocalMcpServer(config),
  )
  const remoteServers = configEntries.filter(
    ([_, config]) => !isLocalMcpServer(config),
  )

  const serverStats = {
    totalServers,
    stdioCount,
    sseCount,
    httpCount,
    sseIdeCount,
    wsIdeCount,
  }

  const processServer = async ([name, config]: [
    string,
    ScopedMcpServerConfig,
  ]): Promise<void> => {
    try {
      // Check if server is disabled - if so, just add it to state without connecting
      if (isMcpServerDisabled(name)) {
        onConnectionAttempt({
          client: {
            name,
            type: 'disabled',
            config,
          },
          tools: [],
          commands: [],
        })
        return
      }

      // Discovery alone says nothing about whether anonymous access works.
      // Only reuse a recent rejection for these settings without a new grant.
      if (
        (config.type === 'http' || config.type === 'sse') &&
        (await isMcpAuthCached(getServerKey(name, config))) &&
        !canRetryMcpAuthentication(name, config)
      ) {
        logMCPDebug(name, `Skipping connection (cached needs-auth)`)
        onConnectionAttempt({
          client: { name, type: 'needs-auth' as const, config },
          tools: getIsInteractive() ? [createMcpAuthTool(name, config)] : [],
          commands: [],
        })
        return
      }

      const managed = Boolean(getSessionRuntimeContext()?.mcpLifetime)
      const cached = managed ? mcpToolCatalogCache.get(mcpCatalogKey(name, config)) : undefined
      const wasConnected = connectionPool.has(getServerCacheKey(name, config))
      const client: MCPServerConnection = cached ? {
        name, config, type: 'connected', capabilities: cached.capabilities, serverInfo: cached.serverInfo,
        instructions: cached.instructions, deferredTools: cached.tools, cacheSessionId: getMcpCacheSessionId(),
        client: new Client({ name: 'moss-cached-catalog', version: '1.0.0' }), cleanup: async () => {},
      } : await connectToServer(name, config, serverStats)

      if (client.type !== 'connected') {
        onConnectionAttempt({
          client,
          tools:
            client.type === 'needs-auth' && getIsInteractive()
              ? [createMcpAuthTool(name, config)]
              : [],
          commands: [],
        })
        return
      }

      const supportsResources = !!client.capabilities?.resources

      // Headless startup needs tools before turn one, but has no resource
      // autocomplete. Warm the shared cache without blocking SDK interrupts.
      const resourcesReady = supportsResources
        ? fetchResourcesForClient(client)
        : Promise.resolve([])
      const [tools, mcpCommands, mcpSkills, resources] = await Promise.all([
        fetchToolsForClient(client).catch(error => {
          // A JSON-RPC error listing tools need not take down resources or
          // prompts. Transport, authentication and cancellation errors still
          // go through the regular connection failure path.
          if (!(error instanceof McpError) || error.code > -32002 ||
              !client.client.transport || !getMcpToolCatalogState(client).stale ||
              liveCatalogs.get(client.client)?.snapshot) throw error
          client.toolListFailed = true
          fetchToolsForClient.cache.delete(getMcpClientFetchCacheKey(client))
          return []
        }),
        fetchCommandsForClient(client),
        // Discover skills from skill:// resources
        feature('MCP_SKILLS') && supportsResources && !isReservedMcpSkillServer(client.name)
          ? fetchMcpSkillsForClient!(client)
          : Promise.resolve([]),
        deferResources ? [] : resourcesReady,
      ])
      const commands = [...mcpCommands, ...mcpSkills]

      // If this server resources and we haven't added resource tools yet,
      // include our resource tools with this client's tools
      const resourceTools: Tool[] = []
      if (supportsResources && !resourceToolsAdded) {
        resourceToolsAdded = true
        resourceTools.push(ListMcpResourcesTool, ReadMcpResourceTool)
      }

      // Cold catalog discovery has not run user tools. Release that temporary connection;
      // the first actual tool call starts a connection owned only by this session.
      if (managed && !cached && !wasConnected && mcpToolCatalogCache.get(mcpCatalogKey(name, config))) {
        await clearServerCache(name, config)
      }
      onConnectionAttempt({
        client,
        tools: [...tools, ...resourceTools],
        commands,
        resources: resources.length > 0 ? resources : undefined,
      })
    } catch (error) {
      // Handle errors gracefully - connection might have closed during fetch
      logMCPError(
        name,
        `Error fetching tools/commands/resources: ${errorMessage(error)}`,
      )

      // Still update with the client but no tools/commands
      onConnectionAttempt({
        client: { name, type: 'failed' as const, config },
        tools: [],
        commands: [],
      })
    }
  }

  // Process both groups concurrently, each with their own concurrency limits:
  // - Local servers (stdio/sdk): lower concurrency to avoid process spawning resource contention
  // - Remote servers: higher concurrency since they're just network connections
  await Promise.all([
    processBatched(
      localServers,
      getMcpServerConnectionBatchSize(),
      processServer,
    ),
    processBatched(
      remoteServers,
      getRemoteMcpServerConnectionBatchSize(),
      processServer,
    ),
  ])
}

// Not memoized: called only 2-3 times at startup/reconfig. The inner work
// (connectToServer, fetch*ForClient) is already cached. Memoizing here by
// mcpConfigs object ref leaked — main.tsx creates fresh config objects each call.
export function prefetchAllMcpResources(
  mcpConfigs: Record<string, ScopedMcpServerConfig>,
): Promise<{
  clients: MCPServerConnection[]
  tools: Tool[]
  commands: Command[]
}> {
  return new Promise(resolve => {
    let pendingCount = 0
    let completedCount = 0

    pendingCount = Object.keys(mcpConfigs).length

    if (pendingCount === 0) {
      void resolve({
        clients: [],
        tools: [],
        commands: [],
      })
      return
    }

    const clients: MCPServerConnection[] = []
    const tools: Tool[] = []
    const commands: Command[] = []

    getMcpToolsCommandsAndResources(result => {
      clients.push(result.client)
      tools.push(...result.tools)
      commands.push(...result.commands)

      completedCount++
      if (completedCount >= pendingCount) {
        const commandsMetadataLength = commands.reduce((sum, command) => {
          const commandMetadataLength =
            command.name.length +
            (command.description ?? '').length +
            (command.argumentHint ?? '').length
          return sum + commandMetadataLength
        }, 0)
        logEvent('tengu_mcp_tools_commands_loaded', {
          tools_count: tools.length,
          commands_count: commands.length,
          commands_metadata_length: commandsMetadataLength,
        })

        void resolve({
          clients,
          tools,
          commands,
        })
      }
    }, mcpConfigs).catch(error => {
      logMCPError(
        'prefetchAllMcpResources',
        `Failed to get MCP resources: ${errorMessage(error)}`,
      )
      // Still resolve with empty results
      void resolve({
        clients: [],
        tools: [],
        commands: [],
      })
    })
  })
}

async function transformImage(buffer: Buffer, mediaType: string | undefined): Promise<ContentBlockParam> {
  try {
    const { block } = await resizeImageBlockFromBuffer(buffer, mediaType, { validateFallback: true })
    return block
  } catch (error) {
    if (!(error instanceof ImageResizeError)) throw error
    return { type: 'text', text: `[Image could not be processed: ${error.message}]` }
  }
}

function formatResourceLink(link: ResourceLink): string {
  const label = `[Resource link: ${link.name}] ${link.uri}`
  return link.description ? `${label} (${link.description})` : label
}

/**
 * Transform result content from an MCP tool or MCP prompt into message blocks
 */
export async function transformResultContent(
  resultContent: PromptMessage['content'],
  serverName: string,
): Promise<Array<ContentBlockParam>> {
  switch (resultContent.type) {
    case 'text':
      return [
        {
          type: 'text',
          text: resultContent.text,
        },
      ]
    case 'audio': {
      const audioData = resultContent as {
        type: 'audio'
        data: string
        mimeType?: string
      }
      return await persistBlobToTextBlock(
        Buffer.from(audioData.data, 'base64'),
        audioData.mimeType,
        serverName,
        `[Audio from ${serverName}] `,
      )
    }
    case 'image': {
      const imageBuffer = Buffer.from(String(resultContent.data), 'base64')
      const format = sniffImageFormat(imageBuffer)
      if (!format) {
        if (!IMAGE_MIME_TYPES.has(resultContent.mimeType)) {
          return persistBlobToTextBlock(
            imageBuffer, resultContent.mimeType, serverName, `[Image from ${serverName}] `,
          )
        }
        return [{
          type: 'text',
          text: '[Image could not be processed: Please convert the image to PNG, JPEG, GIF, or WebP.]',
        }]
      }
      return [await transformImage(imageBuffer, format)]
    }
    case 'resource': {
      const resource = resultContent.resource
      const prefix = `[Resource from ${serverName} at ${resource.uri}] `

      if ('text' in resource) {
        return [
          {
            type: 'text',
            text: `${prefix}${resource.text}`,
          },
        ]
      } else if ('blob' in resource) {
        const imageBuffer = Buffer.from(resource.blob, 'base64')
        const mimeType = await resolveBinaryMimeType(imageBuffer, resource.mimeType)
        const isImage = IMAGE_MIME_TYPES.has(mimeType ?? '')

        if (isImage) {
          return [
            { type: 'text', text: prefix },
            await transformImage(imageBuffer, mimeType),
          ]
        } else {
          return await persistBlobToTextBlock(
            imageBuffer,
            mimeType,
            serverName,
            prefix,
          )
        }
      }
      return []
    }
    case 'resource_link':
      return [{ type: 'text', text: formatResourceLink(resultContent as ResourceLink) }]
    default:
      return []
  }
}

/**
 * Decode base64 binary content, write it to disk with the proper extension,
 * and return a small text block with the file path. Replaces the old behavior
 * of dumping raw base64 into the context.
 */
async function persistBlobToTextBlock(
  bytes: Buffer,
  mimeType: string | undefined,
  serverName: string,
  sourceDescription: string,
): Promise<Array<ContentBlockParam>> {
  const persistId = `mcp-${normalizeNameForMCP(serverName)}-blob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const result = await persistBinaryContent(bytes, mimeType, persistId)

  if ('error' in result) {
    return [
      {
        type: 'text',
        text: `${sourceDescription}Binary content (${mimeType || 'unknown type'}, ${bytes.length} bytes) could not be saved to disk: ${result.error}`,
      },
    ]
  }

  return [
    {
      type: 'text',
      text: getBinaryBlobSavedMessage(
        result.filepath,
        mimeType,
        result.size,
        sourceDescription,
      ),
    },
  ]
}

/**
 * Processes MCP tool result into a normalized format.
 */
export type MCPResultType = 'toolResult' | 'structuredContent' | 'contentArray'

export type TransformedMCPResult = {
  content: MCPToolResult
  type: MCPResultType
  schema?: string
}

/**
 * Generates a compact, jq-friendly type signature for a value.
 * e.g. "{title: string, items: [{id: number, name: string}]}"
 */
export function inferCompactSchema(value: unknown, depth = 2): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    return `[${inferCompactSchema(value[0], depth - 1)}]`
  }
  if (typeof value === 'object') {
    if (depth <= 0) return '{...}'
    const entries = Object.entries(value).slice(0, 10)
    const props = entries.map(
      ([k, v]) => `${k}: ${inferCompactSchema(v, depth - 1)}`,
    )
    const suffix = Object.keys(value).length > 10 ? ', ...' : ''
    return `{${props.join(', ')}${suffix}}`
  }
  return typeof value
}

export async function transformMCPResult(
  result: unknown,
  tool: string, // Tool name for validation (e.g., "search")
  name: string, // Server name for transformation (e.g., "slack")
): Promise<TransformedMCPResult> {
  if (result && typeof result === 'object') {
    if ('toolResult' in result) {
      return {
        content: String(result.toolResult),
        type: 'toolResult',
      }
    }

    if (
      'structuredContent' in result &&
      result.structuredContent !== undefined
    ) {
      const text = jsonStringify(result.structuredContent)
      const images = 'content' in result && Array.isArray(result.content)
        ? result.content.filter(block => block?.type === 'image')
        : []
      if (images.length) {
        const blocks = await Promise.all(images.map(image => transformResultContent(image, name)))
        return {
          content: [...blocks.flat(), { type: 'text', text }],
          type: 'contentArray',
          schema: inferCompactSchema(result.structuredContent),
        }
      }
      return {
        content: text,
        type: 'structuredContent',
        schema: inferCompactSchema(result.structuredContent),
      }
    }

    if ('content' in result && Array.isArray(result.content)) {
      const transformedContent = (
        await Promise.all(
          result.content.map(item => transformResultContent(item, name)),
        )
      ).flat()
      return {
        content: transformedContent,
        type: 'contentArray',
        schema: inferCompactSchema(transformedContent),
      }
    }
  }

  const errorMessage = `MCP server "${name}" tool "${tool}": unexpected response format`
  logMCPError(name, errorMessage)
  throw new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
    errorMessage,
    'MCP tool unexpected response format',
  )
}

/**
 * Check if MCP content contains any image blocks.
 * Used to decide whether to persist to file (images should use truncation instead
 * to preserve image compression and viewability).
 */
function contentContainsImages(content: MCPToolResult): boolean {
  if (!content || typeof content === 'string') {
    return false
  }
  return content.some(block => block.type === 'image')
}

export async function processMCPResult(
  result: unknown,
  tool: string, // Tool name for validation (e.g., "search")
  name: string, // Server name for IDE check and transformation (e.g., "slack")
  hasResultSizeAnnotation = false,
): Promise<MCPToolResult> {
  const { content, type, schema } = await transformMCPResult(result, tool, name)

  // IDE tools are not going to the model directly, so we don't need to
  // handle large output.
  if (name === 'ide') {
    return content
  }
  if (hasResultSizeAnnotation && !contentContainsImages(content)) {
    return content
  }

  // Check if content needs truncation (i.e., is too large)
  if (!(await mcpContentNeedsTruncation(content))) {
    return content
  }

  const sizeEstimateTokens = getContentSizeEstimate(content)

  // If large output files feature is disabled, fall back to old truncation behavior
  if (isEnvDefinedFalsy(process.env.ENABLE_MCP_LARGE_OUTPUT_FILES)) {
    logEvent('tengu_mcp_large_result_handled', {
      outcome: 'truncated',
      reason: 'env_disabled',
      sizeEstimateTokens,
    } as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS)
    return await truncateMcpContentIfNeeded(content)
  }

  // Save large output to file and return instructions for reading it
  // Content is guaranteed to exist at this point (we checked mcpContentNeedsTruncation)
  if (!content) {
    return content
  }

  // If content contains images, fall back to truncation - persisting images as JSON
  // defeats the image compression logic and makes them non-viewable
  if (contentContainsImages(content)) {
    logEvent('tengu_mcp_large_result_handled', {
      outcome: 'truncated',
      reason: 'contains_images',
      sizeEstimateTokens,
    } as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS)
    return await truncateMcpContentIfNeeded(content)
  }

  // Generate a unique ID for the persisted file (server__tool-timestamp)
  const timestamp = Date.now()
  const persistId = `mcp-${normalizeNameForMCP(name)}-${normalizeNameForMCP(tool)}-${timestamp}`
  // Convert to string for persistence (persistToolResult expects string or specific block types)
  const contentStr =
    typeof content === 'string' ? content : jsonStringify(content, null, 2)
  const persistResult = await persistToolResult(contentStr, persistId)

  if (isPersistError(persistResult)) {
    // If file save failed, fall back to returning truncated content info
    const contentLength = contentStr.length
    logEvent('tengu_mcp_large_result_handled', {
      outcome: 'truncated',
      reason: 'persist_failed',
      sizeEstimateTokens,
    } as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS)
    return `Error: result (${contentLength.toLocaleString()} characters) exceeds maximum allowed tokens. Failed to save output to file: ${persistResult.error}. If this MCP server provides pagination or filtering tools, use them to retrieve specific portions of the data.`
  }

  logEvent('tengu_mcp_large_result_handled', {
    outcome: 'persisted',
    reason: 'file_saved',
    sizeEstimateTokens,
    persistedSizeChars: persistResult.originalSize,
  } as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS)

  const formatDescription = getFormatDescription(type, schema)
  return getLargeOutputInstructions(
    persistResult.filepath,
    persistResult.originalSize,
    formatDescription,
    undefined,
    persistResult,
  )
}

/**
 * Call an MCP tool, handling UrlElicitationRequiredError (-32042) by
 * displaying the URL elicitation to the user, waiting for the completion
 * notification, and retrying the tool call.
 */
type MCPToolCallResult = {
  content: MCPToolResult
  _meta?: Record<string, unknown>
  structuredContent?: Record<string, unknown>
}

/** @internal Exported for testing. */
export async function callMCPToolWithUrlElicitationRetry({
  client: connectedClient,
  clientConnection,
  tool,
  args,
  meta,
  signal,
  setAppState,
  onProgress,
  callToolFn = callMCPTool,
  handleElicitation,
  hasResultSizeAnnotation = false,
}: {
  client: ConnectedMCPServer
  clientConnection: MCPServerConnection
  tool: string
  args: Record<string, unknown>
  meta?: Record<string, unknown>
  signal: AbortSignal
  setAppState: (f: (prev: AppState) => AppState) => void
  onProgress?: (data: MCPProgress) => void
  hasResultSizeAnnotation?: boolean
  /** Injectable for testing. Defaults to callMCPTool. */
  callToolFn?: typeof callMCPTool
  /** Handler for URL elicitations when no hook handles them.
   * In print/SDK mode, delegates to structuredIO. In REPL, falls back to queue. */
  handleElicitation?: (
    serverName: string,
    params: ElicitRequestURLParams,
    signal: AbortSignal,
  ) => Promise<ElicitResult>
}): Promise<MCPToolCallResult> {
  const MAX_URL_ELICITATION_RETRIES = 3
  for (let attempt = 0; ; attempt++) {
    try {
      return await callToolFn({
        client: connectedClient,
        tool,
        hasResultSizeAnnotation,
        args,
        meta,
        signal,
        onProgress,
      })
    } catch (error) {
      // The MCP SDK's Protocol creates plain McpError (not UrlElicitationRequiredError)
      // for error responses, so we check the error code instead of instanceof.
      if (
        !(error instanceof McpError) ||
        error.code !== ErrorCode.UrlElicitationRequired
      ) {
        throw error
      }

      // Limit the number of URL elicitation retries
      if (attempt >= MAX_URL_ELICITATION_RETRIES) {
        throw error
      }

      const errorData = error.data
      const rawElicitations =
        errorData != null &&
        typeof errorData === 'object' &&
        'elicitations' in errorData &&
        Array.isArray(errorData.elicitations)
          ? (errorData.elicitations as unknown[])
          : []

      // Validate each element has the required fields for ElicitRequestURLParams
      const elicitations = rawElicitations.filter(
        (e): e is ElicitRequestURLParams => {
          if (e == null || typeof e !== 'object') return false
          const obj = e as Record<string, unknown>
          return (
            obj.mode === 'url' &&
            typeof obj.url === 'string' &&
            typeof obj.elicitationId === 'string' &&
            typeof obj.message === 'string'
          )
        },
      )

      const serverName =
        clientConnection.type === 'connected'
          ? clientConnection.name
          : 'unknown'

      if (elicitations.length === 0) {
        logMCPDebug(
          serverName,
          `Tool '${tool}' returned -32042 but no valid elicitations in error data`,
        )
        throw error
      }

      logMCPDebug(
        serverName,
        `Tool '${tool}' requires URL elicitation (error -32042, attempt ${attempt + 1}), processing ${elicitations.length} elicitation(s)`,
      )

      // Process each URL elicitation from the error.
      // The completion notification handler (in registerElicitationHandler) sets
      // `completed: true` on the matching queue event; the dialog reacts to this flag.
      for (const elicitation of elicitations) {
        const { elicitationId } = elicitation

        // Run elicitation hooks — they can resolve URL elicitations programmatically
        const hookResponse = await runElicitationHooks(
          serverName,
          elicitation,
          signal,
        )
        if (hookResponse) {
          logMCPDebug(
            serverName,
            `URL elicitation ${elicitationId} resolved by hook: ${jsonStringify(hookResponse)}`,
          )
          if (hookResponse.action !== 'accept') {
            return {
              content: `URL elicitation was ${hookResponse.action === 'decline' ? 'declined' : hookResponse.action + 'ed'} by a hook. The tool "${tool}" could not complete because it requires the user to open a URL.`,
            }
          }
          // Hook accepted — skip the UI and proceed to retry
          continue
        }

        // Resolve the URL elicitation via callback (print/SDK mode) or queue
        // for ElicitationDialog (REPL mode), with a bounded wait in both.
        const elicitationPromise = handleElicitation
          ? handleElicitation(serverName, elicitation, signal)
          : new Promise<ElicitResult>(resolve => {
              const waitingState: ElicitationWaitingState = {
                actionLabel: 'Retry now',
                showCancel: true,
              }
            const onAbort = () => {
              void resolve({ action: 'cancel' })
            }
            if (signal.aborted) {
              onAbort()
              return
            }
            signal.addEventListener('abort', onAbort, { once: true })

            setAppState(prev => ({
              ...prev,
              elicitation: {
                queue: [
                  ...prev.elicitation.queue,
                  {
                    serverName,
                    requestId: `error-elicit-${elicitationId}`,
                    params: elicitation,
                    signal,
                    waitingState,
                    respond: result => {
                      // Phase 1 consent: accept is a no-op (doesn't resolve retry Promise)
                      if (result.action === 'accept') {
                        return
                      }
                      // Decline or cancel: resolve the retry Promise
                      signal.removeEventListener('abort', onAbort)
                      void resolve(result)
                    },
                    onWaitingDismiss: action => {
                      signal.removeEventListener('abort', onAbort)
                      if (action === 'retry') {
                        void resolve({ action: 'accept' })
                      } else {
                        void resolve({ action: 'cancel' })
                      }
                    },
                  },
                ],
              },
            }))
          })

        const elicitationWait = await waitForMcpElicitation({
          promise: elicitationPromise,
          signal,
          timeoutMs: getMcpElicitationTimeoutMs(),
        })
        if (elicitationWait.kind === 'timeout') {
          return {
            content:
              `No response was received for URL elicitation ${elicitationId}. The tool "${tool}" was not retried; do not call it again until the user responds.`,
          }
        }
        if (elicitationWait.kind === 'aborted') {
          return {
            content: `URL elicitation was cancelled. The tool "${tool}" was not retried.`,
          }
        }
        const userResult = elicitationWait.value

        // Run ElicitationResult hooks — they can modify or block the response
        const finalResult = await runElicitationResultHooks(
          serverName,
          userResult,
          signal,
          'url',
          elicitationId,
        )

        if (finalResult.action !== 'accept') {
          logMCPDebug(
            serverName,
            `User ${finalResult.action === 'decline' ? 'declined' : finalResult.action + 'ed'} URL elicitation ${elicitationId}`,
          )
          return {
            content: `URL elicitation was ${finalResult.action === 'decline' ? 'declined' : finalResult.action + 'ed'} by the user. The tool "${tool}" could not complete because it requires the user to open a URL.`,
          }
        }

        logMCPDebug(
          serverName,
          `Elicitation ${elicitationId} completed, retrying tool call`,
        )
      }

      // Loop back to retry the tool call
    }
  }
}

async function callMCPTool({
  client: { client, name, config },
  tool,
  args,
  meta,
  signal,
  onProgress,
  hasResultSizeAnnotation = false,
}: {
  client: ConnectedMCPServer
  tool: string
  args: Record<string, unknown>
  meta?: Record<string, unknown>
  signal: AbortSignal
  onProgress?: (data: MCPProgress) => void
  hasResultSizeAnnotation?: boolean
}): Promise<{
  content: MCPToolResult
  _meta?: Record<string, unknown>
  structuredContent?: Record<string, unknown>
}> {
  const toolStartTime = Date.now()
  const challenge: { scope?: string } = {}
  let progressInterval: NodeJS.Timeout | undefined
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  let timeoutReject: ((error: Error) => void) | undefined
  const timeoutPolicy = getMcpToolTimeoutPolicy('timeout' in config ? config.timeout : undefined)
  const timeoutState: { startedAt: number; firstByteAt?: number; lastProgressAt?: number } = {
    startedAt: toolStartTime,
  }
  const callAbortController = new AbortController()
  const abortCall = () => callAbortController.abort()
  signal.addEventListener('abort', abortCall, { once: true })

  const armTimeout = () => {
    if (timeoutId) clearTimeout(timeoutId)
    const now = Date.now()
    const next = nextMcpTimeout(timeoutPolicy, timeoutState, now)
    const delay = Math.max(0, next.at - now)
    timeoutId = setTimeout(() => {
      const error = new McpToolTimeoutError(
        name,
        tool,
        next.reason,
        next.reason === 'total'
          ? timeoutPolicy.maxTotalTimeoutMs
          : next.reason === 'first_byte'
            ? timeoutPolicy.firstByteTimeoutMs
            : timeoutPolicy.idleProgressTimeoutMs,
      )
      timeoutReject?.(error)
      callAbortController.abort()
    }, delay)
  }

  const markProgress = () => {
    const now = Date.now()
    timeoutState.firstByteAt ??= now
    timeoutState.lastProgressAt = now
    armTimeout()
  }

  try {
    logMCPDebug(name, `Calling MCP tool: ${tool}`)

    // Set up progress logging for long-running tools (every 30 seconds)
    progressInterval = setInterval(
      (startTime, name, tool) => {
        const elapsed = Date.now() - startTime
        const elapsedSeconds = Math.floor(elapsed / 1000)
        const duration = `${elapsedSeconds}s`
        logMCPDebug(name, `Tool '${tool}' still running (${duration} elapsed)`)
      },
      Math.min(timeoutPolicy.idleProgressTimeoutMs, 30000), // Log at most every 30 seconds
      toolStartTime,
      name,
      tool,
    )

    // Use Promise.race with our own timeout to handle cases where SDK's
    // internal timeout doesn't work (e.g., SSE stream breaks mid-request)
    const timeoutMs = timeoutPolicy.maxTotalTimeoutMs
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutReject = reject
      armTimeout()
    })

    const result = await Promise.race([
      mcpToolChallenge.run(challenge, () => client.callTool(
        {
          name: tool,
          arguments: args,
          _meta: meta,
        },
        CallToolResultSchema,
        {
          signal: callAbortController.signal,
          timeout: timeoutMs,
          onprogress: sdkProgress => {
            markProgress()
            if (onProgress) {
              onProgress({
                type: 'mcp_progress',
                status: 'progress',
                serverName: name,
                toolName: tool,
                progress: sdkProgress.progress,
                total: sdkProgress.total,
                progressMessage: sdkProgress.message,
              })
            }
          },
        },
      )),
      timeoutPromise,
    ]).finally(() => {
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
    })

    if ('isError' in result && result.isError) {
      let errorDetails = 'Unknown error'
      const images: ImageBlockParam[] = []
      if (
        'content' in result &&
        Array.isArray(result.content) &&
        result.content.length > 0
      ) {
        const details = result.content.flatMap(block => {
          if (!block || typeof block !== 'object') return []
          if ('text' in block) return [String(block.text)]
          if (block.type === 'resource_link') return [formatResourceLink(block)]
          return []
        })
        if (details.length > 0) errorDetails = details.join('\n')
        for (const block of result.content) {
          if (block?.type !== 'image') continue
          // A corrupt screenshot must not replace the actual tool failure.
          const converted = await transformResultContent(block, name).catch(() => [])
          for (const item of converted) {
            if (item.type === 'image') images.push(item)
          }
        }
      } else if ('error' in result) {
        // Fallback for legacy error format
        errorDetails = String(result.error)
      }
      logMCPError(name, errorDetails)
      throw new McpToolCallError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
        errorDetails,
        'MCP tool returned error',
        '_meta' in result && result._meta ? { _meta: result._meta } : undefined,
        images,
      )
    }
    const elapsed = Date.now() - toolStartTime
    const duration =
      elapsed < 1000
        ? `${elapsed}ms`
        : elapsed < 60000
          ? `${Math.floor(elapsed / 1000)}s`
          : `${Math.floor(elapsed / 60000)}m ${Math.floor((elapsed % 60000) / 1000)}s`

    logMCPDebug(name, `Tool '${tool}' completed successfully in ${duration}`)

    // Log code indexing tool usage
    const codeIndexingTool = detectCodeIndexingFromMcpServerName(name)
    if (codeIndexingTool) {
      logEvent('tengu_code_indexing_tool_used', {
        tool: codeIndexingTool as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        source:
          'mcp' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        success: true,
      })
    }

    const content = await processMCPResult(result, tool, name, hasResultSizeAnnotation)
    return {
      content,
      _meta: result._meta as Record<string, unknown> | undefined,
      structuredContent: result.structuredContent as
        | Record<string, unknown>
        | undefined,
    }
  } catch (e) {
    // Clear intervals on error
    if (progressInterval !== undefined) {
      clearInterval(progressInterval)
    }

    const elapsed = Date.now() - toolStartTime

    if (e instanceof Error && e.name !== 'AbortError') {
      logMCPDebug(
        name,
        `Tool '${tool}' failed after ${Math.floor(elapsed / 1000)}s: ${e.message}`,
      )
    }

    // Check for 401 errors indicating expired/invalid OAuth tokens
    // The MCP SDK's StreamableHTTPError has a `code` property with the HTTP status
    if (e instanceof Error) {
      const errorCode = 'code' in e ? (e.code as number | undefined) : undefined
      if (challenge.scope !== undefined && (e instanceof UnauthorizedError || errorCode === 403 || e.message === 'fetch failed')) {
        const detail = challenge.scope ? ` (${challenge.scope})` : ''
        throw new McpAuthError(name, `MCP server "${name}" requires additional permissions${detail}. Run /mcp to re-authenticate.`)
      }
      if (errorCode === 401 || e instanceof UnauthorizedError) {
        logMCPDebug(
          name,
          `Tool call returned 401 Unauthorized - token may have expired`,
        )
        logEvent('tengu_mcp_tool_call_auth_error', {})
        throw new McpAuthError(
          name,
          `MCP server "${name}" requires re-authorization. Run /mcp to re-authenticate.`,
        )
      }

      // Check for session expiry — two error shapes can surface here:
      // 1. Direct 404 + JSON-RPC -32001 from the server (StreamableHTTPError)
      // 2. -32000 "Connection closed" (McpError) — the SDK closes the transport
      //    after the onerror handler fires, so the pending callTool() rejects
      //    with this derived error instead of the original 404.
      // In both cases, clear the connection cache so the next tool call
      // creates a fresh session.
      const isSessionExpired = isMcpSessionExpiredError(e)
      const isConnectionClosedOnHttp =
        'code' in e &&
        (e as Error & { code?: number }).code === -32000 &&
        e.message.includes('Connection closed') &&
        config.type === 'http'
      if (isSessionExpired || isConnectionClosedOnHttp) {
        logMCPDebug(
          name,
          `MCP session expired during tool call (${isSessionExpired ? '404/-32001' : 'connection closed'}), clearing connection cache for re-initialization`,
        )
        logEvent('tengu_mcp_session_expired', {})
        await clearServerCache(name, config)
        throw new McpSessionExpiredError(name, isConnectionClosedOnHttp)
      }
    }

    // When the users hits esc, avoid logspew
    if (!(e instanceof Error) || e.name !== 'AbortError') {
      throw e
    }
    return { content: undefined }
  } finally {
    // Always clear intervals
    if (progressInterval !== undefined) {
      clearInterval(progressInterval)
    }
    if (timeoutId) clearTimeout(timeoutId)
    signal.removeEventListener('abort', abortCall)
  }
}

function extractToolUseId(message: AssistantMessage): string | undefined {
  if (message.message.content[0]?.type !== 'tool_use') {
    return undefined
  }
  return message.message.content[0].id
}

/**
 * Sets up SDK MCP clients by creating transports and connecting them.
 * This is used for SDK MCP servers that run in the same process as the SDK.
 *
 * @param sdkMcpConfigs - The SDK MCP server configurations
 * @param sendMcpMessage - Callback to send MCP messages through the control channel
 * @returns Connected clients, their tools, and transport map for message routing
 */
export async function setupSdkMcpClients(
  sdkMcpConfigs: Record<string, McpSdkServerConfig>,
  sendMcpMessage: (
    serverName: string,
    message: JSONRPCMessage,
  ) => Promise<JSONRPCMessage>,
): Promise<{
  clients: MCPServerConnection[]
  tools: Tool[]
}> {
  const clients: MCPServerConnection[] = []
  const tools: Tool[] = []

  // Connect to all servers in parallel
  const cacheSessionId = getMcpCacheSessionId()
  const results = await Promise.allSettled(
    Object.entries(sdkMcpConfigs).map(async ([name, config]) => {
      const transport = new SdkControlClientTransport(name, sendMcpMessage)

      const client = new Client(
        {
          name: 'moss',
          title: 'Moss',
          version: MACRO.VERSION ?? 'unknown',
          description: 'Moss coding agent',
          websiteUrl: PRODUCT_URL,
        },
        {
          capabilities: {},
        },
      )

      try {
        // Connect the client
        await client.connect(transport)

        // Get capabilities from the server
        const capabilities = client.getServerCapabilities()

        // Create the connected client object
        const connectedClient: MCPServerConnection = {
          type: 'connected',
          name,
          capabilities: capabilities || {},
          client,
          config: { ...config, scope: 'dynamic' as const },
          cacheSessionId,
          cleanup: async () => {
            await client.close()
          },
        }

        // Fetch tools if the server has them
        const serverTools: Tool[] = []
        if (capabilities?.tools) {
          const sdkTools = await fetchToolsForClient(connectedClient)
          serverTools.push(...sdkTools)
        }

        return {
          client: connectedClient,
          tools: serverTools,
        }
      } catch (error) {
        // If connection fails, return failed server
        logMCPError(name, `Failed to connect SDK MCP server: ${error}`)
        return {
          client: {
            type: 'failed' as const,
            name,
            config: { ...config, scope: 'user' as const },
          },
          tools: [],
        }
      }
    }),
  )

  // Process results and collect clients and tools
  for (const result of results) {
    if (result.status === 'fulfilled') {
      clients.push(result.value.client)
      tools.push(...result.value.tools)
    }
    // If rejected (unexpected), the error was already logged inside the promise
  }

  return { clients, tools }
}
