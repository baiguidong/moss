// This entry point only runs in an isolated self-test profile. Exercise production
// IPC and BrowserWindows without capturing the user's desktop or replacing their clipboard.
import electron from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { app, BrowserWindow, desktopCapturer, clipboard, systemPreferences, dialog, screen } = electron;
const home = process.env.MOSS_HOME;
if (!process.env.MOSS_SELF_TEST_RUN_ID || !home || !fs.existsSync(path.join(home, '.self-test-target.json'))) {
  throw new Error('An isolated self-test profile is required');
}
app.setPath('temp', home);
const fixturePath = fileURLToPath(new URL('./fixtures/scroll-capture.html', import.meta.url));
const native = process.argv.includes('--capture-test-displays');
if (!native) {
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.on('browser-window-created', (_event, window) => window.setFocusable(false));
}
const access = systemPreferences.getMediaAccessStatus?.bind(systemPreferences);
if (!native) systemPreferences.getMediaAccessStatus = type => type === 'screen' ? 'granted' : access(type);
clipboard.writeImage = image => fs.writeFileSync(path.join(home, 'clipboard.png'), image.toPNG());
dialog.showSaveDialog = async () => ({ canceled: !fs.existsSync(path.join(home, 'allow-save')), filePath: path.join(home, 'saved.png') });

let source;
const samples = [];
app.once('ready', () => {
  if (native) {
    if (process.platform === 'darwin' && access('screen') !== 'granted') {
      throw new Error('Native display test requires prior screen recording permission.');
    }
    const displays = screen.getAllDisplays();
    fs.writeFileSync(path.join(home, 'test-displays.json'), JSON.stringify(displays.map(({ bounds, scaleFactor }) => ({ bounds, scaleFactor }))));
    for (const [index, { bounds }] of displays.entries()) {
      const sample = new BrowserWindow({
        ...bounds, frame: false, show: false, enableLargerThanScreen: true, roundedCorners: false,
        webPreferences: { backgroundThrottling: false, sandbox: true, contextIsolation: true },
      });
      sample.setAlwaysOnTop(true, 'status');
      sample.setBounds(bounds);
      void sample.loadFile(fixturePath, { query: { sample: String(index) } }).then(() => sample.showInactive());
      samples.push(sample);
    }
    return;
  }
  const primary = screen.getPrimaryDisplay();
  const bounds = { ...primary.workArea, width: 1152, height: 720 };
  const display = { ...primary, bounds, workArea: bounds, size: { width: bounds.width, height: bounds.height } };
  screen.getAllDisplays = () => [display];
  screen.getDisplayNearestPoint = () => display;
  source = new BrowserWindow({
    ...bounds, show: false, useContentSize: true, frame: false, enableLargerThanScreen: true,
    webPreferences: { backgroundThrottling: false, sandbox: true, contextIsolation: true },
  });
  void source.loadFile(fixturePath);
  desktopCapturer.getSources = async () => {
    const thumbnail = await source.webContents.capturePage();
    return [{ id: 'screen:fixture:0', display_id: String(primary.id), thumbnail }];
  };
});

await import('../src/main.mjs');
