import { BROWSER_FALLBACK_SESSION_ID, normalizeBrowserUrl } from '../browser-view-manager.mjs';

export function createWebBrowser(manager, getSessionRecord) {
  function validate(payload) {
    if (payload?.sessionId !== BROWSER_FALLBACK_SESSION_ID) getSessionRecord(payload?.sessionId);
  }
  const commands = {
    'get-state': p => manager.getState(p.sessionId, p.existingOnly === true),
    'open-tab': p => manager.openTab(p),
    'close-tab': p => manager.closeTab(p),
    'activate-tab': p => manager.activateTab(p),
    navigate: p => manager.navigate(p),
    'go-back': p => manager.goBack(p),
    'go-forward': p => manager.goForward(p),
    reload: p => manager.reload(p),
    stop: p => manager.stop(p),
    'get-pending-auth-navigations': p => manager.getPendingAuthNavigations(p.sessionId),
    'ack-auth-navigation': p => manager.ackAuthNavigation(p),
    'complete-auth': p => manager.completeAuth(p),
  };
  const handlers = new Map(Object.entries(commands).map(([name, command]) => ['browser:' + name, (_context, payload) => {
    validate(payload);
    if (name === 'navigate' || name === 'open-tab') {
      const url = normalizeBrowserUrl(payload.url);
      if (url !== 'about:blank' && !['http:', 'https:'].includes(new URL(url).protocol)) throw new Error('请输入 HTTP 或 HTTPS 网址。');
      return command({ ...payload, url });
    }
    return command(payload);
  }]));
  function activeView(payload) {
    validate(payload);
    return manager.getActiveBrowserView(payload.sessionId, payload.tabId);
  }
  return {
    handlers,
    async frame(payload) {
      const view = activeView(payload);
      const { width, height } = payload;
      if (![width, height].every(n => Number.isInteger(n) && n >= 1 && n <= 2560)) throw new Error('无效的浏览器尺寸');
      const [w, h] = view.getContentSize();
      if (w !== width || h !== height) view.setContentSize(width, height);
      const image = await view.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true });
      if (image.isEmpty()) throw new Error('正在等待网页画面');
      return image.toJPEG(82);
    },
    async input(payload) {
      const view = activeView(payload);
      const { type, text, keyCode, button, modifiers = [] } = payload;
      if (!Array.isArray(modifiers) || !modifiers.every(m => ['shift', 'control', 'alt', 'meta'].includes(m))) throw new Error('无效的修饰键');
      const wc = view.webContents;
      if (type === 'text' && typeof text === 'string' && text.length <= 32768) return wc.insertText(text);
      if (['keyDown', 'keyUp'].includes(type) && typeof keyCode === 'string' && keyCode.length <= 32) {
        return wc.sendInputEvent({ type, keyCode, modifiers });
      }
      const [width, height] = view.getContentSize();
      const { x, y, deltaX, deltaY } = payload;
      if (![x, y].every(Number.isInteger) || x < 0 || y < 0 || x >= width || y >= height) throw new Error('无效的鼠标位置');
      if (type === 'mouseWheel' && [deltaX, deltaY].every(Number.isFinite)) {
        return wc.sendInputEvent({ type, x, y, deltaX, deltaY, modifiers });
      }
      if (['mouseDown', 'mouseUp', 'mouseMove'].includes(type) && ['left', 'middle', 'right'].includes(button)) {
        return wc.sendInputEvent({ type, x, y, button, clickCount: payload.clickCount === 2 ? 2 : 1, modifiers });
      }
      throw new Error('无效的浏览器输入');
    },
  };
}
