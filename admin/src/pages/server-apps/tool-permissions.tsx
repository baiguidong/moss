import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { AudienceEditor } from './audience-editor'
import type { Audience, Directory, Instance } from './model'

export function ToolPermissions({
  app,
  directory,
  canEdit,
  busy,
  save,
}: {
  app: Instance
  directory: Directory | null
  canEdit: boolean
  busy: boolean
  save(tool: string, audience: Audience): Promise<boolean>
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const tools = [...new Set([...app.tools, ...(app.pending?.tools || [])])]
  if (!tools.length) return <p className="text-sm text-muted-foreground">应用未声明 MCP 工具。</p>
  return (
    <section>
      <p className="mb-4 text-sm text-muted-foreground">
        员工需同时满足应用和工具的使用范围。保存后，下次调用立即生效。
      </p>
      <ul className="divide-y border-y">
        {tools.map((tool) => {
          const rules = app.toolAudiences || {}
          const policy: Audience = Object.hasOwn(rules, tool) ? rules[tool] : { mode: 'all' }
          const labels = { users: '位员工', departments: '个部门', roles: '个角色' }
          const summary =
            policy.mode === 'selected'
              ? (['users', 'departments', 'roles'] as const)
                  .filter((group) => policy[group].length)
                  .map((group) => policy[group].length + ' ' + labels[group])
                  .join('、') || '无人可用'
              : '继承应用使用范围'
          return (
            <li key={tool} className="py-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="mr-auto min-w-0">
                  <h3 className="break-all font-mono text-sm">{tool}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {!app.tools.includes(tool) && '待发布 · '}
                    {summary}
                  </p>
                </div>
                {canEdit && directory && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-label={'配置 ' + tool}
                    aria-expanded={editing === tool}
                    onClick={() => setEditing(editing === tool ? null : tool)}
                  >
                    {editing === tool ? '收起' : '配置权限'}
                  </Button>
                )}
              </div>
              {editing === tool && canEdit && directory && (
                <AudienceEditor
                  key={app.revision}
                  inherit
                  audience={policy}
                  directory={directory}
                  disabled={busy}
                  save={async (audience) => {
                    if (await save(tool, audience)) setEditing(null)
                  }}
                />
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
