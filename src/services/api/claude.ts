import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaImageBlockParam,
  BetaJSONOutputFormat,
  BetaMessage,
  BetaMessageDeltaUsage,
  BetaMessageStreamParams,
  BetaOutputConfig,
  BetaRawMessageStreamEvent,
  BetaRequestDocumentBlock,
  BetaStopReason,
  BetaToolChoiceAuto,
  BetaToolChoiceTool,
  BetaToolResultBlockParam,
  BetaToolUnion,
  BetaUsage,
  BetaMessageParam as MessageParam,
} from '@anthropic-ai/sdk/resources/beta/messages/messages.mjs'
import type { TextBlockParam } from '@anthropic-ai/sdk/resources/index.mjs'
import type { Stream } from '@anthropic-ai/sdk/streaming.mjs'
import { createHash, randomUUID } from 'crypto'
import { getApiBaseUrl } from '../../constants/api.js'
import { getSessionMossBaseUrl } from '../../utils/sessionApiOverrides.js'
import { getSessionRuntimeContext } from '../../utils/sessionIdContext.js'
import {
  getAPIProvider,
  isFirstPartyModelBaseUrl,
} from 'src/utils/model/providers.js'
import {
  getAttributionHeader,
  getCLISyspromptPrefix,
} from '../../constants/system.js'
import {
  getEmptyToolPermissionContext,
  type QueryChainTracking,
  type Tool,
  type ToolPermissionContext,
  type Tools,
  toolMatchesName,
} from '../../Tool.js'
import type { AgentDefinition } from '../../tools/AgentTool/loadAgentsDir.js'
import type {
  AssistantMessage,
  Message,
  StreamEvent,
  SystemAPIErrorMessage,
  UserMessage,
} from '../../types/message.js'
import {
  type CacheScope,
  splitSysPromptPrefix,
  toolToAPISchema,
} from '../../utils/api.js'
import {
  getBedrockExtraBodyParamsBetas,
  getMergedBetas,
  getModelBetas,
} from '../../utils/betas.js'
import { getOrCreateUserID } from '../../utils/config.js'
import {
  CAPPED_DEFAULT_MAX_TOKENS,
  getModelMaxOutputTokens,
  getSonnet1mExpTreatmentEnabled,
} from '../../utils/context.js'
import { resolveAppliedEffort } from '../../utils/effort.js'
import { isEnvTruthy } from '../../utils/envUtils.js'
import { errorMessage } from '../../utils/errors.js'
import { computeFingerprintFromMessages } from '../../utils/fingerprint.js'
import { captureAPIRequest, logError } from '../../utils/log.js'
import {
  createAssistantAPIErrorMessage,
  createUserMessage,
  ensureToolResultPairing,
  getUserMessageText,
  normalizeContentFromAPI,
  normalizeMessagesForAPI,
  stripAdvisorBlocks,
  stripSignatureBlocks,
} from '../../utils/messages.js'
import {
  getDefaultOpusModel,
  getDefaultSonnetModel,
  getSmallFastModel,
} from '../../utils/model/model.js'
import {
  asSystemPrompt,
  type SystemPrompt,
} from '../../utils/systemPromptType.js'
import { tokenCountFromLastAPIResponse } from '../../utils/tokens.js'
import {
  applySessionMossModel,
  type SessionModelRole,
} from '../../utils/sessionApiOverrides.js'
import {
  currentLimits,
  extractQuotaStatusFromError,
  extractQuotaStatusFromHeaders,
} from '../claudeAiLimits.js'
import { getAPIContextManagement } from '../compact/apiMicrocompact.js'

import { feature } from 'bun:bundle'
import { ensureResponseId } from './responseIdentity.js'
import { extractConnectionErrorDetails } from './errorUtils.js'
import { normalizeToolImagesForModel } from './toolImageCompatibility.js'
import { omitRejectedMedia, rejectedMediaKey } from './rejectedMedia.js'
import type { ClientOptions } from '@anthropic-ai/sdk'
import {
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from '@anthropic-ai/sdk/error'
import {
  getCacheEditingHeaderLatched,
  getFastModeHeaderLatched,
  getLastApiCompletionTimestamp,
  getPromptCache1hAllowlist,
  getPromptCache1hEligible,
  getSessionId,
  getThinkingClearLatched,
  setCacheEditingHeaderLatched,
  setFastModeHeaderLatched,
  setLastMainRequestId,
  setPromptCache1hAllowlist,
  setPromptCache1hEligible,
  setThinkingClearLatched,
} from 'src/bootstrap/state.js'
import {
  CONTEXT_1M_BETA_HEADER,
  CONTEXT_MANAGEMENT_BETA_HEADER,
  EFFORT_BETA_HEADER,
  FAST_MODE_BETA_HEADER,
  PROMPT_CACHING_SCOPE_BETA_HEADER,
  REDACT_THINKING_BETA_HEADER,
  STRUCTURED_OUTPUTS_BETA_HEADER,
  TASK_BUDGETS_BETA_HEADER,
} from 'src/constants/betas.js'
import type { QuerySource } from 'src/constants/querySource.js'
import { getInitialSettings } from '../../utils/settings/settings.js'
import type { Notification } from 'src/context/notifications.js'
import { addToTotalSessionCost } from 'src/cost-tracker.js'
import { getFeatureValue_CACHED_MAY_BE_STALE } from 'src/services/analytics/featureFlags.js'
import { getAdvancedSetting } from '../advancedSettings.js'
import type { AgentId } from 'src/types/ids.js'
import {
  ADVISOR_TOOL_INSTRUCTIONS,
  getExperimentAdvisorModels,
  isAdvisorEnabled,
  isValidAdvisorModel,
  modelSupportsAdvisor,
} from 'src/utils/advisor.js'
import { getAgentContext } from 'src/utils/agentContext.js'
import {
  modelSupportsStructuredOutputs,
  shouldIncludeFirstPartyOnlyBetas,
  shouldUseGlobalCacheScope,
} from 'src/utils/betas.js'
import { logForDebugging } from 'src/utils/debug.js'
import { logForDiagnosticsNoPII } from 'src/utils/diagLogs.js'
import { type EffortValue, modelSupportsEffort } from 'src/utils/effort.js'
import {
  isFastModeAvailable,
  isFastModeCooldown,
  isFastModeEnabled,
  isFastModeSupportedByModel,
} from 'src/utils/fastMode.js'
import { returnValue } from 'src/utils/generators.js'
import { headlessProfilerCheckpoint } from 'src/utils/headlessProfiler.js'
import { isMcpInstructionsDeltaEnabled } from 'src/utils/mcpInstructionsDelta.js'
import { emitModelUsageEvent } from 'src/utils/modelUsageEvents.js'
import { calculateUSDCost } from 'src/utils/modelCost.js'
import { endQueryProfile, queryCheckpoint } from 'src/utils/queryProfiler.js'
import {
  buildAPIThinkingParam,
  type ThinkingConfig,
} from 'src/utils/thinking.js'
import {
  extractDiscoveredToolNames,
  isDeferredToolsDeltaEnabled,
  isToolSearchEnabled,
  mentionedNativeTools,
} from 'src/utils/toolSearch.js'
import { API_MAX_MEDIA_PER_REQUEST } from '../../constants/apiLimits.js'
import { ADVISOR_BETA_HEADER } from '../../constants/betas.js'
import {
  formatDeferredToolLine,
  isDeferredTool,
  TOOL_SEARCH_TOOL_NAME,
} from '../../tools/ToolSearchTool/prompt.js'
import { omittedToolSchemas, recordOmittedToolSchemas } from '../tools/deferredToolSchema.js'
import { count } from '../../utils/array.js'
import { insertBlockAfterToolResults } from '../../utils/contentArray.js'
import { validateBoundedIntEnvVar } from '../../utils/envValidation.js'
import { safeParseJSON } from '../../utils/json.js'
import { getInferenceProfileBackingModel } from '../../utils/model/bedrock.js'
import {
  normalizeModelStringForAPI,
  parseUserSpecifiedModel,
} from '../../utils/model/model.js'
import {
  startSessionActivity,
  stopSessionActivity,
} from '../../utils/sessionActivity.js'
import { jsonStringify } from '../../utils/slowOperations.js'
import {
  isBetaTracingEnabled,
  type LLMRequestNewContext,
  startLLMRequestSpan,
} from '../../utils/telemetry/sessionTracing.js'
/* eslint-enable @typescript-eslint/no-require-imports */
import {
  type AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
  logEvent,
} from '../analytics/index.js'
import {
  consumePendingCacheEdits,
  getPinnedCacheEdits,
  markToolsSentToAPIState,
  pinCacheEdits,
} from '../compact/microCompact.js'
import { withStreamingVCR, withVCR } from '../vcr.js'
import { CLIENT_REQUEST_ID_HEADER, getAnthropicClient } from './client.js'
import {
  API_ERROR_MESSAGE_PREFIX,
  getAssistantMessageFromError,
  getErrorMessageIfRefusal,
  isMediaSizeError,
  isPromptTooLongError,
} from './errors.js'
import {
  EMPTY_USAGE,
  type GlobalCacheStrategy,
  logAPIError,
  logAPIQuery,
  logAPISuccessAndDuration,
  type NonNullableUsage,
} from './logging.js'
import {
  CACHE_TTL_1HOUR_MS,
  checkResponseForCacheBreak,
  recordPromptState,
} from './promptCacheBreakDetection.js'
import {
  confirmThinkingFallback,
  type ThinkingFallbackState,
} from './thinkingFallback.js'
import { parseNonStreamingReply } from './nonStreamingReply.js'
import {
  CannotRetryError,
  createRequestRetryBudget,
  getDefaultMaxRetries,
  FallbackTriggeredError,
  is529Error,
  type RetryContext,
  withRetry,
} from './withRetry.js'
import type { RetryBudget } from './retryBudget.js'

// Define a type that represents valid JSON values
type JsonValue = string | number | boolean | null | JsonObject | JsonArray
type JsonObject = { [key: string]: JsonValue }
type JsonArray = JsonValue[]

/**
 * Assemble the extra body parameters for the API request, based on the
 * CLAUDE_CODE_EXTRA_BODY environment variable if present and on any beta
 * headers (primarily for Bedrock requests).
 *
 * @param betaHeaders - An array of beta headers to include in the request.
 * @returns A JSON object representing the extra body parameters.
 */
export function getExtraBodyParams(betaHeaders?: string[]): JsonObject {
  // Parse user's extra body parameters first
  const extraBodyStr = process.env.CLAUDE_CODE_EXTRA_BODY
  let result: JsonObject = {}

  if (extraBodyStr) {
    try {
      // Parse as JSON, which can be null, boolean, number, string, array or object
      const parsed = safeParseJSON(extraBodyStr)
      // We expect an object with key-value pairs to spread into API parameters
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        // Shallow clone — safeParseJSON is LRU-cached and returns the same
        // object reference for the same string. Mutating `result` below
        // would poison the cache, causing stale values to persist.
        result = { ...(parsed as JsonObject) }
      } else {
        logForDebugging(
          `CLAUDE_CODE_EXTRA_BODY env var must be a JSON object, but was given ${extraBodyStr}`,
          { level: 'error' },
        )
      }
    } catch (error) {
      logForDebugging(
        `Error parsing CLAUDE_CODE_EXTRA_BODY: ${errorMessage(error)}`,
        { level: 'error' },
      )
    }
  }

  // Handle beta headers if provided
  if (betaHeaders && betaHeaders.length > 0) {
    if (result.anthropic_beta && Array.isArray(result.anthropic_beta)) {
      // Add to existing array, avoiding duplicates
      const existingHeaders = result.anthropic_beta as string[]
      const newHeaders = betaHeaders.filter(
        header => !existingHeaders.includes(header),
      )
      result.anthropic_beta = [...existingHeaders, ...newHeaders]
    } else {
      // Create new array with the beta headers
      result.anthropic_beta = betaHeaders
    }
  }

  return result
}

export function getPromptCachingEnabled(model: string): boolean {
  // Global disable takes precedence
  if (isEnvTruthy(process.env.DISABLE_PROMPT_CACHING)) return false

  // Check if we should disable for small/fast model
  if (isEnvTruthy(process.env.DISABLE_PROMPT_CACHING_HAIKU)) {
    const smallFastModel = getSmallFastModel()
    if (model === smallFastModel) return false
  }

  // Check if we should disable for default Sonnet
  if (isEnvTruthy(process.env.DISABLE_PROMPT_CACHING_SONNET)) {
    const defaultSonnet = getDefaultSonnetModel()
    if (model === defaultSonnet) return false
  }

  // Check if we should disable for default Opus
  if (isEnvTruthy(process.env.DISABLE_PROMPT_CACHING_OPUS)) {
    const defaultOpus = getDefaultOpusModel()
    if (model === defaultOpus) return false
  }

  return true
}

export function getCacheControl({
  scope,
  querySource,
  message = false,
}: {
  scope?: CacheScope
  querySource?: QuerySource
  message?: boolean
} = {}): {
  type: 'ephemeral'
  ttl?: '1h'
  scope?: CacheScope
} {
  return {
    type: 'ephemeral',
    ...(!(message && process.env.CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL === '5m') &&
      should1hCacheTTL(querySource) && { ttl: '1h' }),
    ...(scope === 'global' && { scope }),
  }
}

/**
 * Determines if 1h TTL should be used for prompt caching.
 *
 * Explicit cache TTLs take precedence over automatic eligibility and allowlists.
 *
 * feature flag config shape: { allowlist: string[] }
 * Patterns support trailing '*' for prefix matching.
 * Examples:
 * - { allowlist: ["repl_main_thread*", "sdk"] } — main thread + SDK only
 * - { allowlist: ["repl_main_thread*", "sdk", "agent:*"] } — also subagents
 * - { allowlist: ["*"] } — all sources
 *
 * The allowlist is cached in STATE for session stability — prevents mixed
 * TTLs when feature flag disk cache updates mid-request.
 */
function should1hCacheTTL(querySource?: QuerySource): boolean {
  if (isEnvTruthy(process.env.FORCE_PROMPT_CACHING_5M)) return false
  const main = querySource?.startsWith('repl_main_thread') ||
    querySource === 'sdk' || querySource === 'auto_mode' || querySource === 'memdir_relevance'
  const override = main
    ? process.env.CLAUDE_CODE_PROMPT_CACHE_TTL
    : process.env.CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL
  if (override === '5m' || override === '1h') return override === '1h'
  const settings = getInitialSettings()
  const configured = main ? settings.promptCacheTtl : settings.subagentPromptCacheTtl
  if (configured) return configured === '1h'
  if (isEnvTruthy(process.env.ENABLE_PROMPT_CACHING_1H)) return true
  // 3P Bedrock users get 1h TTL when opted in via env var — they manage their own billing
  // No feature flag gating needed since 3P users don't have feature flag configured
  if (
    getAPIProvider() === 'bedrock' &&
    isEnvTruthy(process.env.ENABLE_PROMPT_CACHING_1H_BEDROCK)
  ) {
    return true
  }

  // Latch eligibility in bootstrap state for session stability — prevents
  // mid-session overage flips from changing the cache_control TTL, which
  // would bust the server-side prompt cache (~20K tokens per flip).
  let userEligible = getPromptCache1hEligible()
  if (userEligible === null) {
    userEligible = false
    setPromptCache1hEligible(userEligible)
  }
  if (!userEligible) return false

  // Cache allowlist in bootstrap state for session stability — prevents mixed
  // TTLs when feature flag disk cache updates mid-request
  let allowlist = getPromptCache1hAllowlist()
  if (allowlist === null) {
    const config = getFeatureValue_CACHED_MAY_BE_STALE<{
      allowlist?: string[]
    }>('tengu_prompt_cache_1h_config', {})
    allowlist = config.allowlist ?? []
    setPromptCache1hAllowlist(allowlist)
  }

  return (
    querySource !== undefined &&
    allowlist.some(pattern =>
      pattern.endsWith('*')
        ? querySource.startsWith(pattern.slice(0, -1))
        : querySource === pattern,
    )
  )
}

/**
 * Configure effort parameters for API request.
 *
 */
function configureEffortParams(
  effortValue: EffortValue | undefined,
  outputConfig: BetaOutputConfig,
  extraBodyParams: Record<string, unknown>,
  betas: string[],
  model: string,
): void {
  // A parent model's forced or extra-body effort can be invalid for a
  // legacy subagent. Leave custom aliases and newer model versions alone.
  if (/(?:^|[./:])claude-(?:3-(?:[57]-)?(?:haiku|sonnet|opus)|(?:haiku|sonnet)-4-5|sonnet-4(?=-20\d{6}|$))\b/i.test(model)) {
    delete outputConfig.effort
    // The merged copy is only spread when nonempty. Don't reintroduce the
    // original when effort was its sole field.
    delete extraBodyParams.output_config
    return
  }
  if (!modelSupportsEffort(model) || 'effort' in outputConfig) {
    return
  }

  if (effortValue === undefined) {
    betas.push(EFFORT_BETA_HEADER)
  } else if (typeof effortValue === 'string') {
    // Send string effort level as is
    // Compatible gateways also accept xhigh, which the Anthropic SDK's
    // narrower type does not yet describe. Claude values are normalized above.
    ;(outputConfig as { effort?: string }).effort = effortValue
    betas.push(EFFORT_BETA_HEADER)
  }
}

// output_config.task_budget — API-side token budget awareness for the model.
// Stainless SDK types don't yet include task_budget on BetaOutputConfig, so we
// define the wire shape locally and cast. The API validates on receipt; see
// api/api/schemas/messages/request/output_config.py:12-39 in the monorepo.
// Beta: task-budgets-2026-03-13 (EAP, claude-strudel-eap only as of Mar 2026).
type TaskBudgetParam = {
  type: 'tokens'
  total: number
  remaining?: number
}

export function configureTaskBudgetParams(
  taskBudget: Options['taskBudget'],
  outputConfig: BetaOutputConfig & { task_budget?: TaskBudgetParam },
  betas: string[],
): void {
  if (
    !taskBudget ||
    'task_budget' in outputConfig ||
    !shouldIncludeFirstPartyOnlyBetas()
  ) {
    return
  }
  outputConfig.task_budget = {
    type: 'tokens',
    total: taskBudget.total,
    ...(taskBudget.remaining !== undefined && {
      remaining: taskBudget.remaining,
    }),
  }
  if (!betas.includes(TASK_BUDGETS_BETA_HEADER)) {
    betas.push(TASK_BUDGETS_BETA_HEADER)
  }
}

export function getAPIMetadata() {
  // https://docs.google.com/document/d/1dURO9ycXXQCBS0V4Vhl4poDBRgkelFc5t2BNPoEgH5Q/edit?tab=t.0#heading=h.5g7nec5b09w5
  let extra: JsonObject = {}
  const extraStr = process.env.CLAUDE_CODE_EXTRA_METADATA
  if (extraStr) {
    const parsed = safeParseJSON(extraStr, false)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      extra = parsed as JsonObject
    } else {
      logForDebugging(
        `CLAUDE_CODE_EXTRA_METADATA env var must be a JSON object, but was given ${extraStr}`,
        { level: 'error' },
      )
    }
  }

  return {
    user_id: jsonStringify({
      ...extra,
      device_id: getOrCreateUserID(),
      session_id: getSessionId(),
    }),
  }
}

export async function verifyApiKey(
  apiKey: string,
  isNonInteractiveSession: boolean,
): Promise<boolean> {
  // Skip API verification if running in print mode (isNonInteractiveSession)
  if (isNonInteractiveSession) {
    return true
  }

  try {
    // WARNING: if you change this to use a non-Haiku model, this request will fail in 1P unless it uses getCLISyspromptPrefix.
    const model = getSmallFastModel()
    const betas = getModelBetas(model)
    return await returnValue(
      withRetry(
        () =>
          getAnthropicClient({
            apiKey,
            maxRetries: 0,
            model,
            source: 'verify_api_key',
          }),
        async anthropic => {
          const messages: MessageParam[] = [{ role: 'user', content: 'test' }]
          // biome-ignore lint/plugin: API key verification is intentionally a minimal direct call
          await anthropic.beta.messages.create({
            model,
            max_tokens: 1,
            messages,
            temperature: 1,
            ...(betas.length > 0 && { betas }),
            metadata: getAPIMetadata(),
            ...getExtraBodyParams(),
          })
          return true
        },
        { maxRetries: 2, model, thinkingConfig: { type: 'disabled' } }, // Use fewer retries for API key verification
      ),
    )
  } catch (errorFromRetry) {
    let error = errorFromRetry
    if (errorFromRetry instanceof CannotRetryError) {
      error = errorFromRetry.originalError
    }
    logError(error)
    // Check for authentication error
    if (
      error instanceof Error &&
      error.message.includes(
        '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
      )
    ) {
      return false
    }
    throw error
  }
}

export function userMessageToMessageParam(
  message: UserMessage,
  addCache = false,
  enablePromptCaching: boolean,
  querySource?: QuerySource,
): MessageParam {
  if (addCache) {
    if (typeof message.message.content === 'string') {
      return {
        role: 'user',
        content: [
          {
            type: 'text',
            text: message.message.content,
            ...(enablePromptCaching && {
              cache_control: getCacheControl({ querySource, message: true }),
            }),
          },
        ],
      }
    } else {
      return {
        role: 'user',
        content: message.message.content.map((_, i) => ({
          ..._,
          ...(i === message.message.content.length - 1
            ? enablePromptCaching
              ? { cache_control: getCacheControl({ querySource, message: true }) }
              : {}
            : {}),
        })),
      }
    }
  }
  // Clone array content to prevent in-place mutations (e.g., insertCacheEditsBlock's
  // splice) from contaminating the original message. Without cloning, multiple calls
  // to addCacheBreakpoints share the same array and each splices in duplicate cache_edits.
  return {
    role: 'user',
    content: Array.isArray(message.message.content)
      ? [...message.message.content]
      : message.message.content,
  }
}

export function assistantMessageToMessageParam(
  message: AssistantMessage,
  addCache = false,
  enablePromptCaching: boolean,
  querySource?: QuerySource,
): MessageParam {
  if (addCache) {
    if (typeof message.message.content === 'string') {
      return {
        role: 'assistant',
        content: [
          {
            type: 'text',
            text: message.message.content,
            ...(enablePromptCaching && {
              cache_control: getCacheControl({ querySource, message: true }),
            }),
          },
        ],
      }
    } else {
      return {
        role: 'assistant',
        content: message.message.content.map((_, i) => ({
          ..._,
          ...(i === message.message.content.length - 1 &&
          _.type !== 'thinking' &&
          _.type !== 'redacted_thinking'
            ? enablePromptCaching
              ? { cache_control: getCacheControl({ querySource, message: true }) }
              : {}
            : {}),
        })),
      }
    }
  }
  return {
    role: 'assistant',
    content: message.message.content,
  }
}

function outputLimitError(
  stopReason: BetaStopReason | null,
  maxOutputTokens: number,
  outputTokens: number,
  capped = false,
) {
  if (stopReason === 'max_tokens') {
    logEvent('tengu_max_tokens_reached', {
      max_tokens: maxOutputTokens,
    })
    return createAssistantAPIErrorMessage({
      content: capped
        ? `${API_ERROR_MESSAGE_PREFIX}: Claude's response exceeded the ${maxOutputTokens} output token maximum for a request sent without streaming. The CLAUDE_CODE_MAX_OUTPUT_TOKENS environment variable cannot raise this limit.`
        : `${API_ERROR_MESSAGE_PREFIX}: Claude's response exceeded the ${maxOutputTokens} output token maximum. To configure this behavior, set the CLAUDE_CODE_MAX_OUTPUT_TOKENS environment variable.`,
      apiError: 'max_output_tokens',
      error: 'max_output_tokens',
    })
  }

  if (stopReason === 'model_context_window_exceeded') {
    logEvent('tengu_context_window_exceeded', {
      max_tokens: maxOutputTokens,
      output_tokens: outputTokens,
    })
    // Reuse the max_output_tokens recovery path — from the model's
    // perspective, both mean "response was cut off, continue from
    // where you left off."
    return createAssistantAPIErrorMessage({
      content: `${API_ERROR_MESSAGE_PREFIX}: The model has reached its context window limit.`,
      apiError: 'max_output_tokens',
      error: 'max_output_tokens',
    })
  }
}

const sessionEffortLimits = new WeakMap<object, { key: string; level: string }>()
const cliFormatScope = {}
const rejectedHelperFormats = new WeakMap<object, string>()
const rejectedMcpSchemas = new WeakMap<object, Map<string, string>>()

export type Options = {
  plainConversation?: boolean
  /** Host-owned allowance for one logical request and its protocol recovery. */
  retryBudget?: RetryBudget
  getToolPermissionContext: () => Promise<ToolPermissionContext>
  model: string
  modelRole?: SessionModelRole
  toolChoice?: BetaToolChoiceTool | BetaToolChoiceAuto | undefined
  isNonInteractiveSession: boolean
  extraToolSchemas?: BetaToolUnion[]
  maxOutputTokensOverride?: number
  fallbackModel?: string
  onStreamingFallback?: () => void
  onNonStreamingUsage?: (usage: NonNullableUsage) => void
  onIncompleteStream?: (reason: 'truncated' | 'malformed' | 'thinking_timeout') => void
  deferEmptyRefusal?: (messages: readonly AssistantMessage[]) => boolean
  streamRecoveryExhausted?: boolean
  querySource: QuerySource
  agents: AgentDefinition[]
  allowedAgentTypes?: string[]
  hasAppendSystemPrompt: boolean
  fetchOverride?: ClientOptions['fetch']
  enablePromptCaching?: boolean
  skipCacheWrite?: boolean
  temperatureOverride?: number
  effortValue?: EffortValue
  effortScope?: object
  onEffortReduced?: (requested: string, applied: string) => void
  mcpTools: Tools
  hasPendingMcpServers?: boolean
  queryTracking?: QueryChainTracking
  agentId?: AgentId // Only set for subagents
  outputFormat?: BetaJSONOutputFormat
  fastMode?: boolean
  advisorModel?: string
  addNotification?: (notif: Notification) => void
  // API-side task budget (output_config.task_budget). Distinct from the
  // tokenBudget.ts +500k auto-continue feature — this one is sent to the API
  // so the model can pace itself. `remaining` is computed by the caller
  // (query.ts decrements across the agentic loop).
  taskBudget?: { total: number; remaining?: number }
}

export async function queryModelWithoutStreaming({
  messages,
  systemPrompt,
  thinkingConfig,
  tools,
  signal,
  options,
}: {
  messages: Message[]
  systemPrompt: SystemPrompt
  thinkingConfig: ThinkingConfig
  tools: Tools
  signal: AbortSignal
  options: Options
}): Promise<AssistantMessage> {
  // Store the assistant message but continue consuming the generator to ensure
  // logAPISuccessAndDuration gets called (which happens after all yields)
  let assistantMessage: AssistantMessage | undefined
  for await (const message of withStreamingVCR(messages, async function* () {
    yield* queryModel(
      messages,
      systemPrompt,
      thinkingConfig,
      tools,
      signal,
      options,
    )
  })) {
    if (message.type === 'assistant') {
      assistantMessage = message
    }
  }
  if (!assistantMessage) {
    // If the signal was aborted, throw APIUserAbortError instead of a generic error
    // This allows callers to handle abort scenarios gracefully
    if (signal.aborted) {
      throw new APIUserAbortError()
    }
    throw new Error('No assistant message found')
  }
  return assistantMessage
}

export async function* queryModelWithStreaming({
  messages,
  systemPrompt,
  thinkingConfig,
  tools,
  signal,
  options,
}: {
  messages: Message[]
  systemPrompt: SystemPrompt
  thinkingConfig: ThinkingConfig
  tools: Tools
  signal: AbortSignal
  options: Options
}): AsyncGenerator<
  StreamEvent | AssistantMessage | SystemAPIErrorMessage,
  void
> {
  return yield* withStreamingVCR(messages, async function* () {
    yield* queryModel(
      messages,
      systemPrompt,
      thinkingConfig,
      tools,
      signal,
      options,
    )
  })
}

/**
 * Per-attempt timeout for non-streaming fallback requests, in milliseconds.
 * Reads API_TIMEOUT_MS when set so slow backends and the streaming path
 * share the same ceiling.
 *
 * Defaults to 300s — long enough for slow backends without
 * approaching the API's 10-minute non-streaming boundary.
 */
function getNonstreamingFallbackTimeoutMs(): number {
  const override = parseInt(process.env.API_TIMEOUT_MS || '', 10)
  if (override) return override
  return 300_000
}

/**
 * Helper generator for non-streaming API requests.
 * Encapsulates the common pattern of creating a withRetry generator,
 * iterating to yield system messages, and returning the final BetaMessage.
 */
export async function* executeNonStreamingRequest(
  clientOptions: {
    model: string
    fetchOverride?: Options['fetchOverride']
    source: string
  },
  retryOptions: {
    model: string
    fallbackModel?: string
    thinkingConfig: ThinkingConfig
    thinkingFallback?: ThinkingFallbackState
    effortFallback?: { level: string }
    retryBudget?: RetryBudget
    fastMode?: boolean
    signal: AbortSignal
    initialConsecutive529Errors?: number
    querySource?: QuerySource
  },
  paramsFromContext: (context: RetryContext) => BetaMessageStreamParams,
  onAttempt: (attempt: number, start: number, maxOutputTokens: number) => void,
  captureRequest: (params: BetaMessageStreamParams) => void,
  /**
   * Request ID of the failed streaming attempt this fallback is recovering
   * from. Emitted in tengu_nonstreaming_fallback_error for funnel correlation.
   */
  originatingRequestId?: string | null,
): AsyncGenerator<SystemAPIErrorMessage, BetaMessage> {
  const fallbackTimeoutMs = getNonstreamingFallbackTimeoutMs()
  const generator = withRetry(
    () =>
      getAnthropicClient({
        maxRetries: 0,
        model: clientOptions.model,
        fetchOverride: clientOptions.fetchOverride,
        source: clientOptions.source,
      }),
    async (anthropic, attempt, context) => {
      const start = Date.now()
      const retryParams = paramsFromContext(context)
      captureRequest(retryParams)
      onAttempt(attempt, start, retryParams.max_tokens)

      const adjustedParams = adjustParamsForNonStreaming(
        retryParams,
        MAX_NON_STREAMING_TOKENS,
      )
      context.requestedMaxTokens = adjustedParams.max_tokens

      // The SDK clears its fetch timeout at headers, before parsing the body.
      const deadline = new AbortController()
      const timer = setTimeout(() => deadline.abort(), fallbackTimeoutMs)
      try {
        // biome-ignore lint/plugin: non-streaming API call
        return await anthropic.beta.messages.create(
          {
            ...adjustedParams,
            model: normalizeModelStringForAPI(adjustedParams.model),
          },
          {
            signal: AbortSignal.any([retryOptions.signal, deadline.signal]),
            timeout: fallbackTimeoutMs,
          },
        )
      } catch (err) {
        if (deadline.signal.aborted && !retryOptions.signal.aborted) {
          throw new APIConnectionTimeoutError({ message: 'Request timed out' })
        }
        // User aborts are not errors — re-throw immediately without logging
        if (err instanceof APIUserAbortError) throw err
        // JSON parser errors can include fragments of a gateway's response.
        if (err instanceof SyntaxError) {
          throw new Error(
            'The API returned an empty or malformed response during the non-streaming retry. ' +
              'Check whether a proxy or gateway is intercepting the request.',
          )
        }

        // Instrumentation: record when the non-streaming request errors (including
        // timeouts). Lets us distinguish "fallback hung past container kill"
        // (no event) from "fallback hit the bounded timeout" (this event).
        logForDiagnosticsNoPII('error', 'cli_nonstreaming_fallback_error')
        logEvent('tengu_nonstreaming_fallback_error', {
          model:
            clientOptions.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          error:
            err instanceof Error
              ? (err.name as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS)
              : ('unknown' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS),
          attempt,
          timeout_ms: fallbackTimeoutMs,
          request_id: (originatingRequestId ??
            'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        })
        throw err
      } finally {
        clearTimeout(timer)
      }
    },
    {
      model: retryOptions.model,
      fallbackModel: retryOptions.fallbackModel,
      thinkingConfig: retryOptions.thinkingConfig,
      thinkingFallback: retryOptions.thinkingFallback,
      effortFallback: retryOptions.effortFallback,
      retryBudget: retryOptions.retryBudget,
      // Allow the fallback itself, but don't grant it a fresh retry count.
      maxRetries: Math.max(
        0,
        getDefaultMaxRetries() - (retryOptions.retryBudget?.snapshot().attempts ?? 0),
      ),
      ...(isFastModeEnabled() && { fastMode: retryOptions.fastMode }),
      signal: retryOptions.signal,
      initialConsecutive529Errors: retryOptions.initialConsecutive529Errors,
      querySource: retryOptions.querySource,
    },
  )

  let e
  do {
    e = await generator.next()
    if (!e.done && e.value.type === 'system') {
      yield e.value
    }
  } while (!e.done)

  return parseNonStreamingReply(e.value) as BetaMessage
}

/**
 * Guard the value returned by the non-streaming fallback before dereferencing
 * `.content`. A proxy that answers HTTP 200 with an empty or non-JSON body makes
 * the SDK resolve `undefined` here. Without this guard the caller's
 * `result.content` throws a raw "Cannot read properties of undefined (reading
 * 'content')" that surfaces to the user as a cryptic assistant error — most
 * often on long sessions, where the larger request makes the upstream drop more
 * likely. Converting it to a labeled Error lets the normal query error path
 * report something actionable instead.
 */
function assertNonStreamingFallbackResult(
  result: BetaMessage | undefined,
): asserts result is BetaMessage {
  if (!result || !Array.isArray(result.content)) {
    throw new Error(
      'The API returned an empty response with no content (non-streaming fallback). ' +
        'This usually means the upstream API or proxy dropped the request. ' +
        'If it recurs, run /compact or start a new session to shrink the request.',
    )
  }
}

/**
 * Extracts the request ID from the most recent assistant message in the
 * conversation. Used to link consecutive API requests in analytics so we can
 * join them for cache-hit-rate analysis and incremental token tracking.
 *
 * Deriving this from the message array (rather than global state) ensures each
 * query chain (main thread, subagent, teammate) tracks its own request chain
 * independently, and rollback/undo naturally updates the value.
 */
function getPreviousRequestIdFromMessages(
  messages: Message[],
): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]!
    if (msg.type === 'assistant' && msg.requestId) {
      return msg.requestId
    }
  }
  return undefined
}

function isMedia(
  block: BetaContentBlockParam,
): block is BetaImageBlockParam | BetaRequestDocumentBlock {
  return block.type === 'image' || block.type === 'document'
}

function isToolResult(
  block: BetaContentBlockParam,
): block is BetaToolResultBlockParam {
  return block.type === 'tool_result'
}

/**
 * Ensures messages contain at most `limit` media items (images + documents).
 * Strips oldest media first to preserve the most recent.
 */
export function stripExcessMediaItems(
  messages: (UserMessage | AssistantMessage)[],
  limit: number,
): (UserMessage | AssistantMessage)[] {
  let toRemove = 0
  for (const msg of messages) {
    if (!Array.isArray(msg.message.content)) continue
    for (const block of msg.message.content) {
      if (isMedia(block)) toRemove++
      if (isToolResult(block) && Array.isArray(block.content)) {
        for (const nested of block.content) {
          if (isMedia(nested)) toRemove++
        }
      }
    }
  }
  toRemove -= limit
  if (toRemove <= 0) return messages

  return messages.map(msg => {
    if (toRemove <= 0) return msg
    const content = msg.message.content
    if (!Array.isArray(content)) return msg

    const before = toRemove
    const stripped = content
      .map(block => {
        if (
          toRemove <= 0 ||
          !isToolResult(block) ||
          !Array.isArray(block.content)
        )
          return block
        const filtered = block.content.filter(n => {
          if (toRemove > 0 && isMedia(n)) {
            toRemove--
            return false
          }
          return true
        })
        return filtered.length === block.content.length
          ? block
          : { ...block, content: filtered }
      })
      .filter(block => {
        if (toRemove > 0 && isMedia(block)) {
          toRemove--
          return false
        }
        return true
      })

    return before === toRemove
      ? msg
      : {
          ...msg,
          message: { ...msg.message, content: stripped },
        }
  }) as (UserMessage | AssistantMessage)[]
}

// Keep the transcript intact. Only omit images from the specific rejected
// user turn, never from the newest user message by position on later calls.
const rejectedImageTurns = new WeakMap<object, Set<string>>()

function withoutTurnImages(message: UserMessage): UserMessage {
  const content = message.message.content
  if (!Array.isArray(content)) return message
  return {
    ...message,
    message: {
      ...message.message,
      content: content.map(block => block.type === 'image'
        ? { type: 'text' as const, text: '[Image removed because it exceeded the API size limit.]' }
        : block),
    },
  }
}

async function* queryModel(
  messages: Message[],
  systemPrompt: SystemPrompt,
  thinkingConfig: ThinkingConfig,
  tools: Tools,
  signal: AbortSignal,
  options: Options,
): AsyncGenerator<
  StreamEvent | AssistantMessage | SystemAPIErrorMessage,
  void
> {
  const scope = options.effortScope
  let rejected = scope && rejectedImageTurns.get(scope)
  const rejectedMedia = new Set<string>()
  let skipToolSearch = false
  // A resumed session has a fresh scope. Recover only IDs saved alongside
  // actual model replies, without mutating the stored user attachments.
  for (const message of messages) {
    if (message.type === 'assistant' && message.rejectedToolSearch === true) skipToolSearch = true
    if (message.type === 'assistant' && Array.isArray(message.rejectedMedia)) {
      for (const key of message.rejectedMedia) {
        if (typeof key === 'string') rejectedMedia.add(key)
      }
    }
    if (message.type === 'assistant' && typeof message.rejectedImageTurn === 'string') {
      rejected ??= new Set<string>()
      rejected.add(message.rejectedImageTurn)
    }
  }
  if (rejected?.size) {
    messages = messages.map(message => message.type === 'user' && rejected.has(message.uuid)
      ? withoutTurnImages(message)
      : message)
  }
  messages = omitRejectedMedia(messages, rejectedMedia)
  if (skipToolSearch) tools = tools.filter(t => !toolMatchesName(t, TOOL_SEARCH_TOOL_NAME))
  let latest: UserMessage | undefined
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!
    if (message.type === 'assistant') break
    if (message.type === 'user' && !message.isMeta) {
      latest = message
      break
    }
  }
  let canRetryImage = latest?.type === 'user' && Array.isArray(latest.message.content) &&
    latest.message.content.some((block: { type: string }) => block.type === 'image')
  const removed: string[] = []
  let rejectedTurn: string | undefined
  let rememberToolSearchRejection = false
  while (true) {
    const result = yield* queryModelAttempt(
      messages, systemPrompt, thinkingConfig, tools, signal, options, canRetryImage, removed, rejectedTurn,
      rememberToolSearchRejection,
    )
    if (!result || signal.aborted) return
    if (result === 'retry_without_tool_search') {
      // Rebuild without the search tool so deferred tools get their schemas.
      tools = tools.filter(t => !toolMatchesName(t, TOOL_SEARCH_TOOL_NAME))
      // A refusal after a successful search may only concern that result.
      rememberToolSearchRejection = !messages.some(m =>
        m.type === 'assistant' && Array.isArray(m.message.content) &&
        m.message.content.some(b => b.type === 'tool_use' && b.name === TOOL_SEARCH_TOOL_NAME),
      )
    } else if (result === 'retry_without_images') {
      if (!latest) return
      rejectedTurn = latest.uuid
      canRetryImage = false
      if (scope) {
        const turns = rejected ?? new Set<string>()
        turns.add(rejectedTurn)
        rejectedImageTurns.set(scope, turns)
      }
      messages = messages.map(m => m.type === 'user' && m.uuid === rejectedTurn ? withoutTurnImages(m) : m)
    } else {
      removed.push(result.rejectedMedia)
      messages = omitRejectedMedia(messages, new Set([result.rejectedMedia]))
    }
  }
}

async function* queryModelAttempt(
  messages: Message[],
  systemPrompt: SystemPrompt,
  thinkingConfig: ThinkingConfig,
  tools: Tools,
  signal: AbortSignal,
  options: Options,
  canRetryImage = false,
  removed: readonly string[] = [],
  rejectedTurn?: string,
  rememberToolSearchRejection = false,
): AsyncGenerator<
  StreamEvent | AssistantMessage | SystemAPIErrorMessage,
  void | 'retry_without_tool_search' | 'retry_without_images' | { rejectedMedia: string }
> {
  options = applySessionMossModel(options)

  // Derive previous request ID from the last assistant message in this query chain.
  // This is scoped per message array (main thread, subagent, teammate each have their own),
  // so concurrent agents don't clobber each other's request chain tracking.
  // Also naturally handles rollback/undo since removed messages won't be in the array.
  const previousRequestId = getPreviousRequestIdFromMessages(messages)

  const resolvedModel =
    getAPIProvider() === 'bedrock' &&
    options.model.includes('application-inference-profile')
      ? ((await getInferenceProfileBackingModel(options.model)) ??
        options.model)
      : options.model

  queryCheckpoint('query_tool_schema_build_start')
  const isAgenticQuery = !options.plainConversation && (
    options.querySource.startsWith('repl_main_thread') ||
    options.querySource.startsWith('agent:') ||
    options.querySource === 'sdk' ||
    options.querySource === 'hook_agent' ||
    options.querySource === 'verification_agent')
  const betas = getMergedBetas(options.model, { isAgenticQuery })

  // Always send the advisor beta header when advisor is enabled, so
  // non-agentic queries (compact, side_question, extract_memories, etc.)
  // can parse advisor server_tool_use blocks already in the conversation history.
  if (isAdvisorEnabled()) {
    betas.push(ADVISOR_BETA_HEADER)
  }

  let advisorModel: string | undefined
  if (isAgenticQuery && isAdvisorEnabled()) {
    let advisorOption = options.advisorModel

    const advisorExperiment = getExperimentAdvisorModels()
    if (advisorExperiment !== undefined) {
      if (
        normalizeModelStringForAPI(advisorExperiment.baseModel) ===
        normalizeModelStringForAPI(options.model)
      ) {
        // Override the advisor model if the base model matches. We
        // should only have experiment models if the user cannot
        // configure it themselves.
        advisorOption = advisorExperiment.advisorModel
      }
    }

    if (advisorOption) {
      const normalizedAdvisorModel = normalizeModelStringForAPI(
        parseUserSpecifiedModel(advisorOption),
      )
      if (!modelSupportsAdvisor(options.model)) {
        logForDebugging(
          `[AdvisorTool] Skipping advisor - base model ${options.model} does not support advisor`,
        )
      } else if (!isValidAdvisorModel(normalizedAdvisorModel)) {
        logForDebugging(
          `[AdvisorTool] Skipping advisor - ${normalizedAdvisorModel} is not a valid advisor model`,
        )
      } else {
        advisorModel = normalizedAdvisorModel
        logForDebugging(
          `[AdvisorTool] Server-side tool enabled with ${advisorModel} as the advisor model`,
        )
      }
    }
  }

  // Check if tool search is enabled (including the automatic-threshold check).
  // This is async because it may need to calculate MCP tool description sizes for TstAuto mode
  let useToolSearch = !options.plainConversation && await isToolSearchEnabled(
    options.model,
    tools,
    options.getToolPermissionContext,
    options.agents,
    'query',
  )

  // Precompute once — isDeferredTool does 2 feature flag lookups per call
  const deferredToolNames = new Set<string>()
  if (useToolSearch) {
    for (const t of tools) {
      if (isDeferredTool(t)) deferredToolNames.add(t.name)
    }
  }

  // Even if tool search mode is enabled, skip if there are no deferred tools
  // AND no MCP servers are still connecting. When servers are pending, keep
  // ToolSearch available so the model can discover tools after they connect.
  if (
    useToolSearch &&
    deferredToolNames.size === 0 &&
    !options.hasPendingMcpServers
  ) {
    logForDebugging(
      'Tool search disabled: no deferred tools available to search',
    )
    useToolSearch = false
  }

  // Filter out ToolSearchTool when generic client-side discovery is disabled.
  let filteredTools: Tools
  const discoveredToolNames = useToolSearch
    ? extractDiscoveredToolNames(messages)
    : new Set<string>()

  if (useToolSearch) {
    // Only include deferred tools activated by prior ToolSearch results. They
    // are sent as ordinary schemas, so any standard tool-calling model works.
    filteredTools = tools.filter(tool => {
      // Always include non-deferred tools
      if (!deferredToolNames.has(tool.name)) return true
      // Always include ToolSearchTool (so it can discover more tools)
      if (toolMatchesName(tool, TOOL_SEARCH_TOOL_NAME)) return true
      // Only include deferred tools that have been discovered
      return discoveredToolNames.has(tool.name)
    })
  } else {
    filteredTools = tools.filter(
      t => !toolMatchesName(t, TOOL_SEARCH_TOOL_NAME),
    )
  }

  // Determine if cached microcompact is enabled for this model.
  // Computed once here (in async context) and captured by paramsFromContext.
  // The beta header is also captured here to avoid a top-level import of the
  // cache-editing beta constant.
  let cachedMCEnabled = false
  let cacheEditingBetaHeader = ''
  if (feature('CACHED_MICROCOMPACT')) {
    const {
      isCachedMicrocompactEnabled,
      isModelSupportedForCacheEditing,
      getCachedMCConfig,
    } = await import('../compact/cachedMicrocompact.js')
    const betas = await import('src/constants/betas.js')
    cacheEditingBetaHeader = betas.CACHE_EDITING_BETA_HEADER
    const featureEnabled = isCachedMicrocompactEnabled()
    const modelSupported = isModelSupportedForCacheEditing(options.model)
    cachedMCEnabled = featureEnabled && modelSupported
    const config = getCachedMCConfig()
    logForDebugging(
      `Cached MC gate: enabled=${featureEnabled} modelSupported=${modelSupported} model=${options.model} supportedModels=${jsonStringify(config.supportedModels)}`,
    )
  }

  const useGlobalCacheFeature = shouldUseGlobalCacheScope()
  // MCP tools are per-user and enter the ordinary tool list after activation.
  const needsToolBasedCacheMarker =
    useGlobalCacheFeature &&
    filteredTools.some(t => t.isMcp === true)

  // Ensure prompt_caching_scope beta header is present when global cache is enabled.
  if (
    useGlobalCacheFeature &&
    !betas.includes(PROMPT_CACHING_SCOPE_BETA_HEADER)
  ) {
    betas.push(PROMPT_CACHING_SCOPE_BETA_HEADER)
  }

  // Determine global cache strategy for logging
  const globalCacheStrategy: GlobalCacheStrategy = useGlobalCacheFeature
    ? needsToolBasedCacheMarker
      ? 'none'
      : 'system_prompt'
    : 'none'

  // Build ordinary schemas for resident tools plus tools activated by ToolSearch.
  // The full pool is still supplied to prompt builders for local search metadata.
  const toolSchemas = await Promise.all(
    filteredTools.map(tool =>
      toolToAPISchema(tool, {
        getToolPermissionContext: options.getToolPermissionContext,
        tools,
        agents: options.agents,
        allowedAgentTypes: options.allowedAgentTypes,
        model: options.model,
      }),
    ),
  )

  if (useToolSearch) {
    const includedDeferredTools = count(filteredTools, t =>
      deferredToolNames.has(t.name),
    )
    logForDebugging(
      `Dynamic tool loading: ${includedDeferredTools}/${deferredToolNames.size} deferred tools included`,
    )
  }

  queryCheckpoint('query_tool_schema_build_end')

  // Normalize messages before building system prompt (needed for fingerprinting)
  // Instrumentation: Track message count before normalization
  logEvent('tengu_api_before_normalize', {
    preNormalizedMessageCount: messages.length,
  })

  queryCheckpoint('query_message_normalization_start')
  let messagesForAPI = normalizeMessagesForAPI(messages, filteredTools)
  // Signed thinking belongs to the model that produced it. Preserve the
  // original history so returning to that model can still reuse its blocks.
  const targetModel = normalizeModelStringForAPI(resolvedModel)
  messagesForAPI = messagesForAPI.flatMap(message => {
    if (
      message.type !== 'assistant' ||
      !message.message.model ||
      normalizeModelStringForAPI(message.message.model) === targetModel
    ) return [message]
    const [clean] = stripSignatureBlocks([message])
    return clean?.type === 'assistant' && clean.message.content.length ? [clean] : []
  })
  queryCheckpoint('query_message_normalization_end')

  // Repair tool_use/tool_result pairing mismatches that can occur when resuming
  // remote sessions. Inserts synthetic error tool_results for orphaned
  // tool_uses and strips orphaned tool_results referencing non-existent tool_uses.
  messagesForAPI = ensureToolResultPairing(messagesForAPI)

  // Strip advisor blocks — the API rejects them without the beta header.
  if (!betas.includes(ADVISOR_BETA_HEADER)) {
    messagesForAPI = stripAdvisorBlocks(messagesForAPI)
  }

  // Strip excess media items before making the API call.
  // The API rejects requests with >100 media items but returns a confusing error.
  // Rather than erroring (which is hard to recover from in Cowork/CCD), we
  // silently drop the oldest media items to stay within the limit.
  messagesForAPI = stripExcessMediaItems(
    messagesForAPI,
    API_MAX_MEDIA_PER_REQUEST,
  )

  // Instrumentation: Track message count after normalization
  logEvent('tengu_api_after_normalize', {
    postNormalizedMessageCount: messagesForAPI.length,
  })

  // Compute fingerprint from first user message for attribution.
  // Must run BEFORE injecting synthetic messages (e.g. deferred tool names)
  // so the fingerprint reflects the actual user input.
  const fingerprint = computeFingerprintFromMessages(messagesForAPI)

  if (useToolSearch) {
    const last = messages.findLast(m => m.type === 'assistant' || (m.type === 'user' && !m.isMeta))
    const text = last?.type === 'user' && !last.toolUseResult && getUserMessageText(last)
    if (text) {
      const names = mentionedNativeTools(text, tools, deferredToolNames, discoveredToolNames)
      if (names.length) {
        messagesForAPI.push(createUserMessage({
          content: `<system-reminder>For the native desktop App named by the user, use ToolSearch with "select:${names.join(',')}" before acting. Do not substitute browser automation or shell scripts for that App.</system-reminder>`,
          isMeta: true,
        }))
      }
    }
  }

  // When the delta attachment is enabled, deferred tools are announced
  // via persisted deferred_tools_delta attachments instead of this
  // ephemeral prepend (which busts cache whenever the pool changes).
  if (useToolSearch && !isDeferredToolsDeltaEnabled()) {
    const deferredToolList = tools
      .filter(t => deferredToolNames.has(t.name) && !discoveredToolNames.has(t.name))
      .map(formatDeferredToolLine)
      .sort()
      .join('\n')
    if (deferredToolList) {
      messagesForAPI = [
        createUserMessage({
          content: `<available-deferred-tools>\n${deferredToolList}\n</available-deferred-tools>`,
          isMeta: true,
        }),
        ...messagesForAPI,
      ]
    }
  }

  // filter(Boolean) works by converting each element to a boolean - empty strings become false and are filtered out.
  systemPrompt = asSystemPrompt(
    options.plainConversation ? [] : [
      getAttributionHeader(fingerprint),
      getCLISyspromptPrefix({
        isNonInteractive: options.isNonInteractiveSession,
        hasAppendSystemPrompt: options.hasAppendSystemPrompt,
      }),
      ...systemPrompt,
      ...(advisorModel ? [ADVISOR_TOOL_INSTRUCTIONS] : []),
    ].filter(Boolean),
  )

  const enablePromptCaching =
    options.enablePromptCaching ?? getPromptCachingEnabled(options.model)
  const system = buildSystemPromptBlocks(systemPrompt, enablePromptCaching, {
    skipGlobalCacheForSystemPrompt: needsToolBasedCacheMarker,
    querySource: options.querySource,
  })
  const useBetas = betas.length > 0

  // Build minimal context for detailed tracing (when beta tracing is enabled)
  // Note: The actual new_context message extraction is done in sessionTracing.ts using
  // hash-based tracking per querySource (agent) from the messagesForAPI array
  const extraToolSchemas = [...(options.extraToolSchemas ?? [])]
  if (advisorModel) {
    // Server tools must be in the tools array by API contract. Appended after
    // toolSchemas (which carries the cache_control marker) so toggling /advisor
    // only churns the small suffix, not the cached prefix.
    extraToolSchemas.push({
      type: 'advisor_20260301',
      name: 'advisor',
      model: advisorModel,
    } as unknown as BetaToolUnion)
  }
  const allTools = [...toolSchemas, ...extraToolSchemas]
  // The API indexes the actual request, including built-ins. Replace only
  // the rejected MCP schema, leaving the cached tool and local validation intact.
  const scope = options.effortScope
  const rejected = (scope && rejectedMcpSchemas.get(scope)) ?? new Map<string, string>()
  const sessionId = getSessionId()
  const omitMcpSchema = (index: number, cached = false): boolean => {
    const tool = filteredTools[index]
    const schema = toolSchemas[index]
    if (!tool?.isMcp || !schema || !('input_schema' in schema) || allTools[index] !== schema) return false
    const key = JSON.stringify([sessionId, options.model, tool.name])
    const definition = JSON.stringify(schema.input_schema)
    if (cached && rejected.get(key) !== definition) return false
    if (!cached) {
      rejected.set(key, definition)
      if (scope) rejectedMcpSchemas.set(scope, rejected)
    }
    allTools[index] = { ...schema, input_schema: { type: 'object' } }
    return true
  }
  if (rejected.size) {
    for (let i = 0; i < toolSchemas.length; i++) omitMcpSchema(i, true)
  }
  let triedCompactSchemas = false
  const compactMcpSchemas = (): boolean => {
    if (triedCompactSchemas) return false
    triedCompactSchemas = true
    let changed = false
    for (const [index, tool] of filteredTools.entries()) {
      const schema = toolSchemas[index]
      if (!tool.isMcp || !schema || allTools[index] !== schema || !('input_schema' in schema)) continue
      const inputSchema = schema.input_schema
      const definition = JSON.stringify({
        name: tool.mcpInfo?.toolName ?? tool.name,
        description: schema.description,
        inputSchema,
      })
      if (Buffer.byteLength(definition) <= 500_000) continue

      // Compact only the outgoing schema. The MCP client still validates
      // calls against the complete local definition.
      const properties = Object.fromEntries(
        Object.entries(inputSchema.properties ?? {}).map(([key, value]) => {
          const type = value && typeof value === 'object' && 'type' in value ? value.type : undefined
          return [key, typeof type === 'string' ? { type } : {}]
        }),
      )
      const raw = JSON.stringify(inputSchema)
      const excerpt = raw.length > 16_384
        ? raw.slice(0, 16_384).replace(/[\uD800-\uDBFF]$/, '') + '… [truncated]'
        : raw
      const compact = {
        ...schema,
        description: `${schema.description ?? ''}\n\nParameter reference (validated locally):\n${excerpt}`,
        input_schema: { type: 'object' as const, properties },
      }
      if (Buffer.byteLength(JSON.stringify(compact)) >= Buffer.byteLength(definition)) continue
      allTools[index] = compact
      changed = true
    }
    return changed
  }

  const isFastMode =
    isFastModeEnabled() &&
    isFastModeAvailable() &&
    !isFastModeCooldown() &&
    isFastModeSupportedByModel(options.model) &&
    !!options.fastMode

  // Sticky-on latches for dynamic beta headers. Each header, once first
  // sent, keeps being sent for the rest of the session so mid-session
  // toggles don't change the server-side cache key and bust ~50-70K tokens.
  // Latches are cleared on /clear and /compact via clearBetaHeaderLatches().
  // Per-call gates (isAgenticQuery, querySource===repl_main_thread) stay
  // per-call so non-agentic queries keep their own stable header set.

  let fastModeHeaderLatched = getFastModeHeaderLatched() === true
  if (!fastModeHeaderLatched && isFastMode) {
    fastModeHeaderLatched = true
    setFastModeHeaderLatched(true)
  }

  let cacheEditingHeaderLatched = getCacheEditingHeaderLatched() === true
  if (feature('CACHED_MICROCOMPACT')) {
    if (
      !cacheEditingHeaderLatched &&
      cachedMCEnabled &&
      getAPIProvider() === 'firstParty' &&
      options.querySource === 'repl_main_thread'
    ) {
      cacheEditingHeaderLatched = true
      setCacheEditingHeaderLatched(true)
    }
  }

  // Only latch from agentic queries so a classifier call doesn't flip the
  // main thread's context_management mid-turn.
  let thinkingClearLatched = getThinkingClearLatched() === true
  if (!thinkingClearLatched && isAgenticQuery) {
    const lastCompletion = getLastApiCompletionTimestamp()
    if (
      lastCompletion !== null &&
      Date.now() - lastCompletion > CACHE_TTL_1HOUR_MS
    ) {
      thinkingClearLatched = true
      setThinkingClearLatched(true)
    }
  }

  const effort = resolveAppliedEffort(options.model, options.effortValue)
  const effortKey = JSON.stringify([getSessionId(), options.model, effort])
  const savedLimit = options.effortScope && sessionEffortLimits.get(options.effortScope)
  const initialEffort = savedLimit?.key === effortKey ? savedLimit.level : effort
  // Explicit extra-body values take precedence in configureEffortParams.
  const outputOverride = getExtraBodyParams().output_config
  const effortFallback = typeof initialEffort === 'string' && modelSupportsEffort(options.model) &&
      !(outputOverride && typeof outputOverride === 'object' && 'effort' in outputOverride)
    ? { level: initialEffort }
    : undefined

  if (feature('PROMPT_CACHE_BREAK_DETECTION')) {
    // Capture everything that could affect the server-side cache key.
    // Pass latched header values (not live state) so break detection
    // reflects what we actually send, not what the user toggled.
    recordPromptState({
      system,
      toolSchemas: allTools,
      querySource: options.querySource,
      model: options.model,
      agentId: options.agentId,
      fastMode: fastModeHeaderLatched,
      globalCacheStrategy,
      betas,
      isUsingOverage: currentLimits.isUsingOverage ?? false,
      cachedMCEnabled: cacheEditingHeaderLatched,
      effortValue: effort,
      extraBodyParams: getExtraBodyParams(),
    })
  }

  const newContext: LLMRequestNewContext | undefined = isBetaTracingEnabled()
    ? {
        systemPrompt: systemPrompt.join('\n\n'),
        querySource: options.querySource,
        tools: jsonStringify(allTools),
      }
    : undefined

  // Capture the span so we can pass it to endLLMRequestSpan later
  // This ensures responses are matched to the correct request when multiple requests run in parallel
  const llmSpan = startLLMRequestSpan(
    options.model,
    newContext,
    messagesForAPI,
    isFastMode,
  )

  const startIncludingRetries = Date.now()
  let start = Date.now()
  let attemptNumber = 0
  let stream: Stream<BetaRawMessageStreamEvent> | undefined = undefined
  let streamRequestId: string | null | undefined = undefined
  let clientRequestId: string | undefined = undefined
  // eslint-disable-next-line eslint-plugin-n/no-unsupported-features/node-builtins -- Response is available in Node 18+ and is used by the SDK
  let streamResponse: Response | undefined = undefined

  // Release all stream resources to prevent native memory leaks.
  // The Response object holds native TLS/socket buffers that live outside the
  // V8 heap (observed on the Node.js/npm path; see GH #32920), so we must
  // explicitly cancel and release it regardless of how the generator exits.
  function releaseStreamResources(): void {
    cleanupStream(stream)
    stream = undefined
    if (streamResponse) {
      streamResponse.body?.cancel().catch(() => {})
      streamResponse = undefined
    }
  }

  // Consume pending cache edits ONCE before paramsFromContext is defined.
  // paramsFromContext is called multiple times (logging, retries), so consuming
  // inside it would cause the first call to steal edits from subsequent calls.
  const consumedCacheEdits = cachedMCEnabled ? consumePendingCacheEdits() : null
  const consumedPinnedEdits = cachedMCEnabled ? getPinnedCacheEdits() : []
  const thinkingFallback: ThinkingFallbackState = {
    stripRejectedHistory(type) {
      if (options.plainConversation || !messagesForAPI.some(m =>
        m.type === 'assistant' && Array.isArray(m.message.content) &&
        m.message.content.some((block: BetaContentBlock) => block.type === type),
      )) return false
      messagesForAPI = stripSignatureBlocks(messagesForAPI).filter(m =>
        m.type !== 'assistant' || m.message.content.length > 0,
      )
      return true
    },
  }
  const retryBudget = options.retryBudget ?? createRequestRetryBudget()
  const dropUnexpectedThinkingBlocks =
    thinkingConfig.type === 'disabled' ||
    isEnvTruthy(process.env.CLAUDE_CODE_DISABLE_THINKING)

  // Capture the betas sent in the last API request, including the ones that
  // were dynamically added, so we can log and send it to telemetry.
  let lastRequestBetas: string[] | undefined

  // Only authored text crosses this boundary, including after transcript recovery.
  const conversationMessages: MessageParam[] | undefined = options.plainConversation
    ? messages.flatMap((message): MessageParam[] => {
        if (message.type !== 'user' && message.type !== 'assistant') return []
        if (message.type === 'user' && (message.isMeta || message.isVisibleInTranscriptOnly)) return []
        if (message.type === 'assistant' && message.isApiErrorMessage) return []
        const content = message.message.content
        const text = typeof content === 'string' ? content : content.filter(block => block.type === 'text').map(block => block.text).join('')
        return text ? [{ role: message.type, content: text }] : []
      })
    : undefined
  // Shared by streamed attempts and their non-streaming fallback only.
  const context1m = { rejected: false }
  const effortParam = { rejected: false }
  const helperFormat = options.outputFormat &&
    (options.querySource === 'generate_session_title' || options.querySource === 'hook_prompt')
  const formatScope = getSessionRuntimeContext() ?? cliFormatScope
  const formatKey = helperFormat
    ? createHash('sha256').update(JSON.stringify([
        sessionId, getAPIProvider(), getSessionMossBaseUrl() || getApiBaseUrl(), options.model,
      ])).digest('hex')
    : undefined
  let formatRejected = formatKey !== undefined && rejectedHelperFormats.get(formatScope) === formatKey
  const rejectedBetaHeaders = new Set<string>()
  const paramsFromContext = (retryContext: RetryContext) => {
    let betasParams = [...betas]

    // Append 1M beta dynamically for the Sonnet 1M experiment.
    if (
      !betasParams.includes(CONTEXT_1M_BETA_HEADER) &&
      getSonnet1mExpTreatmentEnabled(retryContext.model)
    ) {
      betasParams.push(CONTEXT_1M_BETA_HEADER)
    }

    // Bedrock receives supported beta headers through extraBodyParams.
    const bedrockBetas =
      getAPIProvider() === 'bedrock'
        ? getBedrockExtraBodyParamsBetas(retryContext.model)
        : []
    const extraBodyParams = getExtraBodyParams(bedrockBetas)
    if (!conversationMessages && !('tools' in extraBodyParams)) {
      retryContext.omitMcpSchema = omitMcpSchema
      retryContext.compactMcpSchemas = compactMcpSchemas
    }
    const bodyBetas = extraBodyParams.anthropic_beta
    if (context1m.rejected) {
      betasParams = betasParams.filter(b => b !== CONTEXT_1M_BETA_HEADER)
      if (Array.isArray(bodyBetas)) {
        extraBodyParams.anthropic_beta = bodyBetas.filter(b => b !== CONTEXT_1M_BETA_HEADER)
      }
    } else if (
      (useBetas && betasParams.includes(CONTEXT_1M_BETA_HEADER)) ||
      (!conversationMessages && Array.isArray(bodyBetas) && bodyBetas.includes(CONTEXT_1M_BETA_HEADER))
    ) {
      retryContext.context1m = context1m
    }

    const outputConfig: BetaOutputConfig = {
      ...((extraBodyParams.output_config as BetaOutputConfig) ?? {}),
    }

    if (effortParam.rejected) {
      delete outputConfig.effort
      delete extraBodyParams.output_config
    } else {
      configureEffortParams(
        (effortFallback?.level as EffortValue | undefined) ?? effort,
        outputConfig,
        extraBodyParams,
        betasParams,
        options.model,
      )
      if ('effort' in outputConfig) retryContext.effortParam = effortParam
    }

    configureTaskBudgetParams(
      options.taskBudget,
      outputConfig as BetaOutputConfig & { task_budget?: TaskBudgetParam },
      betasParams,
    )

    // Merge outputFormat into extraBodyParams.output_config alongside effort
    // Requires structured-outputs beta header per SDK (see parse() in messages.mjs)
    const skipHelperFormat = helperFormat &&
      (formatRejected || isEnvTruthy(process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS))
    retryContext.rejectHelperFormat = undefined
    if (options.outputFormat && !skipHelperFormat && !('format' in outputConfig)) {
      outputConfig.format = options.outputFormat as BetaJSONOutputFormat
      if (formatKey) {
        retryContext.rejectHelperFormat = () => {
          formatRejected = true
          rejectedHelperFormats.set(formatScope, formatKey)
        }
      }
      // Add beta header if not already present and provider supports it
      if (
        modelSupportsStructuredOutputs(options.model) &&
        !betasParams.includes(STRUCTURED_OUTPUTS_BETA_HEADER)
      ) {
        betasParams.push(STRUCTURED_OUTPUTS_BETA_HEADER)
      }
    }

    // Retry context gets preference because it tries to course correct if we exceed the context window limit
    const maxOutputTokens =
      retryContext?.maxTokensOverride ||
      options.maxOutputTokensOverride ||
      getMaxOutputTokensForModel(options.model)

    const thinkingResolution = buildAPIThinkingParam(
      options.model,
      retryContext.thinkingConfig,
      maxOutputTokens,
    )
    const hasThinking = thinkingResolution.hasThinking
    const thinking: BetaMessageStreamParams['thinking'] = retryContext.omitThinking
      ? undefined
      : thinkingResolution.thinking

    // Extra body configuration must not re-enable a parameter the API rejected.
    if (thinkingFallback.mode) {
      delete extraBodyParams.thinking
    }

    // Search can disable thinking independently of the parent conversation.
    if (options.querySource === 'web_search_tool') {
      const searchThinking = (extraBodyParams.thinking ?? thinking) as typeof thinking
      const level: string | null | undefined = outputConfig.effort
      if (
        (!searchThinking || searchThinking.type === 'disabled') &&
        (level === 'max' || level === 'xhigh')
      ) {
        outputConfig.effort = 'high'
      }
    }

    // Get API context management strategies if enabled
    const contextManagement = getAPIContextManagement({
      hasThinking,
      isRedactThinkingActive: betasParams.includes(REDACT_THINKING_BETA_HEADER),
      clearAllThinking: thinkingClearLatched,
    })

    const enablePromptCaching =
      options.enablePromptCaching ?? getPromptCachingEnabled(retryContext.model)

    // Fast mode: header is latched session-stable (cache-safe), but
    // `speed='fast'` stays dynamic so cooldown still suppresses the actual
    // fast-mode request without changing the cache key.
    let speed: BetaMessageStreamParams['speed']
    const isFastModeForRetry =
      isFastModeEnabled() &&
      isFastModeAvailable() &&
      !isFastModeCooldown() &&
      isFastModeSupportedByModel(options.model) &&
      !!retryContext.fastMode
    if (isFastModeForRetry) {
      speed = 'fast'
    }
    if (fastModeHeaderLatched && !betasParams.includes(FAST_MODE_BETA_HEADER)) {
      betasParams.push(FAST_MODE_BETA_HEADER)
    }

    // Cache editing beta: header is latched session-stable; useCachedMC
    // (controls cache_edits body behavior) stays live so edits stop when
    // the feature disables but the header doesn't flip.
    const useCachedMC =
      cachedMCEnabled &&
      getAPIProvider() === 'firstParty' &&
      options.querySource === 'repl_main_thread'
    if (
      cacheEditingHeaderLatched &&
      getAPIProvider() === 'firstParty' &&
      options.querySource === 'repl_main_thread' &&
      !betasParams.includes(cacheEditingBetaHeader)
    ) {
      betasParams.push(cacheEditingBetaHeader)
      logForDebugging(
        'Cache editing beta header enabled for cached microcompact',
      )
    }

    if (rejectedBetaHeaders.size > 0) {
      betasParams = betasParams.filter(header => !rejectedBetaHeaders.has(header))
      const bodyBetas = extraBodyParams.anthropic_beta
      if (Array.isArray(bodyBetas)) {
        extraBodyParams.anthropic_beta = bodyBetas.filter(
          header => typeof header !== 'string' || !rejectedBetaHeaders.has(header),
        )
      }
    }
    retryContext.rejectedBetaHeaders = rejectedBetaHeaders
    retryContext.sentBetaHeaders = new Set([
      ...betasParams,
      ...(Array.isArray(extraBodyParams.anthropic_beta)
        ? extraBodyParams.anthropic_beta.filter((header): header is string => typeof header === 'string')
        : []),
    ])

    // Only send temperature when thinking is disabled — the API requires
    // temperature: 1 when thinking is enabled, which is already the default.
    const temperature = !hasThinking
      ? (options.temperatureOverride ?? 1)
      : undefined

    lastRequestBetas = betasParams
    if (conversationMessages) {
      return {
        model: normalizeModelStringForAPI(options.model),
        messages: conversationMessages,
        max_tokens: maxOutputTokens,
        thinking,
        ...(temperature !== undefined && { temperature }),
        ...(Object.keys(outputConfig).length > 0 && { output_config: outputConfig }),
        ...(useBetas && { betas: betasParams }),
      }
    }

    return {
      model: normalizeModelStringForAPI(options.model),
      messages: normalizeToolImagesForModel(addCacheBreakpoints(
        messagesForAPI,
        enablePromptCaching,
        options.querySource,
        useCachedMC,
        consumedCacheEdits,
        consumedPinnedEdits,
        options.skipCacheWrite,
      ), options.model),
      system,
      tools: allTools,
      tool_choice: options.toolChoice,
      ...(useBetas && { betas: betasParams }),
      metadata: getAPIMetadata(),
      max_tokens: maxOutputTokens,
      thinking,
      ...(temperature !== undefined && { temperature }),
      ...(contextManagement &&
        useBetas &&
        betasParams.includes(CONTEXT_MANAGEMENT_BETA_HEADER) && {
          context_management: contextManagement,
        }),
      ...extraBodyParams,
      ...(Object.keys(outputConfig).length > 0 && {
        output_config: outputConfig,
      }),
      ...(speed !== undefined && { speed }),
    }
  }

  // Compute log scalars synchronously so the fire-and-forget .then() closure
  // captures only primitives instead of paramsFromContext's full closure scope
  // (messagesForAPI, system, allTools, betas — the entire request-building
  // context), which would otherwise be pinned until the promise resolves.
  {
    const queryParams = paramsFromContext({
      model: options.model,
      thinkingConfig,
    })
    const logMessagesLength = queryParams.messages.length
    const logBetas = useBetas ? (queryParams.betas ?? []) : []
    const logThinkingType = queryParams.thinking?.type
    const logEffortValue = queryParams.output_config?.effort
    void options.getToolPermissionContext().then(permissionContext => {
      logAPIQuery({
        model: options.model,
        messagesLength: logMessagesLength,
        temperature: options.temperatureOverride ?? 1,
        betas: logBetas,
        permissionMode: permissionContext.mode,
        querySource: options.querySource,
        queryTracking: options.queryTracking,
        thinkingType: logThinkingType,
        effortValue: logEffortValue,
        fastMode: isFastMode,
        previousRequestId,
      })
    })
  }

  const newMessages: AssistantMessage[] = []
  let sentMessages: BetaMessageStreamParams['messages'] = []
  let missingSchemas: ReadonlySet<string> = new Set()
  function captureToolRequest(params: BetaMessageStreamParams) {
    missingSchemas = omittedToolSchemas(deferredToolNames, params.tools)
    captureAPIRequest(params, options.querySource)
  }
  function recordAssistantResponse(message: AssistantMessage) {
    if (rememberToolSearchRejection) message.rejectedToolSearch = true
    if (removed.length) message.rejectedMedia = removed
    if (rejectedTurn) message.rejectedImageTurn = rejectedTurn
    if (newMessages.length === 0 && effortFallback && effortFallback.level !== initialEffort) {
      if (options.effortScope) {
        sessionEffortLimits.set(options.effortScope, { key: effortKey, level: effortFallback.level })
      }
      options.onEffortReduced?.(String(effort), effortFallback.level)
    }
    if (thinkingFallback.historyStripped && newMessages.length === 0) {
      message.resetThinkingHistory = true
    }
    recordOmittedToolSchemas(message, missingSchemas)
    newMessages.push(message)
  }
  let ttftMs = 0
  let partialMessage: BetaMessage | undefined = undefined
  const contentBlocks: BetaContentBlock[] = []
  let openBlock: number | undefined
  function interruptedSdkText(): AssistantMessage | undefined {
    if (!partialMessage || openBlock === undefined) return
    const block = contentBlocks[openBlock]
    // An interrupt can arrive before content_block_stop. Persist only visible
    // text, never an incomplete tool request or unsigned thinking.
    if (block?.type !== 'text' || !block.text.trim()) return
    openBlock = undefined
    const message: AssistantMessage = {
      type: 'assistant',
      uuid: randomUUID(),
      timestamp: new Date().toISOString(),
      requestId: streamRequestId ?? undefined,
      message: { ...partialMessage, usage, content: [block], stop_reason: null },
    }
    recordAssistantResponse(message)
    return message
  }
  let usage: NonNullableUsage = EMPTY_USAGE
  const usageEventId = randomUUID()
  let costUSD = 0
  let stopReason: BetaStopReason | null = null
  let didFallBackToNonStreaming = false
  let fallbackMessage: AssistantMessage | undefined
  let maxOutputTokens = 0
  let responseHeaders: globalThis.Headers | undefined = undefined
  let isFastModeRequest = isFastMode // Keep separate state as it may change if falling back
  let isAdvisorInProgress = false
  const streamWatchdogEnabled = isEnvTruthy(process.env.CLAUDE_ENABLE_STREAM_WATCHDOG)
  let onStreamActivity: (() => void) | undefined
  // The SDK consumes SSE pings and comments without yielding model events.
  // Observe the same byte stream, without cloning or buffering a second copy.
  const streamFetch: Options['fetchOverride'] = streamWatchdogEnabled
    ? async (input, init) => {
        const response = await (options.fetchOverride ?? globalThis.fetch)(input, init)
        if (!response.ok || !response.body) return response
        const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            if (chunk.byteLength) onStreamActivity?.()
            controller.enqueue(chunk)
          },
        }))
        const observed = new Response(body, response)
        for (const key of ['url', 'redirected', 'type'] as const) {
          Object.defineProperty(observed, key, { value: response[key] })
        }
        return observed
      }
    : options.fetchOverride

  try {
    queryCheckpoint('query_client_creation_start')
    const generator = withRetry(
      () =>
        getAnthropicClient({
          maxRetries: 0, // Disabled auto-retry in favor of manual implementation
          model: options.model,
          fetchOverride: streamFetch,
          source: options.querySource,
        }),
      async (anthropic, attempt, context) => {
        attemptNumber = attempt
        isFastModeRequest = context.fastMode ?? false
        start = Date.now()
        // Client has been created by withRetry's getClient() call. This fires
        // once per attempt; on retries the client is usually cached (withRetry
        // only calls getClient() again after auth errors), so the delta from
        // client_creation_start is meaningful on attempt 1.
        queryCheckpoint('query_client_creation_end')

        const params = paramsFromContext(context)
        sentMessages = params.messages
        captureToolRequest(params)

        maxOutputTokens = params.max_tokens
        context.requestedMaxTokens = params.max_tokens

        // Fire immediately before the fetch is dispatched. .withResponse() below
        // awaits until response headers arrive, so this MUST be before the await
        // or the "Network TTFB" phase measurement is wrong.
        queryCheckpoint('query_api_request_sent')
        logForDiagnosticsNoPII('info', 'query_api_request_sent', {
          attempt: attemptNumber,
          query_source:
            options.querySource as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          is_subagent: Boolean(options.agentId),
        })
        if (!options.agentId) {
          headlessProfilerCheckpoint('api_request_sent')
        }

        // Generate and track client request ID so timeouts (which return no
        // server request ID) can still be correlated with server logs.
        // First-party only — 3P providers don't log it (inc-4029 class).
        clientRequestId =
          getAPIProvider() === 'firstParty' && isFirstPartyModelBaseUrl()
            ? randomUUID()
            : undefined

        // Use raw stream instead of BetaMessageStream to avoid O(n²) partial JSON parsing
        // BetaMessageStream calls partialParse() on every input_json_delta, which we don't need
        // since we handle tool input accumulation ourselves
        // biome-ignore lint/plugin: main conversation loop handles attribution separately
        const result = await anthropic.beta.messages
          .create(
            { ...params, stream: true },
            {
              signal,
              ...(clientRequestId && {
                headers: { [CLIENT_REQUEST_ID_HEADER]: clientRequestId },
              }),
            },
          )
          .withResponse()
        queryCheckpoint('query_response_headers_received')
        streamRequestId = result.request_id
        streamResponse = result.response
        return result.data
      },
      {
        model: options.model,
        fallbackModel: options.fallbackModel,
        thinkingConfig,
        thinkingFallback,
        effortFallback,
        retryBudget,
        ...(isFastModeEnabled() ? { fastMode: isFastMode } : false),
        signal,
        querySource: options.querySource,
      },
    )

    let e
    do {
      e = await generator.next()

      // yield API error messages (the stream has a 'controller' property, error messages don't)
      if (!('controller' in e.value)) {
        yield e.value
      }
    } while (!e.done)
    stream = e.value as Stream<BetaRawMessageStreamEvent>

    // reset state
    newMessages.length = 0
    ttftMs = 0
    partialMessage = undefined
    contentBlocks.length = 0
    usage = EMPTY_USAGE
    stopReason = null
    isAdvisorInProgress = false

    // Streaming idle timeout watchdog: abort the stream if no chunks arrive
    // for STREAM_IDLE_TIMEOUT_MS. Unlike the stall detection below (which only
    // fires when the *next* chunk arrives), this uses setTimeout to actively
    // kill hung streams. Without this, a silently dropped connection can hang
    // the session indefinitely since the SDK's request timeout only covers the
    // initial fetch(), not the streaming body.
    const STREAM_IDLE_TIMEOUT_MS =
      parseInt(process.env.CLAUDE_STREAM_IDLE_TIMEOUT_MS || '', 10) || 90_000
    const STREAM_IDLE_WARNING_MS = STREAM_IDLE_TIMEOUT_MS / 2
    let streamIdleAborted = false
    // performance.now() snapshot when watchdog fires, for measuring abort propagation delay
    let streamWatchdogFiredAt: number | null = null
    let streamIdleWarningTimer: ReturnType<typeof setTimeout> | null = null
    let streamIdleTimer: ReturnType<typeof setTimeout> | null = null
    function clearStreamIdleTimers(): void {
      if (streamIdleWarningTimer !== null) {
        clearTimeout(streamIdleWarningTimer)
        streamIdleWarningTimer = null
      }
      if (streamIdleTimer !== null) {
        clearTimeout(streamIdleTimer)
        streamIdleTimer = null
      }
    }
    function resetStreamIdleTimer(): void {
      clearStreamIdleTimers()
      if (!streamWatchdogEnabled) {
        return
      }
      streamIdleWarningTimer = setTimeout(
        warnMs => {
          logForDebugging(
            `Streaming idle warning: no chunks received for ${warnMs / 1000}s`,
            { level: 'warn' },
          )
          logForDiagnosticsNoPII('warn', 'cli_streaming_idle_warning')
        },
        STREAM_IDLE_WARNING_MS,
        STREAM_IDLE_WARNING_MS,
      )
      streamIdleTimer = setTimeout(() => {
        streamIdleAborted = true
        streamWatchdogFiredAt = performance.now()
        logForDebugging(
          `Streaming idle timeout: no chunks received for ${STREAM_IDLE_TIMEOUT_MS / 1000}s, aborting stream`,
          { level: 'error' },
        )
        logForDiagnosticsNoPII('error', 'cli_streaming_idle_timeout')
        logEvent('tengu_streaming_idle_timeout', {
          model:
            options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          request_id: (streamRequestId ??
            'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          timeout_ms: STREAM_IDLE_TIMEOUT_MS,
        })
        releaseStreamResources()
      }, STREAM_IDLE_TIMEOUT_MS)
    }
    onStreamActivity = resetStreamIdleTimer
    resetStreamIdleTimer()

    // Track only events exposed to the SDK. Closing a partial block must not
    // finalize its contents as a tool call or affect stream recovery decisions.
    let sdkMessageOpen = false
    const sdkBlocks = new Set<number>()
    function* closeSdkStream(): Generator<StreamEvent | AssistantMessage> {
      if (!sdkMessageOpen) return
      sdkMessageOpen = false
      if (signal.aborted) {
        const text = interruptedSdkText()
        if (text) yield text
      }
      for (const index of sdkBlocks) {
        yield { type: 'stream_event', event: { type: 'content_block_stop', index } }
      }
      if (signal.aborted && !stopReason) {
        yield { type: 'stream_event', event: {
          type: 'message_delta', delta: { stop_reason: null, stop_sequence: null }, usage,
        } }
      }
      yield { type: 'stream_event', event: { type: 'message_stop' } }
    }

    const unreadableEvent = 'Stream event unreadable'
    // Deltas contain cumulative snapshots. Charge the latest one once, even
    // when the stream ends without a message_stop event.
    let pendingUsage: NonNullableUsage | undefined
    function recordStreamCost() {
      if (!pendingUsage) return
      const snapshot = pendingUsage
      pendingUsage = undefined
      costUSD += addToTotalSessionCost(
        calculateUSDCost(resolvedModel, snapshot),
        snapshot,
        options.model,
      )
    }
    let firstTextTruncated = false
    startSessionActivity('api_call')
    try {
      // stream in and accumulate state
      let isFirstChunk = true
      let lastEventTime: number | null = null // Set after first chunk to avoid measuring TTFB as a stall
      const STALL_THRESHOLD_MS = 30_000 // 30 seconds
      let totalStallTime = 0
      let stallCount = 0
      const closedBlocks = new WeakSet<object>()
      let malformed = false
      let messageOpen = false
      let terminalDelta = false

      for await (const part of stream) {
        resetStreamIdleTimer()
        if (!part || (part.type === 'message_start' && !part.message)) {
          throw new Error(unreadableEvent)
        }
        if (part.type === 'message_delta' && !part.delta) {
          if (!newMessages.length) throw new Error(unreadableEvent)
          malformed = true
          break
        }
        if (part.type === 'content_block_start') {
          const previous = contentBlocks[part.index]
          const started = part.content_block
          if (typeof started?.type !== 'string') {
            throw new Error(unreadableEvent)
          }
          // Gateways may reuse an index for a different block. Replaying
          // the same closed tool, however, could repeat a side effect.
          if (previous && closedBlocks.has(previous) &&
              'id' in previous && 'id' in started && previous.id === started.id) {
            malformed = true
            break
          }
          openBlock = part.index
          terminalDelta = false
        } else if (part.type === 'content_block_delta' || part.type === 'content_block_stop') {
          const block = contentBlocks[part.index]
          if (part.type === 'content_block_delta') {
            const delta = part.delta
            // Reject corrupt chunks before concatenation or SDK forwarding.
            if (typeof delta?.type !== 'string' ||
                (delta.type === 'text_delta' && typeof delta.text !== 'string') ||
                (delta.type === 'input_json_delta' && typeof delta.partial_json !== 'string') ||
                (delta.type === 'thinking_delta' && typeof delta.thinking !== 'string') ||
                (delta.type === 'signature_delta' && typeof delta.signature !== 'string')) {
              if (!newMessages.length) throw new Error(unreadableEvent)
              malformed = true
              break
            }
          }
          // Keep completed blocks when a gateway loses the next start event.
          // With no usable output the normal fallback still handles the gap.
          if (block ? closedBlocks.has(block) : newMessages.length > 0) {
            malformed = true
            break
          }
          terminalDelta = false
        }
        const now = Date.now()
        const isUnexpectedThinkingPart =
          dropUnexpectedThinkingBlocks &&
          ((part.type === 'content_block_start' &&
            part.content_block.type === 'thinking') ||
            (part.type === 'content_block_delta' &&
              (part.delta.type === 'thinking_delta' ||
                part.delta.type === 'signature_delta') &&
              contentBlocks[part.index]?.type === 'thinking') ||
            (part.type === 'content_block_stop' &&
              contentBlocks[part.index]?.type === 'thinking'))

        // Detect and log streaming stalls (only after first event to avoid counting TTFB)
        if (lastEventTime !== null) {
          const timeSinceLastEvent = now - lastEventTime
          if (timeSinceLastEvent > STALL_THRESHOLD_MS) {
            stallCount++
            totalStallTime += timeSinceLastEvent
            logForDebugging(
              `Streaming stall detected: ${(timeSinceLastEvent / 1000).toFixed(1)}s gap between events (stall #${stallCount})`,
              { level: 'warn' },
            )
            logEvent('tengu_streaming_stall', {
              stall_duration_ms: timeSinceLastEvent,
              stall_count: stallCount,
              total_stall_time_ms: totalStallTime,
              event_type:
                part.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
              model:
                options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
              request_id: (streamRequestId ??
                'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
            })
          }
        }
        lastEventTime = now

        if (isFirstChunk) {
          logForDebugging('Stream started - received first chunk')
          queryCheckpoint('query_first_chunk_received')
          logForDiagnosticsNoPII('info', 'query_first_chunk_received', {
            attempt: attemptNumber,
            ttft_ms: Date.now() - start,
            is_subagent: Boolean(options.agentId),
          })
          if (!options.agentId) {
            headlessProfilerCheckpoint('first_chunk')
          }
          endQueryProfile()
          isFirstChunk = false
        }

        switch (part.type) {
          case 'message_start': {
            messageOpen = true
            // Gateways may omit id. Every block from this response must share
            // one ID, and separate responses must never merge as undefined.
            part.message = ensureResponseId(part.message)
            partialMessage = part.message
            ttftMs = Date.now() - start
            usage = updateUsage(usage, part.message?.usage)
            break
          }
          case 'content_block_start':
            switch (part.content_block.type) {
              case 'tool_use':
                if (!('id' in part.content_block)) {
                  throw new Error('Streamed tool_use block is missing its id')
                }
                contentBlocks[part.index] = {
                  ...part.content_block,
                  input: '',
                }
                break
              case 'server_tool_use':
                contentBlocks[part.index] = {
                  ...part.content_block,
                  input: '' as unknown as { [key: string]: unknown },
                }
                if ((part.content_block.name as string) === 'advisor') {
                  isAdvisorInProgress = true
                  logForDebugging(`[AdvisorTool] Advisor tool called`)
                  logEvent('tengu_advisor_tool_call', {
                    model:
                      options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    advisor_model: (advisorModel ??
                      'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                  })
                }
                break
              case 'text':
                contentBlocks[part.index] = {
                  ...part.content_block,
                  // awkwardly, the sdk sometimes returns text as part of a
                  // content_block_start message, then returns the same text
                  // again in a content_block_delta message. we ignore it here
                  // since there doesn't seem to be a way to detect when a
                  // content_block_delta message duplicates the text.
                  text: '',
                }
                break
              case 'thinking':
                if (dropUnexpectedThinkingBlocks) {
                  contentBlocks[part.index] = {
                    ...part.content_block,
                    thinking: '',
                    signature: '',
                  }
                  break
                }
                contentBlocks[part.index] = {
                  ...part.content_block,
                  // also awkward
                  thinking: '',
                  // initialize signature to ensure field exists even if signature_delta never arrives
                  signature: '',
                }
                break
              default:
                // even more awkwardly, the sdk mutates the contents of text blocks
                // as it works. we want the blocks to be immutable, so that we can
                // accumulate state ourselves.
                contentBlocks[part.index] = { ...part.content_block }
                if (
                  (part.content_block.type as string) === 'advisor_tool_result'
                ) {
                  isAdvisorInProgress = false
                  logForDebugging(`[AdvisorTool] Advisor tool result received`)
                }
                break
            }
            break
          case 'content_block_delta': {
            const contentBlock = contentBlocks[part.index]
            const delta = part.delta
            if (!contentBlock) {
              logEvent('tengu_streaming_error', {
                error_type:
                  'content_block_not_found_delta' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                part_type:
                  part.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                part_index: part.index,
              })
              throw new RangeError('Content block not found')
            }
            switch (delta.type) {
              case 'citations_delta':
                // TODO: handle citations
                break
              case 'input_json_delta':
                if (
                  contentBlock.type !== 'tool_use' &&
                  contentBlock.type !== 'server_tool_use'
                ) {
                  logEvent('tengu_streaming_error', {
                    error_type:
                      'content_block_type_mismatch_input_json' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    expected_type:
                      'tool_use' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    actual_type:
                      contentBlock.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                  })
                  throw new Error(unreadableEvent)
                }
                if (typeof contentBlock.input !== 'string') {
                  logEvent('tengu_streaming_error', {
                    error_type:
                      'content_block_input_not_string' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    input_type:
                      typeof contentBlock.input as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                  })
                  throw new Error('Content block input is not a string')
                }
                contentBlock.input += delta.partial_json
                break
              case 'text_delta':
                if (contentBlock.type !== 'text') {
                  logEvent('tengu_streaming_error', {
                    error_type:
                      'content_block_type_mismatch_text' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    expected_type:
                      'text' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    actual_type:
                      contentBlock.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                  })
                  throw new Error(unreadableEvent)
                }
                contentBlock.text += delta.text
                break
              case 'signature_delta':
                if (contentBlock.type !== 'thinking') {
                  logEvent('tengu_streaming_error', {
                    error_type:
                      'content_block_type_mismatch_thinking_signature' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    expected_type:
                      'thinking' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    actual_type:
                      contentBlock.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                  })
                  throw new Error(unreadableEvent)
                }
                contentBlock.signature = delta.signature
                break
              case 'thinking_delta':
                if (contentBlock.type !== 'thinking') {
                  logEvent('tengu_streaming_error', {
                    error_type:
                      'content_block_type_mismatch_thinking_delta' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    expected_type:
                      'thinking' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                    actual_type:
                      contentBlock.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                  })
                  throw new Error(unreadableEvent)
                }
                contentBlock.thinking += delta.thinking
                break
            }
            break
          }
          case 'content_block_stop': {
            openBlock = undefined
            const contentBlock = contentBlocks[part.index]
            if (!contentBlock) {
              logEvent('tengu_streaming_error', {
                error_type:
                  'content_block_not_found_stop' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                part_type:
                  part.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                part_index: part.index,
              })
              throw new RangeError('Content block not found')
            }
            if (
              dropUnexpectedThinkingBlocks &&
              contentBlock.type === 'thinking'
            ) {
              delete contentBlocks[part.index]
              break
            }
            if (!partialMessage) {
              logEvent('tengu_streaming_error', {
                error_type:
                  'partial_message_not_found' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
                part_type:
                  part.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
              })
              throw new Error('Message not found')
            }
            const m: AssistantMessage = {
              message: {
                ...partialMessage,
                usage,
                stop_reason: stopReason,
                content: normalizeContentFromAPI(
                  [contentBlock] as BetaContentBlock[],
                  tools,
                  options.agentId,
                ),
              },
              requestId: streamRequestId ?? undefined,
              type: 'assistant',
              uuid: randomUUID(),
              timestamp: new Date().toISOString(),
              ...(advisorModel && { advisorModel }),
            }
            closedBlocks.add(contentBlock)
            recordAssistantResponse(m)
            yield m
            break
          }
          case 'message_delta': {
            usage = updateUsage(usage, part.usage)
            // Write final usage and stop_reason back to every yielded
            // message. Messages are created at content_block_stop from
            // partialMessage, which was set at message_start before any tokens
            // were generated (output_tokens: 0, stop_reason: null).
            // message_delta arrives after content_block_stop with the real
            // values.
            //
            // IMPORTANT: Use direct property mutation, not object replacement.
            // The transcript write queue holds a reference to message.message
            // and serializes it lazily (100ms flush interval). Object
            // replacement ({ ...lastMsg.message, usage }) would disconnect
            // the queued reference; direct mutation ensures the transcript
            // captures the final values.
            stopReason = part.delta.stop_reason
            terminalDelta = stopReason != null

            for (const assistant of newMessages) {
              assistant.message.usage = usage
              assistant.message.stop_reason = stopReason
            }

            pendingUsage = usage

            const refusalMessage = getErrorMessageIfRefusal(
              part.delta.stop_reason,
              options.model,
            )
            if (refusalMessage && !options.deferEmptyRefusal?.(newMessages)) {
              yield refusalMessage
            }

            const limitError = outputLimitError(stopReason, maxOutputTokens, usage.output_tokens)
            if (limitError) yield limitError
            break
          }
          case 'message_stop':
            recordStreamCost()
            messageOpen = false
            break
        }

        if (!isUnexpectedThinkingPart) {
          if (options.querySource === 'sdk') {
            if (part.type === 'message_start') sdkMessageOpen = true
            if (part.type === 'content_block_start') sdkBlocks.add(part.index)
            if (part.type === 'content_block_stop') sdkBlocks.delete(part.index)
            if (part.type === 'message_stop') sdkMessageOpen = false
          }
          yield {
            type: 'stream_event',
            event: part,
            ...(part.type === 'message_start' ? { ttftMs } : undefined),
          }
        }
      }
      // Clear the idle timeout watchdog now that the stream loop has exited
      onStreamActivity = undefined
      clearStreamIdleTimers()
      yield* closeSdkStream()
      if (signal.aborted && options.querySource === 'sdk') return

      // If the stream was aborted by our idle timeout watchdog, fall back to
      // non-streaming retry rather than treating it as a completed stream.
      if (streamIdleAborted) {
        // Instrumentation: proves the for-await exited after the watchdog fired
        // (vs. hung forever). exit_delay_ms measures abort propagation latency:
        // 0-10ms = abort worked; >>1000ms = something else woke the loop.
        const exitDelayMs =
          streamWatchdogFiredAt !== null
            ? Math.round(performance.now() - streamWatchdogFiredAt)
            : -1
        logForDiagnosticsNoPII(
          'info',
          'cli_stream_loop_exited_after_watchdog_clean',
        )
        logEvent('tengu_stream_loop_exited_after_watchdog', {
          request_id: (streamRequestId ??
            'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          exit_delay_ms: exitDelayMs,
          exit_path:
            'clean' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          model:
            options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        })
        // Prevent double-emit: this throw lands in the catch block below,
        // whose exit_path='error' probe guards on streamWatchdogFiredAt.
        streamWatchdogFiredAt = null
        throw new Error('Stream idle timeout - no chunks received')
      }

      // Detect when the stream completed without producing any assistant messages.
      // This covers two proxy failure modes:
      // 1. No events at all (!partialMessage): proxy returned 200 with non-SSE body
      // 2. Partial events (partialMessage set but no content blocks completed AND
      //    no stop_reason received): proxy returned message_start but stream ended
      //    before content_block_stop and before message_delta with stop_reason
      // BetaMessageStream had the first check in _endRequest() but the raw Stream
      // does not - without it the generator silently returns no assistant messages,
      // causing "Execution error" in -p mode.
      // Note: We must check stopReason to avoid false positives. For example, with
      // structured output (--json-schema), the model calls a StructuredOutput tool
      // on turn 1, then on turn 2 responds with end_turn and no content blocks.
      // That's a legitimate empty response, not an incomplete stream.
      const incomplete = malformed || (messageOpen && (openBlock !== undefined || !terminalDelta))
      if (!partialMessage || (newMessages.length === 0 && !stopReason)) {
        // An open block has no complete message for the query loop to continue.
        if (partialMessage && openBlock !== undefined && contentBlocks[openBlock]?.type === 'text') {
          firstTextTruncated = true
          throw new Error('StreamTruncated')
        }
        logForDebugging(
          !partialMessage
            ? 'Stream completed without receiving message_start event - triggering non-streaming fallback'
            : 'Stream completed with message_start but no content blocks completed - triggering non-streaming fallback',
          { level: 'error' },
        )
        logEvent('tengu_stream_no_events', {
          model:
            options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          request_id: (streamRequestId ??
            'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        })
        throw new Error('Stream ended without receiving any events')
      }

      // A 200 response alone is insufficient: wait for a valid completed stream
      // before teaching later requests to reuse the compatibility fallback.
      if (incomplete) {
        if (!newMessages.some(m => m.message.content.some((block: { type: string }) => block.type === 'tool_use'))) {
          if (!options.onIncompleteStream) throw new Error('Stream ended before the response was complete')
          options.onIncompleteStream(malformed ? 'malformed' : 'truncated')
        }
      } else if (stopReason) await confirmThinkingFallback(thinkingFallback)

      // Log summary if any stalls occurred during streaming
      if (stallCount > 0) {
        logForDebugging(
          `Streaming completed with ${stallCount} stall(s), total stall time: ${(totalStallTime / 1000).toFixed(1)}s`,
          { level: 'warn' },
        )
        logEvent('tengu_streaming_stall_summary', {
          stall_count: stallCount,
          total_stall_time_ms: totalStallTime,
          model:
            options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          request_id: (streamRequestId ??
            'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        })
      }

      // Check if the cache actually broke based on response tokens
      if (feature('PROMPT_CACHE_BREAK_DETECTION')) {
        void checkResponseForCacheBreak(
          options.querySource,
          usage.cache_read_input_tokens,
          usage.cache_creation_input_tokens,
          messages,
          options.agentId,
          streamRequestId,
        )
      }

      // Process fallback percentage header and quota status if available
      // streamResponse is set when the stream is created in the withRetry callback above
      // TypeScript's control flow analysis can't track that streamResponse is set in the callback
      // eslint-disable-next-line eslint-plugin-n/no-unsupported-features/node-builtins
      const resp = streamResponse as unknown as Response | undefined
      if (resp) {
        extractQuotaStatusFromHeaders(resp.headers)
        // Store headers for gateway detection
        responseHeaders = resp.headers
      }
    } catch (streamingError) {
      // Clear the idle timeout watchdog on error path too
      onStreamActivity = undefined
      clearStreamIdleTimers()
      yield* closeSdkStream()
      if (signal.aborted && options.querySource === 'sdk') return

      // Instrumentation: if the watchdog had already fired and the for-await
      // threw (rather than exiting cleanly), record that the loop DID exit and
      // how long after the watchdog. Distinguishes true hangs from error exits.
      if (streamIdleAborted && streamWatchdogFiredAt !== null) {
        const exitDelayMs = Math.round(
          performance.now() - streamWatchdogFiredAt,
        )
        logForDiagnosticsNoPII(
          'info',
          'cli_stream_loop_exited_after_watchdog_error',
        )
        logEvent('tengu_stream_loop_exited_after_watchdog', {
          request_id: (streamRequestId ??
            'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          exit_delay_ms: exitDelayMs,
          exit_path:
            'error' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          error_name:
            streamingError instanceof Error
              ? (streamingError.name as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS)
              : ('unknown' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS),
          model:
            options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        })
      }

      if (streamingError instanceof APIUserAbortError) {
        // Check if the abort signal was triggered by the user (ESC key)
        // If the signal is aborted, it's a user-initiated abort
        // If not, it's likely a timeout from the SDK
        if (signal.aborted) {
          // This is a real user abort (ESC key was pressed)
          logForDebugging(
            `Streaming aborted by user: ${errorMessage(streamingError)}`,
          )
          if (isAdvisorInProgress) {
            logEvent('tengu_advisor_tool_interrupted', {
              model:
                options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
              advisor_model: (advisorModel ??
                'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
            })
          }
          throw streamingError
        } else {
          // The SDK threw APIUserAbortError but our signal wasn't aborted
          // This means it's a timeout from the SDK's internal timeout
          logForDebugging(
            `Streaming timeout (SDK abort): ${streamingError.message}`,
            { level: 'error' },
          )
          // Throw a more specific error for timeout
          throw new APIConnectionTimeoutError({ message: 'Request timed out' })
        }
      }

      // A fresh completion would replace the text already shown to the user.
      const hasPartialText = newMessages.some(message =>
        message.message.content.some((block: BetaContentBlock) => block.type === 'text' && block.text.trim()),
      )
      const serverInterrupted = streamingError instanceof APIError &&
        (streamingError.type === 'api_error' || streamingError.type === 'overloaded_error')
      const timedOut = streamingError instanceof APIConnectionTimeoutError ||
        (streamingError instanceof APIError && (streamingError.type === 'timeout_error' ||
          (streamingError.type === 'api_error' && /\btimed? ?out\b/i.test(streamingError.message))))

      // Keep the recovery opt-out independent of streaming tool execution,
      // matching the original agent policy. Disabling recovery prevents replay
      // when a partial stream may already have started a tool (inc-4258).
      const disableFallback =
        isEnvTruthy(process.env.CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK) ||
        getAdvancedSetting('moss_disable_nonstreaming_fallback') ||
        newMessages.some(message => message.message.content.some((block: { type: string }) => block.type === 'tool_use'))

      if (timedOut && (options.isNonInteractiveSession || options.agentId) &&
          !disableFallback && !signal.aborted && !stopReason && options.onIncompleteStream) {
        if (hasPartialText) {
          options.onIncompleteStream('truncated')
          return
        }
        if (newMessages.length && newMessages.every(message =>
          message.message.content.every((block: BetaContentBlock) =>
            block.type === 'thinking' || block.type === 'redacted_thinking'),
        )) {
          options.onIncompleteStream('thinking_timeout')
          return
        }
      }

      // Child agents can also continue after an explicit server error. The
      // query loop owns the continuation budget and retains completed blocks.
      const childBeforeFirstBlock = options.agentId && !options.streamRecoveryExhausted &&
        partialMessage && !newMessages.length &&
        (openBlock === undefined || contentBlocks[openBlock]?.type === 'text')
      if ((hasPartialText || childBeforeFirstBlock) && !disableFallback && !signal.aborted && !stopReason &&
          options.onIncompleteStream) {
        const code = extractConnectionErrorDetails(streamingError)?.code
        if ((options.agentId && hasPartialText && serverInterrupted) ||
            code === 'UND_ERR_SOCKET' || code === 'ECONNRESET' || code === 'EPIPE') {
          options.onIncompleteStream('truncated')
          return
        }
      }

      if (hasPartialText && !signal.aborted && serverInterrupted) {
        yield createAssistantAPIErrorMessage({
          content: 'API Error: Server error mid-response. The response above may be incomplete.',
          error: 'server_error',
          errorDetails: streamingError.message,
        })
        return
      }

      if (disableFallback) {
        logForDebugging(
          `Error streaming (non-streaming fallback disabled): ${errorMessage(streamingError)}`,
          { level: 'error' },
        )
        logEvent('tengu_streaming_fallback_to_non_streaming', {
          model:
            options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          error:
            streamingError instanceof Error
              ? (streamingError.name as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS)
              : (String(
                  streamingError,
                ) as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS),
          attemptNumber,
          maxOutputTokens,
          thinkingType:
            thinkingConfig.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          fallback_disabled: true,
          request_id: (streamRequestId ??
            'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
          fallback_cause: (streamIdleAborted
            ? 'watchdog'
            : 'other') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        })
        if (firstTextTruncated) {
          const text = interruptedSdkText()
          if (text) yield text
          yield createAssistantAPIErrorMessage({
            content: 'API Error: Connection to the API was lost (StreamTruncated). This is usually temporary — try again.',
            error: 'server_error',
          })
          return
        }
        if (streamingError instanceof SyntaxError) {
          throw new Error(unreadableEvent)
        }
        throw streamingError
      }

      logForDebugging(
        `Error streaming, falling back to non-streaming mode: ${errorMessage(streamingError)}`,
        { level: 'error' },
      )
      didFallBackToNonStreaming = true
      if (options.onStreamingFallback) {
        options.onStreamingFallback()
      }

      logEvent('tengu_streaming_fallback_to_non_streaming', {
        model:
          options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        error:
          streamingError instanceof Error
            ? (streamingError.name as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS)
            : (String(
                streamingError,
              ) as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS),
        attemptNumber,
        maxOutputTokens,
        thinkingType:
          thinkingConfig.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        fallback_disabled: false,
        request_id: (streamRequestId ??
          'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        fallback_cause: (streamIdleAborted
          ? 'watchdog'
          : 'other') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
      })

      // Fall back to non-streaming mode with retries.
      // If the streaming failure was itself a 529, count it toward the
      // consecutive-529 budget so total 529s-before-model-fallback is the
      // same whether the overload was hit in streaming or non-streaming mode.
      // This is a speculative fix for https://github.com/anthropics/claude-code/issues/1513
      // Instrumentation: proves executeNonStreamingRequest was entered (vs. the
      // fallback event firing but the call itself hanging at dispatch).
      logForDiagnosticsNoPII('info', 'cli_nonstreaming_fallback_started')
      logEvent('tengu_nonstreaming_fallback_started', {
        request_id: (streamRequestId ??
          'unknown') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        model:
          options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        fallback_cause: (streamIdleAborted
          ? 'watchdog'
          : 'other') as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
      })
      const result = yield* executeNonStreamingRequest(
        { model: options.model, source: options.querySource },
        {
          model: options.model,
          fallbackModel: options.fallbackModel,
          thinkingConfig,
          thinkingFallback,
          effortFallback,
          retryBudget,
          ...(isFastModeEnabled() && { fastMode: isFastMode }),
          signal,
          initialConsecutive529Errors: is529Error(streamingError) ? 1 : 0,
          querySource: options.querySource,
        },
        paramsFromContext,
        (attempt, _startTime, tokens) => {
          attemptNumber = attempt
          maxOutputTokens = tokens
        },
        captureToolRequest,
        streamRequestId,
      )

      assertNonStreamingFallbackResult(result)
      await confirmThinkingFallback(thinkingFallback)

      const normalizedResultUsage = updateUsage(EMPTY_USAGE, result.usage)
      const m: AssistantMessage = {
        message: {
          ...ensureResponseId(result),
          usage: normalizedResultUsage,
          content: normalizeContentFromAPI(
            result.content,
            tools,
            options.agentId,
          ),
        },
        requestId: streamRequestId ?? undefined,
        type: 'assistant',
        uuid: randomUUID(),
        timestamp: new Date().toISOString(),
        ...(advisorModel && {
          advisorModel,
        }),
      }
      recordAssistantResponse(m)
      fallbackMessage = m
      yield m
      const limitError = fallbackLimitError(result, maxOutputTokens)
      if (limitError) yield limitError
    } finally {
      onStreamActivity = undefined
      clearStreamIdleTimers()
      recordStreamCost()
    }
  } catch (errorFromRetry) {
    // FallbackTriggeredError must propagate to query.ts, which performs the
    // actual model switch. Swallowing it here would turn the fallback into a
    // no-op — the user would just see "Model fallback triggered: X -> Y" as
    // an error message with no actual retry on the fallback model.
    if (errorFromRetry instanceof FallbackTriggeredError) {
      throw errorFromRetry
    }

    // Check if this is a 404 error during stream creation that should trigger
    // non-streaming fallback. This handles gateways that return 404 for streaming
    // endpoints but work fine with non-streaming. Before v2.1.8, BetaMessageStream
    // threw 404s during iteration (caught by inner catch with fallback), but now
    // with raw streams, 404s are thrown during creation (caught here).
    const is404StreamCreationError =
      !didFallBackToNonStreaming &&
      errorFromRetry instanceof CannotRetryError &&
      errorFromRetry.originalError instanceof APIError &&
      errorFromRetry.originalError.status === 404

    if (is404StreamCreationError) {
      // An unavailable model cannot be recovered by changing the transport.
      if (
        options.agentId &&
        options.fallbackModel &&
        options.fallbackModel !== options.model &&
        /\bmodel\b/i.test((errorFromRetry.originalError as APIError).message)
      ) {
        throw new FallbackTriggeredError(options.model, options.fallbackModel)
      }
      // 404 is thrown at .withResponse() before streamRequestId is assigned,
      // and CannotRetryError means every retry failed — so grab the failed
      // request's ID from the error header instead.
      const failedRequestId =
        (errorFromRetry.originalError as APIError).requestID ?? 'unknown'
      logForDebugging(
        'Streaming endpoint returned 404, falling back to non-streaming mode',
        { level: 'warn' },
      )
      didFallBackToNonStreaming = true
      if (options.onStreamingFallback) {
        options.onStreamingFallback()
      }

      logEvent('tengu_streaming_fallback_to_non_streaming', {
        model:
          options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        error:
          '404_stream_creation' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        attemptNumber,
        maxOutputTokens,
        thinkingType:
          thinkingConfig.type as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        request_id:
          failedRequestId as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        fallback_cause:
          '404_stream_creation' as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
      })

      try {
        // Fall back to non-streaming mode
        const result = yield* executeNonStreamingRequest(
          { model: options.model, source: options.querySource },
          {
            model: options.model,
            fallbackModel: options.fallbackModel,
            thinkingConfig,
            thinkingFallback,
            effortFallback,
            retryBudget,
            ...(isFastModeEnabled() && { fastMode: isFastMode }),
            signal,
          },
          paramsFromContext,
          (attempt, _startTime, tokens) => {
            attemptNumber = attempt
            maxOutputTokens = tokens
          },
          captureToolRequest,
          failedRequestId,
        )

        assertNonStreamingFallbackResult(result)
        await confirmThinkingFallback(thinkingFallback)

        const normalizedResultUsage = updateUsage(EMPTY_USAGE, result.usage)
        const m: AssistantMessage = {
          message: {
            ...ensureResponseId(result),
            usage: normalizedResultUsage,
            content: normalizeContentFromAPI(
              result.content,
              tools,
              options.agentId,
            ),
          },
          requestId: streamRequestId ?? undefined,
          type: 'assistant',
          uuid: randomUUID(),
          timestamp: new Date().toISOString(),
          ...(advisorModel && { advisorModel }),
        }
        recordAssistantResponse(m)
        fallbackMessage = m
        yield m
        const limitError = fallbackLimitError(result, maxOutputTokens)
        if (limitError) yield limitError

        // Continue to success logging below
      } catch (fallbackError) {
        // Propagate model-fallback signal to query.ts (see comment above).
        if (fallbackError instanceof FallbackTriggeredError) {
          throw fallbackError
        }

        // Fallback also failed, handle as normal error
        logForDebugging(
          `Non-streaming fallback also failed: ${errorMessage(fallbackError)}`,
          { level: 'error' },
        )

        let error = fallbackError
        let errorModel = options.model
        if (fallbackError instanceof CannotRetryError) {
          error = fallbackError.originalError
          errorModel = fallbackError.retryContext.model
        }

        if (error instanceof APIError) {
          extractQuotaStatusFromError(error)
        }

        const requestId =
          streamRequestId ||
          (error instanceof APIError ? error.requestID : undefined) ||
          (error instanceof APIError
            ? (error.error as { request_id?: string })?.request_id
            : undefined)

        logAPIError({
          error,
          model: errorModel,
          messageCount: messagesForAPI.length,
          messageTokens: tokenCountFromLastAPIResponse(messagesForAPI),
          durationMs: Date.now() - start,
          durationMsIncludingRetries: Date.now() - startIncludingRetries,
          attempt: attemptNumber,
          requestId,
          clientRequestId,
          didFallBackToNonStreaming,
          queryTracking: options.queryTracking,
          querySource: options.querySource,
          llmSpan,
          fastMode: isFastModeRequest,
          previousRequestId,
        })

        if (error instanceof APIUserAbortError) {
          releaseStreamResources()
          return
        }

        yield getAssistantMessageFromError(error, errorModel, {
          messages,
          messagesForAPI,
        })
        releaseStreamResources()
        return
      }
    } else {
      // Original error handling for non-404 errors
      logForDebugging(`Error in API request: ${errorMessage(errorFromRetry)}`, {
        level: 'error',
      })

      let error = errorFromRetry
      let errorModel = options.model
      if (errorFromRetry instanceof CannotRetryError) {
        error = errorFromRetry.originalError
        errorModel = errorFromRetry.retryContext.model
      }

      // Extract quota status from error headers if it's a rate limit error
      if (error instanceof APIError) {
        extractQuotaStatusFromError(error)
      }

      // Extract requestId from stream, error header, or error body
      const requestId =
        streamRequestId ||
        (error instanceof APIError ? error.requestID : undefined) ||
        (error instanceof APIError
          ? (error.error as { request_id?: string })?.request_id
          : undefined)

      logAPIError({
        error,
        model: errorModel,
        messageCount: messagesForAPI.length,
        messageTokens: tokenCountFromLastAPIResponse(messagesForAPI),
        durationMs: Date.now() - start,
        durationMsIncludingRetries: Date.now() - startIncludingRetries,
        attempt: attemptNumber,
        requestId,
        clientRequestId,
        didFallBackToNonStreaming,
        queryTracking: options.queryTracking,
        querySource: options.querySource,
        llmSpan,
        fastMode: isFastModeRequest,
        previousRequestId,
      })

      // Don't yield an assistant error message for user aborts
      // The interruption message is handled in query.ts
      if (error instanceof APIUserAbortError) {
        releaseStreamResources()
        return
      }

      // Only retry a rejected request, never replay an accepted stream.
      if (!streamResponse && !didFallBackToNonStreaming && !signal.aborted &&
          error instanceof APIError && error.status === 400 &&
          removed.length < API_MAX_MEDIA_PER_REQUEST) {
        const body = error.error as { error?: { message?: unknown } } | undefined
        const detail = body?.error?.message
        if (typeof detail === 'string') {
          const key = rejectedMediaKey(detail, sentMessages, messages)
          if (key && !removed.includes(key)) return { rejectedMedia: key }
        }
      }
      if (
        canRetryImage &&
        !streamResponse &&
        !didFallBackToNonStreaming &&
        !signal.aborted &&
        error instanceof APIError &&
        error.status === 400 &&
        error.message.includes('image exceeds') && error.message.includes('maximum')
      ) {
        return 'retry_without_images'
      }
      if (
        useToolSearch &&
        !streamResponse &&
        !didFallBackToNonStreaming &&
        !signal.aborted &&
        error instanceof APIError &&
        (error.status === 400 || error.status === 422) &&
        !isPromptTooLongError(error) &&
        !isMediaSizeError(error.message)
      ) {
        return 'retry_without_tool_search'
      }

      yield getAssistantMessageFromError(error, errorModel, {
        messages,
        messagesForAPI,
      })
      releaseStreamResources()
      return
    }
  } finally {
    stopSessionActivity('api_call')
    // Must be in the finally block: if the generator is terminated early
    // via .return() (e.g. consumer breaks out of for-await-of, or query.ts
    // encounters an abort), code after the try/finally never executes.
    // Without this, the Response object's native TLS/socket buffers leak
    // until the generator itself is GC'd (see GH #32920).
    releaseStreamResources()

    // Non-streaming fallback cost: the streaming path settles separately
    // at message_stop or stream cleanup. Fallback pushes to newMessages
    // then yields, so tracking must be here to survive .return() at the yield.
    if (fallbackMessage) {
      const fallbackUsage = fallbackMessage.message.usage
      usage = updateUsage(EMPTY_USAGE, fallbackUsage)
      options.onNonStreamingUsage?.(usage)
      stopReason = fallbackMessage.message.stop_reason
      const fallbackCost = calculateUSDCost(resolvedModel, fallbackUsage)
      costUSD += addToTotalSessionCost(
        fallbackCost,
        fallbackUsage,
        options.model,
      )
    }

    const totalTokens =
      usage.input_tokens +
      usage.output_tokens +
      usage.cache_read_input_tokens +
      usage.cache_creation_input_tokens
    if (totalTokens > 0) {
      emitModelUsageEvent({
        eventId: streamRequestId || usageEventId,
        occurredAt: Date.now(),
        requestId: streamRequestId ?? undefined,
        model: resolvedModel,
        querySource: options.querySource,
        agentId: options.agentId,
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        cacheReadTokens: usage.cache_read_input_tokens,
        cacheWriteTokens: usage.cache_creation_input_tokens,
      })
    }
  }

  // Mark all registered tools as sent to API so they become eligible for deletion
  if (feature('CACHED_MICROCOMPACT') && cachedMCEnabled) {
    markToolsSentToAPIState()
  }

  // Track the last requestId for the main conversation chain so shutdown
  // can send a cache eviction hint to inference. Exclude backgrounded
  // sessions (Ctrl+B) which share the repl_main_thread querySource but
  // run inside an agent context — they are independent conversation chains
  // whose cache should not be evicted when the foreground session clears.
  if (
    streamRequestId &&
    !getAgentContext() &&
    (options.querySource.startsWith('repl_main_thread') ||
      options.querySource === 'sdk')
  ) {
    setLastMainRequestId(streamRequestId)
  }

  // Precompute scalars so the fire-and-forget .then() closure doesn't pin the
  // full messagesForAPI array (the entire conversation up to the context window
  // limit) until getToolPermissionContext() resolves.
  const logMessageCount = messagesForAPI.length
  const logMessageTokens = tokenCountFromLastAPIResponse(messagesForAPI)
  void options.getToolPermissionContext().then(permissionContext => {
    logAPISuccessAndDuration({
      model:
        newMessages[0]?.message.model ?? partialMessage?.model ?? options.model,
      preNormalizedModel: options.model,
      usage,
      start,
      startIncludingRetries,
      attempt: attemptNumber,
      messageCount: logMessageCount,
      messageTokens: logMessageTokens,
      requestId: streamRequestId ?? null,
      stopReason,
      ttftMs,
      didFallBackToNonStreaming,
      querySource: options.querySource,
      headers: responseHeaders,
      costUSD,
      queryTracking: options.queryTracking,
      permissionMode: permissionContext.mode,
      // Pass newMessages for beta tracing - extraction happens in logging.ts
      // only when beta tracing is enabled
      newMessages,
      llmSpan,
      globalCacheStrategy,
      requestSetupMs: start - startIncludingRetries,
      fastMode: isFastModeRequest,
      previousRequestId,
      betas: lastRequestBetas,
    })
  })

  // Defensive: also release on normal completion (no-op if finally already ran).
  releaseStreamResources()
}

/**
 * Cleans up stream resources to prevent memory leaks.
 * @internal Exported for testing
 */
export function cleanupStream(
  stream: Stream<BetaRawMessageStreamEvent> | undefined,
): void {
  if (!stream) {
    return
  }
  try {
    // Abort the stream via its controller if not already aborted
    if (!stream.controller.signal.aborted) {
      stream.controller.abort()
    }
  } catch {
    // Ignore - stream may already be closed
  }
}

/**
 * Some Anthropic-compatible gateways explicitly carry OpenAI billing usage.
 * OpenAI input totals already include cached tokens; our internal Anthropic
 * usage keeps uncached input and cache reads separate. Use the explicit raw
 * usage rather than guessing the accounting convention from the model name.
 */
function getOpenAIBillingInputUsage(usage: unknown): Pick<
  NonNullableUsage,
  'input_tokens' | 'cache_read_input_tokens' | 'cache_creation_input_tokens'
> | undefined {
  const rawUsage = usage as {
    input_tokens?: number
    cache_read_input_tokens?: number
    cache_creation_input_tokens?: number
    billing_usage?: {
      source?: string
      semantic?: string
      openai_usage?: {
        total_tokens?: number
        prompt_tokens?: number
        prompt_tokens_details?: { cached_tokens?: number } | null
        input_tokens?: number
        input_tokens_details?: { cached_tokens?: number } | null
      }
    }
  } | null | undefined
  const billing = rawUsage?.billing_usage
  const openai = billing?.openai_usage
  if (billing?.semantic !== 'openai' || !openai) return undefined

  if (billing.source === 'oai_responses' && typeof openai.input_tokens !== 'number') {
    return undefined
  }
  if (billing.source === 'oai_chat' && typeof openai.prompt_tokens !== 'number') {
    return undefined
  }

  // Gateways may include both shapes, with zero placeholders for the unused one.
  const isChatUsage =
    billing.source === 'oai_chat' ||
    (billing.source !== 'oai_responses' &&
      typeof openai.prompt_tokens === 'number' &&
      (openai.prompt_tokens > 0 || !openai.input_tokens))
  const total = isChatUsage ? openai.prompt_tokens : openai.input_tokens
  const details = isChatUsage
    ? openai.prompt_tokens_details
    : openai.input_tokens_details
  const cached = details?.cached_tokens ?? rawUsage?.cache_read_input_tokens ?? 0
  if (total === 0 && (
    (rawUsage?.input_tokens ?? 0) > 0 ||
    (rawUsage?.cache_read_input_tokens ?? 0) > 0 ||
    (rawUsage?.cache_creation_input_tokens ?? 0) > 0 ||
    (openai.total_tokens ?? 0) > 0
  )) {
    return undefined
  }
  if (
    typeof total !== 'number' ||
    !Number.isSafeInteger(total) || total < 0 ||
    !Number.isSafeInteger(cached) || cached < 0 || cached > total
  ) {
    return undefined
  }

  return {
    input_tokens: total - cached,
    cache_read_input_tokens: cached,
    cache_creation_input_tokens: 0,
  }
}

/**
 * Updates usage statistics with new values from streaming API events.
 * Note: Anthropic's streaming API provides cumulative usage totals, not incremental deltas.
 * Each event contains the complete usage up to that point in the stream.
 *
 * Input-related tokens (input_tokens, cache_creation_input_tokens, cache_read_input_tokens)
 * are typically set in message_start and remain constant. message_delta events may send
 * explicit 0 values for these fields, which should not overwrite the values from message_start.
 * We only update these fields if they have a non-null, non-zero value, unless
 * explicit provider billing metadata supplies an authoritative input breakdown.
 */
export function updateUsage(
  usage: Readonly<NonNullableUsage>,
  partUsage: BetaMessageDeltaUsage | undefined,
): NonNullableUsage {
  const previous = normalizeUsageFields(usage)
  if (!partUsage) {
    return previous
  }
  const billingInput = getOpenAIBillingInputUsage(partUsage)
  const cacheCreation = (partUsage as BetaUsage).cache_creation
  const cacheCreationTokens = (cacheCreation?.ephemeral_1h_input_tokens ?? 0) +
    (cacheCreation?.ephemeral_5m_input_tokens ?? 0)
  return {
    // Authoritative billing input can be zero for a fully cached request.
    input_tokens: billingInput?.input_tokens ??
      (partUsage.input_tokens !== null && partUsage.input_tokens > 0
        ? partUsage.input_tokens
        : previous.input_tokens),
    cache_creation_input_tokens: billingInput?.cache_creation_input_tokens ??
      (partUsage.cache_creation_input_tokens !== null &&
      partUsage.cache_creation_input_tokens > 0
        ? partUsage.cache_creation_input_tokens
        : cacheCreationTokens > 0 ? cacheCreationTokens : previous.cache_creation_input_tokens),
    cache_read_input_tokens: billingInput?.cache_read_input_tokens ??
      (partUsage.cache_read_input_tokens !== null &&
      partUsage.cache_read_input_tokens > 0
        ? partUsage.cache_read_input_tokens
        : previous.cache_read_input_tokens),
    output_tokens: partUsage.output_tokens ?? previous.output_tokens,
    server_tool_use: {
      web_search_requests:
        partUsage.server_tool_use?.web_search_requests ??
        previous.server_tool_use.web_search_requests,
      web_fetch_requests:
        partUsage.server_tool_use?.web_fetch_requests ??
        previous.server_tool_use.web_fetch_requests,
    },
    service_tier: previous.service_tier,
    cache_creation: {
      // SDK type BetaMessageDeltaUsage is missing cache_creation, but it's real!
      ephemeral_1h_input_tokens:
        (partUsage as BetaUsage).cache_creation?.ephemeral_1h_input_tokens ??
        previous.cache_creation.ephemeral_1h_input_tokens,
      ephemeral_5m_input_tokens:
        (partUsage as BetaUsage).cache_creation?.ephemeral_5m_input_tokens ??
        previous.cache_creation.ephemeral_5m_input_tokens,
    },
    // cache_deleted_input_tokens: returned by the API when cache editing
    // deletes KV cache content, but not in SDK types. Kept off NonNullableUsage
    // so the string is eliminated from external builds by dead code elimination.
    // Uses the same > 0 guard as other token fields to prevent message_delta
    // from overwriting the real value with 0.
    ...(feature('CACHED_MICROCOMPACT')
      ? {
          cache_deleted_input_tokens:
            (partUsage as unknown as { cache_deleted_input_tokens?: number })
              .cache_deleted_input_tokens != null &&
            (partUsage as unknown as { cache_deleted_input_tokens: number })
              .cache_deleted_input_tokens > 0
              ? (partUsage as unknown as { cache_deleted_input_tokens: number })
                  .cache_deleted_input_tokens
              : ((previous as unknown as { cache_deleted_input_tokens?: number })
                  .cache_deleted_input_tokens ?? 0),
        }
      : {}),
    inference_geo: previous.inference_geo,
    iterations: partUsage.iterations ?? previous.iterations,
    speed: (partUsage as BetaUsage).speed ?? previous.speed,
  }
}

function normalizeUsageFields(
  usage: Readonly<Partial<NonNullableUsage>> | undefined,
): NonNullableUsage {
  const billingInput = getOpenAIBillingInputUsage(usage)
  return {
    input_tokens: billingInput?.input_tokens ?? usage?.input_tokens ?? 0,
    cache_creation_input_tokens:
      billingInput?.cache_creation_input_tokens ?? usage?.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens:
      billingInput?.cache_read_input_tokens ?? usage?.cache_read_input_tokens ?? 0,
    output_tokens: usage?.output_tokens ?? 0,
    server_tool_use: {
      web_search_requests: usage?.server_tool_use?.web_search_requests ?? 0,
      web_fetch_requests: usage?.server_tool_use?.web_fetch_requests ?? 0,
    },
    service_tier: usage?.service_tier ?? 'standard',
    cache_creation: {
      ephemeral_1h_input_tokens:
        usage?.cache_creation?.ephemeral_1h_input_tokens ?? 0,
      ephemeral_5m_input_tokens:
        usage?.cache_creation?.ephemeral_5m_input_tokens ?? 0,
    },
    ...(feature('CACHED_MICROCOMPACT')
      ? {
          cache_deleted_input_tokens:
            (usage as unknown as { cache_deleted_input_tokens?: number })
              ?.cache_deleted_input_tokens ?? 0,
        }
      : {}),
    inference_geo: usage?.inference_geo ?? '',
    iterations: usage?.iterations ?? [],
    speed: usage?.speed ?? 'standard',
  }
}

/**
 * Accumulates usage from one message into a total usage object.
 * Used to track cumulative usage across multiple assistant turns.
 */
export function accumulateUsage(
  totalUsage: Readonly<NonNullableUsage>,
  messageUsage: Readonly<NonNullableUsage>,
): NonNullableUsage {
  const total = normalizeUsageFields(totalUsage)
  const message = normalizeUsageFields(messageUsage)
  return {
    input_tokens: total.input_tokens + message.input_tokens,
    cache_creation_input_tokens:
      total.cache_creation_input_tokens + message.cache_creation_input_tokens,
    cache_read_input_tokens:
      total.cache_read_input_tokens + message.cache_read_input_tokens,
    output_tokens: total.output_tokens + message.output_tokens,
    server_tool_use: {
      web_search_requests:
        total.server_tool_use.web_search_requests +
        message.server_tool_use.web_search_requests,
      web_fetch_requests:
        total.server_tool_use.web_fetch_requests +
        message.server_tool_use.web_fetch_requests,
    },
    service_tier: message.service_tier, // Use the most recent service tier
    cache_creation: {
      ephemeral_1h_input_tokens:
        total.cache_creation.ephemeral_1h_input_tokens +
        message.cache_creation.ephemeral_1h_input_tokens,
      ephemeral_5m_input_tokens:
        total.cache_creation.ephemeral_5m_input_tokens +
        message.cache_creation.ephemeral_5m_input_tokens,
    },
    // See comment in updateUsage — field is not on NonNullableUsage to keep
    // the string out of external builds.
    ...(feature('CACHED_MICROCOMPACT')
      ? {
          cache_deleted_input_tokens:
            ((totalUsage as unknown as { cache_deleted_input_tokens?: number })
              .cache_deleted_input_tokens ?? 0) +
            ((
              messageUsage as unknown as { cache_deleted_input_tokens?: number }
            ).cache_deleted_input_tokens ?? 0),
        }
      : {}),
    inference_geo: message.inference_geo, // Use the most recent
    iterations: message.iterations, // Use the most recent
    speed: message.speed, // Use the most recent
  }
}

function isToolResultBlock(
  block: unknown,
): block is { type: 'tool_result'; tool_use_id: string } {
  return (
    block !== null &&
    typeof block === 'object' &&
    'type' in block &&
    (block as { type: string }).type === 'tool_result' &&
    'tool_use_id' in block
  )
}

type CachedMCEditsBlock = {
  type: 'cache_edits'
  edits: { type: 'delete'; cache_reference: string }[]
}

type CachedMCPinnedEdits = {
  userMessageIndex: number
  block: CachedMCEditsBlock
}

// Exported for testing cache_reference placement constraints
export function addCacheBreakpoints(
  messages: (UserMessage | AssistantMessage)[],
  enablePromptCaching: boolean,
  querySource?: QuerySource,
  useCachedMC = false,
  newCacheEdits?: CachedMCEditsBlock | null,
  pinnedEdits?: CachedMCPinnedEdits[],
  skipCacheWrite = false,
): MessageParam[] {
  logEvent('tengu_api_cache_breakpoints', {
    totalMessageCount: messages.length,
    cachingEnabled: enablePromptCaching,
    skipCacheWrite,
  })

  // Exactly one message-level cache_control marker per request. Mycro's
  // turn-to-turn eviction (page_manager/index.rs: Index::insert) frees
  // local-attention KV pages at any cached prefix position NOT in
  // cache_store_int_token_boundaries. With two markers the second-to-last
  // position is protected and its locals survive an extra turn even though
  // nothing will ever resume from there — with one marker they're freed
  // immediately. For fire-and-forget forks (skipCacheWrite) we shift the
  // marker to the second-to-last message: that's the last shared-prefix
  // point, so the write is a no-op merge on mycro (entry already exists)
  // and the fork doesn't leave its own tail in the KVCC. Dense pages are
  // refcounted and survive via the new hash either way.
  const markerIndex = skipCacheWrite ? messages.length - 2 : messages.length - 1
  const result = messages.map((msg, index) => {
    const addCache = index === markerIndex
    if (msg.type === 'user') {
      return userMessageToMessageParam(
        msg,
        addCache,
        enablePromptCaching,
        querySource,
      )
    }
    return assistantMessageToMessageParam(
      msg,
      addCache,
      enablePromptCaching,
      querySource,
    )
  })

  if (!useCachedMC) {
    return result
  }

  // Track all cache_references being deleted to prevent duplicates across blocks.
  const seenDeleteRefs = new Set<string>()

  // Helper to deduplicate a cache_edits block against already-seen deletions
  const deduplicateEdits = (block: CachedMCEditsBlock): CachedMCEditsBlock => {
    const uniqueEdits = block.edits.filter(edit => {
      if (seenDeleteRefs.has(edit.cache_reference)) {
        return false
      }
      seenDeleteRefs.add(edit.cache_reference)
      return true
    })
    return { ...block, edits: uniqueEdits }
  }

  // Re-insert all previously-pinned cache_edits at their original positions
  for (const pinned of pinnedEdits ?? []) {
    const msg = result[pinned.userMessageIndex]
    if (msg && msg.role === 'user') {
      if (!Array.isArray(msg.content)) {
        msg.content = [{ type: 'text', text: msg.content as string }]
      }
      const dedupedBlock = deduplicateEdits(pinned.block)
      if (dedupedBlock.edits.length > 0) {
        insertBlockAfterToolResults(msg.content, dedupedBlock)
      }
    }
  }

  // Insert new cache_edits into the last user message and pin them
  if (newCacheEdits && result.length > 0) {
    const dedupedNewEdits = deduplicateEdits(newCacheEdits)
    if (dedupedNewEdits.edits.length > 0) {
      for (let i = result.length - 1; i >= 0; i--) {
        const msg = result[i]
        if (msg && msg.role === 'user') {
          if (!Array.isArray(msg.content)) {
            msg.content = [{ type: 'text', text: msg.content as string }]
          }
          insertBlockAfterToolResults(msg.content, dedupedNewEdits)
          // Pin so this block is re-sent at the same position in future calls
          pinCacheEdits(i, newCacheEdits)

          logForDebugging(
            `Added cache_edits block with ${dedupedNewEdits.edits.length} deletion(s) to message[${i}]: ${dedupedNewEdits.edits.map(e => e.cache_reference).join(', ')}`,
          )
          break
        }
      }
    }
  }

  // Add cache_reference to tool_result blocks that are within the cached prefix.
  // Must be done AFTER cache_edits insertion since that modifies content arrays.
  if (enablePromptCaching) {
    // Find the last message containing a cache_control marker
    let lastCCMsg = -1
    for (let i = 0; i < result.length; i++) {
      const msg = result[i]!
      if (Array.isArray(msg.content)) {
        for (const block of msg.content) {
          if (block && typeof block === 'object' && 'cache_control' in block) {
            lastCCMsg = i
          }
        }
      }
    }

    // Add cache_reference to tool_result blocks that are strictly before
    // the last cache_control marker. The API requires cache_reference to
    // appear "before or on" the last cache_control — we use strict "before"
    // to avoid edge cases where cache_edits splicing shifts block indices.
    //
    // Create new objects instead of mutating in-place to avoid contaminating
    // blocks reused by secondary queries that use models without cache_editing support.
    if (lastCCMsg >= 0) {
      for (let i = 0; i < lastCCMsg; i++) {
        const msg = result[i]!
        if (msg.role !== 'user' || !Array.isArray(msg.content)) {
          continue
        }
        let cloned = false
        for (let j = 0; j < msg.content.length; j++) {
          const block = msg.content[j]
          if (block && isToolResultBlock(block)) {
            if (!cloned) {
              msg.content = [...msg.content]
              cloned = true
            }
            msg.content[j] = Object.assign({}, block, {
              cache_reference: block.tool_use_id,
            })
          }
        }
      }
    }
  }

  return result
}

export function buildSystemPromptBlocks(
  systemPrompt: SystemPrompt,
  enablePromptCaching: boolean,
  options?: {
    skipGlobalCacheForSystemPrompt?: boolean
    querySource?: QuerySource
  },
): TextBlockParam[] {
  // IMPORTANT: Do not add any more blocks for caching or you will get a 400
  return splitSysPromptPrefix(systemPrompt, {
    skipGlobalCacheForSystemPrompt: options?.skipGlobalCacheForSystemPrompt,
  }).map(block => {
    return {
      type: 'text' as const,
      text: block.text,
      ...(enablePromptCaching &&
        block.cacheScope !== null && {
          cache_control: getCacheControl({
            scope: block.cacheScope,
            querySource: options?.querySource,
          }),
        }),
    }
  })
}

type FastModelOptions = Omit<
  Options,
  'model' | 'modelRole' | 'getToolPermissionContext'
>

export async function queryFastModel({
  systemPrompt = asSystemPrompt([]),
  userPrompt,
  outputFormat,
  signal,
  options,
}: {
  systemPrompt: SystemPrompt
  userPrompt: string
  outputFormat?: BetaJSONOutputFormat
  signal: AbortSignal
  options: FastModelOptions
}): Promise<AssistantMessage> {
  const result = await withVCR(
    [
      createUserMessage({
        content: systemPrompt.map(text => ({ type: 'text', text })),
      }),
      createUserMessage({
        content: userPrompt,
      }),
    ],
    async () => {
      const messages = [
        createUserMessage({
          content: userPrompt,
        }),
      ]

      const result = await queryModelWithoutStreaming({
        messages,
        systemPrompt,
        // Let the endpoint choose its default. Some adapters translate disabled to an unsupported effort of "none".
        thinkingConfig: { type: 'auto' },
        tools: [],
        signal,
        options: {
          ...options,
          model: getSmallFastModel(),
          modelRole: 'fast',
          enablePromptCaching: options.enablePromptCaching ?? false,
          outputFormat,
          async getToolPermissionContext() {
            return getEmptyToolPermissionContext()
          },
        },
      })
      return [result]
    },
  )
  // The lightweight model path is non-streaming, so this is safe.
  return result[0]! as AssistantMessage
}

type QueryWithModelOptions = Omit<Options, 'getToolPermissionContext'>

/**
 * Query a specific model through the Claude Code infrastructure.
 * This goes through the full query pipeline including proper authentication,
 * betas, and headers - unlike direct API calls.
 */
export async function queryWithModel({
  systemPrompt = asSystemPrompt([]),
  userPrompt,
  outputFormat,
  signal,
  options,
}: {
  systemPrompt: SystemPrompt
  userPrompt: string
  outputFormat?: BetaJSONOutputFormat
  signal: AbortSignal
  options: QueryWithModelOptions
}): Promise<AssistantMessage> {
  const result = await withVCR(
    [
      createUserMessage({
        content: systemPrompt.map(text => ({ type: 'text', text })),
      }),
      createUserMessage({
        content: userPrompt,
      }),
    ],
    async () => {
      const messages = [
        createUserMessage({
          content: userPrompt,
        }),
      ]

      const result = await queryModelWithoutStreaming({
        messages,
        systemPrompt,
        thinkingConfig: { type: 'disabled' },
        tools: [],
        signal,
        options: {
          ...options,
          enablePromptCaching: options.enablePromptCaching ?? false,
          outputFormat,
          async getToolPermissionContext() {
            return getEmptyToolPermissionContext()
          },
        },
      })
      return [result]
    },
  )
  return result[0]! as AssistantMessage
}

// Non-streaming requests use a 10min max.
// The SDK's 21333-token cap is derived from 10min × 128k tokens/hour, but we
// bypass it by setting a client-level timeout, so we can cap higher.
export const MAX_NON_STREAMING_TOKENS = 64_000

function fallbackLimitError(message: BetaMessage, requested: number) {
  return outputLimitError(
    message.stop_reason,
    Math.min(requested, MAX_NON_STREAMING_TOKENS),
    message.usage?.output_tokens ?? 0,
    requested > MAX_NON_STREAMING_TOKENS,
  )
}

/**
 * Adjusts thinking budget when max_tokens is capped for non-streaming fallback.
 * Ensures the API constraint: max_tokens > thinking.budget_tokens
 *
 * @param params - The parameters that will be sent to the API
 * @param maxTokensCap - The maximum allowed tokens (MAX_NON_STREAMING_TOKENS)
 * @returns Adjusted parameters with thinking budget capped if needed
 */
export function adjustParamsForNonStreaming<
  T extends {
    max_tokens: number
    thinking?: BetaMessageStreamParams['thinking']
  },
>(params: T, maxTokensCap: number): T {
  const cappedMaxTokens = Math.min(params.max_tokens, maxTokensCap)

  // Adjust thinking budget if it would exceed capped max_tokens
  // to maintain the constraint: max_tokens > thinking.budget_tokens
  const adjustedParams = { ...params }
  if (
    adjustedParams.thinking?.type === 'enabled' &&
    adjustedParams.thinking.budget_tokens
  ) {
    adjustedParams.thinking = {
      ...adjustedParams.thinking,
      budget_tokens: Math.min(
        adjustedParams.thinking.budget_tokens,
        cappedMaxTokens - 1, // Must be at least 1 less than max_tokens
      ),
    }
  }

  return {
    ...adjustedParams,
    max_tokens: cappedMaxTokens,
  }
}

function isMaxTokensCapEnabled(): boolean {
  // 3P default: false (not validated on Bedrock/Vertex)
  return getFeatureValue_CACHED_MAY_BE_STALE('tengu_otk_slot_v1', false)
}

export function getMaxOutputTokensForModel(model: string): number {
  const maxOutputTokens = getModelMaxOutputTokens(model)

  // Slot-reservation cap: drop default to 8k for all models. BQ p99 output
  // = 4,911 tokens; 32k/64k defaults over-reserve 8-16× slot capacity.
  // Requests hitting the cap get one clean retry at 64k (query.ts
  // max_output_tokens_escalate). Math.min keeps models with lower native
  // defaults (e.g. claude-3-opus at 4k) at their native value. Applied
  // before the env-var override so CLAUDE_CODE_MAX_OUTPUT_TOKENS still wins.
  const defaultTokens = isMaxTokensCapEnabled()
    ? Math.min(maxOutputTokens.default, CAPPED_DEFAULT_MAX_TOKENS)
    : maxOutputTokens.default

  const result = validateBoundedIntEnvVar(
    'CLAUDE_CODE_MAX_OUTPUT_TOKENS',
    process.env.CLAUDE_CODE_MAX_OUTPUT_TOKENS,
    defaultTokens,
    maxOutputTokens.upperLimit,
  )
  return result.effective
}
