import type { ElicitRequestFormParams, ElicitResult } from '@modelcontextprotocol/sdk/types.js'
import { getMultiSelectValues, validateElicitationInput } from '../../utils/mcp/elicitationValidation.js'

export type DesktopMcpForm = {
  serverName: string
  requestId: string | number
  params: ElicitRequestFormParams
  signal: AbortSignal
  validate: (value: unknown) => void
}

export type DesktopMcpFormHandler = (request: DesktopMcpForm) => Promise<ElicitResult>

/** Validate against the schema retained by the originating connection. */
export function validateFormContent(schema: ElicitRequestFormParams['requestedSchema'], content: unknown) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error('表单内容无效。')
  const values = content as Record<string, unknown>
  for (const key of schema.required ?? []) {
    if (!Object.hasOwn(values, key)) throw new Error('请填写必填项：' + key)
  }
  for (const [key, value] of Object.entries(values)) {
    if (!Object.hasOwn(schema.properties, key)) throw new Error('未知字段：' + key)
    const field = schema.properties[key]!
    const label = field.title || key
    if (field.type === 'array') {
      const allowed = getMultiSelectValues(field)
      if (!Array.isArray(value) || !value.every(v => allowed.includes(v)) || new Set(value).size !== value.length ||
          value.length < (field.minItems ?? 0) || value.length > (field.maxItems ?? Infinity)) throw new Error('请检查多选字段：' + label)
    } else {
      const expected = field.type === 'integer' ? 'number' : field.type
      if (typeof value !== expected || (expected === 'number' && !Number.isFinite(value))) throw new Error('字段类型错误：' + label)
      if (field.type === 'boolean') continue
      const check = validateElicitationInput(String(value), field)
      if (!check.isValid) throw new Error(label + '：' + check.error)
    }
  }
}
