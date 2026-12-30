// Run explicitly on Windows, since this opens real console windows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createDesktopTerminalResolver } from '../src/desktop-terminal-launch.mjs';
import { systemTerminalCommands } from '../src/system-terminal-command.mjs';
import { createSystemTerminals } from '../src/system-terminal.mjs';
import { buildTerminalLaunch } from '../src/terminal-service.mjs';

assert.equal(process.platform, 'win32');
const apps = ['codex', 'claude', 'opencode'];
const hostFilter = process.env.MOSS_TEST_TERMINAL_HOST;
const terminals = hostFilter === 'wt' ? [] : ['console'];
const hasWindowsTerminal = systemTerminalCommands({ node: process.execPath, helper: 'probe' }).length === 2;
if (hostFilter === 'wt') assert.ok(hasWindowsTerminal, 'Windows Terminal is required for this run');
if (hasWindowsTerminal) terminals.push('wt');
else console.log('wt.exe is not installed. Only independent PowerShell consoles will be exercised.');

for (const host of terminals) {
  for (const action of ['terminal', 'new', 'resume', ...apps]) {
    test(host + ' / ' + action, { timeout: 45000 }, async t => {
      const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "Moss 中文 ' & $-"));
      t.after(() => fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 4 }));
      const transcriptPath = path.join(workspace, "record ' &.jsonl");
      const result = path.join(workspace, 'result.json');
      const launcher = path.join(workspace, "probe ' $.mjs");
      fs.copyFileSync(path.join(import.meta.dirname, 'fixtures', 'terminal-windows-probe.mjs'), launcher);
      fs.writeFileSync(transcriptPath, '');
      const session = { id: 'one', workspace, agentMode: 'local', permissionMode: 'default', underlyingSessionId: 'record' };
      const extensions = apps.map(command => ({
        command, launcher, bin: workspace, data: workspace,
        connection: () => ({ model: 'fixture', url: 'http://127.0.0.1', custom: true }),
      }));
      const resolve = createDesktopTerminalResolver({
        getSession: () => session, getSettings: () => ({}), isReadOnly: () => false,
        isAppSession: () => false, assertAllowed() {},
        resolveLaunch: ({ action }) => buildTerminalLaunch({
          action, session, transcriptPath, extensions, cliPath: launcher,
          nodePath: process.execPath, pythonPath: process.execPath,
          env: { ...process.env, TEST_TERMINAL_WORKSPACE: workspace, TEST_TERMINAL_RESULT: result,
            TEST_TERMINAL_TRANSCRIPT: transcriptPath, TEST_TERMINAL_PROBE: launcher },
        }),
      });
      const launch = await resolve({ sessionId: session.id, action });
      if (!apps.includes(action)) {
        const script = Buffer.from(launch.args.at(-1), 'base64').toString('utf16le');
        const probe = action === 'terminal' ? '; & $env:MOSS_NODE_PATH $env:TEST_TERMINAL_PROBE' : '';
        // Exit the interactive Shell after the probe instead of waiting for user input.
        launch.args[launch.args.length - 1] = Buffer.from(script + probe + '; exit $LASTEXITCODE', 'utf16le').toString('base64');
      }
      const events = [];
      const system = createSystemTerminals({
        commands: options => {
          const commands = systemTerminalCommands(options);
          return [host === 'wt' ? commands[0] : commands.at(-1)];
        },
        report: event => events.push(event),
      });
      t.after(() => system.dispose());
      await system.open(launch);
      for (let i = 0; i < 200 && system.hasActive(); i++) await delay(100);
      assert.equal(system.hasActive(), false, JSON.stringify(events));
      assert.equal(events.find(event => event.event === 'process-exit')?.code, 0, JSON.stringify(events));
      assert.equal(events.filter(event => event.event === 'process-started').length, 1);
      const expectedApps = apps.includes(action) ? [action] : apps;
      assert.equal(events.filter(event => event.event === 'proxy-closed').length, expectedApps.length);
      const { sameSpelling, ...observation } = JSON.parse(fs.readFileSync(result, 'utf8'));
      if (!sameSpelling) t.diagnostic('PowerShell returned a different path spelling. Checking directory identity.');
      assert.deepEqual(observation, {
        input: true, output: true, cwd: true, node: true, apps: expectedApps,
        directory: action === 'new' || action === 'resume', resumed: action === 'resume',
        scrollback: action === 'codex', bypass: false,
      });
    });
  }
}
