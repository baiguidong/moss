import { useCallback, useEffect, useState } from 'react'
import { dcClient } from '@/lib/api/client'
import { Button } from '@/components/ui/button'

import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { type Environment, workerName } from './computer-inventory'

type Worker = { id: string; endpoint: string; capacity: number; assigned: number; accepting: number; online: boolean }
const route = '/api/v1/admin/cloud-workers'

export function CloudWorkers({ environments }: { environments: Environment[] }) {
  const [selected, setSelected] = useState('')
  const [nodes, setNodes] = useState<Worker[]>([])
  const [error, setError] = useState('')
  const [issued, setIssued] = useState<{ ticket: string; expires: number } | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!issued) return
    const timer = window.setTimeout(() => setIssued(null), Math.max(0, issued.expires - Date.now()))
    return () => window.clearTimeout(timer)
  }, [issued])
  async function issueTicket() {
    setBusy(true)
    try {
      setIssued(await dcClient.post<{ ticket: string; expires: number }>(route + '/tickets', {}))
      setCopied(false)
      setError('')
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  const [busy, setBusy] = useState(false)
  const refresh = useCallback(async () => setNodes(await dcClient.get<Worker[]>(route)), [])
  useEffect(() => { void refresh().catch(e => setError(String(e))) }, [refresh])
  async function change(action: () => Promise<unknown>) {
    setBusy(true)
    try { await action(); await refresh(); setError('') }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  return <section className="my-6 space-y-3">
    <div className="flex flex-wrap items-center gap-3"><span className="mr-auto text-sm text-muted-foreground">{nodes.length} 个节点 · {nodes.filter(n => n.online).length} 个在线</span>
      <Button size="sm" disabled={busy} onClick={() => void issueTicket()}>生成加入凭据</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void change(refresh)}>刷新节点</Button></div>
    {issued && <div className="flex flex-wrap items-center gap-2 text-sm">
      <input aria-label="一次性加入凭据" className="min-w-0 flex-1 rounded border bg-background px-2 py-1 font-mono" readOnly value={issued.ticket} onFocus={e => e.target.select()} />
      <Button size="sm" variant="outline" onClick={async () => {
        try { await navigator.clipboard.writeText(issued.ticket); setCopied(true) }
        catch { setError('请选中凭据手动复制') }
      }}>{copied ? '已复制' : '复制凭据'}</Button>
      <span className="text-muted-foreground">{new Date(issued.expires).toLocaleTimeString()} 到期</span>
    </div>}
    <div className="overflow-x-auto rounded-lg border"><table className="w-full whitespace-nowrap text-left text-sm">
      <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{['节点','管理地址','状态','分配 / 容量','新用户调度',''].map(h => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
      <tbody>{nodes.map(node => <tr key={node.id} className="border-t"><td className="p-3 font-medium">{workerName(node.id)}</td>
        <td className="p-3">{node.endpoint || '本机 Docker'}</td><td className="p-3">{node.online ? '在线' : '离线'}</td>
        <td className="p-3">{node.assigned} / {node.capacity}</td><td className="p-3">{node.accepting ? '接收' : '暂停'}</td>
        <td><Button variant="ghost" size="sm" onClick={() => setSelected(node.id)}>查看</Button></td></tr>)}</tbody></table></div>
    {nodes.filter(n => n.id === selected).map(node => <Sheet key={node.id} open onOpenChange={open => { if (!open) setSelected('') }}>
      <SheetContent className="overflow-y-auto"><SheetHeader><SheetTitle>{workerName(node.id)}</SheetTitle>
        <SheetDescription>{node.endpoint || '本机 Docker'} · {node.online ? '在线' : '离线'}</SheetDescription></SheetHeader>
        <div className="space-y-5 px-4 text-sm"><form className="space-y-3" onSubmit={e => {
          e.preventDefault(); const form = new FormData(e.currentTarget)
          void change(() => dcClient.patch(route,{ id:node.id,capacity:Number(form.get('capacity')),accepting:form.has('accept') }))
        }}><label className="flex items-center justify-between">调度容量<input className="w-24 rounded border bg-background p-2" key={node.capacity} type="number" min={1} max={10000} name="capacity" defaultValue={node.capacity} required /></label>
          <label className="flex items-center gap-2"><input key={node.accepting} type="checkbox" name="accept" defaultChecked={!!node.accepting}/>接收新用户</label>
          <Button size="sm" disabled={busy}>保存配置</Button></form>
          <h3 className="border-t pt-4 font-medium">可见成员的云电脑</h3>
          {environments.filter(env => env.workerId === node.id).map(env => <p key={env.id}>{env.owner}<span className="block break-all text-xs text-muted-foreground">{env.id}</span></p>)}
          {!environments.some(env => env.workerId === node.id) && <p className="text-muted-foreground">暂无可见云电脑</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}</div>
      </SheetContent></Sheet>)}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>
}
