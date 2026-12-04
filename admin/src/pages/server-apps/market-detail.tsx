import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { DetailHeader, Section, selectStyle } from './presentation'
import type { Instance, Release } from './model'
import { hasUpdate } from './model'

export function MarketAction({ release, instances, disabled, install, update, open }: {
  release: Release; instances: Instance[]; disabled: boolean
  install(release: Release): void
  update(app: Instance, release: Release): void
  open(id: string, panel: 'versions' | 'configs'): void
}) {
  if (!instances.length) return <Button size="sm" disabled={disabled} onClick={() => install(release)}>安装应用</Button>
  const updates = instances.filter(app => hasUpdate(app, release))
  if (!updates.length) return <span className="text-xs text-muted-foreground">已安装</span>
  const target = updates[0]
  return <Button size="sm" variant="outline" disabled={disabled}
    onClick={() => {
      if (updates.length > 1) open(target.instanceId, 'configs')
      else if (target.pending) open(target.instanceId, 'versions')
      else update(target, release)
    }}>{updates.length === 1 && target.pending ? '查看待发布版本' : '更新至 ' + release.version}</Button>
}

export function MarketDetail(props: Omit<Parameters<typeof MarketAction>[0], 'release'> & { releases: Release[] }) {
  const { releases, instances } = props
  const [version, setVersion] = useState(releases[0].version)
  const release = instances.length ? releases[0] : releases.find(r => r.version === version) || releases[0]
  return <>
    <DetailHeader release={release}>
      {!instances.length && releases.length > 1 && <select aria-label="安装版本" className={selectStyle}
        value={release.version} onChange={event => setVersion(event.target.value)}>
        {releases.map(r => <option key={r.version}>{r.version}</option>)}
      </select>}
      <MarketAction {...props} release={release} />
    </DetailHeader>
    <Section title="发行信息"><dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 break-all text-sm">
      <dt className="text-muted-foreground">版本</dt><dd>{release.version}</dd>
      <dt className="text-muted-foreground">应用 ID</dt><dd>{release.id}</dd>
      <dt className="text-muted-foreground">运行位置</dt><dd>企业服务端</dd>
    </dl></Section>
  </>
}
