import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { systemTerminalCommands, terminalScript } from '../src/system-terminal-command.mjs';
import { createSystemTerminals } from '../src/system-terminal.mjs';

test('platforms preserve literal arguments and use the independent Windows console fallback', () => {
  const node = "C:\\中文 项目\\'$(echo no); &\\node.exe";
  const helper = "C:\\Temp Folder\\James'\\helper.mjs";
  const env = { LOCALAPPDATA: 'C:\\Users\\user name\\AppData\\Local', SystemRoot: 'C:\\Windows' };
  const commands = executable => systemTerminalCommands({ node, helper, platform: 'win32', env, executable });
  const [wt, fallback] = commands(() => true);
  assert.match(wt.file, /WindowsApps\\wt.exe$/);
  assert.equal(wt.retryHandshake, true);
  assert.equal(fallback.retryHandshake, undefined);
  assert.equal(wt.args.at(-2), '-EncodedCommand');
  const decoded = Buffer.from(wt.args.at(-1), 'base64').toString('utf16le');
  assert.ok(decoded.endsWith("& '" + node.replaceAll("'", "''") + "' '" + helper.replaceAll("'", "''") + "'"));
  assert.deepEqual(commands(() => false), [fallback]);
  assert.match(Buffer.from(fallback.args.at(-1), 'base64').toString('utf16le'), /Start-Process .*powershell.exe/);
  assert.equal(fallback.windowsHide, true);
  const linux = { node, helper, platform: 'linux', env: { PATH: '.:/usr/bin' }, executable: f => f.endsWith('/gnome-terminal') };
  assert.deepEqual(systemTerminalCommands(linux), [{ file: '/usr/bin/gnome-terminal', args: ['--', node, helper] }]);
  assert.deepEqual(systemTerminalCommands({ ...linux, executable: () => false }), []);
  for (const [host, bundle] of [['system', 'com.apple.Terminal'], ['iterm2', 'com.googlecode.iterm2']]) {
    const [mac] = systemTerminalCommands({ platform: 'darwin', host, script: '/tmp/Moss.command' });
    assert.deepEqual(mac.args, ['-b', bundle, '/tmp/Moss.command']);
  }
  assert.ok(terminalScript("a'b", '$(id)').includes("'a'\\''b' '$(id)'"));
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "Moss 中文 ' & $-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const trace = [];
  const launch = { shell: process.execPath, args: ['-e', 'process.exit(0)'], cwd: root,
    env: { MOSS_NODE_PATH: process.execPath, TEST_SECRET: 'never put this in the log' } };
  const commands = ({ node, helper }) => [{ file: node, args: [helper] }];
  const report = event => trace.push(event);
  return { root, trace, launch, commands, report };
}

test('one-shot handoff follows the actual child and keeps credentials out of the launcher and diagnostics', async t => {
  const { root, trace, launch, commands, report } = fixture(t);
  let helper, processHandle;
  const system = createSystemTerminals({ commands, report, open: command => {
    [helper] = command.args;
    assert.equal(JSON.stringify(command).includes('SECRET'), false);
    assert.equal(fs.readFileSync(helper, 'utf8').includes(launch.env.TEST_SECRET), false);
    if (process.platform !== 'win32') assert.equal(fs.statSync(path.dirname(helper)).mode & 0o077, 0);
    processHandle = spawn(command.file, command.args, { stdio: 'ignore' });
    const opener = new EventEmitter();
    queueMicrotask(() => opener.emit('exit', 0));
    return opener;
  } });
  t.after(() => system.dispose());
  launch.extensions = [{ command: 'codex', data: root, connection: () => ({ model: 'test', url: 'http://localhost', custom: true }) }];
  launch.args = ['-e', [
    'const fs = require("node:fs");',
    'const url = process.env.MOSS_CODEX_ENDPOINT;',
    'const token = process.env.MOSS_CODEX_TICKET;',
    'fetch(url+"/connection",{headers:{authorization:"Bearer "+token}}).then(async response=>{',
    'if (!response.ok || (await response.json()).model!=="test") process.exit(2);',
    'fs.writeFileSync("ok",url);',
    'setTimeout(()=>process.exit(0),100);})',
  ].join('')];
  const result = await system.open(launch);
  assert.equal(system.hasActive(), true);
  assert.equal(fs.existsSync(helper), false);
  assert.deepEqual((await once(processHandle, 'exit'))[0], 0);
  const url = fs.readFileSync(path.join(root, 'ok'), 'utf8');
  assert.equal(system.hasActive(), false);
  await assert.rejects(fetch(url + '/connection'));
  assert.ok(trace.every(event => event.terminalId === result.terminalId));
  assert.ok(trace.some(event => event.event === 'process-exit' && event.code === 0));
  assert.ok(trace.some(event => event.event === 'proxy-closed'));
  assert.doesNotMatch(JSON.stringify(trace), /TEST_SECRET|never put|Bearer|MOSS_CODEX|localhost|127\.0\.0\.1|中文/);
});

test('rejects an invalid handshake, times out without giving out a plan and removes temporary files', async t => {
  const { launch, commands, report } = fixture(t);
  let helper;
  const system = createSystemTerminals({ commands, report, timeoutMs: 180, open: command => {
    [helper] = command.args;
    const file = path.join(path.dirname(helper), 'handshake.json');
    const { endpoint } = JSON.parse(fs.readFileSync(file, 'utf8'));
    const socket = net.connect(endpoint, () => socket.write('{"nonce":"wrong"}\n'));
    socket.on('data', () => assert.fail('unexpected launch details'));
    socket.on('error', () => {});
    return new EventEmitter();
  } });
  t.after(() => system.dispose());
  await assert.rejects(system.open(launch), error => error.canFallback === true && /限定时间/.test(error.message));
  assert.equal(fs.existsSync(helper), false);
  assert.equal(system.hasActive(), false);
});

test('iTerm2 confirmation timeout keeps the fallback available and expires the helper',
  { skip: process.platform !== 'darwin' }, async t => {
    const { launch, commands, trace, report } = fixture(t);
    let helper;
    const system = createSystemTerminals({ commands, report, timeoutMs: 80, open: command => {
      [helper] = command.args;
      return new EventEmitter();
    } });
    t.after(() => system.dispose());
    await assert.rejects(system.open({ ...launch, terminalHost: 'iterm2' }), error =>
      error.canFallback === true && /iTerm2.*确认/.test(error.message));
    assert.equal(fs.existsSync(helper), false);
    assert.equal(trace.at(-1).event, 'handshake-timeout');
    assert.equal(system.hasActive(), false);
  });

test('exit after a committed handoff does not authorize a second launch', async t => {
  const { launch, trace, report, commands } = fixture(t);
  let socket;
  const system = createSystemTerminals({ commands, report, open: command => {
    const file = path.join(path.dirname(command.args[0]), 'handshake.json');
    const { endpoint, nonce } = JSON.parse(fs.readFileSync(file, 'utf8'));
    socket = net.connect(endpoint, () => socket.write(JSON.stringify({ nonce }) + '\n'));
    socket.once('data', () => socket.destroy());
    return new EventEmitter();
  } });
  t.after(() => system.dispose());
  await assert.rejects(system.open(launch), error => error.canFallback === false);
  assert.equal(system.hasActive(), false);
  assert.ok(trace.some(e => e.event === 'helper-disconnected'));
});

test('closing a window signals the helper to release the child without reporting a failure',
  { skip: process.platform === 'win32' }, async t => {
    const { launch, commands, trace, report } = fixture(t);
    const failures = [];
    let helper;
    const system = createSystemTerminals({ commands, report, onFailure: (...args) => failures.push(args),
      open: command => (helper = spawn(command.file, command.args, { stdio: 'ignore' })) });
    t.after(() => system.dispose());
    await system.open({ ...launch, action: 'new', args: ['-e', 'setInterval(()=>{},1000)'] });
    const exit = once(helper, 'exit');
    helper.kill('SIGHUP');
    assert.equal((await exit)[0], 0);
    assert.equal(system.hasActive(), false);
    assert.deepEqual(failures, []);
    assert.ok(trace.some(e => e.event === 'window-closed' && e.signal === 'SIGHUP'));
  });

test('closing during startup cancels without offering another terminal', async t => {
  const { launch, commands, trace, report } = fixture(t);
  const system = createSystemTerminals({
    commands, report, onFailure: () => assert.fail('unexpected failure dialog'),
    open: command => {
      const file = path.join(path.dirname(command.args[0]), 'handshake.json');
      const { endpoint, nonce } = JSON.parse(fs.readFileSync(file, 'utf8'));
      const socket = net.connect(endpoint, () => socket.write(JSON.stringify({ nonce }) + '\n'));
      socket.once('data', () => socket.end('{"event":"window-closed","signal":"SIGHUP"}\n'));
      return new EventEmitter();
    },
  });
  t.after(() => system.dispose());
  assert.deepEqual(await system.open({ ...launch, action: 'resume' }), { ok: false });
  assert.equal(trace.at(-1).event, 'window-closed');
  assert.equal(system.hasActive(), false);
});

test('closing started shells is quiet while unexpected failures still reach the desktop', { timeout: 10000 }, async t => {
  const { launch, commands, report } = fixture(t);
  for (const [action, exit, expected] of [
    ['terminal', null, process.platform === 'win32' ? undefined : 'helper-disconnected'],
    ['new', { code: 0 }], ['resume', { signal: 'SIGTERM' }],
    ['terminal', { signal: 'SIGHUP' }], ['new', { code: 130 }], ['resume', { code: 0xc000013a }],
    ['terminal', { code: 42 }, 'process-exit'], ['resume', { signal: 'SIGSEGV' }, 'process-exit'],
    ['codex', { code: 130 }, 'process-exit'], ['codex', null, 'helper-disconnected'],
  ]) {
    const failures = [];
    const finished = Promise.withResolvers();
    const system = createSystemTerminals({
      commands, report: event => {
        report(event);
        if (['helper-disconnected', 'process-exit'].includes(event.event)) finished.resolve();
      },
      onFailure: (_trace, _message, reason) => failures.push(reason),
      open: command => {
        const file = path.join(path.dirname(command.args[0]), 'handshake.json');
        const { endpoint, nonce } = JSON.parse(fs.readFileSync(file, 'utf8'));
        const socket = net.connect(endpoint, () => socket.write(JSON.stringify({ nonce }) + '\n'));
        socket.once('data', () => {
          socket.write('{"event":"started"}\n');
          socket.end(exit ? JSON.stringify({ event: 'exit', ...exit }) + '\n' : '');
        });
        return new EventEmitter();
      },
    });
    t.after(() => system.dispose());
    await system.open({ ...launch, action });
    await finished.promise;
    assert.equal(system.hasActive(), false);
    assert.deepEqual(failures, expected ? [expected] : []);
  }
});

test('revocation disconnects the real helper and child, with no automatic restart', async t => {
  const { launch, commands, trace, report } = fixture(t);
  let allowed = true, helper;
  const system = createSystemTerminals({ commands, report, open: command => {
    helper = spawn(command.file, command.args, { stdio: 'ignore' });
    return helper;
  } });
  t.after(() => system.dispose());
  launch.action = 'codex';
  launch.extensions = [{ command: 'codex', validate() { if (!allowed) throw new Error('denied'); } }];
  launch.args = ['-e', 'setTimeout(()=>{},10000)'];
  await system.open(launch);
  const exit = once(helper, 'exit');
  allowed = false;
  system.revalidate();
  assert.equal(system.hasActive(), false);
  assert.equal((await exit)[0], 1);
  assert.ok(trace.some(e => e.event === 'permission-revoked'));
  assert.ok(trace.some(e => e.event === 'proxy-closed'));
  assert.equal(trace.filter(e => e.event === 'process-started').length, 1);
});

for (const race of ['late helpers', 'slow acknowledgement']) {
  test('only one process receives a launch plan with ' + race, async t => {
    const { launch, trace, report } = fixture(t);
    let opens = 0;
    let plans = 0;
    const timeout = 100;
    const sockets = [];
    const system = createSystemTerminals({
      report, retryDelayMs: timeout, timeoutMs: 4000,
      commands: ({ helper }) => [{ helper, retryHandshake: true }],
      open: ({ helper }) => {
        const opener = new EventEmitter();
        queueMicrotask(() => opener.emit('exit', 0));
        opens++;
        if (race === 'late helpers' && opens === 1) return opener;
        const file = path.join(path.dirname(helper), 'handshake.json');
        const { endpoint, nonce } = JSON.parse(fs.readFileSync(file, 'utf8'));
        for (let i = 0; i < (race === 'late helpers' ? 2 : 1); i++) {
          const socket = net.connect(endpoint, () => socket.write(JSON.stringify({ nonce }) + '\n'));
          sockets.push(socket);
          socket.on('error', () => {});
          socket.once('data', () => {
            plans++;
            setTimeout(() => socket.write('{"event":"started"}\n'), timeout * 2);
          });
        }
        return opener;
      },
    });
    t.after(() => { system.dispose(); for (const socket of sockets) socket.destroy(); });
    await system.open(launch);
    assert.equal(opens, race === 'late helpers' ? 2 : 1);
    assert.equal(plans, 1);
    assert.equal(trace.filter(event => event.event === 'window-retry').length, opens - 1);
    assert.equal(trace.filter(event => event.event === 'process-started').length, 1);
  });
}
