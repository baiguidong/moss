import * as React from 'react';
import type { AppMcpServiceTools, StoredApp } from '../types';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';
import { AppToolSettingsRow, appToolLoadingLabel } from './app-tool-settings-row';
import { hasMcpCatalog } from '@/lib/app-capabilities';
import { normalizeAppToolName } from '../../../../packages/app-sdk/src/tool-names.mjs';

const statusLabels = {
  'app-disabled': 'App 已停用', 'instance-disabled': '实例已停用', unauthorized: '未授权',
  disabled: '服务已停用', 'credentials-missing': '需补充凭据', unchecked: '使用时连接',
  authorized: '使用时连接', connected: '已获取', 'needs-auth': '需要授权', failed: '连接失败',
};
const needsDiscovery = (service: AppMcpServiceTools) => !hasMcpCatalog(service) && ['unchecked', 'authorized'].includes(service.status);

/** Each service loads independently so a slow connection never hides other Apps' tools. */
export function AppMcpToolRows({ app, service, onDiscovered }: { app: StoredApp; service: AppMcpServiceTools; onDiscovered?: (service: AppMcpServiceTools) => void }) {
  const [result, setResult] = React.useState<{ sourceStatus: AppMcpServiceTools['status']; sourceCheckedAt?: number; sourceStale?: boolean; value: AppMcpServiceTools } | null>(null);
  const [loading, setLoading] = React.useState(needsDiscovery(service));
  const [error, setError] = React.useState('');
  const live = React.useRef(true);
  const report = React.useRef(onDiscovered); report.current = onDiscovered;
  const eligible = needsDiscovery(service);
  const { appId, instanceId, name, revision, status, checkedAt, catalogStale } = service;
  React.useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const load = React.useCallback(async () => {
    setLoading(true); setError('');
    try {
      const next = await window.agentDesktop.inspectAppMcpTools({ appId, instanceId, name, revision });
      if (!next || next.revision !== revision) throw new Error('连接配置已变化，请重新加载。');
      if (live.current) { setResult({ sourceStatus: status, sourceCheckedAt: checkedAt, sourceStale: catalogStale, value: next }); report.current?.(next); }
    } catch (cause) {
      if (live.current) setError(cleanIpcErrorMessage(cause));
    } finally { if (live.current) setLoading(false); }
  }, [appId, instanceId, name, revision, status, checkedAt, catalogStale]);
  React.useEffect(() => { if (eligible && app.enabled) void load(); }, [eligible, app.enabled, load]);
  const current = result?.sourceStatus === status && result.sourceCheckedAt === checkedAt && result.sourceStale === catalogStale ? result.value : service;
  const available = ['unchecked', 'authorized', 'connected', 'failed', 'needs-auth'].includes(current.status);
  const label = !app.enabled ? 'App 已停用' : !available ? statusLabels[current.status] : loading ? '正在加载工具…' : error ? '加载失败' : current.catalogStale ? '目录待刷新' : statusLabels[current.status];
  const tools = current.tools.map(tool => ({ ...tool, name: normalizeAppToolName(tool.name, app.id || app.name) }));
  const emptyMessage = loading && available ? '连接后会自动展示可用工具。'
    : current.status === 'connected' ? '服务已连接，目前没有提供工具。'
      : ['needs-auth', 'unauthorized', 'credentials-missing'].includes(current.status) ? '请在 App 中完成授权或补充连接凭据。'
        : current.catalogSource === 'cache' ? '上次连接时未提供工具。使用时会更新，也可手动刷新。' : null;
  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-2 bg-muted/35 px-4 py-2 text-xs [overflow-wrap:anywhere]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h4 className="min-w-0 font-semibold text-foreground">{app.displayName || app.title || app.name} · MCP</h4>
            <code className="min-w-0 text-muted-foreground">{app.id || app.name}.{name}</code>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
            <span>{current.truncated ? `仅展示前 ${tools.length} 个工具` : !hasMcpCatalog(current) ? '首次连接后显示清单' : `${tools.length} 个工具`}</span>
            <span role="status">{label}</span>
            {current.catalogSource === 'cache' && current.checkedAt != null && <span>上次获取：{new Date(current.checkedAt).toLocaleString()}</span>}
          </div>
        </div>
        {available && app.enabled && <button type="button" disabled={loading} className="shrink-0 text-primary hover:underline disabled:opacity-50" onClick={() => void load()} aria-label={`重新加载 ${name} 工具`}>{loading ? '正在加载' : '重新加载工具'}</button>}
      </div>
      {(error || current.error) && <p role="alert" className="px-4 py-3 text-xs text-muted-foreground [overflow-wrap:anywhere]">{error || current.error}</p>}
      {tools.length > 0 ? (
        <ul className="divide-y divide-border">
          {tools.map(tool => (
            <AppToolSettingsRow
              key={tool.name}
              title={tool.name}
              description={tool.description || '此工具未提供描述。'}
              loading={appToolLoadingLabel(app)}
              status={current.status !== 'connected' || !app.enabled || current.catalogStale ? label : tool.disabled ? '已排除' : '可用'}
            />
          ))}
        </ul>
      ) : !error && !current.error && emptyMessage && <p className="px-4 py-3 text-xs text-muted-foreground">{emptyMessage}</p>}
    </section>
  );
}
