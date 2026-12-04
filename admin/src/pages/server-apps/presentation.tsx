import type { ReactNode } from 'react'
import { Blocks, BookOpen, Boxes, ChevronRight, ReceiptText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { stateLabels, type Instance, type Release } from './model'

export const selectStyle = 'h-9 max-w-full rounded-md border border-input bg-background px-3 text-sm'
export function AppIcon({ id, large = false }: { id: string; large?: boolean }) {
  const Icon = id === 'moss.finance-demo' ? ReceiptText : id === 'moss.knowledge' ? BookOpen : Blocks
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-primary/10 text-primary ${large ? 'size-14 rounded-2xl' : 'size-10 rounded-lg'}`}
    >
      <Icon aria-hidden className={large ? 'size-7' : 'size-5'} />
    </span>
  )
}
export function AppCard({
  app,
  instance,
  note,
  onOpen,
  onToggle,
  disabled,
}: {
  app: Release
  instance?: Instance
  note: string
  onOpen(): void
  onToggle?(): void
  disabled?: boolean
}) {
  return (
    <article className="relative flex min-w-0 flex-col rounded-xl border bg-card transition-colors hover:border-primary/45">
      <button
        type="button"
        aria-label={`查看 ${app.displayName}`}
        onClick={onOpen}
        className="group flex flex-1 items-start gap-3 rounded-t-xl p-4 text-left outline-offset-2 focus-visible:outline-ring"
      >
        <AppIcon id={app.id} />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-sm font-semibold">{app.displayName}</strong>
          <span className="block truncate font-mono text-xs text-muted-foreground">{app.id}</span>
          <span className="mt-2 line-clamp-2 min-h-9 text-xs leading-[18px] text-muted-foreground">
            {app.description}
          </span>
        </span>
        <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
      </button>
      <div className="mx-4 flex min-h-9 flex-wrap items-center justify-between gap-2 border-t py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Boxes className="size-3.5" />
          {app.version}
        </span>
        <span className="flex items-center gap-2">
          {note}
          {instance && onToggle && (
            <Switch
              checked={instance.state === 'published'}
              disabled={disabled}
              aria-label={`${instance.state === 'published' ? '停用' : '发布'} ${app.displayName}`}
              onCheckedChange={onToggle}
            />
          )}
        </span>
      </div>
    </article>
  )
}
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="border-b pb-2 text-sm font-semibold">{title}</h2>
      <div className="pt-3">{children}</div>
    </section>
  )
}
export function Capabilities({
  release,
  preview,
}: {
  release: Release
  preview?: (kind: 'skill' | 'prompt', target: string, title: string) => void
}) {
  const groups = [
    { label: 'MCP 工具', kind: null, items: release.tools.map((name) => ({ name, id: name })) },
    { label: '提示模板', kind: 'prompt' as const, items: release.prompts.map((name) => ({ name, id: name })) },
    {
      label: 'Skill',
      kind: 'skill' as const,
      items: release.skills.map((skill) => ({ name: skill.name, id: skill.uri })),
    },
  ]
  return (
    <Section title="会话能力">
      <dl className="divide-y">
        {groups.map(({ label, kind, items }) => (
          <div key={label} className="grid gap-2 py-3 text-sm first:pt-0 sm:grid-cols-[7rem_1fr]">
            <dt className="text-muted-foreground">
              {label} <small>{items.length}</small>
            </dt>
            <dd className="min-w-0 space-y-2">
              {items.length
                ? items.map((item) => (
                    <div key={item.id} className="break-all">
                      {kind && preview ? (
                        <button
                          type="button"
                          className="text-left text-primary underline-offset-4 hover:underline"
                          aria-label={'预览 ' + item.name}
                          onClick={() => preview(kind, item.id, item.name)}
                        >
                          {item.name}
                        </button>
                      ) : (
                        item.name
                      )}
                      {item.id !== item.name && (
                        <code className="block text-xs text-muted-foreground">{item.id}</code>
                      )}
                    </div>
                  ))
                : '无'}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}
export function DetailHeader({ release, children }: { release: Release; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center gap-4">
      <AppIcon id={release.id} large />
      <div className="min-w-0 flex-1 basis-40">
        <h1 className="break-words text-2xl font-semibold tracking-tight">{release.displayName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{release.description}</p>
      </div>
      {children}
    </header>
  )
}
export function InstancesList({ apps, open }: { apps: Instance[]; open(id: string): void }) {
  return (
    <Section title={`企业已安装 · ${apps.length}`}>
      <ul className="divide-y">
        {apps.map((app) => (
          <li key={app.instanceId}>
            <Button
              variant="ghost"
              className="h-auto w-full justify-between whitespace-normal px-1 py-3 text-left"
              onClick={() => open(app.instanceId)}
            >
              <span className="break-all">{app.instanceName || '默认实例'}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {app.version} · {stateLabels[app.state]}
                <ChevronRight className="size-4" />
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  )
}
