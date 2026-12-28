import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { normalizeSessionPrompt, normalizeSessionSlashPrompt } from '../src/shared/session-normalization.mjs';

test('preserve indentation in pasted prompts while ignoring blank input', () => {
  const text = '    check\n@@ -1 +1 @@\n-\tbefore\n+\tafter\n';
  expect(normalizeSessionPrompt(text)).toBe(text);
  expect(normalizeSessionPrompt(' \n\t')).toBe('');
  expect(normalizeSessionPrompt(null)).toBe('');
});

test('runtime slash commands keep a leading slash and their own arguments', () => {
  expect(normalizeSessionSlashPrompt('/review HEAD~1..HEAD')).toBe('/review HEAD~1..HEAD');
  expect(normalizeSessionSlashPrompt(' /CODE-REVIEW\t src/widget.ts ')).toBe('/review src/widget.ts');
  expect(normalizeSessionSlashPrompt('/init')).toBe('/init');
  expect(normalizeSessionSlashPrompt('/compact 保留接口决定\n和验证结果')).toBe('/compact 保留接口决定\n和验证结果');
  expect(normalizeSessionSlashPrompt('/compactness')).toBeNull();
  expect(normalizeSessionSlashPrompt('How does /compact work?')).toBeNull();
});

const source = readFileSync(new URL('../src/renderer-react/components/chat-area.tsx', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../src/renderer-react/App.tsx', import.meta.url), 'utf8');
const mainSource = readFileSync(new URL('../src/main.mjs', import.meta.url), 'utf8');
const workspaceSelectorSource = readFileSync(new URL('../src/renderer-react/components/workspace-selector.tsx', import.meta.url), 'utf8');

describe('chat composer mode placement', () => {
  test('offers intent selection from the new-session add menu', () => {
    const activeComposer = source.slice(
      source.indexOf('{!isHomeComposer && ('),
      source.indexOf('{isHomeComposer && ('),
    );
    const newSessionComposer = source.slice(
      source.indexOf('{isHomeComposer && ('),
      source.indexOf('function HomeLanding'),
    );
    const addMenu = source.slice(
      source.indexOf('const newSessionAddMenu'),
      source.indexOf('\n  return (', source.indexOf('const newSessionAddMenu')),
    );

    expect(activeComposer).not.toContain('模式：');
    expect(activeComposer).not.toContain('onComposerIntentChange(option.id)');
    expect(newSessionComposer).not.toContain('模式：');
    expect(newSessionComposer).toContain('{newSessionAddMenu}');
    expect(addMenu).toContain('<span>模式</span>');
    expect(addMenu).toContain('onComposerIntentChange(option.id)');
  });

  test('keeps computer selection outside the new-session composer', () => {
    const activeComposer = source.slice(
      source.indexOf('{!isHomeComposer && ('),
      source.indexOf('{isHomeComposer && ('),
    );
    const newSessionComposer = source.slice(
      source.indexOf('{isHomeComposer && ('),
      source.indexOf('function HomeLanding'),
    );
    const homeLanding = source.slice(
      source.indexOf('function HomeLanding'),
      source.indexOf('export function ChatArea'),
    );

    expect(activeComposer).not.toContain('选择工作电脑');
    expect(newSessionComposer).not.toContain('选择工作电脑');
    expect(newSessionComposer).toContain('<WorkspaceSelector');
    expect(newSessionComposer).not.toContain('title="选择文件"');
    expect(newSessionComposer).not.toContain('title="选择目录"');
    expect(newSessionComposer).not.toContain("onNewSessionModeChange?.('remote-direct')");
    expect(homeLanding).not.toContain('rounded-full border px-6 py-3');
  });

  test('splits resource selection into the current add-menu actions', () => {
    const addMenu = source.slice(
      source.indexOf('const newSessionAddMenu'),
      source.indexOf('\n  return (', source.indexOf('const newSessionAddMenu')),
    );
    const newSessionComposer = source.slice(
      source.indexOf('{isHomeComposer && ('),
      source.indexOf('function HomeLanding'),
    );

    for (const label of ['添加文件', '模式', '专家', '技能']) {
      expect(addMenu).toContain(`>${label}</span>`);
    }
    expect(addMenu).toContain('连接器');
    expect(addMenu).toContain('DropdownMenuSubTrigger');
    expect(addMenu).toContain("style={{ overflow: 'visible' }}");
    expect(addMenu).not.toContain('<ChevronRight');
    expect(newSessionComposer).toContain('triggerVisible');
    expect(newSessionComposer).not.toContain('模式：');
  });

  test('shows a selected workspace only in the workspace trigger', () => {
    const newSessionComposer = source.slice(
      source.indexOf('{isHomeComposer && ('),
      source.indexOf('function HomeLanding'),
    );

    expect(newSessionComposer).not.toContain('{workspace && (');
    expect(workspaceSelectorSource).not.toContain('不使用工作空间');
    expect(workspaceSelectorSource).toContain('side="top"');
  });

  test('defaults new sessions to local and forwards the selected mode at creation', () => {
    expect(appSource).toContain("React.useState<'local' | 'remote-direct'>('local')");
    expect(appSource).toContain("          newSessionAgentMode,");
    expect(appSource).toContain('agentMode: \'local\' | \'remote-direct\' = \'local\'');
    expect(mainSource).toContain('agentMode: payload.agentMode');
  });
});
