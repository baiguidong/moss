const { contextBridge, ipcRenderer } = require('electron');

const invoke = (action, data) => ipcRenderer.invoke('screen-capture:editor', action, data);
// Some input sources deliver a DOM keydown without Electron's before-input-event.
function openingKey(event) {
  if (event.isComposing || event.altKey || event.defaultPrevented) return;
  if (event.key === 'Escape') void invoke('cancel');
  else if (event.key === 'Enter') void invoke('confirm');
  else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') void invoke('select-all');
  else return;
  event.preventDefault();
}
window.addEventListener('keydown', openingKey, true);
const preview = () => document.getElementById('capture-preview');
ipcRenderer.on('screen-capture:preview', (_event, rect) => {
  const el = preview();
  el.hidden = false;
  Object.assign(el.style, {
    left: (rect?.x || 0) + 'px', top: (rect?.y || 0) + 'px',
    width: (rect?.width || 0) + 'px', height: (rect?.height || 0) + 'px',
  });
  el.classList.toggle('dragging', Boolean(rect));
});
ipcRenderer.on('screen-capture:clear-preview', () => {
  preview().hidden = true;
  requestAnimationFrame(() => requestAnimationFrame(() => invoke('transparent')));
});
contextBridge.exposeInMainWorld('captureEditor', Object.freeze({
  init: () => invoke('init'),
  onSelection(callback) {
    const listener = (_event, bounds, confirm) => callback(bounds, confirm);
    ipcRenderer.on('screen-capture:selection', listener);
    return () => ipcRenderer.removeListener('screen-capture:selection', listener);
  },
  ready: () => {
    window.removeEventListener('keydown', openingKey, true);
    preview().hidden = true;
    return invoke('ready');
  },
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
