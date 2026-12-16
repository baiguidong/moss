import { expect, spyOn, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as config from '../../utils/config.js'
import { normalizePathForConfigKey } from '../../utils/path.js'
import { isAgentOriginTrusted } from './agentTrust.js'

test('trust in a child workspace does not authorize a parent agent', () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-origin-'))
  const child = mkdtempSync(join(root, 'child-'))
  const project = { source: 'projectSettings' as const, baseDir: join(root, '.moss', 'agents') }
  const original = config.getGlobalConfig()
  const trust = { ...config.getCurrentProjectConfig(), hasTrustDialogAccepted: true }
  const stub = spyOn(config, 'getGlobalConfig')
  try {
    stub.mockReturnValue({ ...original, projects: { [normalizePathForConfigKey(child)]: trust } })
    expect(isAgentOriginTrusted(project)).toBe(false)
    expect(isAgentOriginTrusted({ ...project, source: 'userSettings' })).toBe(true)
    stub.mockReturnValue({ ...original, projects: { [normalizePathForConfigKey(root)]: trust } })
    expect(isAgentOriginTrusted(project)).toBe(true)
  } finally {
    stub.mockRestore()
    rmSync(root, { recursive: true, force: true })
  }
})
