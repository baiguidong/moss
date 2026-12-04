import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Section, selectStyle } from './presentation'
import { audienceLabel, hasUpdate, stateLabels, type Audience, type Directory, type Instance, type Release } from './model'

export function InstalledConfigurations({ releases, instances, directory, disabled, canInstall, offline, currentId, error, install, open }: {
  releases: Release[]
  instances: Instance[]
  directory: Directory | null
  disabled: boolean
  canInstall: boolean
  offline: boolean
  currentId: string
  error: string
  install(release: Release, name?: string, audience?: Audience): Promise<boolean>
  open(id: string, versions?: boolean): void
}) {
  const latest = releases[0]
  const [creating, setCreating] = useState(false)
  const [version, setVersion] = useState(latest.version)
  const [name, setName] = useState('')
  const [department, setDepartment] = useState('')
  const release = releases.find(r => r.version === version) || latest
  const [creationError, setCreationError] = useState(false)

  const label = name.trim()
  const duplicate = !!label && instances.some(app => app.instanceName === label)
  const versionPicker = <select aria-label="安装版本" className={selectStyle} value={release.version} onChange={e => setVersion(e.target.value)}>
    {releases.map(r => <option key={r.version} value={r.version}>{r.version}</option>)}
  </select>
  return <>
    {canInstall && <Dialog open={creating} onOpenChange={open => { setCreating(open); setCreationError(false) }}>
        <DialogTrigger asChild><Button variant="outline" disabled={disabled}><Plus />新建独立配置</Button></DialogTrigger>
        <DialogContent>
          <DialogHeader><DialogTitle>新建独立配置</DialogTitle>
            <DialogDescription>{latest.displayName} · 每份配置独立保存密钥和使用范围。</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={async e => {
            e.preventDefault()
            if (disabled || !label || duplicate || (offline && !release.artifact?.url?.startsWith('moss-upload:'))) return
            const audience: Audience | undefined = directory ? { mode: 'selected', users: [], roles: [], departments: department ? [department] : [] } : undefined
            setCreationError(false)
            if (await install(release, label, audience)) setCreating(false)
            else setCreationError(true)
          }}>
            {directory && <label className="grid gap-1.5 text-sm">使用部门
              <select className={selectStyle} value={department} onChange={e => {
                const next = e.target.value
                setDepartment(next)
                if (!name || name === directory.departments.find(d => d.id === department)?.name)
                  setName(directory.departments.find(d => d.id === next)?.name || '')
              }}><option value="">稍后选择员工、部门或角色</option>
                {directory.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>}
            <label className="grid gap-1.5 text-sm">配置名称
              <Input value={name} required maxLength={64} placeholder="例如：华东财务部" onChange={e => setName(e.target.value)} />
            </label>
            {duplicate && <p role="alert" className="text-xs text-destructive">此配置名称已使用</p>}
            <label className="grid gap-1.5 text-sm">安装版本{versionPicker}</label>
            {creationError && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter><Button type="button" variant="ghost" onClick={() => setCreating(false)}>取消</Button>
              <Button disabled={disabled || !label || duplicate || (offline && !release.artifact?.url?.startsWith('moss-upload:'))}>创建并打开设置</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>}
    {instances.length > 0 && <Section title="已安装的配置"><ul className="divide-y">
      {instances.map(app => <li key={app.instanceId} className="flex flex-wrap items-center gap-3 py-3">
        <div className="mr-auto text-sm"><strong>{app.instanceName || '默认配置'}</strong>
          <p className="mt-1 text-xs text-muted-foreground">{app.version} · {stateLabels[app.state]} · {audienceLabel(app.audience)}</p>
        </div>
        {(app.pending || hasUpdate(app, latest)) && <Button size="sm" variant="secondary" onClick={() => open(app.instanceId, true)}>
          {app.pending ? '查看待发布版本 ' + app.pending.version : '查看更新 ' + latest.version}
        </Button>}
        <Button size="sm" variant="outline" onClick={() => open(app.instanceId)}>{app.instanceId === currentId ? '当前配置设置' : '管理配置'}</Button>
      </li>)}
    </ul></Section>}
  </>
}
