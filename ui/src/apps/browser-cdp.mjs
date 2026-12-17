import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';

import { WebContentsView } from 'electron';
import { createBrowserWindow } from './browser-window.mjs';

export function browserWindows(BrowserWindow) {
  const windows = new Map();
  return async (id, url, test, explicit, certificates) => {
    if (!test) {
      if (!windows.has(id)) windows.set(id, createBrowserWindow(BrowserWindow, WebContentsView, id, () => windows.delete(id), certificates));
      return windows.get(id)(url, explicit);
    }
    const win = new BrowserWindow({
      show: false, width: 560, height: 340, title: '验证浏览器连接',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false,
        backgroundThrottling: false, partition: 'probe-' + id },
    });
    const contents = win.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.session.setPermissionRequestHandler((_sender, _permission, callback) => callback(false));
    try { await win.loadURL(url); } catch (error) { win.destroy(); throw error; }
    return { contents, activate() {}, close: () => win.destroy() };
  };
}

// Only pages created by this lease can appear on the wire. Never forward
// browser-wide CDP commands to Electron's main process.
export async function createBrowserBridge({ openPage }) {
  const leases = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });
  const resolve = req => {
    const lease = leases.get(req.url.split('/')[1]);
    if (req.headers.origin || req.headers.host !== address || !lease?.active()) return;
    return lease;
  };
  const server = createServer(async (req, res) => {
    const lease = resolve(req);
    if (req.method !== 'GET' || !lease || !/^\/[^/]+\/json\/version\/?$/.test(req.url)) return res.writeHead(404).end();
    if (lease.verify) {
      try {
        lease.certificates = await (lease.checking ??= lease.verify());
        lease.verify = null;
      } catch {
        lease.checking = null;
        return res.writeHead(503).end('Browser verification failed');
      }
      if (!lease.active()) return res.writeHead(410).end();
    }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ webSocketDebuggerUrl: 'ws://' + address + '/' + lease.token }));
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  const address = '127.0.0.1:' + server.address().port;
  server.unref();
  server.on('upgrade', (req, socket, head) => {
    const lease = resolve(req);
    if (!lease || lease.verify || req.url !== '/' + lease.token) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, ws => {
      lease.clients.add(ws);
      ws.once('close', () => lease.clients.delete(ws));
      serve(ws, lease);
    });
  });
  function release(lease) {
    leases.delete(lease.token);
    for (const ws of lease.clients) ws.terminate();
    for (const page of lease.probes) if (!page.contents.isDestroyed()) page.close();
  }
  const sweep = setInterval(() => {
    for (const lease of leases.values()) if (!lease.active()) release(lease);
  }, 2000);
  sweep.unref();
  return {
    endpoint(key, active, test = false, verify) {
      for (const lease of leases.values()) if (key === lease.key && lease.active()) return lease.url;
      const token = randomUUID();
      const url = 'http://' + address + '/' + token + '/';
      leases.set(token, { token, key, url, active, test, verify, clients: new Set(), probes: new Set(), pages: new Set(), openPage });
      return url;
    },
    revoke(key) { for (const lease of leases.values()) if (key === lease.key) release(lease); },
    close() { clearInterval(sweep); for (const lease of leases.values()) release(lease); sockets.close(); server.close(); },
  };
}

function serve(ws, lease) {
  const targets = new Map();
  const send = data => { if (ws.readyState === 1) ws.send(JSON.stringify(data)); };
  const event = (method, params, sessionId) => send({ method, params, sessionId });
  function info(page) {
    return { targetId: page.id, browserContextId: 'moss', type: 'page', title: page.contents.getTitle(), url: page.contents.getURL() || 'about:blank', attached: true, canAccessOpener: false };
  }
  async function create(url = 'about:blank', explicit = false, openerId) {
    if (url !== 'about:blank' && !/^https?:\/\//i.test(url)) throw Error('仅支持网页地址');
    const page = await lease.openPage(lease.key, url, lease.test, explicit, lease.certificates);
    if (ws.readyState !== 1 || !lease.active()) { page.close(); throw Error('会话已结束'); }
    if (lease.test) {
      lease.probes.add(page);
      page.contents.once('destroyed', () => lease.probes.delete(page));
    } else {
      lease.pages.add(page);
      page.contents.once('destroyed', () => lease.pages.delete(page));
    }
    return attach(page, openerId);
  }
  async function attach(page, openerId) {
    const debug = page.contents.debugger;
    const message = (_event, method, params, nested) => {
      if (!nested && !method.startsWith('Target.')) event(method, params, id);
    };
    function detach() {
      if (!targets.delete(id)) return;
      page.create = undefined;
      debug.removeListener('message', message);
      event('Target.detachedFromTarget', { sessionId: id, targetId: id });
    }
    try { debug.attach('1.3'); } catch (error) { page.close(); throw error; }
    const id = (await debug.sendCommand('Page.getFrameTree')).frameTree.frame.id;
    page.create = (href, manual) => create(href, manual, manual ? undefined : id).catch(() => {});
    const target = { ...page, id, debug };
    targets.set(id, target);
    debug.on('message', message);
    debug.once('detach', detach);
    event('Target.attachedToTarget', { sessionId: id, targetInfo: { ...info(target), openerId }, waitingForDebugger: false });
    return { targetId: id };
  }
  async function dispatch({ method, params = {}, sessionId }) {
    if (!lease.active()) throw Error('会话已结束');
    const target = targets.get(sessionId || params.targetId);
    switch (method) {
      case 'Browser.getVersion': return { protocolVersion: '1.3', product: 'Chrome/' + process.versions.chrome, userAgent: 'Chrome/' + process.versions.chrome, revision: '', jsVersion: process.versions.v8 };
      case 'Target.setAutoAttach':
        if (!sessionId && params.autoAttach && !targets.size) {
          for (const page of lease.pages) {
            if (!page.contents.isDestroyed() && !page.contents.debugger.isAttached()) await attach(page);
          }
          if (!targets.size) await create();
        }
        return {};
      case 'Target.getTargets': return { targetInfos: [...targets.values()].map(info) };
      case 'Target.getBrowserContexts': return { browserContextIds: [] };
      case 'Target.getTargetInfo': return { targetInfo: target ? info(target) : { type: 'browser', targetId: 'moss', attached: true, title: '', url: '' } };
      case 'Target.createTarget': return create(params.url);
      case 'Target.activateTarget': case 'Page.bringToFront': target.activate(); return {};
      case 'Target.closeTarget': case 'Page.close':
        target.debug.detach();
        setImmediate(() => { if (!target.contents.isDestroyed()) target.close(); });
        return { success: true };
      case 'Browser.setDownloadBehavior': case 'Target.setDiscoverTargets': return {};
    }
    if (!sessionId || !target || !/^(Page|Runtime|DOM|CSS|Input|Emulation|Network|Log|Performance|Accessibility|Debugger|Fetch|Inspector)\./.test(method)
      || /^(Network\.(.*Cookie|clearBrowser.*)|Page\.(crash|setDownloadBehavior)|DOM\.setFileInputFiles)$/.test(method))
      throw Error('此内置浏览器操作不受支持 ' + method);
    if (method === 'Page.navigate' && params.url !== 'about:blank' && !/^https?:\/\//i.test(params.url)) throw Error('仅支持网页地址');
    const result = await target.debug.sendCommand(method, params);
    if (method === 'Page.navigate' && /^net::ERR_(CERT_|SSL_)/.test(result.errorText)) {
      result.errorText += '。无法建立安全连接。请停止重试，告知用户检查证书和浏览器连接设置。不要使用电脑操控或输入登录信息。';
    }
    return result;
  }
  ws.on('message', async bytes => {
    let request;
    try {
      request = JSON.parse(bytes.toString());
      send({ id: request.id, sessionId: request.sessionId, result: await dispatch(request) || {} });
    } catch (error) {
      send({ id: request?.id, sessionId: request?.sessionId, error: { code: -32000, message: error.message } });
    }
  });
  ws.on('error', () => ws.terminate());
  ws.once('close', () => {
    for (const page of [...targets.values()]) {
      if (page.debug.isAttached()) page.debug.detach();
      if (!page.contents.isDestroyed() && (lease.test || page.contents.getURL() === 'about:blank')) page.close();
    }
  });
}
