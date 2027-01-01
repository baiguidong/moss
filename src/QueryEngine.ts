import { runAppAgent, type AppAgentRunParams } from './services/appExecution/runAppAgent.js'
import { TurnInputQueue, type TurnInputState } from './utils/turnInputQueue.js'
import { attachToolSources } from './utils/toolSources.js'
import { stripMemoryTags } from './utils/displayTags.js'
import { toolSourceMetadata } from '../shared/tool-source.mjs'
import { createUserInterruptionMessage, createUserMessage, getMessagesAfterCompactBoundary, isSyntheticMessage, isUserPrompt } from './utils/messages.js'
import type { CacheSafeParams } from './utils/forkedAgent.js'
import { runIsolatedContextQuery, runSideQuestion } from './utils/sideQuestion.js'
import { feature } from 'bun:bundle'
import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/messages.mjs'
import { randomUUID } from 'crypto'
import last from 'lodash-es/last.js'
import {
  getSessionId,
  isSessionPersistenceDisabled,
} from 'src/bootstrap/state.js'
import type {
  PermissionMode,
  SDKCompactBoundaryMessage,
  SDKMessage,
  SDKPermissionDenial,
  SDKStatus,
  SDKUserMessageReplay,
} from 'src/entrypoints/agentSdkTypes.js'
import { accumulateUsage, queryModelWithStreaming, updateUsage } from 'src/services/api/claude.js'
import type { NonNullableUsage } from 'src/services/api/logging.js'
import { EMPTY_USAGE } from 'src/services/api/logging.js'
import stripAnsi from 'strip-ansi'
import type { Command } from './commands.js'
import { getSlashCommandToolSkills } from './commands.js'
import {
  LOCAL_COMMAND_STDERR_TAG,
  LOCAL_COMMAND_STDOUT_TAG,
} from './constants/xml.js'
import {
  getModelUsage,
  getTotalAPIDuration,
  getTotalCost,
} from './cost-tracker.js'
import type { CanUseToolFn } from './hooks/useCanUseTool.js'
import { loadMemoryPrompt } from './memdir/memdir.js'
import { hasAutoMemPathOverride } from './memdir/paths.js'
import { query } from './query.js'
import { executeManualDream, type ManualDreamOptions } from './services/autoDream/autoDream.js'
import { categorizeRetryableAPIError } from './services/api/errors.js'
import type { MCPServerConnection } from './services/mcp/types.js'
import type { AppState } from './state/AppState.js'
import { type Tools, type ToolUseContext, type MossAppEvent, type MossAppEventResult, toolMatchesName } from './Tool.js'
import type { AgentDefinition } from './tools/AgentTool/loadAgentsDir.js'
import { SYNTHETIC_OUTPUT_TOOL_NAME } from './tools/SyntheticOutputTool/SyntheticOutputTool.js'
import type { Message } from './types/message.js'
import type {
  OrphanedPermission,
  PromptInputMode,
} from './types/textInputTypes.js'
import { createAbortController } from './utils/abortController.js'
import type { AttributionState } from './utils/commitAttribution.js'
import { getGlobalConfig } from './utils/config.js'
import { getCwd } from './utils/cwd.js'
import { isBareMode } from './utils/envUtils.js'
import { getFastModeState } from './utils/fastMode.js'
import {
  type FileHistoryState,
  fileHistoryEnabled,
  fileHistoryMakeSnapshot,
} from './utils/fileHistory.js'
import {
  cloneFileStateCache,
  type FileStateCache,
} from './utils/fileStateCache.js'
import { headlessProfilerCheckpoint } from './utils/headlessProfiler.js'
import { logForDiagnosticsNoPII } from './utils/diagLogs.js'
import { registerStructuredOutputEnforcement } from './utils/hooks/hookHelpers.js'
import { getInMemoryErrors } from './utils/log.js'
import { countToolCalls, SYNTHETIC_MESSAGES } from './utils/messages.js'
import {
  getMainLoopModel,
  parseUserSpecifiedModel,
} from './utils/model/model.js'
import {
  type ProcessUserInputContext,
  processUserInput,
} from './utils/processUserInput/processUserInput.js'
import { buildSideQuestionFallbackParams, fetchSystemPromptParts } from './utils/queryContext.js'
import { setCwd } from './utils/Shell.js'
import { sanitizeMessagesAfterApiFailure } from './utils/sessionResumeSanitizer.js'
import { truncateRecap } from './utils/intl.js'
import { getSessionRuntimeContext } from './utils/sessionIdContext.js'
import { acknowledgeTaskNotification, nextTaskNotification } from './utils/messageQueueManager.js'
import {
  flushSessionStorage,
  recordTranscript,
  removeTranscriptMessage,
} from './utils/sessionStorage.js'
import { asSystemPrompt } from './utils/systemPromptType.js'
import { resolveThemeSetting } from './utils/systemTheme.js'
import type { ThinkingConfig } from './utils/thinking.js'

// Lazy: MessageSelector.tsx pulls React/ink; only needed for message filtering at query time
/* eslint-disable @typescript-eslint/no-require-imports */
const messageSelector =
  (): typeof import('src/components/MessageSelector.js') =>
    require('src/components/MessageSelector.js')

import {
  localCommandOutputToSDKAssistantMessage,
  toSDKCompactMetadata,
} from './utils/messages/mappers.js'
import {
  buildSystemInitMessage,
  sdkCompatToolName,
} from './utils/messages/systemInit.js'
import {
  getScratchpadDir,
  isScratchpadEnabled,
} from './utils/permissions/filesystem.js'
/* eslint-enable @typescript-eslint/no-require-imports */
import {
  evictRewoundFileTracking,
  handleOrphanedPermission,
  handleDeferredPermission,
  isResultSuccessful,
  normalizeMessage,
} from './utils/queryHelpers.js'
import type { DeferredPermissionResume } from './utils/permissions/deferredPermission.js'

// Dead code elimination: conditional import for coordinator mode
/* eslint-disable @typescript-eslint/no-require-imports */
const getCoordinatorUserContext: (
  mcpClients: ReadonlyArray<{ name: string }>,
  scratchpadDir?: string,
) => { [k: string]: string } = feature('COORDINATOR_MODE')
  ? require('./coordinator/coordinatorMode.js').getCoordinatorUserContext
  : () => ({})
/* eslint-enable @typescript-eslint/no-require-imports */

export type QueryEngineConfig = {
  plainConversation?: boolean
  cwd: string
  tools: Tools
  commands: Command[]
  mcpClients: MCPServerConnection[]
  agents: AgentDefinition[]
  allowedAgentTypes?: string[]
  canUseTool: CanUseToolFn
  getAppState: () => AppState
  setAppState: (f: (prev: AppState) => AppState) => void
  initialMessages?: Message[]
  readFileCache: FileStateCache
  customSystemPrompt?: string
  appendSystemPrompt?: string
  mainSessionSystemPrompt?: string
  userSpecifiedModel?: string
  fallbackModel?: string
  thinkingConfig?: ThinkingConfig
  maxTurns?: number
  maxBudgetUsd?: number
  taskBudget?: { total: number }
  jsonSchema?: Record<string, unknown>
  verbose?: boolean
  replayUserMessages?: boolean
  /** Handler for URL elicitations triggered by MCP tool -32042 errors. */
  handleElicitation?: ToolUseContext['handleElicitation']
  includePartialMessages?: boolean
  forwardSubagentText?: boolean
  setSDKStatus?: (status: SDKStatus) => void
  abortController?: AbortController
  orphanedPermission?: OrphanedPermission
  deferredPermissions?: DeferredPermissionResume[]
  /** Callback for MossTool to emit app-related events to main process. */
  emitAppEvent?: (event: MossAppEvent) => Promise<MossAppEventResult>
  /** Optional callback to get the latest tools, including dynamically connected MCP tools. */
  refreshTools?: () => Tools
}

/**
 * QueryEngine owns the query lifecycle and session state for a conversation.
 * It extracts the core logic from ask() into a standalone class that can be
 * used by both the headless/SDK path and (in a future phase) the REPL.
 *
 * One QueryEngine per conversation. Each submitMessage() call starts a new
 * turn within the same conversation. State (messages, file cache, usage, etc.)
 * persists across turns.
 */
export class QueryEngine {
  private config: QueryEngineConfig
  private mutableMessages: Message[]
  private abortController: AbortController
  private permissionDenials: SDKPermissionDenial[]
  private totalUsage: NonNullableUsage
  private hasHandledOrphanedPermission = false
  private readFileState: FileStateCache
  // Turn-scoped skill discovery tracking (feeds was_discovered on
  // tengu_skill_tool_invocation). Must persist across the two
  // processUserInputContext rebuilds inside submitMessage, but is cleared
  // at the start of each submitMessage to avoid unbounded growth across
  // many turns in SDK mode.
  private discoveredSkillNames = new Set<string>()
  private loadedNestedMemoryPaths = new Set<string>()
  private finishAfterTools = false
  private turnInputs = new TurnInputQueue()
  private sideQuestionContext: CacheSafeParams | null = null
  private sideQuestionContextPromise: Promise<CacheSafeParams> | null = null

  private recapBeforeTurn: Message[] | null = null
  // Only live responses can arm a recap. Never infer cache age from restored messages.
  recapCacheExpiresAt = 0
  private lastRecap?: { key: string; text: string }
  beginTurnInputs() {
    this.recapBeforeTurn = this.mutableMessages.slice()
    this.turnInputs.open()
  }
  closeTurnInputs() {
    this.recapBeforeTurn = null
    this.turnInputs.close()
  }
  steer(text: string, id: string, onState: (state: TurnInputState) => void): boolean {
    if (this.abortController.signal.aborted) return false
    return this.turnInputs.accept({ text, id, onState })
  }

  private async getSideQuestionContext() {
    if (!this.sideQuestionContext) {
      // A desktop runtime may be rebuilt from a saved transcript after being
      // retired while idle. Recreate the same cache-safe prefix the CLI uses
      // for a side question before the next main turn, instead of requiring a
      // fresh message just to establish model context.
      const hasConversation = this.mutableMessages.some(message =>
        message?.type === 'user' || message?.type === 'assistant',
      )
      if (!hasConversation) throw new Error('当前会话尚未建立模型上下文，请先发送主会话消息。')
      this.sideQuestionContextPromise ??= buildSideQuestionFallbackParams({
        tools: this.config.refreshTools?.() ?? this.config.tools,
        commands: this.config.commands,
        mcpClients: this.config.mcpClients,
        messages: this.mutableMessages,
        readFileState: this.readFileState,
        getAppState: this.config.getAppState,
        setAppState: this.config.setAppState,
        customSystemPrompt: this.config.customSystemPrompt,
        appendSystemPrompt: this.config.appendSystemPrompt,
        mainSessionSystemPrompt: this.config.mainSessionSystemPrompt,
        thinkingConfig: this.config.thinkingConfig,
        agents: this.config.agents,
        emitAppEvent: this.config.emitAppEvent,
        mainLoopModel: this.config.userSpecifiedModel
          ? parseUserSpecifiedModel(this.config.userSpecifiedModel)
          : undefined,
      }).then(context => {
        this.sideQuestionContext = context
        return context
      }).finally(() => {
        this.sideQuestionContextPromise = null
      })
    }
    return this.sideQuestionContext || await this.sideQuestionContextPromise!
  }

  async recap(abortController: AbortController, refresh = false) {
    const messages = getMessagesAfterCompactBoundary(this.recapBeforeTurn ?? this.mutableMessages).slice()
    const answered = messages.findLastIndex(message => message.type === 'assistant' && !message.isApiErrorMessage && !isSyntheticMessage(message))
    if (answered === -1) return { text: '', turns: 0 }
    // A restored file may end with an interrupted user input.
    const nextUser = messages.findIndex((message, i) => i > answered && isUserPrompt(message))
    if (nextUser >= 0) messages.length = nextUser
    const turns = messages.filter(isUserPrompt).length
    const context = await this.getSideQuestionContext()
    const model = this.config.userSpecifiedModel ? parseUserSpecifiedModel(this.config.userSpecifiedModel) : context.toolUseContext.options.mainLoopModel
    const key = JSON.stringify([model, messages.length, messages[0]?.uuid, messages.at(-1)?.uuid])
    if (!refresh && this.lastRecap?.key === key) return { text: this.lastRecap.text, turns }
    const result = await runIsolatedContextQuery(
      '用用户的语言写一两句简短的会话回顾。先写用户最后确认的总体目标和已验证的当前进度，再写唯一明确的下一步。等待、失败、未获授权均不能写成已完成。任务已完成或下一步未定时如实说明。只用纯文本，不列清单，不执行任务。',
      { ...context, forkContextMessages: messages, toolUseContext: { ...context.toolUseContext,
        options: { ...context.toolUseContext.options, mainLoopModel: model } } }, abortController, 'away_summary',
    )
    abortController.signal.throwIfAborted()
    if (result.status === 'failed') {
      if (/reasoning effort|thinking\.type/i.test(result.response ?? '')) {
        throw new Error('当前模型不支持这组思考设置，请调整思考模式或推理强度后重试。')
      }
      throw new Error('回顾请求失败，请检查当前模型的连接和配置。')
    }
    if (result.status === 'truncated') throw new Error('回顾达到模型输出上限，请降低推理强度后重试。')
    if (result.status === 'tool_unavailable') throw new Error('模型尝试调用工具，回顾仅支持文本回复。')
    if (!result.response?.trim()) throw new Error('模型没有返回回顾文本，请重试。')
    const text = truncateRecap(result.response.trim())
    this.lastRecap = { key, text }
    return { text, turns }
  }

  async askSideQuestion(question: string, abortController: AbortController) {
    const sideQuestionContext = await this.getSideQuestionContext()
    return runSideQuestion({ question, abortController, isolated: true,
      cacheSafeParams: { ...sideQuestionContext, forkContextMessages: structuredClone(this.mutableMessages) } })
  }

  constructor(config: QueryEngineConfig) {
    this.config = config
    this.mutableMessages = config.initialMessages ?? []
    this.abortController = config.abortController ?? createAbortController()
    this.permissionDenials = []
    this.readFileState = config.readFileCache
    this.totalUsage = EMPTY_USAGE
  }

  private createControlContext(abortController: AbortController, allowedTools?: string[]): ToolUseContext {
    const config = this.config
    const pool = config.refreshTools ? config.refreshTools() : config.tools
    const tools = allowedTools ? pool.filter(tool => allowedTools.includes(tool.name)) : pool
    const context = {
      messages: [], setMessages: () => {}, onChangeAPIKey: () => {},
      handleElicitation: config.handleElicitation,
      options: {
        commands: config.commands, debug: false, tools, verbose: false,
        mainLoopModel: config.userSpecifiedModel ? parseUserSpecifiedModel(config.userSpecifiedModel) : getMainLoopModel(),
        thinkingConfig: config.thinkingConfig ?? { type: 'auto' },
        mcpClients: config.mcpClients, mcpResources: {}, ideInstallationStatus: null,
        isNonInteractiveSession: false,
        agentDefinitions: { activeAgents: config.agents ?? [], allAgents: [] },
        theme: resolveThemeSetting(getGlobalConfig().theme),
      },
      getAppState: config.getAppState, setAppState: config.setAppState,
      abortController, readFileState: this.readFileState,
      nestedMemoryAttachmentTriggers: new Set<string>(), loadedNestedMemoryPaths: new Set<string>(),
      dynamicSkillDirTriggers: new Set<string>(), discoveredSkillNames: new Set<string>(),
      setInProgressToolUseIDs: () => {}, setResponseLength: () => {},
      updateFileHistoryState: (updater: (state: FileHistoryState) => FileHistoryState) => config.setAppState(prev => ({ ...prev, fileHistory: updater(prev.fileHistory) })),
      emitAppEvent: config.emitAppEvent,
      updateAttributionState: () => {},
    } as ToolUseContext
    return context
  }

  /** Host-only execution entry. App processes never receive the internal context. */
  async executeAppAgent(params: Omit<AppAgentRunParams, 'toolUseContext' | 'canUseTool'> & { allowedTools?: string[] }) {
    const config = this.config
    const context = this.createControlContext(params.abortController, params.allowedTools)
    return runAppAgent({ ...params, toolUseContext: context, canUseTool: config.canUseTool })
  }

  async consolidateMemory(options: ManualDreamOptions) {
    const context = this.createControlContext(new AbortController(), ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash'])
    const { defaultSystemPrompt, systemContext } = await fetchSystemPromptParts({
      tools: context.options.tools,
      mainLoopModel: context.options.mainLoopModel,
      additionalWorkingDirectories: [],
      mcpClients: [],
      customSystemPrompt: undefined,
    })
    return executeManualDream({
      messages: [],
      systemPrompt: asSystemPrompt(defaultSystemPrompt),
      userContext: {},
      systemContext,
      toolUseContext: context,
    }, options)
  }

  async *submitMessage(
    prompt: string | ContentBlockParam[],
    options?: {
      uuid?: string
      uuidFromClient?: boolean
      isMeta?: boolean
      mode?: PromptInputMode
      preparedTools?: string[]
      projectAgreementContext?: string
      onInputRecorded?: () => void
      precedingInputs?: { text: string; uuid: string }[]
      onModelWait?: (waiting: boolean) => void
      getUserSpecifiedModel?: () => string | undefined
      queuedHandoffSignal?: AbortSignal
    },
  ): AsyncGenerator<SDKMessage, void, unknown> {
    const plainConversation = this.config.plainConversation === true
    if (plainConversation && typeof prompt !== 'string') throw new Error('对话模式仅支持文本。')
    const recoveredMessages = sanitizeMessagesAfterApiFailure(
      this.mutableMessages,
    )
    if (recoveredMessages.removedApiError) {
      // Print mode creates a new engine for each turn and keeps this array.
      // Replacing the reference would lose everything appended after recovery.
      this.mutableMessages.length = 0
      for (const message of recoveredMessages.messages) {
        this.mutableMessages.push(message)
      }
    }

    const {
      cwd,
      commands,
      tools: baseTools,
      mcpClients,
      verbose = false,
      thinkingConfig,
      maxTurns,
      maxBudgetUsd,
      taskBudget,
      canUseTool,
      customSystemPrompt,
      appendSystemPrompt,
      mainSessionSystemPrompt,
      userSpecifiedModel,
      fallbackModel,
      jsonSchema,
      getAppState,
      setAppState,
      replayUserMessages = false,
      includePartialMessages = false,
      agents = [],
      setSDKStatus,
      orphanedPermission,
      deferredPermissions,
      refreshTools: baseRefreshTools,
    } = this.config
    const prepared = new Set(options?.preparedTools || [])
    const prepareTools = (items: Tools): Tools => items.map(tool => prepared.has(tool.name) ? { ...tool, deferLoading: false } : tool)
    const tools = prepareTools(baseTools)
    const refreshTools = baseRefreshTools ? () => prepareTools(baseRefreshTools()) : undefined

    this.discoveredSkillNames.clear()
    // An existing workspace can disappear between prompts. Let the shell
    // handle recovery on actual tool use without blocking a text-only turn.
    if (this.mutableMessages.length === 0 || cwd !== getCwd()) setCwd(cwd)
    const persistSession = !isSessionPersistenceDisabled()
    const startTime = Date.now()
    logForDiagnosticsNoPII('info', 'query_engine_submit_started', {
      had_prior_messages: this.mutableMessages.length > 0,
      persist_session: persistSession,
    })

    const reportPermissionDenial = (name: string, id: string, input: Record<string, unknown>) => {
      this.permissionDenials.push({
        tool_name: sdkCompatToolName(name),
        tool_use_id: id,
        tool_input: input,
      })
    }

    // Wrap canUseTool to track permission denials
    const wrappedCanUseTool: CanUseToolFn = async (
      tool,
      input,
      toolUseContext,
      assistantMessage,
      toolUseID,
      forceDecision,
    ) => {
      const result = await canUseTool(
        tool,
        input,
        toolUseContext,
        assistantMessage,
        toolUseID,
        forceDecision,
      )

      // Track denials for SDK reporting
      if (result.behavior !== 'allow') {
        reportPermissionDenial(tool.name, toolUseID, input)
      }

      return result
    }

    const initialAppState = getAppState()
    const initialMainLoopModel = userSpecifiedModel
      ? parseUserSpecifiedModel(userSpecifiedModel)
      : getMainLoopModel()

    const initialThinkingConfig: ThinkingConfig = thinkingConfig ?? { type: 'auto' }

    headlessProfilerCheckpoint('before_getSystemPrompt')
    const systemPromptStart = Date.now()
    // Narrow once so TS tracks the type through the conditionals below.
    const customPrompt =
      typeof customSystemPrompt === 'string' ? customSystemPrompt : undefined
    const {
      defaultSystemPrompt,
      userContext: baseUserContext,
      systemContext,
    } = plainConversation ? { defaultSystemPrompt: [], userContext: {}, systemContext: {} } : await fetchSystemPromptParts({
      tools,
      mainLoopModel: initialMainLoopModel,
      additionalWorkingDirectories: Array.from(
        initialAppState.toolPermissionContext.additionalWorkingDirectories.keys(),
      ),
      mcpClients,
      customSystemPrompt: customPrompt,
      loadedNestedMemoryPaths: this.loadedNestedMemoryPaths,
    })
    logForDiagnosticsNoPII(
      'info',
      'query_engine_system_prompt_parts_completed',
      {
        duration_ms: Date.now() - systemPromptStart,
        has_custom_system_prompt: customPrompt !== undefined,
        user_context_keys: Object.keys(baseUserContext).length,
        system_context_keys: Object.keys(systemContext).length,
        default_system_prompt_parts: defaultSystemPrompt.length,
      },
    )
    headlessProfilerCheckpoint('after_getSystemPrompt')
    const userContext = plainConversation ? {} : {
      ...baseUserContext,
      ...getCoordinatorUserContext(
        mcpClients,
        isScratchpadEnabled() ? getScratchpadDir() : undefined,
      ),
    }

    // When an SDK caller provides a custom system prompt AND has set
    // CLAUDE_COWORK_MEMORY_PATH_OVERRIDE, inject the memory-mechanics prompt.
    // The env var is an explicit opt-in signal — the caller has wired up
    // a memory directory and needs Claude to know how to use it (which
    // Write/Edit tools to call, MEMORY.md filename, loading semantics).
    // The caller can layer their own policy text via appendSystemPrompt.
    const memoryMechanicsPrompt =
      !plainConversation && customPrompt !== undefined && hasAutoMemPathOverride()
        ? await loadMemoryPrompt()
        : null

    const systemPrompt = asSystemPrompt(plainConversation ? [] : [
      ...(customPrompt !== undefined ? [customPrompt] : defaultSystemPrompt),
      ...(memoryMechanicsPrompt ? [memoryMechanicsPrompt] : []),
      ...(appendSystemPrompt ? [appendSystemPrompt] : []),
      ...(mainSessionSystemPrompt ? [mainSessionSystemPrompt] : []),
    ])

    // Register function hook for structured output enforcement
    const hasStructuredOutputTool = tools.some(t =>
      toolMatchesName(t, SYNTHETIC_OUTPUT_TOOL_NAME),
    )
    if (jsonSchema && hasStructuredOutputTool) {
      registerStructuredOutputEnforcement(setAppState, getSessionId())
    }

    let processUserInputContext: ProcessUserInputContext = {
      messages: this.mutableMessages,
      // Slash commands that mutate the message array
      // call setMessages(fn).  In interactive mode this writes back to
      // AppState; in print mode we write back to mutableMessages so the
      // rest of the query loop (push at :389, snapshot at :392) sees
      // the result.  The second processUserInputContext below (after
      // slash-command processing) keeps the no-op — nothing else calls
      // setMessages past that point.
      setMessages: fn => {
        // The next print turn reuses the caller's original history array.
        const next = fn(this.mutableMessages)
        if (next !== this.mutableMessages) {
          this.mutableMessages.splice(0, this.mutableMessages.length, ...next)
        }
      },
      onChangeAPIKey: () => {},
      handleElicitation: this.config.handleElicitation,
      reportPermissionDenial,
      options: {
        commands,
        debug: false, // we use stdout, so don't want to clobber it
        tools,
        verbose,
        mainLoopModel: initialMainLoopModel,
        fallbackModel,
        thinkingConfig: initialThinkingConfig,
        mcpClients,
        mcpResources: {},
        ideInstallationStatus: null,
        isNonInteractiveSession: true,
        forwardSubagentText: this.config.forwardSubagentText,
        customSystemPrompt,
        appendSystemPrompt,
        mainSessionSystemPrompt,
        agentDefinitions: { activeAgents: agents, allAgents: [], allowedAgentTypes: this.config.allowedAgentTypes },
        theme: resolveThemeSetting(getGlobalConfig().theme),
        maxBudgetUsd,
        refreshTools,
        shouldFinishAfterTools: () => this.finishAfterTools,
      },
      getAppState,
      setAppState,
      abortController: this.abortController,
      readFileState: this.readFileState,
      nestedMemoryAttachmentTriggers: new Set<string>(),
      loadedNestedMemoryPaths: this.loadedNestedMemoryPaths,
      dynamicSkillDirTriggers: new Set<string>(),
      discoveredSkillNames: this.discoveredSkillNames,
      setInProgressToolUseIDs: () => {},
      setResponseLength: () => {},
      updateFileHistoryState: (
        updater: (prev: FileHistoryState) => FileHistoryState,
      ) => {
        setAppState(prev => {
          const updated = updater(prev.fileHistory)
          if (updated === prev.fileHistory) return prev
          return { ...prev, fileHistory: updated }
        })
      },
      updateAttributionState: (
        updater: (prev: AttributionState) => AttributionState,
      ) => {
        setAppState(prev => {
          const updated = updater(prev.attribution)
          if (updated === prev.attribution) return prev
          return { ...prev, attribution: updated }
        })
      },
      setSDKStatus,
      emitAppEvent: this.config.emitAppEvent,
    }

    // Handle orphaned permission (only once per engine lifetime)
    if (orphanedPermission && !this.hasHandledOrphanedPermission) {
      this.hasHandledOrphanedPermission = true
      for await (const message of handleOrphanedPermission(
        orphanedPermission,
        tools,
        this.mutableMessages,
        processUserInputContext,
      )) {
        yield message
      }
    }

    if (deferredPermissions && deferredPermissions.length > 0) {
      for (const deferred of deferredPermissions) {
        for await (const message of handleDeferredPermission(
          deferred.record,
          deferred.assistantMessage,
          tools,
          this.mutableMessages,
          processUserInputContext,
          wrappedCanUseTool,
        )) {
          yield message
        }
      }
    }

    const processInputStart = Date.now()
    const {
      messages: messagesFromUserInput,
      shouldQuery,
      allowedTools,
      model: modelFromUserInput,
      resultText,
    } = plainConversation ? {
      messages: [createUserMessage({ content: prompt, uuid: options?.uuid })],
      shouldQuery: true, allowedTools: [], model: undefined, resultText: undefined,
    } : await processUserInput({
      input: prompt,
      mode: options?.mode ?? 'prompt',
      setToolJSX: () => {},
      context: {
        ...processUserInputContext,
        messages: this.mutableMessages,
      },
      messages: this.mutableMessages,
      uuid: options?.uuid,
      isMeta: options?.isMeta,
      querySource: 'sdk',
    })
    logForDiagnosticsNoPII('info', 'query_engine_process_user_input_completed', {
      duration_ms: Date.now() - processInputStart,
      message_count: messagesFromUserInput.length,
      should_query: shouldQuery,
      allowed_tool_count: allowedTools?.length ?? 0,
    })

    // An interrupted submit hook may return without a blocking error. Never
    // accept unchecked input into the history used by the next SDK turn.
    if (shouldQuery && this.abortController.signal.aborted) {
      this.mutableMessages.push(createUserInterruptionMessage({}))
      if (persistSession) {
        await recordTranscript(this.mutableMessages)
        await flushSessionStorage()
      }
      yield {
        type: 'result',
        subtype: 'error_during_execution',
        duration_ms: Date.now() - startTime,
        duration_api_ms: getTotalAPIDuration(),
        is_error: true,
        num_turns: 0,
        stop_reason: null,
        session_id: getSessionId(),
        total_cost_usd: getTotalCost(),
        usage: this.totalUsage,
        modelUsage: getModelUsage(),
        permission_denials: this.permissionDenials,
        fast_mode_state: getFastModeState(initialMainLoopModel, initialAppState.fastMode),
        uuid: randomUUID(),
        errors: ['prompt_check: the turn was stopped before its prompt was checked'],
      }
      return
    }

    // Keep the snapshot in the actual conversation so retries, rewind and resume
    // use the same delivery state as the model. A lost snapshot is sent again.
    const agreements = options?.projectAgreementContext
    if (shouldQuery && agreements && !getMessagesAfterCompactBoundary(this.mutableMessages).some(
      message => message.type === 'user' && message.isMeta && message.message.content === agreements,
    )) {
      this.mutableMessages.push(createUserMessage({ content: agreements, isMeta: true }))
    }

    // Push new messages, including user input and any attachments
    for (const entry of options?.precedingInputs ?? []) {
      this.mutableMessages.push(createUserMessage({ content: entry.text, uuid: entry.uuid }))
    }
    this.mutableMessages.push(...messagesFromUserInput)

    // Update params to reflect updates from processing /slash commands
    const messages = [...this.mutableMessages]

    // Persist the user's message(s) to transcript BEFORE entering the query
    // loop. The for-await below only calls recordTranscript when ask() yields
    // an assistant/user/compact_boundary message — which doesn't happen until
    // the API responds. If the process is killed before that (e.g. user clicks
    // Stop in cowork seconds after send), the transcript is left with only
    // queue-operation entries; getLastSessionLog filters those out, returns
    // null, and --resume fails with "No conversation found". Writing now makes
    // the transcript resumable from the point the user message was accepted,
    // even if no API response ever arrives.
    //
    // --bare / SIMPLE: fire-and-forget. Scripted calls don't --resume after
    // kill-mid-request. The await is ~4ms on SSD, ~30ms under disk contention
    // — the single largest controllable critical-path cost after module eval.
    // Transcript is still written (for post-hoc debugging); just not blocking.
    if (persistSession && messagesFromUserInput.length > 0) {
      const transcriptStart = Date.now()
      const transcriptPromise = recordTranscript(messages)
      if (isBareMode() && !options?.onInputRecorded) {
        void transcriptPromise
      } else {
        await transcriptPromise
        // recordTranscript only queues the write. The process can be killed
        // as soon as the request reaches the gateway.
        await flushSessionStorage()
      }
      logForDiagnosticsNoPII(
        'info',
        'query_engine_initial_transcript_recorded',
        {
          duration_ms: Date.now() - transcriptStart,
          awaited: !isBareMode(),
        },
      )
    }

    options?.onInputRecorded?.()

    // Filter messages that should be acknowledged after transcript
    const replayableMessages = messagesFromUserInput.filter(
      msg =>
        (msg.type === 'user' &&
          !msg.isMeta && // Skip synthetic caveat messages
          !msg.toolUseResult && // Skip tool results (they'll be acked from query)
          // A host-supplied ID identifies the prompt even if pasted text
          // contains tags that the terminal history selector hides.
          ((options?.uuid && options.uuidFromClient !== false && msg.uuid === options.uuid && isUserPrompt(msg)) ||
            messageSelector().selectableUserMessagesFilter(msg))) ||
        (msg.type === 'system' && msg.subtype === 'compact_boundary'), // Always ack compact boundaries
    )
    const messagesToAck = replayUserMessages ? replayableMessages : []

    // Update the ToolPermissionContext based on user input processing (as necessary)
    setAppState(prev => ({
      ...prev,
      toolPermissionContext: {
        ...prev.toolPermissionContext,
        alwaysAllowRules: {
          ...prev.toolPermissionContext.alwaysAllowRules,
          command: allowedTools,
        },
      },
    }))

    const mainLoopModel = modelFromUserInput ?? initialMainLoopModel

    // Recreate after processing the prompt to pick up updated messages and
    // model (from slash commands).
    processUserInputContext = {
      messages,
      setMessages: () => {},
      onChangeAPIKey: () => {},
      handleElicitation: this.config.handleElicitation,
      reportPermissionDenial,
      options: {
        commands,
        debug: false,
        tools,
        verbose,
        mainLoopModel,
        fallbackModel,
        thinkingConfig: initialThinkingConfig,
        mcpClients,
        mcpResources: {},
        ideInstallationStatus: null,
        isNonInteractiveSession: true,
        forwardSubagentText: this.config.forwardSubagentText,
        customSystemPrompt,
        appendSystemPrompt,
        mainSessionSystemPrompt,
        theme: resolveThemeSetting(getGlobalConfig().theme),
        agentDefinitions: { activeAgents: agents, allAgents: [], allowedAgentTypes: this.config.allowedAgentTypes },
        maxBudgetUsd,
        refreshTools,
        shouldFinishAfterTools: () => this.finishAfterTools,
      },
      getAppState,
      setAppState,
      abortController: this.abortController,
      readFileState: this.readFileState,
      nestedMemoryAttachmentTriggers: new Set<string>(),
      loadedNestedMemoryPaths: this.loadedNestedMemoryPaths,
      dynamicSkillDirTriggers: new Set<string>(),
      discoveredSkillNames: this.discoveredSkillNames,
      setInProgressToolUseIDs: () => {},
      setResponseLength: () => {},
      updateFileHistoryState: processUserInputContext.updateFileHistoryState,
      updateAttributionState: processUserInputContext.updateAttributionState,
      emitAppEvent: this.config.emitAppEvent,
      setSDKStatus,
    }

    headlessProfilerCheckpoint('before_skills')
    const skillsStart = Date.now()
    const skills = plainConversation ? [] : await getSlashCommandToolSkills(getCwd())
    logForDiagnosticsNoPII('info', 'query_engine_skills_completed', {
      duration_ms: Date.now() - skillsStart,
      skill_count: skills.length,
    })
    headlessProfilerCheckpoint('after_skills')

    yield buildSystemInitMessage({
      tools: baseTools,
      mcpClients,
      model: mainLoopModel,
      permissionMode: initialAppState.toolPermissionContext
        .mode as PermissionMode, // TODO: avoid the cast
      commands,
      agents,
      skills,
      fastMode: initialAppState.fastMode,
    })

    // Record when system message is yielded for headless latency tracking
    headlessProfilerCheckpoint('system_message_yielded')

    if (!shouldQuery) {
      // Return the results of local slash commands.
      // Use messagesFromUserInput (not replayableMessages) for command output
      // because selectableUserMessagesFilter excludes local-command-stdout tags.
      for (const msg of messagesFromUserInput) {
        if (
          msg.type === 'user' &&
          typeof msg.message.content === 'string' &&
          (msg.message.content.includes(`<${LOCAL_COMMAND_STDOUT_TAG}>`) ||
            msg.message.content.includes(`<${LOCAL_COMMAND_STDERR_TAG}>`) ||
            msg.isCompactSummary)
        ) {
          yield {
            type: 'user',
            message: {
              ...msg.message,
              content: stripAnsi(msg.message.content),
            },
            session_id: getSessionId(),
            parent_tool_use_id: null,
            uuid: msg.uuid,
            timestamp: msg.timestamp,
            isReplay: !msg.isCompactSummary,
            isSynthetic: msg.isMeta || msg.isVisibleInTranscriptOnly,
          } as SDKUserMessageReplay
        }

        // Local command output — yield as a synthetic assistant message so
        // RC renders it as assistant-style text rather than a user bubble.
        // Emitted as assistant (not the dedicated SDKLocalCommandOutputMessage
        // system subtype) so mobile clients + session-ingress can parse it.
        if (
          msg.type === 'system' &&
          msg.subtype === 'local_command' &&
          typeof msg.content === 'string' &&
          (msg.content.includes(`<${LOCAL_COMMAND_STDOUT_TAG}>`) ||
            msg.content.includes(`<${LOCAL_COMMAND_STDERR_TAG}>`))
        ) {
          yield localCommandOutputToSDKAssistantMessage(msg.content, msg.uuid, msg.timestamp)
        }

        if (msg.type === 'system' && msg.subtype === 'compact_boundary') {
          yield {
            type: 'system',
            subtype: 'compact_boundary' as const,
            session_id: getSessionId(),
            uuid: msg.uuid,
            compact_metadata: toSDKCompactMetadata(msg.compactMetadata),
          } as SDKCompactBoundaryMessage
        }
      }

      if (persistSession) {
        await recordTranscript(messages)
        await flushSessionStorage()
      }

      logForDiagnosticsNoPII('info', 'query_engine_submit_completed', {
        duration_ms: Date.now() - startTime,
        result_subtype: 'success',
        should_query: false,
        num_turns: messages.length - 1,
      })
      yield {
        type: 'result',
        subtype: 'success',
        is_error: false,
        duration_ms: Date.now() - startTime,
        duration_api_ms: getTotalAPIDuration(),
        num_turns: messages.length - 1,
        result: resultText ?? '',
        stop_reason: null,
        session_id: getSessionId(),
        total_cost_usd: getTotalCost(),
        usage: this.totalUsage,
        modelUsage: getModelUsage(),
        permission_denials: this.permissionDenials,
        fast_mode_state: getFastModeState(
          mainLoopModel,
          initialAppState.fastMode,
        ),
        uuid: randomUUID(),
      }
      return
    }

    if (!plainConversation && fileHistoryEnabled() && persistSession) {
      messagesFromUserInput
        .filter(messageSelector().selectableUserMessagesFilter)
        .forEach(message => {
          void fileHistoryMakeSnapshot(
            (updater: (prev: FileHistoryState) => FileHistoryState) => {
              setAppState(prev => ({
                ...prev,
                fileHistory: updater(prev.fileHistory),
              }))
            },
            message.uuid,
          )
        })
    }

    // Track current message usage (reset on each message_start)
    let currentMessageUsage: NonNullableUsage = EMPTY_USAGE
    let responseStartedAt = 0
    this.recapCacheExpiresAt = 0
    let currentResponseId: string | undefined
    let awaitingFinalUsage = false
    const emittedAssistants: Extract<SDKMessage, { type: 'assistant' }>[] = []
    const responseAssistants: Extract<Message, { type: 'assistant' }>[] = []
    let turnCount = 1
    let hasAcknowledgedInitialMessages = false
    // Track structured output from StructuredOutput tool calls
    let structuredOutputFromTool: unknown
    // Track the last stop_reason from assistant messages
    let lastStopReason: string | null = null
    // Reference-based watermark so error_during_execution's errors[] is
    // turn-scoped. A length-based index breaks when the 100-entry ring buffer
    // shift()s during the turn — the index slides. If this entry is rotated
    // out, lastIndexOf returns -1 and we include everything (safe fallback).
    const errorLogWatermark = getInMemoryErrors().at(-1)
    // Snapshot count before this query for delta-based retry limiting
    const initialStructuredOutputCalls = jsonSchema
      ? countToolCalls(this.mutableMessages, SYNTHETIC_OUTPUT_TOOL_NAME)
      : 0

    const queryLoopStart = Date.now()
    const taskInbox = getSessionRuntimeContext()?.taskInbox
    let inlineReceipt: ReturnType<typeof nextTaskNotification>
    processUserInputContext = { ...processUserInputContext,
      options: {
        ...processUserInputContext.options,
        // query() checks this only after every tool in the batch has returned.
        shouldFinishAfterTools: () => this.finishAfterTools ||
          (jsonSchema !== undefined && structuredOutputFromTool !== undefined),
      },
      queuedHandoffSignal: options?.queuedHandoffSignal,
      takePendingUserMessages: closeIfEmpty => {
        const receipt = nextTaskNotification(taskInbox, this.mutableMessages)
        const inputs = this.turnInputs.take(closeIfEmpty && !receipt)
        if (inputs.length || !receipt) {
          return inputs.map(entry => {
            const message = createUserMessage({ content: entry.text, uuid: entry.id })
            entry.onState('consumed')
            return message
          })
        }
        inlineReceipt = receipt
        return [createUserMessage({ content: receipt.value, uuid: receipt.uuid, isMeta: true, origin: { kind: 'task-notification' } })]
      },
      closePendingUserMessages: () => this.turnInputs.close(),
    }
    this.sideQuestionContext = { systemPrompt, userContext, systemContext,
      toolUseContext: processUserInputContext, forkContextMessages: [] }
    // Fallback replies have no message_stop. Count the response once, even
    // when normalization emits a separate SDK message for each content block.
    const onNonStreamingUsage = (usage: NonNullableUsage) => {
      this.totalUsage = accumulateUsage(this.totalUsage, usage)
    }
    // Use the same streaming client and transcript lifecycle for text conversations.
    let lastSelection = userSpecifiedModel
    // A single sampling request does not need the agent tool/hook loop.
    const response = plainConversation ? queryModelWithStreaming({
      messages, systemPrompt, thinkingConfig: initialThinkingConfig, tools: [],
      signal: this.abortController.signal,
      options: {
        plainConversation: true, model: mainLoopModel, querySource: 'sdk',
        onNonStreamingUsage,
        getToolPermissionContext: async () => getAppState().toolPermissionContext,
        isNonInteractiveSession: true, agents: [], mcpTools: [], hasAppendSystemPrompt: false,
        effortValue: getAppState().effortValue,
      },
    }) : query({
      onModelWait: options?.onModelWait,
      takeModelChange: () => {
        const next = options?.getUserSpecifiedModel?.()
        if (!next || next === lastSelection) return undefined
        lastSelection = next
        return parseUserSpecifiedModel(next)
      },
      onNonStreamingUsage,
      // Recovery prompts stay out of the transcript, so the user-message
      // counter below cannot see these additional model turns.
      onMissingToolRetry: () => { turnCount++ },
      messages,
      systemPrompt,
      userContext,
      systemContext,
      canUseTool: wrappedCanUseTool,
      toolUseContext: processUserInputContext,
      fallbackModel,
      querySource: 'sdk',
      maxTurns,
      taskBudget,
    })
    for await (const message of response) {
      // A synthetic message_stop without a final delta can be followed by
      // tombstones. Let those retract abandoned blocks before SDK delivery.
      if (!includePartialMessages && !awaitingFinalUsage &&
          emittedAssistants.length && message.type !== 'tombstone') {
        yield* emittedAssistants
        emittedAssistants.length = 0
      }
      attachToolSources(message, processUserInputContext.options.tools)
      // Record assistant, user, and compact boundary messages
      if (
        message.type === 'assistant' ||
        message.type === 'user' ||
        (message.type === 'system' && message.subtype === 'compact_boundary')
      ) {
        // Before writing a compact boundary, flush any in-memory-only
        // messages up through the preservedSegment tail. Attachments and
        // progress are now recorded inline (their switch cases below), but
        // this flush still matters for the preservedSegment tail walk.
        // If the SDK subprocess restarts before then (claude-desktop kills
        // between turns), tailUuid points to a never-written message →
        // applyPreservedSegmentRelinks fails its tail→head walk → returns
        // without pruning → resume loads full pre-compact history.
        if (
          persistSession &&
          message.type === 'system' &&
          message.subtype === 'compact_boundary'
        ) {
          const tailUuid = message.compactMetadata?.preservedSegment?.tailUuid
          if (tailUuid) {
            const tailIdx = this.mutableMessages.findLastIndex(
              m => m.uuid === tailUuid,
            )
            if (tailIdx !== -1) {
              await recordTranscript(this.mutableMessages.slice(0, tailIdx + 1))
            }
          }
        }
        messages.push(message)
        const received = taskInbox && inlineReceipt && inlineReceipt.uuid === message.uuid
        // A compact summary replaces the prior history. Persist it together
        // with the boundary before the next request can leave the process.
        const compactSummary = message.type === 'user' && message.isCompactSummary
        if (persistSession && (!awaitingFinalUsage || received || compactSummary) && message.type !== 'assistant') {
          await recordTranscript(messages)
          if (received || compactSummary) await flushSessionStorage()
        }
        if (received && taskInbox && inlineReceipt) {
          acknowledgeTaskNotification(taskInbox, inlineReceipt)
          inlineReceipt = undefined
        }

        // Acknowledge initial user messages after first transcript recording
        if (!hasAcknowledgedInitialMessages && messagesToAck.length > 0) {
          hasAcknowledgedInitialMessages = true
          for (const msgToAck of messagesToAck) {
            if (msgToAck.type === 'user') {
              yield {
                type: 'user',
                message: msgToAck.message,
                session_id: getSessionId(),
                parent_tool_use_id: null,
                uuid: msgToAck.uuid,
                timestamp: msgToAck.timestamp,
                isReplay: true,
              } as SDKUserMessageReplay
            }
          }
        }
      }

      if (message.type === 'user') {
        turnCount++
      }

      switch (message.type) {
        case 'tombstone': {
          // A fallback replaced a completed block. Drop it from both
          // histories before the replacement gets linked to its parent.
          const { uuid } = message.message
          for (const list of [messages, this.mutableMessages, responseAssistants, emittedAssistants]) {
            const index = list.findIndex(item => item.uuid === uuid)
            if (index >= 0) list.splice(index, 1)
          }
          if (persistSession) {
            await flushSessionStorage()
            await removeTranscriptMessage(uuid)
          }
          break
        }
        case 'assistant':
          // Capture stop_reason if already set (synthetic messages). For
          // streamed responses, this is null at content_block_stop time;
          // the real value arrives via message_delta (handled below).
          if (message.message.stop_reason != null) {
            lastStopReason = message.message.stop_reason
          }
          this.mutableMessages.push(message)
          const awaitsUsage = awaitingFinalUsage && message.message.id === currentResponseId
          if (awaitsUsage) responseAssistants.push(message)
          for (const normalized of normalizeMessage(message)) {
            if (awaitsUsage && normalized.type === 'assistant') emittedAssistants.push(normalized)
            if (includePartialMessages || !awaitsUsage) yield normalized
          }
          if (persistSession && !awaitingFinalUsage) await recordTranscript(messages)
          break
        case 'progress':
          this.mutableMessages.push(message)
          // Record inline so the dedup loop in the next ask() call sees it
          // as already-recorded. Without this, deferred progress interleaves
          // with already-recorded tool_results in mutableMessages, and the
          // dedup walk freezes startingParentUuid at the wrong message —
          // forking the chain and orphaning the conversation on resume.
          if (persistSession) {
            messages.push(message)
            if (!awaitingFinalUsage) void recordTranscript(messages)
          }
          yield* normalizeMessage(message)
          break
        case 'user':
          this.mutableMessages.push(message)
          yield* normalizeMessage(message)
          break
        case 'stream_event':
          if (message.event.type === 'message_start') {
            responseStartedAt = Date.now()
            this.recapCacheExpiresAt = 0
            awaitingFinalUsage = true
            currentResponseId = message.event.message.id
            emittedAssistants.length = 0
            responseAssistants.length = 0
            // Reset current message usage for new message
            currentMessageUsage = EMPTY_USAGE
            currentMessageUsage = updateUsage(
              currentMessageUsage,
              message.event.message.usage,
            )
          }
          if (message.event.type === 'message_delta') {
            currentMessageUsage = updateUsage(
              currentMessageUsage,
              message.event.usage,
            )
            // Capture stop_reason from message_delta. The assistant message
            // is yielded at content_block_stop with stop_reason=null; the
            // real value only arrives here (see claude.ts message_delta
            // handler). Without this, result.stop_reason is always null.
            if (message.event.delta.stop_reason != null) {
              lastStopReason = message.event.delta.stop_reason
            }
            for (const assistant of emittedAssistants) {
              assistant.message.usage = currentMessageUsage
              assistant.message.stop_reason = message.event.delta.stop_reason ?? null
            }
            for (const assistant of responseAssistants) {
              assistant.message.usage = currentMessageUsage
              assistant.message.stop_reason = message.event.delta.stop_reason ?? null
            }
            if (message.event.delta.stop_reason != null) {
              awaitingFinalUsage = false
              if (persistSession) await recordTranscript(messages)
              if (!includePartialMessages) {
                yield* emittedAssistants
                emittedAssistants.length = 0
              }
            }
          }
          if (message.event.type === 'message_stop') {
            const creation = currentMessageUsage.cache_creation
            if (responseStartedAt && creation.ephemeral_1h_input_tokens > 0 && !creation.ephemeral_5m_input_tokens) {
              this.recapCacheExpiresAt = responseStartedAt + 60 * 60_000
            }
            awaitingFinalUsage = false
            if (persistSession) await recordTranscript(messages)
            // A user interrupt closes the SDK stream without a billed result.
            if (!this.abortController.signal.aborted) {
              this.totalUsage = accumulateUsage(
                this.totalUsage,
                currentMessageUsage,
              )
            }
          }

          if (includePartialMessages) {
            yield {
              type: 'stream_event' as const,
              ...toolSourceMetadata(message),
              event: message.event.type === 'message_start'
                ? { ...message.event, message: { ...message.event.message, usage: currentMessageUsage } }
                : message.event.type === 'message_delta'
                  ? { ...message.event, usage: currentMessageUsage } : message.event,
              session_id: getSessionId(),
              parent_tool_use_id: null,
              uuid: randomUUID(),
            }
          }

          break
        case 'attachment':
          this.mutableMessages.push(message)
          // Record inline (same reason as progress above).
          if (persistSession) {
            messages.push(message)
            if (message.attachment.type === 'max_turns_reached') {
              // The client may exit immediately after the terminal result.
              await recordTranscript(messages)
              await flushSessionStorage()
            } else if (!awaitingFinalUsage) {
              void recordTranscript(messages)
            }
          }

          // Extract structured output from StructuredOutput tool calls
          if (message.attachment.type === 'structured_output') {
            structuredOutputFromTool = message.attachment.data
          }
          // Handle max turns reached signal from query.ts
          else if (message.attachment.type === 'max_turns_reached') {
            yield {
              type: 'result',
              subtype: 'error_max_turns',
              duration_ms: Date.now() - startTime,
              duration_api_ms: getTotalAPIDuration(),
              is_error: true,
              num_turns: message.attachment.turnCount,
              stop_reason: lastStopReason,
              session_id: getSessionId(),
              total_cost_usd: getTotalCost(),
              usage: this.totalUsage,
              modelUsage: getModelUsage(),
              permission_denials: this.permissionDenials,
              fast_mode_state: getFastModeState(
                mainLoopModel,
                initialAppState.fastMode,
              ),
              uuid: randomUUID(),
              errors: [
                `Reached maximum number of turns (${message.attachment.maxTurns})`,
              ],
            }
            return
          }
          // Yield queued_command attachments as SDK user message replays
          else if (
            replayUserMessages &&
            message.attachment.type === 'queued_command'
          ) {
            yield {
              type: 'user',
              message: {
                role: 'user' as const,
                content: message.attachment.prompt,
              },
              session_id: getSessionId(),
              parent_tool_use_id: null,
              uuid: message.attachment.source_uuid || message.uuid,
              timestamp: message.timestamp,
              isReplay: true,
            } as SDKUserMessageReplay
          }
          break
        case 'stream_request_start':
          // Don't yield stream request start messages
          break
        case 'system': {
          if (message.subtype === 'informational' && message.effortReduced) {
            yield {
              type: 'system',
              subtype: 'informational',
              content: message.content,
              session_id: getSessionId(),
              uuid: message.uuid,
            }
            break
          }
          this.mutableMessages.push(message)
          // Yield compact boundary messages to SDK
          if (
            message.subtype === 'compact_boundary' &&
            message.compactMetadata
          ) {
            // Release pre-compaction messages for GC. The boundary was just
            // pushed so it's the last element. query.ts already uses
            // getMessagesAfterCompactBoundary() internally, so only
            // post-boundary messages are needed going forward.
            const mutableBoundaryIdx = this.mutableMessages.length - 1
            if (mutableBoundaryIdx > 0) {
              this.mutableMessages.splice(0, mutableBoundaryIdx)
            }
            const localBoundaryIdx = messages.length - 1
            if (localBoundaryIdx > 0) {
              messages.splice(0, localBoundaryIdx)
            }

            yield {
              type: 'system',
              subtype: 'compact_boundary' as const,
              session_id: getSessionId(),
              uuid: message.uuid,
              compact_metadata: toSDKCompactMetadata(message.compactMetadata),
            }
          }
          if (message.subtype === 'api_error') {
            yield {
              type: 'system',
              subtype: 'api_retry' as const,
              attempt: message.retryAttempt,
              max_retries: message.maxRetries,
              retry_delay_ms: message.retryInMs,
              ...(message.retryBudget ? { retry_budget: message.retryBudget } : {}),
              error_status: message.error.status ?? null,
              error: categorizeRetryableAPIError(message.error),
              session_id: getSessionId(),
              uuid: message.uuid,
            }
          }
          // Don't yield other system messages in headless mode
          break
        }
        case 'tool_use_summary':
          // Yield tool use summary messages to SDK
          yield {
            type: 'tool_use_summary' as const,
            summary: message.summary,
            preceding_tool_use_ids: message.precedingToolUseIds,
            session_id: getSessionId(),
            uuid: message.uuid,
          }
          break
      }

      // Check if USD budget has been exceeded
      if (maxBudgetUsd !== undefined && getTotalCost() >= maxBudgetUsd) {
        if (persistSession) await flushSessionStorage()
        yield {
          type: 'result',
          subtype: 'error_max_budget_usd',
          duration_ms: Date.now() - startTime,
          duration_api_ms: getTotalAPIDuration(),
          is_error: true,
          num_turns: turnCount,
          stop_reason: lastStopReason,
          session_id: getSessionId(),
          total_cost_usd: getTotalCost(),
          usage: this.totalUsage,
          modelUsage: getModelUsage(),
          permission_denials: this.permissionDenials,
          fast_mode_state: getFastModeState(
            mainLoopModel,
            initialAppState.fastMode,
          ),
          uuid: randomUUID(),
          errors: [`Reached maximum budget ($${maxBudgetUsd})`],
        }
        return
      }

      // Check if structured output retry limit exceeded (only on user messages)
      if (message.type === 'user' && jsonSchema && structuredOutputFromTool === undefined) {
        const currentCalls = countToolCalls(
          this.mutableMessages,
          SYNTHETIC_OUTPUT_TOOL_NAME,
        )
        const callsThisQuery = currentCalls - initialStructuredOutputCalls
        const maxRetries = parseInt(
          process.env.MAX_STRUCTURED_OUTPUT_RETRIES || '5',
          10,
        )
        if (callsThisQuery >= maxRetries) {
          if (persistSession) await flushSessionStorage()
          yield {
            type: 'result',
            subtype: 'error_max_structured_output_retries',
            duration_ms: Date.now() - startTime,
            duration_api_ms: getTotalAPIDuration(),
            is_error: true,
            num_turns: turnCount,
            stop_reason: lastStopReason,
            session_id: getSessionId(),
            total_cost_usd: getTotalCost(),
            usage: this.totalUsage,
            modelUsage: getModelUsage(),
            permission_denials: this.permissionDenials,
            fast_mode_state: getFastModeState(
              mainLoopModel,
              initialAppState.fastMode,
            ),
            uuid: randomUUID(),
            errors: [
              `Failed to provide valid structured output after ${maxRetries} attempts`,
            ],
          }
          return
        }
      }
    }
    logForDiagnosticsNoPII('info', 'query_engine_query_loop_completed', {
      duration_ms: Date.now() - queryLoopStart,
    })

    // Stop hooks yield progress/attachment messages AFTER the assistant
    // response (via yield* handleStopHooks in query.ts). Since #23537 pushes
    // those to `messages` inline, last(messages) can be a progress/attachment
    // instead of the assistant — which makes textResult extraction below
    // return '' and -p mode emit a blank line. Allowlist to assistant|user:
    // isResultSuccessful handles both (user with all tool_result blocks is a
    // valid successful terminal state).
    const result = messages.findLast(
      m => m.type === 'assistant' || m.type === 'user',
    )
    // Capture for the error_during_execution diagnostic — isResultSuccessful
    // is a type predicate (message is Message), so inside the false branch
    // `result` narrows to never and these accesses don't typecheck.
    const edeResultType = result?.type ?? 'undefined'
    const edeLastContentType =
      result?.type === 'assistant'
        ? (last(result.message.content)?.type ?? 'none')
        : 'n/a'

    if (persistSession) await recordTranscript(messages)
    if (!includePartialMessages) yield* emittedAssistants

    // A client can terminate the process as soon as it receives the result.
    if (persistSession) await flushSessionStorage()

    if (!isResultSuccessful(result, lastStopReason)) {
      logForDiagnosticsNoPII('info', 'query_engine_submit_completed', {
        duration_ms: Date.now() - startTime,
        result_subtype: 'error_during_execution',
        should_query: true,
        num_turns: turnCount,
      })
      yield {
        type: 'result',
        subtype: 'error_during_execution',
        duration_ms: Date.now() - startTime,
        duration_api_ms: getTotalAPIDuration(),
        is_error: true,
        num_turns: turnCount,
        stop_reason: lastStopReason,
        session_id: getSessionId(),
        total_cost_usd: getTotalCost(),
        usage: this.totalUsage,
        modelUsage: getModelUsage(),
        permission_denials: this.permissionDenials,
        fast_mode_state: getFastModeState(
          mainLoopModel,
          initialAppState.fastMode,
        ),
        uuid: randomUUID(),
        // Diagnostic prefix: these are what isResultSuccessful() checks — if
        // the result type isn't assistant-with-text/thinking or user-with-
        // tool_result, and stop_reason isn't end_turn, that's why this fired.
        // errors[] is turn-scoped via the watermark; previously it dumped the
        // entire process's logError buffer (ripgrep timeouts, ENOENT, etc).
        errors: (() => {
          const all = getInMemoryErrors()
          const start = errorLogWatermark
            ? all.lastIndexOf(errorLogWatermark) + 1
            : 0
          return [
            `[ede_diagnostic] result_type=${edeResultType} last_content_type=${edeLastContentType} stop_reason=${lastStopReason}`,
            ...all.slice(start).map(_ => _.error),
          ]
        })(),
      }
      return
    }

    // Extract the text result based on message type
    let textResult = ''
    let isApiError = false

    if (jsonSchema && structuredOutputFromTool !== undefined) {
      textResult = JSON.stringify(structuredOutputFromTool)
    } else if (result.type === 'assistant') {
      const lastContent = last(result.message.content)
      if (
        lastContent?.type === 'text' &&
        !SYNTHETIC_MESSAGES.has(lastContent.text)
      ) {
        textResult = stripMemoryTags(lastContent.text)
      }
      isApiError = Boolean(result.isApiErrorMessage)
    }

    logForDiagnosticsNoPII('info', 'query_engine_submit_completed', {
      duration_ms: Date.now() - startTime,
      result_subtype: 'success',
      should_query: true,
      is_error: isApiError,
      num_turns: turnCount,
    })
    yield {
      type: 'result',
      subtype: 'success',
      is_error: isApiError,
      duration_ms: Date.now() - startTime,
      duration_api_ms: getTotalAPIDuration(),
      num_turns: turnCount,
      result: textResult,
      stop_reason: lastStopReason,
      session_id: getSessionId(),
      total_cost_usd: getTotalCost(),
      usage: this.totalUsage,
      modelUsage: getModelUsage(),
      permission_denials: this.permissionDenials,
      structured_output: structuredOutputFromTool,
      fast_mode_state: getFastModeState(
        mainLoopModel,
        initialAppState.fastMode,
      ),
      uuid: randomUUID(),
    }
  }

  interrupt(reason?: 'send-queued-now'): void {
    this.turnInputs.close()
    this.abortController.abort(reason)
  }

  /** Finish a trusted result-producing turn after its pending tool receipts. */
  requestCompletion(): void {
    this.finishAfterTools = true
  }

  /** Reset the abort controller so the engine can be reused after an interrupt. */
  resetAbort(): void {
    this.abortController = createAbortController()
    this.finishAfterTools = false
  }

  getMessages(): readonly Message[] {
    return this.mutableMessages
  }

  canRewindToUserMessage(messageId: string): boolean {
    return this.mutableMessages.some(
      message =>
        message.type === 'user' &&
        message.uuid === messageId &&
        !message.toolUseResult,
    )
  }

  /**
   * Move the active conversation head to the point immediately before a
   * top-level user message. The transcript remains append-only; the next
   * submitted message records a new branch from the retained prefix.
   */
  rewindToUserMessage(messageId: string): number {
    const messageIndex = this.mutableMessages.findLastIndex(
      message =>
        message.type === 'user' &&
        message.uuid === messageId &&
        !message.toolUseResult,
    )
    if (messageIndex < 0) {
      throw new Error('The selected user message was not found')
    }
    const removed = this.mutableMessages.splice(messageIndex)
    evictRewoundFileTracking(removed, this.readFileState, this.loadedNestedMemoryPaths, this.config.cwd)
    return removed.length
  }

  getReadFileState(): FileStateCache {
    return this.readFileState
  }

  getSessionId(): string {
    return getSessionId()
  }

  setModel(model: string): void {
    this.config.userSpecifiedModel = model
  }
}

/**
 * Sends a single prompt to the Claude API and returns the response.
 * Assumes that claude is being used non-interactively -- will not
 * ask the user for permissions or further input.
 *
 * Convenience wrapper around QueryEngine for one-shot usage.
 */
export async function* ask({
  commands,
  prompt,
  promptUuid,
  promptUuidFromClient,
  isMeta,
  cwd,
  tools,
  refreshTools,
  mcpClients,
  verbose = false,
  thinkingConfig,
  maxTurns,
  maxBudgetUsd,
  taskBudget,
  canUseTool,
  mutableMessages = [],
  getUserSpecifiedModel,
  getReadFileCache,
  setReadFileCache,
  customSystemPrompt,
  appendSystemPrompt,
  userSpecifiedModel,
  fallbackModel,
  jsonSchema,
  getAppState,
  setAppState,
  abortController,
  replayUserMessages = false,
  includePartialMessages = false,
  forwardSubagentText,
  handleElicitation,
  agents = [],
  allowedAgentTypes,
  setSDKStatus,
  orphanedPermission,
  deferredPermissions,
}: {
  commands: Command[]
  prompt: string | Array<ContentBlockParam>
  promptUuid?: string
  promptUuidFromClient?: boolean
  isMeta?: boolean
  cwd: string
  tools: Tools
  refreshTools?: () => Tools
  verbose?: boolean
  mcpClients: MCPServerConnection[]
  thinkingConfig?: ThinkingConfig
  maxTurns?: number
  maxBudgetUsd?: number
  taskBudget?: { total: number }
  canUseTool: CanUseToolFn
  mutableMessages?: Message[]
  getUserSpecifiedModel?: () => string | undefined
  customSystemPrompt?: string
  appendSystemPrompt?: string
  userSpecifiedModel?: string
  fallbackModel?: string
  jsonSchema?: Record<string, unknown>
  getAppState: () => AppState
  setAppState: (f: (prev: AppState) => AppState) => void
  getReadFileCache: () => FileStateCache
  setReadFileCache: (cache: FileStateCache) => void
  abortController?: AbortController
  replayUserMessages?: boolean
  includePartialMessages?: boolean
  forwardSubagentText?: boolean
  handleElicitation?: ToolUseContext['handleElicitation']
  agents?: AgentDefinition[]
  allowedAgentTypes?: string[]
  setSDKStatus?: (status: SDKStatus) => void
  orphanedPermission?: OrphanedPermission
  deferredPermissions?: DeferredPermissionResume[]
}): AsyncGenerator<SDKMessage, void, unknown> {
  const engine = new QueryEngine({
    cwd,
    tools,
    refreshTools,
    commands,
    mcpClients,
    agents,
    allowedAgentTypes,
    canUseTool,
    getAppState,
    setAppState,
    initialMessages: mutableMessages,
    readFileCache: cloneFileStateCache(getReadFileCache()),
    customSystemPrompt,
    appendSystemPrompt,
    userSpecifiedModel,
    fallbackModel,
    thinkingConfig,
    maxTurns,
    maxBudgetUsd,
    taskBudget,
    jsonSchema,
    verbose,
    handleElicitation,
    replayUserMessages,
    includePartialMessages,
    forwardSubagentText,
    setSDKStatus,
    abortController,
    orphanedPermission,
    deferredPermissions,
  })

  try {
    yield* engine.submitMessage(prompt, {
      uuid: promptUuid,
      uuidFromClient: promptUuidFromClient,
      getUserSpecifiedModel,
      isMeta,
    })
  } finally {
    setReadFileCache(engine.getReadFileState())
  }
}
