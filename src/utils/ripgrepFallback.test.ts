import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('concurrent searches recover when the bundled ripgrep disappears', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moss-stale-rg-'))
  try {
    writeFileSync(join(dir, 'probe.txt'), 'needle')
    const child = Bun.spawn([process.execPath, '-e', `
      import assert from 'node:assert/strict'
      import { ripGrep, ripgrepCommand } from './src/utils/ripgrep.ts'
      const dir = process.env.TEST_DIR
      const search = (signal = new AbortController().signal) =>
        ripGrep(['-l', 'needle'], '.', signal, dir)
      await assert.rejects(search(AbortSignal.abort()), { name: 'AbortError' })
      assert.equal(ripgrepCommand().rgPath, process.env.MOSS_RIPGREP_PATH)
      const results = await Promise.all([search(), search()])
      assert.equal(ripgrepCommand().rgPath, 'rg')
      results.push(await search())
      for (const lines of results) {
        assert.equal(lines.length, 1)
        assert.ok(lines[0].endsWith('probe.txt'))
      }
    `], {
      env: { ...process.env, TEST_DIR: dir, USE_BUILTIN_RIPGREP: '1', MOSS_RIPGREP_PATH: join(dir, 'missing') },
      stderr: 'pipe', stdout: 'ignore',
    })
    const errors = await new Response(child.stderr).text()
    expect(await child.exited, errors).toBe(0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
