import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowLeft, Layers, Plus, RefreshCw, Search } from 'lucide-react'
import { useAuth } from '@/lib/hooks/use-auth'
import { dcClient, hasAnyScope } from '@/lib/api/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { InstanceDetail } from './server-apps/instance-detail'
import { MarketDetail } from './server-apps/market-detail'
import { AppCard } from './server-apps/presentation'
import {
  api,
  groupReleases,
  audienceLabel,
  needsCredential,
  hasUpdate,
  stateLabels,
  type AuditEvent,
  type Directory,
  type Instance,
  type Release,
} from './server-apps/model'

type Tab = 'market' | 'installed' | 'audit'
const labels = { market: '应用市场', installed: '已安装', audit: '审计记录' }
const outcomes: Record<string, string> = {
  ok: '成功',
  denied: '拒绝',
  error: '失败',
  started: '进行中',
  unknown: '结果待核实',
}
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
  const [apps, setApps] = useState<Instance[]>([])
  const [catalog, setCatalog] = useState(catalogDefault)
  const [directory, setDirectory] = useState<Directory | null>(null)
  const [events, setEvents] = useState<AuditEvent[]>([])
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
    const [installed, market, history, people] = await Promise.allSettled([
      manage ? dcClient.get<{ apps: Instance[] }>(api) : { apps: [] },
      install ? dcClient.get<typeof catalogDefault>(api + '/market') : catalogDefault,
      audit ? dcClient.get<{ events: AuditEvent[] }>(api + '/audit') : { events: [] },
      publish ? dcClient.get<Directory>(api + '/audience-options') : null,
    ])
    if (serial !== request.current) return
    setApps(installed.status === 'fulfilled' ? installed.value.apps : [])
    setCatalog(market.status === 'fulfilled' ? market.value : catalogDefault)
    setEvents(history.status === 'fulfilled' ? history.value.events : [])
    setDirectory(people.status === 'fulfilled' ? people.value : null)
    setErrors(
      [installed, market, history, people].flatMap((result, i) =>
        result.status === 'rejected'
          ? [['已安装应用', '应用市场', '审计记录', '授权目录'][i] + ' · ' + result.reason.message]
          : [],
      ),
    )
    setLoading(false)
  }, [install, manage, audit, publish])
  useEffect(() => {
    void refresh()
    return () => {
      request.current++
    }
  }, [refresh])
  function navigate(next: Tab, item?: string, versions = false) {
    setParams({ tab: next, ...(item && { id: item }), ...(versions && { panel: 'versions' }) })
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
          ['tools', 'MCP 工具'],
          ['prompts', '提示模板'],
          ['skills', 'Skill'],
        ]
      : tab === 'installed'
        ? [['all', '全部状态'], ['update', '可更新'], ...Object.entries(stateLabels)]
        : [['all', '全部结果'], ...Object.entries(outcomes)]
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
  const instanceNames = new Map(apps.map((app) => [app.instanceId, app.displayName]))
  const peopleNames = new Map(directory?.users.map(person => [person.id, person.name]))
  const visibleEvents = events.filter(
    (e) =>
      matches(query, e.operation, e.user_id, peopleNames.get(e.user_id) || '', e.instance_id, instanceNames.get(e.instance_id) || '') &&
      (filter === 'all' || e.outcome === filter),
  )
  const count =
    tab === 'market' ? visibleProducts.length : tab === 'installed' ? visibleApps.length : visibleEvents.length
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
            ? 'mx-auto max-w-3xl space-y-6 px-4 py-5 sm:px-8'
            : 'mx-auto max-w-[1180px] space-y-5 px-4 py-5 sm:px-6'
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
              <TabsList aria-label="App 来源">
                {tabs.map((key) => (
                  <TabsTrigger key={key} value={key} disabled={busy}>
                    {labels[key]}
                    {key === 'installed' ? ' ' + apps.length : ''}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <label className="relative min-w-32 max-w-sm flex-1">
              <Search aria-hidden className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                className="pl-9"
                type="search"
                aria-label="搜索"
                placeholder={tab === 'audit' ? '搜索员工、应用或操作' : '搜索应用名称或描述'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            {reload}
            {tab === 'installed' && install && (
              <Button size="sm" className="ml-auto" onClick={() => navigate('market')}>
                <Plus />
                添加应用
              </Button>
            )}
          </div>
        )}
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
            市场离线，当前显示上次验签的发行版本。连接恢复后可安装和准备市场版本。
          </p>
        )}
        {detail ? (
          versions ? (
            <MarketDetail
              key={id}
              releases={versions}
              instances={apps.filter((a) => a.id === id)}
              disabled={locked || catalog.offline}
              open={(key, versions) => navigate('installed', key, versions)}
              install={(release, instanceName) =>
                mutate(async () => {
                  const result = await dcClient.post<{ instanceId: string }>(api + '/install', {
                    id: release.id,
                    version: release.version,
                    instanceName,
                  })
                  navigate('installed', result.instanceId)
                })
              }
            />
          ) : instance ? (
            <InstanceDetail
              showVersions={params.get('panel') === 'versions'}
              canPreview={hasAnyScope(scopes, ['sessions:create'])}
              key={instance.instanceId}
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
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="group" aria-label="筛选" className="flex flex-wrap gap-1">
                {filters.map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={filter === value}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium ${filter === value ? 'bg-primary/12 text-primary' : 'text-muted-foreground hover:bg-muted'}`}
                    onClick={() => setFilter(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-muted-foreground">
                {count} {tab === 'audit' ? '条记录 · 最近 100 条' : tab === 'installed' ? '个应用' : '款应用'}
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
            ) : tab === 'audit' ? (
              <div className="overflow-x-auto rounded-lg border bg-card">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      {['时间', '应用', '操作人', '操作', '结果'].map((l) => (
                        <th className="p-3 font-medium" key={l}>
                          {l}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEvents.map((e) => (
                      <tr key={e.id} className="border-t">
                        <td className="whitespace-nowrap p-3">
                          {new Date(Number(e.created_at)).toLocaleString()}
                        </td>
                        <td className="p-3">{instanceNames.get(e.instance_id) || e.instance_id}</td>
                        <td className="p-3">{peopleNames.get(e.user_id) || e.user_id}</td>
                        <td className="p-3">{e.operation}</td>
                        <td className="whitespace-nowrap p-3">{outcomes[e.outcome] || e.outcome}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,265px),1fr))]">
                {tab === 'market'
                  ? visibleProducts.map(([app, ...others]) => (
                      <AppCard
                        key={app.id}
                        app={app}
                        note={apps.some(a => a.id === app.id) ? '已安装 · 查看管理' : `${1 + others.length} 个发行版本`}
                        onOpen={() => navigate(tab, app.id)}
                      />
                    ))
                  : visibleApps.map((app) => (
                      <AppCard
                        key={app.instanceId}
                        app={app}
                        note={[
                          app.pending
                            ? '待发布 ' + app.pending.version
                            : hasUpdate(app, products.get(app.id)?.[0])
                              ? '可更新'
                              : '',
                          app.state === 'published' ? audienceLabel(app.audience)
                            : needsCredential(app) ? '员工不可见 · 待配置' : '员工不可见',
                          stateLabels[app.state],
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        onOpen={() => navigate(tab, app.instanceId)}
                      />
                    ))}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
