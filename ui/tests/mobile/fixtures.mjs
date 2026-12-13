import { test as base, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const uiRoot = fileURLToPath(new URL('../../', import.meta.url));

export const test = base.extend({
  host: [async ({}, use) => {
    const home = await mkdtemp(path.join(os.tmpdir(), 'moss-mobile-'));
    const token = randomUUID();
    const args = process.platform === 'linux' ? ['--disable-gpu', '--ozone-platform=headless'] : [];
    const child = spawn(createRequire(import.meta.url)('electron'), [...args, uiRoot], {
      cwd: uiRoot,
      env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DISPLAY: process.env.DISPLAY, XAUTHORITY: process.env.XAUTHORITY,
        HOME: home, USERPROFILE: home, MOSS_HOME: home, MOSS_CONFIG_DIR: home,
        MOSS_WEB_MODE: '1', MOSS_WEB_HOST: '127.0.0.1', MOSS_WEB_PORT: '0', MOSS_WEB_TOKEN: token,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const closed = new Promise(resolve => child.once('close', resolve));
    let log = '';
    child.stderr.on('data', data => { log = (log + data).slice(-6000); });
    const lines = createInterface({ input: child.stdout });
    let timer;
    try {
      const origin = await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error('Web Host startup timed out. ' + log)), 30_000);
        child.once('error', reject);
        closed.then(code => reject(Error('Web Host exited (' + code + '). ' + log)));
        lines.on('line', line => {
          log = (log + '\n' + line).slice(-6000);
          const ready = line.match(/\[moss-web\] Ready on (127\.0\.0\.1:\d+)/);
          if (ready) resolve('http://' + ready[1]);
        });
      });
      clearTimeout(timer);
      await use({ origin, token, home });
    } finally {
      clearTimeout(timer);
      child.kill('SIGTERM');
      const kill = setTimeout(() => child.kill('SIGKILL'), 5000);
      await closed;
      clearTimeout(kill);
      await rm(home, { recursive: true, force: true });
    }
  }, { scope: 'worker' }],
  mobile: async ({ page, host }, use) => {
    const response = await page.request.post(host.origin + '/api/login', {
      headers: { Origin: host.origin }, data: { token: host.token, mobile: true },
    });
    expect(response.ok()).toBe(true);
    await page.goto(host.origin + '/m');
    await expect(button(page, '新会话')).toBeVisible();
    await use(page);
  },
  pageErrors: [async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await use();
    expect(errors, 'uncaught page errors').toEqual([]);
  }, { auto: true }],
});
export { expect };
export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const menuItem = (page, name) => page.getByRole('menuitem', { name, exact: true });

export async function openSession(page, workspace) {
  const title = '手机验收 ' + randomUUID().slice(0, 8);
  const id = await page.evaluate(async ({ title, workspace }) => {
    const created = await window.agentDesktop.createSession({ title, workspace, agentMode: 'local' });
    return created.summary.id;
  }, { title, workspace });
  await page.reload();
  await page.getByRole('region', { name: '会话列表' }).getByRole('button', { name: new RegExp('^' + title) }).tap();
  await expect(button(page, '打开会话操作')).toBeVisible();
  return id;
}

// Compare with the configured device width. An overflowing mobile layout can
// enlarge innerWidth, making scrollWidth <= innerWidth a false pass.
export async function checkLayout(page, label) {
  const width = page.viewportSize().width;
  const measured = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
  expect.soft(measured, label + ' page width').toBeLessThanOrEqual(width + 1);
  // A shell with overflow:hidden can pass the document-width check while its
  // action buttons are clipped. Respect intentional horizontal scroll regions.
  const clipped = await page.evaluate(() => {
    const issues = [];
    for (const el of document.querySelectorAll('button, input:not([type=hidden]), select, [role=tab], a[href]')) {
      const box = el.getBoundingClientRect();
      if (box.width < 4 || box.height < 4 || el.closest('[inert], [aria-hidden=true]') || getComputedStyle(el).visibility !== 'visible') continue;
      let left = box.left, right = box.right;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const overflow = getComputedStyle(parent).overflowX;
        if (['scroll', 'auto'].includes(overflow) && parent.scrollWidth > parent.clientWidth + 1) break;
        if (!['hidden', 'clip'].includes(overflow)) continue;
        const bounds = parent.getBoundingClientRect();
        left = Math.max(left, bounds.left);
        right = Math.min(right, bounds.right);
        if (right - left < Math.min(box.width * 0.5, 24)) {
          issues.push(el.getAttribute('aria-label') || el.textContent.trim().slice(0, 40) || el.title || el.tagName);
          break;
        }
      }
    }
    return [...new Set(issues)];
  });
  expect.soft(clipped, label + ' horizontally clipped controls').toEqual([]);
  if (process.env.MOSS_MOBILE_SCREENSHOTS === '1') {
    await test.info().attach(label, { body: await page.screenshot(), contentType: 'image/png' });
  }
}
export async function checkTarget(locator) {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator).toBeInViewport({ ratio: 0.95 });
  await locator.tap({ trial: true });
}
