import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('screenCapture', Object.freeze({
  onInit(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('screen-capture:init', handler);
    return () => ipcRenderer.removeListener('screen-capture:init', handler);
  },
  complete: payload => ipcRenderer.invoke('screen-capture:complete', payload),
  save: () => ipcRenderer.invoke('screen-capture:save'),
  cancel: () => ipcRenderer.invoke('screen-capture:cancel'),
}));
