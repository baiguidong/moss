import { getInitialSettings } from '../settings/settings.js'
import { getPlatform } from '../platform.js'
import { isBashToolEnabled, isPowerShellToolEnabled } from './shellToolUtils.js'

/**
 * Resolve the platform shell. PowerShell is the native Windows default while
 * Git Bash remains an optional compatibility shell.
 */
export function resolvePlatformDefaultShell(): 'bash' | 'powershell' {
  const preferred = getPlatform() === 'windows' ? 'powershell' : 'bash'
  if (preferred === 'powershell' && isPowerShellToolEnabled()) return 'powershell'
  if (preferred === 'bash' && isBashToolEnabled()) return 'bash'
  if (isPowerShellToolEnabled()) return 'powershell'
  return 'bash'
}

export function resolveDefaultShell(): 'bash' | 'powershell' {
  // Input-box `!` commands may override the platform default in settings.
  return getInitialSettings().defaultShell ?? resolvePlatformDefaultShell()
}
