import { useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Capabilities, DetailHeader, InstancesList, Section, selectStyle } from './presentation'
import type { Instance, Release } from './model'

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
  install(release: Release, name: string): void
  open(id: string): void
}) {
  const [version, setVersion] = useState(releases[0].version)
  const [name, setName] = useState('')
  const release = releases.find((r) => r.version === version) || releases[0]
  const existing = instances.find((app) => (app.instanceName || '') === name.trim())
  return (
    <>
      <DetailHeader release={release} />
      <Section title="安装到企业">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!disabled && !existing) install(release, name.trim())
          }}
        >
          <label className="grid gap-1.5 text-xs text-muted-foreground">
            发行版本
            <select
              className={selectStyle}
              value={release.version}
              onChange={(event) => setVersion(event.target.value)}
            >
              {releases.map((r) => (
                <option key={r.version}>{r.version}</option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 flex-1 basis-44 gap-1.5 text-xs text-muted-foreground">
            实例名称
            <Input
              maxLength={64}
              placeholder={instances.length ? '输入新实例名称' : '默认实例（可选填名称）'}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {existing ? (
            <Button type="button" variant="outline" onClick={() => open(existing.instanceId)}>
              管理已安装实例
            </Button>
          ) : (
            <Button disabled={disabled} type="submit">
              <Download />
              安装
            </Button>
          )}
        </form>
      </Section>
      <Capabilities release={release} />
      <Section title="发行信息">
        <p className="break-all text-sm">
          {release.id} · {release.adapter}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">服务端运行 · 市场签名已验证</p>
      </Section>
      {!!instances.length && <InstancesList apps={instances} open={open} />}
    </>
  )
}
