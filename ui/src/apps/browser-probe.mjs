import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export async function probeBrowser(config, signal, decode, progress = () => {}, retain) {
  const directory = await mkdtemp(path.join(tmpdir(), 'moss-browser-probe-'));
  const nonce = randomUUID();
  const server = createServer((req, res) => {
    if (req.url !== '/' + nonce) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('<title>Moss 检查连接</title><body style="font:16px system-ui;padding:28px"><h3>正在验证浏览器连接</h3><input id="check"><button id="verify" onclick="document.querySelector(\'output\').textContent=\'OK-\'+document.querySelector(\'input\').value">验证</button><output></output>');
  });
  const client = new Client({ name: 'Moss', version: '1' });
  let owned = false;
  let passed = false;
  try {
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
    const url = 'http://127.0.0.1:' + server.address().port + '/' + nonce;
    const args = [...config.args];
    const i = args.indexOf('--output-dir');
    if (i >= 0) args.splice(i, 2);
    args.push('--output-dir', directory);
    const transport = new StdioClientTransport({ command: config.command, args, env: config.env, cwd: directory, stderr: 'ignore' });
    await client.connect(transport, { signal, timeout: 15000 });
    const call = async (name, input = {}, cleanup = false) => {
      const result = await client.callTool({ name, arguments: input }, undefined, { timeout: cleanup ? 3500 : 60000, signal: cleanup ? undefined : signal });
      if (result.isError) throw Error('验证失败（' + name + '），请检查浏览器、扩展授权或端口占用。');
      return result.content.map(item => item.text || '').join('\n');
    };
    progress(args.includes('--extension') ? '请在 Chrome 中允许连接' : '正在打开测试页');
    const created = await call('browser_tabs', { action: 'new', url });
    if (!created.includes(nonce)) throw Error('未能确认测试标签，请重新验证。');
    owned = true;
    progress('正在验证输入、点击和截图');
    const value = randomUUID();
    if (!(await call('browser_snapshot')).includes(nonce)) throw Error('测试页面已切换。');
    await call('browser_type', { target: '#check', text: value });
    await call('browser_click', { target: '#verify' });
    const snapshot = await call('browser_snapshot');
    if (!snapshot.includes('OK-' + value)) throw Error('页面没有返回预期结果。');
    const filename = path.join(directory, 'proof.png');
    await call('browser_take_screenshot', { type: 'png', filename });
    if (!decode(await readFile(filename))) throw Error('浏览器截图无效。');
    passed = true;
  } finally {
    if (owned) {
      try {
        const tabs = await client.callTool({ name: 'browser_tabs', arguments: { action: 'list' } }, undefined, { timeout: 3000 });
        const row = tabs.content[0]?.text?.split('\n').find(line => line.includes(nonce));
        const match = row?.match(/^- (\d+):/);
        if (match) await client.callTool({ name: 'browser_tabs', arguments: { action: 'close', index: Number(match[1]) } }, undefined, { timeout: 3000 });
      } catch {}
    }
    server.close();
    server.closeAllConnections();
    const close = async () => {
      await client.close().catch(() => {});
      await rm(directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    };
    if (passed && retain && !signal.aborted) retain({
      close,
      check: async () => {
        const tabs = await client.callTool({ name: 'browser_tabs', arguments: { action: 'list' } }, undefined, { timeout: 5000 });
        if (tabs.isError) throw Error('浏览器已断开，请重新验证。');
      },
    });
    else await close();
  }
}
