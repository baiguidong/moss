import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('explicit desktop transcript resumes without a source UUID or default-project lookup', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-file-resume-'))
  const sessionId = randomUUID()
  const userId = randomUUID()
  const brokenId = randomUUID()
  const missingId = randomUUID()
  const invalidId = randomUUID()
  const answerId = randomUUID()
  const engineDir = join(root, 'desktop-session', 'engine')
  const transcript = join(engineDir, `${sessionId}.jsonl`)
  try {
    await mkdir(engineDir, { recursive: true })
    await writeFile(transcript, [
      { type: 'user', uuid: userId, parentUuid: null, sessionId, isSidechain: false,
        cwd: root, timestamp: '2026-09-28T00:00:00Z', message: { role: 'user', content: 'Desktop history' } },
      { type: 'attachment', uuid: brokenId, parentUuid: userId, sessionId, isSidechain: false,
        cwd: root, timestamp: '2026-09-28T00:00:00Z' },
      { type: 'assistant', uuid: missingId, parentUuid: brokenId, sessionId, isSidechain: false,
        cwd: root, timestamp: '2026-09-28T00:00:00Z' },
      { type: 'user', uuid: invalidId, parentUuid: missingId, sessionId, isSidechain: false,
        cwd: root, timestamp: '2026-09-28T00:00:00Z', message: { role: 'user', content: { bad: true } } },
      { type: 'assistant', uuid: answerId, parentUuid: invalidId, sessionId, isSidechain: false,
        cwd: root, timestamp: '2026-09-28T00:00:01Z', message: { role: 'assistant', content: [
          null, 4, {}, { type: 'text', text: 42 }, { type: 'text' },
          { type: 'future_type', value: 1 }, { type: 'text', text: 'Saved reply' },
        ] } },
      { type: 'attachment', uuid: randomUUID(), parentUuid: answerId, sessionId, isSidechain: false,
        cwd: root, timestamp: '2026-09-28T00:00:02Z', attachment: { type: 'max_turns_reached', maxTurns: 1, turnCount: 2 } },
      { type: 'custom-title', sessionId, customTitle: 'Desktop session' },
    ].map(entry => JSON.stringify(entry)).join('\n') + '\n')
    const source = await readFile(transcript, 'utf8')
    // A separate process keeps config caches, hooks and module mocks isolated.
    const child = Bun.spawn([process.execPath, '-e', `
      import { mock } from 'bun:test';
      mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }));
      const { enableConfigs } = await import('./src/utils/config.ts');
      enableConfigs();
      const { loadConversationForResume, deserializeMessages, deserializeMessagesWithInterruptDetection } = await import('./src/utils/conversationRecovery.ts');
      const { cleanMessagesForLogging, getLastSessionLog, getTranscriptPathForSession, loadMessageLogs } = await import('./src/utils/sessionStorage.ts');
      const { mkdir, readFile, writeFile, utimes, chmod } = await import('node:fs/promises');
      const { dirname } = await import('node:path');
      const id = crypto.randomUUID();
      const path = getTranscriptPathForSession(id);
      await mkdir(dirname(path), { recursive: true });
      const emptyId = crypto.randomUUID();
      const emptyPath = getTranscriptPathForSession(emptyId);
      await writeFile(emptyPath, JSON.stringify({ type: 'mode', mode: 'normal', sessionId: emptyId }) + '\\n');
      if (await loadConversationForResume(undefined, undefined))
        throw Error('continued a mode-only session');
      const original = { type: 'user', uuid: crypto.randomUUID(), parentUuid: null,
        sessionId: id, agentName: 'initial', isSidechain: false, timestamp: new Date().toISOString(),
        message: { role: 'user', content: 'example' } };
      await writeFile(path, JSON.stringify(original) + '\\n');
      const older = new Date(Date.now() - 60000);
      await utimes(path, older, older);
      const continued = await loadConversationForResume(undefined, undefined);
      if (continued?.sessionId !== id || !JSON.stringify(continued.messages).includes('example'))
        throw Error('newer mode-only session displaced conversation history');
      if (process.platform !== 'win32' && process.getuid?.() !== 0) {
        const warnings = [];
        const resume = () => loadConversationForResume(undefined, undefined, undefined,
          error => warnings.push(error.code));
        for (const target of [emptyPath, dirname(path)]) {
          await chmod(target, 0);
          try {
            if (await resume()) throw Error('silently fell back to an unrelated older conversation');
            if (warnings.splice(0).join() !== 'EACCES') throw Error('expected a single continuation warning');
          } finally {
            await chmod(target, target === emptyPath ? 0o600 : 0o700);
          }
        }
        if ((await resume())?.sessionId !== id || warnings.length) throw Error('could not resume after permissions restored');
      }
      if ((await getLastSessionLog(id))?.agentName !== 'initial') throw Error('lost original name');
      const other = crypto.randomUUID();
      const foreignPath = getTranscriptPathForSession(other);
      const foreign = JSON.stringify({ ...original, sessionId: other, cwd: process.cwd() + '-other' }) + '\\n';
      await writeFile(foreignPath, foreign);
      await writeFile(path, JSON.stringify({ ...original, cwd: process.cwd() }) + '\\n');
      const local = await loadMessageLogs();
      if (!local.some(entry => entry.sessionId === id) || local.some(entry => entry.sessionId === other)) {
        throw Error('automatic continuation mixed projects');
      }
      if (await readFile(foreignPath, 'utf8') !== foreign) throw Error('foreign history was modified');
      const { loadSameRepoMessageLogs, loadAllProjectsMessageLogsProgressive } =
        await import('./src/utils/sessionStorage.ts');
      const scoped = await loadSameRepoMessageLogs([process.cwd()]);
      if (!scoped.some(entry => entry.sessionId === id) || scoped.some(entry => entry.sessionId === other)) {
        throw Error('resume picker mixed projects');
      }
      const all = await loadAllProjectsMessageLogsProgressive();
      if (!all.logs.some(entry => entry.sessionId === other)) throw Error('all projects lost a session');
      await writeFile(path, [
        original,
        { type: 'agent-name', sessionId: id, agentName: 'old' },
        { type: 'agent-name', sessionId: id, agentName: 'renamed' },
        { type: 'agent-color', sessionId: id, agentColor: 'green' },
        { type: 'agent-name', sessionId: other, agentName: 'other' },
        { type: 'agent-color', sessionId: other, agentColor: 'red' },
      ].map(entry => JSON.stringify(entry)).join('\\n') + '\\n');
      const named = await getLastSessionLog(id);
      if (named?.agentName !== 'renamed' || named?.agentColor !== 'green')
        throw Error('lost session name or color when resuming by ID');
      const { createAttachmentMessage } = await import('./src/utils/attachments.ts');
      const { createUserMessage } = await import('./src/utils/messages.ts');
      const limit = createAttachmentMessage({ type: 'max_turns_reached', maxTurns: 1, turnCount: 2 })
      const capped = cleanMessagesForLogging([createUserMessage({ content: 'read the file' }), limit])
      if (capped.at(-1)?.uuid !== limit.uuid) throw Error('missing turn limit marker')
      if (deserializeMessagesWithInterruptDetection(capped).turnInterruptionState.kind !== 'none')
        throw Error('a capped turn is already finished')
      const later = [...capped, createUserMessage({ content: 'next question' })]
      if (deserializeMessagesWithInterruptDetection(later).turnInterruptionState.kind !== 'interrupted_prompt')
        throw Error('the limit must not hide a later interrupted question')
      const deltas = [
        { type: 'agent_listing_delta', addedTypes: null, addedLines: ['agent', 3], isInitial: true },
        { type: 'deferred_tools_delta', addedNames: 'invalid', removedNames: ['old'] },
        { type: 'mcp_instructions_delta', addedNames: ['server'], addedBlocks: [null, 'keep', {}] },
      ]
      const bad = [null, undefined, {}, 'broken', { type: 'file' }]
      bad.push({ type: 'mcp_dropped_tools_delta' },
        { type: 'mcp_dropped_tools_delta', addedEntries: 'invalid' },
        { type: 'mcp_dropped_tools_delta', addedEntries: ['previous connection'] })
      bad.push({ type: 'diagnostics' }, { type: 'diagnostics', files: [null] },
        { type: 'diagnostics', files: [{ uri: 'file:///old.ts', diagnostics: [] }] })
      const attachments = deserializeMessages([...bad, ...deltas].map(attachment => ({ type: 'attachment', attachment })))
        .filter(m => m.type === 'attachment').map(m => m.attachment)
      const legacy = [{ field: 'sample' }, 42, 0, true, false, 'plain', [{ type: 'text', text: 'ok' }]]
      const blocks = legacy.map((content, i) => ({ type: 'tool_result', tool_use_id: 'id-' + i, content, is_error: true }))
      const recovered = deserializeMessages([
        { type: 'assistant', message: { role: 'assistant', content: blocks.map(b => ({ type: 'tool_use', id: b.tool_use_id, name: 'Bash', input: {} })) } },
        { type: 'user', message: { role: 'user', content: blocks } },
      ]).find(m => m.type === 'user')
      const result = await loadConversationForResume(undefined, process.env.TEST_TRANSCRIPT_PATH);
      const sourceText = await readFile(process.env.TEST_TRANSCRIPT_PATH, 'utf8');
      for (const id of ['invalid-session', 123]) {
        const path = process.env.TEST_TRANSCRIPT_PATH + '.import.jsonl';
        const data = sourceText.trim().split('\\n').map(line =>
          JSON.stringify({ ...JSON.parse(line), sessionId: id })
        ).join('\\n') + '\\n';
        await writeFile(path, data);
        const imported = await loadConversationForResume(undefined, path, () => {
          throw Error('invalid transcript ID sent to scoped resume hooks');
        });
        if (imported?.sessionId !== undefined || !JSON.stringify(imported.messages).includes('Saved reply'))
          throw Error('invalid ID must use the fresh session and keep its history');
        if (await readFile(path, 'utf8') !== data) throw Error('imported file changed');
      }
      if (!result.messages.some(m => m.attachment?.type === 'max_turns_reached'))
        throw Error('missing turn limit when reopening transcript')
      console.log(JSON.stringify({ attachments, deltas, original: blocks, recovered: recovered?.message.content, sessionId: result?.sessionId, fullPath: result?.fullPath,
        customTitle: result?.customTitle, messages: result?.messages.map(m => m.message?.content) }));
    `], {
      cwd: fileURLToPath(new URL('../../..', import.meta.url)),
      env: { PATH: process.env.PATH, HOME: root, MOSS_CONFIG_DIR: root, MOSS_HOME: root,
        TEST_TRANSCRIPT_PATH: transcript, DISABLE_TELEMETRY: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
    const result = JSON.parse(stdout.trim().split('\n').at(-1)!)
    expect(result.sessionId).toBe(sessionId)
    expect(result.deltas[0].addedTypes).toBeNull()
    expect(result.attachments).toEqual([
      { type: 'agent_listing_delta', addedTypes: [], addedLines: ['agent'], removedTypes: [], isInitial: true },
      { type: 'deferred_tools_delta', addedNames: [], addedLines: [], removedNames: ['old'] },
      { type: 'mcp_instructions_delta', addedNames: ['server'], addedBlocks: ['keep'], removedNames: [] },
    ])
    expect(result.original[0].content).toEqual({ field: 'sample' })
    expect(result.recovered).toEqual(result.original.map((block: { content: unknown }, i: number) =>
      i < 5 ? { ...block, content: JSON.stringify(block.content) } : block,
    ))
    expect(result.fullPath).toBe(transcript)
    expect(result.customTitle).toBe('Desktop session')
    expect(JSON.stringify(result.messages)).toContain('Desktop history')
    expect(await readFile(transcript, 'utf8')).toBe(source)
    expect(JSON.stringify(result.messages)).toContain('Saved reply')
    expect(result.messages).toContainEqual([{ type: 'future_type', value: 1 }, { type: 'text', text: 'Saved reply' }])
  } finally { await rm(root, { recursive: true, force: true }) }
}, 15000)
