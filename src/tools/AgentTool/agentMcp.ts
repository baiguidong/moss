import type { ScopedMcpServerConfig } from '../../services/mcp/types.js'
import type { AgentDefinition, AgentMcpServerSpec } from './loadAgentsDir.js'

export function canLoadInlineMcp(
  source: AgentDefinition['source'],
  hasTrust: () => boolean,
): boolean {
  return source === 'flagSettings' || source === 'userSettings' ||
    source === 'policySettings' || source === 'built-in' || hasTrust()
}

export function inlineMcpEntry(
  spec: AgentMcpServerSpec,
): [string, ScopedMcpServerConfig] | undefined {
  if (typeof spec === 'string') return
  const entries = Object.entries(spec)
  if (entries.length !== 1) return
  const [name, config] = entries[0]!
  // Agent definitions cannot supply transports owned by the host.
  if (config.type === 'sdk' || config.type === 'sse-ide' || config.type === 'ws-ide') return
  if (/^(claude-in-chrome|webagent|claude-code-remote)$/i.test(name)) return
  return [name, { ...config, scope: 'dynamic' }]
}

export function subagentMcpBlockReason(
  source: AgentDefinition['source'],
  strict: boolean,
  bare: boolean,
  remote: boolean,
  enterprise: boolean,
): string | undefined {
  if (strict && source !== 'flagSettings') return '--strict-mcp-config'
  if (bare) return '--bare'
  if (remote) return 'remote mode'
  if (enterprise) return 'enterprise MCP config'
}

export function mainAgentMcpConfigs(
  agent: Pick<AgentDefinition, 'source' | 'mcpServers'>,
  strict: boolean,
  hasTrust: () => boolean,
): Record<string, ScopedMcpServerConfig> {
  if (strict && agent.source !== 'flagSettings') return {}
  if (!canLoadInlineMcp(agent.source, hasTrust)) return {}
  const configs = new Map<string, ScopedMcpServerConfig>()
  for (const spec of agent.mcpServers ?? []) {
    const entry = inlineMcpEntry(spec)
    if (entry) configs.set(...entry)
  }
  return Object.fromEntries(configs)
}
