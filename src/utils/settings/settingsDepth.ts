import type { ValidationError } from './validation.js'

const maxDepth = 64

// The input comes from JSON.parse. Traverse discarded branches without recursion.
function containsOnlyEmptyObjects(value: object): boolean {
  const pending = [value]
  while (pending.length) {
    const item = pending.pop()!
    if (Array.isArray(item)) return false
    for (const child of Object.values(item)) {
      if (child === null || typeof child !== 'object') return false
      pending.push(child)
    }
  }
  return true
}

// Copy while limiting depth. A full structuredClone can overflow before validation,
// and filtering in place would modify the cached JSON document.
export function copySettingsForLoad(input: unknown, file: string) {
  const warnings: ValidationError[] = []
  const warned = new Set<string>()
  const path: string[] = []

  function copy(value: unknown): unknown {
    if (value === null || typeof value !== 'object') return value
    if (path.length === maxDepth) {
      const top = path[0]!
      if (!warned.has(top)) {
        warned.add(top)
        warnings.push({
          file,
          path: [...path.slice(0, 6), '…'].join('.'),
          severity: 'warning',
          depthWarning: true,
          message: `Moss ignores values nested more than ${maxDepth} levels deep and omits them when it saves this file. Reduce the nesting under "${top}".`,
        })
      }
      return containsOnlyEmptyObjects(value) ? undefined : null
    }
    if (Array.isArray(value)) {
      return value.map((entry, index) => {
        path.push(String(index))
        const result = copy(entry)
        path.pop()
        return result ?? null
      })
    }
    const result: Record<string, unknown> = { ...value }
    for (const key of Object.keys(result)) {
      path.push(key)
      const child = copy(result[key])
      path.pop()
      if (child === undefined) delete result[key]
      else result[key] = child
    }
    return result
  }

  return { data: copy(input), warnings }
}
