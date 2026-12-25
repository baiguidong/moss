import { z } from 'zod/v4'
import type { Tool, ToolUseContext } from '../../Tool.js'
import { formatZodValidationError } from '../../utils/toolErrors.js'

/** Only hook output may discard schema-unknown keys. UI edits stay strict. */
export async function validateRewrittenInput(
  tool: Tool,
  input: Record<string, unknown>,
  context: ToolUseContext,
  source: 'strict' | 'hook' | 'permissionUI' = 'strict',
): Promise<Record<string, unknown>> {
  context.abortController.signal.throwIfAborted()
  let candidate = input
  if (source === 'hook' && Object.keys(input).some(key => /^__artifact/i.test(key))) {
    throw new Error('InputValidationError: __artifact keys are reserved')
  }
  let sedEdit: { filePath: string; newContent: string } | undefined
  if (tool.name === 'Bash' && input && '_simulatedSedEdit' in input) {
    if (source !== 'permissionUI') throw new Error('InputValidationError: _simulatedSedEdit is reserved for the permission UI')
    sedEdit = z.strictObject({ filePath: z.string(), newContent: z.string() }).parse(input._simulatedSedEdit)
    const { _simulatedSedEdit, ...rest } = input
    candidate = rest
  }
  // Only the plan approval UI receives the injected preview fields.
  const schema = source === 'permissionUI' && tool.name === 'ExitPlanMode'
    ? z.strictObject({ plan: z.string().optional(), planFilePath: z.string().optional() })
    : tool.inputSchema
  const parser = source !== 'hook' && 'strict' in schema && typeof schema.strict === 'function'
    ? schema.strict()
    : schema
  let result = parser.safeParse(candidate)
  if (source === 'hook' && !result.success) {
    const issues: z.core.$ZodIssue[] = result.error.issues
    const unknown = issues.filter(issue => issue.code === 'unrecognized_keys')
    if (unknown.length) {
      const cleaned = structuredClone(candidate)
      for (const issue of unknown) {
        let target: unknown = cleaned
        for (const key of issue.path) {
          if (!target || typeof target !== 'object' || !Object.hasOwn(target, key)) {
            target = undefined
            break
          }
          target = Reflect.get(target, key)
        }
        if (target && typeof target === 'object') {
          for (const key of issue.keys) Reflect.deleteProperty(target, key)
        }
      }
      result = parser.safeParse(cleaned)
    }
  }
  if (!result.success) throw new Error(`InputValidationError: ${formatZodValidationError(tool.name, result.error)}`)
  const checked = await tool.validateInput?.(result.data, context)
  if (checked?.result === false) throw new Error(`InputValidationError: ${checked.message}`)
  context.abortController.signal.throwIfAborted()
  return sedEdit ? { ...result.data, _simulatedSedEdit: sedEdit } : result.data
}
