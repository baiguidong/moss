import { useEffect, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { dcClient } from '@/lib/api/client'
import { AuditLog, outcomes, verbs } from './audit-log'
import { api, type AuditEvent } from './model'
import { selectStyle } from './presentation'

const empty = { app: '', actor: '', search: '', from: '', until: '', operation: '', outcome: '' }
const size = 50

export function AuditBrowser() {
  const [draft, setDraft] = useState(empty)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<{ events: AuditEvent[]; total: number }>({ events: [], total: 0 })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [exporting, setExporting] = useState(false)
  useEffect(() => {
    let active = true
    setBusy(true)
    setError('')
    dcClient.get<typeof data>(api + '/audit?' + query + '&limit=' + size + '&offset=' + page * size)
      .then(result => { if (active) setData(result) })
      .catch(e => { if (active) { setError(e.message); setData({ events: [], total: 0 }) } })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [page, query, revision])
  function apply(filters: typeof empty) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (!value.trim()) continue
      if (key === 'from' || key === 'until') {
        const date = new Date(value + 'T00:00:00')
        if (key === 'until') date.setDate(date.getDate() + 1)
        params.set(key, String(date.getTime()))
      } else params.set(key, value.trim())
    }
    setPage(0)
    setQuery(params.toString())
    setRevision(n => n + 1)
  }
  async function download() {
    setExporting(true)
    setError('')
    try {
      const url = URL.createObjectURL(await dcClient.download(api + '/audit?' + query + '&format=csv'))
      const link = document.createElement('a')
      link.href = url
      link.download = '应用审计-' + new Date().toISOString().slice(0, 10) + '.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) { setError(e instanceof Error ? e.message : '导出失败') }
    finally { setExporting(false) }
  }
  return <div className="space-y-4">
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); apply(draft) }}>
      {([['app','应用','名称或实例编号'],['actor','操作人','姓名或用户编号'],['search','关键词','操作、会话或记录编号']] as const).map(([key,label,placeholder]) =>
        <label key={key} className="grid min-w-36 flex-1 gap-1 text-xs text-muted-foreground">{label}
          <Input type="search" placeholder={placeholder} value={draft[key]} onChange={e => setDraft({...draft,[key]:e.target.value})} />
        </label>)}
      {(['from','until'] as const).map(key => <label key={key} className="grid gap-1 text-xs text-muted-foreground">
        {key === 'from' ? '开始日期' : '结束日期'}<Input type="date" value={draft[key]} min={key === 'until' ? draft.from : undefined}
          max={key === 'from' ? draft.until || undefined : undefined} onChange={e => setDraft({...draft,[key]:e.target.value})} />
      </label>)}
      {(['operation','outcome'] as const).map(key => <select key={key} className={selectStyle} aria-label={key === 'operation' ? '操作类型' : '结果'}
        value={draft[key]} onChange={e => setDraft({...draft,[key]:e.target.value})}>
        <option value="">{key === 'operation' ? '全部操作' : '全部结果'}</option>
        {Object.entries(key === 'operation' ? verbs : outcomes).map(([v,label]) => <option key={v} value={v}>{label}</option>)}
      </select>)}
      <Button size="sm">查询</Button><Button size="sm" type="button" variant="ghost" onClick={() => { setDraft(empty); apply(empty) }}>重置</Button>
    </form>
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-auto text-xs text-muted-foreground">{busy ? '正在查询…' : '共 ' + data.total + ' 条记录'}</span>
      <Button size="icon" variant="ghost" aria-label="刷新审计" onClick={() => setRevision(n => n+1)}><RefreshCw /></Button>
      <Button size="sm" variant="outline" disabled={busy || exporting || !data.total} onClick={download}><Download />{exporting ? '正在导出…' : '导出查询结果 CSV'}</Button>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!busy && (data.events.length ? <AuditLog events={data.events} /> : <p className="py-10 text-center text-sm text-muted-foreground">没有匹配的审计记录</p>)}
    {(page > 0 || data.total > size) && <div className="flex items-center justify-end gap-3 text-sm">
      <Button size="sm" variant="outline" disabled={busy || page === 0} onClick={() => setPage(page-1)}>上一页</Button>
      第 {page+1} 页
      <Button size="sm" variant="outline" disabled={busy || (page+1)*size >= data.total} onClick={() => setPage(page+1)}>下一页</Button>
    </div>}
  </div>
}
