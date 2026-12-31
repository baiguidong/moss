import { type ChildProcess, execFile } from 'node:child_process'
import { dirname, isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

export function gitBashDescendants(table: string, root: number): number[] {
  const [header, ...lines] = table.trim().split(/\r?\n/)
  if (!header?.match(/^PID\s+PPID\s+PGID\s+WINPID\s/)) return []
  const children = new Map<number, number[]>()
  const native = new Map<number, number>()
  for (const line of lines) {
    const match = /^[A-Z]?\s*(\d+)\s+(\d+)\s+\d+\s+(\d+)\s/.exec(line)
    if (!match) continue
    const pid = Number(match[1])
    const parent = Number(match[2])
    const winPid = Number(match[3])
    if (native.has(pid) || !Number.isSafeInteger(winPid) || winPid <= 1) return []
    native.set(pid, winPid)
    const list = children.get(parent) ?? []
    list.push(pid)
    children.set(parent, list)
  }
  if (!native.has(root)) return []
  const seen = new Set([root])
  for (const pid of seen) {
    for (const child of children.get(pid) ?? []) seen.add(child)
  }
  seen.delete(root)
  return Array.from(seen, pid => native.get(pid)!)
}

// MSYS exec can replace an intermediate Windows process. taskkill /T alone
// then misses the script even though its MSYS parent still exists.
export async function stopGitBashTree(child: ChildProcess): Promise<boolean> {
  const shell = child.spawnfile
  if (!child.pid || !shell || !isAbsolute(shell) || !/[\\/]bin[\\/]bash\.exe$/i.test(shell)) return false
  const direct = /[\\/]usr[\\/]bin[\\/]bash\.exe$/i.test(shell)
  const bin = direct ? dirname(shell) : join(dirname(shell), '..', 'usr', 'bin')
  const system = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32')
  const marker = child.spawnargs?.at(-1)?.match(/^: MOSS_TASK_[a-f0-9-]{36}; /)?.[0]
  if (!marker) return false
  const options = { windowsHide: true, timeout: 2000, cwd: system }
  // Git's bin/bash.exe is a launcher with a different PID from MSYS bash.
  const ps = join(bin, 'ps.exe')
  const listing = await run(ps, ['-f'], options)
  const matches = listing.stdout.split(/\r?\n/).filter(line => line.includes(marker))
  if (matches.length !== 1) return false
  const root = Number(matches[0]?.match(/\s(\d+)\s+\d+\s+\S+\s+\S+\s+\/usr\/bin\/bash -c (?:-l )?: MOSS_TASK_/)?.[1])
  if (!Number.isSafeInteger(root) || root <= 1) return false
  const check = await run(ps, ['-p', String(root), '-f'], options)
  if (!check.stdout.split(/\r?\n/)[1]?.includes(marker)) return false
  const { stdout } = await run(ps, ['-l'], options)
  const pids = gitBashDescendants(stdout, root)
  if (!pids.length || child.exitCode !== null || child.signalCode !== null) return false
  const targets = [child.pid, ...pids].flatMap(pid => ['/PID', String(pid)])
  await run(join(system, 'taskkill.exe'), ['/T', '/F', ...targets], options)
  return true
}
