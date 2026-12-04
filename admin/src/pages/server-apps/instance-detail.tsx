import { useEffect, useState } from 'react'
import { ArrowUpCircle, History, KeyRound, MoreHorizontal, Power, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { dcClient } from '@/lib/api/client'
import { RuntimeStatus } from './runtime-status'
import { LiveCapabilities } from './live-capabilities'
import { ToolPermissions } from './tool-permissions'
import { AudienceEditor } from './audience-editor'
import { DetailHeader, Section, selectStyle } from './presentation'
import { api, audienceLabel, needsCredential, hasUpdate, stateLabels, type Access, type Directory, type Instance, type Release } from './model'

type Action = (verb: string, body?: Record<string, unknown>) => Promise<boolean>

function Versions({
  app,
  releases,
  access,
  busy,
  offline,
  act,
}: {
  app: Instance
  releases: Release[]
  access: Access
  busy: boolean
  offline: boolean
  act: Action
}) {
  const choices = releases.filter((release) => release.version !== app.version)
  const [selected, setSelected] = useState('')
  const target = choices.find((r) => r.version === selected) || choices[0]
  const [events, setEvents] = useState<{ id: string; operation: string; created_at: number }[]>([])
  const [historyError, setHistoryError] = useState('')
  useEffect(() => {
    let active = true
    dcClient
      .get<{ events: typeof events }>(api + '/' + app.instanceId + '/versions')
      .then((result) => {
        if (active) {
          setEvents(result.events)
          setHistoryError('')
        }
      })
      .catch((error) => {
        if (active) setHistoryError(error.message)
      })
    return () => {
      active = false
    }
  }, [app])
  return (
    <div className="space-y-7">
      <Section title="版本管理">
        <p className="mb-3 text-sm">
          当前版本 <strong>{app.version}</strong> · {stateLabels[app.state]}
        </p>
        {app.pending ? (
          <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
            <h3 className="font-semibold">待发布版本 {app.pending.version}</h3>
            <p className="text-muted-foreground">发布后，员工需在已有会话中重新选择此应用。</p>
            {(['tools', 'prompts', 'skills'] as const).map((kind) => {
              const names = (r: Release) => (kind === 'skills' ? r.skills.map((s) => s.uri) : r[kind])
              const before = names(app),
                after = names(app.pending!)
              const changes = [
                ...after.filter((n) => !before.includes(n)).map((n) => '+ ' + n),
                ...before.filter((n) => !after.includes(n)).map((n) => '− ' + n),
              ]
              return (
                changes.length > 0 && (
                  <div key={kind} className="break-all">
                    {{ tools: '工具', prompts: '模板', skills: 'Skill' }[kind]} · {changes.join('，')}
                  </div>
                )
              )
            })}
            <div className="flex flex-wrap gap-2">
              {access.install && access.publish && (
                <Button disabled={busy || needsCredential(app, app.pending)} onClick={() => act('publish')}>
                  发布此版本
                </Button>
              )}
              {access.install && (
                <Button variant="outline" disabled={busy} onClick={() => act('discard')}>
                  取消变更
                </Button>
              )}
            </div>
          </div>
        ) : (
          access.install && (
            <div className="flex flex-wrap items-center gap-2">
              {target && (
                <>
                  <select
                    aria-label="目标版本"
                    className={selectStyle}
                    value={target.version}
                    onChange={(event) => setSelected(event.target.value)}
                  >
                    {choices.map((r) => (
                      <option key={r.version}>{r.version}</option>
                    ))}
                  </select>
                  <Button disabled={busy || offline} onClick={() => act('stage', { version: target.version })}>
                    <ArrowUpCircle />
                    准备版本
                  </Button>
                </>
              )}
              {app.previousVersion && (
                <Button variant="outline" disabled={busy} onClick={() => act('rollback')}>
                  准备回滚至 {app.previousVersion}
                </Button>
              )}
              {!target && !app.previousVersion && (
                <span className="text-sm text-muted-foreground">暂无其他可切换版本</span>
              )}
            </div>
          )
        )}
      </Section>
      <Section title="最近版本记录">
        {historyError ? (
          <p role="alert">{historyError}</p>
        ) : (
          <ul className="divide-y text-sm">
            {events.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="break-all">
                  {event.operation === 'install'
                    ? '安装'
                    : event.operation.replace(/^publish\//, '发布 ').replace('/', ' → ')}
                </span>
                <time className="text-xs text-muted-foreground">
                  {new Date(Number(event.created_at)).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}

export function InstanceDetail({
  app,
  releases,
  access,
  canPreview,
  showVersions,
  busy,
  offline,
  directory,
  act,
}: {
  app: Instance
  releases: Release[]
  access: Access
  busy: boolean
  offline: boolean
  showVersions: boolean
  canPreview: boolean
  directory: Directory | null
  act: Action
}) {
  const [tab, setTab] = useState(
    (showVersions || app.pending) && (access.publish || access.install) ? 'versions' : 'overview',
  )
  const [secret, setSecret] = useState('')
  const [removing, setRemoving] = useState(false)
  const [disabling, setDisabling] = useState(false)
  const live = app.state === 'published'
  const update = hasUpdate(app, releases[0])
  const toggleLabel = live ? '停用' : app.audience.mode === 'selected' ? '发布给授权对象' : '发布给全员'
  return (
    <>
      <DetailHeader release={app}>
        {(access.install || access.publish) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="rounded-full" aria-label="应用管理" disabled={busy}>
                <MoreHorizontal />
                管理
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setTab('versions')}>
                <History />
                版本历史
              </DropdownMenuItem>
              {access.install && (
                <DropdownMenuItem onSelect={() => setTab('versions')}>
                  <ArrowUpCircle />
                  更新应用
                </DropdownMenuItem>
              )}
              {access.install && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(true)}>
                    <Trash2 />
                    卸载应用
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </DetailHeader>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="inline-flex items-center gap-2">
          <span className={`size-2 rounded-full ${live ? 'bg-primary' : 'bg-muted-foreground/50'}`} />
          {stateLabels[app.state]}
        </span>
        <span className="text-muted-foreground">
          v{app.version} · {live ? '可见范围' : '计划发布范围'} · {audienceLabel(app.audience)}
        </span>
        {access.publish && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy || (!live && (needsCredential(app) || !!app.pending))}
            onClick={() => live ? setDisabling(true) : act('publish')}
          >
            <Power />
            {toggleLabel}
          </Button>
        )}
        {(app.pending || update) && (access.install || access.publish) && (
          <Button size="sm" variant="secondary" onClick={() => setTab('versions')}>
            <ArrowUpCircle />
            {app.pending ? '待发布 ' + app.pending.version : '可更新至 ' + releases[0].version}
          </Button>
        )}
      </div>
      <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 px-4 py-3">
        <div className="min-w-48 flex-1 text-sm">
          <h2 className="font-semibold">{live ? '员工可以在哪里找到应用' : '员工暂时看不到此应用'}</h2>
          <p className="mt-1 text-muted-foreground">{live
            ? '授权员工登录企业账号后，打开「插件 → 企业应用」，选择此应用并开始对话。'
            : app.pending ? '有版本等待发布。请先核对工具权限和使用范围，再发布给员工。'
            : needsCredential(app) ? '当前版本需要企业 Key。请配置凭据，确认使用范围后发布。'
            : '确认使用范围和各工具权限，然后发布给员工。'}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setTab('settings')}>
          {needsCredential(app) && access.configure ? '配置凭据与范围' : '查看使用范围'}
        </Button>
      </section>
      <Tabs value={tab} onValueChange={setTab} className="gap-5">
        <TabsList aria-label="实例详情">
          <TabsTrigger value="overview">应用信息</TabsTrigger>
          <TabsTrigger value="settings">设置</TabsTrigger>
          <TabsTrigger value="tools">工具权限</TabsTrigger>
          {(access.publish || access.install) && <TabsTrigger value="versions">版本</TabsTrigger>}
        </TabsList>
        <TabsContent value="overview" className="space-y-7">
          <LiveCapabilities key={app.revision} app={app} enabled={canPreview && live} />
          {app.artifact && <RuntimeStatus id={app.instanceId} repair={access.install && !busy ? () => act('repair') : undefined} />}
          <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">运行信息</summary>
            <dl className="grid grid-cols-[6rem_1fr] gap-2 break-all text-sm">
              <dt className="text-muted-foreground">运行位置</dt>
              <dd>企业服务端</dd>
              <dt className="text-muted-foreground">适配器</dt>
              <dd>{app.adapter}</dd>
              <dt className="text-muted-foreground">应用 ID</dt>
              <dd>{app.id}</dd>
              <dt className="text-muted-foreground">实例 ID</dt>
              <dd>{app.instanceId}</dd>
            </dl>
          </details>
        </TabsContent>
        <TabsContent value="tools">
          <ToolPermissions
            app={app}
            directory={directory}
            canEdit={access.publish}
            busy={busy}
            save={(tool, audience) => act('tool-audience', { tool, audience })}
          />
        </TabsContent>
        <TabsContent value="settings" className="space-y-7">
          {(app.requiresKey !== false || (app.pending && !app.configured && needsCredential(app, app.pending))) && <Section title="企业凭据">
            <p className="mb-3 text-sm text-muted-foreground">
              {app.configured ? '已配置企业 Key' : '发布前需要配置企业 Key'} · 仅服务端可读取
            </p>
            {access.configure && (
              <form
                className="flex flex-wrap gap-2"
                onSubmit={async (event) => {
                  event.preventDefault()
                  if (await act('configure', { key: secret })) setSecret('')
                }}
              >
                <Input
                  type="password"
                  autoComplete="new-password"
                  aria-label="企业 Key"
                  maxLength={2048}
                  placeholder={app.configured ? '输入新的企业 Key' : '输入企业 Key'}
                  className="max-w-sm"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                />
                <Button variant="outline" disabled={!secret || busy}>
                  <KeyRound />
                  保存 Key
                </Button>
              </form>
            )}
          </Section>}
          <Section title="使用范围">
            {access.publish && directory ? (
              <AudienceEditor
                key={app.revision}
                audience={app.audience}
                directory={directory}
                disabled={busy}
                save={(audience) => act('audience', { audience })}
              />
            ) : (
              <p className="text-sm">{app.audience.mode === 'all' ? '全员' : '指定人员'}</p>
            )}
          </Section>
        </TabsContent>
        <TabsContent value="versions">
          <Versions app={app} releases={releases} access={access} busy={busy} offline={offline} act={act} />
        </TabsContent>
      </Tabs>
      <AlertDialog open={disabling} onOpenChange={setDisabling}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>停用「{app.displayName}」？</AlertDialogTitle>
          <AlertDialogDescription>员工目录将移除此应用，已有会话的授权会同时撤销。管理员可以重新发布。</AlertDialogDescription>
        </AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction onClick={() => act('disable')}>确认停用</AlertDialogAction>
        </AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>卸载「{app.displayName}」？</AlertDialogTitle>
            <AlertDialogDescription>
              {live && '请先停用此实例。'}将删除此实例的企业 Key
              和授权配置，移除应用容器。服务端保留业务数据目录和审计记录。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white"
              disabled={busy || live}
              onClick={() => act('uninstall')}
            >
              确认卸载
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
