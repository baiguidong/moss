const { contextBridge, ipcRenderer } = require('electron');

const browser = {};
for (const name of ['getState', 'openTab', 'activateTab', 'closeTab', 'navigate', 'goBack', 'goForward',
  'reload', 'stop', 'toggleDevTools', 'getPendingAuthNavigations', 'trustCertificate']) {
  const channel = 'browser:' + name.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  browser[name] = payload => ipcRenderer.invoke(channel, payload);
}
browser.setHost = payload => ipcRenderer.send('browser:set-host', payload);
browser.onState = callback => {
  const listener = (_, payload) => callback(payload);
  ipcRenderer.on('browser:state', listener);
  return () => ipcRenderer.removeListener('browser:state', listener);
};
browser.onAuthNavigation = () => () => {};
contextBridge.exposeInMainWorld('agentDesktop', { browser,
  shell: { openExternal: url => ipcRenderer.invoke('browser:external', url) } });
