// Real desktop, renderer events, model tool calls and hostd. Only the HTTP model
// and the slow file producer are fixtures. Never connect to the user's profile.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import electron from 'electron';
import { launchTestInstance } from '../src/app-testing/instance.mjs';
import { createHostdClient } from '../src/resource-monitor/hostd-client.mjs';

const ui = fileURLToPath(new URL('..', import.meta.url));
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-shell-cdp-'));
const home = path.join(root, 'profile');
const workspace = path.join(home, 'self-test-workspace');
const output = path.resolve(process.env.MOSS_SHELL_CDP_OUTPUT || path.join(ui, '../output/managed-shells-cdp'));
const run = { id: randomUUID(), directory: root, home };
const report = { platform: process.platform, started: new Date().toISOString(), scenarios: [],
  checks: [], exceptions: [], screenshots: [], tools: [] };
const sessions = [];
const monitorNotifications = new Set();
let target, browser, page, cdp, pending, fatal, pausedHost;
const host = createHostdClient({ home, executable: path.join(ui, 'dist/hostd', process.platform === 'win32' ? 'moss-hostd.exe' : 'moss-hostd') });
const mark = (label, evidence = {}) => {
  report.checks.push({ label, ...evidence });
  console.log('PASS', label, JSON.stringify(evidence));
};

async function until(probe, label, timeout = 15000) {
  const deadline = Date.now() + timeout;
  do {
    if (fatal) throw fatal;
    const result = await probe();
    if (result) return result;
    await delay(60);
  } while (Date.now() < deadline);
  throw new Error('Timeout waiting for ' + label);
}

async function capture(name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await fs.writeFile(path.join(output, name + '.png'), Buffer.from(data, 'base64'));
  report.screenshots.push(name + '.png');
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === 'GET') return res.end(JSON.stringify({ data: [{ id: 'test-model' }] }));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    if (!body.stream) return res.end(JSON.stringify({ type: 'message', role: 'assistant',
      content: [{ type: 'text', text: 'fixture' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }));
    let call;
    let reply = '已收到任务通知。';
    const blocks = body.messages.flatMap(message => Array.isArray(message.content) ? message.content : []);
    for (const block of blocks) {
      if (block.type === 'text' && block.text.includes('<task-notification>') && block.text.includes('Monitor event')) {
        monitorNotifications.add(block.text);
      }
    }
    const result = pending && blocks.find(item => item.type === 'tool_result' && item.tool_use_id === pending.id);
    if (result && !pending.result) {
      pending.result = result;
      reply = pending.ack;
    } else if (pending && !pending.sent && JSON.stringify(body.messages).includes(pending.prompt)) {
      assert.ok(body.tools?.some(tool => tool.name === pending.name), 'Tool missing from model request: ' + pending.name);
      pending.sent = true;
      pending.summary = JSON.stringify(body.messages).split('Background shell snapshot:').at(-1)?.slice(0, 1250);
      call = pending;
    }
    const events = [
      { type: 'message_start', message: { id: randomUUID(), type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } },
      { type: 'content_block_start', index: 0, content_block: call ? { type: 'tool_use', id: call.id, name: call.name, input: {} } : { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: call ? { type: 'input_json_delta', partial_json: JSON.stringify(call.input) } : { type: 'text_delta', text: reply } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: call ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 10 } },
      { type: 'message_stop' },
    ];
    res.setHeader('Content-Type', 'text/event-stream');
    res.end(events.map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''));
  } catch (error) {
    fatal = error;
    res.writeHead(400).end(String(error));
  }
});

async function launch() {
  target = await launchTestInstance({
    run, executable: electron, args: [ui], cwd: ui, prepareEnvironment: false,
    env: { ...process.env, NPM_CONFIG_CACHE: path.join(root, 'npm-cache'), NPM_CONFIG_UPDATE_NOTIFIER: 'false' },
    signal: AbortSignal.timeout(90000), timeoutMs: 90000, settings: {
      language: 'chinese', agentMode: 'local', localModelEnabled: true,
      models: { text: { model: 'gpt-5.5', baseUrl: 'http://127.0.0.1:' + server.address().port,
        apiKey: 'fixture', thinking: { mode: 'disabled' } } },
      autoMemory: { enabled: false }, sessionMemory: { enabled: false }, webSearch: { mode: 'disabled' },
      appearance: { themeMode: 'light' },
    },
  });
  browser = await chromium.connectOverCDP(target.endpoint);
  page = browser.contexts().flatMap(context => context.pages()).find(p => p.url().includes(run.id));
  assert.ok(page, 'Isolated Moss renderer not found');
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => report.exceptions.push(error.message));
  cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await target.resize({ width: 1250, height: 870 });
  await page.locator('button:visible').first().waitFor();
  report.browser = (await cdp.send('Browser.getVersion')).userAgent;
  console.log('Connected', report.browser);
}

async function createSession(title) {
  const { summary } = await page.evaluate(args => window.agentDesktop.createSession(args), {
    title, workspace, agentMode: 'local', permissionMode: 'bypassPermissions',
  });
  sessions.push(summary);
  return summary;
}

const composer = () => page.locator('[data-session-composer-input]:visible');
async function enter(session) {
  await page.getByText(session.title, { exact: true }).first().click();
  // Both the title bar and the sidebar must identify the target session.
  await page.getByText(session.title, { exact: true }).nth(1).waitFor();
  await composer().waitFor();
}

async function tool(name, input, label, expectFailure = false) {
  if (await taskDialog().isVisible()) await closeTasks();
  const index = report.tools.length + 1;
  pending = { id: 'call_' + randomUUID(), name, input, prompt: label + ' #' + index, ack: '已核对第 ' + index + ' 项。' };
  const send = page.getByRole('button', { name: '发送', exact: true });
  await until(async () => {
    if (await composer().inputValue() !== pending.prompt) await composer().fill(pending.prompt);
    return await send.isVisible() && await send.isEnabled() && await composer().inputValue() === pending.prompt;
  }, 'ready to send in the active session');
  await send.click();
  await until(() => pending.result, pending.prompt + ' / ' + name, 30000);
  const { result, summary, ack } = pending;
  await page.getByText(ack, { exact: true }).last().waitFor();
  report.tools.push({ index, label, name, error: !!result.is_error });
  pending = null;
  const content = typeof result.content === 'string' ? result.content : result.content.map(item => item.text).join('\n');
  assert.equal(!!result.is_error, expectFailure, content.slice(-800));
  return { content, summary };
}

async function background(command, description) {
  const { content } = await tool('Bash', { command, description, run_in_background: true }, description);
  const id = content.match(/Command running in background with ID: (\w+)/)?.[1];
  assert.ok(id, content);
  return id;
}
const view = session => page.evaluate(sessionId => window.agentDesktop.listBackgroundTasks({ sessionId }), session.id);
const snapshots = async session => (await host.shells(session.id, 'list', { history: true })).tasks;
const row = async (session, id) => (await snapshots(session)).find(item => item.id === id);
const panel = id => page.locator(`[data-background-task-id="${id}"]`);
const taskTrigger = () => page.getByRole('button', { name: /^后台任务 · / });
const taskDialog = () => page.getByRole('dialog', { name: '后台任务', exact: true });
async function openTasks() {
  if (!await taskDialog().isVisible()) await taskTrigger().click();
  await taskDialog().waitFor();
}
async function closeTasks() {
  await page.keyboard.press('Escape');
  await taskDialog().waitFor({ state: 'detached' });
}
async function expectRunning(count) {
  const nav = page.getByRole('navigation', { name: '对话导航' });
  await nav.getByRole('button', { name: `后台任务 · ${count} 个运行中`, exact: true }).waitFor();
  assert.equal(await taskTrigger().count(), 1);
  assert.equal(await taskTrigger().innerText(), String(count));
}
async function verifyTaskMotion() {
  const icon = taskTrigger().locator('svg');
  const badge = taskTrigger().getByText('2', { exact: true });
  const transform = () => icon.evaluate(el => getComputedStyle(el).transform);
  try {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const initial = await badge.boundingBox();
    const first = await until(async () => {
      const value = await transform();
      return value !== 'none' && value;
    }, 'background task icon rotation');
    await until(async () => (await transform()) !== first, 'rotating icon changes angle');
    assert.deepEqual(await badge.boundingBox(), initial);
    assert.equal(await badge.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await until(async () => (await transform()) === 'none', 'reduced motion disables rotation');
    await expectRunning(2);
    mark('Only the icon rotates, count stays fixed and reduced motion disables rotation');
  } finally {
    await page.emulateMedia({ reducedMotion: null });
  }
}
async function expectNoTasks() {
  await taskTrigger().waitFor({ state: 'detached' });
  assert.equal(await taskDialog().count(), 0);
  assert.equal(await page.locator('[data-background-task-id]').count(), 0);
}
async function layout() {
  const transcript = await page.locator('[data-chat-transcript]:visible').boundingBox();
  const input = await composer().boundingBox();
  return { transcriptHeight: transcript.height, inputTop: input.y, inputHeight: input.height };
}
const bytes = name => fs.stat(path.join(workspace, name + '.part')).then(s => s.size).catch(() => 0);
const flag = name => fs.writeFile(path.join(workspace, name), '1');
const started = name => fs.readFile(path.join(workspace, name + '.starts'), 'utf8').then(s => s.trim().split('\n').length);
const stopButton = id => panel(id).getByRole('button', { name: /停止该后台任务|重试停止/ });
async function taskList(input = {}) {
  const { content, summary } = await tool('BackgroundTaskList', input, '查询后台任务状态');
  return { ...JSON.parse(content.split('\n')[0]), summary };
}

async function clickStop(session, id, file, observePending = false) {
  await openTasks();
  const button = stopButton(id);
  await button.waitFor();
  const start = Date.now();
  if (observePending && process.platform !== 'win32') {
    await button.dblclick();
    await panel(id).getByText('正在停止').waitFor({ timeout: 2000 });
    assert.equal(await button.isDisabled(), true);
    await capture('02-stopping');
    assert.equal((await row(session, id)).confirmed, false);
  } else {
    await button.click();
  }
  const final = await until(async () => {
    const state = await row(session, id);
    return state?.confirmed && state;
  }, 'confirmed exit ' + id);
  assert.equal(final.status, 'stopped');
  const elapsed = Date.now() - start;
  const previous = await bytes(file);
  await panel(id).waitFor({ state: 'detached' });
  await delay(350);
  assert.equal(await bytes(file), previous);
  assert.equal((await row(session, id)).version, final.version);
  assert.equal((await view(session)).tasks.find(task => task.id === id)?.status, 'killed');
  mark('Confirmed stop and stable output', { id, elapsed, bytes: previous, unit: final.unit, version: final.version });
}

async function verifyWriters(first, second) {
  await enter(first);
  await expectNoTasks();
  const a = await background('node worker.cjs a', '启动慢写任务 A');
  await expectRunning(1);
  const single = await layout();
  const b = await background('node worker.cjs b live', '启动慢写任务 B');
  await until(async () => await bytes('a') > 2048 && await bytes('b') > 2048, 'two growing files');
  const engine = await snapshots(first);
  const desktop = (await view(first)).tasks.filter(t => t.managed && !t.endTime);
  const ids = [a, b].sort();
  assert.deepEqual(engine.filter(t => !t.confirmed).map(t => t.id).sort(), ids);
  assert.deepEqual(desktop.map(t => t.id).sort(), ids);
  await expectRunning(2);
  await verifyTaskMotion();
  assert.equal(await page.locator('[data-background-task-id]').count(), 0);
  assert.deepEqual(await layout(), single);
  await capture('00-collapsed');
  await openTasks();
  for (const id of ids) {
    const hostTask = engine.find(t => t.id === id);
    const uiTask = desktop.find(t => t.id === id);
    assert.equal(uiTask.instanceId, hostTask.instanceId);
    assert.equal(uiTask.version, hostTask.version);
    await panel(id).getByText('运行中').waitFor();
    await panel(id).getByRole('button').first().click();
    await panel(id).getByText(id, { exact: false }).waitFor();
    await panel(id).locator('pre').filter({ hasText: 'writer online' }).waitFor();
  }
  assert.equal(await page.locator('[data-background-task-id]').count(), 2);
  assert.deepEqual(await layout(), single);
  await capture('01-active');
  await closeTasks();
  assert.equal(await page.locator('[data-background-task-id]').count(), 0);
  mark('One left navigation button, live count, expanded output and unchanged input area', { ids, ...single });
  await flag('b.pause');
  await delay(100);
  const before = [await bytes('a'), await bytes('b')];
  const current = await taskList();
  assert.equal(current.state, 'available');
  assert.deepEqual(current.tasks.map(t => t.id).sort(), ids);
  assert.ok(current.tasks.every(t => t.progress === 'unknown' && t.status === 'running'));
  assert.ok(current.summary?.includes('Running does not prove download progress') &&
    ids.every(id => current.summary?.includes(id)), 'Missing tasks from turn summary: ' + current.summary);
  const after = [await bytes('a'), await bytes('b')];
  assert.ok(after[0] > before[0] && after[1] === before[1]);
  mark('Agent summary and list agree while one writer stalls', { before, after, progress: 'unknown' });
  await fs.unlink(path.join(workspace, 'b.pause'));
  const duplicate = await tool('Bash', { command: 'node worker.cjs a', run_in_background: true },
    '再次请求同一任务', true);
  assert.ok(duplicate.content.includes(a), duplicate.content);
  assert.equal(await started('a'), 1);
  mark('Repeated background command returns the original ID', { id: a, launches: 1 });
  await openTasks();
  await enter(second);
  await expectNoTasks();
  assert.equal((await taskList()).total, 0);
  await enter(first);
  await openTasks();
  await panel(b).waitFor();
  await page.reload();
  await enter(first);
  await expectRunning(2);
  await openTasks();
  await panel(a).waitFor();
  await panel(b).waitFor();
  mark('Session switch and renderer reload retain only owned rows');
  const bSize = await bytes('b');
  await clickStop(first, a, 'a', true);
  assert.ok(await bytes('b') > bSize);
  await expectRunning(1);
  await panel(b).waitFor();
  await capture('03-survivor');
  assert.deepEqual((await taskList()).tasks.map(t => t.id), [b]);
  mark('Double click stops the orphan writer only', { survivor: b, before: bSize, after: await bytes('b') });
  await clickStop(first, b, 'b');
  await expectNoTasks();
  await capture('03-finished');
  mark('Stopping the last task removes the button and open dialog');
  const history = await taskList({ history: true });
  assert.equal(history.counts.stopped, 2);
  assert.equal((await taskList({ task_id: a })).tasks[0].status, 'stopped');
  mark('Main process alive and root exited first both have confirmed history');
}

async function verifyNavigation(first) {
  await enter(first);
  await expectNoTasks();
  const ids = [];
  let baseline;
  for (let i = 1; i <= 10; i++) {
    ids.push(await background(`node worker.cjs nav-${i} live`, `后台写入 ${i} · 检查并发任务列表的滚动和长标题显示`));
    await expectRunning(i);
    if (i === 1) baseline = await layout();
    else assert.deepEqual(await layout(), baseline);
  }
  assert.equal(await page.locator('[data-background-task-id]').count(), 0);
  await capture('10-many-collapsed');
  await taskTrigger().focus();
  await page.keyboard.press('Enter');
  await taskDialog().waitFor();
  const rows = taskDialog().locator('[data-background-task-id]');
  assert.equal(await rows.count(), ids.length);
  const scroll = await rows.first().evaluate(row => {
    const list = row.parentElement;
    return { height: list.clientHeight, content: list.scrollHeight, overflow: getComputedStyle(list).overflowY };
  });
  assert.ok(scroll.height > 0 && scroll.content > scroll.height && scroll.overflow === 'auto');
  await rows.last().getByRole('button').first().click();
  await rows.last().locator('pre').filter({ hasText: 'writer online nav-' }).waitFor();
  await rows.last().locator('pre').scrollIntoViewIfNeeded();
  assert.ok(await rows.last().evaluate(row => row.parentElement.scrollTop > 0));
  assert.deepEqual(await layout(), baseline);
  await capture('11-many-scrolled');
  mark('Ten concurrent tasks keep a single icon and stable composer, keyboard opens a bounded scrollable list', { ...baseline, scroll });
  await taskDialog().getByRole('button', { name: '关闭后台任务列表' }).click();
  await taskDialog().waitFor({ state: 'detached' });
  // A native Electron window can enforce a much larger minimum width.
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 860, height: 620, deviceScaleFactor: 1, mobile: false });
  await openTasks();
  const bounds = await taskDialog().evaluate(node => {
    const rect = node.getBoundingClientRect();
    return { width: innerWidth, height: innerHeight, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  });
  assert.deepEqual([bounds.width, bounds.height], [860, 620]);
  assert.ok(bounds.left >= 0 && bounds.top >= 0 && bounds.right <= bounds.width && bounds.bottom <= bounds.height);
  await capture('12-compact-window');
  await closeTasks();
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  const { content } = await tool('BackgroundTaskStop', { task_ids: ids }, '停止这组并发写入任务');
  const { results } = JSON.parse(content.split('\n')[0]);
  assert.deepEqual(results.filter(task => task.status === 'stopped').map(task => task.id).sort(), ids.sort());
  await expectNoTasks();
  mark('Compact window keeps the popover visible and bulk stop removes the icon', bounds);
}

async function verifyInstall(first, second) {
  await enter(first);
  for (const dir of ['project-a', 'project-b']) {
    const base = path.join(workspace, dir);
    await fs.mkdir(path.join(base, 'node_modules/electron'), { recursive: true });
    await fs.writeFile(path.join(base, 'package.json'), JSON.stringify({
      name: 'test-' + dir, private: true, version: '1.0.0', scripts: { postinstall: 'node prepare.cjs' },
    }));
    // npm is real, but all lifecycle scripts are local. Re-create the installed
    // package after npm has removed extraneous dependencies on the first run.
    const manifest = JSON.stringify({ name: 'electron', version: '40.8.3' });
    const script = `process.chdir(${JSON.stringify(workspace)}); process.argv.splice(2, 2, '${dir}', 'live'); require(process.cwd() + '/worker.cjs');`;
    await fs.writeFile(path.join(base, 'node_modules/electron/package.json'), manifest);
    await fs.writeFile(path.join(base, 'node_modules/electron/install.js'), script);
    await fs.writeFile(path.join(base, 'prepare.cjs'), `
      const fs = require('node:fs');
      fs.mkdirSync('node_modules/electron', {recursive:true});
      fs.writeFileSync('node_modules/electron/package.json', ${JSON.stringify(manifest)});
      fs.writeFileSync('node_modules/electron/install.js', ${JSON.stringify(script)});
      require('./node_modules/electron/install.js');
    `);
  }
  const direct = 'node project-a/node_modules/electron/install.js';
  const owner = await background('npm --prefix project-a install --offline --no-audit --no-fund', '离线安装 Electron 40.8.3');
  await until(async () => {
    const task = await row(first, owner);
    if (task?.confirmed) throw new Error('npm exited: ' + await fs.readFile(task.outputPath, 'utf8'));
    return await bytes('project-a') > 2048;
  }, 'local npm lifecycle');
  for (const command of [direct, 'cd project-a/node_modules/electron && node install.js']) {
    const duplicate = await tool('Bash', { command, run_in_background: true }, '同目录直接运行安装脚本', true);
    assert.ok(duplicate.content.includes(owner), duplicate.content);
  }
  await capture('04-duplicate');
  await enter(second);
  const conflict = await tool('Bash', { command: direct, run_in_background: true }, '另一会话尝试写入同一目录', true);
  assert.match(conflict.content, /installation target is in use/);
  assert.ok(!conflict.content.includes(owner));
  assert.equal((await taskList({ task_id: owner })).total, 0);
  const other = await background('node project-b/node_modules/electron/install.js', '另一目录安装相同版本');
  await until(async () => await bytes('project-b') > 1024, 'independent installation');
  assert.equal(await started('project-a'), 1);
  assert.equal(await started('project-b'), 1);
  mark('Offline npm vs direct install, cross-session privacy and independent destinations', { owner, other, starts: [1, 1] });
  await clickStop(second, other, 'project-b');
  await enter(first);
  await clickStop(first, owner, 'project-a');
  const retry = await background(direct, '已确认退出后重新安装');
  assert.notEqual(owner, retry);
  await until(async () => await started('project-a') === 2, 'retry after release');
  await clickStop(first, retry, 'project-a');
  mark('Confirmed stop releases installation directory for a fresh task', { retry });
}

async function verifyRestart(first, second) {
  await enter(first);
  const a = await background('node worker.cjs restart-a', '保留下载 A');
  const b = await background('node worker.cjs restart-b live', '保留下载 B');
  await until(async () => await bytes('restart-a') && await bytes('restart-b'), 'writers before exit');
  const oldPid = target.pid;
  const instance = (await host.health()).instanceId;
  const closing = Date.now();
  await target.close();
  const quitMs = Date.now() - closing;
  // launchTestInstance resorts to SIGTERM after 3 seconds. This case must
  // complete through app.quit() before that fallback.
  assert.ok(quitMs < 3000 && !target.isAlive(), 'Desktop did not quit cleanly in time');
  await browser.close();
  const before = [await bytes('restart-a'), await bytes('restart-b')];
  await delay(350);
  const after = [await bytes('restart-a'), await bytes('restart-b')];
  assert.ok(after.every((size, i) => size > before[i]), 'Writers did not survive quit');
  await launch();
  assert.notEqual(target.pid, oldPid);
  assert.equal((await host.health()).instanceId, instance);
  await enter(first);
  await expectRunning(2);
  await openTasks();
  for (const id of [a, b]) {
    await panel(id).getByText('运行中').waitFor();
    await panel(id).getByRole('button', { name: '后台命令 · ' + id }).waitFor();
    await panel(id).getByRole('button').first().click();
    await panel(id).locator('pre').filter({ hasText: 'writer online restart-' }).waitFor();
  }
  await capture('05-recovered');
  const current = await taskList();
  assert.deepEqual(current.tasks.map(t => t.id).sort(), [a, b].sort());
  mark('Normal quit, file growth without desktop, new Electron PID, same hostd and restored output',
    { oldPid, newPid: target.pid, quitMs, instance, ids: [a, b], before, after });
  await clickStop(first, a, 'restart-a');
  await enter(second);
  const refused = await tool('BackgroundTaskStop', { task_ids: [b] }, '尝试停止其他会话任务');
  assert.equal(JSON.parse(refused.content.split('\n')[0]).results[0].status, 'unavailable');
  assert.equal((await row(first, b)).status, 'running');
  await enter(first);
  await expectRunning(1);
  const stop = await tool('BackgroundTaskStop', { task_ids: [b, b] }, '批量停止恢复任务，重复 ID');
  const receipt = await row(first, b);
  assert.ok(receipt.confirmed, JSON.stringify({ id: b, status: receipt.status, reason: receipt.stopReason, error: receipt.error }));
  assert.deepEqual(JSON.parse(stop.content.split('\n')[0]).results, [{ id: b, status: 'stopped' }]);
  assert.ok((await row(first, b)).confirmed);
  await expectNoTasks();
  const size = await bytes('restart-b');
  await delay(300);
  assert.equal(await bytes('restart-b'), size);
  mark('Recovered task rejects foreign stop, agent batch deduplicates ID and stops own writer', { id: b, size });
}

async function verifyNatural(first) {
  await enter(first);
  const [foreground, reply] = await Promise.all([
    until(async () => (await snapshots(first)).find(t => !t.isBackgrounded && t.status === 'running'), 'foreground receipt'),
    tool('Bash', { command: 'node worker.cjs automatic live', description: '长命令自动转后台', timeout: 1500 }, '启动长命令并等待转后台'),
  ]);
  const id = foreground.id;
  assert.ok(reply.content.includes(id), reply.content);
  const backgrounded = await row(first, id);
  assert.ok(backgrounded.isBackgrounded && backgrounded.version > foreground.version);
  assert.equal(backgrounded.pid, foreground.pid);
  assert.equal(await started('automatic'), 1);
  await openTasks();
  await panel(id).getByText('运行中').waitFor();
  mark('Auto-background preserves the original task, process and output', { id, pid: foreground.pid,
    versions: [foreground.version, backgrounded.version] });
  const other = await background('node worker.cjs failed fail', '模拟任务错误退出');
  await until(async () => await bytes('failed') > 1024, 'second task startup');
  await openTasks();
  await panel(other).getByText('运行中').waitFor();
  const before = await bytes('automatic');
  await flag('failed.done');
  await panel(other).waitFor({ state: 'detached' });
  await panel(id).getByText('运行中').waitFor();
  const failure = await row(first, other);
  assert.ok(failure.confirmed && failure.status === 'failed' && failure.exitCode === 7,
    JSON.stringify({ status: failure.status, confirmed: failure.confirmed, exit: failure.exitCode }));
  assert.ok(await bytes('automatic') > before);
  const active = await taskList();
  assert.deepEqual(active.tasks.map(task => task.id), [id]);
  mark('A failed sibling exits with code 7 while the original writer continues', { id, failed: other });
  await expectRunning(1);
  await flag('automatic.done');
  await expectNoTasks();
  const finished = await row(first, id);
  assert.ok(finished.confirmed && finished.status === 'completed' && finished.exitCode === 0);
  const history = await taskList({ history: true });
  assert.equal(history.tasks.find(t => t.id === other)?.exitCode, 7);
  assert.equal(history.tasks.find(t => t.id === id)?.status, 'completed');
  await page.getByRole('button', { name: '打开会话操作' }).click();
  await page.getByRole('menuitem', { name: '会话状态' }).click();
  const resources = page.locator('details').filter({ has: page.getByText('任务与资源', { exact: true }) });
  await resources.locator('summary').click();
  await resources.getByText('最近 7 天').waitFor();
  await resources.getByText('失败 (7)', { exact: true }).waitFor();
  await resources.getByText('已完成', { exact: true }).first().waitFor();
  const text = await resources.innerText();
  assert.ok(text.includes(id) && text.includes(other), text);
  await capture('08-history');
  mark('Desktop session history and model history preserve natural and failed exits', { completed: id, failed: other, exitCode: 7 });
}

async function verifyMonitor(first) {
  await enter(first);
  const id = await background('node worker.cjs transfer live', '持续下载等待监控');
  await until(async () => await bytes('transfer') > 1024, 'original transfer');
  await fs.writeFile(path.join(workspace, 'monitor.cjs'), `
    const fs = require('node:fs');
    console.log('fixture-stdout-event');
    console.error('fixture-stderr-diagnostic');
    const deadline = Date.now() + 20000;
    const timer = setInterval(() => {
      if (fs.existsSync('monitor.done') || fs.existsSync('release-all') || Date.now() > deadline) {
        clearInterval(timer);
        process.exitCode = 9;
      }
    }, 50);
  `);
  const reply = await tool('Monitor', { command: 'node monitor.cjs', description: '监控下载状态', timeout_ms: 30000 }, '启动下载监控');
  const monitor = JSON.parse(reply.content.split('\n')[0]).task_id;
  assert.ok(monitor && monitor !== id);
  await openTasks();
  await panel(monitor).waitFor();
  await until(() => [...monitorNotifications].some(message => message.includes('fixture-stdout-event')), 'monitor stdout notification');
  assert.ok(![...monitorNotifications].some(message => message.includes('fixture-stderr-diagnostic')));
  const before = await bytes('transfer');
  const task = await row(first, monitor);
  assert.equal(task.monitor, true);
  assert.ok((await fs.readFile(task.outputPath + '.stderr', 'utf8')).includes('fixture-stderr-diagnostic'));
  await flag('monitor.done');
  await panel(monitor).waitFor({ state: 'detached' });
  await panel(id).getByText('运行中').waitFor();
  const history = await taskList({ history: true });
  assert.equal(history.tasks.find(t => t.id === monitor)?.exitCode, 9);
  const transfer = history.tasks.find(t => t.id === id);
  assert.equal(transfer.status, 'running');
  assert.equal(transfer.progress, 'unknown');
  const after = await bytes('transfer');
  assert.ok(after > before);
  await openTasks();
  await panel(id).waitFor();
  await capture('09-monitor-failed');
  mark('Monitor stderr is separate, failed monitor does not stop or complete the download', { id, monitor, before, after });
  await clickStop(first, id, 'transfer');
}

async function verifyOffline(first) {
  await enter(first);
  const id = await background('node worker.cjs pause live', '暂停托管服务后重试');
  await until(async () => await bytes('pause') > 1024, 'writer before host pause');
  await openTasks();
  await stopButton(id).waitFor();
  const health = await host.health();
  assert.equal(health.instanceId, (await row(first, id)).instanceId);
  const before = await bytes('pause');
  process.kill(health.pid, 'SIGSTOP');
  pausedHost = health.pid;
  try {
    await stopButton(id).click();
    await panel(id).getByText('正在停止').waitFor();
    await panel(id).getByText('待核验', { exact: true }).waitFor({ timeout: 18000 });
    await panel(id).getByRole('button', { name: '重试停止' }).waitFor();
    assert.equal(await stopButton(id).isDisabled(), false);
    assert.ok(await bytes('pause') > before);
    await capture('06-offline');
    mark('Unreachable hostd retains the task, exposes retry and never announces exit', { id, before, after: await bytes('pause') });
  } finally {
    process.kill(health.pid, 'SIGCONT');
    pausedHost = undefined;
  }
  assert.equal((await host.health()).instanceId, health.instanceId);
  assert.equal((await row(first, id)).status, 'running');
  await clickStop(first, id, 'pause');
  mark('Recovery and retry stop the original job without a replacement');
}

async function verifyCrash(first) {
  await enter(first);
  const command = 'node worker.cjs crash live';
  const id = await background(command, '验证托管服务意外退出');
  await until(async () => await bytes('crash') > 1024, 'writer before supervisor crash');
  await openTasks();
  await panel(id).getByText('运行中').waitFor();
  const old = await host.health();
  const original = await row(first, id);
  assert.equal(old.instanceId, original.instanceId);
  process.kill(old.pid, 'SIGKILL');
  await panel(id).getByText('待核验', { exact: true }).waitFor({ timeout: 20000 });
  assert.equal(await taskTrigger().locator('svg').evaluate(el => el.getAnimations().length), 0);
  const fresh = await host.health();
  assert.notEqual(old.instanceId, fresh.instanceId);
  const recovered = await row(first, id);
  assert.equal(recovered.instanceId, original.instanceId);
  assert.ok(recovered.orphaned && !recovered.confirmed && !recovered.endTime);
  const before = await bytes('crash');
  await stopButton(id).click();
  await panel(id).getByRole('button', { name: '重试停止' }).waitFor();
  await panel(id).getByText(/原托管服务已退出/).waitFor();
  assert.equal((await row(first, id)).status, 'unknown');
  const result = await taskList({ task_id: id });
  assert.equal(result.tasks[0]?.status, 'unknown');
  const refused = await tool('Bash', { command, run_in_background: true }, '未核验时尝试重复启动', true);
  assert.ok(refused.content.includes(id));
  assert.equal(await started('crash'), 1);
  const after = await bytes('crash');
  if (process.platform !== 'win32') assert.ok(after > before);
  await openTasks();
  await panel(id).getByText('待核验', { exact: true }).waitFor();
  await capture('07-orphaned');
  await flag('crash.done');
  mark('Hostd crash keeps old ownership unknown, refuses blind kill and duplicate launch',
    { id, oldInstance: old.instanceId, newInstance: fresh.instanceId, before, after });
}

async function verify() {
  await launch();
  const first = await createSession('下载测试 A');
  const second = await createSession('下载测试 B');
  await page.reload();
  const groups = { writers: verifyWriters, navigation: verifyNavigation, install: verifyInstall, natural: verifyNatural, monitor: verifyMonitor, restart: verifyRestart,
    ...(process.platform !== 'win32' && { offline: verifyOffline }), crash: verifyCrash };
  for (const key of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(groups)) {
    assert.ok(Object.hasOwn(groups, key), 'Unknown scenario: ' + key);
    const start = Date.now();
    await groups[key](first, second);
    report.scenarios.push({ key, durationMs: Date.now() - start });
  }
}

try {
  await fs.mkdir(output, { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  await fs.copyFile(path.join(ui, 'tests/fixtures/managed-shell-writer.cjs'), path.join(workspace, 'worker.cjs'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  await verify();
  assert.deepEqual(report.exceptions, []);
  if (fatal) throw fatal;
  report.ok = true;
} catch (error) {
  report.ok = false;
  report.error = String(error);
  console.error(error);
  if (page && !page.isClosed()) {
    await capture('failure').catch(() => {});
    const body = await page.locator('body').innerText().catch(() => '');
    console.error(body.slice(0, 1000).replace(/[\x00-\x08]+/g, ''));
  }
  await fs.copyFile(path.join(root, 'instance.log'), path.join(output, 'failure.log')).catch(() => {});
  process.exitCode = 1;
} finally {
  if (pausedHost) process.kill(pausedHost, 'SIGCONT');
  await fs.writeFile(path.join(workspace, 'release-all'), '');
  for (const session of sessions) {
    for (const task of await snapshots(session).catch(() => [])) {
      if (!task.confirmed && !task.orphaned) {
        await host.shells(session.id, 'stop', { id: task.id, instanceId: task.instanceId }).catch(() => {});
      }
    }
  }
  await target?.close();
  await browser?.close().catch(() => {});
  server.closeAllConnections();
  server.close();
  const health = sessions.length ? await host.health().catch(() => null) : null;
  if (health) process.kill(health.pid, 'SIGTERM');
  report.finished = new Date().toISOString();
  await fs.writeFile(path.join(output, 'validation.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Results', output);
  await fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
}
