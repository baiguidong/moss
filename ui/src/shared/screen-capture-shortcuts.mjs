function shortcut(key, hideMoss) {
  return { key, accelerator: `CommandOrControl+Alt+${key}`, hideMoss };
}

export const hiddenRegionShortcut = shortcut('S', true);
export const screenCaptureShortcuts = [shortcut('A', false), hiddenRegionShortcut];
