import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const args of [
  ['--await-initialize', '--worktree', 'sample', '--tmux'],
  ['-w', 'sample', '--tmux=classic', '--await-initialize'],
  ['--tmux', '--await-initialize', '--worktree=sample'],
  ['--await-initialize', '--bg'],
  ['--background', '--await-initialize'],
]) {
  test(`rejects ${args.join(' ')} before starting a session`, () => {
    const cwd = mkdtempSync(join(tmpdir(), 'moss-launch-'));
    try {
      const result = spawnSync(process.execPath, [join(import.meta.dir, 'cli.tsx'), ...args], {
        cwd,
        env: { HOME: cwd, MOSS_CONFIG_DIR: cwd, PATH: process.env.PATH },
        encoding: 'utf8',
        timeout: 4000,
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('--await-initialize cannot be combined');
      expect(result.stderr).toContain('initialize request');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
}
