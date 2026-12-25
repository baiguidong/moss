import { expect, test } from 'bun:test';
import { countBrowserTabs, latestAutomaticRecap, moveTool, toolCapacity, toolPreferences, visibleSessionTools } from '../src/renderer-react/lib/session-tools';

const available = { workspace: true, browser: true, tasks: true, results: true, ask: true, plugins: true, status: true };

test('browser badge follows the tab strip except for the single empty placeholder', () => {
  const empty = { url: 'about:blank', isNativeBlank: false };
  const page = { url: 'https://example.com/', isNativeBlank: false };
  expect(countBrowserTabs([])).toBe(0);
  expect(countBrowserTabs([empty])).toBe(0);
  expect(countBrowserTabs([page])).toBe(1);
  expect(countBrowserTabs([page, empty])).toBe(2);
});

test('new activity temporarily overrides personal limits but never overrides permissions or physical space', () => {
  const prefs = { ...toolPreferences(), max: 1 };
  const tools = { ...available, recap: true, ask: false };
  expect(visibleSessionTools(prefs, 8, tools, false, ['tasks', 'results', 'ask', 'recap']).visible)
    .toEqual(['workspace', 'tasks', 'results', 'recap']);
  expect(visibleSessionTools(prefs, 1, tools, false, ['recap']).more).toContain('recap');
  expect(visibleSessionTools(prefs, 8, tools, false).visible).toEqual(['workspace']);
});

test('recap shortcut reads the latest main conversation summary and ignores worker summaries', () => {
  const summary = { type: 'system', subtype: 'away_summary', uuid: 'first', content: '之前的回顾' };
  expect(latestAutomaticRecap([summary, { type: 'user', content: '新的问题' }])).toBeUndefined();
  expect(latestAutomaticRecap([summary, { ...summary, uuid: 'second', content: '最新回顾' },
    { ...summary, isSidechain: true }, { ...summary, subtype: 'compact_boundary' }]))
    .toEqual({ id: 'second', text: '最新回顾' });
});

test('ordinary conversations keep unused tools inside more without filling vacant slots', () => {
  expect(visibleSessionTools(toolPreferences(), 8, { workspace: true, browser: true, ask: true, plugins: true, status: true }, false))
    .toEqual({ visible: ['workspace', 'browser', 'ask'], more: ['plugins', 'status'] });
  expect(visibleSessionTools(toolPreferences(), 8, available, true).visible)
    .toEqual(['workspace', 'browser', 'tasks', 'results', 'ask']);
});

test('overflow never changes priority or displaces the workspace', () => {
  const prefs = toolPreferences();
  expect(moveTool(prefs, 0, 3)).toBe(prefs);
  expect(moveTool(prefs, 2, 0)).toBe(prefs);
  const reordered = moveTool(prefs, 4, 1);
  expect(visibleSessionTools(reordered, 2, available, true))
    .toEqual({ visible: ['workspace', 'ask'], more: ['browser', 'tasks', 'results', 'plugins', 'status'] });
  expect(visibleSessionTools(reordered, 0, available, true).visible).toEqual([]);
  expect(visibleSessionTools(reordered, 8, available, true).visible[2]).toBe('browser');
  expect(toolPreferences(reordered)).toEqual(reordered);
});

test('settings tolerate obsolete, duplicated and corrupt values', () => {
  expect(toolPreferences({ max: -3, order: ['tasks'] }).max).toBe(1);
  expect(toolPreferences({ max: 99, order: ['ask', 'workspace', 'ask', 'removed'] }))
    .toEqual({ max: 2, order: ['workspace', 'browser', 'ask', 'tasks', 'results', 'plugins', 'outline', 'recap', 'status'] });
  expect(toolPreferences({ order: 'invalid' })).toEqual(toolPreferences());
});

test('gutter height always reserves room for the more menu and padding', () => {
  expect(toolCapacity(219)).toBe(5);
  expect(toolCapacity(218)).toBe(4);
  expect(toolCapacity(324)).toBe(8);
  expect(toolCapacity(79)).toBe(1);
  expect(toolCapacity(79, true)).toBe(0);
});
