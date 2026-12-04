import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowLeft, Layers, Plus, RefreshCw, Search } from 'lucide-react'
import { useAuth } from '@/lib/hooks/use-auth'
import { dcClient, hasAnyScope } from '@/lib/api/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { InstanceDetail } from './server-apps/instance-detail'
import { InstalledConfigurations } from './server-apps/installed-configurations'
import { MarketAction, MarketDetail } from './server-apps/market-detail'
import { toast } from 'sonner'
import { AuditBrowser } from './server-apps/audit-browser'
import { AppCard, AppIcon, selectStyle } from './server-apps/presentation'
import {
  api,
  groupReleases,
  audienceLabel,
  needsCredential,
  hasUpdate,
  stateLabels,
  type Audience,
  type Directory,
  type Instance,
  type Release,
} from './server-apps/model'

type Tab = 'market' | 'installed' | 'audit'
const labels = { market: '应用市场', installed: '已安装', audit: '审计记录' }
const catalogDefault = { apps: [] as Release[], offline: false }
function matches(query: string, ...values: string[]) {
  return values.join(' ').toLowerCase().includes(query.trim().toLowerCase())
}

export default function ServerAppsPage() {
  const { user, scopes } = useAuth()
  const can = (scope: string) => hasAnyScope(scopes, ['admin:settings', 'server-apps:' + scope])
  const admin = user?.role === 'admin' || user?.roles.some(role => role.systemKey === 'admin')
  const install = !!admin && can('install'),
    publish = can('publish'),
    configure = can('configure'),
    audit = can('audit')
  const manage = install || configure || publish
  const tabs: Tab[] = []
  if (manage) tabs.push('installed')
  if (install) tabs.push('market')
  if (audit) tabs.push('audit')
  const [params, setParams] = useSearchParams()
  const tab = tabs.find((key) => key === params.get('tab')) || tabs[0]
  const id = params.get('id')
  const showAudit = tab === 'audit'
  const [apps, setApps] = useState<Instance[]>([])
  const [catalog, setCatalog] = useState(catalogDefault)
  const [directory, setDirectory] = useState<Directory | null>(null)
  const zipInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [actionError, setActionError] = useState('')
  const request = useRef(0)
  const mutating = useRef(false)
  const refresh = useCallback(async () => {
    const serial = ++request.current
    setLoading(true)
    if (showAudit) {
      setLoading(false)
      setErrors([])
      return
    }
    const [installed, market, people] = await Promise.allSettled([
      manage ? dcClient.get<{ apps: Instance[] }>(api) : { apps: [] },
      install ? dcClient.get<typeof catalogDefault>(api + '/market') : catalogDefault,
      publish ? dcClient.get<Directory>(api + '/audience-options') : null,
    ])
    if (serial !== request.current) return
    setApps(installed.status === 'fulfilled' ? installed.value.apps : [])
    setCatalog(market.status === 'fulfilled' ? market.value : catalogDefault)
    setDirectory(people.status === 'fulfilled' ? people.value : null)
    setErrors(
      [installed, market, people].flatMap((result, i) =>
        result.status === 'rejected'
          ? [['已安装应用', '应用市场', '授权目录'][i] + ' · ' + result.reason.message]
          : [],
      ),
    )
    setLoading(false)
  }, [install, manage, showAudit, publish])
  useEffect(() => {
    void refresh()
    return () => {
      request.current++
    }
  }, [refresh])
  function navigate(next: Tab, item?: string, panel?: 'versions' | 'settings' | 'configs') {
    setParams({ tab: next, ...(item && { id: item }), ...(panel && { panel }) })
    setQuery('')
    setFilter('all')
    setActionError('')
  }
  async function mutate(operation: () => Promise<unknown>) {
    if (mutating.current) return false
    mutating.current = true
    setBusy(true)
    setActionError('')
    try {
      await operation()
      return true
    } catch (e) {
      setActionError(e instanceof Error ? e.message : '操作失败')
      return false
    } finally {
      await refresh()
      mutating.current = false
      setBusy(false)
    }
  }
  function action(app: Instance, verb: string, body?: Record<string, unknown>) {
    return mutate(async () => {
      await dcClient.post(api + '/' + app.instanceId + '/' + verb, { ...body, expectedRevision: app.revision })
      if (verb === 'uninstall') navigate('installed')
      if (verb === 'configure' || verb === 'audience' || verb === 'tool-audience') toast.success(verb === 'configure' ? '密钥已保存' : '使用范围已保存')
    })
  }
  function installRelease(release: Release, instanceName?: string, audience?: Audience, sourceInstance?: string) {
    return mutate(async () => {
      const result = await dcClient.post<{ instanceId: string }>(api + '/install', {
        id: release.id, version: release.version, instanceName, audience, sourceInstance,
      })
      navigate('installed', result.instanceId, 'settings')
    })
  }
  function upload(file: File) {
    return mutate(async () => {
      if (!/\.zip$/i.test(file.name) || file.size > 10 * 1024 * 1024) throw Error('请选择不超过 10 MiB 的 ZIP 安装包')
      const result = await dcClient.uploadZip<{ instanceId: string; staged?: boolean }>(api + '/import', file)
      navigate('installed', result.instanceId, result.staged ? 'versions' : 'settings')
    })
  }
  const products = groupReleases(catalog.apps)
  const versions = tab === 'market' && id ? products.get(id) : undefined
  const instance = tab === 'installed' && id ? apps.find((a) => a.instanceId === id) : undefined
  const detail = !!id && tab !== 'audit'
  const locked = busy || loading
  const filters =
    tab === 'market'
      ? [
          ['all', '全部应用'],
          ...([['tools', 'MCP 工具'], ['prompts', '提示模板'], ['skills', 'Skill']] as const)
            .filter(([key]) => Array.from(products.values()).some(([app]) => app[key].length > 0)),
        ]
      : tab === 'installed'
        ? [['all', '全部状态'], ['update', '可更新'], ...Object.entries(stateLabels)]
        : []
  const visibleProducts = Array.from(products.values()).filter(
    ([app]) =>
      matches(query, app.id, app.displayName, app.description) &&
      (filter === 'all' || !!app[filter as 'tools' | 'prompts' | 'skills']?.length),
  )
  const visibleApps = apps.filter(
    (app) =>
      matches(query, app.id, app.displayName, app.description) &&
      (filter === 'all' ||
        filter === app.state ||
        (filter === 'update' && hasUpdate(app, products.get(app.id)?.[0]))),
  )
  const installedProducts = new Map<string, Instance[]>()
  for (const app of apps) {
    const group = installedProducts.get(app.id) || []
    if (app.instanceName) group.push(app)
    else group.unshift(app)
    installedProducts.set(app.id, group)
  }
  const visibleInstalled = [...new Set(visibleApps.map(app => app.id))].map(id => installedProducts.get(id)!)
  const count = tab === 'market' ? visibleProducts.length : visibleInstalled.length
  const marketProps = (release: Release) => ({
    instances: installedProducts.get(release.id) || [], disabled: locked || catalog.offline,
    update: (app: Instance, target: Release) => mutate(async () => {
      await dcClient.post(api + '/' + app.instanceId + '/stage', { version: target.version, expectedRevision: app.revision })
      navigate('installed', app.instanceId, 'versions')
    }),
    install: installRelease, open: (id: string, panel: 'versions' | 'configs') => navigate('installed', id, panel),
  })
  const reload = (
    <Button
      size="icon"
      variant="ghost"
      title="刷新"
      aria-label="刷新"
      disabled={locked}
      onClick={() => {
        setActionError('')
        void refresh()
      }}
    >
      <RefreshCw className={loading ? 'animate-spin' : ''} />
    </Button>
  )
  if (!tab) return <main className="p-6 text-sm">当前账号没有服务端应用管理权限。</main>
  return (
    <main className="min-w-0 flex-1 overflow-auto">
      <div
        className={
          detail
            ? 'mx-auto w-full max-w-6xl space-y-5 px-4 py-4 sm:px-8'
            : 'w-full space-y-4 px-4 py-4 sm:px-6'
        }
      >
        {detail ? (
          <nav aria-label="应用详情导航" className="flex items-center justify-between">
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => navigate(tab)}>
              <ArrowLeft />
              {labels[tab]}
            </Button>
            {reload}
          </nav>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Tabs value={tab} onValueChange={(value) => navigate(value as Tab)}>
              <TabsList className="app-tabs" aria-label="服务端应用">
                {tabs.map((key) => (
                  <TabsTrigger key={key} value={key} disabled={busy}>
                    {labels[key]}
                    {key === 'installed' ? ' ' + installedProducts.size : ''}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
        )}
        {!detail && tab !== 'audit' && <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-32 max-w-sm flex-1">
              <Search aria-hidden className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                className="pl-9"
                type="search"
                aria-label="搜索"
                placeholder="搜索应用名称或描述"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select aria-label="筛选" className={selectStyle} value={filter} onChange={e => setFilter(e.target.value)}>
              {filters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            {reload}
            {tab === 'installed' && install && (
              <>
              <input type="file" aria-label="选择服务端应用 ZIP" accept=".zip,application/zip" className="hidden" ref={zipInput}
                onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file) }} />
              <Button size="sm" disabled={locked} className="ml-auto" onClick={() => zipInput.current?.click()}>
                <Plus />
                添加应用
              </Button></>
            )}
          </div>}
        {actionError && (
          <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {actionError}
          </p>
        )}
        {errors.map((message) => (
          <p role="alert" key={message} className="text-sm text-destructive">
            {message}
          </p>
        ))}
        {catalog.offline && tab !== 'audit' && (
          <p role="status" className="text-sm text-muted-foreground">
            市场离线，当前显示上次验签的发行版本。连接恢复后可安装或更新应用。
          </p>
        )}
        {detail ? (
          versions ? (
            <MarketDetail
              key={id}
              releases={versions}
              {...marketProps(versions[0])}
            />
          ) : instance ? (
            <InstanceDetail
              initialPanel={params.get('panel')}
              canPreview={hasAnyScope(scopes, ['sessions:create'])}
              setTab={panel => setParams({ tab: 'installed', id: instance.instanceId, panel }, { replace: true })}
              key={instance.instanceId}
              configurations={<InstalledConfigurations
                releases={[...(products.get(instance.id) || []), ...(!products.get(instance.id)?.some(r => r.version === instance.version) ? [instance] : [])]}
                instances={installedProducts.get(instance.id) || []} directory={directory} currentId={instance.instanceId}
                canInstall={install} offline={catalog.offline} disabled={locked} error={actionError}
                install={(release, name, scope) => installRelease(release, name, scope, instance.instanceId)}
                open={(id, versions) => navigate('installed', id, versions ? 'versions' : 'settings')} />}
              app={instance}
              releases={products.get(instance.id) || []}
              access={{ install, publish, configure, audit }}
              directory={directory}
              busy={locked}
              offline={catalog.offline}
              act={(verb, body) => action(instance, verb, body)}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{loading ? '正在读取应用…' : '此应用当前不可用。'}</p>
          )
        ) : tab === 'audit' ? <AuditBrowser /> : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {count} {tab === 'installed' ? '个应用' : '款应用'}
              </span>
            </div>
            {count === 0 ? (
              <div
                role="status"
                className="grid justify-items-center gap-3 py-16 text-sm text-muted-foreground"
              >
                <Layers className="size-7" />
                {loading ? '正在读取…' : query || filter !== 'all' ? '没有匹配的结果' : '暂无' + labels[tab]}
              </div>

            ) : tab === 'installed' ? (
              <ul className="divide-y rounded-lg border bg-card">{visibleInstalled.map(group => { const app = group[0]; return <li key={app.id}>
                <button type="button" aria-label={'查看 ' + app.displayName} onClick={() => navigate('installed', app.instanceId, group.length > 1 ? 'configs' : undefined)}
                  className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-md px-4 py-3 text-left hover:bg-muted/60 sm:grid-cols-[auto_minmax(12rem,2fr)_minmax(6rem,1fr)_minmax(6rem,1fr)]">
                  <AppIcon id={app.id} />
                  <span className="min-w-0"><strong className="block truncate text-sm">{app.displayName}</strong>
                    <small className="text-muted-foreground">v{app.version}{app.pending ? ' · 待发布 ' + app.pending.version : hasUpdate(app, products.get(app.id)?.[0]) ? ' · 可更新' : ''}</small>
                  </span>
                  <span className="col-start-2 truncate text-xs text-muted-foreground sm:col-start-auto">{group.length > 1 ? group.length + ' 份配置' : audienceLabel(app.audience)}</span>
                  <span className="col-start-2 text-xs sm:col-start-auto">{group.length > 1 ? '查看配置' : stateLabels[app.state]}{group.length === 1 && needsCredential(app) && ' · 待配置密钥'}</span>
                </button>
              </li>})}</ul>
            ) : (
              <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,265px),1fr))]">
                {visibleProducts.map(([app]) => (
                      <AppCard
                        key={app.id}
                        app={app}
                        onOpen={() => navigate(tab, app.id)}
                      ><MarketAction release={app} {...marketProps(app)} /></AppCard>
                    ))}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
