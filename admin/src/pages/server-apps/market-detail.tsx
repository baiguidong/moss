import { useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Capabilities, DetailHeader, Section, selectStyle } from './presentation'
import { hasUpdate, stateLabels, type Instance, type Release } from './model'

export function MarketDetail({
  releases,
  instances,
  disabled,
  install,
  open,
}: {
  releases: Release[]
  instances: Instance[]
  disabled: boolean
  install(release: Release, name?: string): void
  open(id: string, versions?: boolean): void
}) {
  const latest = releases[0]
  const [version, setVersion] = useState(latest.version)
  const [name, setName] = useState('')
  const release = releases.find((r) => r.version === version) || latest
  const shownRelease = instances.length ? latest : release
  const label = name.trim()
  const duplicate = !!label && instances.some((app) => app.instanceName === label)
  const versionPicker = (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      安装版本
      {releases.length === 1 ? (
        release.version
      ) : (
        <select
          aria-label="安装版本"
          className={selectStyle}
          value={release.version}
          onChange={(event) => setVersion(event.target.value)}
        >
          {releases.map((r) => (
            <option key={r.version}>{r.version}</option>
          ))}
        </select>
      )}
    </label>
  )
  return (
    <>
      <DetailHeader release={shownRelease} />
      {instances.length === 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          {versionPicker}
          <Button disabled={disabled} onClick={() => install(release)}>
            <Download />
            安装应用
          </Button>
        </div>
      ) : (
        <Section title="已安装">
          <ul className="divide-y">
            {instances.map((app) => (
              <li key={app.instanceId} className="flex flex-wrap items-center gap-2 py-2">
                <div className="mr-auto text-sm">
                  {instances.length > 1 || app.instanceName ? (
                    <p className="font-medium">{app.displayName}</p>
                  ) : null}
                  当前版本 {app.version} · {stateLabels[app.state]}
                </div>
                {app.pending || hasUpdate(app, latest) ? (
                  <Button size="sm" onClick={() => open(app.instanceId, true)}>
                    {app.pending ? '查看待发布版本 ' + app.pending.version : '查看更新 ' + latest.version}
                  </Button>
                ) : null}
                <Button size="sm" variant="outline" onClick={() => open(app.instanceId)}>
                  管理应用
                </Button>
              </li>
            ))}
          </ul>
          <details className="mt-3 border-t pt-3">
            <summary className="w-fit cursor-pointer text-sm text-muted-foreground">添加独立配置</summary>
            <p className="mt-3 text-sm text-muted-foreground">
              不同部门需要各自的企业 Key 或使用范围时，可为同一应用另建配置。
            </p>
            <form
              className="mt-3 flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                if (!disabled && label && !duplicate) install(release, label)
              }}
            >
              <label className="grid gap-1.5 text-sm">
                业务名称
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={64}
                  placeholder="例如：华东财务部"
                />
              </label>
              {versionPicker}
              <Button disabled={disabled || !label || duplicate}>添加配置</Button>
            </form>
            {label && (
              <p className="mt-2 text-xs text-muted-foreground">
                {duplicate ? '此名称已使用' : '员工看到的名称：' + release.displayName + ' · ' + label}
              </p>
            )}
          </details>
        </Section>
      )}
      <Capabilities release={shownRelease} />
      <Section title="发行信息">
        <p className="break-all text-sm">
          {shownRelease.id} · {shownRelease.adapter}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">运行位置 · Moss Server</p>
        <p className="mt-1 text-xs text-muted-foreground">
          市场版本 {shownRelease.version} · 签名已验证
        </p>
      </Section>
    </>
  )
}
