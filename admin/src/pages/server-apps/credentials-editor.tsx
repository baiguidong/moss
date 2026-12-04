import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { credentialFields, type Instance } from './model'
import { Section } from './presentation'

export function CredentialsEditor({ app, canEdit, busy, save }: {
  app: Instance
  canEdit: boolean
  busy: boolean
  save(credentials: Record<string, string>): Promise<boolean>
}) {
  const [values, setValues] = useState<Record<string, string>>({})
  const current = credentialFields(app)
  const pending = app.pending ? credentialFields(app.pending) : []
  const fields = [...current, ...pending.filter(field => !current.some(item => item.key === field.key))]
  const savedKeys = app.configuredKeys ?? (app.configured ? ['key'] : [])
  const patch = Object.fromEntries(Object.entries(values).filter(([, value]) => value))
  if (!fields.length) return null
  return <Section title="应用密钥">
    <form className="max-w-xl space-y-4" onSubmit={async event => {
      event.preventDefault()
      if (await save(patch)) setValues({})
    }}>
      {fields.map(field => <label key={field.key} className="grid gap-1.5 text-sm">
        <span className="flex flex-wrap items-center gap-2">
          <strong className="font-medium">{field.label}</strong>
          {field.key !== 'key' && <code className="text-xs text-muted-foreground">{field.key}</code>}
          <span className="ml-auto text-xs text-muted-foreground">
            {!current.some(item => item.key === field.key) && '待发布版本 · '}
            {savedKeys.includes(field.key) ? '已配置' : field.required === false ? '选填' : '待填写'}
          </span>
        </span>
        {canEdit && <Input type="password" autoComplete="new-password" maxLength={2048} aria-label={field.label}
          placeholder={savedKeys.includes(field.key) ? '已保存，输入新值可替换' : '输入' + field.label}
          disabled={busy} value={values[field.key] || ''} onChange={e => setValues({ ...values, [field.key]: e.target.value })} />}
      </label>)}
      {canEdit && <Button size="sm" disabled={busy || !Object.keys(patch).length}>保存密钥</Button>}
    </form>
  </Section>
}
