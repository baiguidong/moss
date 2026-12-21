import { checkHasTrustDialogAccepted } from '../../utils/config.js'
import { getEnabledSettingSources } from '../../utils/settings/constants.js'
import { getSettingsForSource } from '../../utils/settings/settings.js'
import { getMcpPolicyBlockReason, isMcpServerDisabled } from '../../services/mcp/config.js'
import type { ScopedMcpServerConfig } from '../../services/mcp/types.js'

const sensitiveKey = /authorization|bearer|token|cookie|credential|secret|passw(?:or)?d|session[-_]?id|(?:api|private|access|signing)[-_]?key/i

export function displayValue(key: string, value: string): string {
  return sensitiveKey.test(key) ? '[REDACTED]' : value
}

export function singleLine(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*):-[^}]*\}/g, '${$1}')
}

export function healthIssue(message: string, server: ScopedMcpServerConfig): string {
  const fields = 'headers' in server ? server.headers : 'env' in server ? server.env : undefined
  for (const value of Object.values(fields ?? {})) {
    if (value) message = message.replaceAll(value, '[REDACTED]')
  }
  return singleLine(message).replace(/^MCP error -?\d+: /i, '').replace(/^([A-Z_]+): (?:\1: )+/, '$1: ').slice(0, 320)
}

type ApprovalSettings = {
  disabledMcpjsonServers?: string[]
  enabledMcpjsonServers?: string[]
  enableAllProjectMcpServers?: boolean
}

export function projectApproval(
  name: string,
  sources: ApprovalSettings[],
  trusted: boolean,
  project?: ApprovalSettings,
) {
  const settings = trusted && project ? [...sources, project] : sources
  if (settings.some(s => s.disabledMcpjsonServers?.includes(name))) return 'rejected'
  return settings.some(s => s.enabledMcpjsonServers?.includes(name) || s.enableAllProjectMcpServers)
    ? 'approved' : 'pending'
}

export function inspectionBlock(name: string, server: ScopedMcpServerConfig): string | undefined {
  if (getMcpPolicyBlockReason(name, server)) return 'Blocked by policy'
  if (isMcpServerDisabled(name)) return '⊘ Disabled for this project (re-enable via /mcp)'
  if (server.scope !== 'project') return

  // A piped status command must never grant consent to execute repository code.
  const sources = getEnabledSettingSources()
  const approval = projectApproval(
    name,
    sources.filter(s => s !== 'projectSettings').map(s => getSettingsForSource(s) ?? {}),
    checkHasTrustDialogAccepted(),
    sources.includes('projectSettings') ? getSettingsForSource('projectSettings') ?? undefined : undefined,
  )
  if (approval === 'rejected') return '✗ Rejected (see disabledMcpjsonServers in settings)'
  if (approval === 'pending') return '⏸ Pending approval'
}
