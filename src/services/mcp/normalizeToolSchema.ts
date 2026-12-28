import type { Tool } from '@modelcontextprotocol/sdk/types.js'
import Ajv2020 from 'ajv/dist/2020.js'

type Schema = Record<string, unknown>
const isObject = (value: unknown): value is Schema =>
  !!value && typeof value === 'object' && !Array.isArray(value)

function resolveBranch(value: unknown, root: Schema): Schema {
  if (!isObject(value)) return {}
  const ref = typeof value.$ref === 'string' && /^#\/(\$defs|definitions)\/([^/]+)$/.exec(value.$ref)
  if (!ref) return value
  const defs = root[ref[1]!]
  const schema = isObject(defs) ? defs[ref[2]!] : undefined
  return isObject(schema) ? schema : value
}

export const validPropertyName = /^[a-zA-Z0-9_.-]{1,64}$/

const draft = 'https://json-schema.org/draft/2020-12/schema'
let validator: ReturnType<Ajv2020['getSchema']> | null

export function toolRejection(name: string, schema: Tool['inputSchema']): string | undefined {
  if (name.length > 128) return 'tool name exceeds the 128 character limit'
  return schemaRejection(schema)
}

export function schemaRejection(schema: Tool['inputSchema']): string | undefined {
  for (const key of Object.keys(schema.properties ?? {})) {
    if (!validPropertyName.test(key)) {
      return `property key ${JSON.stringify(key.slice(0, 80))} does not match ${validPropertyName}`
    }
  }
  // Check the meta-schema only. Never compile a server-provided schema.
  const candidate = Object.fromEntries(Object.entries(schema).filter(([, value]) => value !== null))
  if (candidate.$schema !== undefined && candidate.$schema !== draft && candidate.$schema !== draft + '#') return
  if (validator === undefined) {
    try {
      validator = new Ajv2020({ validateFormats: false }).getSchema(draft) ?? null
    } catch {
      validator = null
    }
  }
  try {
    if (!validator || validator(candidate)) return
    const error = validator.errors?.[0]
    return `schema${error?.instancePath ?? ''} ${error?.message ?? 'is invalid'}`
  } catch (error) {
    return `validation threw: ${error instanceof Error ? error.message : String(error)}`
  }
}

// The model API accepts an object at the root. Preserve alternatives inside
// each field and describe the remaining cross-field constraints to the model.
export function normalizeToolSchema<T extends Pick<Tool, 'inputSchema' | 'description'>>(tool: T): T | undefined {
  const root = tool.inputSchema
  const keys = ['anyOf', 'oneOf', 'allOf'].filter(key => key in root)
  if (!keys.length) return tool

  const properties: Record<string, Schema> = Object.create(null)
  const alternatives = new Map<string, Map<string, Schema>>()
  const required = new Set<string>()
  const groups = new Set<string>()
  const choice = keys.includes('oneOf') ? 'oneOf' : keys.includes('anyOf') ? 'anyOf' : undefined
  function merge(source: Schema, union: boolean) {
    if (!isObject(source.properties)) return
    for (const [name, field] of Object.entries(source.properties)) {
      if (!validPropertyName.test(name) || !isObject(field)) continue
      if (!(name in properties)) {
        properties[name] = field
        if (union) alternatives.set(name, new Map())
      }
      if (union) alternatives.get(name)?.set(JSON.stringify(field), field)
    }
  }
  function names(schema: Schema): string[] {
    return Array.isArray(schema.required) ? schema.required.filter(x => typeof x === 'string') : []
  }

  merge(root, false)
  const branches = new Map<string, Schema[]>()
  for (const key of keys) {
    const list = root[key]
    if (!Array.isArray(list)) return undefined
    const items = [...new Set(list.map(item => resolveBranch(item, root)))]
    branches.set(key, items)
    for (const item of items) {
      merge(item, key !== 'allOf')
      if (key === choice) {
        const fields = names(item)
        const label = fields.length ? fields : isObject(item.properties) ? Object.keys(item.properties) : []
        if (label.length) groups.add(label.join(', '))
      }
    }
  }
  for (const [name, values] of alternatives) {
    if (values.size > 1) {
      const anyOf = [...values.values()].sort((a, b) => Number(b.type === 'string') - Number(a.type === 'string'))
      properties[name] = { anyOf }
    }
  }
  for (const item of [root, ...branches.get('allOf') ?? []]) {
    for (const name of names(item)) if (name in properties) required.add(name)
  }
  for (const key of ['anyOf', 'oneOf']) {
    const items = branches.get(key)
    if (!items?.length) continue
    const counts = new Map<string, number>()
    for (const item of items) {
      for (const name of new Set(names(item))) counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    for (const [name, count] of counts) {
      if (count === items.length && name in properties) required.add(name)
    }
  }
  const inputSchema: Tool['inputSchema'] = { type: 'object', properties, required: [...required] }
  for (const key of ['$defs', 'definitions', '$schema', 'additionalProperties', 'description', 'title']) {
    if (key in root) inputSchema[key] = root[key]
  }
  if (!('additionalProperties' in root)) inputSchema.additionalProperties = true

  let note = 'Input constraint: all listed parameters apply together (flattened from a JSON Schema allOf).'
  if (choice) {
    const rule = choice === 'oneOf' ? 'exactly one' : 'at least one'
    const options = groups.size
      ? ': ' + [...groups].map(group => '(' + group + ')').join(' or ')
      : ' the documented parameter groups (flattened from a JSON Schema ' + choice + ')'
    note = 'Input constraint: Provide parameters for ' + rule + ' of' + options + '.'
  }
  return { ...tool, inputSchema, description: tool.description ? note + '\n\n' + tool.description : note }
}
