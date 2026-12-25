import * as React from 'react';
import { Search } from 'lucide-react';
import type { StoredApp } from '@/types';
import { AppDetailsSection, APP_DETAILS_LIST_CLASS, APP_DETAILS_ROW_CLASS } from './app-details-section';
import { ToolDescription } from './tool-description';
import { normalizeAppToolName } from '../../../../packages/app-sdk/src/tool-names.mjs';
import { toolCallPolicyKey } from '../../../../packages/app-runtime/src/tool-call-policy/identity.mjs';

export type AppDetailsMcpTool = { name: string; description?: string; disabled?: boolean; server: string; serviceId?: string; instanceId?: string; status?: string };

/** One tool list for native App contributions and MCP services. */
export function AppDetailsTools({ app, mcpTools = [], focusTool }: { app: StoredApp; focusTool?: string; mcpTools?: AppDetailsMcpTool[] }) {
  const [query, setQuery] = React.useState('');
  const appId = app.id || app.name;
  const [policies, setPolicies] = React.useState<Record<string, 'draft'>>({});
  const [policyStatus, setPolicyStatus] = React.useState<'loading' | 'ready' | 'unavailable'>('loading');
  const ready = policyStatus === 'ready';
  const [saving, setSaving] = React.useState<string | null>(null);
  const [error, setError] = React.useState('');
  const [onlyConfigured, setOnlyConfigured] = React.useState(false);
  const [retry, setRetry] = React.useState(0);
  const generation = React.useRef(0);
  const target = React.useRef<HTMLElement>(null);
  const hasTools = Boolean(app.agentTools?.length || mcpTools.length);
  React.useEffect(() => {
    const id = ++generation.current;
    setPolicyStatus('loading'); setError(''); setPolicies({}); setSaving(null);
    if (!hasTools) return;
    void window.agentDesktop.appToolCallPolicies({ appId }).then(value => {
      if (generation.current !== id) return;
      if (value === null) {
        setPolicyStatus('unavailable');
        return;
      }
      setPolicies(value);
      setPolicyStatus('ready');
    }).catch(cause => { if (generation.current === id) setError(String(cause?.message || cause)); });
    return () => { generation.current++; };
  }, [appId, app.currentVersion, app.enabled, hasTools, retry]);
  React.useEffect(() => {
    if (focusTool && ready && target.current) {
      target.current.scrollIntoView({ block: 'center' });
      target.current.querySelector('select')?.focus({ preventScroll: true });
    }
  }, [focusTool, ready, mcpTools.length]);
  const change = async (identity: NonNullable<Parameters<typeof window.agentDesktop.appToolCallPolicies>[0]['identity']>, mode: 'normal' | 'draft') => {
    const id = generation.current;
    setSaving(toolCallPolicyKey(identity)); setError('');
    try {
      const value = await window.agentDesktop.appToolCallPolicies({ appId, identity, mode });
      if (generation.current !== id) return;
      if (value === null) setPolicyStatus('unavailable');
      else setPolicies(value);
    } catch (cause) {
      if (generation.current === id) setError(cause instanceof Error ? cause.message : String(cause));
    } finally { if (generation.current === id) setSaving(null); }
  };
  const appTitle = app.displayName || app.title || app.name;
  const effects = { read: '只读', write: '写入', destructive: '破坏性操作' };
  const tools = [
    ...(app.agentTools || []).map(tool => ({
      key: `app/${tool.id}`, name: tool.name || tool.id, title: tool.title,
      identity: { kind: 'app' as const, contributionId: tool.id.startsWith(`${appId}/`) ? tool.id : `${appId}/${tool.id}` },
      description: tool.description, kind: 'App', effect: effects[tool.effect],
      source: appTitle, status: !app.enabled ? 'App 已停用' : tool.permission && !app.grants?.includes(tool.permission) ? '未授权' : '已注册',
    })),
    ...mcpTools.map(tool => ({
      key: `mcp/${tool.instanceId || ''}/${tool.server}/${tool.name}`, name: normalizeAppToolName(tool.name, app.id || app.name), title: tool.name,
      identity: { kind: 'mcp' as const, instanceId: tool.instanceId || '', server: tool.server, serviceId: tool.serviceId, toolName: tool.name },
      description: tool.description, kind: 'MCP', effect: '', source: `${appTitle} · ${tool.server}`,
      status: !app.enabled ? 'App 已停用' : tool.disabled ? '已排除' : tool.status || '可用',
    })),
  ].map(tool => {
    const { identity } = tool;
    const key = identity.kind === 'mcp' && (!identity.instanceId || !identity.serviceId) ? '' : toolCallPolicyKey(identity);
    return { ...tool, policyKey: key, configured: !!key && policies[key] === 'draft' };
  });
  if (!tools.length && !focusTool) return null;
  const matches = tools.filter(tool => (!onlyConfigured || tool.configured) && `${tool.name} ${tool.title} ${tool.description} ${tool.source}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <AppDetailsSection title="工具" count={tools.length}>
    {error && <p role="alert" className="mt-2 text-xs text-destructive">{error} <button className="underline" onClick={() => setRetry(value => value + 1)}>重新读取</button></p>}
    {focusTool && (!hasTools || ready) && !tools.some(tool => tool.policyKey === focusTool) && <p role="status" className="mt-2 text-xs text-muted-foreground">当前列表中未找到该工具</p>}
    <div className="my-4 flex flex-wrap items-center gap-3">
    <label className="min-w-36 flex flex-1 items-center gap-2 rounded-md border bg-background px-3 py-2">
      <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
      <input aria-label="搜索工具" placeholder="查找工具" className="min-w-0 flex-1 bg-transparent text-sm outline-none" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <input type="checkbox" checked={onlyConfigured} onChange={event => setOnlyConfigured(event.target.checked)} />
      仅看已配置{ready && ' (' + tools.filter(tool => tool.configured).length + ')'}
    </label>
    </div>
    <div className={APP_DETAILS_LIST_CLASS}>
      {matches.map(tool => <article key={tool.key} ref={focusTool && focusTool === tool.policyKey ? target : undefined} data-app-tool={tool.name} data-mcp-tool={tool.kind === 'MCP' ? '' : undefined} className={APP_DETAILS_ROW_CLASS + " flex-wrap"}>
        <div className="min-w-[min(100%,12rem)] flex-1">
          <h3 className="truncate font-medium leading-6" title={tool.title && tool.title !== tool.name ? `${tool.name} ｜ ${tool.title}` : tool.name}>
            <code className="text-[13px]">{tool.name}</code>
            {tool.title && tool.title !== tool.name && <><span aria-hidden="true" className="mx-2 font-normal text-muted-foreground/60">｜</span><span className="font-normal text-muted-foreground">{tool.title}</span></>}
          </h3>
          <div className="mt-1 break-words text-xs leading-6 text-muted-foreground"><ToolDescription description={tool.description || '此工具未提供描述。'} toolName={tool.name} /></div>
          <p className="mt-1 break-words text-xs text-muted-foreground">来源：{tool.source} · {tool.kind}{tool.effect && ` · ${tool.effect}`}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="text-xs leading-6 text-muted-foreground">{tool.status}</span>
          <select aria-label={`${tool.name} 调用方式`} className="h-8 max-w-32 rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
            disabled={!ready || saving !== null || !tool.policyKey}
            value={!ready || !tool.policyKey ? '' : tool.configured ? 'draft' : 'normal'}
            onChange={event => void change(tool.identity, event.target.value as 'normal' | 'draft')}>
            {(!ready || !tool.policyKey) && <option value="">{!tool.policyKey ? '服务信息不完整' : error ? '读取失败' : policyStatus === 'unavailable' ? '调用方式暂不可用' : '读取中…'}</option>}
            <option value="normal">正常调用</option><option value="draft">执行前确认</option>
          </select>
        </div>
      </article>)}
    </div>
    {!matches.length && <p className="py-4 text-sm text-muted-foreground">没有匹配的工具。</p>}
  </AppDetailsSection>;
}
