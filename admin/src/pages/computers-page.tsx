import { useCallback, useEffect, useRef, useState } from 'react'
import { Cloud, Monitor, Network, RefreshCw, Search, SlidersHorizontal } from 'lucide-react'
import { DashboardLayout } from '@/components/dashboard-layout'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { dcClient, hasScope } from '@/lib/api/client'
import { useAuth } from '@/lib/hooks/use-auth'
import { CloudWorkers } from './cloud-workers'
import { ComputerControls, ExecutionPolicy } from './computer-controls'
import { computers, environmentStates, workerName, type Inventory } from './computer-inventory'

export default function ComputersPage() {
  const { scopes, user } = useAuth()
  const [tab, setTab] = useState('cloud')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [selected, setSelected] = useState('')
  const [data, setData] = useState<Inventory>()
  const [error, setError] = useState('')
  const seq = useRef(0)
  const refresh = useCallback(async () => {
    const request = ++seq.current
    try {
      const result = await dcClient.get<Inventory>('/api/v1/hosts/inventory')
      if (request === seq.current) { setData(result); setError('') }
    } catch (e) { if (request === seq.current) setError(String(e)) }
  }, [])
  useEffect(() => {
    void refresh()
    const timer = setInterval(refresh, 15000)
    return () => { ++seq.current; clearInterval(timer) }
  }, [refresh])
  const cloud = tab === 'cloud'
  const rows = data ? computers(data, cloud) : []
  const detail = rows.find(row => row.id === selected)
  const needle = query.trim().toLowerCase()
  const filtered = rows.filter(row => (status === 'all' || (status === 'online' ? row.host?.online : row.host && !row.host.online)) &&
    [row.name, row.owner, row.id, row.environment?.workerId].some(field => field?.toLowerCase().includes(needle)))
  const admin = hasScope(scopes, 'admin:users')
  return <DashboardLayout title="工作电脑">
    <Tabs value={tab} onValueChange={value => { setTab(value); setSelected(''); setQuery(''); setStatus('all') }}>
      <TabsList className="max-w-full flex-wrap h-auto justify-start">
        <TabsTrigger value="cloud"><Cloud />云电脑</TabsTrigger><TabsTrigger value="desktop"><Monitor />个人主机</TabsTrigger>
        {data?.manageWorkers && <TabsTrigger value="workers"><Network />Worker 节点</TabsTrigger>}
        {hasScope(scopes, 'admin:settings') && <TabsTrigger value="policy"><SlidersHorizontal />执行策略</TabsTrigger>}
      </TabsList>
    </Tabs>
    {error && <p role="alert" className="my-3 text-sm text-destructive">{error}</p>}
    {tab === 'workers' ? <CloudWorkers environments={data?.environments || []} /> : tab === 'policy' ? <ExecutionPolicy /> : <>
      <div className="my-5 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 rounded-md border px-3 py-1.5"><Search className="size-4 text-muted-foreground"/><input aria-label="搜索电脑" placeholder="搜索成员、电脑或节点" className="w-44 bg-transparent text-sm outline-none" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <select className="rounded-md border bg-background px-2 py-1.5 text-sm" aria-label="连接状态" value={status} onChange={e => setStatus(e.target.value)}><option value="all">全部连接状态</option><option value="online">在线</option><option value="offline">离线</option></select>
        <span className="mr-auto text-xs text-muted-foreground">{admin ? '可管理成员' : '我的电脑'} · {filtered.length} 台</span>
        <Button size="sm" variant="outline" onClick={() => void refresh()}><RefreshCw />刷新</Button>
      </div>
      {cloud && data && !data.cloudAvailable && <p role="status" className="mb-3 text-sm text-muted-foreground">环境清单暂不可用，当前显示已登记的电脑。</p>}
      <div className="overflow-x-auto rounded-lg border"><table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{['电脑','所属成员',cloud ? 'Worker 节点' : '系统','连接状态','版本',''].map(label => <th scope="col" key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead>
        <tbody>{filtered.map(row => <tr key={row.id} className="border-t hover:bg-muted/30">
          <td className="px-4 py-3 font-medium">{row.name}</td><td className="px-4">{row.owner}</td>
          <td className="px-4">{cloud ? workerName(row.environment?.workerId) : row.host?.platform}</td>
          <td className="px-4"><span className="inline-flex items-center gap-2"><i className={'size-2 rounded-full '+(row.host?.online ? 'bg-emerald-500' : 'bg-muted-foreground/40')}/>{row.host ? row.host.online ? '在线' : '离线' : '未上报'}</span></td>
          <td className="px-4 tabular-nums">{row.host?.version || row.environment?.version || '—'}</td>
          <td className="px-4 text-right"><Button size="sm" variant="ghost" onClick={() => setSelected(row.id)}>查看</Button></td></tr>)}</tbody>
      </table>{!filtered.length && <p className="p-8 text-center text-sm text-muted-foreground">{!data ? error ? '加载失败，请刷新重试' : '加载中…' : '没有符合条件的电脑'}</p>}</div>
      <Sheet open={!!detail} onOpenChange={open => { if (!open) setSelected('') }}>
        {detail && <SheetContent className="w-full overflow-y-auto sm:max-w-xl"><SheetHeader><SheetTitle>{detail.name}</SheetTitle><SheetDescription>{detail.owner} · {cloud ? '云电脑' : '个人主机'}</SheetDescription></SheetHeader>
          <div className="space-y-5 px-4 pb-6 text-sm"><dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
            <dt>电脑 ID</dt><dd className="break-all font-mono text-xs">{detail.id}</dd>
            {detail.environment && <><dt>Worker 节点</dt><dd>{workerName(detail.environment.workerId)}</dd><dt>环境状态</dt><dd>{environmentStates[detail.environment.state] || detail.environment.state}</dd>
            <dt>环境登记版本</dt><dd>{detail.environment.version || '未知'}</dd>
            {detail.environment.autoUpgrade?.targetVersion && <><dt>目标版本</dt><dd>{detail.environment.autoUpgrade.targetVersion}</dd></>}
            {detail.environment.autoUpgrade && <><dt>自动升级</dt><dd>{detail.environment.autoUpgrade.status === 'current' ? '已是目标版本' : detail.environment.autoUpgrade.status === 'paused' ? '已暂停' : '等待中'} · {detail.environment.autoUpgrade.reason}</dd></>}</>}
            <dt>Host 上报版本</dt><dd>{detail.host?.version || '尚未上报'}</dd>
            <dt>最后心跳</dt><dd>{detail.host ? new Date(detail.host.lastSeen).toLocaleString() : '尚未上报'}</dd></dl>
            {detail.host && <ComputerControls key={detail.id} host={detail.host} admin={admin} scopes={scopes} own={detail.host.userId === user?.id} refresh={refresh} />}
          </div></SheetContent>}
      </Sheet>
    </>}
  </DashboardLayout>
}
