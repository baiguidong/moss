import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { selectStyle } from './presentation'
import type { Audience, Directory } from './model'

export function AudienceEditor({
  audience,
  inherit = false,
  directory,
  disabled,
  save,
}: {
  inherit?: boolean
  audience: Audience
  directory: Directory
  disabled: boolean
  save: (value: Audience) => void
}) {
  const [value, setValue] = useState<Audience>(audience)
  const labels = { users: '员工', departments: '直属部门', roles: '角色' }
  return (
    <div>
      <fieldset disabled={disabled} className="mt-2 space-y-2">
        <select
          className={selectStyle}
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
          <option value="all">{inherit ? '继承应用使用范围' : '全员可用'}</option>
          <option value="selected">匹配任一授权对象</option>
        </select>
        {value.mode === 'selected' &&
          (['users', 'departments', 'roles'] as const).map((group) => (
            <fieldset key={group} className="space-y-2 py-2 text-sm">
              <legend className="text-muted-foreground">{labels[group]}</legend>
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
        {inherit &&
          value.mode === 'selected' &&
          !value.users.length &&
          !value.departments.length &&
          !value.roles.length && (
            <p className="text-sm text-muted-foreground">未选择授权对象，保存后所有员工均无法调用此工具。</p>
          )}
        <Button
          size="sm"
          variant="outline"
          disabled={JSON.stringify(value) === JSON.stringify(audience)}
          onClick={() => save(value)}
        >
          保存范围
        </Button>
      </fieldset>
    </div>
  )
}
