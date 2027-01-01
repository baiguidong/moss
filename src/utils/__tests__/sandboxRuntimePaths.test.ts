import { afterEach, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { wrapCommandWithSandboxMacOS } from '@anthropic-ai/sandbox-runtime/dist/sandbox/macos-sandbox-utils.js'
import {
  getDangerousDirectories,
  generateProxyEnvVars,
  getDefaultWritePaths,
} from '@anthropic-ai/sandbox-runtime/dist/sandbox/sandbox-utils.js'

const originalMossConfigDir = process.env.MOSS_CONFIG_DIR

afterEach(() => {
  if (originalMossConfigDir === undefined) {
    delete process.env.MOSS_CONFIG_DIR
  } else {
    process.env.MOSS_CONFIG_DIR = originalMossConfigDir
  }
})

describe('sandbox runtime Moss paths', () => {
  test.skipIf(process.platform !== 'darwin')('sysctl formats allowed values and omits restricted ones', () => {
    const command = wrapCommandWithSandboxMacOS({
      command: '/usr/sbin/sysctl hw.ncpu hw.model kern.ostype',
      needsNetworkRestriction: false,
      readConfig: undefined,
      writeConfig: { allowOnly: [], denyWithinAllow: [] },
    })
    const result = Bun.spawnSync(['/bin/sh', '-c', command])
    expect(result.exitCode).toBe(0)
    expect(result.stdout.toString()).toMatch(/^hw.ncpu: \d+\nkern.ostype: Darwin\n$/)
    expect(result.stderr.toString()).toBe('')
  })

  test('the proxy wrapper leaves the per-command sandbox temporary directory intact', () => {
    for (const vars of [generateProxyEnvVars(), generateProxyEnvVars(3128, 1080)]) {
      expect(vars).toContain('SANDBOX_RUNTIME=1')
      expect(vars.some(value => value.startsWith('TMPDIR='))).toBe(false)
    }
  })

  test('protects Moss commands and agents instead of Claude directories', () => {
    const directories = getDangerousDirectories()

    expect(directories).toContain('.moss/commands')
    expect(directories).toContain('.moss/agents')
    expect(directories).not.toContain('.claude/commands')
    expect(directories).not.toContain('.claude/agents')
  })

  test('uses MOSS_CONFIG_DIR for sandbox debug output', () => {
    process.env.MOSS_CONFIG_DIR = '/tmp/custom-moss'

    expect(getDefaultWritePaths()).toContain(join('/tmp/custom-moss', 'debug'))
  })
})
