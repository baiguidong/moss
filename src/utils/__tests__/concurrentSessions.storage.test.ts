import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { randomUUID } from 'crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

// Must be set before sessionStorage's persistence guard runs.
process.env.TEST_ENABLE_SESSION_PERSISTENCE = '1'

// The vendored color-diff-napi stub has no named exports, which breaks the
// transitive import chain from sessionStorage under bun test. Mock it before
// dynamically importing the module under test.
mock.module('color-diff-napi', () => ({
  ColorDiff: {},
  ColorFile: {},
  getSyntaxTheme: () => ({}),
}))

import { runWithSessionIdContext } from '../sessionIdContext.js'
import { asSessionId } from '../../types/ids.js'
import type { TranscriptMessage } from '../../types/logs.js'
import type { Message } from '../../types/message.js'

const {
  buildConversationChain,
  flushSessionStorage,
  loadTranscriptFile,
  loadTranscriptFromFile,
  recordTranscript,
  removeTranscriptMessage,
  resetProjectForTesting,
} = await import('../sessionStorage.js')

// Minimal user message (avoids importing utils/messages.ts and its heavy
// dependency chain).
function userMessage(content: string, uuid: string = randomUUID()): Message {
  return {
    type: 'user',
    message: { role: 'user', content },
    uuid,
    timestamp: new Date().toISOString(),
  } as unknown as Message
}

const baseDir = join(tmpdir(), `cc-concurrent-sessions-${Date.now()}`)
const projectDirA = join(baseDir, 'project-a')
const projectDirB = join(baseDir, 'project-b')
const sessionA = asSessionId(randomUUID())
const sessionB = asSessionId(randomUUID())

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function readEntries(filePath: string): Array<Record<string, unknown>> {
  return readFileSync(filePath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line) as Record<string, unknown>)
}

beforeAll(() => {
  mkdirSync(projectDirA, { recursive: true })
  mkdirSync(projectDirB, { recursive: true })
  resetProjectForTesting()
})

afterAll(() => {
  rmSync(baseDir, { recursive: true, force: true })
})

describe('concurrent session storage isolation', () => {
  const fileA = join(projectDirA, `${sessionA}.jsonl`)
  const fileB = join(projectDirB, `${sessionB}.jsonl`)
  const uuidB1 = randomUUID()

  it('routes interleaved appends from two sessions to their own files', async () => {
    const runSessionA = runWithSessionIdContext(
      sessionA,
      projectDirA,
      async () => {
        await recordTranscript([userMessage('hello from session A')])
        await sleep(10)
        await recordTranscript([userMessage('second message in A')])
      },
    )
    const runSessionB = runWithSessionIdContext(
      sessionB,
      projectDirB,
      async () => {
        await sleep(5)
        await recordTranscript([userMessage('hello from session B', uuidB1)])
        await sleep(10)
        await recordTranscript([userMessage('second message in B')])
      },
    )

    await Promise.all([runSessionA, runSessionB])
    await flushSessionStorage()

    expect(existsSync(fileA)).toBe(true)
    expect(existsSync(fileB)).toBe(true)

    const entriesA = readEntries(fileA)
    const entriesB = readEntries(fileB)

    // Every entry is stamped with its own session's id — no interleaving.
    for (const entry of entriesA) {
      expect(entry.sessionId).toBe(sessionA)
    }
    for (const entry of entriesB) {
      expect(entry.sessionId).toBe(sessionB)
    }

    const contentA = JSON.stringify(entriesA)
    const contentB = JSON.stringify(entriesB)
    expect(contentA).toContain('hello from session A')
    expect(contentA).not.toContain('hello from session B')
    expect(contentB).toContain('hello from session B')
    expect(contentB).not.toContain('hello from session A')
  })

  it('removeTranscriptMessage in one session never touches the other file', async () => {
    const before = readFileSync(fileB, 'utf8')

    // Session A tries to remove a UUID that only exists in B's transcript.
    await runWithSessionIdContext(sessionA, projectDirA, async () => {
      await removeTranscriptMessage(uuidB1 as never)
    })
    await flushSessionStorage()

    expect(readFileSync(fileB, 'utf8')).toBe(before)
    expect(JSON.stringify(readEntries(fileB))).toContain('hello from session B')
  })
})


it('reports missing ancestry and cycles, and accepts a real root or a compression boundary', () => {
  const missing = randomUUID()
  const root = { ...userMessage('root', randomUUID()), parentUuid: null }
  const child = { ...userMessage('leaf', randomUUID()), parentUuid: root.uuid }
  for (const [first, expected] of [
    [root, false],
    [{ ...root, parentUuid: missing }, true],
    [{ ...root, parentUuid: child.uuid }, true],
    [{ ...root, type: 'system', subtype: 'compact_boundary', parentUuid: missing }, false],
  ] as const) {
    let warned = false
    const chain = [first, child] as unknown as import('../../types/logs.js').TranscriptMessage[]
    expect(buildConversationChain(new Map(chain.map(m => [m.uuid, m])), chain[1]!, () => { warned = true })).toHaveLength(2)
    expect(warned).toBe(expected)
  }
})

function transcriptEntry(
  time: number | string,
  parentUuid: TranscriptMessage['parentUuid'] = null,
  isSidechain = false,
): TranscriptMessage {
  return {
    ...userMessage('turn'),
    timestamp: typeof time === 'string' ? time : new Date(time).toISOString(),
    isSidechain,
    parentUuid,
  } as TranscriptMessage
}

function restoreChain(messages: TranscriptMessage[], leaf: TranscriptMessage) {
  let incomplete = false
  const chain = buildConversationChain(new Map(messages.map(m => [m.uuid, m])), leaf, () => { incomplete = true })
  return { chain, incomplete }
}

it('recovers a missing parent within five seconds on the same side of the transcript', () => {
  const root = transcriptEntry(0)
  const equalTime = transcriptEntry(0)
  const side = transcriptEntry(4_800, null, true)
  const snapshot = { ...transcriptEntry(4_900), type: 'system', subtype: 'file_snapshot' } as TranscriptMessage
  const future = transcriptEntry(5_001)
  const invalid = transcriptEntry('bad')
  const leaf = transcriptEntry(5_000, randomUUID())
  const messages = [root, equalTime, side, snapshot, future, invalid]
  expect(restoreChain([...messages, leaf], leaf)).toEqual({ chain: [root, leaf], incomplete: false })
  for (const time of [5_001, 'unknown']) {
    const expired = transcriptEntry(time, randomUUID())
    expect(restoreChain([root, expired], expired)).toEqual({ chain: [expired], incomplete: true })
  }
})

it('skips already visited candidates across repeated breaks at the same timestamp', () => {
  const older = transcriptEntry(0)
  const turns = Array.from({ length: 12 }, () => transcriptEntry(100, randomUUID()))
  const leaf = transcriptEntry(150, randomUUID())
  expect(restoreChain([older, ...turns, leaf], leaf)).toEqual({
    chain: [older, ...[...turns].reverse(), leaf],
    incomplete: false,
  })
})

it('reconnects a cyclic parent to an earlier turn without repeating a message', () => {
  const root = transcriptEntry(0)
  const prior = transcriptEntry(100, root.uuid)
  const turn = transcriptEntry(200)
  const leaf = transcriptEntry(300, turn.uuid)
  for (const parentUuid of [turn.uuid, leaf.uuid]) {
    const broken = { ...turn, parentUuid }
    const messages = [root, prior, broken, leaf]
    expect(restoreChain(messages, leaf)).toEqual({ chain: messages, incomplete: false })
  }
  const isolated = { ...turn, parentUuid: turn.uuid }
  expect(restoreChain([isolated], isolated)).toEqual({ chain: [isolated], incomplete: true })
})

it('keeps timestamp candidates when prefiltering a large transcript encounters a missing parent', async () => {
  const sessionId = randomUUID()
  const file = join(baseDir, sessionId + '.jsonl')
  const root = transcriptEntry(0)
  const reply = transcriptEntry(100, root.uuid)
  const leaf = transcriptEntry(200, randomUUID())
  const rows = [root, reply, leaf].map(({ parentUuid, isSidechain, ...message }) => ({
    parentUuid, isSidechain, ...message, sessionId,
  }))
  const padding = 'x'.repeat(6 * 1024 * 1024)
  writeFileSync(file, rows.map((row, i) => JSON.stringify(i === 0 ? { ...row, padding } : row)).join('\n') + '\n')
  const { messages } = await loadTranscriptFile(file)
  expect(buildConversationChain(messages, messages.get(leaf.uuid)!).map(m => m.uuid)).toEqual([root.uuid, reply.uuid, leaf.uuid])
})

it('resumes the active main branch while leaving all branches available for listing', async () => {
  const sessionId = randomUUID()
  const file = join(baseDir, sessionId + '.jsonl')
  const root = transcriptEntry(100)
  const earlierBranch = transcriptEntry(900, root.uuid)
  const live = transcriptEntry(200, root.uuid)
  const side = transcriptEntry(950, null, true)
  const rows = [root, earlierBranch, live, side]
  writeFileSync(file, rows.map(r => JSON.stringify({ ...r, sessionId })).join('\n') + '\n')
  expect((await loadTranscriptFile(file)).preferredLeaf?.uuid).toBe(live.uuid)
  const listing = await loadTranscriptFile(file, { keepAllLeaves: true })
  expect(listing.preferredLeaf).toBeUndefined()
  expect(listing.leafUuids).toEqual(new Set([earlierBranch.uuid, live.uuid, side.uuid]))

  // A late parent write must not displace the reply already stored for it.
  writeFileSync(file, [live, root].map(r => JSON.stringify({ ...r, sessionId })).join('\n') + '\n')
  expect((await loadTranscriptFile(file)).preferredLeaf?.uuid).toBe(live.uuid)
})

it('retains the last matching leaf when no leaf has a readable timestamp', async () => {
  const sessionId = randomUUID()
  const file = join(baseDir, sessionId + '.jsonl')
  const root = transcriptEntry(0)
  const first = transcriptEntry('unreadable', root.uuid)
  const last = transcriptEntry('unreadable', root.uuid)
  const snapshot = { ...transcriptEntry(900), type: 'system', subtype: 'file_snapshot' }
  for (const [timestamp, expected] of [[undefined, last.uuid], [null, last.uuid], [new Date(300).toISOString(), first.uuid]] as const) {
    const rows = [root, { ...first, timestamp }, last, snapshot]
    writeFileSync(file, rows.map(r => JSON.stringify({ ...r, sessionId })).join('\n') + '\n')
    expect((await loadTranscriptFromFile(file)).leafUuid).toBe(expected)
  }
})
