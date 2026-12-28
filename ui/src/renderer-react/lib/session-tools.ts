import type { AgentEvent, BrowserTabState, PresentationSnapshot, SessionDetail } from '@/types';

export const toolOrder = ['workspace', 'browser', 'tasks', 'results', 'ask', 'plugins', 'outline', 'recap', 'status'] as const;
export type SessionTool = typeof toolOrder[number];
export type AuxiliaryView = Exclude<SessionTool, 'workspace' | 'browser' | 'results' | 'plugins'> | 'settings';
export type ToolPreferences = { order: SessionTool[]; max: number };

export function toolPreferences(value?: unknown): ToolPreferences {
  const defaults = { order: [...toolOrder], max: 5 };
  if (!value || typeof value !== 'object') return defaults;
  const { order, max } = value as Partial<ToolPreferences>;
  if (!Array.isArray(order) || typeof max !== 'number' || !Number.isInteger(max)) return defaults;
  const known = new Set<SessionTool>(['workspace', ...order.filter(id => toolOrder.includes(id))]);
  const ranked = [...known];
  if (!known.has('browser')) ranked.splice(1, 0, 'browser');
  return {
    max: Math.min(known.size, Math.max(1, max)),
    order: [...ranked, ...toolOrder.filter(id => !ranked.includes(id))],
  };
}

export function countBrowserTabs(tabs: Pick<BrowserTabState, 'url' | 'isNativeBlank'>[]) {
  // A fresh session and closing the last tab both leave a single empty page.
  if (tabs.length === 1 && tabs[0]?.url === 'about:blank' && !tabs[0].isNativeBlank) return 0;
  return tabs.length;
}

export function moveTool(settings: ToolPreferences, from: number, to: number) {
  const order = [...settings.order];
  if (from < 1 || to < 1 || !order[from] || !order[to] || from === to) return settings;
  order.splice(to, 0, order.splice(from, 1)[0]!);
  return { ...settings, order };
}

export function toolCapacity(height: number, touch = false) {
  const step = (touch ? 44 : 32) + 3;
  return Math.max(0, Math.floor((height - 12 + 3) / step) - 1);
}

export function visibleSessionTools(settings: ToolPreferences, capacity: number,
  available: Partial<Record<SessionTool, boolean>>, pluginBound: boolean, promoted: SessionTool[] = []) {
  const priority = new Set<SessionTool>(['workspace', ...promoted]);
  const candidates = settings.order.filter((id, index) => available[id] &&
    (priority.has(id) || (index < settings.max && (id !== 'plugins' || pluginBound))));
  const fitting = new Set([...candidates.filter(id => priority.has(id)), ...candidates.filter(id => !priority.has(id))].slice(0, capacity));
  const visible = candidates.filter(id => fitting.has(id));
  const more = settings.order.filter(id => available[id] && !visible.includes(id));
  return { visible, more };
}

export function latestAutomaticRecap(history: readonly AgentEvent[] = []) {
  const item = history.findLast(event => !event.isSidechain && event.parent_tool_use_id == null && (
    (event.type === 'user' && !event.isMeta && !event.isCompactSummary) ||
    (event.type === 'system' && event.subtype === 'away_summary' && typeof event.content === 'string' && event.content.trim())
  ));
  return item?.subtype === 'away_summary' && !item.dismissed ? {
    id: String(item.uuid || item.timestamp || item.content), text: String(item.content),
    ...(item.timestamp ? { timestamp: String(item.timestamp) } : {}),
    ...(item.turns ? { turns: Number(item.turns) } : {}),
    ...(item.incomplete ? { incomplete: true } : {}),
  } : undefined;
}

export function hasBoundPlugins(session: SessionDetail | null) {
  return Boolean(session && (session.assistantName || session.skillIds?.length || session.appIds?.length
    || session.appServiceIds?.length || session.connectorIds?.length));
}

export function countResults(snapshot: PresentationSnapshot | null) {
  return snapshot?.resources.filter(item => item.kind !== 'collection'
    && item.source.type !== 'browser-tab' && item.isResult !== false).length ?? 0;
}
