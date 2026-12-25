// Let a preview veto closing (for example, for unsaved edits) before services stop.
export function closeWindowBeforeQuit(window) {
  if (!window || window.isDestroyed()) return Promise.resolve(true);
  return new Promise((resolve, reject) => {
    const contents = window.webContents;
    const cleanup = () => {
      window.off('closed', onClosed);
      contents.off('will-prevent-unload', onPrevented);
    };
    const finish = closed => { cleanup(); resolve(closed); };
    const onClosed = () => finish(true);
    const onPrevented = () => finish(false);
    window.once('closed', onClosed);
    contents.once('will-prevent-unload', onPrevented);
    try { window.close(); } catch (error) { cleanup(); reject(error); }
  });
}

// A failed shutdown can leave the app without any windows. Keep the Dock
// available even when there is no renderer left to handle an error.
export function createMacQuitRecovery({ app, dialog, getWindow, mossLog, timeoutMs = 30_000 }) {
  let remind;

  async function restoreDock() {
    try {
      if (!app.dock.isVisible()) await app.dock.show();
    } catch (error) {
      mossLog('warn', 'app', 'Unable to restore Dock icon', { error: error.message });
    }
  }

  async function prompt(message, detail, signal) {
    void restoreDock();
    const timedOut = Boolean(signal);
    const options = {
      type: 'warning', message, detail: `${detail}\n\n强制退出可能导致未保存的更改丢失。`,
      buttons: timedOut ? ['继续等待', '强制退出'] : ['重试退出', '取消', '强制退出'],
      defaultId: 0, cancelId: timedOut ? 0 : 1, signal,
    };
    try {
      const window = getWindow();
      const { response } = window && !window.isDestroyed() && window.isVisible() && !window.isMinimized()
        ? await dialog.showMessageBox(window, options)
        : await dialog.showMessageBox(options);
      if (signal?.aborted) return false;
      if (response === (timedOut ? 1 : 2)) app.exit(1);
      return !timedOut && response === 0;
    } catch (error) {
      mossLog('error', 'app', 'Unable to show quit dialog', { error: error.message });
      return false;
    }
  }

  function watch(getStep) {
    const controller = new AbortController();
    let showing = false;
    const timer = setTimeout(() => {
      mossLog('warn', 'app', 'Desktop shutdown timed out', { step: getStep(), timeoutMs });
      remind = async () => {
        if (showing) return;
        showing = true;
        await prompt('Moss 仍在退出', `正在等待${getStep()}完成清理。`, controller.signal);
        showing = false;
      };
      void remind();
    }, timeoutMs);
    return () => {
      clearTimeout(timer);
      remind = null;
      controller.abort();
    };
  }

  return {
    restoreDock, watch,
    onRepeatedQuit: () => { void remind?.(); },
    retry: error => prompt('Moss 未能退出', error?.message || String(error)),
  };
}
