import { expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizePathForConfigKey } from './path.js'

test('embedded sessions read and save only their own project config', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'moss-project-config-')))
  try {
    const projects = ['alpha', 'beta'].map(name => {
      const cwd = join(root, name)
      mkdirSync(cwd)
      return [normalizePathForConfigKey(cwd), { mcpServers: { [name]: { command: 'echo' } } }]
    })
    const file = join(root, 'moss.json')
    writeFileSync(file, JSON.stringify({ projects: Object.fromEntries(projects) }))

    // The test environment normally substitutes one shared in-memory project.
    const script = `
      import { join } from 'node:path'
      import { runWithCwdOverride } from './cwd.ts'
      import { enableConfigs, getCurrentProjectConfig, saveCurrentProjectConfig } from './config.ts'
      enableConfigs()
      const read = () => Object.keys(getCurrentProjectConfig().mcpServers ?? {})
      const run = name => runWithCwdOverride(join(process.env.MOSS_CONFIG_DIR, name), async () => {
        const before = read()
        await Promise.resolve()
        saveCurrentProjectConfig(current => ({ ...current, allowedTools: [name] }))
        return [before, read()]
      })
      console.log(JSON.stringify(await Promise.all([run('alpha'), run('beta')])))
    `
    const result = spawnSync(process.execPath, ['-e', script], {
      cwd: import.meta.dir,
      env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root, MOSS_HOME: root },
      encoding: 'utf8',
    })
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual([
      [['alpha'], ['alpha']],
      [['beta'], ['beta']],
    ])
    const saved = JSON.parse(readFileSync(file, 'utf8')).projects
    for (const name of ['alpha', 'beta']) {
      expect(saved[normalizePathForConfigKey(join(root, name))].allowedTools).toEqual([name])
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
