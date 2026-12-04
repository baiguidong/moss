import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { dcClient, hasScope } from '@/lib/api/client'
import { HostSchedules } from './host-schedules'
import type { Host } from './computer-inventory'

type Command = { id: string; action: string; state: string; createdAt: number; result?: { error?: string } }
const actions: Record<string, string> = { pause: '暂停新任务', resume: '恢复接收任务', 'cancel-session': '取消执行' }
const states: Record<string, string> = { pending: '等待电脑接收', running: '等待回执', succeeded: '已完成', failed: '失败', expired: '已过期' }

export function ComputerControls({host, admin, own, scopes, refresh}: {
  host: Host; admin: boolean; own: boolean; scopes: string[]; refresh: () => Promise<void>
}) {
  const [commands, setCommands] = useState<Command[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const base = '/api/v1/hosts/' + encodeURIComponent(host.id)
  const mayControl = own ? hasScope(scopes, 'sessions:create') : admin
  const allowed = host.access.allowed
  useEffect(() => {
    let active = true
    async function load() {
      try { const r = await dcClient.get<{commands: Command[]}>(base+'/commands'); if(active) setCommands(r.commands) }
      catch(e) { if(active) setError(String(e)) }
    }
    void load(); const timer = setInterval(load, 15000)
    return () => { active = false; clearInterval(timer) }
  }, [base, reload])
  async function change(fn: () => Promise<unknown>) {
    setBusy(true)
    try { await fn(); setError(''); setReload(i => i+1); await refresh() }
    catch(e) { setError(String(e)) } finally { setBusy(false) }
  }
  const command = (action: string, sessionId?: string) => change(() => dcClient.post(base+'/commands', {
    id: crypto.randomUUID(), action, input: sessionId ? { sessionId } : {},
  }))
  return <>
    <p className="text-muted-foreground">{!allowed ? host.access.reason : host.status.paused ? '已暂停接收新任务' : '可接收任务'} · 策略回执 v{host.status.policyRevision} · {host.status.activeSessions} 个活动会话</p>
    <div className="flex flex-wrap gap-2">
      {mayControl && <Button size="sm" disabled={busy || !allowed} onClick={() => void command(host.status.paused ? 'resume' : 'pause')}>{host.status.paused ? actions.resume : actions.pause}</Button>}
      {(own ? hasScope(scopes, 'agent-mail:receive') : admin) && <Button size="sm" variant="outline" disabled={busy || !allowed} onClick={() => void change(() => dcClient.put(base+'/mailbox',{assigned:!host.mailbox}))}>{host.mailbox ? '解除邮箱分配' : '指定为邮箱电脑'}</Button>}
      {admin && <Button size="sm" variant="outline" disabled={busy} onClick={() => void change(() => dcClient.put(base+'/access',{revoked:allowed}))}>{allowed ? '撤销授权' : '恢复授权'}</Button>}
      {!host.online && mayControl && <Button size="sm" variant="outline" disabled={busy} onClick={() => void change(() => dcClient.delete(base))}>移除离线登记</Button>}
    </div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <details><summary className="cursor-pointer font-medium">最近任务与控制记录</summary>
      {host.status.tasks?.map(task => <div key={task.id} className="flex items-center justify-between gap-2 border-b py-2"><span>{task.title || task.id}</span>{task.state === 'running' && mayControl && <Button size="sm" variant="outline" disabled={busy || !allowed} onClick={() => void command('cancel-session',task.id)}>取消执行</Button>}</div>)}
      {commands.length ? commands.map(c => <p key={c.id} className="my-2">{actions[c.action] || c.action} · {states[c.state] || c.state} · {new Date(c.createdAt).toLocaleString()} {c.result?.error}</p>) : <p className="py-2 text-muted-foreground">暂无控制记录</p>}
    </details>
    {mayControl && allowed && <details><summary className="cursor-pointer font-medium">定时任务</summary><HostSchedules hostId={host.id} /></details>}
  </>
}

type Policy = { revision: number; settings: Record<string,boolean> }
const fields = [
  ['agentTeamsEnabled','Agent Teams','控制普通会话能否使用多 Agent 协作。'],
  ['bypassPermissions','自动批准工具权限','控制会话能否使用跳过工具权限确认的模式。'],
] as const
export function ExecutionPolicy() {
  const [policy,setPolicy] = useState<Policy>()
  const [error,setError] = useState('')
  const [saving,setSaving] = useState(false)
  useEffect(() => { void dcClient.get<Policy>('/api/v1/host-policy').then(setPolicy).catch(e => setError(String(e))) },[])
  async function save() {
    if (!policy) return
    setSaving(true)
    try { setPolicy(await dcClient.put<Policy>('/api/v1/host-policy',{settings:policy.settings})); setError('') }
    catch(e) { setError(String(e)) } finally { setSaving(false) }
  }
  return <section className="mt-5 max-w-3xl space-y-4">
    {policy && <><p className="text-sm text-muted-foreground">组织策略 v{policy.revision} · 电脑心跳后应用，可在电脑详情查看回执版本。</p>
      {fields.map(([key,title,description]) => <label key={key} className="flex flex-wrap items-center justify-between gap-4 border-b py-3 text-sm">
        <span><strong>{title}</strong><span className="mt-1 block text-muted-foreground">{description}</span></span>
        <select className="rounded-md border bg-background p-2" disabled={saving} value={key in policy.settings ? String(policy.settings[key]) : 'inherit'} onChange={e => {
          const settings = {...policy.settings}
          if(e.target.value === 'inherit') delete settings[key]; else settings[key] = e.target.value === 'true'
          setPolicy({...policy,settings})
        }}><option value="inherit">由电脑配置</option><option value="true">强制开启</option><option value="false">强制关闭</option></select></label>)}
      <Button disabled={saving} onClick={() => void save()}>保存策略</Button></>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
  </section>
}
