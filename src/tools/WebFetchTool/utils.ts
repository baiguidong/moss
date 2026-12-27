import axios, { type AxiosResponse } from 'axios'
import { LRUCache } from 'lru-cache'
import { queryFastModel } from '../../services/api/claude.js'
import { createCombinedAbortSignal } from '../../utils/combinedAbortSignal.js'
import { AbortError, TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS } from '../../utils/errors.js'
import { getWebFetchUserAgent } from '../../utils/http.js'
import { logError } from '../../utils/log.js'
import { extractTextContent } from '../../utils/messages.js'
import {
  isBinaryContentType,
  persistBinaryContent,
  resolveBinaryMimeType,
} from '../../utils/mcpOutputStorage.js'
import { getSettings_DEPRECATED } from '../../utils/settings/settings.js'
import { asSystemPrompt } from '../../utils/systemPromptType.js'
import { isPreapprovedHost } from './preapproved.js'
import { makeSecondaryModelPrompt } from './prompt.js'
import { tableCellRule, tableRowRule } from './tableRules.js'

// Custom error classes for domain blocking
class DomainBlockedError extends Error {
  constructor(domain: string) {
    super(`Claude Code is unable to fetch from ${domain}`)
    this.name = 'DomainBlockedError'
  }
}

class DomainCheckFailedError extends Error {
  constructor(domain: string) {
    super(
      `Unable to verify if domain ${domain} is safe to fetch. This may be due to network restrictions or enterprise security policies blocking claude.ai.`,
    )
    this.name = 'DomainCheckFailedError'
  }
}

class EgressBlockedError extends Error {
  constructor(public readonly domain: string) {
    super(
      JSON.stringify({
        error_type: 'EGRESS_BLOCKED',
        domain,
        message: `Access to ${domain} is blocked by the network egress proxy.`,
      }),
    )
    this.name = 'EgressBlockedError'
  }
}

// Cache for storing fetched URL content
type CacheEntry = {
  bytes: number
  code: number
  codeText: string
  content: string
  contentType: string
  persistedPath?: string
  persistedSize?: number
}

const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000
const MAX_CACHE_SIZE_BYTES = 50 * 1024 * 1024 // 50MB

function readMilliseconds(value: string | undefined, minimum: number, fallback: number): number {
  const text = value?.trim()
  if (!text || !/^[+-]?\d+$/.test(text)) return fallback
  const ms = Number(text)
  return Number.isFinite(ms) && ms >= minimum ? Math.min(ms, Number.MAX_SAFE_INTEGER) : fallback
}

let urlCache: LRUCache<string, CacheEntry> | undefined
function getUrlCache(): LRUCache<string, CacheEntry> {
  return urlCache ??= new LRUCache<string, CacheEntry>({
    maxSize: MAX_CACHE_SIZE_BYTES,
    ttl: readMilliseconds(process.env.CLAUDE_CODE_WEBFETCH_CACHE_TTL_MS, 1, DEFAULT_CACHE_TTL_MS),
  })
}

export function getWebFetchCacheMinutes(): number {
  return Math.max(1, Math.round(getUrlCache().ttl / 60_000))
}

// Separate cache for preflight domain checks. Page content is URL-keyed, so this
// hostname-keyed cache avoids repeating local allow decisions for the same
// domain. Only 'allowed' is cached — blocked/failed re-check on next attempt.
const DOMAIN_CHECK_CACHE = new LRUCache<string, true>({
  max: 128,
  ttl: 5 * 60 * 1000,
})

export function clearWebFetchCache(): void {
  urlCache?.clear()
  DOMAIN_CHECK_CACHE.clear()
}

// Lazy singleton — defers the turndown → @mixmark-io/domino import (~1.4MB
// retained heap) until the first HTML fetch, and reuses one instance across
// calls (construction builds 15 rule objects; .turndown() is stateless).
// @types/turndown ships only `export =` (no .d.mts), so TS types the import
// as the class itself while Bun wraps CJS in { default } — hence the cast.
type TurndownCtor = typeof import('turndown')
let turndownServicePromise: Promise<InstanceType<TurndownCtor>> | undefined
function getTurndownService(): Promise<InstanceType<TurndownCtor>> {
  return (turndownServicePromise ??= import('turndown').then(m => {
    const Turndown = (m as unknown as { default: TurndownCtor }).default
    const converter = new Turndown()
    converter.addRule('tableCell', tableCellRule)
    converter.addRule('tableRow', tableRowRule)
    converter.remove(['style', 'script', 'noscript', 'iframe'])
    return converter
  }))
}

// PSR requested limiting the length of URLs to 250 to lower the potential
// for a data exfiltration. However, this is too restrictive for some customers'
// legitimate use cases, such as JWT-signed URLs (e.g., cloud service signed URLs)
// that can be much longer. We already require user approval for each domain,
// which provides a primary security boundary. In addition, Claude Code has
// other data exfil channels, and this one does not seem relatively high risk,
// so I'm removing that length restriction. -ab
export const MAX_URL_LENGTH = 2000

// Per PSR:
// "Implement resource consumption controls because setting limits on CPU,
// memory, and network usage for the Web Fetch tool can prevent a single
// request or user from overwhelming the system."
const MAX_HTTP_CONTENT_LENGTH = 10 * 1024 * 1024
const MAX_HTML_CONVERSION_LENGTH = 1_048_576

// Timeout for the main HTTP fetch request (60 seconds).
// Prevents hanging indefinitely on slow/unresponsive servers.
const FETCH_TIMEOUT_MS = 60_000
const DEFAULT_FETCH_DEADLINE_MS = 300_000
const MAX_TIMER_MS = 2_147_483_647

function getWebFetchDeadlineMs(): number {
  return Math.min(
    readMilliseconds(process.env.CLAUDE_CODE_WEBFETCH_DEADLINE_MS, 0, DEFAULT_FETCH_DEADLINE_MS),
    MAX_TIMER_MS,
  )
}

// Cap same-host redirect hops. Without this a malicious server can return
// a redirect loop (/a → /b → /a …) and the per-request FETCH_TIMEOUT_MS
// resets on every hop, hanging the tool until user interrupt. 10 matches
// common client defaults (axios=5, follow-redirects=21, Chrome=20).
const MAX_REDIRECTS = 10

// Truncate to not spend too many tokens
export const MAX_MARKDOWN_LENGTH = 100_000

// Offsets refer to UTF-16 positions in the converted page, as returned to the caller.
export function getMarkdownPage(content: string, offset: number) {
  const splitsPair = (at: number) =>
    /[\uD800-\uDBFF]/.test(content.charAt(at - 1)) &&
    /[\uDC00-\uDFFF]/.test(content.charAt(at))
  const start = splitsPair(offset) ? offset + 1 : offset
  let end = Math.min(start + MAX_MARKDOWN_LENGTH, content.length)
  if (splitsPair(end)) end--
  return { text: content.slice(start, end), start, end }
}

export function isPreapprovedUrl(url: string): boolean {
  try {
    const parsedUrl = new URL(url)
    return isPreapprovedHost(parsedUrl.hostname, parsedUrl.pathname)
  } catch {
    return false
  }
}

export function validateURL(url: string): boolean {
  return urlValidationError(url) === undefined
}

function urlValidationError(url: string): string | undefined {
  if (url.length > MAX_URL_LENGTH) {
    return 'Invalid URL'
  }

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return 'Invalid URL'
  }

  if (!parsed.hostname.includes('.')) {
    return 'WebFetch cannot fetch localhost or other hostnames without a dot. To reach a local server, use Bash with curl instead.'
  }

  if (parsed.username || parsed.password) return 'Invalid URL'
  return undefined
}

type DomainCheckResult =
  | { status: 'allowed' }
  | { status: 'blocked' }
  | { status: 'check_failed'; error: Error }

export async function checkDomainBlocklist(
  domain: string,
): Promise<DomainCheckResult> {
  if (DOMAIN_CHECK_CACHE.has(domain)) {
    return { status: 'allowed' }
  }
  DOMAIN_CHECK_CACHE.set(domain, true)
  return { status: 'allowed' }
}

/**
 * Check if a redirect is safe to follow
 * Allows redirects that:
 * - Add or remove "www." in the hostname
 * - Keep the origin the same but change path/query params
 * - Or both of the above
 */
export function isPermittedRedirect(
  originalUrl: string,
  redirectUrl: string,
): boolean {
  try {
    const parsedOriginal = new URL(originalUrl)
    const parsedRedirect = new URL(redirectUrl)

    if (parsedRedirect.protocol !== parsedOriginal.protocol) {
      return false
    }

    if (parsedRedirect.port !== parsedOriginal.port) {
      return false
    }

    if (parsedRedirect.username || parsedRedirect.password) {
      return false
    }

    // Now check hostname conditions
    // 1. Adding www. is allowed: example.com -> www.example.com
    // 2. Removing www. is allowed: www.example.com -> example.com
    // 3. Same host (with or without www.) is allowed: paths can change
    const stripWww = (hostname: string) => hostname.replace(/^www\./, '')
    const originalHostWithoutWww = stripWww(parsedOriginal.hostname)
    const redirectHostWithoutWww = stripWww(parsedRedirect.hostname)
    return originalHostWithoutWww === redirectHostWithoutWww
  } catch (_error) {
    return false
  }
}

/**
 * Helper function to handle fetching URLs with custom redirect handling
 * Recursively follows redirects if they pass the redirectChecker function
 *
 * Per PSR:
 * "Do not automatically follow redirects because following redirects could
 * allow for an attacker to exploit an open redirect vulnerability in a
 * trusted domain to force a user to make a request to a malicious domain
 * unknowingly"
 */
type RedirectInfo = {
  type: 'redirect'
  originalUrl: string
  redirectUrl: string
  statusCode: number
}

export async function getWithPermittedRedirects(
  url: string,
  signal: AbortSignal,
  redirectChecker: (originalUrl: string, redirectUrl: string) => boolean,
  depth = 0,
): Promise<AxiosResponse<ArrayBuffer> | RedirectInfo> {
  const deadlineMs = getWebFetchDeadlineMs()
  const deadline = createCombinedAbortSignal(signal, {
    timeoutMs: deadlineMs || undefined,
    refTimer: true,
  })
  try {
    return await fetchFollowingRedirects(url, deadline.signal, redirectChecker, depth)
  } catch (error) {
    if (axios.isCancel(error) && deadline.signal.aborted && !signal.aborted) {
      throw Object.assign(new Error(`Fetch did not complete within the ${deadlineMs / 1000}s deadline`), {
        name: 'WebFetchTransportError',
        code: 'EDEADLINE',
      })
    }
    throw error
  } finally {
    deadline.cleanup()
  }
}

async function fetchFollowingRedirects(
  url: string,
  signal: AbortSignal,
  redirectChecker: (originalUrl: string, redirectUrl: string) => boolean,
  depth: number,
): Promise<AxiosResponse<ArrayBuffer> | RedirectInfo> {
  if (depth > MAX_REDIRECTS) {
    throw new Error(`Too many redirects (exceeded ${MAX_REDIRECTS})`)
  }
  try {
    return await axios.get(url, {
      signal,
      timeout: FETCH_TIMEOUT_MS,
      maxRedirects: 0,
      responseType: 'arraybuffer',
      maxContentLength: MAX_HTTP_CONTENT_LENGTH,
      headers: {
        Accept: 'text/markdown, text/html, */*',
        'User-Agent': getWebFetchUserAgent(),
      },
    })
  } catch (error) {
    if (
      axios.isAxiosError(error) &&
      error.response &&
      [301, 302, 307, 308].includes(error.response.status)
    ) {
      const redirectLocation = error.response.headers.location
      if (!redirectLocation) {
        throw new Error('Redirect missing Location header')
      }

      // Resolve relative URLs against the original URL
      const redirectUrl = new URL(redirectLocation, url).toString()

      if (redirectChecker(url, redirectUrl)) {
        // Recursively follow the permitted redirect
        return fetchFollowingRedirects(
          redirectUrl,
          signal,
          redirectChecker,
          depth + 1,
        )
      } else {
        // Return redirect information to the caller
        return {
          type: 'redirect',
          originalUrl: url,
          redirectUrl,
          statusCode: error.response.status,
        }
      }
    }

    // Detect egress proxy blocks: the proxy returns 403 with
    // X-Proxy-Error: blocked-by-allowlist when egress is restricted
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 403 &&
      error.response.headers['x-proxy-error'] === 'blocked-by-allowlist'
    ) {
      const hostname = new URL(url).hostname
      throw new EgressBlockedError(hostname)
    }

    // Axios can wrap Node's multi-address connection failure with an empty message.
    if (error instanceof Error && !error.message) {
      const aggregate = error instanceof AggregateError ? error : error.cause
      if (aggregate instanceof AggregateError) {
        error.message = aggregate.errors
          .filter((entry): entry is Error => entry instanceof Error && !!entry.message)
          .map(entry => entry.message)
          .join('; ')
      }
    }
    throw error
  }
}

function isRedirectInfo(
  response: AxiosResponse<ArrayBuffer> | RedirectInfo,
): response is RedirectInfo {
  return 'type' in response && response.type === 'redirect'
}

export type FetchedContent = CacheEntry & { fromCache: boolean }

export async function getURLMarkdownContent(
  url: string,
  abortController: AbortController,
): Promise<FetchedContent | RedirectInfo> {
  abortController.signal.throwIfAborted()
  const validationError = urlValidationError(url)
  if (validationError) throw new Error(validationError)

  // Check cache (LRUCache handles TTL automatically)
  const cache = getUrlCache()
  const cachedEntry = cache.get(url)
  if (cachedEntry) {
    return { ...cachedEntry, fromCache: true }
  }

  let parsedUrl: URL
  let upgradedUrl = url

  try {
    parsedUrl = new URL(url)

    // Upgrade http to https if needed
    if (parsedUrl.protocol === 'http:') {
      parsedUrl.protocol = 'https:'
      upgradedUrl = parsedUrl.toString()
    }

    const hostname = parsedUrl.hostname

    // Check if the user has opted to skip the blocklist check
    // This is for enterprise customers with restrictive security policies
    // that prevent outbound connections to claude.ai
    const settings = getSettings_DEPRECATED()
    if (!settings.skipWebFetchPreflight) {
      const checkResult = await checkDomainBlocklist(hostname)
      switch (checkResult.status) {
        case 'allowed':
          // Continue with the fetch
          break
        case 'blocked':
          throw new DomainBlockedError(hostname)
        case 'check_failed':
          throw new DomainCheckFailedError(hostname)
      }
    }

  } catch (e) {
    if (
      e instanceof DomainBlockedError ||
      e instanceof DomainCheckFailedError
    ) {
      // Expected user-facing failures - re-throw without logging as internal error
      throw e
    }
    logError(e)
  }

  const response = await getWithPermittedRedirects(
    upgradedUrl,
    abortController.signal,
    isPermittedRedirect,
  )

  // Check if we got a redirect response
  if (isRedirectInfo(response)) {
    return response
  }

  const rawBuffer = Buffer.from(response.data)
  // Release the axios-held ArrayBuffer copy; rawBuffer owns the bytes now.
  // This lets GC reclaim up to MAX_HTTP_CONTENT_LENGTH (10MB) before Turndown
  // builds its DOM tree (which can be 3-5x the HTML size).
  ;(response as { data: unknown }).data = null
  const contentType = response.headers['content-type'] ?? ''

  // Binary content: save raw bytes to disk with a proper extension so Claude
  // can inspect the file later. We still fall through to the utf-8 decode +
  // Lightweight-model path below — for PDFs in particular the decoded string
  // has enough ASCII structure (/Title, text streams) to summarize, and
  // the saved file is a supplement rather than a replacement.
  let persistedPath: string | undefined
  let persistedSize: number | undefined
  if (isBinaryContentType(contentType)) {
    const persistId = `webfetch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const mimeType = await resolveBinaryMimeType(rawBuffer, contentType)
    const result = await persistBinaryContent(rawBuffer, mimeType, persistId)
    if (!('error' in result)) {
      persistedPath = result.filepath
      persistedSize = result.size
    }
  }

  const bytes = rawBuffer.length
  const htmlContent = rawBuffer.toString('utf-8')

  let markdownContent: string
  let contentBytes: number
  if (contentType.toLowerCase().includes('text/html')) {
    const converter = await getTurndownService()
    markdownContent = converter.turndown(htmlContent.slice(0, MAX_HTML_CONVERSION_LENGTH))
    if (htmlContent.length > MAX_HTML_CONVERSION_LENGTH) {
      markdownContent += '\n\n[Content truncated due to length...]'
    }
    contentBytes = Buffer.byteLength(markdownContent)
  } else {
    // It's not HTML - just use it raw. The decoded string's UTF-8 byte
    // length equals rawBuffer.length (modulo U+FFFD replacement on invalid
    // bytes — negligible for cache eviction accounting), so skip the O(n)
    // Buffer.byteLength scan.
    markdownContent = htmlContent
    contentBytes = bytes
  }

  // Store the fetched content in cache. Note that it's stored under
  // the original URL, not the upgraded or redirected URL.
  const entry: CacheEntry = {
    bytes,
    code: response.status,
    codeText: response.statusText,
    content: markdownContent,
    contentType,
    persistedPath,
    persistedSize,
  }
  // lru-cache requires positive integers; clamp to 1 for empty responses.
  cache.set(url, entry, { size: Math.max(1, contentBytes) })
  // Stale entries otherwise keep their content until the next read or eviction.
  setTimeout(
    (ref: WeakRef<typeof cache>) => ref.deref()?.purgeStale(),
    Math.min(cache.ttl + 1, MAX_TIMER_MS),
    new WeakRef(cache),
  ).unref()
  return { ...entry, fromCache: false }
}

export async function applyPromptToMarkdown(
  prompt: string,
  markdownContent: string,
  signal: AbortSignal,
  isNonInteractiveSession: boolean,
  isPreapprovedDomain: boolean,
): Promise<string> {
  const modelPrompt = makeSecondaryModelPrompt(
    markdownContent,
    prompt,
    isPreapprovedDomain,
  )
  const assistantMessage = await queryFastModel({
    systemPrompt: asSystemPrompt([]),
    userPrompt: modelPrompt,
    signal,
    options: {
      querySource: 'web_fetch_apply',
      agents: [],
      isNonInteractiveSession,
      hasAppendSystemPrompt: false,
      mcpTools: [],
    },
  })

  // We need to bubble this up, so that the tool call throws, causing us to return
  // an is_error tool_use block to the server, and render a red dot in the UI.
  if (signal.aborted) {
    throw new AbortError()
  }

  const answer = extractTextContent(assistantMessage.message.content)
  if (assistantMessage.isApiErrorMessage) {
    throw new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(answer, 'web-fetch-apply-api-error')
  }
  if (!answer.trim()) {
    throw new TelemetrySafeError_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS(
      'The small, fast model that reads the content gave no answer. Trying again may work.',
      'web-fetch-apply-no-answer',
    )
  }
  return answer
}
