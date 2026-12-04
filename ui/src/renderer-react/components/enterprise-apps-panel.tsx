import { useState } from 'react';
import { Building2, MessageSquarePlus, RefreshCw, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ResourceHubSearch } from '@/components/resource-hub-search';
import type { StoredApp } from '@/types';

type Props = {
  signedIn: boolean;
  onLogin(): void;
  apps: StoredApp[];
  loading: boolean;
  error: string;
  onRefresh(): void;
  onStart(app: StoredApp): void;
};

export function EnterpriseAppsPanel({ apps, loading, error, onRefresh, onStart, signedIn, onLogin }: Props) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const visible = apps.filter(app => [app.displayName, app.description, ...(app.enterprise?.tools || [])]
    .some(value => value?.toLocaleLowerCase().includes(term)));
  if (!signedIn) return <section aria-label="企业应用目录" className="grid justify-items-center gap-3 px-4 py-16 text-center text-sm">
    <Building2 className="size-6 text-muted-foreground" />
    <p>登录企业账号后，可以使用管理员发布给你的应用。</p>
    <Button size="sm" onClick={onLogin}>登录企业账号</Button>
  </section>;
  return <section className="h-full overflow-y-auto px-4 py-4 sm:px-5" aria-label="企业应用目录">
    <ResourceHubSearch value={query} onChange={setQuery} label="搜索企业应用" placeholder="搜索企业应用或工具" refresh={
      <Button variant="ghost" size="icon" className="size-8" aria-label="刷新企业应用" disabled={loading} onClick={onRefresh}>
        <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
      </Button>
    } />
    <div className="mx-auto max-w-[1140px]">
      {error ? <div role="alert" className="rounded-lg border border-border p-4 text-sm">
        <p>{error}</p><Button className="mt-2" size="sm" variant="outline" onClick={onRefresh}>重新读取</Button>
      </div> : visible.length ? <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {visible.map(app => <article key={app.id} className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-4">
          <header className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Building2 className="size-5" /></span>
            <div className="min-w-0"><h2 className="truncate text-sm font-semibold">{app.displayName}</h2>
              <span className="text-xs text-muted-foreground">企业提供{app.enterprise?.version && ' · v' + app.enterprise.version}</span>
            </div>
          </header>
          <p className="grow text-sm leading-relaxed text-muted-foreground">{app.description}</p>
          {app.enterprise && <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">{app.enterprise.tools.length} 个工具 · {app.enterprise.prompts.length} 个模板 · {app.enterprise.skills.length} 个技能</summary>
            <ul className="mt-2 grid gap-1 break-all">{[...app.enterprise.tools, ...app.enterprise.prompts, ...app.enterprise.skills].map((name, index) => <li key={index}>{name}</li>)}</ul>
          </details>}
          <div className="border-t border-border pt-3"><Button size="sm" onClick={() => onStart(app)} aria-label={'使用' + app.displayName + '开始对话'}><MessageSquarePlus className="size-4" />开始对话</Button></div>
        </article>)}
      </div> : <div role="status" className="flex flex-col items-center gap-2 py-16 text-center text-sm text-muted-foreground">
        {query ? <SearchX className="size-6" /> : <Building2 className="size-6" />}
        <span>{loading ? '正在读取企业应用…' : query ? '没有匹配的企业应用' : '当前账号没有可用的企业应用'}</span>
        {!loading && !query && <span className="text-xs">管理员发布应用并授权给你的账号后，即可在这里开始对话。</span>}
      </div>}
    </div>
  </section>;
}
