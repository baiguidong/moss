import { matchesToolSelector } from './utils/appToolNames.js'
import { releaseMcpLifetime, releaseMcpServers, getMcpLifetimeStats, updateMcpLifetimeIdle } from './services/mcp/client.js'
export { getMcpRuntimeStats } from './services/mcp/client.js'
import type { AppToolPolicy } from './utils/appToolPolicy.js'
export { getMossAgentConfigurationSchema, inspectMossAgentConfiguration, validateMossAgentConfiguration, applyMossAgentConfiguration } from './services/mossConfiguration.js'
export { getMossPreferencesSchema, inspectMossPreferences, applyMossPreferences } from './services/mossConfiguration.js'
export { assertWorkflowAppPolicy } from './services/appExecution/policy.js'
/**
 * Claude Code 直接嵌入 SDK（无子进程）
 *
 * 直接在当前 Node.js 进程中运行 QueryEngine，无 IPC/序列化开销。
 */

import type { SessionRuntime, SessionExecutionEnvironment } from './utils/sessionIdContext.js'
import { HookWakeState } from './query/hookWake.js'
export { inspectDesktopMcpServer } from './services/mcp/desktopProbe.js'
export { listDesktopAppMcpTools, callDesktopAppMcpTool } from './services/mcp/desktopAppToolBridge.js'
export { onMcpToolCatalog } from './services/mcp/catalogUpdates.js'
import { syncMcpToolCatalog } from './services/mcp/syncMcpToolCatalog.js'
import { updateSessionRoots } from './services/mcp/rootChanges.js'
export { configureTraceOutput, writeTraceSessionSnapshot, traceOutputStatus, drainTraceOutput } from './services/trace/traceOutput.js'
export { toTraceMessages } from './services/api/traceMessages.js'
import type { ImageSettings } from './services/imageGeneration.js'
import { randomUUID, type UUID } from 'crypto'
import { enableConfigs } from './utils/config.js'
import { ensureMdmSettingsLoaded } from './utils/settings/mdm/settings.js'
import { normalizeMossBaseUrl } from './utils/model/modelBaseUrl.js'
import { resolveDesktopModelContext } from './utils/model/desktopModelContext.js'
export { resolveDesktopModelContext } from './utils/model/desktopModelContext.js'
import { setGlobalAppEventBridge, unregisterAppEventBridge, type MossAppEvent, type MossAppEventResult, type ToolUseContext } from './Tool.js'
import { getDefaultAppState } from './state/AppStateStore.js'
import { getSessionEffortConfiguration, isEffortLevel, type EffortLevel } from './utils/effort.js'
export { getSessionEffortConfiguration } from './utils/effort.js'
import { createStore } from './state/store.js'
import { killHandedOffShells } from './tasks/LocalShellTask/killShellTasks.js'
import { stopTask as stopBackgroundTask } from './tasks/stopTask.js'
import { killAllRunningAgentTasks } from './tasks/LocalAgentTask/LocalAgentTask.js'
import { QueryEngine } from './QueryEngine.js'
import { assembleToolPool, getAllBaseTools } from './tools.js'
import { TEAMMATE_MESSAGE_TAG } from './constants/xml.js'
import { MossMailTool } from './tools/MossMailTool/MossMailTool.js'
import { getPlan } from './utils/plans.js'
import { TerminalCommandsTool } from './tools/MossTool/TerminalCommandsTool.js'
import { OpenEditorsTool } from './tools/MossTool/OpenEditorsTool.js'
import { SuggestSessionTool } from './tools/MossTool/SuggestSessionTool.js'
import { createProjectMemoryTool, createProjectResultTool, type ProjectMemoryProvider, type ProjectResultProvider } from './tools/ProjectMemoryTool/ProjectMemoryTool.js'
import { createProjectCreationTool, type ProjectCreationProvider } from './tools/ProjectCreationTool/ProjectCreationTool.js'
import { createWorldRoomTools, type WorldRoomProvider } from './tools/WorldRoomTool/WorldRoomTool.js'
export { worldRoomEngine } from './tools/WorldRoomTool/worldRoomEngine.js'
import { createProjectResourceTool, type ProjectResourceProvider } from './tools/ProjectCreationTool/ProjectResourceTool.js'
import { MOSS_PRESENTATION_PROMPT } from '../ui/src/shared/presentation-contracts.mjs'
import {
  createAppContributionTools,
  type AppToolContributionDescriptor,
} from './tools/AppContributionTool/AppContributionTool.js'
import {
  applyChatToolFilter,
  isChatModeToolAllowed,
  mergeAndFilterTools,
} from './utils/toolPool.js'
import { getCommands } from './commands.js'
import { watchProjectSkills } from './utils/skills/skillChangeDetector.js'
import { extractReadFilesFromMessages } from './utils/queryHelpers.js'
import { getGlobalConfig } from './utils/config.js'
import { getAccountInformation, getAnthropicApiKeyWithSource, getAuthTokenSource } from './utils/auth.js'
import { getSettings_DEPRECATED } from './utils/settings/settings.js'
import { refreshSessionPermissions } from './utils/settings/applySettingsChange.js'
import type { SDKMessage } from './entrypoints/agentSdkTypes.js'
import {
  checkRuleBasedPermissions,
  hasPermissionsToUseTool,
  type CanUseToolFn,
} from './utils/permissions/permissions.js'
import type { PermissionDecision } from './utils/permissions/PermissionResult.js'
import {
  applyPermissionUpdates,
  persistPermissionUpdates,
} from './utils/permissions/PermissionUpdate.js'
import type { PermissionUpdate } from './utils/permissions/PermissionUpdateSchema.js'
import {
  initializeToolPermissionContext,
  transitionPermissionMode,
} from './utils/permissions/permissionSetup.js'
import { shouldBypassDesktopToolPermission } from './utils/permissions/desktopPermissionMode.js'
import {
  EXTERNAL_PERMISSION_MODES,
  type ExternalPermissionMode,
} from './types/permissions.js'
import { executePermissionRequestHooks } from './utils/hooks.js'
import { acknowledgeTaskNotification, dequeue, nextTaskNotification } from './utils/messageQueueManager.js'
import type { ThinkingConfig } from './utils/thinking.js'
import { runWithCwdOverride, runWithCwdOverrideGenerator } from './utils/cwd.js'
import { findGitRoot } from './utils/git.js'
import {
  discardWorktreeSessionState,
  getWorktreeSessionForSessionId,
} from './utils/worktree.js'
import type { Message } from './types/message.js'
import {
  clearAgentDefinitionsCache,
  getActiveAgentsFromList,
  getAgentDefinitionsWithOverrides,
  type AgentDefinition,
} from './tools/AgentTool/loadAgentsDir.js'
import { getBuiltInAgentCatalog } from './tools/AgentTool/builtInAgents.js'
import {
  fileHistoryCanRestore,
  fileHistoryGetDiffStats,
  fileHistoryRewind,
  type FileHistoryState,
} from './utils/fileHistory.js'

import {
  bootstrapHeadless,
  prewarmHeadlessGlobalInit as prewarmHeadlessGlobalInitBase,
} from './bootstrap/headless.js'
import type {
  McpServerConfig,
  ScopedMcpServerConfig,
} from './services/mcp/types.js'
import {
  discardSessionCostState,
  setQuestionPreviewFormat,
  discardSessionRegisteredHooks,
  discardSessionSystemPromptSectionCache,
  switchSession,
} from './bootstrap/state.js'
import {
  runWithCoordinatorMode,
  runWithCoordinatorModeGenerator,
} from './utils/sessionCoordinatorContext.js'
import { getCoordinatorSystemPrompt } from './coordinator/coordinatorMode.js'
import { restoreCostStateForSession } from './cost-tracker.js'
import { asSessionId, type SessionId } from './types/ids.js'
import {
  runWithSessionIdContext,
  getSessionRuntimeContext,
  runWithSessionIdContextGenerator,
  type SessionTaskInbox,
  type TaskScope,
} from './utils/sessionIdContext.js'
import {
  discardSessionTaskScope,
  getTaskListIdForSession,
  unassignTeammateTasks,
} from './utils/tasks.js'
import {
  runWithSessionApiOverrides,
  runWithSessionApiOverridesGenerator,
  type SessionApiOverrides,
  type SessionWebSearchSettings,
} from './utils/sessionApiOverrides.js'
import { updateSessionName } from './utils/concurrentSessions.js'
import { getRunningTasks } from './utils/task/framework.js'
import { isBackgroundTask } from './tasks/types.js'
import { sleep } from './utils/sleep.js'
import { isAgentSwarmsEnabled } from './utils/agentSwarmsEnabled.js'
import { isTeamLead } from './utils/teammate.js'
import {
  isShutdownApproved,
  TeammateInbox,
} from './utils/teammateMailbox.js'
import { probeNativeWebSearch } from './tools/WebSearchTool/nativeProbe.js'
import { probeModelRequest } from './services/api/modelProbe.js'
import {
  cleanupTeamDirectories,
  killOrphanedTeammatePanes,
  removeTeammateFromTeamFile,
  unregisterTeamForSessionCleanup,
} from './utils/swarm/teamHelpers.js'
import { TEAM_LEAD_NAME } from './utils/swarm/constants.js'
import { killInProcessTeammate } from './utils/swarm/spawnInProcess.js'
import {
  prepareSessionResume,
  type PreparedSessionResume,
} from './utils/sessionResumeCore.js'
import {
  exitRestoredWorktree,
  restoreSessionStateFromLog,
  restoreWorktreeForResume,
} from './utils/sessionRestore.js'
import {
  adoptResumedSessionFile,
  clearSessionMetadata,
  discardSessionStorageRecord,
  flushSessionStorage,
  getProjectDir,
  recordContentReplacement,
  resetSessionFilePointer,
  restoreSessionMetadata,
  saveMode,
} from './utils/sessionStorage.js'
import { discardMicrocompactSessionState } from './services/compact/microCompact.js'
import {
  discardSessionSettingsCache,
  resetSettingsCache,
} from './utils/settings/settingsCache.js'
import { discardSessionHooksConfigSnapshot } from './utils/hooks/hooksConfigSnapshot.js'
import { discardSessionFileChangedWatcher } from './utils/hooks/fileChangedWatcher.js'
import { discardSessionEnvCache } from './utils/sessionEnvironment.js'
import { discardSessionLspServerManager } from './services/lsp/manager.js'
import {
  discardSessionWorkspaceDirectories,
  registerSessionWorkspaceDirectories,
} from './utils/sessionWorkspaceRegistry.js'
import { resolveSessionFilePath } from './utils/sessionStoragePortable.js'
import { initBundledSkills } from './skills/bundled/index.js'
import { logForDiagnosticsNoPII } from './utils/diagLogs.js'
import {
  registerModelUsageEventListener,
  type ModelUsageEvent,
} from './utils/modelUsageEvents.js'
import {
  headlessProfilerStartTurn,
  logHeadlessProfilerTurn,
} from './utils/headlessProfiler.js'
import { initAutoDream } from './services/autoDream/autoDream.js'
import {
  discardExtractMemoriesSessionState,
  initExtractMemories,
} from './services/extractMemories/extractMemories.js'
import {
  performMCPOAuthFlow,
  revokeServerTokens,
} from './services/mcp/auth.js'
import { clearCACertsCache } from './utils/caCerts.js'
import { clearMTLSCache } from './utils/mtls.js'
import { clearProxyCache } from './utils/proxy.js'

// Bundled skills 必须在模块初始化阶段注册，不能等到 bootstrapHeadless()，
// 因为 loadAllCommands 是 memoized 的，如果在 initBundledSkills() 执行之前
// 调用 getCommands()，会缓存空的 bundledSkills 数组。
// 参考 main.tsx:2004 的注释：
// "Previously ran inside setup() after ~20ms of await points,
//  so the parallel getCommands() memoized an empty list."
initBundledSkills()

let localAgentRuntimeInitialized = false

function initLocalAgentRuntimeOnce(): void {
  enableConfigs()
  setQuestionPreviewFormat('markdown')
  if (localAgentRuntimeInitialized) return
  initAutoDream()
  initExtractMemories()
  localAgentRuntimeInitialized = true
}

export async function prewarmHeadlessGlobalInit(): Promise<void> {
  if (process.platform === 'win32') await ensureMdmSettingsLoaded()
  initLocalAgentRuntimeOnce()
  await prewarmHeadlessGlobalInitBase()
}

export function resetEmbeddedSettingsCache(): void {
  resetSettingsCache()
}

export type DesktopAgentCatalogEntry = {
  id: string
  agentType: string
  description: string
  source: 'built-in' | 'user' | 'project' | 'managed' | 'flag'
  location?: string
  fileName?: string
  effective: boolean
  enabled: boolean
  active: boolean
  overriddenBy?: string
  model?: string
  tools?: string[]
  background?: boolean
  color?: string
}

function getDesktopAgentSource(
  source: AgentDefinition['source'],
): DesktopAgentCatalogEntry['source'] {
  switch (source) {
    case 'userSettings':
      return 'user'
    case 'projectSettings':
    case 'localSettings':
      return 'project'
    case 'policySettings':
      return 'managed'
    case 'flagSettings':
      return 'flag'
    default:
      return 'built-in'
  }
}

function getDesktopAgentIdentity(agent: AgentDefinition): string {
  return [
    agent.source,
    agent.filePath ?? agent.baseDir ?? '',
    agent.filename ?? '',
    agent.agentType,
  ].join(':')
}

/** A serializable catalog used by the Desktop settings and Boss composer. */
export async function listDesktopAgents(
  cwd: string,
  disabledAgentTypes: string[] = [],
): Promise<DesktopAgentCatalogEntry[]> {
  if (process.platform === 'win32') await ensureMdmSettingsLoaded()
  initLocalAgentRuntimeOnce()
  const loaded = await getAgentDefinitionsWithOverrides(cwd)
  const allAgents = [
    ...getBuiltInAgentCatalog(),
    ...loaded.allAgents.filter(agent => agent.source !== 'built-in'),
  ]
  const effectiveAgents = getActiveAgentsFromList(allAgents)
  const effectiveByType = new Map(
    effectiveAgents.map(agent => [agent.agentType, agent]),
  )
  const disabled = new Set(disabledAgentTypes)

  return allAgents.map(agent => {
    const effectiveAgent = effectiveByType.get(agent.agentType)
    const effective = effectiveAgent === agent
    const enabled = !disabled.has(agent.agentType)
    return {
      id: getDesktopAgentIdentity(agent),
      agentType: agent.agentType,
      description: agent.whenToUse,
      source: getDesktopAgentSource(agent.source),
      ...(agent.filePath ? { location: agent.filePath } : {}),
      ...(agent.filename ? { fileName: `${agent.filename}.md` } : {}),
      effective,
      enabled,
      active: effective && enabled,
      ...(!effective && effectiveAgent
        ? { overriddenBy: getDesktopAgentSource(effectiveAgent.source) }
        : {}),
      ...(agent.model ? { model: agent.model } : {}),
      ...(agent.tools ? { tools: agent.tools } : {}),
      ...(agent.background !== undefined
        ? { background: agent.background }
        : {}),
      ...(agent.color ? { color: agent.color } : {}),
    }
  })
}

export function clearDesktopAgentDefinitionsCache(): void {
  clearAgentDefinitionsCache()
}

export type DesktopToolCatalogEntry = {
  id: string
  aliases: string[]
  searchHint: string
  enabled: boolean
  availableInChat: boolean
  source: 'built-in'
}

/** A credential-free catalog suitable for App configuration screens. */
export function listDesktopTools(settings?: { url?: string; apiKey?: string; image?: ImageSettings }): DesktopToolCatalogEntry[] {
  initLocalAgentRuntimeOnce()
  return getAllBaseTools().map(tool => ({
    id: tool.name,
    aliases: [...(tool.aliases ?? [])],
    searchHint: tool.searchHint ?? '',
    enabled: tool.isEnabled({ executionEnvironment: 'desktop', image: settings?.image, modelConnection: { url: settings?.url, apiKey: settings?.apiKey } }),
    availableInChat: isChatModeToolAllowed(tool.name, false),
    source: 'built-in' as const,
  }))
}

export function reloadRemoteTlsTrust(): void {
  clearCACertsCache()
  clearMTLSCache()
  clearProxyCache()
}

function assertRemoteMcpConfig(
  serverName: string,
  config: McpServerConfig,
): Extract<McpServerConfig, { type: 'http' | 'sse' }> {
  if (config.type !== 'http' && config.type !== 'sse') {
    throw new Error(
      `MCP server "${serverName}" uses ${config.type ?? 'stdio'} transport, which does not support browser OAuth.`,
    )
  }
  return config as Extract<McpServerConfig, { type: 'http' | 'sse' }>
}

export async function authenticateDesktopMcpServer(
  serverName: string,
  config: McpServerConfig,
  options: {
    onAuthorizationUrl?: (url: string) => void
    onWaitingForCallback?: (submit: (callbackUrl: string) => void) => void
    skipBrowserOpen?: boolean
    webCallback?: { redirectUri: string; listen: (state: string) => Promise<{ callback: Promise<string>; close: () => Promise<void> }> }
    signal?: AbortSignal
  } = {},
): Promise<{ authorizationUrl?: string }> {
  const remoteConfig = assertRemoteMcpConfig(serverName, config)
  let authorizationUrl: string | undefined
  await performMCPOAuthFlow(serverName, remoteConfig, url => {
    authorizationUrl = url
    options.onAuthorizationUrl?.(url)
  }, options.signal, {
    onWaitingForCallback: options.onWaitingForCallback,
    skipBrowserOpen: options.skipBrowserOpen,
    webCallback: options.webCallback,
  })
  return { authorizationUrl }
}

export async function clearDesktopMcpServerAuth(
  serverName: string,
  config: McpServerConfig,
): Promise<void> {
  const remoteConfig = assertRemoteMcpConfig(serverName, config)
  await revokeServerTokens(serverName, remoteConfig)
}

// 全局初始化，只执行一次
export function getAuthDebugSnapshot() {
  enableConfigs()

  const settings = getSettings_DEPRECATED() || {}
  const apiKeyInfo = getAnthropicApiKeyWithSource({
    skipRetrievingKeyFromApiKeyHelper: true,
  })
  const authTokenInfo = getAuthTokenSource()

  return {
    entrypoint: process.env.CLAUDE_CODE_ENTRYPOINT ?? null,
    localSettingsAuthOnly: process.env.CLAUDE_CODE_LOCAL_SETTINGS_AUTH_ONLY === 'true',
    hasAnthropicApiKeyEnv: Boolean(process.env.ANTHROPIC_API_KEY),
    hasMossModelAuthTokenEnv: Boolean(process.env.MOSS_MODEL_AUTH_TOKEN),
    hasApiKeyHelper: typeof settings.apiKeyHelper === 'string' && settings.apiKeyHelper.length > 0,
    apiKeySource: apiKeyInfo.source,
    hasApiKeyCandidate: Boolean(apiKeyInfo.key),
    authTokenSource: authTokenInfo.source,
    hasAuthTokenCandidate: authTokenInfo.hasToken,
    accountInfo: getAccountInformation(),
  }
}

/** `allow-all` is retained as a compatibility alias for older desktop callers. */
export type PermissionMode = ExternalPermissionMode | 'allow-all'

type DesktopTurnOptions = {
  precedingInputs?: { text: string; uuid: string }[]
  queuedHandoff?: { signal: AbortSignal; yieldModel: () => void }
  userMessageId?: string
  preparedTools?: string[]
  presentationTurn?: { id: string; sessionId: string; epoch?: string }
  taskInbox?: SessionTaskInbox
  notificationsOnly?: boolean
  projectAgreementContext?: string
}

export type DesktopPermissionDecision =
  | boolean
  | {
      behavior: 'allow'
      updatedInput?: Record<string, unknown>
      updatedPermissions?: PermissionUpdate[]
    }
  | { behavior: 'deny'; message?: string }

export type DesktopPermissionRequest = {
  suggestions?: PermissionUpdate[]
  blockedPath?: string
  toolUseId?: string
  agentId?: string
  agentType?: string
  readOnly?: boolean
}

async function defaultDesktopPermissionRequest(
  tool: string,
): Promise<DesktopPermissionDecision> {
  return {
    behavior: 'deny',
    message: `${tool || 'Tool'} requires desktop user interaction, but no permission handler was provided.`,
  }
}

export interface ClaudeSessionOptions {
  onMcpForm?: import('./services/mcp/desktopForm.js').DesktopMcpFormHandler
  onTranscriptSave?: SessionRuntime['onTranscriptSave']
  plainConversation?: boolean
  /** 工作目录 */
  cwd?: string
  /** Execution environment supplied by the session owner; defaults to desktop. */
  executionEnvironment?: SessionExecutionEnvironment
  desktopCronHostId?: string
  cron?: import('../shared/cron-provider.js').CronProvider
  unattended?: boolean
  /** Image model override; URL and credentials always come from the main session. */
  image?: ImageSettings
  /** 已配置的文本模型名称；未配置时拒绝创建会话。 */
  model?: string
  /** 用于检索、提取和摘要等轻量任务的模型名。 */
  fastModel?: string
  contextWindowLimit?: number
  declaredContextWindows?: Record<string, number>
  /** 覆盖默认 API base URL（仅应用于当前 embedded session） */
  url?: string
  /** 覆盖默认 API token（仅应用于当前 embedded session） */
  apiKey?: string
  /** Desktop-resolved WebSearch providers and native endpoint capability. */
  webSearch?: SessionWebSearchSettings
  /** 系统提示词（替代默认主身份） */
  customSystemPrompt?: string
  /** 系统提示词补充内容（追加到主系统提示词之后） */
  appendSystemPrompt?: string
  /** Additive host instructions that are not passed to subagents. */
  mainSessionSystemPrompt?: string
  /** The host implements result previews; CLI/headless callers leave this off. */
  desktopContextEnabled?: boolean
  suggestionsEnabled?: boolean
  presentationEnabled?: boolean
  /** 权限模式：与 Claude Code 的五档权限语义保持一致。 */
  permissionMode?: PermissionMode
  /** CLI 权限引擎最终返回 ask 时调用的桌面确认回调 */
  onPermissionRequest?: (
    tool: string,
    input: unknown,
    request: DesktopPermissionRequest,
  ) => Promise<DesktopPermissionDecision>
  /** Runs before permission rules for invariant validation. Returning deny always blocks the tool. */
  onToolUseValidation?: (
    tool: string,
    input: unknown,
  ) => Promise<DesktopPermissionDecision | null | undefined>
  /** 最大轮次 */
  maxTurns?: number
  /** 思考配置 */
  thinkingConfig?: ThinkingConfig
  /** Session reasoning effort; null follows the model default. */
  effort?: EffortLevel | null
  /** 是否启用 Coordinator 模式（多 worker 并行编排）*/
  coordinatorMode?: boolean
  /** App 事件回调，用于 MossTool 保存/打开 app */
  onAppEvent?: (event: MossAppEvent) => Promise<MossAppEventResult>
  /** 每次模型请求完成后的 token 用量事件。 */
  onUsage?: (event: ModelUsageEvent) => void
  /** Dynamically expose authenticated Moss Server Agent Mail operations. */
  agentMailEnabled?: boolean
  /** Tools contributed by enabled Apps. */
  worldRooms?: WorldRoomProvider
  projectMemory?: ProjectMemoryProvider
  projectResult?: ProjectResultProvider
  /** Host callback for the dedicated natural-language project creation session. */
  projectCreation?: ProjectCreationProvider
  /** Host callback for resource discovery/install in project creation sessions. */
  projectResources?: ProjectResourceProvider
  appTools?: AppToolContributionDescriptor[]
  serverAppFetch?: (name: string) => typeof fetch | undefined
  appToolPolicy?: AppToolPolicy
  /** Restrict Bash to commands accepted by the core read-only validator. */
  readOnlyBashOnly?: boolean
  /** 恢复后的 transcript session ID */
  sessionId?: string
  /** resume 后直接喂给 QueryEngine 的消息 */
  initialMessages?: Message[]
  /** transcript 所在项目目录；用于跨项目继续写回 */
  projectDir?: string | null
  /** 共享恢复核心产出的附加状态 */
  resumeState?: PreparedSessionResume
  /** Desktop-provided MCP servers. These come from ~/.moss/settings.json. */
  mcpServers?: Record<string, McpServerConfig>
  /** App resource roots granted to Read without adding writable working directories. */
  resourceReadDirs?: string[]
  /** Additional directories to load .moss/agents and .moss/skills from for this embedded session. */
  addDirs?: string[]
  /** Agent types disabled from the Desktop Agents manager. */
  disabledAgentTypes?: string[]
  /** Optional allowlist applied after all built-in, MCP, and App tools are assembled. */
  allowedTools?: string[] | null
  channelToolAllowlist?: string[]
  /** Desktop-managed writable workspaces, explicitly supplied by the session owner. */
  workspaceDirectories?: string[]
  /** Environment variables scoped to this embedded session and its subprocesses. */
  environment?: Record<string, string>
  /** Explicit task-list scope for file-backed task tools. */
  taskScope?: TaskScope
  shellTransport?: SessionRuntime['shellTransport']
  shellSessionId?: string
}

type ResolvedClaudeSessionOptions = {
  desktopContextEnabled: boolean
  suggestionsEnabled: boolean
  plainConversation: boolean
  runtime: SessionRuntime
  cwd: string
  model: string
  fastModel?: string
  url?: string
  apiKey?: string
  webSearch?: SessionWebSearchSettings
  customSystemPrompt?: string
  appendSystemPrompt: string
  mainSessionSystemPrompt: string
  permissionMode: PermissionMode
  onPermissionRequest: (
    tool: string,
    input: unknown,
    request: DesktopPermissionRequest,
  ) => Promise<DesktopPermissionDecision>
  onToolUseValidation?: (
    tool: string,
    input: unknown,
  ) => Promise<DesktopPermissionDecision | null | undefined>
  maxTurns: number
  thinkingConfig: ThinkingConfig
  effort?: EffortLevel | null
  coordinatorMode: boolean
  onAppEvent?: (event: MossAppEvent) => Promise<MossAppEventResult>
  agentMailEnabled: boolean
  worldRooms?: WorldRoomProvider
  projectMemory?: ProjectMemoryProvider
  projectResult?: ProjectResultProvider
  projectCreation?: ProjectCreationProvider
  projectResources?: ProjectResourceProvider
  appTools: AppToolContributionDescriptor[]
  readOnlyBashOnly: boolean
  sessionId?: string
  initialMessages?: Message[]
  projectDir?: string | null
  resumeState?: PreparedSessionResume
  mcpServers?: Record<string, McpServerConfig>
  resourceReadDirs: string[]
  addDirs: string[]
  disabledAgentTypes: string[]
  allowedTools: string[] | null
  workspaceDirectories: string[]
  environment: Record<string, string>
  taskScope: TaskScope
}

function addDynamicMcpScope(
  servers: Record<string, McpServerConfig> | undefined,
): Record<string, ScopedMcpServerConfig> {
  if (!servers) return {}
  const scoped: Record<string, ScopedMcpServerConfig> = {}
  for (const [name, config] of Object.entries(servers)) {
    scoped[name] = { ...config, scope: 'dynamic' } as ScopedMcpServerConfig
  }
  return scoped
}

function normalizeDesktopPermissionDecision(
  decision: DesktopPermissionDecision,
  fallbackInput: Record<string, unknown>,
): PermissionDecision {
  if (typeof decision === 'boolean') {
    return decision
      ? { behavior: 'allow' as const, updatedInput: fallbackInput }
      : {
          behavior: 'deny' as const,
          message: 'Denied by user',
          decisionReason: {
            type: 'other' as const,
            reason: 'desktop_permission_response',
          },
        }
  }

  if (decision && decision.behavior === 'allow') {
    return {
      behavior: 'allow' as const,
      updatedInput: decision.updatedInput ?? fallbackInput,
    }
  }

  return {
    behavior: 'deny' as const,
    message:
      decision && typeof decision.message === 'string'
        ? decision.message
        : 'Denied by user',
    decisionReason: {
      type: 'other' as const,
      reason: 'desktop_permission_response',
    },
  }
}

async function runDesktopPermissionRequestHooks(
  toolName: string,
  toolUseID: string,
  input: Record<string, unknown>,
  context: ToolUseContext,
  suggestions: PermissionUpdate[] | undefined,
): Promise<PermissionDecision | null> {
  const permissionMode = context.getAppState().toolPermissionContext.mode
  for await (const hookResult of executePermissionRequestHooks(
    toolName,
    toolUseID,
    input,
    context,
    permissionMode,
    suggestions,
    context.abortController.signal,
  )) {
    const hookDecision = hookResult.permissionRequestResult
    if (!hookDecision) continue

    if (hookDecision.behavior === 'allow') {
      const permissionUpdates = hookDecision.updatedPermissions ?? []
      if (permissionUpdates.length > 0) {
        persistPermissionUpdates(permissionUpdates)
        context.setAppState(prev => ({
          ...prev,
          toolPermissionContext: applyPermissionUpdates(
            prev.toolPermissionContext,
            permissionUpdates,
          ),
        }))
      }
      return {
        behavior: 'allow',
        updatedInput: hookDecision.updatedInput ?? input,
        userModified: false,
        decisionReason: {
          type: 'hook',
          hookName: 'PermissionRequest',
        },
      }
    }

    if (hookDecision.interrupt) context.abortController.abort()
    return {
      behavior: 'deny',
      message:
        hookDecision.message || 'Permission denied by PermissionRequest hook',
      decisionReason: {
        type: 'hook',
        hookName: 'PermissionRequest',
      },
    }
  }

  return null
}

function buildSessionApiOverrides(
  opts: Pick<
    ClaudeSessionOptions,
    'url' | 'apiKey' | 'model' | 'fastModel' | 'contextWindowLimit' | 'declaredContextWindows' | 'webSearch'
  >,
): SessionApiOverrides | undefined {
  const mossBaseUrl = normalizeMossBaseUrl(
    typeof opts.url === 'string' ? opts.url : undefined,
  )
  const mossAuthToken =
    typeof opts.apiKey === 'string' ? opts.apiKey.trim() || undefined : undefined
  const mossModel =
    typeof opts.model === 'string' ? opts.model.trim() || undefined : undefined
  const mossFastModel =
    typeof opts.fastModel === 'string'
      ? opts.fastModel.trim() || undefined
      : undefined

  if (
    !mossBaseUrl &&
    !mossAuthToken &&
    !mossModel &&
    !mossFastModel &&
    opts.contextWindowLimit === undefined &&
    !Object.keys(opts.declaredContextWindows ?? {}).length &&
    !opts.webSearch
  ) {
    return undefined
  }

  return {
    ...(mossBaseUrl ? { mossBaseUrl } : {}),
    ...(mossAuthToken ? { mossAuthToken } : {}),
    ...(mossModel ? { mossModel } : {}),
    ...(mossFastModel ? { mossFastModel } : {}),
    ...(opts.contextWindowLimit !== undefined ? { contextWindowLimit: opts.contextWindowLimit } : {}),
    ...(Object.keys(opts.declaredContextWindows ?? {}).length
      ? { declaredContextWindows: opts.declaredContextWindows } : {}),
    ...(opts.webSearch ? { webSearch: opts.webSearch } : {}),
  }
}

export async function probeWebSearchCapability(options: {
  model: string
  url?: string
  apiKey?: string
  timeoutMs?: number
}) {
  const overrides = buildSessionApiOverrides({
    model: options.model,
    url: options.url,
    apiKey: options.apiKey,
  })
  return runWithSessionApiOverrides(overrides, () => (
    probeNativeWebSearch(options.model, { timeoutMs: options.timeoutMs })
  ))
}

export async function probeModelConfiguration(options: {
  model: string
  url?: string
  apiKey?: string
  thinkingConfig?: ThinkingConfig
  timeoutMs?: number
}) {
  return runWithSessionApiOverrides(buildSessionApiOverrides(options), () => probeModelRequest(options))
}

async function resolveResumeSourceJsonlFile(
  sessionId: string | undefined,
  options: {
    sourceJsonlFile?: string
    cwdHint?: string
  } = {},
): Promise<string | undefined> {
  if (options.sourceJsonlFile) {
    return options.sourceJsonlFile
  }
  if (!sessionId) {
    return undefined
  }

  const cwdHint =
    typeof options.cwdHint === 'string' && options.cwdHint.trim().length > 0
      ? options.cwdHint.trim()
      : undefined

  const resolved =
    (cwdHint
      ? await resolveSessionFilePath(sessionId, cwdHint)
      : undefined) ?? (await resolveSessionFilePath(sessionId))

  return resolved?.filePath
}

export class ClaudeSession {
  readonly supportsQueuedHandoff = true
  readonly sessionId: string

  #engine: QueryEngine | null = null
  #store: ReturnType<typeof createStore> | null = null
  #teamInbox = new TeammateInbox()
  #unsubscribeCatalog?: () => void
  #pendingListeners: Array<() => void> = []
  #opts: ResolvedClaudeSessionOptions
  #queue: Array<() => void> = []
  #processing = false
  #activeControls = 0
  #disposed = false
  #mcpLifetime = { id: randomUUID(), controller: new AbortController(), revokedServers: new Set<string>() }
  #mcpDisposed: Promise<void> | null = null
  #forkContentReplacementsSeeded = false
  #abortController: AbortController | null = null
  #abortEpoch = 0
  // Session's git root (or cwd), resolved during engine bootstrap. Passed
  // into the per-send ALS context so getProjectRoot() resolves per-session.
  #projectRoot: string | undefined
  #storageActivated = false
  #sessionApiOverrides: SessionApiOverrides | undefined
  #workspaceRegistryIds: string[] = []
  #unregisterUsageListener: (() => void) | null = null

  get coordinatorMode(): boolean {
    return this.#opts.coordinatorMode
  }

  getModelContext() {
    const { model, url, apiKey } = this.#opts
    return resolveDesktopModelContext({
      model,
      url,
      apiKey,
      contextWindowLimit: this.#sessionApiOverrides?.contextWindowLimit,
      declaredContextWindows: this.#sessionApiOverrides?.declaredContextWindows,
    })
  }

  constructor(opts: ClaudeSessionOptions = {}) {
    this.sessionId = opts.sessionId ?? randomUUID()
    const model = opts.model?.trim()
    if (!model) {
      throw new Error('未配置文本模型，请先在设置中填写 models.text.model。')
    }
    this.#sessionApiOverrides = buildSessionApiOverrides({ ...opts, model })
    if (opts.onAppEvent) {
      // Register keyed by this session's id so concurrent sessions'
      // app events don't all route to the most recently created session.
      // Primary routing is per-engine via emitAppEvent; this is a fallback.
      setGlobalAppEventBridge(opts.onAppEvent, this.sessionId)
    }
    const cwd = opts.cwd ?? process.cwd()
    const taskScope = opts.taskScope ?? {
      kind: 'session' as const,
      sessionId: this.sessionId,
    }
    this.#workspaceRegistryIds = [
      this.sessionId,
      typeof taskScope.sessionId === 'string' ? taskScope.sessionId : '',
    ].filter((sessionId, index, values) =>
      Boolean(sessionId) && values.indexOf(sessionId) === index,
    )
    if (opts.onUsage) {
      const unregister = this.#workspaceRegistryIds.map(sessionId =>
        registerModelUsageEventListener(sessionId, opts.onUsage!),
      )
      this.#unregisterUsageListener = () => {
        for (const removeListener of unregister) removeListener()
      }
    }
    for (const sessionId of this.#workspaceRegistryIds) {
      registerSessionWorkspaceDirectories(
        sessionId,
        Array.isArray(opts.workspaceDirectories)
          ? opts.workspaceDirectories
          : [],
      )
    }
    this.#opts = {
      plainConversation: opts.plainConversation === true,
      runtime: {
        onTranscriptSave: opts.onTranscriptSave,
        getMcpFormContext: !opts.unattended && opts.onMcpForm ? () => {
          const signal = this.#abortController?.signal
          return signal && !signal.aborted ? { signal, respond: opts.onMcpForm! } : undefined
        } : undefined,
        executionEnvironment: opts.executionEnvironment ?? 'desktop',
        shellTransport: opts.shellTransport,
        shellSessionId: opts.shellSessionId,
        presentationEnabled: opts.presentationEnabled === true && Boolean(opts.onAppEvent),
        hookWakes: new HookWakeState(),
        mcpLifetime: { id: this.#mcpLifetime.id, signal: this.#mcpLifetime.controller.signal, revokedServers: this.#mcpLifetime.revokedServers },
        image: { model: opts.image?.model?.trim() || 'gpt-image-2' },
        modelConnection: { url: opts.url, apiKey: opts.apiKey },
        desktopCronHostId: opts.desktopCronHostId,
        cron: opts.cron,
        unattended: opts.unattended,
        serverAppFetch: opts.serverAppFetch,
        appToolPolicy: structuredClone(opts.appToolPolicy || { appIds: [], mcpServers: {} }),
        channelToolAllowlist: opts.channelToolAllowlist,
      },
      cwd,
      model,
      fastModel: opts.fastModel?.trim() || undefined,
      url: opts.url,
      apiKey: opts.apiKey,
      webSearch: opts.webSearch,
      customSystemPrompt: opts.customSystemPrompt,
      appendSystemPrompt: opts.appendSystemPrompt ?? '',
      mainSessionSystemPrompt: opts.mainSessionSystemPrompt ?? '',
      permissionMode: opts.permissionMode ?? 'allow-all',
      onPermissionRequest: opts.onPermissionRequest ?? defaultDesktopPermissionRequest,
      onToolUseValidation: opts.onToolUseValidation,
      maxTurns: opts.maxTurns ?? 100,
      thinkingConfig: opts.thinkingConfig ?? { type: 'auto' },
      effort: opts.effort,
      coordinatorMode: opts.coordinatorMode ?? false,
      onAppEvent: opts.onAppEvent,
      desktopContextEnabled: opts.desktopContextEnabled === true,
      suggestionsEnabled: opts.suggestionsEnabled === true,
      agentMailEnabled: opts.agentMailEnabled === true,
      projectMemory: opts.projectMemory,
      projectResult: opts.projectResult,
      projectCreation: opts.projectCreation,
      worldRooms: opts.worldRooms,
      projectResources: opts.projectResources,
      appTools: Array.isArray(opts.appTools) ? [...opts.appTools] : [],
      readOnlyBashOnly: opts.readOnlyBashOnly === true,
      sessionId: opts.sessionId,
      initialMessages: opts.initialMessages,
      // 始终显式解析 projectDir, 避免并发多会话时 getTranscriptPath()
      // 回退到全局 originalCwd 而把 transcript 写进其他会话的项目目录。
      projectDir: opts.projectDir ?? getProjectDir(cwd),
      resumeState: opts.resumeState,
      mcpServers: opts.mcpServers,
      resourceReadDirs: Array.isArray(opts.resourceReadDirs) ? opts.resourceReadDirs.filter(Boolean) : [],
      addDirs: Array.isArray(opts.addDirs) ? opts.addDirs.filter(Boolean) : [],
      disabledAgentTypes: Array.isArray(opts.disabledAgentTypes)
        ? [...new Set(opts.disabledAgentTypes.filter(Boolean))]
        : [],
      allowedTools: Array.isArray(opts.allowedTools)
        ? [...new Set(opts.allowedTools.map(String).map(value => value.trim()).filter(Boolean))]
        : null,
      workspaceDirectories: Array.isArray(opts.workspaceDirectories)
        ? opts.workspaceDirectories.filter(Boolean)
        : [],
      environment: { ...(opts.environment ?? {}) },
      taskScope,
    }
  }

  async #activateSessionStorage(): Promise<void> {
    // Per-instance latch: session storage (file pointer, metadata) is now
    // per-session inside Project, so activation is one-time setup for this
    // session — not a global "switch" that must re-run when another
    // concurrent session was activated in between.
    if (this.#storageActivated) {
      return
    }

    const { projectDir, resumeState, coordinatorMode } = this.#opts

    switchSession(asSessionId(this.sessionId), projectDir ?? null)

    await resetSessionFilePointer()
    clearSessionMetadata()

    if (!resumeState || !resumeState.forkSession) {
      exitRestoredWorktree()
    }

    if (resumeState) {
      restoreCostStateForSession(this.sessionId)
      restoreSessionMetadata(
        resumeState.forkSession
          ? { ...resumeState, worktreeSession: undefined }
          : resumeState,
      )

      if (resumeState.forkSession) {
        if (
          !this.#forkContentReplacementsSeeded &&
          resumeState.contentReplacements?.length
        ) {
          await recordContentReplacement(resumeState.contentReplacements)
          this.#forkContentReplacementsSeeded = true
        }
      } else {
        restoreWorktreeForResume(resumeState.worktreeSession)
        adoptResumedSessionFile()
      }

      void updateSessionName(resumeState.agentName)
    }

    saveMode(coordinatorMode ? 'coordinator' : 'normal')
    this.#storageActivated = true
  }

  /** 懒初始化：第一次 send() 时构建 QueryEngine */
  async #getEngine(): Promise<QueryEngine> {
    this.#mcpLifetime.controller.signal.throwIfAborted()
    if (this.#engine) {
      if (!this.#opts.plainConversation) this.#store?.setState(refreshSessionPermissions)
      return this.#engine
    }
    initLocalAgentRuntimeOnce()
    const engineStart = Date.now()
    logForDiagnosticsNoPII('info', 'local_agent_engine_init_started')

    const {
      model,
      customSystemPrompt,
      appendSystemPrompt,
      permissionMode,
      onPermissionRequest,
      maxTurns,
      thinkingConfig,
      onAppEvent,
      initialMessages: resumedMessages,
      resumeState,
    } = this.#opts
    // A worktree restored on resume must also shape engine bootstrap
    // (project-instruction discovery, SessionStart hooks, commands) — not just the
    // per-turn cwd context.
    const cwd =
      getWorktreeSessionForSessionId(this.sessionId)?.worktreePath ??
      this.#opts.cwd

    // 统一 Headless 初始化 (包含 Skills, Plugins, AGENTS.md, MCP)
    const bootstrapStart = Date.now()
    const dynamicMcpServers = addDynamicMcpScope(this.#opts.mcpServers)
    logForDiagnosticsNoPII('info', 'local_agent_engine_dynamic_mcp_loaded', {
      dynamic_mcp_server_count: Object.keys(dynamicMcpServers).length,
    })
    const plainConversation = this.#opts.plainConversation
    const bootstrapResult = plainConversation
      ? { projectRoot: cwd, initialMessages: [], agents: [], mcp: { clients: [], commands: [], tools: [] } }
      : await bootstrapHeadless(cwd, dynamicMcpServers, this.#opts.addDirs)
    this.#mcpLifetime.controller.signal.throwIfAborted()
    logForDiagnosticsNoPII('info', 'local_agent_engine_bootstrap_completed', {
      duration_ms: Date.now() - bootstrapStart,
      mcp_client_count: bootstrapResult.mcp.clients.length,
      mcp_tool_count: bootstrapResult.mcp.tools.length,
      mcp_command_count: bootstrapResult.mcp.commands.length,
      agent_count: bootstrapResult.agents.length,
      initial_message_count: bootstrapResult.initialMessages.length,
    })
    const { initialMessages: bootstrapMessages, mcp, agents: loadedAgents } =
      bootstrapResult
    const disabledAgentTypes = new Set(this.#opts.disabledAgentTypes)
    const customAgents = loadedAgents.filter(
      agent => !disabledAgentTypes.has(agent.agentType),
    )
    // send() already resolved #projectRoot from the session's base cwd;
    // keep it stable (project identity must not move to a worktree root).
    this.#projectRoot = this.#projectRoot ?? bootstrapResult.projectRoot

    // Use the same settings/rule loader as the CLI so user, project, and local
    // permission rules behave identically in embedded desktop sessions.
    const normalizedPermissionMode = permissionMode === 'allow-all'
      ? 'bypassPermissions'
      : permissionMode
    const permissionInit = plainConversation
      ? { toolPermissionContext: getDefaultAppState().toolPermissionContext, warnings: [] }
      : await initializeToolPermissionContext({
          allowedToolsCli: this.#opts.resourceReadDirs.map(directory => `Read(/${directory}/**)`),
          disallowedToolsCli: [],
          permissionMode: normalizedPermissionMode,
          // The desktop selector may switch into bypass mode later. Managed
          // settings can still make that mode unavailable in the returned context.
          allowDangerouslySkipPermissions: true,
          addDirs: this.#opts.addDirs,
          workspaceDirectories: this.#opts.workspaceDirectories,
        })
    const permissionContext = permissionInit.toolPermissionContext
    this.#mcpLifetime.controller.signal.throwIfAborted()
    for (const warning of permissionInit.warnings) {
      logForDiagnosticsNoPII('warn', 'local_agent_permission_init_warning', {
        warning,
      })
    }

    // 权限回调
    const canUseTool: CanUseToolFn = async (tool, input, ctx, msg, id, forceDecision) => {
      if (
        !this.#opts.coordinatorMode &&
        !isChatModeToolAllowed(tool.name)
      ) {
        return {
          behavior: 'deny',
          message: 'Chat 模式不能创建或控制 worker。请先切换到 Boss 模式。',
        }
      }
      if (
        this.#opts.readOnlyBashOnly &&
        tool.name === 'Bash' &&
        tool.isReadOnly(input) !== true
      ) {
        return {
          behavior: 'deny',
          message: '资料整理会话只允许运行只读命令；不能写文件、重定向输出、执行脚本或修改系统状态。',
        }
      }
      const validationDecision = await this.#opts.onToolUseValidation?.(tool.name, input)
      if (
        validationDecision &&
        typeof validationDecision !== 'boolean' &&
        validationDecision.behavior === 'deny'
      ) {
        return validationDecision
      }

      // Settings may have changed while the model was generating this tool call.
      ctx.setAppState(refreshSessionPermissions)

      // Honor the current permission context so managed settings can disable
      // desktop bypass mode. Tools that collect user input remain interactive.
      const activePermissionMode =
        ctx.getAppState().toolPermissionContext.mode === 'bypassPermissions'
          ? 'allow-all'
          : 'default'
      if (
        shouldBypassDesktopToolPermission(
          activePermissionMode,
          tool.requiresUserInteraction?.() === true,
        )
      ) {
        if (forceDecision?.behavior === 'deny') return forceDecision
        const rule = await checkRuleBasedPermissions(tool, input, ctx, {
          denyOnly: true,
        })
        if (rule?.behavior === 'deny') return rule
        return {
          behavior: 'allow',
          updatedInput: input,
          decisionReason: {
            type: 'mode',
            mode: 'bypassPermissions',
          },
        }
      }

      const permissionDecision =
        forceDecision ??
        (await hasPermissionsToUseTool(tool, input, ctx, msg, id))

      if (
        permissionDecision.behavior === 'allow' ||
        permissionDecision.behavior === 'deny'
      ) {
        return permissionDecision
      }

      const requestInput = permissionDecision.updatedInput ?? input
      const hookDecision = await runDesktopPermissionRequestHooks(
        tool.name,
        id,
        requestInput,
        ctx,
        permissionDecision.suggestions,
      )
      if (hookDecision) return hookDecision

      const reviewedPlan = tool.name === 'ExitPlanMode' ? getPlan(ctx.agentId) : null
      const displayedInput = reviewedPlan === null ? requestInput : { ...requestInput, plan: reviewedPlan }
      const decision = await onPermissionRequest(tool.name, displayedInput, {
        suggestions: permissionDecision.suggestions,
        blockedPath: permissionDecision.blockedPath,
        toolUseId: id,
        agentId: ctx.agentId ? String(ctx.agentId) : undefined,
        agentType: typeof ctx.agentType === 'string' ? ctx.agentType : undefined,
        readOnly: tool.isReadOnly(input),
      })

      if (
        decision &&
        typeof decision !== 'boolean' &&
        decision.behavior === 'allow' &&
        decision.updatedPermissions?.length
      ) {
        persistPermissionUpdates(decision.updatedPermissions)
        ctx.setAppState(prev => ({
          ...prev,
          toolPermissionContext: applyPermissionUpdates(
            prev.toolPermissionContext,
            decision.updatedPermissions!,
          ),
        }))
      }

      if (reviewedPlan !== null && decision && typeof decision !== 'boolean' && decision.behavior === 'allow') {
        if (getPlan(ctx.agentId) !== reviewedPlan) return { behavior: 'deny', message: '计划正文已更新，请重新提交评审。' }
        // The desktop displays a snapshot. Approving it does not edit the plan file.
        return normalizeDesktopPermissionDecision({ ...decision, updatedInput: requestInput }, requestInput)
      }
      return normalizeDesktopPermissionDecision(decision, requestInput)
    }

    // AppState store（每个 session 独立）
    const storeStart = Date.now()
    this.#store = createStore(
      {
        ...getDefaultAppState(),
        ...(this.#opts.effort !== undefined ? { effortValue: this.#opts.effort ?? undefined } : {}),
        mcp: {
          ...getDefaultAppState().mcp,
          clients: mcp.clients,
          commands: mcp.commands,
          tools: mcp.tools,
        },
        toolPermissionContext: permissionContext,
      },
      updateSessionRoots,
    )
    logForDiagnosticsNoPII('info', 'local_agent_engine_store_created', {
      duration_ms: Date.now() - storeStart,
    })
    const store = this.#store
    this.#unsubscribeCatalog?.()
    this.#unsubscribeCatalog = syncMcpToolCatalog(store.getState, store.setState)

    if (resumeState) {
      const resumeRestoreStart = Date.now()
      restoreSessionStateFromLog(resumeState, f => store.setState(f))
      logForDiagnosticsNoPII('info', 'local_agent_engine_resume_restored', {
        duration_ms: Date.now() - resumeRestoreStart,
      })
    }

    // Attach all pending listeners to the newly created store
    for (const listener of this.#pendingListeners) {
      store.subscribe(listener)
    }
    this.#pendingListeners = []

    // 工具列表
    const toolsStart = Date.now()
    const appTools = createAppContributionTools(this.#opts.appTools)
    if (this.#opts.runtime.channelToolAllowlist) this.#opts.runtime.channelAppTools = appTools
    const computeTools = () => runWithSessionIdContext(
      asSessionId(this.sessionId),
      this.#opts.projectDir,
      () => {
        const state = store.getState()
        const assembled = assembleToolPool(state.toolPermissionContext, state.mcp.tools)
        const modeTools = this.#opts.coordinatorMode
          ? assembled
          : applyChatToolFilter(assembled)
        const dynamicTools = [
          ...(this.#opts.desktopContextEnabled ? [OpenEditorsTool, TerminalCommandsTool] : []),
          ...(this.#opts.suggestionsEnabled ? [SuggestSessionTool] : []),
          ...(this.#opts.agentMailEnabled ? [MossMailTool] : []),
          ...(this.#opts.worldRooms ? createWorldRoomTools(this.#opts.worldRooms) : []),
          ...(this.#opts.projectMemory ? [createProjectMemoryTool(this.#opts.projectMemory)] : []),
          ...(this.#opts.projectResult ? [createProjectResultTool(this.#opts.projectResult)] : []),
          ...(this.#opts.projectCreation ? [createProjectCreationTool(this.#opts.projectCreation)] : []),
          ...(this.#opts.projectResources ? [createProjectResourceTool(this.#opts.projectResources)] : []),
          ...appTools,
        ]
        const merged = mergeAndFilterTools(dynamicTools, modeTools, state.toolPermissionContext.mode)
        const selectors = this.#opts.allowedTools
        if (selectors === null || selectors.includes('*')) return merged
        return merged.filter(tool => matchesToolSelector(tool, selectors))
      },
      this.#opts.taskScope,
      this.#opts.environment,
      this.#opts.runtime,
    )
    const tools = plainConversation ? [] : computeTools()
    logForDiagnosticsNoPII('info', 'local_agent_engine_tools_loaded', {
      duration_ms: Date.now() - toolsStart,
      tool_count: tools.length,
      mcp_tool_count: tools.filter(tool => tool.isMcp).length,
    })

    // 斜线命令（加载失败时降级为空列表）
    const commands: Awaited<ReturnType<typeof getCommands>> = []
    const commandsStart = Date.now()
    if (!plainConversation) {
      const refreshCommands = async () => {
        const next: typeof commands = await getCommands(cwd).catch(() => [])
        const names = new Set(next.map(command => command.name))
        for (const command of mcp.commands) {
          if (command.type !== 'prompt' || !command.isMcp || names.has(command.name)) continue
          names.add(command.name)
          next.push(command)
        }
        commands.splice(0, commands.length, ...next)
      }
      await refreshCommands()
      if (!this.#opts.runtime.appToolPolicy?.isolatedAppId) {
        try {
          watchProjectSkills(cwd, this.#mcpLifetime.controller.signal, refreshCommands)
        } catch {
          logForDiagnosticsNoPII('warn', 'local_agent_skill_watcher_failed')
        }
      }
    }
    this.#mcpLifetime.controller.signal.throwIfAborted()
    logForDiagnosticsNoPII('info', 'local_agent_engine_commands_loaded', {
      duration_ms: Date.now() - commandsStart,
      command_count: commands.length,
    })

    // 文件状态缓存（100MB 上限）
    const fileCache = extractReadFilesFromMessages(resumedMessages ?? [], cwd, 1000, {
      maxSizeBytes: 100 * 1024 * 1024,
      confirmedReadsOnly: true,
    })

    // Coordinator mode: use coordinator system prompt (replaces default)
    const coordinatorSystemPrompt = this.#opts.coordinatorMode
      ? getCoordinatorSystemPrompt()
      : undefined
    const effectiveCustomSystemPrompt = coordinatorSystemPrompt
      ? [
          coordinatorSystemPrompt,
          customSystemPrompt,
        ].filter((entry): entry is string => Boolean(entry?.trim())).join('\n\n')
      : customSystemPrompt

    const queryEngineStart = Date.now()
    this.#engine = new QueryEngine({
      plainConversation,
      cwd,
      tools,
      commands,
      mcpClients: mcp.clients,
      agents: customAgents,
      canUseTool,
      getAppState: () => store.getState(),
      setAppState: f => store.setState(f),
      readFileCache: fileCache,
      userSpecifiedModel: model,
      customSystemPrompt: effectiveCustomSystemPrompt,
      appendSystemPrompt: appendSystemPrompt || undefined,
      mainSessionSystemPrompt: [
        this.#opts.mainSessionSystemPrompt,
        'When background work belongs to a tracked task, link the returned execution ID with TaskUpdate.backgroundTaskId and keep the task in_progress. On a task notification, continue the original request using the result. For failures, inspect the output and retry when a corrective action is available within the user’s scope. Honor cancellations and report a blocker when another attempt would make no progress.',
        // Use the final tool pool, after host, mode and allowlist filtering.
        tools.some(tool => tool.name === 'moss_present') ? MOSS_PRESENTATION_PROMPT : '',
      ].filter(Boolean).join('\n\n') || undefined,
      thinkingConfig,
      maxTurns,
      // Desktop and server clients render thinking/text deltas as they arrive.
      includePartialMessages: true,
      initialMessages: resumedMessages ?? bootstrapMessages,
      emitAppEvent: onAppEvent ? event => {
        const turn = getSessionRuntimeContext()?.presentationTurn
        const scopedEvent = { ...event, hostPresentationScope: turn ? { turnId: turn.id, sessionId: turn.sessionId, epoch: turn.epoch } : undefined }
        return onAppEvent(scopedEvent)
      } : undefined,
      refreshTools: plainConversation ? undefined : computeTools,
    })
    logForDiagnosticsNoPII('info', 'local_agent_engine_query_engine_created', {
      duration_ms: Date.now() - queryEngineStart,
    })
    logForDiagnosticsNoPII('info', 'local_agent_engine_init_completed', {
      duration_ms: Date.now() - engineStart,
    })

    return this.#engine
  }

  /**
   * 发送消息，返回 AsyncGenerator，按顺序 yield 每条 SDKMessage。
   * 最后一条是 { type: 'result', ... }。
   *
   * @param text    用户消息文本，或 Anthropic content block 数组
   * @param signal  可选 AbortSignal
   */
  async *send(text: string | Array<{ type: string; [k: string]: unknown }>, signal?: AbortSignal, turnOptions?: DesktopTurnOptions): AsyncGenerator<SDKMessage> {
    if (this.#disposed) throw new Error('Session has been disposed')

    // 串行队列
    const abortEpoch = this.#abortEpoch
    const queueStart = Date.now()
    await new Promise<void>(resolve => {
      this.#queue.push(resolve)
      if (!this.#processing) this.#flush()
    })
    logForDiagnosticsNoPII('info', 'local_agent_send_queue_acquired', {
      duration_ms: Date.now() - queueStart,
    })
    const sendStart = Date.now()
    const hadEngineAtStart = this.#engine !== null
    headlessProfilerStartTurn()
    logForDiagnosticsNoPII('info', 'local_agent_send_started', {
      had_engine: hadEngineAtStart,
      coordinator_mode: this.#opts.coordinatorMode,
    })

    // Cancellation must cover queue acquisition and first-turn initialization,
    // before a QueryEngine exists. A later send starts with a fresh epoch.
    const internalAbort = new AbortController()
    this.#abortController = internalAbort
    const combinedSignal = signal
      ? AbortSignal.any([signal, internalAbort.signal])
      : internalAbort.signal
    const queuedHandoff = turnOptions?.queuedHandoff
    let modelWaiting = false
    const yieldIfWaiting = () => {
      if (modelWaiting && queuedHandoff?.signal.aborted) queuedHandoff.yieldModel()
    }
    queuedHandoff?.signal.addEventListener('abort', yieldIfWaiting, { once: true })
    const onModelWait = (waiting: boolean) => {
      modelWaiting = waiting
      yieldIfWaiting()
    }
    const interruptEngine = () => {
      if (combinedSignal.reason === 'send-queued-now') this.#engine?.interrupt(combinedSignal.reason)
      else this.#interruptEngine()
    }
    combinedSignal.addEventListener('abort', interruptEngine, { once: true })
    try {
      if (process.platform === 'win32') await ensureMdmSettingsLoaded()
      if (this.#disposed) throw new Error('Session has been disposed')
      if (abortEpoch !== this.#abortEpoch || combinedSignal.aborted) return
      initLocalAgentRuntimeOnce()

      const sessionId = asSessionId(this.sessionId)
      const projectDir = this.#opts.projectDir
      const inbox = turnOptions?.taskInbox
      const turnRuntime = { ...this.#opts.runtime, taskInbox: inbox, ...(turnOptions?.presentationTurn ? { presentationTurn: Object.freeze({ ...turnOptions.presentationTurn }) } : {}) }
      const runInSessionContext = <T>(fn: () => T): T =>
        runWithSessionIdContext(sessionId, projectDir, () =>
          runWithCoordinatorMode(this.#opts.coordinatorMode, fn),
          this.#opts.taskScope,
          this.#opts.environment,
          turnRuntime,
        )

      // Resolve the project root before entering the ALS wrappers so even
      // the first send's activation phase sees this session's root instead
      // of falling back to the process-global (last-bootstrapped) value.
      if (this.#projectRoot === undefined) {
        const projectRootStart = Date.now()
        const gitRoot = findGitRoot(this.#opts.cwd)
        this.#projectRoot = gitRoot || this.#opts.cwd
        logForDiagnosticsNoPII('info', 'local_agent_send_project_root_resolved', {
          duration_ms: Date.now() - projectRootStart,
          is_git_repo: gitRoot !== null,
        })
      }

      // Per-send ALS contexts are rebuilt from the session options, so a
      // worktree entered in a previous turn (EnterWorktreeTool) or restored
      // on resume must be re-applied from the session's worktree slot —
      // otherwise the in-context setCwd from those flows would evaporate
      // when the next context is created.
      const effectiveCwd = () =>
        getWorktreeSessionForSessionId(this.sessionId)?.worktreePath ??
        this.#opts.cwd

      const activateStorageStart = Date.now()
      await runWithSessionApiOverrides(this.#sessionApiOverrides, () =>
        runWithCwdOverride(
          effectiveCwd(),
          () => runInSessionContext(() => this.#activateSessionStorage()),
          {
            projectRoot: this.#projectRoot,
            additionalDirectories: this.#opts.addDirs,
          },
        ),
      )
      logForDiagnosticsNoPII('info', 'local_agent_send_storage_activated', {
        duration_ms: Date.now() - activateStorageStart,
      })
      if (combinedSignal.aborted) return

      // Re-evaluate after activation: resume may have just restored a
      // worktree into the slot, and the engine/turn contexts must run there.
      const getEngineStart = Date.now()
      const engine = await runWithSessionApiOverrides(this.#sessionApiOverrides, () =>
        runWithCwdOverride(
          effectiveCwd(),
          () => runInSessionContext(() => this.#getEngine()),
          {
            projectRoot: this.#projectRoot,
            additionalDirectories: this.#opts.addDirs,
          },
        ),
      )
      const sessionStore = this.#store
      this.#mcpLifetime.controller.signal.throwIfAborted()
      if (!sessionStore) {
        throw new Error('Session store was not initialized')
      }
      logForDiagnosticsNoPII('info', 'local_agent_send_engine_ready', {
        duration_ms: Date.now() - getEngineStart,
        reused_engine: hadEngineAtStart,
      })

      // Reset the engine's abort controller from any previous interrupt so
      // this turn can run cleanly, but never erase this turn's cancellation.
      if (combinedSignal.aborted) return
      engine.resetAbort()

      const prompt = typeof text === 'string' ? text : text as any
      const plainConversation = this.#opts.plainConversation
      const isCoordinator = this.#opts.coordinatorMode
      const waitSignal = combinedSignal
      let finalResult: SDKMessage | undefined

      const isCurrentSessionMainThreadCommand = (
        cmd: {
          agentId?: unknown
          mode: string
          sessionId?: SessionId
          value?: unknown
        },
      ) =>
        cmd.agentId === undefined &&
        (cmd.mode === 'task-notification' || cmd.mode === 'orphaned-permission') &&
        cmd.sessionId === sessionId

      const dequeueMainThreadTaskNotification = () =>
        isCoordinator
          ? dequeue(isCurrentSessionMainThreadCommand)
          : undefined

      const hasRunningBackgroundTasks = () => {
        const state = this.#store?.getState()
        if (!state) return false
        return Object.values(state.tasks).some(
          task =>
            task.type !== 'in_process_teammate' &&
            isCoordinator && (
              isBackgroundTask(task) ||
              (task.type === 'local_agent' && task.notificationPending && !task.notified)
            ),
        )
      }

      const hasRunningAgentTeamMembers = () => {
        if (!isAgentSwarmsEnabled()) return false
        const state = sessionStore.getState()
        if (!isTeamLead(state.teamContext)) return false
        const teamName = state.teamContext?.teamName
        return getRunningTasks(state).some(
          task =>
            task.type === 'in_process_teammate' &&
            task.identity.teamName === teamName &&
            task.identity.agentId !== state.teamContext?.leadAgentId,
        )
      }

      const pollAgentTeamInbox = async (): Promise<string | undefined> => {
        if (!isAgentSwarmsEnabled()) return undefined
        const state = sessionStore.getState()
        const teamContext = state.teamContext
        if (!teamContext || !isTeamLead(teamContext)) return undefined

        const { unread, markRead } = await this.#teamInbox.poll(
          TEAM_LEAD_NAME,
          teamContext.teamName,
        )
        if (unread.length === 0) return undefined

        await markRead()
        for (const message of unread) {
          const approval = isShutdownApproved(message.text)
          if (!approval?.from) continue
          const teammateId = Object.entries(teamContext.teammates).find(
            ([, teammate]) => teammate.name === approval.from,
          )?.[0]
          if (!teammateId) continue

          removeTeammateFromTeamFile(teamContext.teamName, {
            agentId: teammateId,
            name: approval.from,
          })
          await unassignTeammateTasks(
            teamContext.teamName,
            teammateId,
            approval.from,
            'shutdown',
          )
          sessionStore.setState(previous => {
            if (!previous.teamContext?.teammates) return previous
            const { [teammateId]: _removed, ...remainingTeammates } =
              previous.teamContext.teammates
            return {
              ...previous,
              teamContext: {
                ...previous.teamContext,
                teammates: remainingTeammates,
              },
            }
          })
        }

        return unread
          .map(message => {
            const color = message.color ? ` color="${message.color}"` : ''
            const summary = message.summary ? ` summary="${message.summary}"` : ''
            return `<${TEAMMATE_MESSAGE_TAG} teammate_id="${message.from}"${color}${summary}>\n${message.text}\n</${TEAMMATE_MESSAGE_TAG}>`
          })
          .join('\n\n')
      }

      // QueryEngine.submitMessage 是 AsyncGenerator
      yield* runWithSessionApiOverridesGenerator(this.#sessionApiOverrides, () =>
        runWithCwdOverrideGenerator(
          effectiveCwd(),
          () =>
            runWithSessionIdContextGenerator(
              sessionId,
              projectDir,
              () =>
                runWithCoordinatorModeGenerator(
                  this.#opts.coordinatorMode,
                  () => (async function* () {
                const runTurn = async function* (
                  turnPrompt:
                    | string
                    | Array<{ type: string; [k: string]: unknown }>,
                  mode: 'prompt' | 'task-notification' | 'orphaned-permission',
                  uuid?: string,
                  onInputRecorded?: () => void,
                ): AsyncGenerator<SDKMessage> {
                  engine.beginTurnInputs()
                  const iterator = engine.submitMessage(turnPrompt, {
                    uuid,
                    mode,
                    onInputRecorded,
                    onModelWait: queuedHandoff ? onModelWait : undefined,
                    queuedHandoffSignal: queuedHandoff?.signal,
                    precedingInputs: uuid && uuid === turnOptions?.userMessageId ? turnOptions.precedingInputs : undefined,
                    preparedTools: turnOptions?.preparedTools,
                    projectAgreementContext: turnOptions?.projectAgreementContext,
                  })

                  try {
                    while (true) {
                      const result = await iterator.next()
                      if (result.done) {
                        return
                      }
                      if (result.value.type === 'result') {
                        finalResult = result.value
                        continue
                      }
                      yield result.value
                    }
                  } finally {
                    if (typeof iterator.return === 'function') {
                      await iterator.return()
                    }
                  }
                }

                let nextTurn:
                  | {
                      value:
                        | string
                        | Array<{ type: string; [k: string]: unknown }>
                      mode:
                        | 'prompt'
                        | 'task-notification'
                        | 'orphaned-permission'
                      uuid?: string
                    }
                  | undefined = turnOptions?.notificationsOnly ? undefined : {
                  value: prompt,
                  mode: 'prompt',
                  // Use the host identity for both the live message and JSONL.
                  // Background notifications keep their own IDs below.
                  uuid: turnOptions?.userMessageId,
                }

                // Keep the foreground send alive for coordinator workers and
                // Agent Teams so their asynchronous results can drive follow-up turns.
                while (true) {
                  if (waitSignal?.aborted) {
                    break
                  }

                  if (nextTurn) {
                    yield* runTurn(nextTurn.value, nextTurn.mode, nextTurn.uuid)
                    nextTurn = undefined
                  }

                  // Both an idle wake and the coordinator's foreground loop use
                  // the same inbox. User turns stay free to finish in chat mode.
                  if (plainConversation || waitSignal.aborted) break
                  const receipt = (turnOptions?.notificationsOnly || isCoordinator) ? nextTaskNotification(inbox, engine.getMessages()) : undefined
                  if (receipt && inbox) {
                    let accepted = false
                    yield* runTurn(receipt.value, 'task-notification', receipt.uuid, () => {
                      acknowledgeTaskNotification(inbox, receipt)
                      accepted = true
                    })
                    if (!accepted || (turnOptions?.notificationsOnly && !isCoordinator)) break
                    continue
                  }

                  const queuedCmd = dequeueMainThreadTaskNotification()
                  if (queuedCmd) {
                    nextTurn = {
                      value: queuedCmd.value as
                        | string
                        | Array<{ type: string; [k: string]: unknown }>,
                      mode: queuedCmd.mode as
                        | 'task-notification'
                        | 'orphaned-permission',
                      uuid: queuedCmd.uuid,
                    }
                    continue
                  }

                  const teammateMessage = await pollAgentTeamInbox()
                  if (teammateMessage) {
                    nextTurn = {
                      value: teammateMessage,
                      mode: 'prompt',
                      uuid: randomUUID(),
                    }
                    continue
                  }

                  const hasTeamMembers = hasRunningAgentTeamMembers()
                  if (!hasRunningBackgroundTasks() && !hasTeamMembers) {
                    break
                  }

                  onModelWait(true)
                  await sleep(hasTeamMembers ? 250 : 100, waitSignal, { unref: true })
                  onModelWait(false)
                }

                if (finalResult) {
                  yield finalResult
                }
                  })(),
                ),
              this.#opts.taskScope,
              this.#opts.environment,
              turnRuntime,
            ),
          {
            projectRoot: this.#projectRoot,
            additionalDirectories: this.#opts.addDirs,
          },
        ),
      )
    } finally {
      queuedHandoff?.signal.removeEventListener('abort', yieldIfWaiting)
      this.#engine?.closeTurnInputs()
      combinedSignal.removeEventListener('abort', interruptEngine)
      logForDiagnosticsNoPII('info', 'local_agent_send_completed', {
        duration_ms: Date.now() - sendStart,
        reused_engine: hadEngineAtStart,
      })
      logHeadlessProfilerTurn()
      this.#processing = false
      this.#abortController = null
      this.#flush()
    }
  }

  steer(text: string, id: string, onState: Parameters<QueryEngine['steer']>[2]): boolean {
    if (this.#opts.plainConversation || this.#disposed || !this.#processing || this.#abortController?.signal.aborted) return false
    return this.#engine?.steer(text, id, onState) ?? false
  }

  async askSideQuestion(question: string, signal?: AbortSignal) {
    return this.#readContext(signal, (engine, controller) => engine.askSideQuestion(question, controller))
  }

  get recapCacheExpiresAt() {
    return this.#engine?.recapCacheExpiresAt ?? 0
  }

  async recap(signal?: AbortSignal, refresh = false) {
    return this.#readContext(signal, (engine, controller) => engine.recap(controller, refresh))
  }

  async #readContext<T>(signal: AbortSignal | undefined, query: (engine: QueryEngine, controller: AbortController) => Promise<T>) {
    if (this.#disposed) throw new Error('Session has been disposed')
    const controller = new AbortController()
    const combined = AbortSignal.any([this.#mcpLifetime.controller.signal, ...(signal ? [signal] : [])])
    const abort = () => controller.abort(combined.reason)
    if (combined.aborted) abort()
    else combined.addEventListener('abort', abort, { once: true })
    const cwd = getWorktreeSessionForSessionId(this.sessionId)?.worktreePath ?? this.#opts.cwd
    try {
      return await this.#withControl(async () => {
        const engine = await this.#initializeForControl()
        return runWithSessionApiOverrides(this.#sessionApiOverrides, () => runWithCwdOverride(cwd, () =>
          runWithSessionIdContext(asSessionId(this.sessionId), this.#opts.projectDir,
            () => runWithCoordinatorMode(false, () => query(engine, controller)),
            this.#opts.taskScope, this.#opts.environment, { ...this.#opts.runtime, unattended: false }),
          { projectRoot: this.#projectRoot, additionalDirectories: this.#opts.addDirs }))
      })
    } finally { combined.removeEventListener('abort', abort) }
  }

  async #initializeForControl(): Promise<QueryEngine> {
    if (process.platform === 'win32') await ensureMdmSettingsLoaded()
    if (this.#disposed) throw new Error('Session has been disposed')
    initLocalAgentRuntimeOnce()
    if (this.#projectRoot === undefined) {
      this.#projectRoot = findGitRoot(this.#opts.cwd) || this.#opts.cwd
    }

    const effectiveCwd =
      getWorktreeSessionForSessionId(this.sessionId)?.worktreePath ??
      this.#opts.cwd
    const sessionId = asSessionId(this.sessionId)
    const runInSessionContext = <T>(fn: () => T): T =>
      runWithSessionIdContext(
        sessionId,
        this.#opts.projectDir,
        () => runWithCoordinatorMode(this.#opts.coordinatorMode, fn),
        this.#opts.taskScope,
        this.#opts.environment,
        this.#opts.runtime,
      )

    return runWithSessionApiOverrides(this.#sessionApiOverrides, () =>
      runWithCwdOverride(
        effectiveCwd,
        async () => {
          await runInSessionContext(() => this.#activateSessionStorage())
          return runInSessionContext(() => this.#getEngine())
        },
        {
          projectRoot: this.#projectRoot,
          additionalDirectories: this.#opts.addDirs,
        },
      ),
    )
  }

  async executeAppAgent(params: Parameters<QueryEngine['executeAppAgent']>[0]) {
    return this.#withControl(async () => {
      const engine = await this.#initializeForControl()
      const cwd = getWorktreeSessionForSessionId(this.sessionId)?.worktreePath ?? this.#opts.cwd
      return runWithSessionApiOverrides(this.#sessionApiOverrides, () => runWithCwdOverride(cwd, () =>
        runWithSessionIdContext(asSessionId(this.sessionId), this.#opts.projectDir,
          () => runWithCoordinatorMode(this.#opts.coordinatorMode, () => engine.executeAppAgent(params)),
          this.#opts.taskScope, this.#opts.environment, this.#opts.runtime),
        { projectRoot: this.#projectRoot, additionalDirectories: this.#opts.addDirs }))
    })
  }

  /** Used by the global memory maintenance host, with a dedicated runtime. */
  async consolidateMemory(options: Parameters<QueryEngine['consolidateMemory']>[0]) {
    return this.#withControl(async () => {
      const engine = await this.#initializeForControl()
      options.signal?.throwIfAborted()
      return runWithSessionApiOverrides(this.#sessionApiOverrides, () =>
        runWithCwdOverride(this.#opts.cwd, () => runWithSessionIdContext(
          asSessionId(this.sessionId), this.#opts.projectDir,
          () => engine.consolidateMemory(options),
          this.#opts.taskScope, this.#opts.environment, this.#opts.runtime,
        ), { projectRoot: this.#projectRoot, additionalDirectories: this.#opts.addDirs }),
      )
    })
  }

  async #runFileHistoryControl<T>(operation: (
    state: FileHistoryState,
    update: (updater: (prev: FileHistoryState) => FileHistoryState) => void,
  ) => Promise<T>): Promise<T> {
    return this.#withControl(async () => {
      await this.#initializeForControl()
      const controlStore = this.#store
      if (!controlStore) throw new Error('Session store was not initialized')
      const effectiveCwd =
        getWorktreeSessionForSessionId(this.sessionId)?.worktreePath ??
        this.#opts.cwd
      return runWithSessionApiOverrides(this.#sessionApiOverrides, () =>
        runWithCwdOverride(
          effectiveCwd,
          () => runWithSessionIdContext(
            asSessionId(this.sessionId),
            this.#opts.projectDir,
            () => runWithCoordinatorMode(this.#opts.coordinatorMode, () =>
              operation(
                controlStore.getState().fileHistory,
                updater => controlStore.setState(previous => ({
                  ...previous,
                  fileHistory: updater(previous.fileHistory),
                })),
              ),
            ),
            this.#opts.taskScope,
            this.#opts.environment,
            this.#opts.runtime,
          ),
          {
            projectRoot: this.#projectRoot,
            additionalDirectories: this.#opts.addDirs,
          },
        ),
      )
    })
  }

  async previewFileRewind(userMessageId: string) {
    return this.#runFileHistoryControl(async state => {
      if (!this.#engine?.canRewindToUserMessage(userMessageId)) {
        return {
          canRewind: false as const,
          error: '没有找到这一轮对应的对话 checkpoint。',
        }
      }
      if (!fileHistoryCanRestore(state, userMessageId as UUID)) {
        return {
          canRewind: false as const,
          error: '没有找到这一轮对应的文件 checkpoint。',
        }
      }
      const stats = await fileHistoryGetDiffStats(
        state,
        userMessageId as UUID,
      )
      return {
        canRewind: true as const,
        filesChanged: stats?.filesChanged ?? [],
        insertions: stats?.insertions ?? 0,
        deletions: stats?.deletions ?? 0,
      }
    })
  }

  async rewindFiles(userMessageId: string, reportSkipped?: (count: number) => void) {
    return this.#runFileHistoryControl(async (state, update) => {
      if (!fileHistoryCanRestore(state, userMessageId as UUID)) {
        throw new Error('No file checkpoint found for this message')
      }
      return fileHistoryRewind(update, userMessageId as UUID, reportSkipped)
    })
  }

  async rewindConversation(userMessageId: string) {
    return this.#withControl(async () => {
      const engine = await this.#initializeForControl()
      return engine.rewindToUserMessage(userMessageId)
    })
  }

  async #withControl<T>(operation: () => Promise<T>): Promise<T> {
    this.#activeControls++
    try { return await operation() } finally { this.#activeControls-- }
  }

  async prepareForShutdown(): Promise<void> {
    this.#disposed = true
    this.abort()
    const deadline = Date.now() + 10_000
    while (this.#processing || this.#queue.length) {
      if (Date.now() >= deadline) throw new Error('会话仍有正在结束的请求，请重试退出。')
      await new Promise(resolve => setTimeout(resolve, 25))
    }
  }

  getIdleRetirementBlocker(): string | null {
    if (this.#processing || this.#queue.length || this.#activeControls) return 'request-running'
    const state = this.#store?.getState()
    if (state && getRunningTasks(state).length) return 'background-task'
    const mcp = getMcpLifetimeStats(this.#mcpLifetime.id)
    if (mcp.requests) return 'mcp-request'
    if (mcp.retainedState) return 'stateful-mcp'
    return null
  }

  async prepareForIdleDispose(): Promise<void> {
    if (this.getIdleRetirementBlocker()) throw new Error('Session still owns active work or MCP state')
    if (this.#storageActivated) await runWithSessionIdContext(asSessionId(this.sessionId), this.#opts.projectDir,
      () => flushSessionStorage(), this.#opts.taskScope, this.#opts.environment, this.#opts.runtime)
  }

  setMcpIdleTimeout(ms: number) {
    for (const owner of Object.values(this.#opts.runtime.appToolPolicy?.mcpServers || {})) {
      if (owner.mcpIdleTimeoutMs) owner.mcpIdleTimeoutMs = ms
    }
    updateMcpLifetimeIdle(this.#mcpLifetime.id, ms)
  }

  #flush() {
    if (this.#queue.length === 0) return
    this.#processing = true
    this.#queue.shift()!()
  }

  /** Stop and archive the Agent Team owned by this embedded session. */
  async shutdownAgentTeam(): Promise<void> {
    const store = this.#store
    const teamName = store?.getState().teamContext?.teamName
    if (!store || !teamName) return

    const state = store.getState()
    for (const [taskId, task] of Object.entries(state.tasks)) {
      if (task.type === 'in_process_teammate' && task.status === 'running') {
        killInProcessTeammate(taskId, update => store.setState(update))
      }
    }

    await killOrphanedTeammatePanes(teamName)
    await cleanupTeamDirectories(teamName, { reason: 'interrupted' })
    unregisterTeamForSessionCleanup(teamName)
    store.setState(previous => ({
      ...previous,
      teamContext: undefined,
      inbox: { messages: [] },
    }))
  }

  /** Revoke removed/disabled App MCP transports immediately, including a busy runtime. */
  reconcileAppMcpServers(allowedNames: readonly string[]) {
    const allowed = new Set(allowedNames)
    const owners = this.#opts.runtime.appToolPolicy?.mcpServers
    const removed = Object.keys(this.#opts.mcpServers || {}).filter(
      name => owners && Object.hasOwn(owners, name) && !allowed.has(name),
    )
    for (const name of removed) this.#mcpLifetime.revokedServers.add(name)
    return releaseMcpServers(this.#mcpLifetime.id, removed)
  }

  /** 销毁 session，释放资源（后续 send() 会抛错） */
  dispose() {
    this.#unsubscribeCatalog?.()
    this.#unsubscribeCatalog = undefined
    if (this.#mcpDisposed) return this.#mcpDisposed
    this.#disposed = true
    this.abort()
    this.#mcpLifetime.controller.abort(new DOMException('Session disposed', 'AbortError'))
    this.#mcpDisposed = releaseMcpLifetime(this.#mcpLifetime.id)
    this.#engine = null
    this.#pendingListeners = []
    if (this.#opts.onAppEvent) {
      unregisterAppEventBridge(this.sessionId, this.#opts.onAppEvent)
    }
    this.#unregisterUsageListener?.()
    this.#unregisterUsageListener = null
    // Drop per-session state so long-lived desktop processes don't
    // accumulate records for disposed sessions.
    discardSessionStorageRecord(this.sessionId)
    discardExtractMemoriesSessionState(this.sessionId)
    discardMicrocompactSessionState(this.sessionId)
    discardSessionCostState(this.sessionId)
    discardSessionRegisteredHooks(this.sessionId)
    discardSessionSystemPromptSectionCache(this.sessionId)
    discardSessionSettingsCache(this.sessionId)
    discardSessionHooksConfigSnapshot(this.sessionId)
    discardSessionFileChangedWatcher(this.sessionId)
    discardSessionEnvCache(this.sessionId)
    for (const sessionId of this.#workspaceRegistryIds) {
      discardSessionWorkspaceDirectories(sessionId)
    }
    this.#workspaceRegistryIds = []
    void discardSessionLspServerManager(this.sessionId)
    discardWorktreeSessionState(this.sessionId)
    discardSessionTaskScope(this.sessionId)
    this.#storageActivated = false
    return this.#mcpDisposed
  }

  /** 中止正在进行的请求 */
  #interruptEngine() {
    this.#engine?.interrupt()
    const store = this.#store
    if (this.#opts.coordinatorMode && store) {
      killAllRunningAgentTasks(store.getState().tasks, update => store.setState(update))
    }
  }

  abort() {
    this.#abortEpoch++
    if (this.#abortController) {
      this.#abortController.abort()
      this.#abortController = null
    }
    this.#interruptEngine()
    const store = this.#store
    if (store) runWithSessionIdContext(asSessionId(this.sessionId), this.#opts.projectDir,
      () => killHandedOffShells(store.getState(), update => store.setState(update)),
      this.#opts.taskScope, this.#opts.environment, this.#opts.runtime)
  }

  /** Host-only normal completion; does not create a user-interruption record. */
  completeTurn() {
    this.#engine?.requestCompletion()
  }

  /** 订阅 app state 变化（用于通知前端新 teammate task 等） */
  subscribe(listener: () => void): () => void {
    if (this.#store) {
      return this.#store.subscribe(listener)
    }
    // Store not ready yet - queue the listener to be attached when store is created
    this.#pendingListeners.push(listener)
    return () => {
      const idx = this.#pendingListeners.indexOf(listener)
      if (idx !== -1) this.#pendingListeners.splice(idx, 1)
    }
  }

  /** 获取当前 app state */
  getAppState() {
    return this.#store?.getState() ?? null
  }

  getEffort() {
    return getSessionEffortConfiguration(this.#opts.model, this.#store
      ? this.#store.getState().effortValue
      : this.#opts.effort ?? undefined)
  }

  setEffort(value: EffortLevel | null) {
    if (this.#disposed) throw new Error('Session has been disposed')
    if (value !== null && (typeof value !== 'string' || !isEffortLevel(value))) {
      throw new Error('Invalid reasoning effort')
    }
    if (value !== null && this.getEffort().levels.length === 0) {
      throw new Error('当前模型不支持设置推理强度。')
    }
    this.#opts.effort = value
    this.#store?.setState(previous => ({ ...previous, effortValue: value ?? undefined }))
    return this.getEffort()
  }

  /** Stop one background task through the same task registry used by TaskStop. */
  async stopTask(taskId: string): Promise<void> {
    if (!this.#store) throw new Error('Session runtime is not ready')
    const effectiveCwd =
      getWorktreeSessionForSessionId(this.sessionId)?.worktreePath ??
      this.#opts.cwd
    await runWithSessionApiOverrides(this.#sessionApiOverrides, () =>
      runWithCwdOverride(
        effectiveCwd,
        () =>
          runWithSessionIdContext(
            asSessionId(this.sessionId),
            this.#opts.projectDir,
            () =>
              runWithCoordinatorMode(this.#opts.coordinatorMode, () =>
                stopBackgroundTask(taskId, {
                  getAppState: () => this.#store!.getState(),
                  setAppState: update => this.#store!.setState(update),
                }),
              ),
            this.#opts.taskScope,
            this.#opts.environment,
            this.#opts.runtime,
          ),
        {
          projectRoot: this.#projectRoot,
          additionalDirectories: this.#opts.addDirs,
        },
      ),
    )
  }

  /** 切换当前会话的权限模式；尚未启动的会话会在首次 send 时应用。 */
  setPermissionMode(mode: PermissionMode): void {
    const normalizedMode = mode === 'allow-all' ? 'bypassPermissions' : mode
    if (!(EXTERNAL_PERMISSION_MODES as readonly string[]).includes(normalizedMode)) {
      throw new Error(`Unsupported permission mode: ${String(mode)}`)
    }

    if (!this.#store) {
      this.#opts.permissionMode = normalizedMode
      return
    }

    const current = this.#store.getState().toolPermissionContext
    if (normalizedMode === 'bypassPermissions' && !current.isBypassPermissionsModeAvailable) {
      throw new Error('Bypass permissions mode is disabled by managed settings.')
    }
    this.#opts.permissionMode = normalizedMode
    const transitioned = transitionPermissionMode(current.mode, normalizedMode, current)
    this.#store.setState(previous => ({
      ...previous,
      toolPermissionContext: {
        ...transitioned,
        mode: normalizedMode,
      },
    }))
  }

  getTaskListId() {
    return getTaskListIdForSession(this.sessionId, this.#opts.taskScope)
  }
}

export interface ResumeClaudeSessionResult {
  session: ClaudeSession
  messages: Message[]
  metadata: {
    incompleteHistory?: boolean
    sessionId: string
    sourceSessionId: string
    customTitle?: string
    projectDir: string | null
    cwd: string | null
    fullPath?: string
    mode?: 'coordinator' | 'normal'
  }
}

export interface ClaudeSessionSnapshot {
  messages: Message[]
  metadata: {
    incompleteHistory?: boolean
    sessionId: string
    sourceSessionId: string
    customTitle?: string
    projectDir: string | null
    cwd: string | null
    fullPath?: string
    mode?: 'coordinator' | 'normal'
  }
}

export async function loadClaudeSessionSnapshot(
  sessionId: string | undefined,
  options: {
    sourceJsonlFile?: string
    cwdHint?: string
  } = {},
): Promise<ClaudeSessionSnapshot | null> {
  const sourceJsonlFile = await resolveResumeSourceJsonlFile(sessionId, options)
  const prepared = await prepareSessionResume(sessionId, {
    sourceJsonlFile,
  })
  if (!prepared) {
    return null
  }

  return {
    messages: prepared.messages,
    metadata: {
      sessionId: prepared.sessionId,
      sourceSessionId: prepared.sourceSessionId,
      incompleteHistory: prepared.incompleteHistory,
      customTitle: prepared.customTitle,
      projectDir: prepared.projectDir,
      cwd: prepared.cwd,
      fullPath: prepared.fullPath,
      mode: prepared.mode,
    },
  }
}

export async function resumeClaudeSession(
  sessionId: string,
  options: Omit<ClaudeSessionOptions, 'sessionId' | 'initialMessages' | 'projectDir'> & {
    forkSession?: boolean
    sourceJsonlFile?: string
  } = {},
): Promise<ResumeClaudeSessionResult | null> {
  const { forkSession, sourceJsonlFile, ...sessionOptions } = options
  const resolvedSourceJsonlFile = await resolveResumeSourceJsonlFile(sessionId, {
    sourceJsonlFile,
    cwdHint: sessionOptions.cwd,
  })
  const prepared = await prepareSessionResume(sessionId, {
    forkSession,
    sourceJsonlFile: resolvedSourceJsonlFile,
  })
  if (!prepared) {
    return null
  }

  const effectiveCwd = sessionOptions.cwd ?? prepared.cwd
  const session = new ClaudeSession({
    ...sessionOptions,
    cwd: effectiveCwd,
    // The desktop's persisted Chat/Boss selection is authoritative. Fall back
    // to the transcript mode only for callers that did not provide one.
    coordinatorMode: sessionOptions.coordinatorMode
      ?? (prepared.mode ? prepared.mode === 'coordinator' : false),
    sessionId: prepared.sessionId,
    initialMessages: prepared.messages,
    projectDir: prepared.projectDir,
    resumeState: prepared,
  })

  return {
    session,
    messages: prepared.messages,
    metadata: {
      sessionId: prepared.sessionId,
      sourceSessionId: prepared.sourceSessionId,
      incompleteHistory: prepared.incompleteHistory,
      customTitle: prepared.customTitle,
      projectDir: prepared.projectDir,
      cwd: effectiveCwd ?? null,
      fullPath: prepared.fullPath,
      mode: prepared.mode,
    },
  }
}
