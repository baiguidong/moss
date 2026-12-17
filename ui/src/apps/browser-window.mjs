import { dialog, shell } from 'electron';
import { siteCertificate } from './browser-certificates.mjs';
import { fileURLToPath } from 'node:url';
import { createBrowserViewManager, registerBrowserViewIpcHandlers } from '../browser-view-manager.mjs';

export function createBrowserWindow(BrowserWindow, WebContentsView, key, onClose, certificates) {
  const sessionId = '__global__';
  const win = new BrowserWindow({
    show: false, width: 1120, height: 780, minWidth: 480, minHeight: 320,
    autoHideMenuBar: true, title: 'Moss 内置浏览器', backgroundColor: '#ffffff',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: fileURLToPath(new URL('./browser-window-preload.cjs', import.meta.url)) },
  });
  const host = win.webContents;
  const pages = new Map();
  const failures = new Map();
  function decorate(state) {
    for (const tab of state.tabs) {
      const pin = failures.get(pages.get(tab.id)?.contents);
      if (pin && tab.error && URL.parse(tab.url)?.origin === pin.origin) tab.certificate = pin;
    }
    return state;
  }
  let shown = false;
  const manager = createBrowserViewManager({
    getWindow: () => win,
    createView(options) {
      const view = new WebContentsView({ ...options, webPreferences: { ...options.webPreferences,
        backgroundThrottling: false, partition: 'persist:moss-playwright-' + key } });
      view.setBounds({ x: 0, y: 76, width: 1120, height: 670 });
      const c = view.webContents;
      c.session.setPermissionRequestHandler((_sender, _permission, callback) => callback(false));
      c.on('certificate-error', (event, url, _error, certificate, callback, mainFrame) => {
        event.preventDefault();
        try {
          const pin = siteCertificate(url, certificate);
          if (pin && certificates?.has(pin)) return callback(true);
          if (pin && mainFrame && certificates) failures.set(c, pin);
        } catch {}
        callback(false);
      });
      c.on('did-start-navigation', (_event, _url, sameDocument, mainFrame) => {
        if (mainFrame && !sameDocument) failures.delete(c);
      });
      c.once('destroyed', () => failures.delete(c));
      return view;
    },
    emit(channel, payload) {
      if (host.isDestroyed() || channel !== 'browser:state') return;
      const state = decorate(payload.state);
      host.send(channel, payload);
      if (!shown && state.tabs.some(t => t.error || (t.url && t.url !== 'about:blank'))) {
        shown = true;
        win.showInactive();
      }
    },
  });
  const get = () => decorate(manager.getState(sessionId));
  const ipc = host.ipc;
  const dispose = certificates?.onRevoke(async origin => {
    const sessions = new Set();
    for (const { contents } of pages.values()) {
      if (contents.isDestroyed()) continue;
      sessions.add(contents.session);
      if (URL.parse(contents.getURL())?.origin === origin) contents.stop();
    }
    for (const session of sessions) await session.closeAllConnections();
  });
  ipc.handle('browser:trust-certificate', async (_event, {tabId}) => {
    const page = pages.get(tabId);
    const pin = failures.get(page?.contents);
    const current = () => !host.isDestroyed() && get().activeTabId === tabId && pin &&
      failures.get(page.contents) === pin && get().tabs.some(t => t.id === tabId && t.error && URL.parse(t.url)?.origin === pin.origin);
    if (!current()) throw Error('页面已变化，请重新加载。');
    const result = await dialog.showMessageBox(win, {
      type: 'warning', message: '确认信任此站点和证书？',
      detail: pin.origin + '\nSHA-256 ' + pin.fingerprint + '\n请向管理员核对指纹。确认后将重新加载网页。',
      buttons: ['取消', '信任并重新加载'], defaultId: 0, cancelId: 0,
    });
    if (result.response === 1 && current()) {
      certificates.approve(pin);
      return manager.reload({sessionId, tabId});
    }
    return get();
  });
  ipc.handle('browser:external', async (_, url) => {
    if (!/^https?:\/\//i.test(url) || !get().tabs.some(tab => tab.url === url)) return { ok: false };
    await shell.openExternal(url);
    return { ok: true };
  });
  let initial = true;
  async function add(url, explicit = false) {
    const state = initial ? get() : manager.openTab({ sessionId, url });
    initial = false;
    const tabId = state.activeTabId;
    const contents = manager.getActiveBrowserView(sessionId, tabId).webContents;
    const page = { contents, activate() {
      manager.activateTab({ sessionId, tabId });
      if (shown) win.show();
    }, close() {
      if (!host.isDestroyed() && pages.has(tabId)) manager.closeTab({ sessionId, tabId });
    } };
    pages.set(tabId, page);
    contents.once('destroyed', () => {
      pages.delete(tabId);
      if (!pages.size && !host.isDestroyed()) setImmediate(() => {
        if (!pages.size && !win.isDestroyed()) win.destroy();
      });
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void page.create?.(url, false);
      return { action: 'deny' };
    });
    if (contents.isLoading() || !contents.getURL()) await new Promise(resolve => {
      contents.once('did-stop-loading', resolve);
      contents.once('destroyed', resolve);
    });
    if (explicit) win.show();
    return page;
  }
  registerBrowserViewIpcHandlers({ ipcMain: ipc, getWindow: () => win, manager: {
    ...manager,
    getState: get,
    activateTab: payload => decorate(manager.activateTab(payload)),
    closeTab: payload => decorate(manager.closeTab(payload)),
    async openTab({ url }) {
      const source = pages.get(get().activeTabId) || [...pages.values()][0];
      if (source?.create) await source.create(url, true);
      else await add(url, true);
      return get();
    },
  } });
  host.setWindowOpenHandler(() => ({ action: 'deny' }));
  host.on('will-navigate', event => event.preventDefault());
  win.on('closed', () => { dispose?.(); onClose(); manager.disposeAll(); });
  if (process.env.VITE_DEV_SERVER_URL) {
    const address = new URL(process.env.VITE_DEV_SERVER_URL);
    address.searchParams.set('window', 'browser');
    void win.loadURL(address.href);
  } else {
    void win.loadFile(fileURLToPath(new URL('../../dist/renderer/index.html', import.meta.url)), { query: { window: 'browser' } });
  }
  return add;
}
