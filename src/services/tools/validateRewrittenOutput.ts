import type { Tool } from '../../Tool.js'

export function validateRewrittenOutput(
  tool: Pick<Tool, 'outputSchema'>,
  previous: unknown,
  candidate: unknown,
): unknown {
  // Validate the shape without stripping extra fields from the hook's result.
  return tool.outputSchema?.safeParse(candidate).success ? candidate : previous
}
