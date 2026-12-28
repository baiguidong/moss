import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, button, menuItem, checkLayout, openSession } from './fixtures.mjs';

async function workspacePanel(page) {
  await button(page, '打开会话操作').tap();
  await menuItem(page, '工作区与结果').tap();
  await expect(button(page, '返回会话')).toBeVisible();
}

test('从会话进入工作区，中文文件名与下载字节完整', async ({ mobile: page, host }, info) => {
  const workspace = await mkdtemp(path.join(host.home, '验收 '));
  const name = '带 空格与括号(1)的交付文件.txt';
  const contents = Buffer.from('手机工作区下载\n同名文件按内容校验。\n');
  await writeFile(path.join(workspace, name), contents);
  await openSession(page, workspace);
  await workspacePanel(page);
  await button(page, '打开工作区').tap();
  const link = page.getByRole('link', { name: '下载 ' + name });
  await expect(link).toBeVisible();
  await checkLayout(page, '工作区文件浏览器');
  const [download] = await Promise.all([page.waitForEvent('download'), link.tap()]);
  expect(download.suggestedFilename()).toBe(name);
  const file = info.outputPath('download.txt');
  await download.saveAs(file);
  expect(await readFile(file)).toEqual(contents);
});

test('系统截图可作为图片附件加入会话并写入工作区', async ({ mobile: page, host }) => {
  // Desktop Chromium exposes screen sharing even with an Android device profile.
  await page.addInitScript(() => {
    if (window.MediaDevices) Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { value: undefined });
  });
  const workspace = await mkdtemp(path.join(host.home, '截图 '));
  await openSession(page, workspace);
  const bytes = await page.screenshot();
  await expect(button(page, '添加截图')).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 6500 }), button(page, '添加截图').tap(),
  ]);
  await chooser.setFiles({ name: '手机截图.png', mimeType: 'image/png', buffer: bytes });
  await expect(page.getByText('手机截图.png', { exact: true })).toBeVisible();
  await expect.poll(async () => (await readFile(path.join(workspace, '手机截图.png')).catch(() => Buffer.alloc(0))).toString('base64')).toBe(bytes.toString('base64'));
});

test('工作区应用请求截图时可从系统选择图片并返回 PNG', async ({ mobile: page }) => {
  await page.addInitScript(() => {
    if (window.MediaDevices) Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { value: undefined });
  });
  await page.reload();
  await expect(button(page, '新会话')).toBeVisible();
  await page.evaluate(() => {
    const invoke = window.agentDesktop.ipcInvoke.bind(window.agentDesktop);
    window.agentDesktop.ipcInvoke = (method, payload) => {
      if (method === 'web:interactions-list') return Promise.resolve([{ id: 'capture', kind: 'screen', input: {} }]);
      if (method === 'web:interactions-respond' && payload.id === 'capture') {
        window.selectedScreenshot = payload.result;
        return Promise.resolve(true);
      }
      return invoke(method, payload);
    };
    window.dispatchEvent(new Event('moss:reconnected'));
  });
  const bytes = await page.screenshot({ type: 'jpeg' });
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'), page.getByLabel('选择系统截图').tap(),
  ]);
  await chooser.setFiles({ name: '系统截图.jpg', mimeType: 'image/jpeg', buffer: bytes });
  await expect.poll(() => page.evaluate(() => window.selectedScreenshot?.length)).toBe(1);
  const png = await readFile(await page.evaluate(() => window.selectedScreenshot[0]));
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
});

test('回复朗读把正文交给语音引擎，支持停止及引擎失败反馈', async ({ mobile: page }) => {
  // Deterministic engine events test the UI contract. Acoustic output needs a device.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('mobile-test-no-speech')) {
      Object.defineProperty(window, 'speechSynthesis', { value: undefined });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: undefined });
      return;
    }
    let calls = 0;
    window.speechProbe = { text: '', cancellations: 0 };
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(text) { this.text = text; } } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      cancel() { window.speechProbe.cancellations++; },
      speak(utterance) {
        window.speechProbe.text = utterance.text;
        if (++calls === 2) queueMicrotask(() => utterance.onerror?.({ error: 'synthesis-failed' }));
        else utterance.onstart?.();
      },
    } });
  });
  const reply = '手机朗读验收。';
  await page.route('**/api/session-detail?*', async route => {
    const response = await route.fetch();
    const detail = await response.json();
    detail.history = [
      { type: 'user', uuid: 'mobile-question', prompt: '请朗读回复' },
      { type: 'assistant', uuid: 'mobile-answer', message: { role: 'assistant', content: [{ type: 'text', text: reply }] } },
    ];
    await route.fulfill({ response, json: detail });
  });
  await openSession(page);
  await button(page, '朗读回复').tap();
  expect(await page.evaluate(() => window.speechProbe.text)).toBe(reply);
  const beforeStop = await page.evaluate(() => window.speechProbe.cancellations);
  await button(page, '停止朗读').tap();
  expect(await page.evaluate(() => window.speechProbe.cancellations)).toBe(beforeStop + 1);
  await button(page, '朗读回复').tap();
  await expect(page.getByRole('status').filter({ hasText: '朗读失败' })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('mobile-test-no-speech', '1'));
  await openSession(page);
  await button(page, '朗读回复').tap();
  await expect(page.getByRole('status').filter({ hasText: '当前浏览器不支持朗读' })).toBeVisible();
  // On Android the system engine connects after the page has already mounted.
  await page.evaluate(() => {
    window.speechProbe = { text: '' };
    window.mossAndroidSpeech = {
      cancel() {},
      speak(utterance) { window.speechProbe.text = utterance.text; utterance.onend(); },
    };
    window.dispatchEvent(new Event('moss-android-speech-ready'));
  });
  await button(page, '朗读回复').tap();
  expect(await page.evaluate(() => window.speechProbe.text)).toBe(reply);
  await expect(button(page, '朗读回复')).toBeVisible();
});

test('触摸打开工作区 WAV，实际解码且播放时间前进', async ({ mobile: page, host }) => {
  const workspace = await mkdtemp(path.join(host.home, '音频 '));
  // Two seconds of mono 440 Hz PCM at 8 kHz.
  const wav = Buffer.alloc(44 + 32000);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32000, 40);
  for (let i = 0; i < 16000; i++) wav.writeInt16LE(Math.round(3000 * Math.sin(i * 2 * Math.PI * 440 / 8000)), 44 + i * 2);
  await writeFile(path.join(workspace, '提示音.wav'), wav);
  await openSession(page, workspace);
  await workspacePanel(page);
  await page.getByText('提示音.wav', { exact: true }).tap();
  const audio = page.locator('audio');
  await expect(audio).toBeVisible();
  // Native media controls live in the browser's closed shadow tree.
  const bounds = await audio.boundingBox();
  await audio.tap({ position: { x: Math.min(24, bounds.width / 4), y: bounds.height / 2 } });
  await expect.poll(() => audio.evaluate(element => element.currentTime)).toBeGreaterThan(0.1);
});

test('从手机工作区打开 PDF，加载字体并渲染页面', async ({ mobile: page, host }) => {
  const workspace = await mkdtemp(path.join(host.home, 'PDF '));
  const name = '工作区 PDF #1.pdf';
  const title = 'Mobile PDF preview';
  const content = `BT /F1 24 Tf 18 150 Td (${title}) Tj /F2 24 Tf 0 -30 Td (a) Tj ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 280 180] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f \n'];
  for (const [index, object] of objects.entries()) {
    offsets.push(`${String(pdf.length).padStart(10, '0')} 00000 n \n`);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  pdf += `xref\n0 ${offsets.length}\n${offsets.join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
  await writeFile(path.join(workspace, name), pdf);
  await page.goto(host.origin + '/m/');
  await expect(button(page, '新会话')).toBeVisible();
  await openSession(page, workspace);
  await workspacePanel(page);
  const font = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/FoxitSymbol.pfb'));
  await page.getByText(name, { exact: true }).tap();
  const preview = page.locator('[data-pdf-preview]');
  await expect(preview.locator('[data-pdf-page="1"] canvas[data-painted="true"]')).toBeVisible();
  await expect(preview.locator('.textLayer').getByText(title, { exact: true })).toBeAttached();
  const fontResponse = await font;
  expect(new URL(fontResponse.url()).pathname).toBe('/pdfjs-assets/standard_fonts/FoxitSymbol.pfb');
  expect(fontResponse.ok()).toBe(true);
});

test('附件上传失败可重试，刷新并重新打开会话后草稿和附件仍在', async ({ mobile: page, host }) => {
  const workspace = await mkdtemp(path.join(host.home, '重试 '));
  const session = await openSession(page, workspace);
  const editor = page.getByRole('textbox', { name: '消息内容' });
  const draft = '重新打开后继续编辑。';
  await editor.fill(draft);
  const upload = async () => {
    await button(page, '添加文件').tap();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, '从本机上传').tap()]);
    await chooser.setFiles({ name: '重试附件.txt', mimeType: 'text/plain', buffer: Buffer.from('retry') });
  };
  await page.route('**/api/upload?*', route => route.fulfill({ status: 503, json: { error: '测试上传暂不可用' } }), { times: 1 });
  await upload();
  await expect(page.getByText(/测试上传暂不可用/)).toBeVisible();
  await expect(editor).toHaveValue(draft);
  await upload();
  await expect(page.getByText('重试附件.txt', { exact: true })).toBeVisible();
  expect(await readFile(path.join(workspace, '重试附件.txt'), 'utf8')).toBe('retry');
  const title = await page.evaluate(async id => (await window.agentDesktop.getSession({ sessionId: id })).title, session);
  await button(page, '返回会话列表').tap();
  await page.reload();
  await page.getByRole('button', { name: new RegExp('^' + title) }).tap();
  await expect(editor).toHaveValue(draft);
  await expect(page.getByText('重试附件.txt', { exact: true })).toBeVisible();
});

test('允许屏幕捕获时生成 PNG，取消后可再次截图', async ({ mobile: page }) => {
  // Supply a known frame in place of the operating system's screen chooser.
  // All subsequent capture, encoding, upload and attachment code is production.
  await page.evaluate(() => {
    let first = true;
    Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { configurable: true, value: async () => {
      if (first) { first = false; throw new DOMException('Canceled', 'NotAllowedError'); }
      const canvas = Object.assign(document.createElement('canvas'), { width: 120, height: 80 });
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'blue';
      const stream = canvas.captureStream(10);
      const draw = setInterval(() => {
        ctx.fillRect(0, 0, 120, 80);
        if (stream.getVideoTracks()[0].readyState === 'ended') clearInterval(draw);
      }, 50);
      return stream;
    } });
  });
  await button(page, '新会话').tap();
  const capture = button(page, '截图');
  await capture.tap();
  await expect(capture).toBeEnabled();
  await expect(page.getByText(/^screenshot-.*\.png$/)).toHaveCount(0);
  const [upload] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/upload' && response.request().method() === 'POST'),
    capture.tap(),
  ]);
  expect(upload.ok()).toBe(true);
  const saved = await upload.json();
  await expect(page.getByText(saved.name, { exact: true })).toBeVisible();
  const image = await readFile(saved.path);
  expect(image.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([120, 80]);
});
