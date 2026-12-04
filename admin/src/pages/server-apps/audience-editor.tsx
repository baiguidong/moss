import { useState } from 'react'
import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { selectStyle } from './presentation'
import type { Audience, Directory, Group } from './model'

const labels = { users: '员工', departments: '直属部门', roles: '角色' }
const groups: Group[] = ['users', 'departments', 'roles']

export function AudienceEditor({ audience, inherit = false, directory, disabled, save }: {
  inherit?: boolean
  audience: Audience
  directory: Directory
  disabled: boolean
  save: (value: Audience) => void
}) {
  const [mode, setMode] = useState(audience.mode)
  const [selection, setSelection] = useState(audience.mode === 'selected' ? audience : {
    mode: 'selected' as const, users: [], departments: [], roles: [],
  })
  const [group, setGroup] = useState<Group>('users')
  const [query, setQuery] = useState('')
  const value: Audience = mode === 'all' ? { mode } : selection
  const term = query.trim().toLowerCase()
  const results = directory[group].filter(item =>
    [item.name, item.email, item.department].some(text => text?.toLowerCase().includes(term)))
  function toggle(group: Group, id: string) {
    setSelection(previous => {
      const ids = previous[group]
      return { ...previous, [group]: ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id] }
    })
  }
  const count = groups.reduce((total, key) => total + selection[key].length, 0)
  return <fieldset disabled={disabled} className="max-w-2xl space-y-3">
    <select className={selectStyle} aria-label="使用范围" value={mode} onChange={e => setMode(e.target.value as Audience['mode'])}>
      <option value="all">{inherit ? '继承应用使用范围' : '全体员工'}</option>
      <option value="selected">指定员工、部门或角色</option>
    </select>
    {mode === 'selected' && <>
      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="flex flex-wrap gap-1 border-b px-2 py-2" role="group" aria-label="授权对象类型">
          {groups.map(key => <Button key={key} type="button" size="sm" variant={group === key ? 'secondary' : 'ghost'}
            aria-pressed={group === key} onClick={() => { setGroup(key); setQuery('') }}>
            {labels[key]}{selection[key].length > 0 && ' · ' + selection[key].length}
          </Button>)}
        </div>
        <label className="relative m-2 block">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input type="search" className="pl-9" aria-label={'搜索' + labels[group]}
            placeholder={group === 'users' ? '搜索员工姓名、邮箱或部门' : '搜索' + labels[group]}
            value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="max-h-56 overflow-auto px-2 pb-2">
          {results.map(item => <label key={item.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted">
            <input type="checkbox" className="size-4 accent-primary" aria-label={item.name} checked={selection[group].includes(item.id)} onChange={() => toggle(group, item.id)} />
            <span className="min-w-0"><span className="block truncate">{item.name}</span>
              {group === 'users' && <small className="block truncate text-muted-foreground">{[item.department, item.email].filter(Boolean).join(' · ')}</small>}
            </span>
          </label>)}
          {!results.length && <p className="py-4 text-center text-sm text-muted-foreground">{term ? '没有匹配的' : '暂无可选'}{labels[group]}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {count ? '满足任一项即可使用' : inherit ? '保存后无人可调用此工具' : '保存后无人可使用此应用'}
        {groups.flatMap(key => selection[key].map(id => {
          const name = directory[key].find(item => item.id === id)?.name || '已失效的' + labels[key]
          return <button key={key + id} type="button" aria-label={'移除' + name} onClick={() => toggle(key, id)}
            className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-1 text-secondary-foreground">{name}<X className="size-3" /></button>
        }))}
      </div>
    </>}
    <Button size="sm" disabled={JSON.stringify(value) === JSON.stringify(audience)} onClick={() => save(value)}>保存范围</Button>
  </fieldset>
}
