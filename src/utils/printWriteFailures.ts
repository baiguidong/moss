import { randomUUID } from 'node:crypto'
import { basename, dirname } from 'node:path'

type DiskError = 'ENOSPC' | 'EDQUOT'
type Destination = 'transcript' | 'global_config'

// Only local print owns the process. Embedded desktop sessions report their
// own failures through the transcript retry queue.
export class PrintWriteFailures {
  private transcriptCode?: DiskError
  private configCode?: DiskError
  private readonly sessions = new Set<string>()

  record(dest: Destination, code: string | undefined, file: string): boolean {
    if (code !== 'ENOSPC' && code !== 'EDQUOT') return false
    if (dest === 'global_config') {
      this.configCode ??= code
    } else {
      this.transcriptCode ??= code
      const parent = dirname(file)
      const id = basename(parent) === 'subagents'
        ? basename(dirname(parent))
        : basename(file, '.jsonl')
      if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) this.sessions.add(id)
    }
    return true
  }

  report(sessionId: string, stream: boolean, exitCode: number) {
    const code = this.transcriptCode ?? this.configCode
    if (!code) return
    const lost: Destination[] = []
    if (this.transcriptCode) lost.push('transcript')
    if (this.configCode) lost.push('global_config')
    const ids = this.sessions.size ? [...this.sessions] : [sessionId]
    const cause = code === 'EDQUOT' ? 'disk quota exhausted' : 'disk full'
    const files = lost.map(item => item === 'transcript' ? 'the session transcript' : 'changes to moss.json')
    const resume = this.transcriptCode
      ? ` If you resume session ${ids.join(', ')}, part of the conversation may be missing.`
      : ''
    return {
      exitCode: stream ? exitCode : 1,
      message: `Error: Moss could not save ${files.join(' and ')} (${cause}, ${code}).${resume} Free up space before the next run.\n`,
      event: stream && exitCode === 0 ? {
        type: 'system' as const,
        subtype: 'session_writes_lost' as const,
        error_code: code,
        lost,
        ...(this.transcriptCode ? { transcript_session_ids: ids } : {}),
        uuid: randomUUID(),
        session_id: sessionId,
      } : undefined,
    }
  }
}

export let printWriteFailures: PrintWriteFailures | undefined

export function trackPrintWriteFailures(): void {
  printWriteFailures ??= new PrintWriteFailures()
}
