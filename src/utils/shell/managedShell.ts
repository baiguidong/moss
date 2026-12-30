import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { open, readFile, realpath } from 'node:fs/promises'
import { StringDecoder } from 'node:string_decoder'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { createHostdTransport } from '../../../shared/hostd-transport.mjs'
import { getSessionId } from '../../bootstrap/state.js'
import { getSessionRuntimeContext, getTaskScopeContext } from '../sessionIdContext.js'
import { MAX_TASK_OUTPUT_BYTES } from '../task/diskOutput.js'

export type ShellStatus = 'starting' | 'running' | 'stopping' | 'unknown' | 'stop_failed' | 'completed' | 'failed' | 'stopped'

export type ShellRecord = {
  id: string
  requestId: string
  sessionId: string
  agentId: string
  instanceId: string
  version: number
  description: string
  isBackgrounded: boolean
  monitor?: boolean
  outputPath: string
  status: ShellStatus
  startTime: number
  updatedAt: number
  endTime?: number
  exitCode?: number
  signal?: string
  error?: string
  confirmed: boolean
  orphaned?: boolean
  stopReason?: string
}

export type ShellSnapshot = {
  instanceId: string
  version: number
  tasks: ShellRecord[]
  more: boolean
}

export type ShellTransport = (
  sessionId: string, operation: 'start' | 'background' | 'stop' | 'get' | 'list',
  body: Record<string, unknown>, signal?: AbortSignal
) => Promise<unknown>

export type ShellOwner = { agentId?: string; toolUseId?: string }

let cliTransport: ShellTransport | null | undefined

function getCliTransport(): ShellTransport | undefined {
  if (cliTransport !== undefined) return cliTransport ?? undefined
  const dir = dirname(fileURLToPath(import.meta.url))
  const name = process.platform === 'win32' ? 'moss-hostd.exe' : 'moss-hostd'
  const executable = [join(dir, name), join(dir, '..', 'hostd', name)].find(file => existsSync(file))
  cliTransport = executable ? createHostdTransport({
    executable, home: process.env.MOSS_HOME || join(homedir(), '.moss'),
  }).shells : null
  return cliTransport ?? undefined
}

export function currentShellHost() {
  const runtime = getSessionRuntimeContext()
  const send = runtime?.shellTransport ?? getCliTransport()
  if (!send) return undefined
  const session = runtime?.shellSessionId || getTaskScopeContext()?.sessionId || getSessionId()
  return {
    session,
    async request<T>(operation: Parameters<ShellTransport>[1], body: Record<string, unknown>): Promise<T | null> {
      return await send(session, operation, body) as T | null
    },
  }
}

export type ShellHost = NonNullable<ReturnType<typeof currentShellHost>>

export function shellTarget(row: ShellRecord) {
  return { id: row.id, instanceId: row.instanceId, agentId: row.agentId }
}

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export async function shellIdentity(command: string, cwd: string, binary: string, env: NodeJS.ProcessEnv) {
  const canonical = async (dir: string) => {
    const path = await realpath(dir).catch(() => resolve(dir))
    return process.platform === 'win32' ? path.toLowerCase() : path
  }
  const normalized = command.trim()
  const directory = await canonical(cwd)
  const platform = env.npm_config_platform || process.platform
  const arch = env.npm_config_arch || process.arch
  const fingerprint = digest([directory, binary, normalized, platform, arch, env.NODE_ENV, env.PATH])
  // Both npm postinstall and a direct installer write the same dist directory.
  // Be conservative about compound shell expressions and unrelated projects.
  const invocation = normalized.match(/^cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*(?:&&|;)\s*(.+)$/i)
  const base = invocation ? resolve(cwd, invocation[1] || invocation[2] || invocation[3]!) : cwd
  const operation = invocation?.[4] || normalized
  const direct = operation.match(/^(?:node(?:\.exe)?\s+)(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*$/i)
  const script = direct?.slice(1).find(Boolean)?.replace(/\\/g, '/')
  const install = /^(?:npm|pnpm|yarn|bun)(?:\.cmd)?\s+(?:--prefix(?:=|\s+)[^\s]+\s+)?(?:i|ci|install|add|rebuild)(?:\s+[^;&|\n]*)?$/i.test(operation)
  const prefix = operation.match(/\s--prefix(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/i)
  let resource: string | undefined
  let description = 'Shell command'
  if (install || (script && /(?:^|\/)install\.js$/i.test(script))) {
    const project = await canonical(resolve(base, prefix?.slice(1).find(Boolean) || '.'))
    const target = await canonical(install ? join(project, 'node_modules', 'electron') : dirname(resolve(base, script!)))
    const pkg = await readFile(join(target, 'package.json'), 'utf8').then(JSON.parse).catch(() => null)
    if (pkg?.name === 'electron' || install) {
      // npm may create the Electron package AFTER we reserve its destination.
      // A change of version still writes the same dist directory.
      resource = digest(['electron', target, platform, arch])
      description = pkg?.name === 'electron' ? 'Electron installation' : 'Dependency installation'
    }
  }
  return { fingerprint, resource, description }
}

export async function startManagedShell(host: ShellHost, owner: ShellOwner, spec: {
  id: string; command: string; binary: string; args: string[]; cwd: string
  env: NodeJS.ProcessEnv; outputPath: string; isBackgrounded: boolean; timeoutMs: number
}, signal: AbortSignal, onStdout?: (data: string) => void) {
  const { command, ...launch } = spec
  const identity = await shellIdentity(command, spec.cwd, spec.binary, spec.env)
  signal.throwIfAborted()
  const agentId = owner.agentId || 'root'
  const requestId = owner.toolUseId ? digest([agentId, owner.toolUseId]) : spec.id
  let response: { task: ShellRecord; disposition: string } | null
  try {
    response = await host.request('start', {
      ...launch, ...identity, agentId, requestId, maxOutputBytes: MAX_TASK_OUTPUT_BYTES, monitor: !!onStdout,
    })
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'resource_busy') {
      throw new Error('This installation target is in use by another task. Wait for its owner to finish.')
    }
    if (code && ['invalid_shell_request', 'request_conflict', 'id_conflict', 'storage_error'].includes(code)) throw error
    // A lost acknowledgement says nothing about whether the OS launch ran.
    // Read back the original receipt, never start a local replacement.
    const receipt = await host.request<ShellSnapshot>('list', { agentId, id: spec.id, history: true }).catch(() => null)
    const task = receipt?.tasks.find(row => row.sessionId === host.session && row.id === spec.id &&
      row.requestId === requestId && row.agentId === agentId)
    if (!task) throw new Error('Shell launch unconfirmed. Consult BackgroundTaskList before retrying ' + spec.id)
    response = { task, disposition: 'replay' }
  }
  if (!response) return null // Only a pre-launch capability check may fall back.
  const { task, disposition } = response
  if (disposition === 'busy' || task.id !== spec.id) {
    throw new Error(`Existing shell task ${task.id} (${task.status}). No new command started. Check BackgroundTaskList before retrying.`)
  }
  if (task.sessionId !== host.session || task.agentId !== agentId || task.requestId !== requestId) {
    throw new Error('Unexpected shell task identity')
  }
  if (task.status === 'failed' && task.error) throw new Error(task.error)
  return new ManagedShell(host, task, onStdout)
}

export class ManagedShell {
  private pending?: Promise<boolean>
  constructor(private host: ShellHost, public row: ShellRecord, private onStdout?: (data: string) => void) {}

  // Read only the managed stdout stream. A diagnostic written to stderr must
  // never be interpreted as an event, even when it contains a full line.
  private async readMonitor() {
    const handle = await open(this.row.outputPath, 'r')
    const decoder = new StringDecoder('utf8')
    const buffer = Buffer.alloc(32 * 1024)
    try {
      for (;;) {
        const finished = this.row.confirmed || this.row.orphaned
        const { bytesRead } = await handle.read(buffer)
        if (bytesRead) this.onStdout?.(decoder.write(buffer.subarray(0, bytesRead)))
        else if (finished) break
        else await delay(80)
      }
      const tail = decoder.end()
      if (tail) this.onStdout?.(tail)
    } finally {
      await handle.close()
    }
  }

  private update(row: ShellRecord) {
    if (row.instanceId !== this.row.instanceId || row.id !== this.row.id || row.sessionId !== this.row.sessionId ||
      row.agentId !== this.row.agentId || row.version < this.row.version || this.row.confirmed) return
    if (this.row.orphaned && !row.confirmed) return
    this.row = row
  }

  private unavailable() {
    this.update({ ...this.row, status: 'unknown', error: 'Cannot reach moss-hostd to verify the task' })
  }

  async wait() {
    const monitor = this.onStdout ? this.readMonitor().catch(() => this.stop('abort')) : undefined
    while (!this.row.confirmed && !this.row.orphaned) {
      try {
        const row = await this.host.request<ShellRecord>('get', {
          ...shellTarget(this.row), version: this.row.status === 'unknown' ? 0 : this.row.version,
        })
        if (!row) throw new Error('Unavailable')
        this.update(row)
        if (this.row.status === 'unknown' && !this.row.orphaned) await delay(1500)
      } catch {
        this.unavailable()
        await delay(1000)
      }
    }
    await monitor
    return this.row
  }

  async background() {
    if (this.row.isBackgrounded || this.row.confirmed) return
    try {
      const row = await this.host.request<ShellRecord>('background', shellTarget(this.row))
      if (row) this.update(row)
      else this.unavailable()
    } catch { this.unavailable() }
  }

  stop(reason = 'user'): Promise<boolean> {
    if (this.pending) return this.pending
    if (this.row.confirmed) return Promise.resolve(true)
    this.pending = this.host.request<ShellRecord>('stop', { ...shellTarget(this.row), reason })
      .then(row => {
        if (!row) throw new Error('Unavailable')
        this.update(row)
        return this.row.confirmed
      }).catch(() => {
        this.unavailable()
        return false
      }).finally(() => { this.pending = undefined })
    return this.pending
  }
}
