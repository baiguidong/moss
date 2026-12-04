import { useEffect, useState } from 'react'
import { ArrowUpCircle, History, MoreHorizontal, Power, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { valid, lt } from 'semver'
import { CredentialsEditor } from './credentials-editor'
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
import { DetailHeader, Section } from './presentation'
import { api, audienceLabel, credentialFields, needsCredential, hasUpdate, stateLabels, type Access, type Directory, type Instance, type Release } from './model'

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
  const latest = releases[0]
  const update = hasUpdate(app, latest) ? latest : null
  const alternatives = [...new Set([...releases.map(release => release.version), ...(app.previousVersion ? [app.previousVersion] : [])])]
    .filter(version => version !== app.version && version !== update?.version)
  function direction(version: string) {
    if (valid(app.version) && valid(version)) return lt(version, app.version) ? '回滚' : '升级'
    return version === app.previousVersion ? '恢复' : '切换'
  }
  function review(version: string) {
    return version === app.previousVersion ? act('rollback') : act('stage', { version })
  }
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
      <Section title="当前版本">
        <p className="mb-3 text-sm">
          <strong className="font-mono text-lg">{app.version}</strong> · {stateLabels[app.state]}
          {access.install && !offline && latest?.version === app.version && valid(app.version) && <span className="ml-2 text-primary">已是最新版本</span>}
        </p>
        {app.pending ? (
          <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
            <h3 className="font-semibold">待发布 · {direction(app.pending.version)}至 {app.pending.version}</h3>
            <p className="text-muted-foreground">当前仍使用 {app.version}。发布后，员工需在已有会话中重新选择此应用。</p>
            {(['tools', 'prompts', 'skills', 'credentials'] as const).map((kind) => {
              const names = (r: Release) => kind === 'credentials' ? credentialFields(r).map(f => f.label + ' (' + f.key + (f.required === false ? '，选填)' : '，必填)')) : kind === 'skills' ? r.skills.map(s => s.uri) : r[kind]
              const before = names(app),
                after = names(app.pending!)
              const changes = [
                ...after.filter((n) => !before.includes(n)).map((n) => '+ ' + n),
                ...before.filter((n) => !after.includes(n)).map((n) => '− ' + n),
              ]
              return (
                changes.length > 0 && (
                  <div key={kind} className="break-all">
                    {{ tools: '工具', prompts: '模板', skills: 'Skill', credentials: '密钥' }[kind]} · {changes.join('，')}
                  </div>
                )
              )
            })}
            <div className="flex flex-wrap gap-2">
              {access.install && access.publish && (
                <Button disabled={busy || needsCredential(app, app.pending)} onClick={() => act('publish')}>
                  确认发布 {app.pending.version}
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
            <div className="space-y-4">
              {update && <Button disabled={busy || (offline && update.version !== app.previousVersion)} onClick={() => review(update.version)}>
                <ArrowUpCircle />选择升级至 {update.version}
              </Button>}
              {!!alternatives.length && <details className="border-t pt-3 text-sm">
                <summary className="w-fit cursor-pointer font-medium">历史及其他版本（{alternatives.length}）</summary>
                <p className="mt-2 text-xs text-muted-foreground">选定版本后可核对变更，确认发布后生效。</p>
                <ul className="mt-2 divide-y">{alternatives.map(version => <li key={version} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="font-mono">{version}</span>
                  {version === app.previousVersion && <small className="text-muted-foreground">上次使用</small>}
                  <Button className="ml-auto" size="sm" variant="outline" disabled={busy || (offline && version !== app.previousVersion)}
                    onClick={() => review(version)}>选择{direction(version)}至 {version}</Button>
                </li>)}</ul>
              </details>}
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
  initialPanel,
  setTab,
  configurations,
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
  configurations: React.ReactNode
  setTab(panel: string): void
  initialPanel: string | null
  canPreview: boolean
  directory: Directory | null
  act: Action
}) {
  const allowedPanels = ['overview', 'settings', 'configs']
  if (app.tools.length || app.pending?.tools.length) allowedPanels.push('tools')
  if (access.install || access.publish) allowedPanels.push('versions')
  const tab = initialPanel && allowedPanels.includes(initialPanel) ? initialPanel :
    app.pending && allowedPanels.includes('versions') ? 'versions' : 'overview'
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
      {needsCredential(app, app.pending || app) && tab !== 'settings' && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        发布前需填写应用密钥。
        {access.configure && <Button size="sm" variant="outline" onClick={() => setTab('settings')}>去配置密钥</Button>}
      </div>}
      <Tabs value={tab} onValueChange={setTab} className="gap-5">
        <TabsList className="app-tabs" aria-label="实例详情">
          <TabsTrigger value="overview">应用信息</TabsTrigger>
          <TabsTrigger value="settings">设置</TabsTrigger>
          {(app.tools.length > 0 || !!app.pending?.tools.length) && <TabsTrigger value="tools">工具权限</TabsTrigger>}
          <TabsTrigger value="configs">独立配置</TabsTrigger>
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
        <TabsContent value="configs" className="space-y-4">{configurations}</TabsContent>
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
          <CredentialsEditor key={app.revision} app={app} canEdit={access.configure} busy={busy} save={credentials => act('configure', { credentials })} />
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
              <p className="text-sm">{audienceLabel(app.audience)}</p>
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
