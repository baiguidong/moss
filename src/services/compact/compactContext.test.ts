import { expect, test } from 'bun:test';
import { buildPostCompactMessages } from './compact';
import { getPostCompactBoundaryId } from './compactContext';
import { fromSDKCompactMetadata, toSDKCompactMetadata } from '../../utils/messages/mappers';
import { createCompactBoundaryMessage, createUserMessage, createAssistantMessage } from '../../utils/messages';

test('all compaction paths preserve the snapshot and SDK round trip without changing model messages', () => {
  const summary = createUserMessage({ content: 'exact summary', isCompactSummary: true });
  const kept = createAssistantMessage({ content: 'retained reply' });
  const result = { boundaryMarker: createCompactBoundaryMessage('manual', 123), summaryMessages: [summary],
    messagesToKeep: [kept], attachments: [], hookResults: [] } as any;
  const messages = buildPostCompactMessages(result);
  const metadata = (messages[0] as any).compactMetadata;
  expect(getPostCompactBoundaryId(messages)).toBe(result.boundaryMarker.uuid);
  expect(getPostCompactBoundaryId([...messages, createAssistantMessage({ content: 'new reply' })])).toBe('');
  expect(getPostCompactBoundaryId([createCompactBoundaryMessage('manual', 123)])).toBe('');
  expect(metadata.context.entries.map((entry: any) => entry.kind)).toEqual(['summary', 'preserved']);
  expect(metadata.context.entries[0].content).toBe('exact summary');
  expect(messages.slice(1)).toEqual([summary, kept]);
  const wire = toSDKCompactMetadata(metadata);
  expect(fromSDKCompactMetadata(wire)).toEqual(metadata);
  summary.message.content = 'later mutation';
  expect(metadata.context.entries[0].content).toBe('exact summary');
  expect(JSON.parse(JSON.stringify(messages[0])).compactMetadata.context).toEqual(metadata.context);
});

test('compaction restores only missing skills and respects the attachment switch', async () => {
  const { getPostCompactSkillListing } = await import('../../utils/attachments');
  const { getSkillToolCommands } = await import('../../commands');
  const { skillCatalogCacheKey } = await import('../../skills/loadSkillsDir');
  const { getProjectRoot } = await import('../../bootstrap/state');
  const context = {
    options: { tools: [{ name: 'Skill' }], mainLoopModel: 'sonnet' },
    getAppState: () => ({ mcp: { commands: [] } }),
  } as any;
  const key = skillCatalogCacheKey(getProjectRoot());
  const cache = getSkillToolCommands.cache;
  const previous = cache.get(key);
  const { NODE_ENV, CLAUDE_CODE_DISABLE_ATTACHMENTS } = process.env;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.CLAUDE_CODE_DISABLE_ATTACHMENTS;
    cache.set(key, Promise.resolve([{ type: 'prompt', name: 'fixture', description: 'sample' }]));
    const restored = await getPostCompactSkillListing(context, []);
    expect(restored).toHaveLength(1);
    expect(restored[0]?.attachment.content).toBe('- fixture: sample');
    expect(await getPostCompactSkillListing(context, restored)).toEqual([]);
    process.env.CLAUDE_CODE_DISABLE_ATTACHMENTS = '1';
    expect(await getPostCompactSkillListing(context, [])).toEqual([]);
    delete process.env.CLAUDE_CODE_DISABLE_ATTACHMENTS;
    context.options.tools = [];
    expect(await getPostCompactSkillListing(context, [])).toEqual([]);
  } finally {
    if (previous) cache.set(key, previous);
    else cache.delete(key);
    if (NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = NODE_ENV;
    if (CLAUDE_CODE_DISABLE_ATTACHMENTS === undefined) delete process.env.CLAUDE_CODE_DISABLE_ATTACHMENTS;
    else process.env.CLAUDE_CODE_DISABLE_ATTACHMENTS = CLAUDE_CODE_DISABLE_ATTACHMENTS;
  }
});
