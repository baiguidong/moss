import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import type { AuditEvent } from './model'

export const outcomes: Record<string, string> = { ok: '成功', denied: '已拒绝', error: '失败', started: '进行中', unknown: '结果待核实' }
export const verbs: Record<string, string> = { install: '安装应用', uninstall: '卸载应用', publish: '发布', configure: '保存密钥',
  audience: '修改使用范围', 'tool-audience': '修改工具权限', disable: '停用应用', stage: '选择待发布版本',
  rollback: '选择上次版本', discard: '取消版本变更', repair: '修复运行环境', 'tools/call': '调用工具',
  'tools/list': '获取工具列表', 'prompts/get': '读取模板', 'resources/read': '读取资源' }
export function operationLabel(operation: string) {
  const prefix = operation.startsWith('tools/call/') ? 'tools/call' : operation.split('/')[0]
  return verbs[operation] || (verbs[prefix] ? [verbs[prefix], operation.slice(prefix.length + 1).split('/').join(' → ')].filter(Boolean).join(' ') : operation)
}

export function AuditLog({ events }: { events: AuditEvent[] }) {
  const [selected, setSelected] = useState<AuditEvent | null>(null)
  const date = (event: AuditEvent) => new Date(Number(event.created_at)).toLocaleString()
  return <Sheet open={!!selected} onOpenChange={open => { if (!open) setSelected(null) }}>
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
          {['时间', '应用', '操作人', '操作', '结果', ''].map(title => <th className="p-3 font-medium" key={title}>{title}</th>)}
        </tr></thead>
        <tbody className="divide-y">{events.map(event => <tr key={event.id} className="hover:bg-muted/40">
          <td className="whitespace-nowrap p-3 text-xs">{date(event)}</td>
          <td className="max-w-48 truncate p-3">{event.app_name || event.instance_id}</td>
          <td className="max-w-40 truncate p-3">{event.user_name || event.user_id}</td>
          <td className="p-3">{operationLabel(event.operation)}</td>
          <td className={'whitespace-nowrap p-3 ' + (['error', 'denied'].includes(event.outcome) ? 'text-destructive' : '')}>{outcomes[event.outcome] || event.outcome}</td>
          <td className="p-2"><Button variant="ghost" size="sm" onClick={() => setSelected(event)}>详情</Button></td>
        </tr>)}</tbody>
      </table>
    </div>
    {selected && <SheetContent className="w-[min(100%,28rem)] overflow-auto sm:max-w-md">
      <SheetHeader className="border-b p-5"><SheetTitle>审计详情</SheetTitle><SheetDescription>{date(selected)}</SheetDescription></SheetHeader>
      <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-4 px-5 pb-5 text-sm">
        {Object.entries({ 操作: operationLabel(selected.operation), 结果: outcomes[selected.outcome] || selected.outcome,
          应用: selected.app_name, 实例编号: selected.instance_id,
          操作人: selected.user_name, 用户编号: selected.user_id, 会话: selected.session_ref,
          原始操作: selected.operation, 记录编号: selected.id }).filter(([, value]) => value).map(([label, value]) =>
          <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="break-all">{value}</dd></div>)}
      </dl>
    </SheetContent>}
  </Sheet>
}
