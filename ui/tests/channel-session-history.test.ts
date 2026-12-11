import { expect, test } from 'bun:test';
import { agentChannelTurnPrompts } from '../../packages/app-runtime/src/agent-channel/controller.mjs';
import { restoreChannelPrompts } from '../src/session-history-service.mjs';
import { buildMainChatRenderMessagesFromHistory } from '../src/renderer-react/lib/agent-transcript';

const record = { id: 'session', channelAppId: 'example.channel', channelInstanceId: 'inbox' };
const input = { message: { text: '今天周几了', attachments: [] }, observations: [{ text: '10 点了' }] };
const turn = { id: 'turn', createdAt: 1000, updatedAt: 2000, input };
const store = { listSessionInputs: (session: string, app: string, instance: string) => {
  expect([session, app, instance]).toEqual(['session', 'example.channel', 'inbox']);
  return [turn];
} };
const event = (uuid: string, text: string, timestamp = 1500) => ({
  type: 'user', uuid, timestamp, message: { content: [{ type: 'text', text }] },
});

test('reopening a channel session shows the inbound question and reply while the engine keeps the manual context', () => {
  const { prompt, context } = agentChannelTurnPrompts(input);
  expect(context).toContain('10 点了');
  const raw = context + '\n\n' + prompt;
  const original = event('legacy-uuid', raw);
  const reply = { type: 'assistant', message: { content: [{ type: 'text', text: '星期五' }] } };
  const visible = restoreChannelPrompts(record, [original, reply], store);
  expect(buildMainChatRenderMessagesFromHistory(visible).map(m => 'content' in m && m.content)).toEqual([prompt, '星期五']);
  expect(JSON.stringify(visible)).not.toContain('Relayed conversation history');
  expect(JSON.stringify(visible)).not.toContain('10 点了');
  expect(original.message.content[0].text).toBe(raw);
  expect(visible[1]).toBe(reply);
  const literal = event('a-later-user-message', raw, 3000);
  expect(restoreChannelPrompts(record, [literal], store)[0]).toBe(literal);
  expect(restoreChannelPrompts({ ...record, channelAppId: '' }, [original], store)[0]).toBe(original);
});

test('current channel UUIDs restore the original user text across model-only prefixes', () => {
  for (const text of ['[Relayed conversation history]\n这是对方的原话', '第一段\n\n第二段']) {
    const row = { ...turn, input: { ...input, message: { text, attachments: [] } } };
    const result = restoreChannelPrompts(record, [event(turn.id, 'model-only instructions\n\n' + text)], { listSessionInputs: () => [row] });
    expect(result[0].prompt).toBe(text);
    expect(result[0].message.content[0].text).toBe(text);
  }
});
