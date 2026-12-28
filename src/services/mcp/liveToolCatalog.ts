import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { ListToolsResultSchema, type ListToolsResult } from '@modelcontextprotocol/sdk/types.js'

const retryDelays = [250, 500, 1000]

function canRetryDiscovery(error: unknown): boolean {
  if (error instanceof UnauthorizedError) return false
  if (!(error instanceof Error)) return false
  if (error.name === 'AbortError' || error.name === 'TimeoutError') return false
  const code = 'code' in error ? error.code : undefined
  if (typeof code === 'number' && [-32600, -32601, -32602, -32001].includes(code)) return false
  const status = 'status' in error ? error.status : code
  return !(typeof status === 'number' && status >= 400 && status < 500)
}

export const catalogRevision = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export type CatalogState = { revision?: string; checkedAt?: number; stale: boolean; error?: string }

/** One instance per transport. A partial page never replaces the last complete snapshot. */
export class LiveToolCatalog {
  snapshot?: { result: ListToolsResult; revision: string; checkedAt: number }
  private pending?: Promise<ListToolsResult>
  private error?: string
  private generation = 0
  constructor(private options: {
    page(cursor: string | undefined, signal: AbortSignal): Promise<unknown>
    signal?: AbortSignal
    assertOpen?: () => void
    committed?: (result: ListToolsResult, state: CatalogState) => void
    failed?: (state: CatalogState) => void
    timeoutMs?: number
  }) {}

  state(): CatalogState {
    return { revision: this.snapshot?.revision, checkedAt: this.snapshot?.checkedAt,
      stale: Boolean(this.error), ...(this.error ? { error: this.error } : {}) }
  }

  refresh(options: { invalidated?: boolean } = {}): Promise<ListToolsResult> {
    if (options.invalidated) this.generation++
    if (this.pending) return this.pending
    const operation = this.read()
    this.pending = operation
    void operation.finally(() => { if (this.pending === operation) this.pending = undefined }).catch(() => {})
    return operation
  }

  private async read(): Promise<ListToolsResult> {
    // Keep the deadline live even when a pending transport has no active handles.
    const deadline = new AbortController()
    const timer = setTimeout(() => {
      deadline.abort(new DOMException('MCP tool discovery timed out', 'TimeoutError'))
    }, this.options.timeoutMs ?? 20_000)
    const signal = this.options.signal ? AbortSignal.any([this.options.signal, deadline.signal]) : deadline.signal
    try {
      let pages = 0, retries = 0
      walk: for (;;) {
        const generation = this.generation
        const tools: ListToolsResult['tools'] = [], cursors = new Set<string>(), names = new Set<string>()
        let cursor: string | undefined, bytes = 0
        for (;;) {
          signal.throwIfAborted(); this.options.assertOpen?.()
          if (pages++ >= 100) throw new Error('MCP tool catalog exceeded 100 pages')
          let result: ListToolsResult
          try {
            result = ListToolsResultSchema.parse(await this.options.page(cursor, signal))
          } catch (error) {
            signal.throwIfAborted()
            this.options.assertOpen?.()
            const wait = retryDelays[retries]
            if (wait === undefined || !canRetryDiscovery(error)) throw error
            retries++
            await delay(wait, undefined, { signal })
            // Cursors can expire. Restart without publishing any partial pages.
            continue walk
          }
          // A notification during pagination invalidates the entire candidate.
          // Retry within the same deadline/page budget and keep the old snapshot.
          if (generation !== this.generation) break
          bytes += Buffer.byteLength(JSON.stringify(result))
          if (bytes > 8 * 1024 * 1024 || tools.length + result.tools.length > 10_000) throw new Error('MCP tool catalog exceeded its size limit')
          for (const tool of result.tools) {
            if (names.has(tool.name)) throw new Error(`Duplicate MCP tool name: ${tool.name}`)
            names.add(tool.name); tools.push(tool)
          }
          cursor = result.nextCursor
          if (cursor === undefined || cursors.has(cursor)) break
          cursors.add(cursor)
        }
        signal.throwIfAborted(); this.options.assertOpen?.()
        if (generation !== this.generation) continue
        const result = { tools }, revision = catalogRevision(result)
        this.snapshot = { result, revision, checkedAt: Date.now() }; this.error = undefined
        this.options.committed?.(result, this.state())
        return result
      }
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error)
      this.options.failed?.(this.state())
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
}
