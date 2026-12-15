// Backfill can run before validation. Leave invalid paths intact for the tool error.
export function canExpandToolPath(path: unknown): path is string {
  return typeof path === 'string' && !path.includes('\0')
}

export function nullByteError(tool: string, field: string, value: string) {
  if (!value.includes('\0')) return null
  return {
    result: false as const,
    message: `${tool} ${field} cannot contain null bytes (\\0). Remove the null byte and try again.`,
    errorCode: 2,
  }
}
