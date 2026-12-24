import type { TypedHostRequests, TypedHostSubscriptions } from './host/types.mjs'
import type * as GeneratedHost from '../../host-contracts/src/generated.mjs'
export type AppBackendLifecycle = 'on-demand' | 'persistent'
export type AppOwnerScope = 'host' | 'org' | 'user'
export interface AppOwner {
  scope: AppOwnerScope
  orgId: string | null
  userId: string | null
  key: string
}
export type AppBackendProtocol = string

export interface AgentSessionSummary {
  id: string
  title: string
  preview?: string
  updatedAt: number
  busy: boolean
  projectName?: string | null
  originChannel?: string
}

export interface AgentAttachment {
  type: 'file' | 'image'
  name?: string
  mimeType?: string
  data?: string
  path?: string
}

export type AccountPermission = 'account:identity:read' | 'account:directory:read'
export type AccountHostMethod = 'identity.current' | 'directory.list' | 'directory.search'
export type AccountBackendEvent = 'directory.changed' | 'directory.user-changed'
export interface AccountBackendEventMap {
  'directory.changed': { revision?: string }
  'directory.user-changed': { user: AccountDirectoryUser }
}

export interface AccountDirectoryInput {
  departmentId?: string
  cursor?: string
  limit?: number
}

export interface AccountDirectoryUser {
  id: string
  name: string
  email?: string | null
  departmentId?: string | null
  status?: string
}

export interface AccountDirectoryDepartment {
  id: string
  name: string
  parentId?: string | null
  userCount?: number
}

export interface AccountHostRequestMap {
  'identity.current': Record<string, never>
  'directory.list': AccountDirectoryInput
  'directory.search': Omit<AccountDirectoryInput, 'cursor'> & { query: string }
}

export interface AccountHostResultMap {
  'identity.current': {
    user: AccountDirectoryUser | null
    organization?: { id: string; name: string } | null
    scopes?: string[]
  }
  'directory.list': {
    users: AccountDirectoryUser[]
    departments: AccountDirectoryDepartment[]
    nextCursor?: string | null
    revision?: string
  }
  'directory.search': AccountHostResultMap['directory.list']
}

export interface AppAccountApi {
  request<Method extends AccountHostMethod>(
    method: Method,
    input?: AccountHostRequestMap[Method],
    options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<AccountHostResultMap[Method]>
  on<Event extends AccountBackendEvent>(
    name: Event,
    handler: (data: AccountBackendEventMap[Event], context: HostEventContext) => unknown | Promise<unknown>,
  ): () => void
}

export type AgentPermission =
  | 'agent:catalog:read'
  | 'agent:bindings:read'
  | 'agent:bindings:write'
  | 'agent:sessions:read'
  | 'agent:sessions:write'
  | 'agent:turns:read'
  | 'agent:turns:write'
  | 'agent:permissions:bypass'

export type AgentReplyMode = 'human_only' | 'ai_auto' | 'ai_draft_review' | 'mention_only' | 'inherit'
export type AgentSessionMode = 'fixed' | 'rotating' | 'new_each_turn'
export type AgentPermissionMode = 'bypassPermissions' | 'default' | 'acceptEdits' | 'dontAsk'
export type AgentCatalogKind = 'agents' | 'tools' | 'skills' | 'connectors'
export type AgentHostMethod =
  | 'catalog.list'
  | 'binding.get'
  | 'binding.update'
  | 'binding.reset'
  | 'session.list'
  | 'session.current'
  | 'session.create'
  | 'session.select'
  | 'session.abort'
  | 'context.observe'
  | 'turn.start'
  | 'turn.list'
  | 'turn.get'
  | 'turn.abort'
  | 'turn.reply'
  | 'turn.review'
  | 'turn.delivery.ack'
export type AgentBackendEvent =
  | 'binding.changed'
  | 'turn.accepted'
  | 'turn.progress'
  | 'turn.review_requested'
  | 'turn.completed'
  | 'turn.failed'

export interface AgentBindingResources {
  tools: string[] | null
  skills: string[] | null
  connectors: string[] | null
}

export interface AgentBindingPolicy {
  /** App-owned context excludes inherited plugins, skills, memory and prompts. */
  contextScope?: 'default' | 'app'
  inheritDefault?: boolean
  replyMode: AgentReplyMode
  agentId: string | null
  permissionMode: AgentPermissionMode
  resources: AgentBindingResources
  session: {
    mode: AgentSessionMode
    rotateAfterTurns: number
    /** Reply style for an App-scoped session. An empty string clears the preference. */
    responseStyle?: string
  }
  proactive: { enabled: boolean; maxConsecutiveReplies: number; cooldownMs: number }
}

export interface AgentBindingPatch {
  contextScope?: 'default' | 'app'
  inheritDefault?: boolean
  replyMode?: AgentReplyMode
  agentId?: string | null
  permissionMode?: AgentPermissionMode | null
  resources?: Partial<AgentBindingResources> | null
  session?: Partial<AgentBindingPolicy['session']> | null
  proactive?: Partial<AgentBindingPolicy['proactive']> | null
}

export interface AgentBindingRecord {
  appId: string
  instanceId: string
  externalConversationId: string
  externalMemberId: string | null
  policy: AgentBindingPatch
  revision: number
  createdAt: number
  updatedAt: number
}

export interface AgentEffectiveBinding extends AgentBindingPolicy {
  appId: string
  instanceId: string
  externalConversationId: string
  externalMemberId: string | null
  revision: number
  sourceRevisions: { instance: number; conversation: number; instanceMember: number; member: number }
  inherited?: boolean
}

export interface AgentHostRequestMap {
  'catalog.list': { kinds?: AgentCatalogKind[]; contextScope?: 'default' | 'app' }
  'binding.get': { externalConversationId: string; externalMemberId?: string; defaultConversationId?: string }
  'binding.update': {
    externalConversationId: string
    externalMemberId?: string
    defaultConversationId?: string
    expectedRevision?: number
    patch: AgentBindingPatch
  }
  'binding.reset': {
    externalConversationId: string
    externalMemberId?: string
    defaultConversationId?: string
    expectedRevision?: number
  }
  'session.list': {
    externalUserId: string
    externalConversationId?: string
    externalEventId?: string
    category?: string
    page?: number
    pageSize?: number
    query?: string
  }
  'session.current': {
    externalUserId: string
    externalConversationId?: string
    externalEventId?: string
  }
  'session.create': {
    externalUserId: string
    externalConversationId?: string
    externalEventId: string
    title?: string
  }
  'session.select': {
    externalUserId: string
    externalConversationId?: string
    externalEventId: string
    sessionId: string
  }
  'session.abort': {
    externalUserId: string
    externalConversationId?: string
    externalEventId: string
  }
  'context.observe': {
    externalUserId: string
    externalConversationId: string
    externalEventId: string
    text: string
  }
  'turn.start': {
    externalUserId: string
    externalConversationId: string
    externalEventId: string
    defaultConversationId?: string
    text?: string
    attachments?: AgentAttachment[]
    mentioned?: boolean
    source?: 'human' | 'agent' | 'system'
    hop?: number
    progress?: { thinking?: boolean; tools?: boolean }
    toolAllowlist?: string[]
  }
  'turn.list': {
    externalConversationId?: string
    statuses?: Array<'received' | 'human' | 'queued' | 'running' | 'awaiting_review' | 'completed' | 'rejected' | 'failed' | 'cancelled'>
    limit?: number
  }
  'turn.get': { turnId: string }
  'turn.abort': { turnId: string }
  'turn.reply': { turnId: string; action: 'send' | 'dismiss'; text?: string }
  'turn.review': { turnId: string; action: 'approve' | 'reject'; text?: string }
  'turn.delivery.ack': { turnId: string; externalConversationId: string; ok: boolean; externalMessageId?: string; error?: string }
}

export interface AgentHostResultMap {
  'catalog.list': { agents?: unknown[]; tools?: unknown[]; skills?: unknown[]; connectors?: unknown[] }
  'binding.get': { binding: AgentBindingRecord | null; effective: AgentEffectiveBinding }
  'binding.update': { binding: AgentBindingRecord; effective: AgentEffectiveBinding }
  'binding.reset': { reset: boolean; binding: null; effective: AgentEffectiveBinding }
  'session.list': {
    sessions: AgentSessionSummary[]
    currentSession: AgentSessionSummary | null
    page: number
    pageSize: number
    total: number
    hasPrevious: boolean
    hasNext: boolean
  }
  'session.current': { session: AgentSessionSummary | null }
  'session.create': { session: AgentSessionSummary }
  'session.select': { session: AgentSessionSummary }
  'session.abort': { cancelled: number; session: AgentSessionSummary }
  'context.observe': { observed: boolean; duplicate: boolean }
  'turn.start': Record<string, unknown>
  'turn.list': { turns: Array<Record<string, unknown>> }
  'turn.get': { turn: Record<string, unknown> | null }
  'turn.abort': { turn: Record<string, unknown>; aborted: boolean }
  'turn.reply': { turn: Record<string, unknown> }
  'turn.review': { turn: Record<string, unknown> }
  'turn.delivery.ack': { acknowledged: boolean; turnId: string; status: string }
}

export type AgentTurnProgressEvent = {
  turnId: string
  externalConversationId: string
  externalEventId: string
  sessionId?: string
  status?: string
} & (
  | { kind: 'thinking' }
  | { kind: 'tool'; phase: 'started' | 'completed' | 'failed'; toolName: string }
)

export interface AppAgentApi {
  request<Method extends AgentHostMethod>(
    method: Method,
    input: AgentHostRequestMap[Method],
    options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<AgentHostResultMap[Method]>
  on(
    name: 'turn.progress',
    handler: (data: AgentTurnProgressEvent, context: HostEventContext) => unknown | Promise<unknown>,
  ): () => void
  on(
    name: AgentBackendEvent,
    handler: (data: Record<string, unknown>, context: HostEventContext) => unknown | Promise<unknown>,
  ): () => void
}

export type PlatformPermission = 'platform:files' | 'platform:screen-capture' | 'platform:external-links' | 'platform:media'
export type PlatformHostMethod =
  | 'file.pick'
  | 'file.materialize'
  | 'file.thumbnail'
  | 'file.download'
  | 'screen.capture'
  | 'shell.open-external'

export interface PlatformFile {
  name: string
  path: string
  size: number
  mediaUrl: string
}

export type PlatformHostRequestMap = GeneratedHost.PlatformHostInputMap

export type PlatformHostResultMap = GeneratedHost.PlatformHostOutputMap

export interface AppPlatformApi {
  request<Method extends PlatformHostMethod>(
    method: Method,
    input: PlatformHostRequestMap[Method],
    options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<PlatformHostResultMap[Method]>
}

export type OpenIMPermission = 'openim:client'
export type OpenIMHostMethod =
  | 'session.issue'
  | 'directory.list'
  | 'conversation.direct.prepare'
  | 'conversation.group.prepare'

export interface OpenIMHostRequestMap {
  'session.issue': { platformId: number }
  'directory.list': { cursor?: string; limit?: number }
  'conversation.direct.prepare': { userId: string }
  'conversation.group.prepare': { userIds: string[] }
}

export interface OpenIMHostResultMap {
  'session.issue': { available: true; userID: string; imToken: string; expiresIn: number; apiAddr: string; wsAddr: string; rtcEnabled: boolean; capabilities: { createGroup: boolean }; user: { id: string; name: string; email?: string | null; orgId: string } }
  'directory.list': { departments: Array<AccountDirectoryDepartment & { userCount: number }>; users: Array<AccountDirectoryUser & { openimUserID: string }>; nextCursor?: string | null; revision?: string }
  'conversation.direct.prepare': { userID: string; name: string; email?: string | null }
  'conversation.group.prepare': { groupID: string; memberUserIDs: string[] }
}

export interface AppHostApi extends TypedHostRequests {
  subscribe?: TypedHostSubscriptions<HostEventContext>['subscribe']
  on<Result = unknown>(
    protocol: AppBackendProtocol,
    name: string,
    handler: (data: Record<string, unknown>, context: HostEventContext) => Result | Promise<Result>,
  ): () => void
}

export interface HostEventContext extends AppBackendContext {
  host: AppHostApi & TypedHostSubscriptions<HostEventContext>
  signal: AbortSignal
  eventId: string
  name: string
  protocol: AppBackendProtocol
}

export interface AppActionManifest {
  name: string
  inputSchema?: string
  outputSchema?: string
  timeoutMs?: number
}

export const APP_CAPABILITIES_PROTOCOL: 'moss.app-capabilities/v1'
export interface AppCapabilityProvider {
  appId: string
  appName: string
  instanceId: string
  instanceName: string
  protocol: string
  status: 'available' | 'disabled' | 'instance_disabled' | 'permission_denied' | 'configuration_required' | 'backend_unavailable' | 'crash_loop'
  methods: string[]
  providerRef: string | null
}
export interface AppToolDescriptor {
  appId: string
  appName: string
  instanceId: string
  instanceName: string
  source: 'contribution' | 'mcp'
  serviceId: string | null
  serviceName: string | null
  name: string
  description: string
  /** MCP tools have no trustworthy effect declaration; treat unknown as possibly modifying data. */
  effect: 'read' | 'write' | 'destructive' | 'unknown'
  inputSchema: Record<string, unknown>
  toolRef: string
}
export interface AppCapabilitiesHostRequestMap {
  'providers.list': { protocol?: string }
  'provider.invoke': { providerRef: string; method: string; input?: Record<string, unknown> }
  'resource.read': { resourceRef: string; offset: number; limit: number }
  'tools.list': { appId: string; instanceId?: string; serviceId?: string; offset?: number; limit?: number }
  'tool.invoke': { toolRef: string; arguments?: Record<string, unknown> }
}
export interface AppCapabilitiesHostResultMap {
  'providers.list': { providers: AppCapabilityProvider[]; unmet: Array<{ protocol: string; optional: boolean; reason: string }> }
  'provider.invoke': { value: unknown; traceId: string }
  'resource.read': { text: string; nextOffset?: number | null }
  'tools.list': { tools: AppToolDescriptor[]; nextOffset: number | null }
  'tool.invoke': { result: unknown; traceId: string }
}
export interface AppCapabilitiesClient {
  list(input?: { protocol?: string }, options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<{
    providers: AppCapabilityProvider[]
    unmet: Array<{ protocol: string; optional: boolean; reason: string }>
  }>
  invoke<T = unknown>(providerRef: string, method: string, input?: Record<string, unknown>, options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<T>
  read(resourceRef: string, offset: number, limit: number, options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<{ text: string; nextOffset?: number | null }>
  listTools(input: AppCapabilitiesHostRequestMap['tools.list'], options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<AppCapabilitiesHostResultMap['tools.list']>
  invokeTool<T = unknown>(toolRef: string, args?: Record<string, unknown>, options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<T>
}
export type AppCapabilitiesDiscoveryClient = Pick<AppCapabilitiesClient, 'list' | 'listTools'>
export function createAppCapabilitiesClient(host: AppHostApi): AppCapabilitiesClient
export function createAppCapabilitiesClient(host: Pick<TypedHostRequests, 'request'>): AppCapabilitiesClient

/** Host API 3.2 native adapters execute in the trusted Electron main domain. */
export interface NativeDesktopSession {
  id: string
  title?: string
  appIds?: string[]
  appServiceIds?: string[]
  agentMode?: string
  sessionKind?: string
  originChannel?: string
  isSubAgent?: boolean
  parentSessionId?: string
  activeAgentMailTurn?: unknown
}
/** bundleId is an opaque adapter-defined target identity; preserve returned values. */
export interface NativeDesktopControl {
  readonly epoch: number
  readonly inFlight?: boolean
  readonly suspended: boolean
  readonly owner?: { id: string; title: string; runId: string; action?: string; app?: { name: string; bundleId: string }; foreground?: boolean } | null
  settings(): { version: number; enabled: boolean; apps: Array<{ bundleId: string; name: string }> }
  status(): Record<string, unknown>
  changed(): void
  assertLocal(session: NativeDesktopSession): void
  guard(session: NativeDesktopSession, epoch?: number): void
  authorize(session: NativeDesktopSession, target: { bundleId: string; name: string }, foreground: boolean, signal: AbortSignal, epoch: number): Promise<void>
  run<T>(session: NativeDesktopSession, signal: AbortSignal | undefined, operation: (signal: AbortSignal, epoch: number) => Promise<T>): Promise<T>
  stop(reason?: string, sessionId?: string): Promise<void>
  finish(sessionId: string): Promise<void>
}
export interface NativeDesktopAdapterContext {
  packageRoot: string
  expectedBundleId: string
  control: NativeDesktopControl
}
export interface NativeDesktopAdapter {
  invokeTool(action: string, input: unknown, session: NativeDesktopSession, signal?: AbortSignal): Promise<unknown>
  status(): Record<string, unknown>
  check(options?: { restart?: boolean }): Promise<unknown>
  requestPermissions(): Promise<void>
  stop(reason?: string): Promise<void>
  finish(runId: string): Promise<void>
  invalidate?(): void
}

export type AppCategory = 'communication' | 'knowledge' | 'files' | 'creative' | 'development' | 'data' | 'automation' | 'ai' | 'sales' | 'marketing' | 'finance' | 'business' | 'hr' | 'education' | 'legal' | 'life' | 'diagnostics' | 'other'
export interface AppCategoryDefinition { readonly id: AppCategory; readonly label: string }
export type AppNavigation = ({ location: 'more' | 'settings'; viewId: string } | { location: 'none' | 'details'; viewId?: never }) & { terminal?: 'claude' | 'codex' | 'opencode' }
export type AppSettingsGroup = 'integrations' | 'tools' | 'apps'
export interface AppViewContribution { id: string; title: string; route: string; icon?: string; order?: number; permission?: string }
export interface AppSettingsContribution { id: string; title: string; viewId?: string; form?: { readAction: string; saveAction: string }; presentation?: { width?: 'default' | 'wide' }; group?: AppSettingsGroup; order?: number; permission?: string }
export const APP_CATEGORIES: readonly AppCategoryDefinition[]
export function getAppCategory(value?: unknown): AppCategoryDefinition
export function getAppCategoryForApp(app: { id?: string; name?: string; category?: string }): AppCategoryDefinition
export function getAppCategoryMinimumHostVersion(value?: unknown): string

export interface AppDiscovery { group: 'local' | 'online'; kind?: 'app' | 'tool'; capabilities?: Array<'mcp' | 'cli' | 'skills'>; authMethods?: Array<'none' | 'browser' | 'api-key' | 'credentials' | 'moss-session'> }

export interface AppManifestV2 {
  /** Package-relative directories appended to PATH at process launch. Requires Host API 3.31. */
  pathDirectories?: string[]
  /** Display-only content for the Core information page; ignored by older hosts. */
  overview?: { description?: string; examples?: string[] }
  discovery?: AppDiscovery
  /** Core-managed MCP/CLI/skill package. Requires Host API 3.15. */
  connectorApp?: { id: string; capabilities: Array<'mcp' | 'cli' | 'skills'> }
  /** Core-managed, configuration-only MCP App. Requires Host API 3.9. */
  mcpApp?: { config: string; runtime?: { state: 'session' | 'stateless'; idleTimeoutMs?: number }; presentation?: { headline?: string; examples?: string[]; usage?: string } }
  /** Primary discovery category; legacy Apps without one appear in other. */
  category?: AppCategory
  keywords?: string[]
  /** Optional signed OS/architecture allowlist; requires Host API >=3.3.0. */
  platforms?: Array<'darwin-arm64' | 'darwin-x64' | 'win32-x64' | 'win32-arm64' | 'linux-x64' | 'linux-arm64'>;
  nativeAdapter?: { kind: 'desktop-control'; apiVersion: 1; entry: string }
  toolScope?: 'global' | 'session'
  toolLoading?: 'always' | 'on-demand'
  /** Independent child selection; requires Host API >=3.8.0. */
  toolSelection?: 'app' | 'services'
  /** Explicit primary entry; requires Host API >=3.4.0. */
  navigation?: AppNavigation
  schemaVersion: 2
  id: string
  version: string
  displayName: string
  description: string
  icon: string
  hostApi: string
  host?: { protocols: AppBackendProtocol[] }
  /** Explicit cross-App dependencies and read-only exported contracts. Tool dependencies require Host API >=3.19.0. */
  appCapabilities?: {
    provides?: Array<{ protocol: string; methods: Array<{ name: string; action: string; permission: string; effect: 'read'; resourceReadMethod?: string }> }>
    requires?: Array<{ protocol: string; optional?: boolean }>
    usesTools?: Array<{ appId: string; tools: string[] }>
  }
  publisher?: { id: string; name: string }
  ui?: ({ entry: string; builtin?: never } | { builtin: 'mcp'; entry?: never }) & { window: { width: number; height: number; resizable: boolean } }
  backend?: {
    entry: string
    runtime: 'node'
    apiVersion: 1
    lifecycle: AppBackendLifecycle
    storage?: 'app' | 'session'
    sessionDirectory?: 'private'
    actions: AppActionManifest[]
    configuration?: { schema?: string; secrets?: string }
  }
  contributes?: {
    skills?: Array<{ id: string; title: string; description: string; path: string; cli?: string }>
    services?: Array<{ id: string; title: string; description?: string }>
    views: AppViewContribution[]
    settings: AppSettingsContribution[]
    commands: Array<Record<string, any>>
    tools: Array<Record<string, any>>
    resourceProviders: Array<Record<string, any>>
    widgets: Array<Record<string, any>>
  }
  permissions: string[]
}

export interface AppServiceEnvelope<T = unknown> {
  version: 1
  id: string
  type: string
  timestamp: number
  payload: T
}

export interface AppBackendContext {
  appId: string
  version: string
  instanceId: string
  generation: number
  launchToken: string
  config: Record<string, unknown>
  secrets: Record<string, string>
  dataDir: string
  runtimeDir: string
  owner: AppOwner | null
  protocols: AppBackendProtocol[]
  permissions: string[]
  grants: string[]
  host: AppHostApi & TypedHostSubscriptions<HostEventContext>
  account: AppAccountApi
  agent: AppAgentApi
  platform: AppPlatformApi
}

export interface AppActionContext extends AppBackendContext {
  readonly source?: Readonly<{ surface?: string; workspace?: string; sessionId?: string; storage?: { sessionId: string; workspace: string; directory: string }; callerAppId?: string; callerInstanceId?: string; protocol?: string; method?: string; traceId?: string }>
  principal: AppOwner | null
  signal: AbortSignal
  requestId: string
  emit(name: string, data?: unknown): void
  log(level: string, message: string, details?: unknown): void
}

export type AppActionHandler<Input = unknown, Output = unknown> =
  (input: Input, context: AppActionContext) => Output | Promise<Output>

export type AppCallResult<T> = { ok: true; result: T } | { ok: false; error: { code: string; message: string; details?: unknown } }

export interface AppAppearance {
  themeMode: 'light' | 'dark' | 'system'
  resolvedTheme?: 'light' | 'dark'
  cssThemeId?: string
  separateLightDark?: boolean
  lightProfile?: AppAppearanceProfile
  darkProfile?: AppAppearanceProfile
  accent?: string
  background?: string
  foreground?: string
  string?: string
  keyword?: string
  comment?: string
  uiFontSize?: number
  codeFontSize?: number
  uiFont?: string
  contentFont?: string
  codeFont?: string
  contrast?: number
  reduceMotion?: 'system' | 'always' | 'never'
  translucentSidebar?: boolean
  diffMarkers?: 'colors' | 'markers' | 'both'
  pointerCursors?: boolean
  fontSmoothing?: boolean
  toolDisplayMode?: 'expanded' | 'collapsed' | 'merged'
  chatFontSize?: number
  chatLineHeight?: number
  chatMessageSpacing?: number
  showAssistantMessageBorder?: boolean
  showAssistantAvatar?: boolean
  [key: string]: unknown
}
export interface AppAppearanceProfile {
  themeId?: string
  accent?: string
  background?: string
  foreground?: string
  string?: string
  keyword?: string
  comment?: string
  uiFontSize?: number
  codeFontSize?: number
  uiFont?: string
  contentFont?: string
  codeFont?: string
  contrast?: number
}
export interface AppUiInfo {
  id: string
  name: string
  kind: 'app'
  displayName: string
  description: string
  version: string | null
  hasUi: boolean
  hasBackend: boolean
  backend: AppManifestV2['backend'] | null
  permissions: string[]
  appearance: AppAppearance
}
export interface AppUiApi {
  view?: { setState(state: { dirty: boolean; busy: boolean }): Promise<void> }
  composer: {
    prepare(input: { providerId: string; intent: "create" | "edit" | "use"; ref?: Record<string, unknown> }): Promise<{ ok: true }>
  }
  app: {
    getInfo(): Promise<AppUiInfo>
    getStatus(): Promise<Record<string, unknown>>
    getVersions(): Promise<Array<Record<string, unknown>>>
    sendTerminalMessage?(input: { message: string; sessionId?: string }): Promise<{ text: string; sessionId: string }>
    stopTerminalMessage?(): Promise<void>
    openTerminal?(): Promise<{ ok: boolean }>
    getInstallationState(): Promise<Record<string, unknown> | null>
  }
  instances: {
    list(): Promise<Array<Record<string, unknown>>>
    update(instanceId: string, patch?: Record<string, unknown>): Promise<Record<string, unknown>>
    setEnabled(instanceId: string, enabled: boolean): Promise<unknown>
    clearCredentials(instanceId: string): Promise<Record<string, unknown>>
    getStatus(instanceId: string): Promise<Record<string, unknown> | null>
  }
  actions: {
    invoke<Output = unknown>(name: string, input?: unknown, options?: { requestId?: string; timeoutMs?: number }): Promise<AppCallResult<Output>>
    cancel(requestId: string): Promise<{ cancelled: boolean }>
  }
  storage: {
    getItem<T = unknown>(key: string): Promise<T | undefined>
    setItem(key: string, value: unknown): Promise<{ ok: true; key: string }>
    removeItem(key: string): Promise<{ ok: true; key: string }>
    list(): Promise<string[]>
  }
  host: {
    subscribe(protocol: AppBackendProtocol, name: string, subscriptionId: string): Promise<AppCallResult<{ subscriptionId: string }>>
    unsubscribe(subscriptionId: string): Promise<unknown>
    onEvent(callback: (event: { subscriptionId: string; data?: unknown; context?: { eventId: string; protocol: string; name: string }; closed?: boolean }) => void): () => void
    request<Output = unknown>(protocol: AppBackendProtocol, method: string, input?: Record<string, unknown>, options?: { requestId?: string; timeoutMs?: number }): Promise<AppCallResult<Output>>
    cancel(requestId: string): Promise<{ cancelled: boolean }>
  }
  events: {
    on(eventName: string, callback: (payload: unknown) => void): () => void
  }
}

export class AppServiceError extends Error {
  code: string
  details?: unknown
  constructor(code: string, message: string, details?: unknown)
}

export class AppBackendClient {
  constructor(options?: Record<string, unknown>)
  registerAction(name: string, handler: AppActionHandler): this
  requestAccountHost<Method extends AccountHostMethod>(method: Method, input?: AccountHostRequestMap[Method], options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<AccountHostResultMap[Method]>
  onAccountEvent(name: AccountBackendEvent, handler: (data: Record<string, unknown>, context: HostEventContext) => unknown | Promise<unknown>): () => void
  requestAgentHost<Method extends AgentHostMethod>(method: Method, input: AgentHostRequestMap[Method], options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<AgentHostResultMap[Method]>
  onAgentEvent(name: AgentBackendEvent, handler: (data: Record<string, unknown>, context: HostEventContext) => unknown | Promise<unknown>): () => void
  requestPlatformHost<Method extends PlatformHostMethod>(method: Method, input: PlatformHostRequestMap[Method], options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<PlatformHostResultMap[Method]>
  requestHost<Output = unknown>(protocol: AppBackendProtocol, method: string, input?: Record<string, unknown>, options?: { requestId?: string; timeoutMs?: number; signal?: AbortSignal }): Promise<Output>
  onHostEvent<Result = unknown>(protocol: AppBackendProtocol, name: string, handler: (data: Record<string, unknown>, context: HostEventContext) => Result | Promise<Result>): () => void
  readonly host: AppHostApi & TypedHostSubscriptions<HostEventContext>
  readonly account: AppAccountApi
  readonly agent: AppAgentApi
  readonly platform: AppPlatformApi
  emit(name: string, data?: unknown): void
  log(level: string, message: string, details?: unknown): void
  status(state: string, details?: unknown): void
  start(actions?: Record<string, AppActionHandler>): this
  handleMessage(raw: unknown): Promise<void>
}

export const APP_SERVICE_PROTOCOL_VERSION: 1
export const APP_BACKEND_API_VERSION: 1
export const MOSS_ACCOUNT_PROTOCOL: 'moss.account/v1'
export const MOSS_AGENT_PROTOCOL: 'moss.agent/v1'
export const MOSS_PLATFORM_PROTOCOL: 'moss.platform/v1'
export const MOSS_OPENIM_PROTOCOL: 'moss.openim/v1'
export const ACCOUNT_PERMISSIONS: Readonly<Record<string, AccountPermission>>
export const ACCOUNT_HOST_METHOD_PERMISSIONS: Readonly<Record<AccountHostMethod, AccountPermission>>
export const ACCOUNT_BACKEND_EVENT_PERMISSIONS: Readonly<Record<AccountBackendEvent, AccountPermission>>
export const ACCOUNT_HOST_METHODS: readonly AccountHostMethod[]
export const ACCOUNT_BACKEND_EVENTS: readonly AccountBackendEvent[]
export const AGENT_PERMISSIONS: Readonly<Record<string, AgentPermission>>
export const AGENT_REPLY_MODES: readonly AgentReplyMode[]
export const AGENT_SESSION_MODES: readonly AgentSessionMode[]
export const AGENT_PERMISSION_MODES: readonly AgentPermissionMode[]
export const AGENT_CATALOG_KINDS: readonly AgentCatalogKind[]
export const AGENT_HOST_METHOD_PERMISSIONS: Readonly<Record<AgentHostMethod, AgentPermission>>
export const AGENT_BACKEND_EVENT_PERMISSIONS: Readonly<Record<AgentBackendEvent, AgentPermission>>
export const AGENT_HOST_METHODS: readonly AgentHostMethod[]
export const AGENT_BACKEND_EVENTS: readonly AgentBackendEvent[]
export const PLATFORM_PERMISSIONS: Readonly<Record<string, PlatformPermission>>
export const PLATFORM_HOST_METHOD_PERMISSIONS: Readonly<Record<PlatformHostMethod, PlatformPermission>>
export const PLATFORM_HOST_METHODS: readonly PlatformHostMethod[]
export const OPENIM_PERMISSIONS: Readonly<Record<string, OpenIMPermission>>
export const OPENIM_HOST_METHOD_PERMISSIONS: Readonly<Record<OpenIMHostMethod, OpenIMPermission>>
export const OPENIM_HOST_METHODS: readonly OpenIMHostMethod[]
export const DEFAULT_MAX_MESSAGE_BYTES: number
export const APP_HOST_API_VERSION: string
export const APP_MANIFEST_SCHEMA: Record<string, unknown>
export const APP_ERROR_CODES: Readonly<Record<string, string>>
export const HOST_MESSAGE_TYPES: readonly string[]
export const BACKEND_MESSAGE_TYPES: readonly string[]

export function defineAppBackend(actions: Record<string, AppActionHandler>, options?: Record<string, unknown>): AppBackendClient
export function createEnvelope<T = unknown>(type: string, payload?: T, options?: { id?: string; timestamp?: number }): AppServiceEnvelope<T>
export function validateEnvelope<T = unknown>(raw: unknown, options?: { allowedTypes?: string[]; maxBytes?: number }): AppServiceEnvelope<T>
export function getEnvelopeByteLength(envelope: unknown): number
export function serializeError(error: unknown, fallbackCode?: string): { code: string; message: string; details?: unknown }
export function validateAccountHostMethod(value: unknown): AccountHostMethod
export function validateAccountBackendEvent(value: unknown): AccountBackendEvent
export function validateAccountHostInput(method: AccountHostMethod, value: unknown): Record<string, unknown>
export function validateAccountHostOutput(method: AccountHostMethod, value: unknown): Record<string, unknown>
export function validateAccountBackendEventData(name: AccountBackendEvent, value: unknown): Record<string, unknown>
export function validateAgentHostMethod(value: unknown): AgentHostMethod
export function validateAgentBackendEvent(value: unknown): AgentBackendEvent
export function validateAgentHostInput(method: AgentHostMethod, value: unknown): Record<string, unknown>
export function validateAgentHostOutput(method: AgentHostMethod, value: unknown): Record<string, unknown>
export function validateAgentBackendEventData(name: AgentBackendEvent, value: unknown): Record<string, unknown>
export function validateAgentAttachments(value: unknown, method: string): void
export function validateAgentMessageContent(input: Record<string, unknown>, method: string): void
export function validatePlatformHostMethod(value: unknown): PlatformHostMethod
export function validatePlatformHostInput(method: PlatformHostMethod, value: unknown): Record<string, unknown>
export function validatePlatformHostOutput(method: PlatformHostMethod, value: unknown): Record<string, unknown>
export function validateOpenIMHostMethod(value: unknown): OpenIMHostMethod
export function validateOpenIMHostInput(method: OpenIMHostMethod, value: unknown): Record<string, unknown>
export function validateOpenIMHostOutput(method: OpenIMHostMethod, value: unknown): Record<string, unknown>
export function validateHostProtocol(value: unknown): string
export function validateHostMember(value: unknown, label?: string): string
export function validateHostData(value: unknown, label?: string): Record<string, unknown>
export function requireHostProtocol(protocols: string[], protocol: string): true
export function requireHostPermission(permissions: string[], requiredPermission?: string | null, options?: { source?: 'declaration' | 'grant' }): true
export function ensureSafeRelativePath(value: unknown, fieldName?: string): string
export function validateAppManifest(rawManifest: unknown, options?: { hostApiVersion?: string; requireNavigation?: boolean }): AppManifestV2
export function validateAppToolInputSchema(schema: unknown, fieldName?: string): Record<string, unknown> & { type: 'object' }
export function resolveAppProtocols(manifest: AppManifestV2): AppBackendProtocol[]
export function loadJsonSchema(packageRoot: string, relativePath: string, fieldName?: string): Record<string, unknown>
export function compileJsonSchema(schema: unknown, options?: { removeAdditional?: boolean }): ((value: unknown) => boolean) & { errors?: unknown[] }

export function createBackendTestHarness(actions?: Record<string, AppActionHandler>): {
  client: AppBackendClient
  received: AppServiceEnvelope[]
  host: unknown
  send(message: AppServiceEnvelope): void
}

/** Cloud storage is separate from App KV, local libraries and workspaces. */
export const MOSS_CLOUD_STORAGE_PROTOCOL: 'moss.cloud-storage/v1'
export type CloudShare = GeneratedHost.CloudShare
export type CloudStoragePermission = 'cloud-storage:share' | 'cloud-storage:read' | 'cloud-storage:write' | 'cloud-storage:delete'
export type CloudStorageState = 'remote_disabled' | 'unauthenticated' | 'unconfigured' | 'disabled' | 'unsupported' | 'unavailable' | 'target_mismatch' | 'forbidden' | 'ready'
export type CloudFile = GeneratedHost.CloudFile
export type CloudTransfer = GeneratedHost.CloudTransfer
export type CloudStorageInputMap = GeneratedHost.CloudStorageHostInputMap
export type CloudStorageOutputMap = GeneratedHost.CloudStorageHostOutputMap
export type CloudStorageMethod = keyof CloudStorageInputMap
export const CLOUD_STORAGE_HOST_METHOD_PERMISSIONS: Readonly<Record<CloudStorageMethod, CloudStoragePermission>>
export const CLOUD_STORAGE_HOST_METHODS: readonly CloudStorageMethod[]
export const CLOUD_STORAGE_EVENTS: readonly ['transfers.progress', 'transfers.changed', 'storage.status-changed']
export const CLOUD_STORAGE_STATES: readonly CloudStorageState[]
export function validateCloudStorageHostInput<M extends CloudStorageMethod>(method: M, value?: unknown): CloudStorageInputMap[M]
export function validateCloudStorageHostOutput<M extends CloudStorageMethod>(method: M, value: unknown): CloudStorageOutputMap[M]
export function createCloudStorageClient(host: AppHostApi): {
  request<M extends CloudStorageMethod>(method: M, input?: CloudStorageInputMap[M], options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<CloudStorageOutputMap[M]>;
  on(name: typeof CLOUD_STORAGE_EVENTS[number], listener: (data: Record<string, unknown>, context: HostEventContext) => void): () => void;
}

export * from './execution/index.mjs'

export const MAX_INLINE_FILE_BASE64_LENGTH: number

export * from './tool-services.mjs'
