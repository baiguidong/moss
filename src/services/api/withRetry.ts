import { feature } from 'bun:bundle'
import type Anthropic from '@anthropic-ai/sdk'
import { RetryBudget } from './retryBudget.js'
import { getSessionRuntimeContext } from '../../utils/sessionIdContext.js'
import {
  APIConnectionError,
  APIError,
  APIUserAbortError,
} from '@anthropic-ai/sdk'
import type { QuerySource } from 'src/constants/querySource.js'
import { CONTEXT_1M_BETA_HEADER, CONTEXT_MANAGEMENT_BETA_HEADER } from 'src/constants/betas.js'
import type { SystemAPIErrorMessage } from 'src/types/message.js'
import { isAwsCredentialsProviderError } from 'src/utils/aws.js'
import { logForDebugging } from 'src/utils/debug.js'
import { logError } from 'src/utils/log.js'
import { createSystemAPIErrorMessage } from 'src/utils/messages.js'
import { getAPIProviderForAnalytics } from 'src/utils/model/providers.js'
import {
  clearApiKeyHelperCache,
  clearAwsCredentialsCache,
  clearGcpCredentialsCache,
} from '../../utils/auth.js'
import { isEnvTruthy } from '../../utils/envUtils.js'
import { errorMessage } from '../../utils/errors.js'
import { isNonCustomOpusModel } from '../../utils/model/model.js'
import { disableKeepAlive } from '../../utils/proxy.js'
import { sleep } from '../../utils/sleep.js'
import type { ThinkingConfig } from '../../utils/thinking.js'
import {
  type AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
  logEvent,
} from '../analytics/index.js'
import { isPromptTooLongError, REPEATED_529_ERROR_MESSAGE } from './errors.js'
import { extractConnectionErrorDetails } from './errorUtils.js'
import {
  getThinkingFallbackMode,
  rejectedThinkingBlock,
  type ThinkingFallbackState,
} from './thinkingFallback.js'
import {
  getThinkingCacheEntry,
  readThinkingCache,
  removeThinkingCache,
} from './thinkingCompatibilityCache.js'

const abortError = () => new APIUserAbortError()

const DEFAULT_MAX_RETRIES = 10
const FLOOR_OUTPUT_TOKENS = 3000
const MAX_529_RETRIES = 3
export const BASE_DELAY_MS = 500

// Foreground query sources where the user IS blocking on the result — these
// retry on 529. Everything else (summaries, titles, suggestions, classifiers)
// bails immediately: during a capacity cascade each retry is 3-10× gateway
// amplification, and the user never sees those fail anyway. New sources
// default to no-retry — add here only if the user is waiting on the result.
const FOREGROUND_529_RETRY_SOURCES = new Set<QuerySource>([
  'repl_main_thread',
  'repl_main_thread:outputStyle:custom',
  'repl_main_thread:outputStyle:Explanatory',
  'repl_main_thread:outputStyle:Learning',
  'sdk',
  'agent:custom',
  'agent:default',
  'agent:builtin',
  'compact',
  'hook_agent',
  'hook_prompt',
  'verification_agent',
  'side_question',
])

function shouldRetry529(querySource: QuerySource | undefined): boolean {
  // undefined → retry (conservative for untagged call paths)
  return (
    querySource === undefined || FOREGROUND_529_RETRY_SOURCES.has(querySource)
  )
}

// CLAUDE_CODE_UNATTENDED_RETRY: for unattended sessions. Retries 429/529
// with higher backoff and periodic keep-alive yields so the host
// environment does not mark the session idle mid-wait.
// TODO(ANT-344): the keep-alive via SystemAPIErrorMessage yields is a stopgap
// until there's a dedicated keep-alive channel.
const PERSISTENT_MAX_BACKOFF_MS = 5 * 60 * 1000
const HEARTBEAT_INTERVAL_MS = 30_000

function isPersistentRetryEnabled(): boolean {
  return Boolean(getSessionRuntimeContext()?.unattended) || (feature('UNATTENDED_RETRY')
    ? isEnvTruthy(process.env.CLAUDE_CODE_UNATTENDED_RETRY)
    : false)
}

export function createRequestRetryBudget() {
  return new RetryBudget({ unattended: isPersistentRetryEnabled() })
}

function isTransientCapacityError(error: unknown): boolean {
  return (
    is529Error(error) || (error instanceof APIError && error.status === 429)
  )
}

function isStaleConnectionError(error: unknown): boolean {
  if (!(error instanceof APIConnectionError)) {
    return false
  }
  const details = extractConnectionErrorDetails(error)
  return details?.code === 'ECONNRESET' || details?.code === 'EPIPE'
}

export interface RetryContext {
  maxTokensOverride?: number
  requestedMaxTokens?: number
  model: string
  thinkingConfig: ThinkingConfig
  omitThinking?: boolean
  context1m?: { rejected: boolean }
  effortParam?: { rejected: boolean }
  rejectHelperFormat?: () => void
  omitMcpSchema?: (index: number) => boolean
  compactMcpSchemas?: () => boolean
  rejectedBetaHeaders?: Set<string>
  sentBetaHeaders?: Set<string>
  fastMode?: boolean
}

interface RetryOptions {
  retryBudget?: RetryBudget
  maxRetries?: number
  model: string
  fallbackModel?: string
  thinkingConfig: ThinkingConfig
  thinkingFallback?: ThinkingFallbackState
  effortFallback?: { level: string }
  fastMode?: boolean
  signal?: AbortSignal
  querySource?: QuerySource
  /**
   * Pre-seed the consecutive 529 counter. Used when this retry loop is a
   * non-streaming fallback after a streaming 529 — the streaming 529 should
   * count toward MAX_529_RETRIES so total 529s-before-fallback is consistent
   * regardless of which request mode hit the overload.
   */
  initialConsecutive529Errors?: number
}

export class CannotRetryError extends Error {
  constructor(
    public readonly originalError: unknown,
    public readonly retryContext: RetryContext,
  ) {
    const message = errorMessage(originalError)
    super(message)
    this.name = 'RetryError'

    // Preserve the original stack trace if available
    if (originalError instanceof Error && originalError.stack) {
      this.stack = originalError.stack
    }
  }
}

export class FallbackTriggeredError extends Error {
  constructor(
    public readonly originalModel: string,
    public readonly fallbackModel: string,
  ) {
    super(`Model fallback triggered: ${originalModel} -> ${fallbackModel}`)
    this.name = 'FallbackTriggeredError'
  }
}

export async function* withRetry<T>(
  getClient: () => Promise<Anthropic>,
  operation: (
    client: Anthropic,
    attempt: number,
    context: RetryContext,
  ) => Promise<T>,
  options: RetryOptions,
): AsyncGenerator<SystemAPIErrorMessage, T> {
  const maxRetries = getMaxRetries(options)
  const budget = options.retryBudget ?? createRequestRetryBudget()
  const persistentEnabled = isPersistentRetryEnabled()
  let maxAttempts = maxRetries + 1
  const retryContext: RetryContext = {
    model: options.model,
    thinkingConfig: options.thinkingFallback?.mode
      ? { type: 'disabled' }
      : options.thinkingConfig,
    omitThinking: options.thinkingFallback?.mode === 'omit',
  }
  let client: Anthropic | null = null
  let consecutive529Errors = options.initialConsecutive529Errors ?? 0
  let lastError: unknown
  let persistentAttempt = 0
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.signal?.aborted) {
      throw new APIUserAbortError()
    }
    try { budget.acquireAttempt(lastError) }
    catch (error) { throw new CannotRetryError(error, retryContext) }

    try {
      // Get a fresh client instance on first attempt or after authentication errors
      // - 401 for first-party API authentication failures
      // - Bedrock-specific auth errors (403 or CredentialsProviderError)
      // - Vertex-specific auth errors (credential refresh failures, 401)
      // - ECONNRESET/EPIPE: stale keep-alive socket; disable pooling and reconnect
      const isStaleConnection = isStaleConnectionError(lastError)
      if (isStaleConnection) {
        logForDebugging(
          'Stale connection (ECONNRESET/EPIPE) — disabling keep-alive for retry',
        )
        disableKeepAlive()
      }

      if (
        client === null ||
        (lastError instanceof APIError && lastError.status === 401) ||
        isBedrockAuthError(lastError) ||
        isVertexAuthError(lastError) ||
        isStaleConnection
      ) {
        client = await getClient()
      }

      const thinkingFallback = options.thinkingFallback
      if (thinkingFallback && !thinkingFallback.cacheChecked) {
        thinkingFallback.cacheChecked = true
        thinkingFallback.cacheEntry = getThinkingCacheEntry(
          client, options.model, options.thinkingConfig.type,
        )
        if (!thinkingFallback.mode && thinkingFallback.cacheEntry) {
          thinkingFallback.mode = await readThinkingCache(thinkingFallback.cacheEntry)
        }
        if (thinkingFallback.mode) {
          retryContext.thinkingConfig = { type: 'disabled' }
          retryContext.omitThinking = thinkingFallback.mode === 'omit'
        }
      }
      if (options.signal?.aborted) throw new APIUserAbortError()

      return await operation(client, budget.snapshot().attempts, retryContext)
    } catch (error) {
      lastError = error
      logForDebugging(
        `API error (attempt ${attempt}/${maxAttempts}): ${error instanceof APIError ? `${error.status} ${error.message}` : errorMessage(error)}`,
        { level: 'error' },
      )

      if (
        retryContext.context1m &&
        !retryContext.context1m.rejected &&
        error instanceof APIError && error.status === 400 &&
        error.message.includes(CONTEXT_1M_BETA_HEADER) &&
        /\bunsupported betas?\b|\bbeta (?:is )?not (?:available|supported)\b/i.test(error.message)
      ) {
        retryContext.context1m.rejected = true
        maxAttempts++
        continue
      }

      if (
        retryContext.requestedMaxTokens && retryContext.maxTokensOverride === undefined &&
        error instanceof APIError && (error.status === 400 || error.status === 403)
      ) {
        const body = error.error as { error?: { message?: unknown } } | undefined
        const message = body?.error?.message
        const match = typeof message === 'string' &&
          /^max_tokens: \d+ > (\d+), which is the maximum allowed number of output tokens for /i.exec(message)
        if (match) {
          const limit = Number(match[1])
          if (limit > 1 && limit < retryContext.requestedMaxTokens) {
            retryContext.maxTokensOverride = limit
            maxAttempts++
            continue
          }
        }
      }

      if (retryContext.omitMcpSchema && error instanceof APIError && error.status === 400) {
        const body = error.error as { error?: { message?: unknown } } | undefined
        const message = body?.error?.message
        const field = typeof message === 'string' &&
          /^tools\.(\d+)\.input_schema(?:[.:]|$)/.exec(message)
        if (field && retryContext.omitMcpSchema(Number(field[1]))) {
          maxAttempts++
          continue
        }
      }

      if (
        retryContext.compactMcpSchemas && error instanceof APIError &&
        (error.status === 400 || error.status === 413) &&
        isPromptTooLongError(error) &&
        retryContext.compactMcpSchemas()
      ) {
        maxAttempts++
        continue
      }

      if (retryContext.rejectedBetaHeaders && retryContext.sentBetaHeaders &&
          error instanceof APIError && (error.status === 400 || error.status === 422 || error.status === 403)) {
        const body = error.error as { error?: { message?: unknown } } | undefined
        const message = body?.error?.message
        // The native field is emitted only with its beta. Removing the beta
        // on the next attempt leaves user-supplied extra body fields intact.
        if (typeof message === 'string' &&
            /^context_management:\s*Extra inputs are not permitted\b/i.test(message) &&
            retryContext.sentBetaHeaders.has(CONTEXT_MANAGEMENT_BETA_HEADER) &&
            !retryContext.rejectedBetaHeaders.has(CONTEXT_MANAGEMENT_BETA_HEADER)) {
          retryContext.rejectedBetaHeaders.add(CONTEXT_MANAGEMENT_BETA_HEADER)
          maxAttempts++
          continue
        }
        const match = error.status !== 403 && typeof message === 'string' &&
          /^Unsupported beta(?: header)?:\s*(.+)$/i.exec(message)
        const headers = match?.[1]
          ?.split(',')
          .map(header => header.trim())
          .filter(Boolean)
        if (headers?.length && headers.every(header =>
          retryContext.sentBetaHeaders!.has(header) &&
          !retryContext.rejectedBetaHeaders!.has(header))) {
          for (const header of headers) retryContext.rejectedBetaHeaders.add(header)
          maxAttempts++
          continue
        }
      }

      if (retryContext.rejectHelperFormat && error instanceof APIError && error.status === 400) {
        const body = error.error as { error?: { message?: unknown } } | undefined
        const message = body?.error?.message
        if (typeof message === 'string' &&
            /^output_config\.format: Extra inputs are not permitted\.?$/i.test(message)) {
          retryContext.rejectHelperFormat()
          retryContext.rejectHelperFormat = undefined
          maxAttempts++
          continue
        }
      }

      if (retryContext.effortParam && error instanceof APIError && error.status === 400) {
        const body = error.error as { error?: { message?: unknown } } | undefined
        const message = body?.error?.message
        if (typeof message === 'string' &&
            /^(?:This model does not support the effort parameter|output_config\.effort: Extra inputs are not permitted)\.?$/i.test(message)) {
          if (retryContext.effortParam.rejected) throw new CannotRetryError(error, retryContext)
          retryContext.effortParam.rejected = true
          maxAttempts++
          continue
        }
      }

      const effort = options.effortFallback
      if (effort && error instanceof APIError && error.status === 400) {
        const body = error.error as { error?: { message?: string } } | undefined
        if (body?.error?.message === 'Invalid effort level') {
          const levels = ['low', 'medium', 'high', 'max']
          const lower = levels[levels.indexOf(effort.level) - 1]
          if (!lower) throw new CannotRetryError(error, retryContext)
          effort.level = lower
          maxAttempts++
          continue
        }
      }

      // One immediate compatibility retry, only for an explicit rejection of
      // thinking. Keep ordinary error handling and retry budgets unchanged.
      const thinkingFallback = options.thinkingFallback
      if (thinkingFallback) {
        const rejectedBlock = rejectedThinkingBlock(error)
        if (rejectedBlock) {
          if (thinkingFallback.historyStripped ||
              !thinkingFallback.stripRejectedHistory?.(rejectedBlock)) {
            throw new CannotRetryError(error, retryContext)
          }
          thinkingFallback.historyStripped = true
          maxAttempts++
          continue
        }
        const mode = getThinkingFallbackMode(error)
        // Do not loop on the same incompatibility even if a proxy marks its
        // validation errors as retryable with x-should-retry.
        if (mode && thinkingFallback.mode) {
          if (thinkingFallback.cacheEntry) {
            await removeThinkingCache(thinkingFallback.cacheEntry)
          }
          thinkingFallback.pendingCacheWrite = false
          throw new CannotRetryError(error, retryContext)
        }
        if (
          mode &&
          (retryContext.thinkingConfig.type !== 'disabled' || mode === 'omit')
        ) {
          thinkingFallback.mode = mode
          thinkingFallback.pendingCacheWrite = true
          retryContext.thinkingConfig = { type: 'disabled' }
          retryContext.omitThinking = mode === 'omit'
          maxAttempts++
          logForDebugging(
            `API rejected thinking; retrying once with thinking ${mode === 'omit' ? 'omitted' : 'disabled'}`,
          )
          continue
        }
      }

      // A capacity refusal takes precedence over unattended retries and
      // the overloaded_error body, including a potential model fallback.
      if (
        error instanceof APIError &&
        (error.status === 429 || error.status === 529) &&
        error.headers?.get('x-should-retry') === 'false'
      ) {
        throw new CannotRetryError(error, retryContext)
      }

      // Non-foreground sources bail immediately on 529 — no retry amplification
      // during capacity cascades. User never sees these fail.
      if (is529Error(error) && !shouldRetry529(options.querySource)) {
        logEvent('tengu_api_529_background_dropped', {
          query_source:
            options.querySource as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        })
        throw new CannotRetryError(error, retryContext)
      }

      // Track consecutive 529 errors
      if (
        is529Error(error) &&
        // If FALLBACK_FOR_ALL_PRIMARY_MODELS is not set, fall through only if the primary model is a non-custom Opus model.
        // TODO: Revisit if the isNonCustomOpusModel check should still exist, or if isNonCustomOpusModel is a stale artifact of when Claude Code was hardcoded on Opus.
        (process.env.FALLBACK_FOR_ALL_PRIMARY_MODELS ||
          isNonCustomOpusModel(options.model))
      ) {
        consecutive529Errors++
        if (consecutive529Errors >= MAX_529_RETRIES) {
          // Check if fallback model is specified
          if (options.fallbackModel) {
            logEvent('tengu_api_opus_fallback_triggered', {
              original_model:
                options.model as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
              fallback_model:
                options.fallbackModel as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
              provider: getAPIProviderForAnalytics(),
            })

            // Throw special error to indicate fallback was triggered
            throw new FallbackTriggeredError(
              options.model,
              options.fallbackModel,
            )
          }

          if (!process.env.IS_SANDBOX && !persistentEnabled) {
            logEvent('tengu_api_custom_529_overloaded_error', {})
            throw new CannotRetryError(
              new Error(REPEATED_529_ERROR_MESSAGE),
              retryContext,
            )
          }
        }
      }

      // Only retry if the error indicates we should
      const persistent =
        persistentEnabled && isTransientCapacityError(error)
      // A failed apiKeyHelper supplies a single-space sentinel for both
      // credentials. Keep the script's stderr local, out of model history.
      if (
        error instanceof APIError && error.status === 401 &&
        client?.authToken === ' ' && client.apiKey === ' ' &&
        (attempt >= Math.min(maxAttempts, 3) ||
          error.headers?.get('x-should-retry') === 'false')
      ) {
        clearApiKeyHelperCache()
        const message = 'apiKeyHelper failed to return an API key. Check the script error in stderr.'
        throw new CannotRetryError(APIError.generate(
          401, { error: { type: 'authentication_error', message } }, message, error.headers,
        ), retryContext)
      }
      if (attempt >= maxAttempts && !persistent) {
        throw new CannotRetryError(error, retryContext)
      }

      // AWS/GCP errors aren't always APIError, but can be retried
      const handledCloudAuthError =
        handleAwsCredentialError(error) || handleGcpCredentialError(error)
      if (
        !handledCloudAuthError &&
        (!(error instanceof APIError) || !shouldRetry(error, persistentEnabled))
      ) {
        throw new CannotRetryError(error, retryContext)
      }

      // Handle max tokens context overflow errors by adjusting max_tokens for the next attempt
      // NOTE: With extended-context-window beta, this 400 error should not occur.
      // The API now returns 'model_context_window_exceeded' stop_reason instead.
      // Keeping for backward compatibility.
      if (error instanceof APIError) {
        const overflowData = parseMaxTokensContextOverflowError(error)
        if (overflowData) {
          const { inputTokens, contextLimit } = overflowData

          const safetyBuffer = 1000
          const availableContext = Math.max(
            0,
            contextLimit - inputTokens - safetyBuffer,
          )
          if (availableContext < FLOOR_OUTPUT_TOKENS) {
            logError(
              new Error(
                `availableContext ${availableContext} is less than FLOOR_OUTPUT_TOKENS ${FLOOR_OUTPUT_TOKENS}`,
              ),
            )
            throw error
          }
          // Ensure we have enough tokens for thinking + at least 1 output token
          const minRequired =
            (retryContext.thinkingConfig.type === 'enabled'
              ? retryContext.thinkingConfig.budgetTokens
              : 0) + 1
          const adjustedMaxTokens = Math.max(
            FLOOR_OUTPUT_TOKENS,
            availableContext,
            minRequired,
          )
          retryContext.maxTokensOverride = adjustedMaxTokens

          logEvent('tengu_max_tokens_context_overflow_adjustment', {
            inputTokens,
            contextLimit,
            adjustedMaxTokens,
            attempt,
          })

          continue
        }
      }

      // For other errors, proceed with normal retry logic
      // Get retry-after header if available
      const retryAfter = getRetryAfter(error)
      let delayMs: number
      if (persistent && error instanceof APIError && error.status === 429) {
        persistentAttempt++
        // Window-based limits (e.g. 5hr Max/Pro) include a reset timestamp.
        // Wait until reset rather than polling every 5 min uselessly.
        const resetDelay = getRateLimitResetDelayMs(error)
        delayMs = Math.max(resetDelay ?? 0, getRetryDelay(persistentAttempt, retryAfter, PERSISTENT_MAX_BACKOFF_MS))
      } else if (persistent) {
        persistentAttempt++
        // Honor Retry-After. If it exceeds our remaining allowance, stop
        // instead of shortening it and retrying before the server permits.
        delayMs = getRetryDelay(persistentAttempt, retryAfter, PERSISTENT_MAX_BACKOFF_MS)
      } else {
        delayMs = getRetryDelay(attempt, retryAfter)
      }

      // The shared budget counts every attempt, including earlier recovery
      // loops; the persistent loop counter alone cannot report that total.
      const reportedAttempt = budget.snapshot().attempts
      try { budget.checkWait(delayMs, error) }
      catch (limit) { throw new CannotRetryError(limit, retryContext) }
      logEvent('tengu_api_retry', {
        attempt: reportedAttempt,
        delayMs: delayMs,
        error: (error as APIError)
          .message as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        status: (error as APIError).status,
        provider: getAPIProviderForAnalytics(),
      })

      if (persistent) {
        if (delayMs > 60_000) {
          logEvent('tengu_api_persistent_retry_wait', {
            status: (error as APIError).status,
            delayMs,
            attempt: reportedAttempt,
            provider: getAPIProviderForAnalytics(),
          })
        }
        // Chunk long sleeps so the host sees periodic stdout activity and
        // does not mark the session idle. Each yield surfaces as
        // {type:'system', subtype:'api_retry'} on stdout via QueryEngine.
        let remaining = delayMs
        while (remaining > 0) {
          if (options.signal?.aborted) throw new APIUserAbortError()
          try { budget.checkWait(remaining, error) }
          catch (limit) { throw new CannotRetryError(limit, retryContext) }
          if (error instanceof APIError) {
            yield createSystemAPIErrorMessage(
              error,
              remaining,
              reportedAttempt,
              budget.maxAttempts - 1,
              budget.snapshot(),
            )
          }
          const chunk = Math.min(remaining, HEARTBEAT_INTERVAL_MS)
          const started = budget.now()
          try { await sleep(chunk, options.signal, { abortError }) }
          finally { budget.recordWait(started) }
          remaining -= chunk
        }
        // Clamp so the for-loop never terminates. Backoff uses the separate
        // persistentAttempt counter which keeps growing to the 5-min cap.
        if (attempt >= maxRetries) attempt = maxRetries
      } else {
        if (error instanceof APIError) {
          yield createSystemAPIErrorMessage(error, delayMs, reportedAttempt, Math.min(maxRetries, budget.maxAttempts - 1), budget.snapshot())
        }
        const started = budget.now()
        try { await sleep(delayMs, options.signal, { abortError }) }
        finally { budget.recordWait(started) }
      }
    }
  }

  throw new CannotRetryError(lastError, retryContext)
}

function getRetryAfter(error: unknown): string | null {
  return (
    ((error as { headers?: { 'retry-after'?: string } }).headers?.[
      'retry-after'
    ] ||
      // eslint-disable-next-line eslint-plugin-n/no-unsupported-features/node-builtins
      ((error as APIError).headers as Headers)?.get?.('retry-after')) ??
    null
  )
}

export function getRetryDelay(
  attempt: number,
  retryAfterHeader?: string | null,
  maxDelayMs = 32000,
  random = Math.random,
): number {
  const baseDelay = Math.min(
    BASE_DELAY_MS * Math.pow(2, attempt - 1),
    maxDelayMs,
  )
  const jitter = (ms: number) => Math.round(ms * (1 + random() * 0.25))
  const backoff = jitter(baseDelay)
  // A gateway's Retry-After is a lower bound, even when it is zero.
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader)
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.max(backoff, jitter(seconds * 1000))
    }
    const date = /[a-z]/i.test(retryAfterHeader) ? Date.parse(retryAfterHeader) : NaN
    if (Number.isFinite(date)) return Math.max(backoff, date - Date.now())
  }
  return backoff
}

export function parseMaxTokensContextOverflowError(error: APIError):
  | {
      inputTokens: number
      maxTokens: number
      contextLimit: number
    }
  | undefined {
  if (error.status !== 400 || !error.message) {
    return undefined
  }

  if (
    !error.message.includes(
      'input length and `max_tokens` exceed context limit',
    )
  ) {
    return undefined
  }

  // Example format: "input length and `max_tokens` exceed context limit: 188059 + 20000 > 200000"
  const regex =
    /input length and `max_tokens` exceed context limit: (\d+) \+ (\d+) > (\d+)/
  const match = error.message.match(regex)

  if (!match || match.length !== 4) {
    return undefined
  }

  if (!match[1] || !match[2] || !match[3]) {
    logError(
      new Error(
        'Unable to parse max_tokens from max_tokens exceed context limit error message',
      ),
    )
    return undefined
  }
  const inputTokens = parseInt(match[1], 10)
  const maxTokens = parseInt(match[2], 10)
  const contextLimit = parseInt(match[3], 10)

  if (isNaN(inputTokens) || isNaN(maxTokens) || isNaN(contextLimit)) {
    return undefined
  }

  return { inputTokens, maxTokens, contextLimit }
}

export function is529Error(error: unknown): boolean {
  if (!(error instanceof APIError)) {
    return false
  }

  // Check for 529 status code or overloaded error in message
  return (
    error.status === 529 ||
    // See below: the SDK sometimes fails to properly pass the 529 status code during streaming
    (error.message?.includes('"type":"overloaded_error"') ?? false)
  )
}

function isBedrockAuthError(error: unknown): boolean {
  if (isEnvTruthy(process.env.CLAUDE_CODE_USE_BEDROCK)) {
    // AWS libs reject without an API call if .aws holds a past Expiration value
    // otherwise, API calls that receive expired tokens give generic 403
    // "The security token included in the request is invalid"
    if (
      isAwsCredentialsProviderError(error) ||
      (error instanceof APIError && error.status === 403)
    ) {
      return true
    }
  }
  return false
}

/**
 * Clear AWS auth caches if appropriate.
 * @returns true if action was taken.
 */
function handleAwsCredentialError(error: unknown): boolean {
  if (isBedrockAuthError(error)) {
    clearAwsCredentialsCache()
    return true
  }
  return false
}

// google-auth-library throws plain Error (no typed name like AWS's
// CredentialsProviderError). Match common SDK-level credential-failure messages.
function isGoogleAuthLibraryCredentialError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const msg = error.message
  return (
    msg.includes('Could not load the default credentials') ||
    msg.includes('Could not refresh access token') ||
    msg.includes('invalid_grant')
  )
}

function isVertexAuthError(error: unknown): boolean {
  if (isEnvTruthy(process.env.CLAUDE_CODE_USE_VERTEX)) {
    // SDK-level: google-auth-library fails in prepareOptions() before the HTTP call
    if (isGoogleAuthLibraryCredentialError(error)) {
      return true
    }
    // Server-side: Vertex returns 401 for expired/invalid tokens
    if (error instanceof APIError && error.status === 401) {
      return true
    }
  }
  return false
}

/**
 * Clear GCP auth caches if appropriate.
 * @returns true if action was taken.
 */
function handleGcpCredentialError(error: unknown): boolean {
  if (isVertexAuthError(error)) {
    clearGcpCredentialsCache()
    return true
  }
  return false
}

function shouldRetry(error: APIError, persistent = isPersistentRetryEnabled()): boolean {
  // Explicit capacity refusals have already been handled by withRetry.
  if (persistent && isTransientCapacityError(error)) {
    return true
  }

  // Check for overloaded errors first by examining the message content
  // The SDK sometimes fails to properly pass the 529 status code during streaming,
  // so we need to check the error message directly
  if (error.message?.includes('"type":"overloaded_error"')) {
    return true
  }

  // Check for max tokens context overflow errors that we can handle
  if (parseMaxTokensContextOverflowError(error)) {
    return true
  }

  // Note this is not a standard header.
  const shouldRetryHeader = error.headers?.get('x-should-retry')

  // If the server explicitly says whether or not to retry, obey.
  if (shouldRetryHeader === 'true') {
    return true
  }

  if (shouldRetryHeader === 'false') {
    return false
  }

  if (error instanceof APIConnectionError) {
    // This is a local request-construction/dispatcher error, not a transient
    // network failure. Retrying only leaves the UI spinning through the full
    // exponential-backoff window before surfacing the same error.
    if (extractConnectionErrorDetails(error)?.code === 'UND_ERR_INVALID_ARG') {
      return false
    }
    return true
  }

  if (!error.status) return false

  // Retry on request timeouts.
  if (error.status === 408) return true

  // Retry on lock timeouts.
  if (error.status === 409) return true

  if (error.status === 429) {
    return true
  }

  // Clear API key cache on 401 and allow retry.
  if (error.status === 401) {
    clearApiKeyHelperCache()
    return true
  }

  // Retry internal errors.
  if (error.status && error.status >= 500) return true

  return false
}

export function getDefaultMaxRetries(): number {
  if (process.env.CLAUDE_CODE_MAX_RETRIES) {
    const configured = Number(process.env.CLAUDE_CODE_MAX_RETRIES)
    if (Number.isSafeInteger(configured) && configured >= 0) return configured
  }
  return DEFAULT_MAX_RETRIES
}
function getMaxRetries(options: RetryOptions): number {
  const count = options.maxRetries ?? getDefaultMaxRetries()
  return Number.isSafeInteger(count) && count >= 0 ? count : DEFAULT_MAX_RETRIES
}

function getRateLimitResetDelayMs(error: APIError): number | null {
  const resetHeader = error.headers?.get?.('anthropic-ratelimit-unified-reset')
  if (!resetHeader) return null
  const resetUnixSec = Number(resetHeader)
  if (!Number.isFinite(resetUnixSec)) return null
  const delayMs = resetUnixSec * 1000 - Date.now()
  if (delayMs <= 0) return null
  return delayMs
}
