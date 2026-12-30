import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import electron from 'electron';
import sharp from 'sharp';
import { launchTestInstance } from '../src/app-testing/instance.mjs';
import { buildFileAttachmentPrompt, createSessionPromptPreparation } from '../src/session-prompt-preparation.mjs';

const ui = fileURLToPath(new URL('..', import.meta.url));
const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-capture-cdp-'));
const home = path.join(directory, 'profile');
const run = { id: randomUUID(), directory, home };
const native = process.argv.includes('--native');
const nativeDrag = native && process.platform === 'darwin' && process.argv.includes('--native-input');
const dragHelper = path.join(directory, 'test-drag');
const output = path.join(ui, 'output', native ? 'screen-capture-native-cdp' : 'screen-capture-cdp');
const report = { platform: process.platform, started: new Date().toISOString(), checks: [], screenshots: [], errors: [] };
const primary = process.platform === 'darwin' ? 'Meta' : 'Control';
let target, browser, page, editor, source;
const pages = () => browser.contexts().flatMap(ctx => ctx.pages());
const capturePages = () => pages().filter(p => p.url().includes('screen-capture.html'));
const screenshotButton = () => page.getByRole('button', { name: '截图', exact: true });
const draft = () => page.locator('[data-session-composer-input]:visible').first();
const draftFiles = () => page.locator('button[aria-label^="移除 screenshot-"]');
const rgb = bytes => sharp(bytes).removeAlpha().raw().toBuffer();

async function until(probe, name, timeout = 10000) {
  const deadline = Date.now() + timeout;
  do {
    const result = await probe();
    if (result) return result;
    await delay(60);
  } while (Date.now() < deadline);
  throw new Error('Timed out: ' + name);
}

function mark(label, details = {}) {
  report.checks.push({ label, ...details });
  console.log('PASS', label, details);
}

async function screenshot(p, file) {
  const cdp = await p.context().newCDPSession(p);
  let data, timer;
  try {
    ({ data } = await Promise.race([
      cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('CDP capture timed out: ' + file)), 4000); }),
    ]));
  } finally {
    clearTimeout(timer);
    await cdp.detach();
  }
  await fs.writeFile(path.join(output, file), Buffer.from(data, 'base64'));
  report.screenshots.push(file);
}

async function open(shortcut) {
  if (shortcut) await page.keyboard.press(primary + '+Alt+' + shortcut);
  else await screenshotButton().click();
  editor = await until(() => capturePages()[0], 'editor opens');
  editor.setDefaultTimeout(5000);
  editor.on('pageerror', error => report.errors.push(error.message));
  editor.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 180)); });
  await editor.locator('.screenshots-background-image').waitFor();
  await editor.waitForFunction(() => document.querySelector('.screenshots-background-image')?.complete);
  if (native) await editor.bringToFront();
  await delay(100);
}

async function drag(x, y, right, bottom) {
  await editor.mouse.move(x, y);
  await editor.mouse.down();
  await editor.mouse.move(right, bottom, { steps: 14 });
  await editor.mouse.up();
}

async function closed() {
  await until(() => !capturePages().length, 'editor closed');
  if (native) await page.bringToFront();
  await until(() => screenshotButton().isEnabled(), 'editor settled');
}

async function eventsSince(start) {
  const events = await fs.readFile(path.join(home, 'capture-events.jsonl'), 'utf8');
  return events.trim().split('\n').map(row => JSON.parse(row)).filter(event => event.at >= start);
}

async function verifyStartup() {
  const wait = path.join(home, 'delay-capture');
  async function immediate(ms) {
    await fs.writeFile(wait, String(ms));
    await screenshotButton().evaluate(btn => {
      btn.addEventListener('click', () => { window.captureClick = Date.now(); }, { once: true, capture: true });
    });
    await screenshotButton().click();
    const click = await page.evaluate(() => window.captureClick);
    editor = await until(() => capturePages()[0], 'input window');
    editor.setDefaultTimeout(5000);
    editor.on('pageerror', error => report.errors.push(error.message));
    await editor.mouse.move(780, 520);
    await editor.mouse.down();
    await editor.mouse.move(620, 390);
    assert.equal(await editor.locator('.screenshots-background-image').count(), 0);
    const events = await eventsSince(click);
    const show = events.find(e => e.name === 'show');
    const down = events.find(e => e.name === 'down');
    assert.ok(show?.visible && down?.visible, JSON.stringify(events));
    assert.ok(down.at - click < ms, 'the overlay must catch input before the delayed image');
    return { click, showMs: show.at - click, downMs: down.at - click };
  }
  const first = await immediate(3000);
  await editor.mouse.up();
  await editor.locator('.capture-size').waitFor();
  const ratio = await editor.evaluate(() => devicePixelRatio);
  assert.equal(await editor.locator('.capture-size').innerText(), 160 * ratio + ' × ' + 130 * ratio);
  mark('completed drag during a three second capture delay', {
    showMs: first.showMs, downMs: first.downMs, selectionMs: Date.now() - first.click,
  });
  await editor.keyboard.down('Escape').catch(error => { if (!editor.isClosed()) throw error; });
  await closed();
  await immediate(850);
  await editor.locator('.capture-size').waitFor();
  await editor.mouse.move(100, 180);
  await editor.mouse.up();
  await editor.getByText(680 * ratio + ' × ' + 340 * ratio, { exact: true }).first().waitFor();
  await editor.keyboard.down('Escape').catch(error => { if (!editor.isClosed()) throw error; });
  await closed();
  const last = await immediate(1500);
  await editor.keyboard.down('Escape').catch(error => { if (!editor.isClosed()) throw error; });
  await closed();
  assert.ok(Date.now() - last.click < 1500, 'Escape must not wait for the desktop capturer');
  await fs.rm(wait);
  assert.equal(await draftFiles().count(), 0);
  mark('drag across image handoff and cancel before image without an attachment');
}

async function launch() {
  await fs.mkdir(output, { recursive: true });
  if (nativeDrag) execFileSync('xcrun', ['swiftc', path.join(ui, 'tests/fixtures/screen-capture-drag.swift'), '-o', dragHelper]);
  for (const name of ['failed-main.png', 'failed-editor.png']) await fs.rm(path.join(output, name), { force: true });
  target = await launchTestInstance({
    run, executable: electron, args: [path.join(ui, 'tests/screen-capture.electron.mjs'), ...(native ? ['--capture-test-displays'] : [])], cwd: ui,
    prepareEnvironment: false, signal: AbortSignal.timeout(50000), timeoutMs: 50000,
    settings: { language: 'chinese', agentMode: 'local', appearance: { themeMode: 'light' },
      localModelEnabled: true, models: { text: { model: 'test-model', baseUrl: 'http://127.0.0.1:1', apiKey: 'fixture' } } },
  });
  browser = await chromium.connectOverCDP(target.endpoint);
  page = pages().find(p => p.url().includes(run.id));
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => report.errors.push(error.message));
  source = await until(() => pages().find(p => p.url().includes('scroll-capture.html')), 'source fixture');
  await target.resize({ width: 1130, height: 780 });
  await page.getByText('新会话', { exact: true }).first().waitFor();
  const title = '截图验收会话';
  await page.evaluate(options => window.agentDesktop.createSession(options), {
    title, workspace: path.join(home, 'self-test-workspace'), agentMode: 'local',
  });
  await page.getByText(title, { exact: true }).first().click();
  await draft().waitFor();
  await draft().fill('请核对截图里标注的两项。');
  const cdp = await page.context().newCDPSession(page);
  report.userAgent = (await cdp.send('Browser.getVersion')).userAgent;
  await cdp.detach();
  mark('isolated Electron renderer connected over CDP');
}

async function verify() {
  await verifyStartup();
  await open();
  const toolbar = editor.getByRole('toolbar', { name: '截图工具' });
  assert.equal(await toolbar.count(), 0, 'preloaded controls must stay out of the accessibility tree');
  await editor.keyboard.press('Tab');
  assert.ok(await editor.evaluate(() => !document.activeElement?.closest('.capture-tools')));
  assert.equal(await editor.locator('.capture-size').isVisible(), false);
  const metrics = await editor.evaluate(() => ({ width: innerWidth, height: innerHeight, scale: devicePixelRatio,
    pixels: document.querySelector('.screenshots-background-image').naturalWidth }));
  console.log('display', metrics);
  await drag(920, 480, 120, 120);
  await toolbar.waitFor();
  mark('preloaded toolbar stays hidden and unfocusable until selection');
  await editor.getByRole('button', { name: '矩形' }).click();
  await drag(268, 188, 470, 227);
  await editor.keyboard.press('a');
  await drag(632, 310, 475, 212);
  await editor.keyboard.press(primary + '+z');
  await editor.keyboard.press(primary + '+Shift+z');
  await editor.mouse.move(980, 400);
  await screenshot(editor, '01-selection.png');
  await editor.keyboard.press('Enter');
  await closed();
  const clip = await fs.readFile(path.join(home, 'clipboard.png'));
  const pixels = await rgb(clip);
  let red = 0;
  for (let i = 0; i < pixels.length; i += 3) {
    if (pixels[i] > 185 && pixels[i + 1] < 130 && pixels[i + 2] < 115) red++;
  }
  assert.ok(red > 1000, 'annotations must survive export');
  assert.equal(await draftFiles().count(), 1);
  await fs.writeFile(path.join(output, '02-export.png'), clip);
  const ratio = metrics.pixels / metrics.width;
  assert.equal(clip.readUInt32BE(16), 800 * ratio);
  assert.equal(clip.readUInt32BE(20), 360 * ratio);
  assert.equal(await draft().inputValue(), '请核对截图里标注的两项。');
  await screenshot(page, '03-attachment.png');
  mark('reverse selection, rectangle, arrow, undo, redo, Enter and PNG', metrics);

  const files = async () => (await fs.readdir(path.join(home, 'moss-screenshots'))).sort();
  const originalFiles = await files();
  assert.equal(originalFiles.length, 1);
  const file = path.join(home, 'moss-screenshots', originalFiles[0]);
  const bytes = await fs.readFile(file);
  assert.ok(pixels.equals(await rgb(bytes)), 'clipboard matches PNG');
  assert.equal(bytes.readUInt32BE(16), 800 * ratio);
  if (process.platform !== 'win32') assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  await open('a');
  await editor.keyboard.press(primary + '+a');
  await editor.keyboard.press('Shift+ArrowLeft');
  await editor.keyboard.press('Shift+ArrowUp');
  await editor.keyboard.press('ArrowRight');
  const size = await editor.locator('.capture-size').innerText();
  assert.equal(size, (metrics.pixels - 1) + ' × ' + (metrics.height * ratio - 1));
  await editor.keyboard.down('Escape').catch(error => { if (!editor.isClosed()) throw error; });
  await closed();
  assert.deepEqual(await files(), originalFiles);
  assert.ok(clip.equals(await fs.readFile(path.join(home, 'clipboard.png'))));
  mark('keyboard selection at physical pixel resolution, Escape, private file permissions', { size });

  await open();
  await drag(100, 64, 980, 624);
  await screenshot(editor, '04-region.png');
  await editor.keyboard.press('l');
  const bar = editor.locator('.scroll-bar output');
  await bar.waitFor();
  const height = async () => Number(await bar.getAttribute('data-height'));
  const region = { width: 880 * ratio, height: 560 * ratio };
  await until(async () => await height() === region.height, 'base frame');
  const scrollEnd = ratio > 1 ? 1280 : 1600;
  for (let offset = 160; offset <= scrollEnd; offset += 160) {
    await source.evaluate(y => { document.querySelector('article').scrollTop = y; }, offset);
    await until(async () => {
      const total = await height();
      const label = await bar.innerText();
      if (label.includes('回滚') || label.includes('上次')) throw new Error('offset ' + offset + ' at ' + total + ': ' + label);
      return total === region.height + offset * ratio;
    }, 'match offset ' + offset, 4500);
  }
  await editor.getByTitle('暂停').click();
  await editor.getByTitle('继续').waitFor();
  await screenshot(editor, '05-scroll-controls.png');
  await editor.getByTitle('撤回上一段').click();
  await until(async () => await height() === region.height + (scrollEnd - 160) * ratio, 'undo one stitch');
  await editor.getByTitle('继续').click();
  await until(async () => await height() === region.height + scrollEnd * ratio, 'resume and rematch');
  await editor.getByTitle('完成拼接').click();
  await editor.locator('.long-capture .screenshots-canvas-panel').waitFor();
  await editor.getByTitle('适应窗口').click();
  await delay(200);
  await screenshot(editor, '06-review.png');
  const fullHeight = (560 + scrollEnd) * ratio;
  const longSize = await editor.locator('.screenshots-background-image').evaluate(img => [img.naturalWidth, img.naturalHeight]);
  assert.deepEqual(longSize, [region.width, fullHeight]);
  await editor.getByRole('button', { name: '分段添加' }).click();
  await editor.getByRole('button', { name: '复制并添加' }).click();
  await closed();
  const longImage = await fs.readFile(path.join(home, 'clipboard.png'));
  assert.equal(longImage.readUInt32BE(16), region.width);
  assert.equal(longImage.readUInt32BE(20), fullHeight);
  await fs.writeFile(path.join(output, '07-long.png'), longImage);
  const parts = (await files()).filter(f => !originalFiles.includes(f)).sort((a, b) => a.slice(-6).localeCompare(b.slice(-6)));
  assert.equal(parts.length, Math.ceil(fullHeight / 2000));
  let total = 0;
  const tiles = [];
  for (const part of parts) {
    const contents = await fs.readFile(path.join(home, 'moss-screenshots', part));
    tiles.push(await rgb(contents));
    assert.ok(contents.readUInt32BE(20) <= 2000 && contents.readUInt32BE(16) === region.width);
    total += contents.readUInt32BE(20);
  }
  assert.equal(total, fullHeight);
  assert.ok(Buffer.concat(tiles).equals(await rgb(longImage)), 'no lost pixels between attachment slices');
  assert.equal(await draftFiles().count(), 1 + parts.length);
  assert.equal(await draft().inputValue(), '请核对截图里标注的两项。');
  await screenshot(page, '08-draft.png');
  mark('scroll fixture, fixed header and footer, preview and pixel-identical split attachments', { longSize, parts: parts.length });
  const paths = parts.map(name => path.join(home, 'moss-screenshots', name));
  const result = execFileSync('bun', ['-e', `
    globalThis.MACRO = { VERSION: "test" };
    const {readImageWithTokenBudget} = await import("./src/tools/FileReadTool/FileReadTool.ts");
    const sharp = (await import("sharp")).default;
    const images = [];
    for (const input of process.argv.slice(1)) {
      const {file} = await readImageWithTokenBudget(input);
      const {width, height} = await sharp(Buffer.from(file.base64, 'base64')).metadata();
      images.push({width, height});
    }
    console.log(JSON.stringify(images));
  `, ...paths], { cwd: path.dirname(ui), encoding: 'utf8', timeout: 30000 });
  const read = JSON.parse(result);
  assert.equal(read.length, parts.length);
  assert.ok(read.every(item => item.width > 0 && item.height > 0));
  const { prepareRemoteFileAttachments } = createSessionPromptPreparation({
    takeRemoteAttachmentSource: () => null,
    uploadFileToRemoteSessionWorkspace: async (_, { fileName }) =>
      ({ path: 'fixture/' + fileName, remotePath: '/remote/' + fileName }),
  });
  const { runtimePaths } = await prepareRemoteFileAttachments({ id: 'sample' }, paths);
  assert.deepEqual(runtimePaths, parts.map(name => '/remote/' + name));
  assert.ok(buildFileAttachmentPrompt(runtimePaths).includes(runtimePaths.map(p => '- ' + p).join('\n')));
  mark('Read tool decodes each segment, simulated remote preserves order', { read });

  const beforeSave = await files();
  await open('s');
  await drag(113, 90, 945, 540);
  await editor.keyboard.press('e');
  await drag(119, 158, 205, 196);
  await editor.keyboard.press('b');
  await drag(280, 269, 457, 269);
  await editor.keyboard.press('m');
  await drag(278, 290, 422, 290);
  await editor.keyboard.press('t');
  await editor.mouse.click(480, 320);
  await editor.locator('textarea.screenshots-textarea').waitFor();
  assert.ok(await editor.locator('textarea.screenshots-textarea').evaluate(field => field === document.activeElement));
  await editor.keyboard.insertText('核对金额');
  await editor.keyboard.press('Enter');
  await editor.keyboard.insertText('下一步');
  assert.equal(await editor.locator('.screenshots-textarea').inputValue(), '核对金额\n下一步');
  await editor.keyboard.press('Escape');
  await editor.keyboard.press(primary + '+s');
  await editor.locator('.capture-tools[aria-busy=false]').waitFor();
  await screenshot(editor, '09-annotation.png');
  await fs.writeFile(path.join(home, 'allow-save'), '');
  await editor.keyboard.press(primary + '+s').catch(error => { if (!editor.isClosed()) throw error; });
  await closed();
  const saved = await fs.readFile(path.join(home, 'saved.png'));
  await fs.writeFile(path.join(output, '10-save.png'), saved);
  assert.deepEqual(await files(), beforeSave);
  assert.ok(longImage.equals(await fs.readFile(path.join(home, 'clipboard.png'))));
  mark('hidden shortcut, ellipse, pen, mosaic, multiline Chinese, cancel save and save without attaching');

  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await open();
  await drag(880, 570, 1129, 690);
  await editor.keyboard.press('Tab');
  await editor.keyboard.press('Space');
  await editor.locator('.tool-options').waitFor();
  const controls = await editor.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    inside: Array.from(document.querySelectorAll('.capture-tools, .tool-options')).every(element => {
      const rect = element.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
    }),
  }));
  assert.deepEqual(controls, { theme: 'dark', inside: true });
  await screenshot(editor, '11-dark.png');
  await editor.keyboard.press('Escape');
  await editor.locator('.tool-options').waitFor({ state: 'detached' });
  await editor.mouse.click(44, 80, {button:'right'}).catch(error => { if (!editor.isClosed()) throw error; });
  await closed();
  assert.deepEqual(await files(), beforeSave);
  mark('dark theme, keyboard toolbar navigation, placement at lower right, context cancellation');

  await open();
  await drag(60, 88, 390, 310);
  await page.getByText('新会话', { exact: true }).first().click({ timeout: 4000 });
  await closed();
  assert.deepEqual(await files(), beforeSave);
  assert.equal(await draftFiles().count(), 0);
  mark('switching conversations aborts an active capture without leaking attachments');

  await page.getByText('截图验收会话', { exact: true }).first().click();
  await draft().waitFor();
  const count = await draftFiles().count();
  await fs.writeFile(path.join(home, 'delay-capture'), '900');
  await screenshotButton().click();
  editor = await until(() => capturePages()[0], 'early confirmation editor');
  await drag(80, 90, 400, 320);
  assert.equal(await editor.locator('.screenshots-background-image').count(), 0);
  await editor.keyboard.press('Enter');
  await closed();
  const quick = await fs.readFile(path.join(home, 'clipboard.png'));
  assert.deepEqual([quick.readUInt32BE(16), quick.readUInt32BE(20)], [320 * ratio, 230 * ratio]);
  assert.equal(await draftFiles().count(), count + 1);
  mark('Enter before the image arrives confirms the original selection once');
}

async function verifyNative() {
  const displays = JSON.parse(await fs.readFile(path.join(home, 'test-displays.json'), 'utf8'));
  await until(() => pages().filter(p => p.url().includes('scroll-capture.html')).length === displays.length, 'test displays ready');
  await delay(400);
  if (process.platform === 'darwin' && parseInt(os.release(), 10) >= 23) {
    const pid = await fs.readFile(path.join(home, 'test-pid'), 'utf8');
    const sample = pages().find(p => p.url().endsWith('scroll-capture.html?sample=0'));
    await sample.evaluate(() => {
      window.presses = 0;
      document.addEventListener('pointerdown', () => window.presses++, true);
    });
    await screenshotButton().hover();
    await until(() => capturePages().length === displays.length, 'preloaded editors');
    for (const p of capturePages()) {
      await p.waitForLoadState('load');
      const origin = await p.evaluate(() => [screenX, screenY]);
      if (origin[0] === displays[0].bounds.x && origin[1] === displays[0].bounds.y) editor = p;
    }
    assert.ok(editor, 'the primary display has a waiting editor');
    await editor.evaluate(() => {
      const preview = document.getElementById('capture-preview');
      window.opening = {};
      const observer = new MutationObserver(() => {
        if (!preview.hidden) window.opening.mask ??= Date.now();
        if (!preview.hidden && preview.classList.contains('dragging')) {
          window.opening.drag ??= Date.now();
          const { x, y, width, height } = preview.getBoundingClientRect();
          window.opening.bounds = [x, y, width, height];
        }
        if (document.querySelector('.screenshots-background-image')) {
          window.opening.image = Date.now();
          observer.disconnect();
        }
      });
      observer.observe(document.body, { childList: true, attributes: true, subtree: true });
    });
    await screenshotButton().evaluate(btn => {
      btn.addEventListener('click', () => { window.captureClick = Date.now(); }, { once: true, capture: true });
    });
    const helper = nativeDrag && spawn(dragHelper, [pid], { timeout: 6000 });
    if (helper) {
      const [ready] = await once(helper.stdout, 'data', { signal: AbortSignal.timeout(3000) });
      assert.equal(String(ready).trim(), 'ready');
    }
    await screenshotButton().click();
    let initialHit, hit;
    if (helper) {
      const response = once(helper.stdout, 'data', { signal: AbortSignal.timeout(2000) });
      helper.stdin.end('drag\n');
      [initialHit, hit] = String((await response)[0]).trim().split(' ');
    } else {
      await editor.mouse.move(620, 390);
      await editor.mouse.down();
      await editor.mouse.move(100, 64);
      await editor.mouse.up();
    }
    const start = await page.evaluate(() => window.captureClick);
    await editor.locator('.capture-size').waitFor({ timeout: 4000 });
    const opening = await editor.evaluate(() => window.opening);
    const events = await eventsSince(start);
    const visible = events.find(e => e.name === 'show' && e.visible);
    const down = events.find(e => e.name === 'down' && e.visible);
    assert.ok(visible && down && opening.drag < opening.image, JSON.stringify({ opening, events }));
    const underlyingPresses = await sample.evaluate(() => window.presses);
    assert.equal(underlyingPresses, 0);
    if (nativeDrag) assert.equal(hit, down.id.split(':')[1], JSON.stringify({ initialHit, hit, opening, events }));
    assert.deepEqual(opening.bounds, [100, 64, 520, 326]);
    const dpr = displays[0].scaleFactor;
    assert.equal(await editor.locator('.capture-size').innerText(), 520 * dpr + ' × ' + 326 * dpr);
    const clean = await editor.evaluate(() => {
      const img = document.querySelector('.screenshots-background-image');
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(img, 720 * devicePixelRatio, 88 * devicePixelRatio, 1, 1, 0, 0, 1, 1);
      return [...ctx.getImageData(0,0,1,1).data];
    });
    assert.ok(clean.slice(0, 3).every(c => Math.abs(c - 35) < 4), 'the live mask must be absent from the image');
    await editor.keyboard.down('Escape').catch(error => { if (!editor.isClosed()) throw error; });
    await closed();
    mark('scissors click to visible editor, live selection and clean native frame', {
      showMs: visible.at - start, downMs: down.at - start, maskMs: opening.mask - start,
      dragMs: opening.drag - start, imageMs: opening.image - start, clean, nativeDrag, underlyingPresses,
      sameHit: initialHit === hit,
    });
  }
  for (const [index, display] of displays.entries()) {
    const startTime = Date.now();
    await page.keyboard.press(primary + '+Alt+a');
    await until(() => capturePages().length === displays.length, 'one overlay per physical display', 5500);
    for (const candidate of capturePages()) {
      await candidate.locator('.screenshots-background-image').waitFor({ timeout: 5000 });
      const metrics = await candidate.evaluate(async () => {
        const img = document.querySelector('.screenshots-background-image');
        await img.decode();
        const sample = document.createElement('canvas');
        sample.width = sample.height = 1;
        const ctx = sample.getContext('2d');
        ctx.drawImage(img, 720 * devicePixelRatio, 88 * devicePixelRatio, 1, 1, 0, 0, 1, 1);
        return { x: screenX, y: screenY, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
          pixels: [img.naturalWidth, img.naturalHeight], marker: [...ctx.getImageData(0,0,1,1).data] };
      });
      console.log('native sample', metrics);
      const displayIndex = displays.findIndex(d => d.bounds.x === metrics.x && d.bounds.y === metrics.y);
      assert.ok(displayIndex >= 0);
      const d = displays[displayIndex];
      assert.equal(metrics.dpr, d.scaleFactor);
      assert.deepEqual(metrics.pixels, [d.bounds.width * d.scaleFactor, d.bounds.height * d.scaleFactor]);
      assert.deepEqual([metrics.width, metrics.height], [d.bounds.width, d.bounds.height]);
      assert.ok(metrics.marker.slice(0, 3).every(c => Math.abs(c - (35 + 90 * displayIndex)) < 12), 'test window must match the physical display');
      if (displayIndex === index) editor = candidate;
    }
    const latency = Date.now() - startTime;
    const showMs = (await eventsSince(startTime)).filter(e => e.name === 'show' && e.visible).map(e => e.at - startTime);
    assert.equal(showMs.length, displays.length);
    await editor.bringToFront();
    await drag(100, 64, 980, 624);
    await editor.getByRole('button', { name: '复制并添加' }).click({ timeout: 3000 });
    await closed();
    const clip = await fs.readFile(path.join(home, 'clipboard.png'));
    const size = [clip.readUInt32BE(16), clip.readUInt32BE(20)];
    assert.deepEqual(size, [880 * display.scaleFactor, 560 * display.scaleFactor]);
    mark('physical screen ' + index, { display, size, showMs, latency });
  }

  const display = displays[0];
  const ratio = display.scaleFactor;
  const original = pages().find(p => p.url().endsWith('scroll-capture.html?sample=0'));
  await page.keyboard.press(primary + '+Alt+a');
  await until(() => capturePages().length === displays.length, 'screen targets');
  for (const p of capturePages()) {
    await p.locator('.screenshots-background-image').waitFor({ timeout: 5000 });
    if (await p.evaluate(() => screenX) === display.bounds.x && await p.evaluate(() => screenY) === display.bounds.y) editor = p;
  }
  editor.setDefaultTimeout(4500);
  await editor.bringToFront();
  await drag(100, 64, 980, 624);
  await editor.getByRole('button', { name: '长截图' }).click();
  const bar = editor.locator('.scroll-bar output');
  await bar.waitFor();
  const expectHeight = async h => until(async () => {
    const text = await bar.innerText();
    if (/未对齐|变化|失败|请回/.test(text)) throw new Error('Native scroll: ' + text);
    return Number(await bar.getAttribute('data-height')) === h * ratio;
  }, 'native scroll height ' + h, 4500);
  await expectHeight(560);
  for (let i = 1; i <= 4; i++) {
    await original.mouse.move(520, 360);
    await original.mouse.wheel(0, 160);
    await until(() => original.locator('article').evaluate((el, target) => el.scrollTop === target, i * 160), 'wheel', 2500);
    await expectHeight(560 + i * 160);
  }
  await editor.getByTitle('完成拼接').click();
  await editor.locator('.long-capture .screenshots-canvas-panel').waitFor();
  await editor.keyboard.press('Enter');
  await closed();
  const data = await fs.readFile(path.join(home, 'clipboard.png'));
  assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [880 * ratio, 1200 * ratio]);
  const body = await rgb(data);
  let border = 0;
  for (let i = 0; i < body.length; i += 3) {
    if (body[i + 1] - body[i] > 90 && body[i + 1] - body[i + 2] > 25) border++;
  }
  assert.equal(border, 0);
  mark('native scrolling, four CDP wheel events and overlay exclusion', { height: 1200 * ratio });
}

try {
  await launch();
  if (native) await verifyNative();
  else await verify();
  assert.deepEqual(report.errors, []);
  report.passed = true;
} catch (error) {
  console.error('Test artifacts', directory);
  report.passed = false;
  report.failure = error.stack;
  for (const p of native ? [] : [page, editor]) {
    if (p && !p.isClosed()) await screenshot(p, p === page ? 'failed-main.png' : 'failed-editor.png').catch(() => {});
  }
  throw error;
} finally {
  await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser?.close().catch(() => {});
  await target?.close().catch(() => {});
  if (native || report.passed) await fs.rm(directory, { recursive: true, force: true });
}
