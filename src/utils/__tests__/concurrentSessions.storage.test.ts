import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { randomUUID } from 'crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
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
import { asAgentId, asSessionId } from '../../types/ids.js'
import type { TranscriptMessage } from '../../types/logs.js'
import type { Message } from '../../types/message.js'
import type { Command } from '../../types/command.js'

const {
  adoptResumedSessionFile,
  cacheSessionCost,
  buildConversationChain,
  flushSessionStorage,
  getAgentTranscript,
  cleanMessagesForLogging,
  recordSidechainTranscript,
  loadTranscriptFile,
  loadTranscriptFromFile,
  recordTranscript,
  removeTranscriptMessage,
  resetProjectForTesting,
  saveCustomTitle,
  setSessionFileForTesting,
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

function skill(name: string, description = 'original'): Command {
  return { type: 'prompt', name, description } as Command
}

it('persists nested instructions without raw file contents or stripped comments', async () => {
  const { createAttachmentMessage } = await import('../attachments.js')
  const path = 'nested/CLAUDE.md'
  const message = createAttachmentMessage({
    type: 'nested_memory', path, displayPath: path,
    content: { path, type: 'Project', content: 'visible', rawContent: 'visible <!-- private -->' },
  })
  const saved = cleanMessagesForLogging([message])
  expect(saved).toHaveLength(1)
  expect(JSON.stringify(saved)).toContain('visible')
  expect(JSON.stringify(saved)).not.toContain('private')
  expect(JSON.stringify(message)).toContain('private')
})

it('persists only the visible SessionStart output after clear', async () => {
  const { createAttachmentMessage } = await import('../attachments.js')
  const hook = {
    type: 'hook_success', hookEvent: 'SessionStart', hookName: 'SessionStart:clear',
    toolUseID: randomUUID(), content: 'project context',
  } as const
  const message = createAttachmentMessage({
    ...hook, command: 'private command', stderr: 'private diagnostic', stdout: 'raw output',
  })
  expect(cleanMessagesForLogging([
    message,
    createAttachmentMessage({ ...hook, content: '' }),
    createAttachmentMessage({ ...hook, hookEvent: 'Stop', hookName: 'Stop' }),
  ])).toEqual([{ ...message, attachment: hook }])
  expect(message.attachment).toHaveProperty('stderr', 'private diagnostic')
})

it('deduplicates unchanged startup context only within the current history', async () => {
  const { appendResumeHooks } = await import('../sessionStart.js')
  const { createAttachmentMessage } = await import('../attachments.js')
  const start = (content: string) => createAttachmentMessage({
    type: 'hook_success', hookEvent: 'SessionStart', hookName: 'SessionStart:resume',
    toolUseID: randomUUID(), content,
  })
  const a = start('first')
  const b = start('second')
  const prompt = userMessage('fixture')
  const messages = [a, prompt]
  appendResumeHooks(messages, [start('first'), b])
  expect(messages).toEqual([a, prompt, b])
  messages.push(userMessage('next'))
  const changed = start('first')
  appendResumeHooks(messages, [changed])
  expect(messages.at(-1)).toBe(changed)
  messages.push({ type: 'system', subtype: 'compact_boundary' } as Message)
  const compacted = start('first')
  appendResumeHooks(messages, [compacted])
  expect(messages.at(-1)).toBe(compacted)
})

it('saves only visible tool hook context unless saving was disabled', async () => {
  const { createAttachmentMessage } = await import('../attachments.js')
  const original = process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT
  try {
    for (const hookEvent of ['PreToolUse', 'PostToolUse'] as const) {
      delete process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT
      const visible = {
        type: 'hook_additional_context' as const, hookEvent, hookName: hookEvent + ':Read',
        toolUseID: randomUUID(), content: ['model context'],
      }
      const input = { ...visible, command: 'private command', stdout: 'raw', stderr: 'diagnostic' }
      const context = createAttachmentMessage(input)
      const empty = createAttachmentMessage({ ...visible, content: [] })
      expect(cleanMessagesForLogging([context, empty])).toEqual([{ ...context, attachment: visible }])
      expect(context.attachment).toHaveProperty('stderr', 'diagnostic')
      process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT = '1'
      expect(cleanMessagesForLogging([context])).toEqual([{ ...context, attachment: visible }])
      process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT = '0'
      expect(cleanMessagesForLogging([context])).toEqual([])
    }
  } finally {
    if (original === undefined) delete process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT
    else process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT = original
  }
})

it('respects explicit opt-out for prompt hook context', async () => {
  const { createAttachmentMessage } = await import('../attachments.js')
  const context = createAttachmentMessage({
    type: 'hook_additional_context', hookEvent: 'UserPromptSubmit', hookName: 'UserPromptSubmit',
    toolUseID: randomUUID(), content: ['test context'],
  })
  const old = process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT
  try {
    delete process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT
    expect(cleanMessagesForLogging([context])).toEqual([context])
    process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT = '0'
    expect(cleanMessagesForLogging([context])).toEqual([])
  } finally {
    if (old === undefined) delete process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT
    else process.env.CLAUDE_CODE_SAVE_HOOK_ADDITIONAL_CONTEXT = old
  }
})

it('retains a large skill listing in the main transcript and resumes without resending', async () => {
  const { buildSkillListing, createAttachmentMessage } = await import('../attachments.js')
  const commands = Array.from({ length: 4100 }, (_, i) => skill('example' + i))
  const first = buildSkillListing(commands, [], 200_000)!
  expect(first.skillCount).toBe(4100)
  expect(first.digests).toHaveLength(4100)
  expect(first.content).not.toContain('original')
  const saved = cleanMessagesForLogging([createAttachmentMessage(first)])
  expect(saved).toHaveLength(1)
  const history = JSON.parse(JSON.stringify(saved))
  expect(buildSkillListing(commands, history, 200_000)).toBeUndefined()
  commands[4099]!.description = 'updated'
  expect(buildSkillListing(commands, history, 200_000)?.names).toEqual(['example4099'])
})

it('announces only changed descriptions in the receiving history, including after compaction', async () => {
  const { buildSkillListing, createAttachmentMessage } = await import('../attachments.js')
  const { createCompactBoundaryMessage } = await import('../messages.js')
  const a = skill('a')
  const b = skill('b')
  const first = buildSkillListing([a, b], [], 200_000)!
  const history = [createAttachmentMessage(first)]
  expect(buildSkillListing([b], history, 200_000)).toBeUndefined()
  expect(buildSkillListing([a, b], [], 200_000)?.isInitial).toBe(true)
  a.description = 'updated'
  const delta = buildSkillListing([a, b], history, 200_000)!
  expect(delta.names).toEqual(['a'])
  expect(delta.isInitial).toBe(false)
  expect(delta.content).toBe('- a: updated')
  history.push(createAttachmentMessage(delta))
  expect(buildSkillListing([a, b], history, 200_000)).toBeUndefined()
  const boundary = createCompactBoundaryMessage('auto', 80_000)
  const refreshed = buildSkillListing([a, b], [...history, boundary], 200_000)!
  expect(refreshed.names).toEqual(['a', 'b'])
  const compacted = [boundary, createAttachmentMessage(refreshed)]
  expect(buildSkillListing([a, b], compacted, 200_000)).toBeUndefined()
  expect(buildSkillListing([a, b, skill('c')], compacted, 200_000)?.names).toEqual(['c'])
  a.description = 'original'
  expect(buildSkillListing([a, b], compacted, 200_000)?.names).toEqual(['a'])
  expect(buildSkillListing([a, b], history.slice(0, 1), 200_000)).toBeUndefined()
})

it('preserves legacy listings only in the receiving agent transcript', async () => {
  const { createAttachmentMessage } = await import('../attachments.js')
  const listing = createAttachmentMessage({
    type: 'skill_listing', content: '- sample219: original', skillCount: 1, isInitial: true,
  })
  const other = createAttachmentMessage({
    type: 'dynamic_skill', skillDir: 'other', skillNames: ['other'], displayPath: 'other',
  })
  expect(cleanMessagesForLogging([listing, other])).toEqual([])
  const { buildSkillListing } = await import('../attachments.js')
  expect(buildSkillListing([skill('sample219'), skill('new')], [listing], 200_000)?.names).toEqual(['new'])
  await runWithSessionIdContext(asSessionId(randomUUID()), projectDirA, async () => {
    const id = asAgentId('a1234567890abcdef')
    const before = userMessage('before')
    const after = userMessage('after')
    await recordSidechainTranscript([before, listing, other, after], id)
    await flushSessionStorage()
    const saved = await getAgentTranscript(id)
    expect(saved?.messages.map(m => m.uuid)).toEqual([before.uuid, listing.uuid, after.uuid])
  })
})

it('exit metadata does not recreate a deleted transcript or skip other sessions', async () => {
  const { runCleanupFunctions } = await import('../cleanupRegistry.js')
  const files = []
  for (const dir of [projectDirA, projectDirB]) {
    const id = asSessionId(randomUUID())
    const file = join(dir, id + '.jsonl')
    files.push(file)
    await runWithSessionIdContext(id, dir, async () => {
      setSessionFileForTesting(file)
      await recordTranscript([userMessage('exit prompt')])
      cacheSessionCost({ type: 'cost-state', sessionId: id })
      await flushSessionStorage()
    })
  }
  rmSync(files[0]!)
  await runCleanupFunctions()
  expect(existsSync(files[0]!)).toBe(false)
  expect(readEntries(files[1]!).map(entry => entry.type)).toEqual(['user', 'last-prompt', 'cost-state'])
})

it('continues draining other sessions when one transcript cannot be appended', async () => {
  const bad = asSessionId(randomUUID())
  const good = asSessionId(randomUUID())
  const file = join(projectDirB, good + '.jsonl')
  await runWithSessionIdContext(bad, projectDirA, async () => {
    setSessionFileForTesting(projectDirA) // A directory cannot be appended to.
    await recordTranscript([userMessage('failed')])
  })
  await runWithSessionIdContext(good, projectDirB, async () => {
    setSessionFileForTesting(file)
    await recordTranscript([userMessage('saved')])
  })
  await flushSessionStorage()
  expect(readEntries(file).map(row => row.message)).toEqual([{ role: 'user', content: 'saved' }])
})

it('separates the first queued record from an unterminated tail only on append', async () => {
  for (const tail of ['', '{}\n', '{}', '{}\r', '{"type":']) {
    const id = asSessionId(randomUUID())
    const file = join(projectDirA, id + '.jsonl')
    writeFileSync(file, tail)
    await runWithSessionIdContext(id, projectDirA, async () => {
      adoptResumedSessionFile()
      expect(readFileSync(file, 'utf8')).toBe(tail)
      await recordTranscript([userMessage('first')])
      await flushSessionStorage()
      await recordTranscript([userMessage('second')])
      await flushSessionStorage()
    })
    const prefix = tail && !tail.endsWith('\n') ? tail + '\n' : tail
    const data = readFileSync(file, 'utf8')
    expect(data.startsWith(prefix + '{')).toBe(true)
    expect(data.slice(prefix.length).trimEnd().split('\n').map(s => JSON.parse(s).message.content))
      .toEqual(['first', 'second'])
  }
})

it('keeps the separator through desktop retry and isolates synchronous metadata writes', async () => {
  const id = randomUUID()
  const file = join(projectDirA, id + '.jsonl')
  const other = randomUUID()
  const otherFile = join(projectDirB, other + '.jsonl')
  writeFileSync(file, '{"cut":')
  writeFileSync(otherFile, '{}')
  let retry: (() => Promise<void>) | undefined
  await runWithSessionIdContext(asSessionId(id), projectDirA, async () => {
    adoptResumedSessionFile()
    renameSync(file, file + '.saved')
    mkdirSync(file)
    await saveCustomTitle(id, 'first', file)
    await flushSessionStorage()
    expect(retry).toBeDefined()
    await saveCustomTitle(id, 'second', file)
    await runWithSessionIdContext(asSessionId(other), projectDirB, async () => {
      adoptResumedSessionFile()
      await saveCustomTitle(other, 'other', otherFile)
    })
    rmSync(file, { recursive: true })
    renameSync(file + '.saved', file)
    await retry!()
  }, undefined, undefined, {
    executionEnvironment: 'desktop',
    onTranscriptSave: (_, fn) => { retry = fn },
  })
  expect(retry).toBeUndefined()
  const lines = readFileSync(file, 'utf8').split('\n')
  expect(lines).toHaveLength(4)
  expect(lines[0]).toBe('{"cut":')
  expect(lines.slice(1, 3).map(s => JSON.parse(s).customTitle)).toEqual(['first', 'second'])
  expect(readEntries(otherFile)).toEqual([{}, expect.objectContaining({ customTitle: 'other' })])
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

it('restores the PDF attached to an off-chain parallel result without reviving sibling user prompts', () => {
  const call = { ...transcriptEntry(1), type: 'assistant', message: { id: 'round', content: [
    { type: 'tool_use', id: 'first' }, { type: 'tool_use', id: 'last' },
  ] } } as TranscriptMessage
  const result = (id: string) => ({ ...transcriptEntry(2, call.uuid), type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: id }] },
  } as TranscriptMessage)
  const pdf = (parent: TranscriptMessage) => ({
    ...transcriptEntry(3, parent.uuid), isMeta: true, message: { content: [{ type: 'document' }] },
  } as TranscriptMessage)
  const a = result('first')
  const b = result('last')
  const first = pdf(a)
  const last = pdf(b)
  const branch = transcriptEntry(4, a.uuid)
  const entries = [call, a, first, b, last, branch, pdf(branch), { ...pdf(a), isMeta: false }]
  const { chain } = restoreChain(entries, last)
  expect(chain.map(m => m.uuid)).toEqual([call, a, first, b, last].map(m => m.uuid))
})

it('restores persisted parallel hook context once and only for the matching tool turn', () => {
  const call = { ...transcriptEntry(1), type: 'assistant', message: { id: 'round', content: [
    { type: 'tool_use', id: 'a' }, { type: 'tool_use', id: 'b' },
  ] } } as TranscriptMessage
  const result = (id: string) => ({ ...transcriptEntry(3, call.uuid), type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: id }] },
  } as TranscriptMessage)
  const hook = (id: string, parent: TranscriptMessage) => ({
    ...transcriptEntry(2, parent.uuid), type: 'attachment',
    attachment: { type: 'hook_additional_context', hookEvent: 'PreToolUse', toolUseID: id, content: [id] },
  } as TranscriptMessage)
  const a = result('a')
  const b = result('b')
  const first = hook('a', call)
  const followUp = hook('a', first)
  const third = hook('a', followUp)
  const second = hook('b', a)
  const last = hook('b', b)
  const branch = transcriptEntry(5)
  const entries = [call, first, followUp, third, hook('b', third), a, second, b, last, hook('c', a), branch, hook('a', branch)]
  const { chain } = restoreChain(entries, last)
  expect(chain.filter(m => m.type === 'attachment').map(m => m.uuid)).toEqual([
    first.uuid, followUp.uuid, third.uuid, second.uuid, last.uuid,
  ])
})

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

it('preserves parallel tool branches and their context during large transcript prefiltering', async () => {
  const sessionId = randomUUID()
  const file = join(baseDir, sessionId + '.jsonl')
  const root = transcriptEntry(1)
  const call = (id: string, parent: string) => ({
    ...transcriptEntry(2, parent), type: 'assistant',
    message: { id: 'same-response', role: 'assistant', content: [{ type: 'tool_use', id, name: 'Read', input: {} }] },
  })
  const a = call('a', root.uuid)
  const b = call('b', a.uuid)
  const result = (id: string, parent: string) => ({
    ...transcriptEntry(3, parent), type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: id }] },
  })
  const rb = result('b', b.uuid)
  const context = {
    ...transcriptEntry(4, rb.uuid), type: 'attachment',
    attachment: { type: 'hook_additional_context', hookEvent: 'PostToolUse', toolUseID: 'b', content: ['saved'] },
  }
  const ra = result('a', a.uuid)
  const unrelated = { ...transcriptEntry(5, root.uuid), padding: 'x'.repeat(6 * 1024 * 1024) }
  const leaf = transcriptEntry(6, ra.uuid)
  const rows = [root, a, b, rb, context, ra, unrelated, leaf]
  writeFileSync(file, rows.map(({ parentUuid, isSidechain, ...message }) =>
    JSON.stringify({ parentUuid, isSidechain, ...message, sessionId })).join('\n') + '\n')
  const { messages } = await loadTranscriptFile(file)
  expect(messages.has(unrelated.uuid)).toBe(false)
  expect(buildConversationChain(messages, messages.get(leaf.uuid)!).map(m => m.uuid))
    .toEqual([root, a, b, rb, context, ra, leaf].map(m => m.uuid))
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

it('breaks timestamp ties after compaction using transcript order', async () => {
  const sessionId = randomUUID()
  const file = join(baseDir, sessionId + '.jsonl')
  const before = transcriptEntry(100)
  const boundary = { ...transcriptEntry(100), type: 'system', subtype: 'compact_boundary' }
  const summary = { ...transcriptEntry(100, boundary.uuid), isCompactSummary: true }
  for (const time of [99, 100, 101]) {
    const after = transcriptEntry(time, summary.uuid)
    const side = transcriptEntry(102, null, true)
    const rows = [before, boundary, summary, after, side]
    writeFileSync(file, rows.map(r => JSON.stringify({ ...r, sessionId })).join('\n') + '\n')
    const log = await loadTranscriptFromFile(file)
    expect(log.leafUuid).toBe(time < 100 ? before.uuid : after.uuid)
  }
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
