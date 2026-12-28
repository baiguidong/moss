// Build the renderer and electron-direct first. Only the model is simulated.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchTestInstance } from '../src/app-testing/instance.mjs';

const ui = fileURLToPath(new URL('..', import.meta.url));
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-rewind-cdp-'));
const home = path.join(root, 'profile');
const workspace = path.join(await fs.realpath(root), 'workspace');
const report = process.env.MOSS_ACCEPTANCE_OUTPUT;
const answer = '本地验收回答。';
const calls = [],
  requests = [];
const hookMode = process.argv.includes('--async') ? 'async' : process.argv.includes('--sync') ? 'sync' : '';
const log = path.join(root, 'hook.jsonl');
const hooks = {};
const conversation = process.argv.includes('--conversation');
const flow = conversation ? await import('./session-flows-cdp.mjs') : null;
const agent = process.argv.includes('--agent') ? await import('./queued-agent-cdp.mjs') : null;
await fs.mkdir(workspace);
if (hookMode) {
  const script = path.join(root, 'stop.cjs');
  await fs.writeFile(
    script,
    `
    const fs = require('node:fs');
    const input = JSON.parse(fs.readFileSync(0, 'utf8'));
    const file = process.argv[2];
    const record = { active: input.stop_hook_active, otel: !!process.env.OTEL_MOSS_FIXTURE, control: !!process.env.TEST_FIXTURE_CONTROL, cap: process.env.CLAUDE_CODE_STOP_HOOK_BLOCK_CAP };
    fs.appendFileSync(file, JSON.stringify(record) + '\\n');
    const n = fs.readFileSync(file, 'utf8').trim().split('\\n').length;
    if (n <= 9) {
      console.error('HOOK_OUTPUT_' + n);
      process.exitCode = 2;
    }
  `,
  );
  const command = [process.execPath, script, log].map((p) => '"' + p.replaceAll('\\', '/') + '"').join(' ');
  hooks.Stop = [{ hooks: [{ type: 'command', command, asyncRewake: hookMode === 'async' }] }];
}
const model = createServer(async (req, res) => {
  if (req.method === 'GET') return res.end(JSON.stringify({ data: [] }));
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  if (req.url.includes('count_tokens')) return res.end('{"input_tokens":100}');
  const main = body.stream && body.tools?.some((t) => t.name === 'Read' || (agent && t.name === 'Agent'));
  const reply = await flow?.onRequest(body, main, res);
  const agentReply = await agent?.respond(body, res);
  if (res.destroyed) return;
  if (main) requests.push(body);
  const tool = main ? calls.shift() : undefined;
  const message = {
    id: randomUUID(),
    type: 'message',
    role: 'assistant',
    model: body.model,
    content: [],
    usage: { input_tokens: 10, output_tokens: 1 },
  };
  if (!body.stream) {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        ...message,
        content: [{ type: 'text', text: reply || answer }],
        stop_reason: 'end_turn',
      }),
    );
    return;
  }
  const response = agentReply || reply || answer;
  const events = [
    { type: 'message_start', message },
    ...[tool, ...(tool?.following ?? [])].flatMap((item, index) => [
      {
        type: 'content_block_start',
        index,
        content_block: item
          ? { type: 'tool_use', id: randomUUID(), name: item.name, input: {} }
          : { type: 'text', text: '' },
      },
      {
        type: 'content_block_delta',
        index,
        delta: item
          ? { type: 'input_json_delta', partial_json: JSON.stringify(item.input) }
          : { type: 'text_delta', text: response },
      },
      { type: 'content_block_stop', index },
    ]),
    {
      type: 'message_delta',
      delta: { stop_reason: tool ? 'tool_use' : 'end_turn', stop_sequence: null },
      usage: { output_tokens: 6 },
    },
    { type: 'message_stop' },
  ];
  res.setHeader('Content-Type', 'text/event-stream');
  res.end(
    events.map((event) => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''),
  );
});
await new Promise((resolve) => model.listen(0, '127.0.0.1', resolve));
let target, browser, page;
async function launch() {
  const id = randomUUID();
  target = await launchTestInstance({
    run: { id, directory: root, home },
    executable:
      process.env.MOSS_TEST_ELECTRON ||
      path.join(ui, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),
    args: [ui],
    cwd: ui,
    prepareEnvironment: false,
    runtimeHome: process.env.MOSS_TEST_RUNTIME_HOME,
    signal: new AbortController().signal,
    timeoutMs: 60000,
    env: { ...process.env, OTEL_MOSS_FIXTURE: 'fixture', TEST_FIXTURE_CONTROL: '1' },
    settings: {
      hooks,
      env: { CLAUDE_CODE_STOP_HOOK_BLOCK_CAP: '2' },
      localModelEnabled: true,
      agentMode: 'local',
      language: 'chinese',
      model: 'test-model',
      ...(conversation ? { modelListMode: 'manual', availableModels: ['test-model', 'second-model'] } : {}),
      apiKey: 'fixture',
      url: 'http://127.0.0.1:' + model.address().port + '/v1',
    },
  });
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    const modules = path.resolve(ui, '../../moss-apps/node_modules/.bun');
    const installed = (await fs.readdir(modules))
      .filter((name) => name.startsWith('playwright@'))
      .sort()
      .at(-1);
    ({ chromium } = await import(
      pathToFileURL(path.join(modules, installed, 'node_modules/playwright/index.mjs'))
    ));
  }
  browser = await chromium.connectOverCDP(target.endpoint);
  page = browser
    .contexts()
    .flatMap((ctx) => ctx.pages())
    .find((p) => p.url().includes(id));
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => console.error('Renderer error', error.message));
  await page.waitForSelector('button:visible');
  if (process.platform === 'win32') {
    const idle = () => page.waitForFunction(async () =>
      !(await window.agentDesktop.getManagedRuntimeStatus()).installing,
    undefined, { timeout: 120000, polling: 500 });
    await idle();
    const ready = await page.evaluate(() => window.agentDesktop.ensureManagedRuntimes({
      node: true, python: true, git: true,
    }));
    await idle();
    const status = await page.evaluate(() => window.agentDesktop.getManagedRuntimeStatus());
    for (const name of ['node', 'python', 'git']) {
      assert(ready[name]?.ok && status[name]?.installed, ready[name]?.error || name + ' runtime unavailable');
    }
    console.log('Windows runtimes ready', execFileSync(status.python.path, ['-I', '-B', '--version'], { encoding: 'utf8' }).trim());
  }
}
async function openSession(title) {
  await page.reload();
  await page.getByText(title, { exact: true }).first().click();
}
async function capture(name) {
  if (!report) return;
  await fs.mkdir(report, { recursive: true });
  await page.screenshot({ animations: 'disabled', path: path.join(report, name + '.png') });
}
try {
  await launch();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const title = agent
    ? '委派队列验收'
    : conversation
      ? '会话交互验收'
      : hookMode
        ? '停止钩子验证'
        : '本地撤销验证';
  const { summary: s } = await page.evaluate((o) => window.agentDesktop.createSession(o), {
    workspace,
    title,
    ...(agent ? { mode: 'boss' } : {}),
    permissionMode: 'bypassPermissions',
  });
  await openSession(title);
  if (agent) {
    await agent.run({ page, capture, calls });
    assert.deepEqual(errors, []);
  } else if (flow) {
    await flow.testSession({ page, capture, reopen: () => openSession(title) });
    await browser.close();
    await target.close();
    await launch();
    page.on('pageerror', (e) => errors.push(String(e)));
    await openSession(title);
    await flow.testRestart({ page, capture });
    assert.deepEqual(errors, []);
  } else if (hookMode) {
    const readLog = async () =>
      (await fs.readFile(log, 'utf8').catch(() => ''))
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((x) => JSON.parse(x));
    for (const [index, prompt] of ['第一轮，请确认。', '第二轮，请确认。'].entries()) {
      await page.evaluate((o) => window.agentDesktop.send(o), { sessionId: s.id, prompt });
      const deadline = Date.now() + 10000;
      while ((await readLog()).length < 3 * (index + 1) && Date.now() < deadline)
        await page.waitForTimeout(150);
      await page.waitForTimeout(1200);
      const rows = await readLog();
      console.log(hookMode, index, rows, requests.length);
      assert.equal(rows.length, 3 * (index + 1));
      assert.deepEqual(
        rows.slice(-3).map((row) => row.active),
        [false, true, true],
      );
      assert(rows.every((row) => row.control && !row.otel && row.cap === '2'));
    }
    const seen = requests.map((r) => JSON.stringify(r.messages).match(/HOOK_OUTPUT_\d+/g) || []);
    console.log('deliveries', seen);
    assert.deepEqual(
      seen,
      Array.from({ length: 6 }, (_, i) => Array.from({ length: i }, (_, n) => 'HOOK_OUTPUT_' + (n + 1))),
    );
    await capture(hookMode);
    assert.deepEqual(errors, []);
    console.log('CDP PASS: ' + hookMode + ' stop hook and environment');
  } else {
    const ordinary = path.join(workspace, 'notes.txt'),
      leaf = path.join(workspace, 'link.txt'),
      folder = path.join(workspace, 'draft'),
      inside = path.join(folder, 'plan.txt');
    await fs.mkdir(folder);
    for (const file_path of [ordinary, leaf, inside])
      calls.push({ name: 'Write', input: { file_path, content: '本轮草稿\n' } });
    await page.evaluate((o) => window.agentDesktop.send(o), {
      sessionId: s.id,
      prompt: '请在工作区创建三份草稿。',
    });
    for (const p of [ordinary, leaf, inside]) assert.equal(await fs.readFile(p, 'utf8'), '本轮草稿\n');
    const targetFile = path.join(root, 'target.txt'),
      elsewhere = path.join(root, 'elsewhere');
    await fs.writeFile(targetFile, '外部内容');
    await fs.unlink(leaf);
    let useHardLink = false;
    try {
      await fs.symlink(targetFile, leaf);
    } catch (error) {
      if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
      await fs.link(targetFile, leaf);
      useHardLink = true;
      console.log('Windows rewind fixture: hard link and directory junction');
    }
    await fs.rename(folder, path.join(root, 'old-dir'));
    await fs.mkdir(elsewhere);
    await fs.writeFile(path.join(elsewhere, 'plan.txt'), '其他内容');
    await fs.symlink(elsewhere, folder, useHardLink ? 'junction' : 'dir');
    const menu = page.getByRole('button', { name: '改动操作' }).last();
    async function preview() {
      await menu.click();
      await page.getByText('回退已备份文件', { exact: true }).click();
      await page.getByRole('button', { name: '确认撤销' }).waitFor();
    }
    await preview();
    await capture('preview');
    await page.getByRole('button', { name: '取消撤销' }).click();
    assert.equal(await fs.readFile(ordinary, 'utf8'), '本轮草稿\n');
    await preview();
    await page.getByRole('button', { name: '确认撤销' }).click();
    await menu.waitFor({ state: 'hidden', timeout: 6000 });
    assert.equal(await page.getByText('请在工作区创建三份草稿。', { exact: true }).count(), 0);
    await capture('after');
    await assert.rejects(fs.stat(ordinary), { code: 'ENOENT' });
    assert.equal(await fs.readFile(leaf, 'utf8'), '外部内容');
    assert.equal(await fs.readFile(inside, 'utf8'), '其他内容');
    if (useHardLink) {
      assert.equal((await fs.stat(leaf)).nlink, 2);
      assert.equal((await fs.stat(leaf)).ino, (await fs.stat(targetFile)).ino);
    } else {
      assert((await fs.lstat(leaf)).isSymbolicLink());
    }
    assert((await fs.lstat(folder)).isSymbolicLink());
    const notices = await page.evaluate(() => window.agentDesktop.notifications.list());
    assert.match(JSON.stringify(notices), /已跳过 2 个链接或特殊路径/);
    await openSession(title);
    await page.waitForTimeout(800);
    assert.equal(await page.getByText('请在工作区创建三份草稿。', { exact: true }).count(), 0);
    assert.equal(await menu.count(), 0);
    assert.deepEqual(errors, []);
    console.log('CDP PASS: cancel, confirm, disk, history, warning, reload');
    const send = (prompt) => page.evaluate((o) => window.agentDesktop.send(o), { sessionId: s.id, prompt });
    const readPath = path.join(workspace, 'memory.md');
    await fs.writeFile(readPath, 'READ_FIRST_OK');
    calls.push({ name: 'Read', input: { file_path: readPath, pages: '' } });
    const start = requests.length;
    await send('读取 memory.md');
    const blocks = requests.slice(start).flatMap((r) => r.messages.flatMap((m) => m.content));
    const read = blocks.filter(
      (b) => b.type === 'tool_result' && JSON.stringify(b).includes('READ_FIRST_OK'),
    );
    assert.equal(read.length, 1);
    assert(!read[0].is_error);
    assert(!JSON.stringify(blocks).includes('Invalid pages parameter'));
    await capture('read');
    console.log('CDP PASS: empty pages on first Read');
    if (process.platform !== 'win32') {
      calls.push({ name: 'Write', input: { file_path: ordinary, content: 'first version' } });
      await send('写入初稿。');
      await fs.writeFile(ordinary, 'CHANGED_ON_DISK');
      await send('检查文件改动。');
      assert.match(JSON.stringify(requests.at(-1).messages), /CHANGED_ON_DISK/);
      await fs.unlink(ordinary);
      execFileSync('mkfifo', [ordinary]);
      try {
        const before = Date.now();
        await send('检查文件替换后的响应。');
        assert(Date.now() - before < 8000, 'Waiting for a pipe writer');
        await capture('pipe');
      } finally {
        await fs.unlink(ordinary);
      }
      console.log('CDP PASS: changed text and FIFO');
    }
    assert.deepEqual(errors, []);
  }
} catch (e) {
  if (page) {
    await capture('failure').catch(error => console.warn(error.message));
    console.log((await page.locator('body').innerText()).slice(-550));
  }
  throw e;
} finally {
  await browser?.close().catch(() => {});
  await target?.close();
  model.closeAllConnections();
  model.close();
  await fs.rm(root, { recursive: true, force: true });
}
