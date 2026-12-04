import { useCallback, useEffect, useState } from 'react'
import { dcClient } from '@/lib/api/client'
import { Button } from '@/components/ui/button'

type Worker = { id: string; endpoint: string; capacity: number; assigned: number; accepting: number; online: boolean }
const route = '/api/v1/admin/cloud-workers'

export function CloudWorkers() {
  const [nodes, setNodes] = useState<Worker[]>([])
  const [error, setError] = useState('')
  const [pair, setPair] = useState<File | null>(null)
  const [capacity, setCapacity] = useState(20)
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
    <div className="flex items-center gap-3"><h2 className="font-medium">云电脑 Worker 节点</h2>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void change(refresh)}>刷新节点</Button></div>
    {nodes.map(node => <div key={node.id} className="flex flex-wrap items-center gap-3 border-b py-2 text-sm">
      <strong>{node.id === 'local' ? '本机' : node.id}</strong><span>{node.endpoint}</span>
      <span>{node.online ? '在线' : '离线'} · 已分配 {node.assigned} / {node.capacity}</span>
      <form className="flex items-center gap-2" onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        void change(() => dcClient.patch(route, {id:node.id, capacity:Number(data.get('capacity')), accepting:data.has('accept')}))
      }}>
        <label>容量 <input className="w-16 rounded border bg-background px-1" key={node.capacity} name="capacity" type="number" min={1} max={10000} defaultValue={node.capacity} required /></label>
        <label><input key={node.accepting} name="accept" type="checkbox" defaultChecked={Boolean(node.accepting)} /> 接收新用户</label>
        <Button size="sm" variant="outline" disabled={busy}>保存</Button>
      </form>
    </div>)}
    <form className="flex flex-wrap items-center gap-3 text-sm" onSubmit={event => {
      event.preventDefault()
      if (pair) void change(async () => {
        const input = JSON.parse(await pair.text())
        await dcClient.post(route, {...input, capacity})
      })
    }}>
      <label>配对文件 <input type="file" accept=".json" required onChange={e => setPair(e.target.files?.[0] || null)} /></label>
      <label>容量 <input className="w-16 rounded border bg-background px-1" type="number" min={1} max={10000} value={capacity} onChange={e => setCapacity(Number(e.target.value))} required /></label>
      <Button size="sm" disabled={busy || !pair}>添加节点</Button>
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>
}
