import { basename, dirname, resolve } from 'node:path'
import { checkHasTrustDialogAccepted, getGlobalConfig } from '../../utils/config.js'
import { findCanonicalGitRoot } from '../../utils/git.js'
import { normalizePathForConfigKey } from '../../utils/path.js'
import type { AgentDefinition } from './loadAgentsDir.js'

export function isAgentOriginTrusted(
  agent: Pick<AgentDefinition, 'source' | 'baseDir'>,
): boolean {
  if (agent.source === 'flagSettings' || agent.source === 'userSettings' ||
      agent.source === 'policySettings' || agent.source === 'built-in') return true
  if (!agent.baseDir) return checkHasTrustDialogAccepted()

  // Trust in the active workspace cannot authorize an agent from a different root.
  const parent = dirname(agent.baseDir)
  const origin = basename(agent.baseDir) === 'agents' && basename(parent) === '.moss'
    ? dirname(parent)
    : agent.baseDir
  const key = normalizePathForConfigKey(findCanonicalGitRoot(origin) ?? resolve(origin))
  return getGlobalConfig().projects?.[key]?.hasTrustDialogAccepted === true
}
