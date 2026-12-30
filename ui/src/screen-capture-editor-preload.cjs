const { contextBridge, ipcRenderer } = require('electron');

const invoke = (action, data) => ipcRenderer.invoke('screen-capture:editor', action, data);
contextBridge.exposeInMainWorld('captureEditor', Object.freeze({
  init: () => invoke('init'),
  ready: () => invoke('ready'),
  select: () => invoke('select'),
  scroll: rect => invoke('scroll', rect),
  frame: () => invoke('frame'),
  resume: () => invoke('resume'),
  review: () => invoke('review'),
  cancel: () => invoke('cancel'),
  complete: (png, parts) => invoke('complete', { png, parts }),
  save: png => invoke('save', png),
  onPause(callback) {
    const listener = () => callback();
    ipcRenderer.on('screen-capture:pause', listener);
    return () => ipcRenderer.removeListener('screen-capture:pause', listener);
  },
}));
