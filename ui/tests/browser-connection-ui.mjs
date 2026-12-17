import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const pinned = JSON.parse(await readFile(new URL('../../packages/app-sdk/src/builtin-apps.json', import.meta.url), 'utf8')).versions['moss.browser-use'];
const schema = JSON.parse(await readFile(new URL('../../../moss-apps/apps/browser-use/schemas/connection.json', import.meta.url)));
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), cacheDir: 'node_modules/.connection-vite', server: { port: 5325, strictPort: false, hmr: false }, plugins: [{
  name: 'connection-test', configureServer(vite) {
    vite.middlewares.use('/connection-test', async (_, res) => {
      res.setHeader('content-type', 'text/html;charset=utf-8');
      res.end(await vite.transformIndexHtml('/connection-test.html', `<html><head></head><body><div id="root" style="display:flex;height:100vh;flex-direction:column"></div><script type="module">
        import React from 'react';
        import { createRoot } from 'react-dom/client';
        import { BrowserConnectionEntry, BrowserConnectionSettings } from '/src/renderer-react/components/browser-connection-settings.tsx';
        import '/src/renderer-react/globals.css';
        const app = { id: 'moss.browser-use', currentVersion: ${JSON.stringify(pinned)} };
        window.commits = 0;
        window.saves = 0;
        window.agentDesktop = { appSettingsForm: async ({ operation, values }) => {
          if (location.search === '?error') throw new Error("Error invoking remote method 'app:settings-form': Error: 连接配置读取失败");
          if (operation === 'read') return { schema: ${JSON.stringify(schema)}, values: { mode: 'embedded' } };
          if (values.action === 'start') window.candidate = values.input;
          if (values.action === 'status' && window.hold) await new Promise(resolve => { window.release = resolve; });
          if (values.action === 'commit') {
            window.commits++;
            if (window.saveError) throw new Error('保存失败');
            window.mode = window.candidate.mode;
          }
          return { values: { info: { embedded: true, verified: true, total: 192946713 }, start: { id: crypto.randomUUID() },
            status: window.success ? { expires: Date.now()+60000, stage: '验证通过' } : { error: '授权被拒绝' },
            export: { exported: true }, commit: { saved: true } }[values.action] };
        }};
        createRoot(document.getElementById('root')).render(React.createElement(location.search ? BrowserConnectionEntry : BrowserConnectionSettings, {
          app, onBusyChange: busy => { window.busy = busy; }, onClose: () => { window.closedPanel = true; }, onSaved: () => { window.saves++; }
        }));
      </script></body></html>`));
    });
  },
}] });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 375, height: 760 } });
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => console.error(e.message));
  await page.goto(server.resolvedUrls.local[0] + 'connection-test?error');
  await page.getByText('连接配置读取失败', { exact: true }).waitFor();
  await page.goto(server.resolvedUrls.local[0] + 'connection-test?entry');
  await page.getByRole('status').filter({ hasText: /正在使用 Moss 内置浏览器.*验证通过/ }).waitFor();
  await page.goto(server.resolvedUrls.local[0] + 'connection-test');
  const click = name => page.getByText(name, { exact: true }).click();
  await page.getByRole('status').filter({ hasText: /验证通过.*Moss 内置浏览器，正在使用/ }).waitFor();
  await click('日常 Chrome');
  const commit = page.getByRole('button', { name: '切换到日常 Chrome' });
  assert.ok(await commit.isEnabled());
  assert.equal(await page.getByRole('button', { name: '验证连接' }).count(), 0);
  await click('下载离线扩展');
  await page.getByText('下载备用 ZIP').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
  await commit.click();
  await page.getByText('授权被拒绝').waitFor();
  assert.equal(await page.evaluate(() => window.commits), 0);
  await page.evaluate(() => { window.success = true; window.hold = true; });
  await commit.click();
  await page.waitForFunction(() => !!window.release);
  await click('取消切换');
  await page.evaluate(() => { window.hold = false; window.release(); });
  await commit.waitFor();
  assert.equal(await page.evaluate(() => window.commits), 0);
  await page.evaluate(() => { window.saveError = true; });
  await commit.click();
  await page.getByRole('alert').filter({ hasText: '保存失败' }).waitFor();
  assert.equal(await page.evaluate(() => window.saves), 0);
  await page.evaluate(() => { window.saveError = false; });
  await click('高级设置');
  await page.getByLabel('Chrome 用户配置', { exact: false }).first().fill('Default');
  await commit.click();
  await page.waitForFunction(() => window.closedPanel && !window.busy);
  assert.deepEqual(await page.evaluate(() => [window.mode, window.saves, window.commits]), ['extension', 1, 2]);
  await page.reload();
  await page.evaluate(() => { window.success = true; });
  await click('验证连接');
  await page.waitForFunction(() => window.busy === false);
  assert.equal(await page.evaluate(() => window.commits), 0);
  await click('独立浏览器');
  await click('下载并切换到独立浏览器');
  await page.waitForFunction(() => window.closedPanel && !window.busy);
  assert.deepEqual(await page.evaluate(() => [window.mode, window.saves, window.commits]), ['managed', 1, 1]);
  console.log('PASS browser switch UI');
} finally { await browser?.close(); await server.close(); }
