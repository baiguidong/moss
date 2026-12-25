import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('a deleted working directory gives an actionable error without breaking --version', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'moss-launch-'));
  try {
    const run = (arg: string) => spawnSync(process.execPath, ['-e', `
      process.argv = ['bun', 'cli', ${JSON.stringify(arg)}];
      process.cwd = () => { throw Object.assign(new Error('uv_cwd'), { code: 'ENOENT' }); };
      await import(${JSON.stringify(new URL('./cli.tsx', import.meta.url).href)});
    `], {
      cwd,
      env: { HOME: cwd, MOSS_CONFIG_DIR: cwd, PATH: process.env.PATH },
      encoding: 'utf8',
      timeout: 4000,
    });
    const help = run('--help');
    expect(help.status).toBe(1);
    expect(help.stderr).toContain('Start Moss from an existing directory');
    expect(help.stderr).not.toContain('uv_cwd');
    const version = run('--version');
    expect(version.status).toBe(0);
    expect(version.stdout).toContain('(Moss)');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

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
