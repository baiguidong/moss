import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { randomBytes, createHash } from 'node:crypto';
import { JsonAppStateStore } from '../../packages/app-runtime/src/state/index.mjs';
import { createHostdClient } from '../src/resource-monitor/hostd-client.mjs';
import { createWindowsStage } from '../src/windows-update-stage.mjs';

async function waitFor(check, label) {
  const deadline = Date.now() + 150000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(150);
  }
  throw Error('Timed out waiting for ' + label);
}

async function handoffWhenIdle(client, candidate, label) {
  await waitFor(async () => {
    try {
      await client.handoff(candidate);
      return true;
    } catch (error) {
      if (error.code !== 'hostd_busy') throw error;
      return false;
    }
  }, label);
}

// Use two isolated directories of the signed-off payload. The real Setup and
// launcher are exercised, without publishing a synthetic successor version.
export async function verifyWindowsUpdate(installDir, setup, home) {
  // Installation is verified before this test. Its handoff starts after the
  // desktop's production shutdown phase, so use an idle fixture with no App backends.
  const appState = await new JsonAppStateStore(path.join(home, 'app-runtime-state.json')).initialize();
  await appState.transaction(state => {
    for (const installation of Object.values(state.installations)) installation.enabled = false;
  });
  const current = path.join(installDir, 'moss-current');
  const version = (await fs.readFile(current, 'utf8')).trim();
  const versions = path.join(installDir, 'versions');
  const old = path.join(versions, '0.0.0');
  const launcher = path.join(installDir, 'Moss.exe');
  await fs.rename(path.join(versions, version), old);
  await fs.writeFile(current, '0.0.0');
  const token = randomBytes(16).toString('hex');
  const env = { ...process.env, MOSS_HOME: home, MOSS_RUNTIME_HOME: path.join(home, 'runtimes'), MOSS_DISABLE_AUTO_UPDATE: 'true' };
  const app = spawn(path.join(old, 'Moss.exe'), [], { env: { ...env, MOSS_UPDATE_HEALTH: token }, stdio: 'ignore' });
  const before = path.join(old, '.ready-' + token);
  const id = createHash('sha256').update(setup).digest('hex');
  const candidate = { version, id, asset: { windowsStage: 1 } };
  const hostdClient = createHostdClient({ home, executable: path.join(old, 'resources', 'hostd', 'moss-hostd.exe') });
  const stage = createWindowsStage({ root: installDir, hostdClient });

  try {
    await waitFor(() => fs.access(before).then(() => true, () => false), 'old window and session list');
    if (!(await hostdClient.health()).capabilities?.includes('updateStage')) throw Error('Update staging capability missing');
    await stage.stage(candidate, setup);
    if (!await stage.prepared(candidate) || app.exitCode !== null) throw Error('Background stage affected running Moss');
    await handoffWhenIdle(hostdClient, candidate, 'old hostd to finish background work and accept the staged update');
    const helper = spawn(launcher, [], { env: { ...env, MOSS_SWITCH_VERSION: version, MOSS_SWITCH_PID: String(app.pid) }, stdio: 'ignore' });
    const closed = once(helper, 'exit');
    await delay(1200);
    for (let i = 0; i < 3; i++) execFileSync(launcher, [], { env, timeout: 10000 });
    app.kill();
    await waitFor(async () => (await fs.readFile(current, 'utf8')).trim() === version, 'new main window and launcher commit');
    if ((await closed)[0] !== 0) throw Error('Moss launcher failed');
    const handoff = JSON.parse(await fs.readFile(path.join(home, 'hostd/update-handoff.json'), 'utf8'));
    if (handoff.phase !== 'ready' || handoff.candidateId !== id || handoff.instanceId === handoff.previousInstance) {
      throw Error('New desktop did not confirm its own hostd');
    }
    const activeDir = path.join(versions, version);
    const activeExe = path.join(activeDir, 'Moss.exe');
    const activeClient = createHostdClient({ home, executable: path.join(activeDir, 'resources', 'hostd', 'moss-hostd.exe') });
    const failedVersion = version === '0.0.1' ? '0.0.2' : '0.0.1';
    const failedId = createHash('sha256').update(id + '-missing').digest('hex');
    const desktopPid = Number(execFileSync('powershell.exe', ['-NoProfile', '-Command',
      "$p = @(Get-CimInstance Win32_Process -Filter ('ParentProcessId = ' + $env:MOSS_VERIFY_PARENT) | Where-Object { $_.ExecutablePath -eq $env:MOSS_VERIFY_EXE }); if ($p.Count -ne 1) { throw 'Expected one desktop child from the update launcher' }; $p[0].ProcessId"],
    { env: { ...env, MOSS_VERIFY_EXE: activeExe, MOSS_VERIFY_PARENT: String(helper.pid) }, encoding: 'utf8' }).trim());
    if (!Number.isSafeInteger(desktopPid) || desktopPid <= 0) throw Error('Updated desktop process missing');
    await handoffWhenIdle(activeClient, { version: failedVersion, id: failedId }, 'updated hostd to finish background work and accept the rollback test');
    const rollback = spawn(launcher, [], { env: { ...env, MOSS_SWITCH_VERSION: failedVersion, MOSS_SWITCH_PID: String(desktopPid) }, stdio: 'ignore' });
    const rolledBack = once(rollback, 'exit');
    process.kill(desktopPid);
    if ((await rolledBack)[0] !== 1) throw Error('Launcher accepted a missing candidate');
    await waitFor(async () => {
      const journal = JSON.parse(await fs.readFile(path.join(home, 'hostd/update-handoff.json'), 'utf8'));
      return journal.phase === 'rolledBack' && journal.candidateId === failedId;
    }, 'restored desktop and hostd after launch failure');
    if ((await fs.readFile(current, 'utf8')).trim() !== version) throw Error('Rollback changed current version');
    console.log('Verified background preparation, repeated shortcut activation, new session-list readiness and failed launch rollback.');
  } finally {
    if (app.exitCode === null) app.kill();
    // Stop only Electron processes launched from this temporary installation.
    execFileSync('powershell.exe', ['-NoProfile', '-Command',
      'Get-Process Moss,moss-hostd -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($env:MOSS_VERIFY_ROOT, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force; exit 0'],
    { env: { ...env, MOSS_VERIFY_ROOT: installDir + path.sep } });
  }
}
