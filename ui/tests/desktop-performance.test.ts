import { expect, test } from 'bun:test';
import { summarizeSessionChanges } from '../src/workspace-versions/session-changes.mjs';
import { buildMainChatRenderMessagesFromHistory, createStreamingTranscript } from '../src/renderer-react/lib/agent-transcript';

test('streaming text and thinking reuse previous rows and reconcile structural events', () => {
  const render = createStreamingTranscript();
  const stream = (event: any) => ({ type: 'stream_event', event, timestamp: 100 });
  const text = (value: string, index = 0) => stream({
    type: 'content_block_delta', index, delta: { type: 'text_delta', text: value },
  });
  let history: any[] = [{ type: 'user', uuid: 'user', prompt: 'start', timestamp: 99 }];
  const append = (...events: any[]) => {
    history = history.concat(events);
    const rows = render(history);
    expect(rows).toEqual(buildMainChatRenderMessagesFromHistory(history));
    return rows;
  };
  const first = append(stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'start' } }));
  const next = append(text(' one'), text(' two'));
  expect(next[0]).toBe(first[0]);
  expect(first.at(-1)?.content).toBe('start');
  append(stream({ type: 'content_block_start', index: 1, content_block: { type: 'thinking', thinking: 'step' } }));
  append(stream({ type: 'content_block_delta', index: 1, delta: { type: 'thinking_delta', thinking: ' next' } }));
  append(text(' interleaved'));
  append({ ...text('worker'), isSidechain: true });
  append(stream({ type: 'content_block_stop', index: 1 }));
  append(stream({ type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'call', name: 'Read' } }));
  append(stream({ type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{}' } }));
  append({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'call', content: 'result' }] } });
  history = history.slice(0, 2);
  append(text(' after rewind'));
  history = [{ ...history[0], prompt: 'replaced' }, ...history.slice(1)];
  append(text(' after replace'));
});

test('importing speech support never initializes the platform voice registry', async () => {
  // A separate process ensures the module cache cannot hide a startup read.
  const module = new URL('../src/renderer-react/lib/speech-synthesis.ts', import.meta.url).href;
  const child = Bun.spawn([process.execPath, '-e', `
    globalThis.window = {
      get speechSynthesis() { throw Error('speech synthesis accessed on startup'); },
      SpeechSynthesisUtterance: class {},
      addEventListener() {},
    };
    await import(${JSON.stringify(module)});
  `], { stderr: 'inherit' });
  expect(await child.exited).toBe(0);
});

test('concurrent session summaries share only the same in-flight snapshot comparison', async () => {
  let calls = 0;
  const versions = {
    async observationStats() {
      calls++;
      return [{ path: 'file', additions: 3, deletions: 1 }];
    },
  };
  const turns = new Map(['first', 'last'].map(id => [id, { userMessageId: id, hasTools: true }]));
  const matched = new Map([...turns.keys()].map((id, i) => [id, [{
    phase: 'finalized', workspace: '/work', coverage: 'complete',
    baseline: { tree: String(i), excluded: [] }, end: { tree: String(i + 1), excluded: [] },
    changes: [{ filePath: '/work/file', path: 'file', beforeOid: 'a', afterOid: 'b' }],
  }]]));
  const summary = (ownerRoot: string) => summarizeSessionChanges({
    index: { turns }, matched, receipts: new Map(), versions, ownerRoot,
  });
  const rows = await Promise.all([summary('A'), summary('A'), summary('B')]);
  expect(calls).toBe(2);
  expect(rows[0].files[0].additions).toBe(3);
  await summary('A');
  expect(calls).toBe(3);
});
