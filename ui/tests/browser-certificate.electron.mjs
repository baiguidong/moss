import { app, BrowserWindow, dialog } from 'electron';
import { chromium } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { WebSocketServer } from 'ws';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { browserWindows, createBrowserBridge } from '../src/apps/browser-cdp.mjs';
import { certificateStore } from '../src/apps/browser-certificates.mjs';
import { parseWire, stringifyWire } from '../src/client/wire.mjs';

const home = mkdtempSync(join(tmpdir(), 'moss-trust-'));
app.setPath('userData', home);
app.on('window-all-closed', () => {});
function generate() {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost',
    '-days', '1', '-keyout', 'key', '-out', 'cert'], { cwd: home, stdio: 'ignore' });
  return { key: readFileSync(join(home, 'key')), cert: readFileSync(join(home, 'cert')) };
}
app.whenReady().then(async () => {
  setTimeout(() => app.exit(2), 30000);
  const provider = { dataDir: home, owner: { key: 'test' } };
  const store = certificateStore(provider);
  const bridge = await createBrowserBridge({ openPage: browserWindows(BrowserWindow) });
  const server = createServer(generate(), (req, res) => {
    res.setHeader('Connection', 'close');
    if (['/web-transport.mjs', '/moss-client.mjs', '/methods.mjs', '/wire.mjs'].includes(req.url)) {
      res.setHeader('Content-Type', 'text/javascript');
      return res.end(readFileSync(new URL('../src/client' + req.url, import.meta.url)));
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<title>Trusted</title><button>新建会话</button><output></output>
      <script type="module">
        import { createWebTransport } from './web-transport.mjs';
        import { createMossClient } from './moss-client.mjs';
        const web = createWebTransport({ url: 'wss://' + location.host + '/api/ws' });
        const client = createMossClient(web);
        document.querySelector('button').onclick = async () => {
          const session = await client.createSession({ title: '本地验证' });
          document.querySelector('output').textContent = session.id;
        };
        window.addEventListener('pagehide', () => web.close());
      </script>`);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const origin = 'https://127.0.0.1:' + server.address().port;
  const ws = new WebSocketServer({ server, path: '/api/ws' });
  let created = 0;
  ws.on('connection', client => client.on('message', data => {
    const msg = parseWire(data.toString());
    if (msg.type === 'hello') {
      client.send(stringifyWire({ type: 'hello', sequence: 0, epoch: 'test' }));
      client.send(stringifyWire({ type: 'ready', snapshot: {} }));
    } else if (msg.type === 'request' && msg.method === 'agent:create-session' && msg.args[0].title === '本地验证') {
      client.send(stringifyWire({ type: 'result', id: msg.id, ok: true, value: { id: 'session-' + (++created) } }));
    }
  }));
  const createSession = async page => {
    const expected = 'session-' + (created + 1);
    await page.getByRole('button', { name: '新建会话' }).click();
    await page.getByText(expected, { exact: true }).waitFor();
  };
  const request = (page, address = origin) => page.evaluate(url => new Promise(resolve => {
    const socket = new WebSocket(url);
    socket.onopen = () => { socket.close(); resolve('connected'); };
    socket.onerror = () => resolve('rejected');
  }), address.replace('https:', 'wss:') + '/api/ws');
  try {
    if (process.argv[2]) {
      const chrome = await chromium.launch({ executablePath: process.argv[2] });
      try {
        const tab = await chrome.newPage();
        tab.setDefaultTimeout(5000);
        await assert.rejects(tab.goto(origin), /ERR_CERT/);
        console.log('PASS standalone Chrome rejects the certificate');
        await tab.locator('#details-button').click();
        await tab.locator('#proceed-link').click();
        await createSession(tab);
        console.log('PASS Chrome permits WSS after continuing through the certificate warning');
      } finally { await chrome.close(); }
    }
    const browser = await chromium.connectOverCDP(bridge.endpoint('cert', () => true, false, async () => store));
    const page = browser.contexts()[0].pages()[0];
    page.setDefaultTimeout(5000);
    await assert.rejects(page.goto(origin), /ERR_CERT/);
    const win = BrowserWindow.getAllWindows()[0];
    const ui = code => win.webContents.executeJavaScript(code);
    const warning = async () => {
      for (let i = 0; i < 60; i++) {
        if (await ui("document.querySelector('details summary')?.innerText.includes('高级')")) {
          await ui("document.querySelector('details summary').click()");
          return;
        }
        await delay(60);
      }
      throw Error(await ui('document.body.innerText'));
    };
    await warning();
    assert.equal(win.isVisible(), true);
    if (process.argv[3]) {
      await delay(150);
      writeFileSync(process.argv[3], (await win.webContents.capturePage()).resize({ width: 960 }).toPNG());
    }
    const confirm = () => ui("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('继续访问')).click()");
    dialog.showMessageBox = async () => ({response: 0});
    await confirm();
    await delay(150);
    assert.deepEqual(store.list(), []);
    dialog.showMessageBox = async () => ({response: 1});
    await confirm();
    await createSession(page);
    const pin = store.list()[0];
    assert.equal(pin.origin, origin);
    assert.ok(certificateStore(provider).has(pin));
    assert.ok(!store.has({...pin, origin: origin+'9'}));
    console.log('PASS confirmed certificate and persistence');
    await page.reload();
    await createSession(page);
    console.log('PASS trusted WSS session request');
    await store.revoke(pin);
    assert.equal(await request(page), 'rejected');
    await assert.rejects(page.goto(origin + '/revoked'), /ERR_CERT/);
    await warning();
    store.approve(pin);
    server.setSecureContext(generate());
    await assert.rejects(page.goto(origin + '/changed'), /ERR_CERT/);
    await warning();
    assert.ok(!(await ui('document.body.innerText')).includes(pin.fingerprint));
    await browser.close();
    console.log('PASS revocation and certificate change');
  } finally {
    bridge.close();
    for (const client of ws.clients) client.terminate();
    ws.close();
    for (const win of BrowserWindow.getAllWindows()) win.destroy();
    server.close();
    rmSync(home, {recursive:true, force:true});
  }
}).then(() => app.exit(0), error => { console.error(error); app.exit(1); });
