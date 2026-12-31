import { describe, expect, it } from 'bun:test';
import React from 'react';
import { QUESTION_PAUSE_RESULT } from '../../shared/question-pause';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ActivityGroup,
  buildActivitySummary,
  type ActivityStep,
} from '../src/renderer-react/components/chat/activity-group';
import { ToolCallGroup } from '../src/renderer-react/components/chat/tool-call-group';
import { normalizeToolHeaderSubject } from '../src/renderer-react/components/chat/tool-call-block';
import { ToolDisplaySettingsProvider } from '../src/renderer-react/components/chat/tool-display-settings';
import { thinkingPreview } from '../src/renderer-react/components/chat/thinking-block';
import { buildRenderModel, isMergeableActivityTool } from '../src/renderer-react/components/chat/message-list';
import { buildMainChatRenderMessagesFromHistory } from '../src/renderer-react/lib/agent-transcript';
import type { ThinkingRenderMessage, ToolUseRenderMessage } from '../src/renderer-react/lib/agent-transcript';

const timestamp = new Date('2026-09-17T00:00:00.000Z');

function thinking(id: string, content: string, streaming = false): ThinkingRenderMessage {
  return { id, timestamp, type: 'thinking', role: 'assistant', content, streaming };
}

function tool(id: string, toolName: string, input: unknown = {}): ToolUseRenderMessage {
  return {
    id,
    timestamp,
    type: 'tool_use',
    role: 'assistant',
    toolUseId: id,
    toolName,
    displayName: toolName,
    input,
    status: 'success',
  };
}

describe('merged activity group', () => {
  it('shows room names and item changes without exposing IDs or scripts in the progress row', () => {
    const input = { roomId: 'private-id', version: 1, items: [{ name: '台灯', pipe: 'shade=cyl(.2,.1)' }] };
    const call = { ...tool('save', 'WorldSave', input), displayName: '保存房间', inputText: JSON.stringify(input) };
    const result = {
      id: 'result', toolUseId: call.id, timestamp, type: 'tool_result' as const,
      role: 'assistant' as const, toolName: call.toolName, content: JSON.stringify({ saved: { name: '山间茶室' } }),
    };
    const steps: ActivityStep[] = [{ kind: 'tool', toolCall: call }];
    const resultMap = new Map([[call.id, result]]);
    expect(buildActivitySummary(steps, resultMap)).toBe('保存房间「山间茶室」 · 台灯');
    const html = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="merged">
        <ActivityGroup steps={steps} toolCalls={[call]} mergeable resultMap={resultMap} childToolCallsByParent={new Map()} />
      </ToolDisplaySettingsProvider>,
    );
    expect(html).toContain('已保存');
    expect(html).toContain('山间茶室');
    expect(html).not.toContain('private-id');
    expect(html).not.toContain('shade=cyl');
    const remove = { ...tool('del','WorldDelete',{ name: '山间茶室' }), displayName: '删除房间' };
    const cancelled = { ...result, toolName: remove.toolName, toolUseId: remove.id, content: '{"cancelled":true}' };
    expect(buildActivitySummary([{kind:'tool',toolCall:remove}],new Map([[remove.id,cancelled]]))).toBe('已取消删除「山间茶室」');
  });

  it('uses the shared merged row for plan mode transitions', () => {
    for (const toolName of ['EnterPlanMode', 'ExitPlanMode']) {
      const call = tool(toolName, toolName);
      const result = {
        id: `${toolName}-result`,
        toolUseId: call.toolUseId,
        timestamp,
        type: 'tool_result' as const,
        role: 'assistant' as const,
        toolName,
        content: 'done',
      };
      const render = (toolDisplayMode: 'expanded' | 'collapsed' | 'merged') => renderToStaticMarkup(
        <ToolDisplaySettingsProvider toolDisplayMode={toolDisplayMode}>
          <ActivityGroup
            steps={[{ kind: 'tool', toolCall: call }]}
            toolCalls={[call]}
            mergeable={isMergeableActivityTool(call)}
            resultMap={new Map([[call.toolUseId, result]])}
            childToolCallsByParent={new Map()}
          />
        </ToolDisplaySettingsProvider>,
      );

      const merged = render('merged');
      expect(merged).toContain('data-tool-call-chrome="row"');
      expect(merged).toContain('aria-expanded="false"');
      expect(render('collapsed')).toContain('aria-expanded="false"');
      expect(render('expanded')).toContain('aria-expanded="true"');
    }
  });

  it('keeps streamed failures and retries merged until a tool is explicitly focused', () => {
    const completed = (id: string) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Read', input: { file_path: `/repo/${id}.md` } }] } });
    const receipt = (id: string, isError: boolean) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: isError ? 'Invalid pages' : 'contents', is_error: isError }] } });
    const messages = buildMainChatRenderMessagesFromHistory([
      { type: 'user', uuid: 'read-turn', prompt: '你好' },
      { type: 'stream_event', event: { type: 'message_start' } },
      { type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'read-1', name: 'Read', input: {} } } },
      { type: 'stream_event', event: { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'read-2', name: 'Read', input: {} } } },
      completed('read-1'), receipt('read-1', true), completed('read-2'), receipt('read-2', true),
      { type: 'stream_event', event: { type: 'message_start' } },
      completed('retry-1'), completed('retry-2'), receipt('retry-2', false), receipt('retry-1', false),
      { type: 'result', subtype: 'success' },
    ]);
    const model = buildRenderModel(messages);
    const groups = model.renderItems.filter(item => item.kind === 'tool_group');
    expect(groups).toHaveLength(1);
    expect(groups[0]!.toolCalls).toHaveLength(4);
    const renderGroup = (toolDisplayMode: 'merged' | 'expanded' | 'collapsed', focusedToolUseId?: string) => renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode={toolDisplayMode}>
        <ActivityGroup {...groups[0]!} resultMap={model.resultMap} childToolCallsByParent={model.childToolCallsByParent} focusedToolUseId={focusedToolUseId} />
      </ToolDisplaySettingsProvider>,
    );
    const markup = renderGroup('merged');
    expect(markup).toContain('读取了 4 个文件');
    expect(markup).not.toContain('项失败');
    expect(markup).toContain('data-expanded="false"');
    expect(markup).not.toContain('data-tool-call-chrome="row"');
    expect(markup).not.toContain('Invalid pages');
    expect(markup).not.toContain('读取了 5 个文件');

    const retry = renderGroup('merged', 'retry-1');
    expect(retry).toContain('data-expanded="true"');
    expect(retry).toContain('contents');
    expect(retry).not.toContain('Invalid pages');

    for (const mode of ['merged', 'expanded', 'collapsed'] as const) {
      const expanded = renderGroup(mode, 'read-1');
      expect(expanded).toContain('Invalid pages');
      expect(expanded).not.toContain('项失败');
      expect(expanded).not.toContain('Failed ×');
      expect(expanded).not.toContain('text-destructive');
      expect(expanded).not.toContain('--color-repl-error');
    }
  });

  it('reserves the green exploration dot for fully successful groups', () => {
    const read = tool('read-1', 'Read');
    const grep = tool('grep-1', 'Grep');
    const render = (mode: 'collapsed' | 'expanded') => renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode={mode}>
        <ToolCallGroup toolCalls={[read, grep]} resultMap={new Map()} childToolCallsByParent={new Map()} />
      </ToolDisplaySettingsProvider>,
    );

    expect(render('collapsed')).toContain('bg-[var(--color-repl-success)]');
    read.status = 'error';
    expect(render('collapsed')).not.toContain('--color-repl-success');
    grep.status = 'error';
    for (const mode of ['collapsed', 'expanded'] as const) {
      const markup = render(mode);
      expect(markup).toContain('bg-[var(--color-repl-muted)]');
      expect(markup).not.toContain('--color-repl-success');
      expect(markup).not.toContain('--color-repl-error');
      expect(markup).not.toContain('Failed ×');
    }
  });

  it('reports a skipped command separately from completed operations and failures', () => {
    const messages = buildMainChatRenderMessagesFromHistory([
      {type:'user',uuid:'turn',prompt:'确认下一步'},
      {type:'assistant',message:{content:['Read','Bash'].map(name=>({type:'tool_use',id:name,name,input:{}}))}},
      {type:'user',message:{content:[{type:'tool_result',tool_use_id:'Read',content:'done'}]}},
      {type:'user',tool_use_result:QUESTION_PAUSE_RESULT,message:{content:[{type:'tool_result',tool_use_id:'Bash',is_error:true,content:QUESTION_PAUSE_RESULT}]}},
    ]);
    const model = buildRenderModel(messages);
    const group = model.renderItems.find(item=>item.kind==='tool_group')!;
    if (group.kind !== 'tool_group') throw new Error('Missing group');
    const markup = renderToStaticMarkup(<ActivityGroup {...group} resultMap={model.resultMap} childToolCallsByParent={model.childToolCallsByParent}/>);
    expect(markup).toContain('1 项已跳过');
    expect(markup).not.toContain('项失败');
    expect(markup).not.toContain('执行了一条命令');
  });

  it('summarizes thinking and repeated tools in first-seen order', () => {
    const steps: ActivityStep[] = [
      { kind: 'thinking', message: thinking('thinking-1', 'first') },
      { kind: 'tool', toolCall: tool('task-1', 'TaskCreate') },
      { kind: 'thinking', message: thinking('thinking-2', 'second') },
      { kind: 'tool', toolCall: tool('task-2', 'TaskCreate') },
      { kind: 'tool', toolCall: tool('glob-1', 'Glob') },
      { kind: 'tool', toolCall: tool('bash-1', 'Bash', { command: 'pwd' }) },
    ];

    expect(buildActivitySummary(steps)).toBe(
      '思考 2 次，TaskCreate (2)，查找到文件，执行了一条命令',
    );
  });

  it('keeps normal live and completed runs compact until opened', () => {
    const steps: ActivityStep[] = [
      { kind: 'thinking', message: thinking('thinking-1', 'Inspecting files') },
      { kind: 'tool', toolCall: tool('read-1', 'Read', { file_path: '/repo/a.ts' }) },
    ];
    const props = {
      steps,
      toolCalls: [steps[1]!.kind === 'tool' ? steps[1]!.toolCall : tool('unused', 'Read')],
      mergeable: true,
      resultMap: new Map(),
      childToolCallsByParent: new Map(),
    };

    const completed = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="merged">
        <ActivityGroup {...props} />
      </ToolDisplaySettingsProvider>,
    );
    expect(completed).toContain('data-expanded="false"');
    expect(completed).toContain('aria-label="工具调用"');
    expect(completed).toContain('h-7 w-7 shrink-0');
    expect(completed).toContain('data-activity-icon="true"');
    expect(completed).toContain('self-start');
    expect(completed).not.toContain('data-tool-call-chrome="row"');

    const live = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="merged">
        <ActivityGroup {...props} isLive />
      </ToolDisplaySettingsProvider>,
    );
    expect(live).toContain('data-live="true"');
    expect(live).toContain('data-expanded="false"');
    expect(live).not.toContain('data-tool-call-chrome="row"');
    expect(live).not.toContain('group/tool-call min-w-0 overflow-hidden');
  });

  it('measures a merged run from tool execution timestamps and ignores a bad thinking outlier', () => {
    const task = tool('task-1', 'TaskUpdate');
    task.timestamp = new Date('2026-09-11T02:18:46.504Z');
    const bash = tool('bash-1', 'Bash', { command: 'upload' });
    bash.timestamp = new Date('2026-09-11T02:19:18.111Z');
    const steps: ActivityStep[] = [
      { kind: 'tool', toolCall: task },
      { kind: 'thinking', message: { ...thinking('thinking-outlier', 'Uploading'), timestamp: new Date('2026-09-17T12:53:00.000Z') } },
      { kind: 'tool', toolCall: bash },
    ];
    const resultMap = new Map([
      ['task-1', {
        id: 'task-result',
        timestamp: new Date('2026-09-11T02:18:46.504Z'),
        type: 'tool_result' as const,
        role: 'assistant' as const,
        toolUseId: 'task-1',
        toolName: 'TaskUpdate',
        content: 'done',
      }],
      ['bash-1', {
        id: 'bash-result',
        timestamp: new Date('2026-09-11T02:19:19.511Z'),
        type: 'tool_result' as const,
        role: 'assistant' as const,
        toolUseId: 'bash-1',
        toolName: 'Bash',
        content: 'done',
      }],
    ]);
    const markup = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="merged">
        <ActivityGroup
          steps={steps}
          toolCalls={[task, bash]}
          mergeable
          resultMap={resultMap}
          childToolCallsByParent={new Map()}
        />
      </ToolDisplaySettingsProvider>,
    );

    expect(markup).toContain('33s');
    expect(markup).not.toContain('154h');
  });

  it('pins the ordinary tool-group icon to the first row', () => {
    const call = tool('task-top', 'TaskUpdate');
    const markup = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="expanded">
        <ToolCallGroup
          toolCalls={[call]}
          resultMap={new Map()}
          childToolCallsByParent={new Map()}
        />
      </ToolDisplaySettingsProvider>,
    );
    expect(markup).toContain('data-tool-group-icon="true"');
    expect(markup).toContain('self-start');
  });

  it('uses the standard tool icon for a single write row', () => {
    const write = tool('write-1', 'Write', { file_path: '/repo/welcome.md', content: 'hello' });
    const markup = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="merged">
        <ActivityGroup
          steps={[{ kind: 'tool', toolCall: write }]}
          toolCalls={[write]}
          mergeable
          resultMap={new Map()}
          childToolCallsByParent={new Map()}
        />
      </ToolDisplaySettingsProvider>,
    );

    expect(markup).toContain('data-tool-call-chrome="row"');
    expect(markup).toContain('aria-label="工具调用"');
    expect(markup).toContain('h-7 w-7 shrink-0');
    expect(markup).toContain('items-center gap-2');
    expect(markup).toContain('lucide-wrench');
    expect(markup).not.toContain('lucide-file-plus-2');
  });

  it('keeps a multiline Bash command on one header line with its icon at the top', () => {
    const command = "ls /tmp && python3 - <<'PY'\nprint('one')\nprint('two')\nPY";
    expect(normalizeToolHeaderSubject(command, true)).toBe(
      "ls /tmp && python3 - <<'PY' print('one') print('two') PY",
    );

    const bash = tool('bash-multiline', 'Bash', { command });
    const markup = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="merged">
        <ActivityGroup
          steps={[{ kind: 'tool', toolCall: bash }]}
          toolCalls={[bash]}
          mergeable
          resultMap={new Map()}
          childToolCallsByParent={new Map()}
        />
      </ToolDisplaySettingsProvider>,
    );
    expect(markup).toContain('data-row-tool-icon="true"');
    expect(markup).toContain('self-start');
    expect(markup).toContain('items-center gap-2');
    expect(markup).toContain('white-space:nowrap');
  });

  it('uses the current thought while streaming and a useful opening when settled', () => {
    const content = 'Diagnosis complete:\n## Inspect the renderer\n- Verify the group';
    expect(thinkingPreview(content)).toBe('Inspect the renderer');
    expect(thinkingPreview(content, { streaming: true })).toBe('Verify the group');

    const markup = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="merged">
        <ActivityGroup
          steps={[{ kind: 'thinking', message: thinking('thinking-only', content) }]}
          toolCalls={[]}
          mergeable
          resultMap={new Map()}
          childToolCallsByParent={new Map()}
        />
      </ToolDisplaySettingsProvider>,
    );
    expect(markup).toContain('aria-label="思考"');
    expect(markup).toContain('lucide-brain');
    expect(markup).toContain('h-7 w-7 shrink-0');
    expect(markup).toContain('items-center gap-2');
    expect(markup).not.toContain('lucide-wrench');
  });

  it('applies tool display modes to thinking expansion', () => {
    const message = thinking('thinking-mode', 'Inspect the renderer');
    const props = {
      steps: [{ kind: 'thinking' as const, message }],
      toolCalls: [],
      mergeable: true,
      resultMap: new Map(),
      childToolCallsByParent: new Map(),
    };

    const expanded = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="expanded">
        <ActivityGroup {...props} />
      </ToolDisplaySettingsProvider>,
    );
    expect(expanded).toContain('aria-expanded="true"');
    expect(expanded).toContain('data-thinking-content="expanded"');

    const collapsed = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="collapsed">
        <ActivityGroup {...props} />
      </ToolDisplaySettingsProvider>,
    );
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).not.toContain('data-thinking-content="expanded"');

    const activeMessage = thinking('thinking-active', 'Inspecting', true);
    const active = renderToStaticMarkup(
      <ToolDisplaySettingsProvider toolDisplayMode="collapsed">
        <ActivityGroup {...props} steps={[{ kind: 'thinking', message: activeMessage }]} />
      </ToolDisplaySettingsProvider>,
    );
    expect(active).toContain('aria-expanded="true"');
    expect(active).toContain('data-thinking-content="expanded"');
  });
});
