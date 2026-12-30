export type AppearanceProfile = {
  themeId: string; accent: string; background: string; foreground: string;
  uiFontSize: number; codeFontSize: number; uiFont: string; contentFont: string; codeFont: string; contrast: number;
};
export type PreviewDocumentState = { id: string; path: string; content: string; originalContent: string; dirty: boolean; owner: string | null; client?: string; generation: number; sequence: number };
export type MemoryDreamStatus = {
  phase: 'idle' | 'running' | 'stopping' | 'completed' | 'failed' | 'canceled';
  message: string;
  result: { sessionsReviewed: number; summary: string; filesTouched: string[] } | null;
};

export type ComputerUseStatus = {
  version: string; supported: boolean; enabled: boolean; phase: string; error: string; captureVerified: boolean;
  permissions: { accessibility: boolean; screenRecording: boolean; hostIdentity: boolean; bundleId: string } | null;
  permissionNotice?: string;
  apps: Array<{ name: string; bundleId: string }>;
  sessionApps: Array<{ sessionId: string; bundleId: string }>;
  active: { sessionId: string; title: string; app?: { name: string; bundleId: string }; action?: string; foreground: boolean } | null;
  requests: Array<{ id: string; sessionId: string; sessionTitle: string; app: { name: string; bundleId: string }; foreground: boolean }>;
};

export type StorageAppMode = 'history' | 'uninstall' | 'purge';
export type StorageEntry = { path: string; bytes: number; complete: boolean; appId?: string; label?: string; installed?: boolean; version?: string; packageBytes?: number; dataBytes?: number };
export type StorageOverview = {
  root: string;
  totalBytes: number;
  categories: Array<{ id: string; label: string; bytes: number; complete: boolean; entries: StorageEntry[] }>;
  complete: boolean;
  errorCount: number;
  sizeKind: 'allocated' | 'logical';
  measuredAt: number;
};
export type StorageReview = {
  token: string;
  days: number;
  items: Array<{ id: string; title: string; updatedAt: number; bytes: number; subagents: number }>;
  skipped: number;
  hasMore: boolean;
};
export type ArchivedChat = { id: string; title: string; updatedAt: number; archivedAt: number; subagents: number };
export type StorageCleanupResult = { deleted: number; skipped: number; failed: number };
export type StorageCacheCleanupResult = { deletedBytes: number; removed: string[]; failed: number };
import type {
  SendRequest, SendResult, SessionRequest, AbortRequest, AbortResult, ControlResult, PlanDecisionResult,
  AnswerQuestionRequest, RejectQuestionRequest, SessionEvent, SessionStateEvent,
  SessionHistoryEvent, ConnectorsChangedEvent, SkillHubApi, ExpertHubApi,
  SessionCronApi, MarketplaceResponse,
} from './lib/desktop-api-types';
import type { AppNotification, NewAppNotification } from './lib/app-notifications';
import type { OperationDraft, OperationDraftPatch } from './lib/operation-drafts';

export type OutputFileResolution =
  | { inputPath: string; file: { path: string; name: string; size: number; relativePath?: string } }
  | { inputPath: string; error: string };

export type PendingPlanApproval = {
  kind: 'plan';
  originalPrompt: string;
  plan: string;
  requestedAt: number;
};

export type AgentMailMessageStatus =
  | 'queued'
  | 'leased'
  | 'accepted'
  | 'running'
  | 'completed'
  | 'failed'
  | 'expired';

export type AgentMailMessage = {
  messageId: string;
  orgId: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  subject: string;
  content: string;
  threadId: string;
  replyTo: string | null;
  hopCount: number;
  status: AgentMailMessageStatus;
  deliveryMode: 'blocked' | 'manual' | 'auto';
  attempts: number;
  error: string | null;
  createdAt: number;
  expiresAt: number;
  acceptedAt: number | null;
  completedAt: number | null;
};

export type AgentMailRuntimeStatus = {
  state: 'stopped' | 'disabled' | 'polling' | 'standby' | 'error';
  error: string | null;
  serverUrl: string;
  pendingManual: number;
};

export type PermissionMode = 'plan' | 'acceptEdits' | 'default' | 'dontAsk' | 'bypassPermissions';

export type SessionSummary = {
  activeInputTurnId?: string;
  archivedAt?: number | null;
  id: string;
  title: string;
  agentMode?: 'local' | 'remote-direct';
  permissionMode: PermissionMode;
  composerIntent?: 'chat' | 'boss';
  agentTeamsEnabled?: boolean;
  skillIds?: string[];
  workspace: string;
  createdAt: number;
  updatedAt: number;
  busy: boolean;
  busyStartedAt?: number | null;
  messageCount: number;
  sessionId: string | null;
  preview: string;
  pendingPlanApproval?: PendingPlanApproval | null;
  saveNotice?: string | null;
  transcriptSavingOff?: boolean;
  incompleteHistory?: boolean;
  resumeReadOnlyReason?: string | null;
  assistantName?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  runtimeMode?: 'normal' | 'coordinator' | 'project-coordinator';
  projectSessionStatus?: ProjectTaskStatus | null;
  completedAt?: number | null;
  projectConclusion?: string;
  projectMemoryVersion?: number;
  connectorIds?: string[];
  appIds?: string[];
  appServiceIds?: string[];
  appToolsPending?: boolean;
  sessionKind?: 'chat' | 'cron' | 'agent-mail';
  originChannel?: string;
  sourceSessionId?: string | null;
  sourceSessionTitle?: string | null;
  cronTaskId?: string | null;
  toolDisplayMode?: 'expanded' | 'collapsed' | 'merged' | null;
  isSubAgent?: boolean;
  parentSessionId?: string | null;
  subagentStatus?: 'running' | 'completed' | 'failed' | null;
  workerName?: string | null;
  projectCreationMode?: boolean;
  worldRoomId?: string;
  worldRoomName?: string;
  workModeId?: string;
  modelOverride?: string | null;
  model?: string;
};

export type ProjectCreationDraft = {
  id: string;
  sessionId?: string | null;
  version: number;
  status: 'awaiting_confirmation' | 'installing' | 'awaiting_authorization' | 'creating' | 'completed' | 'failed' | 'cancelled';
  project: {
    name: string;
    icon?: import('../../../shared/project-icon.mjs').ProjectIconValue;
    instructions: string;
    workspace?: string | null;
    workspaces?: string[];
    mode?: 'chat' | 'boss';
    agentTeamsEnabled?: boolean;
    assistantName?: string | null;
    appServiceIds?: string[];
  };
  usesExistingAgents?: boolean;
  existingAgentsContent?: string | null;
  resources: Array<{ kind: 'skill' | 'expert' | 'app'; id: string; displayName: string; description?: string; source?: string; status?: string; version?: string;
    runtimeId?: string; icon?: string; installed?: boolean; permissions?: string[]; toolSelection?: string; services?: Array<{ id: string; title: string; available?: boolean; status?: string }> }>;
  pendingActions?: Array<{ appId: string; displayName: string; message: string }>;
  createdProjectId?: string | null;
  error?: string | null;
  createdAt: number;
  updatedAt: number;
};

export type SessionDetail = SessionSummary & {
  history: AgentEvent[];
  workerSummariesJson: string | null;
  tasks?: SessionTask[];
};

export type SessionStateProbe = Pick<SessionSummary, 'id' | 'workspace' | 'agentMode' | 'busy'>;

export type ModelContextInfo = {
  model: string;
  contextWindow: number;
  isDefault: boolean;
};

export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type SessionEffortConfiguration = {
  model: string;
  configured: EffortLevel | null;
  applied: EffortLevel | null;
  levels: EffortLevel[];
  overridden: boolean;
};

export type SessionTokenTotals = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  requestCount: number;
};

export type SessionRecordedUsage = {
  totals: SessionTokenTotals;
  models: Array<SessionTokenTotals & { model: string }>;
  firstRecordedAt: number;
  lastRecordedAt: number;
};

export type SessionSearchResult = {
  sessionId: string;
  sessionTitle: string;
  agentMode: 'local' | 'remote-direct';
  messageId: string | null;
  role: 'user' | 'assistant' | null;
  snippet: string;
  timestamp: number;
  sessionUpdatedAt: number;
  rank: number;
};

export type WorkspaceLocation = {
  name: string;
  path: string;
  updatedAt: number;
  managed: boolean;
};

export type AgentEvent = Record<string, any>;

export type TurnChangeHunk = {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
};

export type TurnFileChange = {
  verified?: boolean;
  status?: 'added' | 'modified' | 'deleted';
  binary?: boolean;
  detail?: string;
  filePath: string;
  isNewFile: boolean;
  structuredPatch: TurnChangeHunk[];
  additions: number;
  deletions: number;
};

export type TurnChangeSummary = {
  observationId?: string;
  coverage?: 'complete' | 'partial' | 'unavailable';
  observationNote?: string;
  excludedCount?: number;
  userMessageId: string;
  files: TurnFileChange[];
  stats: {
    filesChanged: number;
    additions: number;
    deletions: number;
  };
  hasUnverifiedChanges: boolean;
};

export type SessionChanges = {
  partial: boolean;
  files: { filePath: string; path: string; mixed: boolean; status: 'added' | 'deleted' | 'modified'; additions: number; deletions: number }[];
  diff?: { structuredPatch?: TurnChangeHunk[]; detail?: string };
};

export type TurnChangesPayload = {
  turns: TurnChangeSummary[];
  rewind: { supported: boolean; reason: string | null };
};

export type TurnRewindPreview = {
  canRewind: boolean;
  error?: string;
  filesChanged?: string[];
  insertions?: number;
  deletions?: number;
};

export type UsageDailySummary = {
  day: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  requestCount: number;
};

export type UsageOverview = {
  generatedAt: number;
  totals: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    totalTokens: number;
    requestCount: number;
    activeDays: number;
    peakDay: string | null;
    peakTokens: number;
    currentStreak: number;
    longestStreak: number;
    todayTokens: number;
  };
  daily: UsageDailySummary[];
};

export type CloudUsageOverview = Omit<UsageOverview, 'totals'> & {
  totals: Omit<UsageOverview['totals'], 'currentStreak' | 'longestStreak' | 'todayTokens'>;
  timezone: string;
  today: string;
};

export type MemorySource = 'local' | 'remote';

export type MemoryGlobalEntry = {
  id: string;
  path: string;
  source?: MemorySource;
  title: string;
  description: string;
  type: string;
  isIndex: boolean;
  indexed: boolean;
  bytes: number;
  updatedAt: number;
  readable: boolean;
};

export type MemoryProjectHistoryEntry = {
  id: string;
  sessionId: string;
  title: string;
  conclusion: string;
  bytes: number;
  updatedAt: number;
  readable: boolean;
};

export type MemoryProjectEntry = {
  id: string;
  name: string;
  icon?: import('../../../shared/project-icon.mjs').ProjectIconValue;
  updatedAt: number;
  version: number;
  memoryUpdatedAt: number | null;
  finalizedSessionCount: number;
  hasOverview: boolean;
  history: MemoryProjectHistoryEntry[];
};

export type MemorySessionEntry = {
  id: string;
  title: string;
  projectId: string | null;
  projectName: string | null;
  agentMode: 'local' | 'remote-direct';
  busy: boolean;
  createdAt: number;
  updatedAt: number;
  hasSummary: boolean;
  summaryUpdatedAt: number | null;
  bytes: number;
  readable: boolean;
};

export type MemoryCatalog = {
  generatedAt: number;
  global: {
    rootLabel: string;
    remoteRootLabel?: string;
    remoteStatus?: 'ready' | 'disconnected' | 'error';
    files: MemoryGlobalEntry[];
  };
  projects: MemoryProjectEntry[];
  sessions: MemorySessionEntry[];
};

export type MemoryEntryContent = {
  content: string;
  updatedAt: number | null;
  bytes: number;
  readable: boolean;
};

export type SessionTaskStatus = 'pending' | 'in_progress' | 'completed';

export type SessionTask = {
  id: string;
  subject: string;
  description: string;
  status: SessionTaskStatus;
  activeForm?: string;
  owner?: string | null;
  blockedBy: string[];
};

export type AgentTeamRunStatus = 'live' | 'completed' | 'interrupted';
export type AgentTeamPhase = 'forming' | 'ready' | 'executing' | 'blocked' | 'wrapping_up' | 'completed' | 'interrupted';

export type AgentTeamMember = {
  agentId: string;
  name: string;
  agentType: string;
  model: string;
  color: string;
  joinedAt: number | null;
  cwd: string;
  status: 'running' | 'idle';
};

export type AgentTeamTask = {
  id: string;
  subject: string;
  description: string;
  activeForm: string;
  owner: string | null;
  status: SessionTaskStatus;
  blocked: boolean;
  blocks: string[];
  blockedBy: string[];
  metadata: Record<string, unknown>;
};

export type AgentTeamMessage = {
  id: string;
  to: string;
  from: string;
  text: string;
  timestamp: string;
  read: boolean;
  color: string;
  summary: string;
};

export type AgentTeamSnapshot = {
  capturedAt: string;
  phase: AgentTeamPhase;
  taskCounts: { total: number; completed: number; inProgress: number; pending: number; blocked: number };
  team: {
    name: string;
    description: string;
    createdAt: number;
    leadAgentId: string;
    leadSessionId: string;
    members: AgentTeamMember[];
  };
  tasks: AgentTeamTask[];
  messages: AgentTeamMessage[];
  recovery?: {
    type: 'desktop_restart_continuation';
    recoveredAt: string;
  };
};

export type AgentTeamRun = {
  schemaVersion: 1;
  sessionId: string;
  incarnationId: string;
  teamName: string;
  status: AgentTeamRunStatus;
  createdAt: number;
  updatedAt: string;
  deletedAt: string | null;
  snapshots: AgentTeamSnapshot[];
  recoveryAttempt?: {
    id: string;
    mode: 'finish_summary' | 'rerun_missing_members';
    startedAt: number;
    status: 'active' | 'completed';
    completedAt?: number;
  };
};

export type AgentTeamsSessionState = {
  sessionId: string;
  teams: AgentTeamRun[];
};

export type ProjectTaskStatus = 'idle' | 'working' | 'waiting_for_user' | 'completed' | 'failed' | 'stopped';

export type ProjectTask = {
  id: string;
  projectId: string;
  sessionId: string;
  subject: string;
  description: string;
  status: ProjectTaskStatus;
  workerCount: number;
  activeWorkerCount: number;
  attentionCount: number;
  conclusion?: string;
  outputAssetIds: string[];
  completedAt?: number | null;
  error?: string;
  createdAt: number;
  updatedAt: number;
};

export type ProjectTemplate = {
  id: string;
  name: string;
  description?: string;
  nameSuggestion?: string;
  instructions?: string;
  connectorIds?: string[];
  expertIds?: string[];
  skillIds?: string[];
};

export type WorkModeDraft = {
  id?: string;
  name: string;
  instructions: string;
  skillIds: string[];
  expertIds: string[];
  assistantName: string | null;
  appIds: string[];
  appServiceIds: string[];
  connectorIds: string[];
};
export type WorkMode = WorkModeDraft & { id: string };

export type Project = {
  creationDraftId?: string | null;
  resourceBindings?: ProjectCreationDraft['resources'] | null;
  id: string;
  name: string;
  icon?: import('../../../shared/project-icon.mjs').ProjectIconValue;
  instructions: string;
  templateId?: string | null;
  connectorIds: string[];
  expertIds: string[];
  skillIds: string[];
  appIds?: string[];
  appServiceIds?: string[];
  assistantName?: string | null;
  mode?: 'chat' | 'boss';
  agentTeamsEnabled?: boolean;
  workspaces?: string[];
  defaultWorkspace?: string | null;
  composerDefaults?: { skills: Array<{ name: string; source?: string; displayName?: string }>; assistantName: string | null };
  createdAt: number;
  updatedAt: number;
  archivedAt?: number | null;
  path?: string;
  workspace?: string;
  assetCount?: number;
  taskCount?: number;
  sessionCount?: number;
};

export type ConnectorType = 'mcp' | 'cli' | 'unknown';

export type ConnectorCredentialField = {
  key: string;
  label: string;
  labelEn?: string;
  placeholder?: string;
  placeholderEn?: string;
  description?: string;
  descriptionEn?: string;
  type: 'text' | 'password' | 'select';
  required: boolean;
  defaultValue?: string;
  options?: Array<{ value: string; label: string; labelEn?: string }>;
  visibleWhen?: { field: string; equals: string[] };
  requiredWhen?: { field: string; equals: string[] };
};

export type ConnectorCredentialProvision = {
  url: string;
  targetField: string;
  responseField: string;
  label: string;
  labelEn?: string;
  validation?: {
    url: string;
    headers?: Record<string, string>;
  };
};

export type ConnectorCredentialSchema = {
  title: string;
  titleEn?: string;
  description?: string;
  descriptionEn?: string;
  docUrl?: string;
  docLabel?: string;
  docLabelEn?: string;
  fields: ConnectorCredentialField[];
  authenticateOnSave?: boolean;
  provision?: ConnectorCredentialProvision;
};

export type ConnectorCatalogItem = {
  id: string;
  source: string;
  name: string;
  nameEn?: string;
  icon?: string;
  description?: string;
  descriptionEn?: string;
  type: ConnectorType;
  authMode?: string;
  providerId?: string;
  minWorkbuddyVersion?: string;
  visibleIn?: string[];
  examples?: string[];
  hasMcp?: boolean;
  hasRemoteMcp?: boolean;
  hasCli?: boolean;
  hasSkills?: boolean;
  hasCredentialSchema?: boolean;
  requiresCliSetup?: boolean;
  credentialSchema?: ConnectorCredentialSchema | null;
  configuredFields?: string[];
  configuredValues?: Record<string, string>;
  credentialsConfigured?: boolean;
  installed?: boolean;
  enabled?: boolean;
  connected?: boolean;
  setupStatus?: string;
  setupMessage?: string;
  setupUpdatedAt?: string;
  installedAt?: string | null;
  mcpServerNames?: string[];
  path?: string;
  skillRoot?: string;
  skillName?: string;
};

export type InstalledConnector = ConnectorCatalogItem & {
  installedAt: string;
  path: string;
};

export type ProjectAsset = {
  id: string;
  name: string;
  fileName: string;
  path: string;
  relativePath: string;
  size: number;
  mimeType?: string;
  sourceType?: 'upload' | 'session_output' | string;
  sourceSessionId?: string | null;
  sourcePath?: string | null;
  contentHash?: string | null;
  provenance?: Array<{
    sourceSessionId?: string | null;
    sourcePath?: string | null;
    recordedAt: number;
  }>;
  description?: string;
  createdAt: number;
  updatedAt: number;
};

export type ComposerResourceRef = {
  uri: string;
  resourceId: string;
  kind: 'resource' | 'collection' | 'source';
  selection: 'full-file' | 'search-scope' | 'quote';
  displayName: string;
  revision: string | null;
  quote?: { text: string; heading?: string; page?: number };
};

export type ProjectEvent = {
  id: string;
  type: string;
  summary: string;
  actor: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: number;
};

export type ProjectMemoryMaintenance = { phase: string; message: string; error?: string; lastRunAt?: number | null; nextRunAt?: number | null };

export type ProjectMemory = {
  version: number;
  updatedAt: number | null;
  lastSessionId: string | null;
  finalizedSessionCount: number;
  overview: string;
  overviewPath: string;
  maintenance?: ProjectMemoryMaintenance;
  sourceIds?: string[];
  corrections?: Array<{ id: string; text: string; createdAt: number }>;
  correctionCount?: number;
  agreements?: { version: number; items: Array<{ id: string; text: string; sourceSessionId: string | null; updatedAt: number }> };
};

export type AskUserQuestionOption = {
  label: string;
  description?: string;
  preview?: string;
};

export type AskUserQuestion = {
  question: string;
  header: string;
  options: AskUserQuestionOption[];
  multiSelect?: boolean;
};

export type McpFormPayload = {
  serverName: string; message: string;
  requestedSchema: import('@modelcontextprotocol/sdk/types.js').ElicitRequestFormParams['requestedSchema'];
};
export type AskUserQuestionRequest = {
  mcpForm?: McpFormPayload;
  requestId: string;
  sessionId: string;
  input: {
    questions?: AskUserQuestion[];
    metadata?: Record<string, unknown>;
  };
  requestedAt: number;
};

export type AskUserQuestionAnnotations = Record<string, {
  preview?: string;
  notes?: string;
}>;

export type McpServerConfig = { alwaysLoad?: boolean; timeout?: number } & (
  | {
      type?: 'stdio';
      command: string;
      args?: string[];
      env?: Record<string, string>;
    }
  | {
      type: 'http' | 'sse';
      url: string;
      headers?: Record<string, string>;
    }
);

export type McpServerEntry = {
  name: string;
  enabled: boolean;
  config: McpServerConfig;
  updatedAt?: number;
};

export type McpSettingsPayload = {
  servers: McpServerEntry[];
  configPath: string;
  agentConfigPath: string;
  resetSessionCount?: number;
  skippedBusySessionCount?: number;
};

export type DesktopAgentSource = 'built-in' | 'user' | 'project' | 'managed' | 'flag';

export type DesktopAgentDefinition = {
  id: string;
  agentType: string;
  description: string;
  source: DesktopAgentSource;
  location?: string;
  fileName?: string;
  effective: boolean;
  enabled: boolean;
  active: boolean;
  overriddenBy?: DesktopAgentSource;
  model?: string;
  tools?: string[];
  background?: boolean;
  color?: string;
  canEdit?: boolean;
  canDelete?: boolean;
};

export type DesktopAgentCatalog = {
  agents: DesktopAgentDefinition[];
  workspace: string;
  userAgentsDir: string;
  projectAgentsDir: string;
  totals: {
    all: number;
    active: number;
    sources: number;
    builtIn: number;
  };
  resetSessionCount?: number;
  skippedBusySessionCount?: number;
};

export type DesktopAgentDraft = {
  scope: 'user' | 'project';
  name: string;
  description: string;
  prompt: string;
  model?: string;
  tools?: string[];
  background?: boolean;
};

export type SessionModelSettings = Pick<DesktopSettings, 'model' | 'availableModels'> & { followModelCatalog?: boolean };

export type DesktopSettings = {
  runtimeModel?: Pick<DesktopSettings, 'model' | 'fastModel' | 'availableModels' | 'url' | 'apiKey'> & { managed?: boolean };
  managedPolicy?: Record<string, boolean>;
  appWidgets?: { enabled: boolean };
  desktopControl?: { version: number; enabled: boolean; apps: Array<{ bundleId: string; name: string }> };
  userAvatar?: string;
  agentMode: 'local' | 'remote-direct';
  localEnabled: boolean;
  serverSignedIn?: boolean;
  agentTeamsEnabled: boolean;
  permissionMode: PermissionMode;
  bypassPermissions: boolean;
  model: string;
  localModelEnabled?: boolean;
  modelListMode?: 'auto' | 'manual';
  availableModels?: string[];
  fastModel: string;
  contextWindowLimit?: number;
  maxTurns: number;
  language: string;
  appendSystemPrompt: string;
  thinkingMode: 'auto' | 'adaptive' | 'enabled' | 'disabled';
  thinkingBudgetTokens: number;
  url: string;
  apiKey: string;
  webSearch?: {
    mode: 'auto' | 'tavily' | 'brave' | 'native' | 'disabled';
    tavilyApiKey?: string;
    braveApiKey?: string;
    tavilyConfigured?: boolean;
    braveConfigured?: boolean;
    clearTavilyApiKey?: boolean;
    clearBraveApiKey?: boolean;
    nativeCapability?: {
      status: 'supported' | 'compatible' | 'unsupported' | 'unknown' | 'detecting';
      format: 'structured' | 'compatible-text' | null;
      checkedAt: number | null;
      reasonCode: string | null;
    };
    activeProvider?: 'tavily' | 'brave' | 'native' | null;
  };
  image: {
    model: string;
  };
  toolLoading: Record<string, 'always' | 'deferred'>;
  shareOpenEditors?: boolean;
  terminalHost?: 'system' | 'builtin' | 'iterm2';
  codexScrollback?: boolean;
  automaticSessionRecap?: boolean;
  runtimeLifecycle?: import('../runtime-lifecycle-settings.mjs').RuntimeLifecycleSettings;
  workspaceVersionLimits?: { maxFiles: number; maxTotalMB: number };
  agentSettings?: {
    disabled?: string[];
  };
  autoMemory?: {
    enabled?: boolean;
    extractionEnabled?: boolean;
    extractionIntervalTurns?: number;
    pastContextSearchEnabled?: boolean;
    dreamEnabled?: boolean;
    dreamMinHours?: number;
    dreamMinSessions?: number;
  };
  advanced?: {
    moss_auto_background_agents?: boolean;
    moss_bash_ast_permissions?: boolean;
    moss_hive_evidence?: boolean;
    moss_scratchpad?: boolean;
    moss_idle_session_cleanup?: boolean;
    moss_streaming_tool_execution?: boolean;
    moss_disable_nonstreaming_fallback?: boolean;
    moss_plan_mode_interview?: boolean;
    moss_fast_web_search?: boolean;
    moss_memory_learn_from_corrections?: boolean;
    moss_large_tool_result_protection?: boolean;
    moss_tool_result_budget_chars?: number;
    moss_mcp_output_token_limit?: number;
    moss_file_read_max_size_bytes?: number;
    moss_file_read_max_tokens?: number;
    moss_request_attribution_enabled?: boolean;
    moss_context_compaction_strategy?: 'proactive' | 'reactive';
    moss_session_debug_logging?: boolean;
  };
  managedRuntimes?: {
    node?: boolean;
    python?: boolean;
    git?: boolean;
  };
  appearance: {
    themeMode: 'dark' | 'light' | 'system';
    cssThemeId: string;
    uiFontSize?: number; codeFontSize?: number; uiFont?: string; contentFont?: string; codeFont?: string; contrast?: number;
    lightProfile?: AppearanceProfile; darkProfile?: AppearanceProfile; separateLightDark?: boolean;
    reduceMotion?: 'system' | 'always' | 'never'; translucentSidebar?: boolean;
    diffMarkers?: 'colors' | 'markers' | 'both'; pointerCursors?: boolean; fontSmoothing?: boolean;
    dockIcon?: 'default' | 'graphite' | 'inverted';
    toolDisplayMode: 'expanded' | 'collapsed' | 'merged';
    chatFontSize: number;
    chatLineHeight: number;
    chatMessageSpacing: number;
    showAssistantMessageBorder: boolean;
    showAssistantAvatar: boolean;
  };
  mcp?: {
    version?: number;
    servers?: Record<string, {
      enabled?: boolean;
      config?: McpServerConfig;
      updatedAt?: number;
    }>;
  };
  skillHub?: {
    apiBaseUrl?: string;
  };
  expertHub?: {
    baseUrl?: string;
  };
  agentMail?: {
    sessionMode?: 'fixed' | 'new';
    consumerId?: string;
    inboxSessionId?: string;
    inboxSessionIds?: Record<string, string>;
  };
  enterpriseAccount?: {
    serverUrl: string;
    credentialMode: 'password';
    userName: string;
    userEmail: string;
    userPassword: string;
    accessToken: string;
    workspace: string;
  };
  enterpriseAccountServerUrl: string;
  enterpriseAccountCredentialMode: 'password';
  enterpriseAccountUserName: string;
  // Legacy key name; stores either username or email for password login.
  enterpriseAccountUserEmail: string;
  enterpriseAccountUserPassword: string;
  enterpriseAccountAccessToken: string;
  enterpriseAccountWorkspace: string;
  settingsPath: string;
  settingsExists: boolean;
  settingsLoaded: boolean;
  settingsParseError: string;
  appearancePersisted?: boolean;
  settingsRevision?: number;
  skippedSessionCount?: number;
  coordinatorMode?: boolean;
};

export type ManagedRuntimeEntry = {
  path?: string;
  installed?: boolean;
  skipped?: boolean;
  resourceAvailable?: boolean;
};

export type ManagedRuntimeStatus = {
  node: ManagedRuntimeEntry;
  python: ManagedRuntimeEntry;
  git: ManagedRuntimeEntry;
  registryPath: string;
  resourcesRoot: string;
  installing?: boolean;
};

export type AppDiscoveryPreferences = { sections: { installed: string; marketplace: string } };
export type MarketNotice = {
  eventId: string; appId: string; kind: 'new' | 'update'; displayName: string; summary: string;
  currentVersion?: string; targetVersion: string; detectedAt: number; localModification?: boolean;
};
export type MarketNotices = { revision: number; notices: MarketNotice[]; prompt?: string[]; open?: string[] };
export type AppDiscoveryPreferenceUpdate = { action?: 'section'; surface?: 'installed' | 'marketplace'; section?: string };

export type BuiltinApp = { id: string; version: string; displayName: string; description: string; installed: boolean; installedVersion?: string | null; error: string | null };

export type StoredApp = {
  serverProvided?: boolean;
  enterprise?: { version: string; tools: string[]; prompts: string[]; skills: string[] };
  overview?: { description?: string; examples?: string[] };
  mcpPresentation?: { headline?: string; examples?: string[]; usage?: string };
  publisher?: { id: string; name: string };
  declaredSkills?: NonNullable<StoredApp['contributes']>['skills'];
  builtin?: boolean;
  discovery?: import('../../../packages/app-sdk/src/discovery.mjs').AppDiscoveryMetadata;
  connectorApp?: { id: string; capabilities: Array<'mcp' | 'cli' | 'skills'>; connection?: InstalledConnector | null };
  category?: string;
  keywords?: string[];
  id?: string;
  kind?: 'app';
  name: string;
  displayName?: string;
  title: string;
  description: string;
  icon: string;
  width: number;
  height: number;
  resizable: boolean;
  createdAt: number;
  updatedAt: number;
  versionCount?: number;
  latestVersionId?: string | null;
  latestVersion?: string | null;
  currentVersionId?: string | null;
  currentVersion?: string | null;
  publishedVersion?: string | null;
  packageStatus?: 'ready' | 'incompatible' | 'invalid';
  packageError?: string | null;
  requiredHostApi?: string | null;
  localModification?: Record<string, unknown> | null;
  marketplaceSource?: {
    catalogUrl: string;
    offlineKitMarker?: string;
    appId: string;
    version: string;
  };
  hasUi?: boolean;
  /** Builtin UI identifier, when the Host supplies the page instead of the App package. */
  uiBuiltin?: string | null;
  hasSettings?: boolean;
  hasBackend?: boolean;
  enabled?: boolean;
  grants?: string[];
  trust?: { status: 'unsigned' | 'untrusted' | 'trusted'; publisher?: { id: string; name: string } | null; keyId?: string } | null;
  backend?: {
    lifecycle: 'on-demand' | 'persistent';
    protocols?: string[];
    actions: Array<{ name: string }>;
  } | null;
  permissions?: string[];
  toolScope?: 'global' | 'session';
  toolLoading?: 'always' | 'on-demand';
  toolSelection?: 'app' | 'services';
  navigation?: import('../../../packages/app-sdk/src/index.mjs').AppNavigation;
  agentTools?: Array<{
    id: string;
    name?: string;
    serviceId?: string;
    title: string;
    description: string;
    effect: 'read' | 'write' | 'destructive';
    permission?: string;
  }>;
  mcpServices?: AppMcpServiceTools[];
  contributes?: {
    skills?: Array<{ id: string; title: string; description: string; path: string; cli?: string }>;
    services?: Array<{ id: string; title: string; description?: string }>;
    views?: Array<{ id: string; title: string; route: string; icon?: string; order?: number; permission?: string }>;
    settings?: import('../../../packages/app-sdk/src/index.mjs').AppSettingsContribution[];
    commands?: Array<Record<string, any>>;
    tools?: Array<Record<string, any>>;
    resourceProviders?: Array<Record<string, any>>;
    widgets?: Array<Record<string, any>>;
  } | null;
  configuration?: {
    schema?: Record<string, any> | null;
    secrets?: Record<string, any> | null;
  } | null;
  instances?: AppInstance[];
  runtimeStatus?: {
    state: 'stopped' | 'starting' | 'running' | 'stopping' | 'error' | 'crash-loop';
    error?: string;
  };
};

export type AppMcpServiceTools = {
  schemaRevision?: string;
  catalogStale?: boolean;
  catalogSource?: 'live' | 'cache' | 'unknown';
  checkedAt?: number;
  serviceId?: string;
  appId: string;
  instanceId: string;
  name: string;
  runtimeName: string;
  revision: string;
  status: 'app-disabled' | 'instance-disabled' | 'unauthorized' | 'disabled' | 'credentials-missing'
    | 'unchecked' | 'authorized' | 'connected' | 'needs-auth' | 'failed';
  tools: Array<{ name: string; description: string; disabled: boolean }>;
  error?: string;
  truncated?: boolean;
};

export type AppInstance = {
  id: string;
  appId: string;
  displayName: string;
  config: Record<string, any>;
  secretRefs?: Record<string, { configured: boolean; masked: string }>;
  enabled: boolean;
  status?: { state: 'stopped' | 'starting' | 'running' | 'stopping' | 'error' | 'crash-loop'; lastError?: string | null } | null;
};

export type AppVersion = {
  id: string;
  version: string;
  createdAt: number;
  reason: string;
  note: string;
  marketplaceSource?: {
    catalogUrl: string;
    offlineKitMarker?: string;
    appId: string;
    version: string;
  } | null;
  description: string;
  width: number;
  height: number;
  resizable: boolean;
  isCurrent?: boolean;
  isLatest?: boolean;
  kind?: 'app';
  hasUi?: boolean;
  hasBackend?: boolean;
  checksumStatus?: string;
};

export type AppInstallProgress = {
  downloadJobId?: string;
  source: 'local' | 'marketplace' | 'offline-kit';
  appId: string;
  version?: string;
  fileName?: string;
  phase: 'preparing' | 'downloaded' | 'downloading' | 'verifying' | 'extracting' | 'validating' | 'awaiting-permission' | 'installing' | 'activating' | 'rolling-back' | 'completed' | 'error' | 'canceled';
  receivedBytes?: number;
  totalBytes?: number | null;
  error?: string;
};

export type AppMarketplaceArtifact = {
  fileName: string;
  downloadUrl: string;
  sha256: string;
  size: number;
  signed: boolean;
  publisherId: string;
  keyId: string;
};

export type AppMarketplaceVersion = {
  connector?: boolean;
  downloadJob?: { id: string; state: string; receivedBytes: number; totalBytes: number };
  version: string;
  hostApi: string;
  platforms: string[];
  permissions: string[];
  publishedAt: string;
  releaseNotes: string;
  artifact: AppMarketplaceArtifact | null;
  artifacts?: Record<string, AppMarketplaceArtifact>;
  offlineKits?: Record<string, { fileName: string; size: number; sha256: string }>;
  platformCompatible?: boolean;
  hostCompatible?: boolean;
};

export type AppMarketplaceEntry = {
  discovery?: import('../../../packages/app-sdk/src/discovery.mjs').AppDiscoveryMetadata;
  category?: string;
  id: string;
  displayName: string;
  summary: string;
  description?: string;
  publisher: { id: string; name: string } | null;
  categories: string[];
  keywords?: string[];
  featured: boolean;
  iconUrl: string;
  detailUrl: string;
  latestVersion: string;
  latest: AppMarketplaceVersion;
  installedVersion: string | null;
  localModification?: boolean;
  updateAvailable: boolean;
  platformCompatible: boolean;
  hostCompatible: boolean;
};

export type AppMarketplaceDetail = Omit<AppMarketplaceEntry, 'detailUrl' | 'latest' | 'installedVersion' | 'updateAvailable' | 'platformCompatible' | 'hostCompatible'> & {
  homepage: string;
  repository: string;
  license: string;
  versions: AppMarketplaceVersion[];
  warning?: string;
};

export type AppMarketplaceCatalog = {
  schemaVersion: 1;
  catalogId: string;
  displayName: string;
  generatedAt: string;
  sourceUrl: string;
  fetchedAt: number;
  cached: boolean;
  warning: string;
  platform: string;
  hostApiVersion: string;
  apps: AppMarketplaceEntry[];
};

export type FileTreeNode = {
  id: string;
  name: string;
  type: 'folder' | 'file';
  path: string;
  children?: FileTreeNode[];
};

export type WorkspacePreviewContentType =
  | 'markdown'
  | 'html'
  | 'image'
  | 'pdf'
  | 'diff'
  | 'word'
  | 'excel'
  | 'ppt'
  | 'url'
  | 'text'
  | 'code'
  | 'ofv'
  | 'unsupported';

export type WorkspacePreviewData = {
  path: string;
  relativePath: string;
  content: string;
  size?: number;
  truncated?: boolean;
  contentType: WorkspacePreviewContentType;
  language?: string;
  mimeType?: string;
  metadata?: Record<string, unknown>;
};

export type PreviewOpenPayload =
  | { file: WorkspacePreviewData }
  | {
      content: string;
      contentType: WorkspacePreviewContentType;
      metadata?: Record<string, unknown>;
    };

export type PresentationResource = {
  dirty?: boolean;
  creation?: Record<string, unknown>;
  bindings?: Array<{ turnId?: string; sourceToolUseId?: string; role?: string }>;
  isResult?: boolean;
  id: string; kind: string; title: string; revision: string; view?: string;
  source: { type: string; path?: string; remote?: boolean; workspacePath?: string; uri?: string; appId?: string; route?: string; tabId?: string; memberIds?: string[]; observationId?: string };
  capabilities: { preview: boolean; edit: boolean; popout: boolean };
  location?: { line?: number; column?: number; page?: number; text?: string; occurrence?: number; sheet?: string; range?: string };
  sequence?: number;
  availability?: string; updatedAt?: number;
};
export type PresentationSnapshot = {
  sessionId: string; epoch: string; version: number;
  state: { visible: boolean; activeId: string; activeOrigin: string; userIntentVersion?: number; autoFollow: boolean; pinnedId: string | null; dirty: boolean; openedIds: string[]; unreadIds?: string[]; back: string[]; turnId: string | null };
  resources: PresentationResource[];
  results?: PresentationResult[];
  request?: { requestId: string; artifactId: string; revision: string; epoch: string };
};
export type PresentationResult = { schema?: string; request_id?: string; ok: boolean; error?: string; presentation?: { state: string; reason?: string }; items?: unknown[] };

export type PreviewHistoryTarget = {
  contentType: WorkspacePreviewContentType;
  filePath?: string;
  workspace?: string;
  fileName?: string;
  title?: string;
  language?: string;
  conversationId?: string;
};

export type PreviewSnapshotInfo = {
  id: string;
  label: string;
  createdAt: number;
  size: number;
  contentType: WorkspacePreviewContentType;
  fileName?: string;
  filePath?: string;
};

export type WorkspaceVersion = {
  id: string;
  number: number;
  tag: string;
  alias: string;
  label: string;
  kind: 'manual' | 'backup' | 'restore';
  createdAt: number;
  fileCount: number;
  changedFiles: number;
  restoredFrom?: string;
};
export type WorkspaceVersionFile = { path: string; size: number; mode: string; oid: string };
export type WorkspaceVersionChange = { path: string; status: 'added' | 'modified' | 'deleted' };
export type WorkspaceVersionExclusion = { path: string; reason: string };
export type WorkspaceVersionStatus = {
  supported: boolean;
  reason?: string;
  workspace?: string;
  versions?: WorkspaceVersion[];
  nextTag?: string;
  changes?: WorkspaceVersionChange[];
  excluded?: WorkspaceVersionExclusion[];
  fileCount?: number;
  busyReason?: string | null;
  interruptedRestore?: { backupId: string; targetId: string; createdAt: number } | null;
};
export type WorkspaceRestorePlan = {
  version: WorkspaceVersion;
  token: string;
  changes: WorkspaceVersionChange[];
  excluded: WorkspaceVersionExclusion[];
};

export type BrowserConnectorAuthContext = {
  connectorId: string;
  serverName: string;
  displayName?: string;
  tokenParam?: string;
  allowedHosts?: string[];
};

export type BrowserMcpAuthContext = {
  serverName: string;
  displayName?: string;
};

export type BrowserTabState = {
  certificate?: { origin: string; fingerprint: string };
  id: string;
  title: string;
  url: string;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  devToolsOpen: boolean;
  isNativeBlank: boolean;
  error: string | null;
  connectorAuth?: BrowserConnectorAuthContext | null;
  mcpAuth?: BrowserMcpAuthContext | null;
};

export type BrowserState = {
  tabs: BrowserTabState[];
  activeTabId: string;
};

export type BrowserAuthNavigation = {
  id: string;
  sessionId: string;
  tabId: string;
  url: string;
  connectorAuth: BrowserConnectorAuthContext | null;
  mcpAuth: BrowserMcpAuthContext | null;
};

export type BrowserTabTarget = {
  sessionId?: string | null;
  tabId?: string;
};

export type BrowserOpenTabPayload = {
  sessionId?: string | null;
  url?: string;
  connectorAuth?: BrowserConnectorAuthContext | null;
  mcpAuth?: BrowserMcpAuthContext | null;
};

declare namespace JSX {
  interface IntrinsicElements {
    webview: any;
  }
}

export type BackgroundTaskInfo = {
  agentId?: string;
  managed?: boolean;
  orphaned?: boolean;
  instanceId?: string;
  version?: number;
  toolUseId?: string;
  stopReason?: 'client-quit';
  id: string;
  description: string;
  command: string;
  kind: 'shell' | 'monitor' | 'app';
  appId?: string;
  route?: string;
  status: 'pending' | 'starting' | 'running' | 'stopping' | 'stop_failed' | 'unknown' | 'paused' | 'completed' | 'failed' | 'killed' | 'cancelled' | 'interrupted';
  isBackgrounded: boolean;
  startTime: number | null;
  endTime: number | null;
  exitCode: number | null;
  totalTokens?: number;
  totalToolCalls?: number;
  result?: unknown;
  error?: string | null;
};


export type AppInstallationDisclosure = {
  type: 'app-installation'; appId: string; name: string; version: string; publisher: string;
  toolAvailability: string; notices: string[];
  permissions: Array<{ id: string; label: string; description: string }>;
  tools: Array<{ id: string; name?: string; title: string; description: string; effect: string; permission?: string; serviceId?: string }>;
  skills: Array<{ id: string; title: string; description: string }>;
  capabilities: {
    requires?: Array<{ protocol: string; optional?: boolean }>;
    provides?: Array<{ protocol: string; methods: Array<{ name: string; action: string; permission: string; resourceReadMethod?: string }> }>;
    usesTools?: Array<{ appId: string; tools: string[] }>;
  };
};
export type HostConfirmationRequest = {
  id: string; kind: string; title: string; message: string; detail: string;
  confirmLabel: string; cancelLabel: string; revision: string;
  originViewId: string | null; createdAt: number; expiresAt: number;
  disclosure?: AppInstallationDisclosure;
};
export type HostConfirmationSnapshot = { revision: number; requests: HostConfirmationRequest[] };

declare global {
  interface Window {
    mossDesktopShell?: {
      returnToLocal: () => Promise<void>;
      getPresentation: () => Promise<{ appearance: DesktopSettings['appearance']; panelLayout: string | null }>;
      updateAppearance: (appearance: DesktopSettings['appearance']) => Promise<DesktopSettings['appearance']>;
      onPresentation: (callback: (value: { appearance?: DesktopSettings['appearance']; panelLayout?: string | null }) => void) => () => void;
    };
    mossWeb?: { fileUrl: (path: string) => string; uploadFile: (file: File) => Promise<{ path: string; name: string }>; snapshot: any;
      mode?: 'server' | 'token'; tunnelMode?: boolean; account?: { userName: string; userEmail: string } | null; connectionStatus?: string; logout?: () => Promise<void>;
      managed?: boolean; generation?: number; pendingBrowserUrl?: string; authorizationWindow?: Window; identity?: { hostId: string; userId: string; generation?: number }; capabilities?: import('../shared/host-capabilities.mjs').HostCapabilities;
    };
    mossTerminal: {
      start: (payload: { requestId: string; cols: number; rows: number; restart?: boolean; resume?: boolean }) => Promise<{
        title: string; cwd: string; shell: string; status?: string; exitCode?: number; signal?: number;
        reason?: string; buffer?: string; sequence?: number; canResume?: boolean;
        cliExit?: { signal?: string; code?: number };
        issue?: { event: string; code?: number } | null;
      } | null>;
      terminate?: () => Promise<void>;
      write: (payload: { requestId: string; data: string }) => Promise<void>;
      resize: (payload: { requestId: string; cols: number; rows: number }) => Promise<void>;
      stop: (payload: { requestId: string }) => Promise<void>;
      detach?: (payload: { requestId: string }) => Promise<void>;
      diagnostics?: () => Promise<unknown>;
      onModel?: (callback: (payload: { requestId: string; issue: { event: string; code?: number } | null }) => void) => () => void;
      onData: (callback: (payload: { requestId: string; data: string; sequence?: number }) => void) => () => void;
      onExit: (callback: (payload: { requestId: string; exitCode?: number; signal?: number; reason?: string; cliExit?: { signal?: string; code?: number } }) => void) => () => void;
    };
    agentDesktop: {
      computerUse: {
        status: () => Promise<ComputerUseStatus>;
        stop: () => Promise<ComputerUseStatus>;
        revoke: (bundleId: string) => Promise<ComputerUseStatus>;
        decide: (id: string, decision: 'session' | 'always' | 'deny') => Promise<void>;
        onChanged: (callback: (status: ComputerUseStatus) => void) => () => void;
      };
      logDownload: () => Promise<{ canceled: boolean; path?: string; error?: string }>;
      // 通用 IPC 方法
      /** @deprecated Renderer code should use named methods below. Kept for compatibility. */
      ipcInvoke: (channel: string, payload?: any) => Promise<any>;
      ipcOn: (channel: string, callback: (payload: any) => void) => any;
      ipcOff: (channel: string, handler: any) => void;

      getStatus: () => Promise<any>;
      getCapabilities: () => Promise<import('../shared/host-capabilities.mjs').HostCapabilities>;
      screenCapture: {
        prepare?: () => Promise<void>;
        start: (payload?: { hideMoss?: boolean; requestId?: string; dark?: boolean }) =>
          Promise<{ name: string; path: string; size: number } | { files: { name: string; path: string; size: number }[] } | null>;
        abort: (requestId: string) => Promise<void>;
        onShortcut: (callback: (payload: { hideMoss: boolean }) => void) => () => void;
      };
      confirmations: {
        list: () => Promise<HostConfirmationSnapshot>;
        respond: (input: { id: string; revision: string; allowed: boolean }) => Promise<unknown>;
        onChanged: (callback: () => void) => () => void;
      };
      getManagedRuntimeStatus: () => Promise<ManagedRuntimeStatus>;
      ensureManagedRuntimes: (payload?: { node?: boolean; python?: boolean; git?: boolean }) => Promise<Record<string, unknown>>;
      getAuthDebug: () => Promise<any>;
      getSettings: () => Promise<DesktopSettings>;
      storage: {
        listArchives: () => Promise<ArchivedChat[]>;
        setArchived: (payload: { sessionId: string; archived: boolean }) => Promise<{ ok: boolean }>;
        onArchivesChanged: (callback: (payload: { ids: string[]; archived: boolean }) => void) => () => void;
        getOverview: (options?: { refresh?: boolean }) => Promise<StorageOverview>;
        cleanApp: (payload: { appId: string; mode: StorageAppMode; expectedVersion: string | null }) => Promise<{ removed: number }>;
        clearCaches: () => Promise<StorageCacheCleanupResult>;
        reviewChats: (payload: { days?: number; archivedOnly?: boolean; archivedIds?: string[] }) => Promise<StorageReview>;
        deleteChats: (payload: { token: string; ids: string[] }) => Promise<StorageCleanupResult>;
      };
      testModel: (payload: Pick<DesktopSettings, 'model' | 'url' | 'apiKey' | 'thinkingMode' | 'thinkingBudgetTokens'>) => Promise<{
        ok: boolean; status: number | null; durationMs: number; message: string;
        thinking: string;
      }>;
      listModels: (payload?: Partial<Pick<DesktopSettings, 'url' | 'apiKey'>> & { refresh?: boolean }) => Promise<import('../../../shared/model-list.mjs').ModelCatalog>;
      updateSettings: (payload: Partial<Omit<DesktopSettings, 'webSearch'>> & {
        webSearch?: Partial<NonNullable<DesktopSettings['webSearch']>>;
      }) => Promise<DesktopSettings>;
      probeWebSearch: () => Promise<DesktopSettings>;
      usage: {
        getOverview: () => Promise<UsageOverview>;
        getCloudOverview: () => Promise<CloudUsageOverview | null>;
        getSession: (payload: { sessionId: string }) => Promise<SessionRecordedUsage | null>;
      };

      memory: {
        dreamStatus: () => Promise<MemoryDreamStatus>;
        startDream: () => Promise<MemoryDreamStatus>;
        stopDream: () => Promise<MemoryDreamStatus>;
        getCatalog: () => Promise<MemoryCatalog>;
        readEntry: (payload:
          | { scope: 'global'; path: string; source?: 'local' | 'remote' }
          | { scope: 'project'; projectId: string; kind: 'overview' }
          | { scope: 'project'; projectId: string; kind: 'history'; sessionId: string }
          | { scope: 'session'; sessionId: string }
        ) => Promise<MemoryEntryContent>;
      };
      agentMail: {
        getStatus: () => Promise<AgentMailRuntimeStatus>;
        listPending: () => Promise<Array<Record<string, unknown>>>;
        list: (direction: 'inbox' | 'outbox', limit?: number) => Promise<{ messages: AgentMailMessage[] }>;
        delete: (messageIds: string[]) => Promise<{ messageIds: string[] }>;
        onStatusChanged: (callback: (payload: AgentMailRuntimeStatus) => void) => () => void;
      };
      authenticateRemoteServer: (payload: { serverUrl: string }) => Promise<DesktopSettings>;
      cancelRemoteServerAuthentication: () => Promise<{ canceled: boolean }>;
      getRemoteServerIdentity: () => Promise<{ userName: string; userEmail: string }>;
      authenticateMcpServer: (payload: { name: string; sessionId?: string | null }) => Promise<McpSettingsPayload>;
      submitMcpAuthCallback: (payload: { name: string; callbackUrl: string }) => Promise<{ ok: boolean }>;
      clearMcpServerAuth: (payload: { name: string }) => Promise<McpSettingsPayload>;
      onWorkModesChanged: (callback: () => void) => () => void;
      listWorkModes: () => Promise<WorkMode[]>;
      saveWorkMode: (mode: WorkModeDraft) => Promise<WorkMode>;
      deleteWorkMode: (id: string) => Promise<void>;
      workModeFromProject: (projectId: string) => Promise<WorkModeDraft>;
      listProjectTemplates: () => Promise<ProjectTemplate[]>;
      listProjects: (payload?: { includeArchived?: boolean }) => Promise<Project[]>;
      getProject: (payload: { projectId: string }) => Promise<Project>;
      previewProjectInstructions: (payload: { directory: string }) => Promise<string | null>;
      createProject: (payload: Partial<Project> & {
        name: string;
        instructions?: string;
        templateId?: string | null;
        connectorIds?: string[];
        expertIds?: string[];
        skillIds?: string[];
      }) => Promise<Project>;
      projectResources: {
        (payload: { kind: 'skill' | 'expert' | 'app'; action: 'inspect'; id: string }): Promise<ProjectCreationDraft['resources'][number]>;
        (payload: { kind: 'skill' | 'expert' | 'app'; action?: 'list'; query?: string; page?: number; pageSize?: number }): Promise<{ resources: ProjectCreationDraft['resources']; total: number; hasMore: boolean; warning?: string }>;
      };
      projectCreation: {
        getDraft: (payload: { draftId?: string; sessionId?: string }) => Promise<ProjectCreationDraft | null>;
        confirm: (payload: { draftId: string; version: number }) => Promise<{ status: string; project?: Project; draft?: ProjectCreationDraft }>;
        updateDraft: (payload: { draftId: string; version: number; patch: Partial<ProjectCreationDraft['project']> & { skillIds?: string[]; expertIds?: string[]; appIds?: string[] } }) => Promise<ProjectCreationDraft>;
        cancel: (payload: { draftId: string; version: number }) => Promise<{ ok: boolean; draft?: ProjectCreationDraft }>;
        onChanged: (callback: (draft: ProjectCreationDraft) => void) => () => void;
      };
      updateProject: (payload: { projectId: string; updates: Partial<Project> }) => Promise<Project>;
      archiveProject: (payload: { projectId: string }) => Promise<Project>;
      listProjectAssets: (payload: { projectId: string }) => Promise<ProjectAsset[]>;
      listProjectEvents: (payload: { projectId: string }) => Promise<ProjectEvent[]>;
      getProjectMemory: (payload: { projectId: string }) => Promise<ProjectMemory>;
      organizeProjectMemory: (payload: { projectId: string }) => Promise<ProjectMemoryMaintenance>;
      noteProjectMemory: (payload: { projectId: string; text?: string; kind?: 'fact' | 'agreement'; agreementId?: string; revoke?: boolean }) => Promise<unknown>;
      readProjectMemory: (payload: { projectId: string; action?: string; sourceId?: string; query?: string; limit?: number; offset?: number }) => Promise<unknown>;
      addProjectAsset: (payload: { projectId: string; sourcePath: string; fileName?: string; name?: string; description?: string; sourceType?: string; sourceSessionId?: string }) => Promise<ProjectAsset>;
      removeProjectAsset: (payload: { projectId: string; assetId: string }) => Promise<{ ok: boolean }>;
      listProjectTasks: (payload: { projectId: string }) => Promise<ProjectTask[]>;
      createProjectTask: (payload: {
        projectId: string;
        task: { prompt: string };
      }) => Promise<{ task: ProjectTask; session: SessionSummary }>;
      getProjectTask: (payload: { projectId: string; taskId: string }) => Promise<ProjectTask | null>;
      listSessions: () => Promise<SessionSummary[]>;
      searchSessions: (payload: { query: string; limit?: number }) => Promise<SessionSearchResult[]>;
      syncRemoteSessions: () => Promise<{ ok: boolean }>;
      worldRooms: (payload: {action:'list'|'select'; id?:string; legacy?: import('./lib/world-preferences').RoomLibrary}) =>
        Promise<import('./lib/world-preferences').RoomView>;
      onWorldRoomsChanged: (callback:()=>void)=>()=>void;
      createSession: (payload?: { workModeId?: string; projectId?: string; mode?: 'chat' | 'boss'; skillIds?: string[]; agentTeamsEnabled?: boolean; projectCreationMode?: boolean; worldRoom?: import('./lib/world-preferences').WorldContext; workspace?: string; title?: string; assistant_name?: string; connectorIds?: string[]; appIds?: string[]; appServiceIds?: string[]; permissionMode?: PermissionMode; agentMode?: 'local' | 'remote-direct'; model?: string }) => Promise<{ summary: SessionSummary; detail: SessionDetail }>;
      startSuggestedSession: (payload: {sessionId: string; toolUseId: string}) => Promise<{sessionId: string}>;
      forkSession: (payload: { sessionId: string }) => Promise<{ summary: SessionSummary; detail: SessionDetail }>;
      createSessionShare: (payload: { sessionId: string; name?: string }) => Promise<{ id: string; name: string; url: string; createdAt: number; expiresAt: number | null }>;
      openTerminal: (payload: { sessionId: string; action: 'terminal' | 'new' | 'resume' | 'claude' | 'codex' | 'opencode' }) => Promise<{ ok: boolean }>;
      getSession: (payload: { sessionId: string }) => Promise<SessionDetail>;
      getSessionState: (payload: { sessionId: string }) => Promise<SessionStateProbe>;
      getCompactionRequest: (payload: { sessionId: string; boundaryId: string }) => Promise<{
        request: { id: string; model?: string; startedAt?: string; status?: string; content: unknown; truncated?: boolean } | null;
        reason?: string;
      }>;
      getModelContext: (payload: { sessionId: string }) => Promise<ModelContextInfo | null>;
      getSessionEffort: (payload: { sessionId: string }) => Promise<SessionEffortConfiguration>;
      setSessionEffort: (payload: { sessionId: string; effort: EffortLevel | null }) => Promise<SessionEffortConfiguration>;
      setSessionModel: (payload: { sessionId: string; model: string | null; failedReplyId?: string }) => Promise<SessionDetail>;
      listSessionTasks: (payload: { sessionId: string }) => Promise<{ tasks: SessionTask[] }>;
      sendQueuedNow: (payload: { sessionId: string; workspace?: string; turnId: string; targetId: string; items: SendRequest[] }) => Promise<{ status: 'nothing_waiting' | 'blocked' | 'finished'; completedCommands?: string[] }>;
      sessionRecap: (payload: { sessionId: string; id: string; cancel?: boolean; refresh?: boolean; dismiss?: boolean }) => Promise<{ text: string; turns: number; incomplete?: boolean } | null>;
      retrySessionSave: (payload: { sessionId: string }) => Promise<void>;
      getBookmarks: (payload: { sessionId: string }) => Promise<{ messageId: string; addedAt: number }[]>;
      setBookmark: (payload: { sessionId: string; messageId: string; saved: boolean }) => Promise<void>;
      onBookmarksChanged: (callback: (payload: { sessionId: string }) => void) => () => void;
      getSessionChanges: (payload: { sessionId: string; filePath?: string }) => Promise<SessionChanges>;
      getTurnChanges: (payload: { sessionId: string }) => Promise<TurnChangesPayload>;
      getObservationDiff: (payload: { sessionId: string; observationId: string; filePath: string }) => Promise<TurnFileChange>;
      onTurnObservation: (callback: (payload: { sessionId: string }) => void) => () => void;
      previewTurnRewind: (payload: { sessionId: string; userMessageId: string }) => Promise<TurnRewindPreview>;
      rewindTurn: (payload: { sessionId: string; userMessageId: string }) => Promise<{
        ok: boolean;
        userMessageId: string;
        restoredFiles: string[];
        skippedLinks?: number;
        removedHistoryEvents: number;
        sessionEventRecorded: boolean;
      }>;
      updateSession: (payload: { sessionId: string; title: string }) => Promise<SessionDetail>;
      setSessionToolDisplayMode: (payload: {
        sessionId: string;
        mode: 'expanded' | 'collapsed' | 'merged' | null;
      }) => Promise<SessionSummary>;
      setSessionPermissionMode: (payload: {
        sessionId: string;
        mode: PermissionMode;
      }) => Promise<SessionSummary>;
      deleteSession: (payload: { sessionId: string }) => Promise<{ ok: boolean }>;
      setSessionApps: (payload: { sessionId: string } & ({ appIds: string[]; appServiceIds?: string[] } | { toggleAppId: string } | { toggleServiceId: string } | { serviceAppId: string; appServiceIds: string[] })) => Promise<{ success?: boolean; data?: SessionDetail & { skippedBusyRuntime?: boolean }; error?: string }>;
      selectAppResource: (payload: { sessionId?: string; providerId: string }) => Promise<{ appId: string; data?: SessionDetail }>;
      setSessionConnectors: (payload: { sessionId: string; connectorIds: string[] }) => Promise<{ success?: boolean; data?: SessionDetail & { skippedBusyRuntime?: boolean }; error?: string }>;
      listWorkspaces: (payload?: { query?: string; limit?: number }) => Promise<WorkspaceLocation[]>;
      createWorkspace: (payload: { name: string }) => Promise<WorkspaceLocation>;
      touchWorkspace: (payload: { path: string }) => Promise<WorkspaceLocation>;
      agentTeams: {
        memberHistory: (payload: { sessionId: string; incarnationId: string; memberId: string; frame: number }) => Promise<{ history: AgentEvent[] }>;
        list: (payload: { sessionId: string }) => Promise<AgentTeamsSessionState>;
        refresh: (payload: { sessionId: string }) => Promise<AgentTeamsSessionState>;
        onChanged: (callback: (payload: AgentTeamsSessionState) => void) => () => void;
      };
      agents: {
        list: (payload?: { sessionId?: string; workspace?: string }) => Promise<DesktopAgentCatalog>;
        read: (payload: { scope: 'user' | 'project'; fileName: string; sessionId?: string; workspace?: string }) => Promise<DesktopAgentDraft & { fileName: string }>;
        create: (payload: DesktopAgentDraft & { sessionId?: string; workspace?: string }) => Promise<DesktopAgentCatalog>;
        update: (payload: DesktopAgentDraft & {
          previousScope: 'user' | 'project';
          previousFileName: string;
          sessionId?: string;
          workspace?: string;
        }) => Promise<DesktopAgentCatalog>;
        delete: (payload: { scope: 'user' | 'project'; fileName: string; sessionId?: string; workspace?: string }) => Promise<DesktopAgentCatalog>;
        setEnabled: (payload: { agentType: string; enabled: boolean; sessionId?: string; workspace?: string }) => Promise<DesktopAgentCatalog>;
        onChanged: (callback: (payload: { reason?: string; agentType?: string }) => void) => () => void;
      };
      setConnectorAuthStatus: (payload: { sessionId: string; connectorId: string; connectorName?: string; status: 'pending' | 'success' | 'failed'; message?: string }) => Promise<SessionDetail>;
      listConnectors: () => Promise<{ success?: boolean; data?: { connectors: ConnectorCatalogItem[]; installed: InstalledConnector[]; catalogPath: string; installedDir: string; updatedAt: number }; error?: string }>;
      getInstalledConnectors: () => Promise<{ success?: boolean; data?: InstalledConnector[]; error?: string }>;
      refreshConnectorCliStatus: (payload: { id: string }) => Promise<{ success?: boolean; data?: { connector: InstalledConnector; connected: boolean; changed: boolean; connectionChanged: boolean }; error?: string }>;
      installConnector: (payload: { id: string }) => Promise<{ success?: boolean; data?: { connector?: InstalledConnector; cli?: Record<string, any> | null }; error?: string }>;
      uninstallConnector: (payload: { id: string }) => Promise<{ success?: boolean; data?: { ok: boolean; id: string }; error?: string }>;
      saveConnectorMcpToken: (payload: { connectorId: string; serverName: string; token?: string; url?: string }) => Promise<{ success?: boolean; data?: { ok: boolean; connectorId: string; serverName: string }; error?: string }>;
      saveConnectorCredentials: (payload: { connectorId: string; values: Record<string, string> }) => Promise<{ success?: boolean; data?: { ok: boolean; connectorId: string; configuredFields: string[]; requiresAuthentication?: boolean }; error?: string }>;
      provisionConnectorCredentials: (payload: { connectorId: string }) => Promise<{ success?: boolean; data?: { ok: boolean; connectorId: string; configuredFields: string[]; provisioned: boolean }; error?: string }>;
      pickDirectory: () => Promise<string | null>;
      pickFiles: (onLocalFiles?: (files: File[]) => void) => Promise<Array<{ name: string; path: string }>>;
      setSessionWorkspace: (payload: { sessionId: string; workspace: string }) => Promise<SessionDetail>;
      openWorkspace: (payload: { sessionId: string }) => Promise<{ ok: boolean }>;
      copyFileToWorkspace: (payload: { sessionId: string; sourcePath: string; fileName: string }) => Promise<{ path: string } | { error: string }>;
      /** Resolves after the turn completes; transport/runtime errors reject. */
      send: (payload: SendRequest) => Promise<SendResult>;
      getSessionPluginCatalog: (payload: { sessionId: string }) => Promise<{
        tools: Array<{ id: string; name: string; title: string; description?: string; source?: string; appId?: string }>;
        skills: Array<{ id: string; name: string; displayName?: string; description?: string; icon?: string; source?: string }>;
        experts?: Array<{ id: string; name: string; displayName?: string; description?: string; avatar?: string; emoji?: string }>;
        apps?: Array<{ id: string; name?: string; displayName?: string; description?: string; icon?: string }>;
      }>;
      sessionInteraction: (payload: { sessionId: string; action: 'steer' | 'side_question' | 'cancel_side' | 'inspect'; id: string; prompt?: string; details?: import('./lib/session-interactions').InteractionDetails }) => Promise<{ status: string; id: string }>;
      approvePlan: (payload: SessionRequest & { requestedAt?: number }) => Promise<PlanDecisionResult>;
      rejectPlan: (payload: SessionRequest & { requestedAt?: number; feedback?: string }) => Promise<PlanDecisionResult>;
      answerQuestion: (payload: AnswerQuestionRequest) => Promise<ControlResult>;
      rejectQuestion: (payload: RejectQuestionRequest) => Promise<ControlResult>;
      abort: (payload: AbortRequest) => Promise<AbortResult>;
      skillHub: SkillHubApi;
      expertHub: ExpertHubApi;
      sessionCron: SessionCronApi;
      operationDrafts: {
        list: () => Promise<OperationDraft[]>;
        get: (payload: { draftId: string }) => Promise<OperationDraft | null>;
        create: (payload: Partial<OperationDraft>) => Promise<OperationDraft>;
        update: (payload: { draftId: string; expectedRevision: number; patch: OperationDraftPatch }) => Promise<OperationDraft>;
        cancel: (payload: { draftId: string; expectedRevision: number }) => Promise<OperationDraft>;
        confirm: (payload: { draftId: string; expectedRevision: number }) => Promise<OperationDraft>;
        queryResult: (payload: { draftId: string }) => Promise<OperationDraft>;
        onChanged: (callback: (payload: { reason: string; draft: OperationDraft | null }) => void) => () => void;
      };
      getInstalledSkills: () => Promise<MarketplaceResponse<unknown[]>>;
      onConnectorsChanged: (callback: (payload: ConnectorsChangedEvent) => void) => () => void;
      appDiscovery: (payload: AppDiscoveryPreferenceUpdate) => Promise<AppDiscoveryPreferences>;
      connectorApp: (payload: { appId: string; action?: 'status' | 'refresh' | 'setup' | 'auth' | 'credentials' | 'provision'; values?: Record<string, string>; sessionId?: string }) => Promise<{ connector: InstalledConnector; auth?: { status?: string } }>;
      appMarketplace: {
        notices: (reason?: 'online') => Promise<MarketNotices>;
        noticeAction: (input: { mode: 'viewed' | 'ignore'; events: string[] }) => Promise<MarketNotices>;
        onNoticesChanged: (callback: (payload: MarketNotices) => void) => () => void;
        cancelDownload: (payload: { id: string }) => Promise<unknown>;
        saveOfflineKit: (payload: { appId: string; version: string; platform: string }) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string }>;
        list: (payload?: { forceRefresh?: boolean }) => Promise<AppMarketplaceCatalog>;
        getDetails: (payload: { appId: string; forceRefresh?: boolean }) => Promise<AppMarketplaceDetail>;
        install: (payload: { appId: string; version?: string; packageType?: 'online' | 'full'; acceptPermissions?: boolean }) => Promise<{
          ok: boolean;
          alreadyInstalled?: boolean;
          canceled?: boolean;
          requiresPermissionApproval?: boolean;
          permissions?: string[];
          appId: string;
          version: string;
          app?: StoredApp;
        }>;
      };
      listServerApps: () => Promise<StoredApp[]>;
      listApps: (options?: { appId: string }) => Promise<StoredApp[]>;
      listBuiltinApps: () => Promise<BuiltinApp[]>;
      restoreBuiltinApp: (payload: { id: string }) => Promise<{ ok: boolean; error?: string }>;
      importLegacyBuddy: (payload: { name: string; personality: string; hatchedAt: number; userId?: string }) => Promise<unknown>;
      inspectAppMcpTools: (payload: { appId: string; instanceId: string; name: string; revision: string }) => Promise<AppMcpServiceTools>;
      manageAppMcp: <Method extends 'servers.list' | 'servers.save' | 'servers.inspect' | 'auth.start' | 'auth.clear'>(payload: {
        appId: string; instanceId: string; version: string; method: Method;
        input: import('../../../packages/app-sdk/src/mcp/index.mjs').McpHostInputMap[Method];
      }) => Promise<import('../../../packages/app-sdk/src/mcp/index.mjs').McpHostOutputMap[Method]>;
      diagnostics: {
        status(): Promise<boolean>;
        configure(value: boolean): Promise<boolean>;
        renderer(value: { at: number; durationMs: number }): Promise<void>;
        list(): Promise<StallRecord[]>;
        export(ids: string[]): Promise<string>;
        onChanged(callback: (enabled: boolean) => void): () => void;
      };
      resourceMonitor: {
        getSnapshot: (payload?: { since?: number; active?: boolean }) => Promise<import('./lib/resource-monitor-types').ResourceMonitorSnapshot>;
        releaseBackend: (payload: { appId: string; leaseId: string }) => Promise<void>;
        release: () => Promise<void>;
      };
      listAppVersions: (payload: { name: string }) => Promise<AppVersion[]>;
      launchApp: (payload: { name: string }) => Promise<{ ok: boolean; error?: string }>;
      openEmbeddedApp: (payload: { settingId?: string; version?: string; name: string; previewRef?: string; sessionId?: string; workspace?: string }) => Promise<{
        ok: boolean;
        error?: string;
        embedId?: string;
        url?: string;
        preload?: string;
        app?: {
          id: string;
          name: string;
          displayName: string;
          description: string;
        };
      }>;
      attachEmbeddedApp: (payload: { embedId: string; webContentsId: number }) => Promise<{ ok: boolean; error?: string }>;
      closeEmbeddedApp: (payload: { embedId: string }) => Promise<{ ok: boolean; error?: string }>;
      rollbackApp: (payload: { name: string; versionId: string }) => Promise<{ ok: boolean; app: StoredApp; error?: string }>;
      deleteApp: (payload: { name: string; deleteData?: boolean; deleteCredentials?: boolean }) => Promise<{ ok: boolean; error?: string }>;
      installAppArchive: (payload?: { filePath: string }) => Promise<{ ok: boolean; canceled?: boolean; app?: StoredApp; error?: string }>;
      getAppInstallProgress: () => Promise<AppInstallProgress[]>;
      onAppInstallProgress: (callback: (progress: AppInstallProgress) => void) => () => void;
      openAppResource: (uri: string) => Promise<{ opened: boolean }>;
      getAppRuntimeState: (payload: { appId: string }) => Promise<any>;
      readAppSkill: (payload: { appId: string; skillId: string }) => Promise<{ title: string; content: string }>;
      appSettingsForm: (payload: { appId: string; version: string; settingId: string; operation: 'read' | 'save' | 'browser'; values?: Record<string, unknown> }) => Promise<{ schema: Record<string, any>; values: Record<string, any>; configuredFields?: string[] }>;
      setAppToolScope: (payload: { appId: string; scope: 'global' | 'session' | null; loading?: 'always' | 'on-demand' | null }) => Promise<{ scope: 'global' | 'session' }>;
      appToolCallPolicies: (payload: { appId: string; identity?: { kind: 'app'; contributionId: string } | { kind: 'mcp'; instanceId: string; server: string; serviceId?: string; toolName: string }; mode?: 'normal' | 'draft' }) => Promise<Record<string, 'draft'> | null>;
      listAppResources: (payload: {sessionId?:string;workspace?:string;query?:string;offset?:number}) => Promise<{items:import('./lib/app-composer').AppComposerResource[];providers:Array<{id:string;title:string}>}>;
      getAppAuthoring: () => Promise<{available:boolean;reason:string|null;provider:{id:string;appId:string}|null}>;
      prepareAppAuthoring: (appId:string) => Promise<{ok:boolean}>;
      getAppAuthoringContext: (sessionId:string) => Promise<{providerId:string;intent:'create'|'edit'|'use';ref:Record<string,unknown>}|null>;
      onAppAuthoringOperation: (callback:(payload:{sessionId:string})=>void) => () => void;
      getAppAuthoringOperations: (sessionId:string) => Promise<Array<{operationRef:string;kind:string;status:string;result?:Record<string,unknown>;error?:string}>>;
      cancelAppAuthoringOperation: (sessionId:string,operationRef:string) => Promise<unknown>;
      onAppComposerBound: (callback:(payload:{sessionId:string;context:{providerId:string;intent:'create'|'edit'|'use';ref:Record<string,unknown>}})=>void) => () => void;
      prepareAppResource: (payload: {sessionId?:string;context:{providerId:string;intent:string;ref?:unknown};sessionId?:string;workspace?:string}) => Promise<any>;
      onAppPrepareComposer: (callback: (payload: {sessionId?:string;context:{providerId:string;intent:'create'|'edit'|'use';ref?:any};title:string;prompt:string;route?:string;workspace?:string;appId:string}) => void) => () => void;
      listAppCommands: (payload: {sessionId?: string}) => Promise<Array<{id:string;name:string;description:string}>>;
      listAppContributions: (payload?: { appId?: string; kinds?: string[]; includeUnavailable?: boolean; loadSchemas?: boolean }) => Promise<Record<string, any[]>>;
      invokeAppContribution: (payload: { kind: 'commands' | 'resourceProviders'; id: string; input?: unknown; instanceId?: string; requestId?: string; timeoutMs?: number }) => Promise<unknown>;
      setAppEnabled: (payload: { appId: string; enabled: boolean }) => Promise<any>;
      setAppGrants: (payload: { appId: string; grants: string[] }) => Promise<any>;
      listAppInstances: (payload: { appId: string }) => Promise<AppInstance[]>;
      updateAppInstance: (payload: { appId: string; instanceId: string; displayName?: string; config?: Record<string, any>; secrets?: Record<string, string> }) => Promise<AppInstance>;
      setAppInstanceEnabled: (payload: { appId: string; instanceId: string; enabled: boolean }) => Promise<any>;
      clearAppInstanceCredentials: (payload: { appId: string; instanceId: string }) => Promise<any>;
      restartAppInstance: (payload: { appId: string; instanceId: string }) => Promise<any>;
      getAppInstanceLogs: (payload: { appId: string; instanceId: string; limit?: number }) => Promise<any[]>;
      listWorkspaceDir: (payload: { sessionId: string; dirPath?: string }) => Promise<any>;
      readWorkspaceFile: (payload: { sessionId: string; filePath: string }) => Promise<WorkspacePreviewData>;
      document: {
        convert: (payload: { filePath: string; to: 'libreoffice-pdf' | 'markdown' | 'word-html' | 'excel-json' | 'ppt-json' | 'pptx-arraybuffer' }) => Promise<any>;
        libreOffice: {
          isAvailable: () => Promise<boolean>;
        };
      };
      libreOffice: {
        checkInstalled: () => Promise<any>;
        install: () => Promise<any>;
        installFromLocalFile: (payload: { filePath: string }) => Promise<any>;
        uninstall: () => Promise<any>;
        getInstallState: () => Promise<any>;
        onInstallProgress: (callback: (payload: { phase: string; percent?: number }) => void) => () => void;
        onInstallResult: (callback: (payload: { success: boolean; msg?: string }) => void) => () => void;
      };
      previewHistory: {
        list: (payload: { target: PreviewHistoryTarget }) => Promise<PreviewSnapshotInfo[]>;
        save: (payload: { target: PreviewHistoryTarget; content: string }) => Promise<PreviewSnapshotInfo>;
        getContent: (payload: { target: PreviewHistoryTarget; snapshotId: string }) => Promise<{ snapshot: PreviewSnapshotInfo; content: string } | null>;
      };
      preview: {
        resolveFiles: (payload: { sessionId: string; paths: string[] }) => Promise<OutputFileResolution[]>;
        readFile: (payload: { sessionId?: string; filePath: string }) => Promise<WorkspacePreviewData>;
        open: (payload: PreviewOpenPayload) => Promise<{ ok: boolean }>;
        sync: (payload: { files: WorkspacePreviewData[] }) => Promise<{ ok: boolean }>;
        ready: () => Promise<{ ok: boolean }>;
        close: () => Promise<{ ok: boolean }>;
        onOpen: (callback: (payload: PreviewOpenPayload) => void) => () => void;
        onSync: (callback: (payload: { files: WorkspacePreviewData[] }) => void) => () => void;
      };
      previewDocument: {
        acquire(input: { sessionId: string; filePath: string; clientId: string; takeOwnership?: boolean }): Promise<PreviewDocumentState>;
        update(input: { id: string; generation: number; clientId: string; content: string; diskContent?: string; resolution?: 'keep' | 'reload' }): Promise<PreviewDocumentState>;
        save(input: { id: string; generation: number; clientId: string; sessionId: string }): Promise<{ state: PreviewDocumentState; file: WorkspacePreviewData }>;
        acknowledge(input: { id: string; transferId: string; clientId: string }): Promise<unknown>;
        release(input: { id: string; generation: number; clientId: string }): Promise<unknown>;
        on(event: string, callback: (payload: PreviewDocumentState & { transferId?: string; released?: boolean }) => void): () => void;
      };
      presentation: {
        onResult(callback: (payload: { sessionId: string; result: PresentationResult }) => void): () => void;
        refresh(input: { sessionId: string; activeOnly?: boolean }): Promise<PresentationSnapshot>;
        resolve: (payload: { sessionId: string; references: string[] }) => Promise<Array<{ reference: string; available: boolean; kind?: string }>>;
        snapshot: (payload: { sessionId?: string | null; activate?: boolean }) => Promise<PresentationSnapshot | null>;
        action: (payload: { sessionId: string; action: { type: string; id?: string; value?: boolean } }) => Promise<PresentationSnapshot>;
        open: (payload: { sessionId: string; input: { items: Array<{ path?: string; resource_uri?: string; artifact_id?: string; title?: string; role?: string; view?: string }>; mode?: string } }) => Promise<PresentationResult>;
        load: (payload: { sessionId: string; artifactId: string }) => Promise<{ resource: PresentationResource; file: WorkspacePreviewData | null; epoch: string }>;
        acknowledge: (payload: { sessionId: string; requestId: string; revision: string; epoch: string; state: 'shown' | 'error'; error?: string }) => Promise<{ accepted: boolean }>;
        popout: (payload: { sessionId: string; artifactId: string }) => Promise<{ ok: boolean }>;
        onChanged: (callback: (snapshot: PresentationSnapshot) => void) => () => void;
      };
      browser: {
        getState: (payload: { sessionId?: string | null; existingOnly?: boolean }) => Promise<BrowserState>;
        openTab: (payload: BrowserOpenTabPayload) => Promise<BrowserState>;
        activateTab: (payload: BrowserTabTarget & { tabId: string }) => Promise<BrowserState>;
        closeTab: (payload: BrowserTabTarget & { tabId: string }) => Promise<BrowserState>;
        navigate: (payload: BrowserTabTarget & { url: string }) => Promise<BrowserState>;
        goBack: (payload: BrowserTabTarget) => Promise<BrowserState>;
        goForward: (payload: BrowserTabTarget) => Promise<BrowserState>;
        reload: (payload: BrowserTabTarget) => Promise<BrowserState>;
        stop: (payload: BrowserTabTarget) => Promise<BrowserState>;
        toggleDevTools: (payload: BrowserTabTarget) => Promise<BrowserState>;
        trustCertificate?: (payload: BrowserTabTarget) => Promise<BrowserState>;
        completeAuth: (payload: BrowserTabTarget & {
          title?: string;
          authKind?: "connector" | "mcp";
          serverName?: string;
          eventId?: string;
        }) => Promise<BrowserState>;
        getPendingAuthNavigations: (payload: { sessionId?: string | null }) => Promise<BrowserAuthNavigation[]>;
        ackAuthNavigation: (payload: { sessionId?: string | null; eventId: string }) => Promise<{ ok: boolean }>;
        setHost: (payload: {
          sessionId?: string | null;
          visible: boolean;
          bounds?: { x: number; y: number; width: number; height: number };
        }) => void;
        onOpen: (callback: (payload: {
          url: string;
          sessionId?: string | null;
          alreadyOpened?: boolean;
          connectorAuth?: {
            connectorId: string;
            serverName: string;
            displayName?: string;
            tokenParam?: string;
            allowedHosts?: string[];
          } | null;
          mcpAuth?: {
            serverName: string;
            displayName?: string;
          } | null;
        }) => void) => () => void;
        onState: (callback: (payload: { sessionId: string; state: BrowserState }) => void) => () => void;
        onAuthNavigation: (callback: (payload: BrowserAuthNavigation) => void) => () => void;
        onExternalUrl: (callback: (payload: { sessionId?: string; tabId?: string; url: string }) => void) => () => void;
      };
      onAppOpenSession: (callback: (payload: { sessionId: string; toolUseId?: string }) => void) => () => void;
      notifications: {
        list: () => Promise<AppNotification[]>;
        create: (notification: NewAppNotification, options?: { id?: string; now?: number }) => Promise<AppNotification>;
        importLegacy: (notifications: AppNotification[]) => Promise<AppNotification[]>;
        markRead: (id: string) => Promise<AppNotification[]>;
        markAllRead: () => Promise<AppNotification[]>;
        remove: (id: string) => Promise<AppNotification[]>;
        clear: () => Promise<AppNotification[]>;
        onChanged: (callback: (payload: {
          reason: string;
          notification?: AppNotification | null;
          notifications: AppNotification[];
        }) => void) => () => void;
      };
      decisions: {
        respond: (payload: { decisionId: string; allowed: boolean; choice?: string }) => Promise<{
          id: string;
          sessionId: string;
          status: string;
        }>;
      };
      workspace: {
        writeFile: (payload: { sessionId: string; filePath: string; content: string }) => Promise<WorkspacePreviewData>;
      };
      workspaceVersions: {
        status: (payload: { sessionId: string }) => Promise<WorkspaceVersionStatus>;
        save: (payload: { sessionId: string; label?: string }) => Promise<
          { created: true; version: WorkspaceVersion } | { created: false; reason: 'unchanged'; message: string }
        >;
        files: (payload: { sessionId: string; versionId: string }) => Promise<WorkspaceVersionFile[]>;
        previewFile: (payload: { sessionId: string; versionId: string; filePath: string }) => Promise<WorkspacePreviewData>;
        previewRestore: (payload: { sessionId: string; versionId: string }) => Promise<WorkspaceRestorePlan>;
        restore: (payload: { sessionId: string; versionId: string; token: string }) => Promise<{ version: WorkspaceVersion; unchanged?: boolean; backupVersion?: WorkspaceVersion }>;
      };
      shell: {
        openFile: (filePath: string) => Promise<string>;
        openExternal: (url: string) => Promise<{ ok: boolean }>;
        showItemInFolder: (filePath: string) => Promise<{ ok: boolean }>;
        saveFile: (payload: { sourcePath: string; defaultPath?: string }) => Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }>;
      };
      fs: {
        getImageBase64: (path: string) => Promise<string | null>;
        uploadFile?: (file: File, sessionId?: string) => Promise<{ path: string; name: string; pendingWorkspaceCopy?: true }>;
        getPathForFile: (file: File) => string;
        getFileMetadata: (path: string) => Promise<{ size: number; isFile?: boolean } | null>;
        getHomeDir: () => Promise<string>;
        createTempFile: (fileName: string) => Promise<string | null>;
        writeFile: (path: string, data: number[]) => Promise<boolean>;
        saveImageToWorkspace: (sessionId: string, fileName: string, data: number[]) => Promise<{ path: string } | { error: string }>;
        getAppIcon: () => Promise<string | null>;
      };
      listBackgroundTasks: (payload: { sessionId: string }) => Promise<{ tasks: BackgroundTaskInfo[]; unavailable?: boolean }>;
      getTaskOutput: (payload: { sessionId: string; taskId: string; maxBytes?: number }) => Promise<{ content: string; truncated: boolean }>;
      killTask: (payload: { sessionId: string; taskId: string }) => Promise<{ ok: boolean; error?: string }>;
      onBackgroundTasks: (callback: (payload: { sessionId: string; tasks: BackgroundTaskInfo[]; unavailable?: boolean }) => void) => () => void;
      onEvent: (callback: (payload: SessionEvent) => void) => () => void;
      onState: (callback: (payload: SessionStateEvent) => void) => () => void;
      /** Legacy channel without an active producer; current approvals use onQuestionRequest. */
      onPermission: (callback: (payload: unknown) => void) => () => void;
      onQuestionRequest: (callback: (payload: AskUserQuestionRequest) => void) => () => void;
      onQuestionResolved: (callback: (payload: { requestId: string; sessionId: string }) => void) => () => void;
      onSessionMeta: (callback: (payload: SessionSummary) => void) => () => void;
      onSessionHistory: (callback: (payload: SessionHistoryEvent) => void) => () => void;
      onSessionRemoved: (callback: (payload: { sessionId: string }) => void) => () => void;
      onWorkspaceChanged: (callback: (payload: any) => void) => () => void;
      onAppsChanged: (callback: (payload: any) => void) => () => void;
      onSettingsChanged: (callback: (payload: DesktopSettings) => void) => () => void;
      onProjectsChanged: (callback: (payload: { projectId?: string; reason?: string }) => void) => () => void;
      onAssistantsChanged: (callback: (payload: { reason?: string; expertId?: string; sourcePath?: string }) => void) => () => void;
      listCoordinatorTasks: (sessionId?: string) => Promise<{ tasks: CoordinatorTask[] }>;
      getWorkerResults: (payload: { sessionId: string }) => Promise<{ results: Record<string, WorkerSubagentResult> }>;
      setWorkerSummaries: (payload: { sessionId: string; workerSummariesJson: string | null }) => Promise<{ ok: boolean }>;
      cronList: () => Promise<CronTask[]>;
      cronDelete: (taskId: string) => Promise<{ ok: boolean; error?: string }>;
      getInstalledAssistants: () => Promise<{ success: boolean; data?: InstalledAssistant[]; error?: string }>;
      getAssistantContext: (assistantName: string) => Promise<{ success: boolean; data?: string; error?: string }>;
      getSkillInfosByIds: (skillIds: string[]) => Promise<{ success: boolean; data?: Array<{ id: string; name: string; path: string }>; error?: string }>;
      logWrite: (payload: { level?: string; category?: string; message: string; data?: unknown }) => Promise<void>;
      update: {
        getState: () => Promise<UpdateResponse>;
        check: () => Promise<UpdateResponse>;
        download: (params: { candidateId: string; full?: boolean }) => Promise<UpdateResponse>;
        cancel: () => Promise<UpdateResponse>;
        dismiss: (params: { version?: string }) => Promise<UpdateResponse>;
        setBackground: (params: { enabled: boolean }) => Promise<UpdateResponse>;
        skip: (params: { candidateId: string }) => Promise<UpdateResponse>;
        openDownloaded: (params: { downloadId: string }) => Promise<UpdateResponse>;
        showDownloaded: (params: { downloadId: string }) => Promise<UpdateResponse>;
        install: (params: { candidateId: string }) => Promise<UpdateResponse>;
        openReleasePage: () => Promise<UpdateResponse>;
        onOpenModal: (callback: () => void) => () => void;
        onState: (callback: (state: UpdateState) => void) => () => void;
      };
    };
  }
}

export type CoordinatorTask = {
  id: string;
  agentId: string | null;
  name: string;
  status: string;
  isIdle: boolean;
  description: string;
  color: string;
};

export type CronTask = {
  id: string;
  cron: string;
  prompt: string;
  createdAt: number;
  lastFiredAt?: number;
  recurring?: boolean;
  permanent?: boolean;
};

export type WorkerSubagentResult = {
  resultText: string | null;
  status: string;
  events: any[];
};

export type InstalledAssistant = {
  name: string;
  displayName: string;
  description: string;
  avatar: string;
  emoji: string;
  category: string;
  categories: string[];
  version: string;
  source: string;
  isBuiltin: boolean;
  isHubInstalled: boolean;
  tag: string;
  enabled: boolean;
  skills: string[];
  enabledSkills: string[];
};

// Update state is an authoritative main-process snapshot.
export type UpdateState = {
  revision: number;
  currentVersion: string;
  capabilities: { platform: string; arch: string; packageType: string; mode: 'manual' | 'nativeUpdater' | 'unsupported' | 'development' };
  phase: 'idle' | 'checking' | 'upToDate' | 'available' | 'downloading' | 'verifying' | 'downloaded' | 'staging' | 'preparingInstall' | 'installing' | 'error' | 'unsupported';
  version?: string;
  candidateId?: string;
  downloadId?: string;
  downloadPath?: string;
  recovery?: { version: string; path: string; downloadId: string };
  fileName?: string;
  fileSize?: number;
  notes?: string;
  reason?: string;
  error?: string;
  retry?: 'check' | 'download' | 'install';
  fullDownload?: boolean;
  deltaUnavailable?: boolean;
  releasePage: string;
  skipped?: boolean;
  prompt?: boolean;
  backgroundUpdates?: boolean;
  progress?: { transferred: number; total: number; percent: number; bytesPerSecond: number };
};
export type UpdateResponse = { success: boolean; data?: UpdateState; msg?: string };

export {};

export type StallRecord = { id: string; at: number; durationMs: number; kind: 'host' | 'renderer' | 'request'; operations: { method: string; start: number; end: number }[] };
