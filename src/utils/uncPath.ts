// NT device paths can address network resources without a leading double slash.
export function hasUncOrDevicePrefix(path: string): boolean {
  return path.startsWith('\\\\') || path.startsWith('//') ||
    (process.platform === 'win32' && /^[\\/]\?\?[\\/]/.test(path))
}
