import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/lib/hooks/use-auth'
import { dcClient, hasAnyScope } from '@/lib/api/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Group = 'users' | 'departments' | 'roles'
type Audience = { mode: 'all' } | ({ mode: 'selected' } & Record<Group, string[]>)
type Directory = Record<Group, { id: string; name: string }[]>
type App = {
  audience?: Audience
  id: string
  version: string
  displayName: string
  tools: string[]
  prompts: string[]
  skills: { name: string; uri: string }[]
  revision?: number
  previousVersion?: string
  pending?: App
  instanceName?: string
  instanceId?: string
  state?: string
  configured?: boolean
}
type Event = { id: string; operation: string; outcome: string; user_id: string; created_at: number }
const api = '/api/v1/admin/server-apps'

function AudienceEditor({
  audience,
  directory,
  disabled,
  save,
}: {
  audience: Audience
  directory: Directory
  disabled: boolean
  save: (value: Audience) => void
}) {
  const [value, setValue] = useState<Audience>(audience)
  const labels = { users: '员工', departments: '直属部门', roles: '角色' }
  return (
    <details className="w-full">
      <summary className="cursor-pointer text-sm">
        使用范围 · {audience.mode === 'all' ? '全员' : '指定人员'}
      </summary>
      <fieldset disabled={disabled} className="mt-2 space-y-2">
        <select
          aria-label="使用范围"
          value={value.mode}
          onChange={(e) =>
            setValue(
              e.target.value === 'all'
                ? { mode: 'all' }
                : { mode: 'selected', users: [], departments: [], roles: [] },
            )
          }
        >
          <option value="all">全员可用</option>
          <option value="selected">匹配任一授权对象</option>
        </select>
        {value.mode === 'selected' &&
          (['users', 'departments', 'roles'] as const).map((group) => (
            <fieldset key={group}>
              <legend>{labels[group]}</legend>
              <div className="max-h-32 overflow-auto flex flex-wrap gap-3">
                {directory[group].map((item) => (
                  <label key={item.id} className="flex gap-1 items-center">
                    <input
                      type="checkbox"
                      checked={value[group].includes(item.id)}
                      onChange={(e) =>
                        setValue({
                          ...value,
                          [group]: e.target.checked
                            ? [...value[group], item.id]
                            : value[group].filter((id) => id !== item.id),
                        })
                      }
                    />
                    {item.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        <Button
          size="sm"
          variant="outline"
          disabled={JSON.stringify(value) === JSON.stringify(audience)}
          onClick={() => save(value)}
        >
          保存范围
        </Button>
      </fieldset>
    </details>
  )
}

export default function ServerAppsPage() {
  const { scopes } = useAuth()
  const can = (permission: string) => hasAnyScope(scopes, ['admin:settings', 'server-apps:' + permission])
  const install = can('install'),
    configure = can('configure'),
    publish = can('publish'),
    audit = can('audit')
  const manage = install || configure || publish
  const [apps, setApps] = useState<App[]>([])
  const [market, setMarket] = useState<App[]>([])
  const [offline, setOffline] = useState(false)
  const [directory, setDirectory] = useState<Directory>({ users: [], departments: [], roles: [] })
  const [targets, setTargets] = useState<Record<string, string>>({})
  const [names, setNames] = useState<Record<string, string>>({})
  const [events, setEvents] = useState<Event[]>([])
  const [keys, setKeys] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const refresh = useCallback(async () => {
    const [installed, history, directory] = await Promise.all([
      manage ? dcClient.get<{ apps: App[] }>(api) : { apps: [] },
      audit ? dcClient.get<{ events: Event[] }>(api + '/audit') : { events: [] },
      publish ? dcClient.get<Directory>(api + '/audience-options') : { users: [], roles: [], departments: [] },
    ])
    setApps(installed.apps)
    setEvents(history.events)
    setDirectory(directory)
    if (!install) {
      setMarket([])
      return
    }
    setMarket([])
    const catalog = await dcClient.get<{ apps: App[]; offline: boolean }>(api + '/market')
    setMarket(catalog.apps)
    setOffline(catalog.offline)
  }, [install, audit, publish, manage])
  async function run(operation: () => Promise<unknown>) {
    setBusy(true)
    setMessage('')
    try {
      await operation()
      await refresh()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void refresh().catch((error) => setMessage(error.message))
  }, [refresh])
  return (
    <main className="flex-1 overflow-auto p-6 space-y-6">
      {install && (
        <section>
          <h2 className="font-semibold mb-3">服务端应用市场</h2>
          {offline && <p role="status">市场暂不可用，显示上次验签的版本。</p>}
          {market.map((release) => {
            const instances = apps.filter((app) => app.id === release.id)
            const target = targets[release.id] ?? instances[0]?.instanceId
            const installed = instances.find((app) => app.instanceId === target)
            const creating = target === 'new'
            const current = installed?.version === release.version
            return (
              <div key={release.id + '/' + release.version} className="flex items-center gap-4 border-b py-2">
                <span className="flex-1">
                  {release.displayName} · {release.version}
                </span>
                {instances.length > 0 && (
                  <select
                    aria-label="目标实例"
                    value={target}
                    className="bg-background"
                    onChange={(e) => setTargets({ ...targets, [release.id]: e.target.value })}
                  >
                    {instances.map((app) => (
                      <option key={app.instanceId} value={app.instanceId}>
                        {app.instanceName || '默认实例'}
                      </option>
                    ))}
                    <option value="new">新建实例</option>
                  </select>
                )}
                {creating && (
                  <Input
                    className="w-40"
                    aria-label="新实例名称"
                    maxLength={64}
                    placeholder="实例名称"
                    value={names[release.id] || ''}
                    onChange={(e) => setNames({ ...names, [release.id]: e.target.value })}
                  />
                )}
                <Button
                  disabled={
                    busy ||
                    (creating && !names[release.id]?.trim()) ||
                    offline ||
                    current ||
                    installed?.pending?.version === release.version
                  }
                  onClick={() =>
                    run(() =>
                      installed
                        ? dcClient.post(api + '/' + installed.instanceId + '/stage', {
                            version: release.version,
                            expectedRevision: installed.revision,
                          })
                        : dcClient
                            .post<{
                              instanceId: string
                            }>(api + '/install', { id: release.id, version: release.version, instanceName: creating ? names[release.id].trim() : '' })
                            .then((result) =>
                              setTargets((previous) => ({ ...previous, [release.id]: result.instanceId })),
                            ),
                    )
                  }
                >
                  {current ? '已安装' : installed ? '准备版本' : '安装'}
                </Button>
              </div>
            )
          })}
        </section>
      )}
      {manage && (
        <section>
          <h2 className="font-semibold mb-3">企业已安装</h2>
          {apps.map((app) => (
            <div key={app.instanceId} className="flex flex-wrap items-center gap-3 border-b py-3">
              <span className="flex-1">
                {app.displayName} · {app.version} ·{' '}
                {app.state === 'published' ? '已发布' : app.state === 'disabled' ? '已停用' : '草稿'}
              </span>
              {configure && (
                <>
                  <Input
                    className="w-48"
                    type="password"
                    autoComplete="new-password"
                    aria-label="企业 Key"
                    placeholder={app.configured ? '替换企业 Key' : '企业 Key'}
                    value={keys[app.instanceId!] || ''}
                    onChange={(e) => setKeys({ ...keys, [app.instanceId!]: e.target.value })}
                  />
                  <Button
                    variant="outline"
                    disabled={busy || !keys[app.instanceId!]}
                    onClick={() =>
                      run(async () => {
                        await dcClient.post(api + '/' + app.instanceId + '/configure', {
                          key: keys[app.instanceId!],
                          expectedRevision: app.revision,
                        })
                        setKeys((previous) => ({ ...previous, [app.instanceId!]: '' }))
                      })
                    }
                  >
                    保存 Key
                  </Button>
                </>
              )}
              <Button
                disabled={busy || !publish || !app.configured || (!!app.pending && app.state !== 'published')}
                onClick={() =>
                  run(() =>
                    dcClient.post(
                      api + '/' + app.instanceId + (app.state === 'published' ? '/disable' : '/publish'),
                      { expectedRevision: app.revision },
                    ),
                  )
                }
              >
                {app.state === 'published'
                  ? '停用'
                  : app.audience?.mode === 'selected'
                    ? '发布给授权对象'
                    : '发布给全员'}
              </Button>
              <Button
                variant="outline"
                disabled={busy || !install || app.state === 'published'}
                onClick={() =>
                  run(() =>
                    dcClient.post(api + '/' + app.instanceId + '/uninstall', { expectedRevision: app.revision }),
                  )
                }
              >
                卸载
              </Button>
              {publish && app.audience && (
                <AudienceEditor
                  key={app.revision}
                  audience={app.audience}
                  directory={directory}
                  disabled={busy}
                  save={(audience) =>
                    run(() =>
                      dcClient.post(api + '/' + app.instanceId + '/audience', {
                        expectedRevision: app.revision,
                        audience,
                      }),
                    )
                  }
                />
              )}
              {install && app.previousVersion && !app.pending && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    run(() =>
                      dcClient.post(api + '/' + app.instanceId + '/rollback', { expectedRevision: app.revision }),
                    )
                  }
                >
                  准备回滚至 {app.previousVersion}
                </Button>
              )}
              {app.pending && (
                <div className="w-full space-y-2 text-sm">
                  <p>待发布版本 {app.pending.version}</p>
                  {(['tools', 'prompts', 'skills'] as const).map((kind) => {
                    const names = (r: App) => (kind === 'skills' ? r.skills.map((s) => s.uri) : r[kind])
                    const before = names(app),
                      after = names(app.pending!)
                    const added = after.filter((n) => !before.includes(n)),
                      removed = before.filter((n) => !after.includes(n))
                    return added.length || removed.length ? (
                      <p key={kind}>
                        {{ tools: '工具', prompts: '模板', skills: 'Skill' }[kind]}{' '}
                        {added
                          .map((n) => '+ ' + n)
                          .concat(removed.map((n) => '− ' + n))
                          .join('，')}
                      </p>
                    ) : null
                  })}
                  <div className="flex gap-2">
                    <Button
                      disabled={busy || !publish || !app.configured}
                      onClick={() =>
                        run(() =>
                          dcClient.post(api + '/' + app.instanceId + '/publish', {
                            expectedRevision: app.revision,
                          }),
                        )
                      }
                    >
                      发布此版本
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy || !install}
                      onClick={() =>
                        run(() =>
                          dcClient.post(api + '/' + app.instanceId + '/discard', {
                            expectedRevision: app.revision,
                          }),
                        )
                      }
                    >
                      取消变更
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      {audit && (
        <section>
          <div className="flex justify-between">
            <h2 className="font-semibold">最近审计记录</h2>
            <Button variant="outline" disabled={busy} onClick={() => run(async () => {})}>
              刷新
            </Button>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {['时间', '员工 ID', '操作', '结果'].map((label) => (
                  <th key={label} className="py-2">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map((item) => (
                <tr key={item.id} className="border-t">
                  <td>{new Date(Number(item.created_at)).toLocaleString()}</td>
                  <td>{item.user_id}</td>
                  <td>{item.operation}</td>
                  <td>{item.outcome}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {message && <p role="alert">{message}</p>}
    </main>
  )
}
