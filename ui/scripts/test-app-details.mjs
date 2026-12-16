import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const ui = fileURLToPath(new URL('..', import.meta.url));
const apps = process.env.MOSS_APPS_ROOT || path.resolve(ui, '../../moss-apps');
const output = path.resolve(ui, '../output/app-details');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-app-details-ui-'));
process.env.MOSS_HOME = process.env.MOSS_CONFIG_DIR = path.join(temp, 'host');
const modulePath = process.env.PLAYWRIGHT_MODULE || path.join(apps, 'node_modules/.bun', (await fs.readdir(path.join(apps, 'node_modules/.bun'))).filter(name => name.startsWith('playwright@')).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0], 'node_modules/playwright/index.mjs');
const { chromium } = await import(pathToFileURL(modulePath));
const { AppRuntimeHost } = await import('../../packages/app-runtime/src/host/index.mjs');
const { installAppArchive } = await import('../src/apps/app-runtime.mjs');
const { registerAppRuntimeIpc } = await import('../src/apps/app-runtime-ipc.mjs');
const { resolveAppSkills } = await import('../src/apps/app-skills.mjs');
let host, server, browser;
let mixed = false, mixedInspections = 0;
const mixedService = { appId: 'moss.visualize', instanceId: 'fixture-data', name: 'demo-data', runtimeName: 'demo-data', revision: 'fixture-v1', status: 'unchecked', catalogSource: 'cache', tools: [
  { name: 'demo_query', description: '查询演示数据', disabled: false },
] };
const errors = [], checks = [];
const mark = message => { checks.push(message); console.log('PASS', message); };
try {
  host = new AppRuntimeHost({ rootDir: process.env.MOSS_HOME, requireTrustedPublisher: false, nodeExecutable: process.execPath }); await host.initialize();
  const manifest = JSON.parse(await fs.readFile(path.join(apps, 'apps/visualize/app.moss.json'), 'utf8'));
  await installAppArchive(host, path.join(apps, 'artifacts/moss.visualize', manifest.version, `moss.visualize-${manifest.version}.zip`));
  const handlers = new Map();
  registerAppRuntimeIpc({ ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, getRuntime: () => host });
  server = await createServer({ root: ui, configFile: path.join(ui, 'vite.config.ts'), cacheDir: path.join(temp, 'vite'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false }, logLevel: 'error' }); await server.listen();
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });
  const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.exposeFunction('detailsRpc', async (method, input) => {
    if (method === 'app:inspect-mcp-tools') { mixedInspections++; mixedService.status = 'connected'; mixedService.tools.push({ name: 'demo_schema', description: '查看数据结构', disabled: false }); return mixedService; }
    if (method !== 'catalog') return handlers.get(method)?.({}, input);
    const state = await host.getApp('moss.visualize'), m = state.manifest;
    const icon = await fs.readFile(path.join((await host.getActivePackage(m.id)).root, m.icon), 'utf8');
    return { ...m, name: m.id, title: m.displayName, icon: `data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}`, currentVersion: m.version,
      hasUi: !!m.ui, hasBackend: !!m.backend, builtin: true, enabled: state.installation.enabled, grants: state.installation.grants,
      declaredSkills: m.contributes.skills, agentTools: m.contributes.tools, instances: state.instances, toolScope: state.toolScope, toolLoading: state.toolLoading,
      ...(mixed ? { mcpServices: [mixedService] } : {}),
      runtimeStatus: { state: state.instances[0]?.status?.state || 'stopped' } };
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/app-details.html`);
  await page.getByRole('button', { name: '打开 可视化', exact: true }).click();
  await page.locator('[data-app-details="moss.visualize"]').waitFor();
  assert.deepEqual(await page.locator('[data-app-details-section]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-app-details-section'))), ['基本信息', '应用设置', '技能', '工具', '资源与展示能力']);
  assert.equal(await page.getByRole('combobox', { name: '工具使用范围' }).inputValue(), 'global-always');
  assert.equal((await resolveAppSkills(host, [])).skills.length, 1);
  const originalSize = page.viewportSize();
  await fs.mkdir(output, { recursive: true });
  for (const width of [280, 320, 390, 480, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const actions = page.locator('[data-app-details] header');
    const strip = actions.getByRole('group', { name: '应用操作' });
    await strip.evaluate(node => { node.scrollLeft = 0; });
    const management = actions.getByRole('group', { name: '应用管理' });
    assert.deepEqual(await management.getByRole('button').evaluateAll(items => items.map(b => b.getAttribute('aria-label'))), ['后台服务', '版本历史', '更新应用', '卸载应用']);
    if (width === 1440) await actions.screenshot({ animations: 'disabled', path: path.join(output, 'management-wide.png') });
    if (width === 390) await actions.screenshot({ animations: 'disabled', path: path.join(output, 'management-narrow.png') });
    const layout = await actions.evaluate(header => {
      const title = header.querySelector('h1').getBoundingClientRect();
      const buttons = [...header.querySelectorAll('button')].map(button => button.getBoundingClientRect());
      return {
        fit: buttons.every((b, i) => Math.abs(b.top + b.height / 2 - title.top - title.height / 2) < 1 &&
          b.left >= title.right && (!i || buttons[i - 1].right <= b.left)),
        overflow: header.scrollWidth > header.clientWidth,
        labels: header.querySelectorAll('[data-action-label]').length,
      };
    });
    assert.ok(layout.fit && !layout.overflow, 'Header misaligned at ' + width);
    assert.equal(layout.labels, 0);
    const uninstall = management.getByRole('button', { name: '卸载应用' });
    await uninstall.scrollIntoViewIfNeeded();
    assert.ok(await uninstall.evaluate(button => {
      const strip = button.closest('[aria-label="应用操作"]').getBoundingClientRect();
      const b = button.getBoundingClientRect();
      return b.left >= strip.left - 1 && b.right <= strip.right + 1;
    }));
  }
  const header = page.locator('[data-app-details] header');
  const power = header.getByRole('switch', { name: '启用应用' });
  assert.ok(await power.isChecked());
  assert.equal(await header.locator('button').first().getAttribute('role'), 'switch');
  await power.hover();
  await page.getByRole('tooltip', { name: '停用应用' }).waitFor({ timeout: 3000 });
  await page.mouse.move(0, 0);
  for (const name of ['在会话中使用', '后台服务', '版本历史', '更新应用', '卸载应用']) {
    await header.getByRole('button', { name, exact: true }).hover();
    await page.getByRole('tooltip', { name, exact: true }).waitFor({ timeout: 3000 });
    await page.mouse.move(0, 0);
  }
  await page.setViewportSize(originalSize);
  const nativeCount = manifest.contributes.tools.length;
  assert.ok(nativeCount > 0);
  assert.equal((await host.listContributions({ kinds: ['tools'], selectedAppIds: [] })).tools.length, nativeCount);
  assert.equal((await host.getApp('moss.visualize')).instances[0].status?.state, 'stopped');
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'overview-light.png') });
  mark('Common opens the information page; installed ZIP supplies examples; global skill and declared tools available without selection; backend stays stopped');
  await page.getByRole('region', { name: '工具', exact: true }).scrollIntoViewIfNeeded();
  const toolList = page.getByRole('region', { name: '工具', exact: true });
  assert.equal(await toolList.locator('[data-app-tool]').count(), nativeCount);
  const toolName = await toolList.locator('[data-app-tool]').evaluateAll(nodes => nodes.map(node => node.dataset.appTool).sort((a, b) => b.length - a.length)[0]);
  await toolList.getByRole('textbox', { name: '搜索工具' }).fill(toolName);
  assert.equal(await toolList.locator('[data-app-tool]').count(), 1);
  await toolList.getByRole('textbox', { name: '搜索工具' }).fill('');
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'tools-light.png') });
  await page.getByRole('region', { name: '资源与展示能力', exact: true }).getByText('可视化作品', { exact: true }).waitFor();
  await page.getByRole('region', { name: '资源与展示能力', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'resources-light.png') });
  assert.equal((await host.getApp('moss.visualize')).instances[0].status?.state, 'stopped');
  mark('Native visualization tools use the shared searchable list and opening it keeps the backend stopped');

  const skillSection = page.getByRole('region', { name: '技能', exact: true });
  const skillButton = skillSection.getByRole('button', { name: '可视化创作', exact: false });
  await skillButton.hover();
  await skillSection.screenshot({ animations: 'disabled', path: path.join(output, 'skill-row-light.png') });
  await page.evaluate(() => { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark'; });
  await skillSection.screenshot({ animations: 'disabled', path: path.join(output, 'skill-row-dark.png') });
  await page.evaluate(() => { document.documentElement.classList.remove('dark'); document.documentElement.dataset.theme = 'light'; });
  await skillButton.focus();
  await page.keyboard.press('Enter');
  await page.locator('aside pre').waitFor();
  assert.match(await page.locator('aside pre').innerText(), /moss-visualize/);
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'skill-light.png') });
  await page.evaluate(() => { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark'; });
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'skill-dark.png') });
  await page.getByRole('button', { name: '关闭技能说明' }).click();
  await page.getByRole('button', { name: '后退', exact: true }).click();
  await page.getByRole('button', { name: '打开 可视化', exact: true }).waitFor();
  await page.getByRole('button', { name: '前进', exact: true }).click();
  await page.locator('[data-app-details]').waitFor();
  await page.getByRole('button', { name: 'Apps', exact: true }).click();
  await page.locator('[data-app-open="moss.visualize"]').click();
  await page.locator('[data-app-details]').waitFor();
  mark('Apps Open and Common share the same view; back/forward work; declared SKILL.md opens in the side panel');
  await page.getByRole('combobox', { name: '工具使用范围' }).selectOption('session');
  await page.getByText('进入会话时会自动选择此 App。可在下方切换为全局按需或全局常驻。', { exact: true }).waitFor();
  assert.equal((await resolveAppSkills(host, [])).skills.length, 0);
  assert.equal((await host.listContributions({ kinds: ['tools'], selectedAppIds: [] })).tools.length, 0);
  await page.getByRole('combobox', { name: '工具使用范围' }).selectOption('global-demand');
  await page.getByText('全局按需，模型需要时查找并加载工具。无需手动选择 App。', { exact: true }).waitFor();
  assert.ok((await host.listContributions({ kinds: ['tools'], selectedAppIds: [] })).tools.every(tool => tool.toolLoading === 'on-demand'));
  await page.getByRole('combobox', { name: '工具使用范围' }).selectOption('global-always');
  await page.getByText('全局常驻，工具直接可用。无需选择 App，在主会话描述需求即可。', { exact: true }).waitFor();
  assert.ok((await host.listContributions({ kinds: ['tools'], selectedAppIds: [] })).tools.every(tool => tool.toolLoading === 'always'));
  assert.equal((await resolveAppSkills(host, [])).skills.length, 1);
  await power.click();
  await page.getByText('启用后即可在主会话使用。', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: '在会话中使用', exact: true }).count(), 0);
  assert.equal((await resolveAppSkills(host, [])).skills.length, 0);
  await page.getByRole('button', { name: 'Apps', exact: true }).click();
  await page.locator('[data-app-open="moss.visualize"]').click();
  assert.equal(await power.isChecked(), false);
  await header.screenshot({ animations: 'disabled', path: path.join(output, 'management-disabled.png') });
  await power.click();
  await page.getByText('全局常驻，工具直接可用。无需选择 App，在主会话描述需求即可。', { exact: true }).waitFor();
  mark('Scope changes affect real tool/skill discovery; disabled App remains openable and can be re-enabled');
  assert.equal(await page.getByRole('button', { name: '应用设置', exact: true }).count(), 0);
  await page.getByRole('region', { name: '应用设置', exact: true }).waitFor();
  assert.equal(await page.getByText('运行管理', { exact: true }).count(), 0);
  assert.equal(await page.getByRole('region', { name: '工具', exact: true }).isVisible(), true);
  const permission = page.getByRole('switch', { name: '选择本机文件' });
  await permission.click();
  await page.waitForFunction(() => !document.querySelector('[aria-label="选择本机文件"]').checked);
  assert.equal((await host.getApp('moss.visualize')).installation.grants.includes('local-files:pick'), false);
  await permission.click();
  await page.waitForFunction(() => document.querySelector('[aria-label="选择本机文件"]').checked);
  assert.equal((await host.getApp('moss.visualize')).installation.grants.includes('local-files:pick'), true);
  await page.getByRole('region', { name: '基本信息' }).scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'settings-and-info.png') });
  await page.setViewportSize({ width: 430, height: 850 });
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'overview-narrow.png') });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.getByRole('region', { name: '工具', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'tools-narrow.png') });
  await page.getByRole('region', { name: '资源与展示能力', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'resources-narrow.png') });
  await page.getByRole('button', { name: '可视化创作', exact: false }).click();
  await page.locator('aside pre').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.getByRole('button', { name: '关闭技能说明' }).click();
  await page.getByRole('region', { name: '使用示例' }).getByRole('button').first().click();
  const draft = await page.getByRole('textbox', { name: '主会话输入', exact: true }).inputValue();
  assert.equal(draft, `保留原有草稿\n\n${manifest.overview.examples[0]}`);
  assert.ok(!draft.includes('moss-visualize://'));
  assert.deepEqual(errors, []);
  mark('Settings and tools show by default with matching information rows; grants persist; no gear or runtime controls; light/dark/narrow layouts fit; examples preserve draft');
  mixed = true;
  await page.setViewportSize({ width: 1360, height: 1000 });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/app-details.html`);
  await page.getByRole('button', { name: '打开 可视化', exact: true }).click();
  await page.locator('[data-app-details]').waitFor();
  assert.deepEqual(await page.locator('[data-app-details-section]').evaluateAll(nodes => nodes.map(node => node.dataset.appDetailsSection)), ['基本信息', '应用设置', '技能', 'MCP 服务', '工具', '资源与展示能力']);
  assert.equal(mixedInspections, 0);
  const mcpServices = page.getByRole('region', { name: 'MCP 服务', exact: true });
  assert.equal(await mcpServices.locator('[data-app-tool]').count(), 0);
  assert.equal(await page.locator('[data-app-tool]').count(), nativeCount + 1);
  await mcpServices.getByRole('button', { name: /demo-data/ }).click();
  await page.getByRole('button', { name: '检查 demo-data 服务' }).click();
  await page.locator('[data-app-tool="demo_schema"]').waitFor();
  await page.locator('aside').getByRole('button', { name: /^关闭/ }).click();
  assert.equal(mixedInspections, 1);
  assert.equal(await page.locator('[data-app-tool]').count(), nativeCount + 2);
  await page.getByRole('textbox', { name: '搜索工具' }).fill('demo-data');
  assert.equal(await page.locator('[data-app-tool]').count(), 2);
  await page.getByRole('textbox', { name: '搜索工具' }).fill('');
  await page.getByRole('region', { name: '技能', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'mixed-modules-light.png') });
  await power.click();
  await header.getByRole('switch', { name: '启用应用', checked: false }).waitFor();
  assert.equal(await page.getByRole('button', { name: '检查 demo-data 服务' }).count(), 0);
  assert.equal(await page.locator('[data-app-tool]').count(), nativeCount + 2);
  mark('Mixed fixture shows all six modules, native/MCP sources and search; only explicit inspection loads tools; disabling preserves information');

  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/tool-sources.html`);
  for (const label of ['可视化 · App', '浏览器 · MCP', '来源未记录']) {
    await page.getByLabel(`来源：${label}`, { exact: true }).waitFor();
  }
  assert.equal(await page.getByLabel('来源：Moss 内置', { exact: true }).count(), 0);
  await page.setViewportSize({ width: 960, height: 620 });
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'tool-sources.png') });
  await page.getByRole('button', { name: '切换展示' }).click();
  await page.setViewportSize({ width: 390, height: 740 });
  await page.evaluate(() => { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark'; });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.getByLabel('来源：可视化 · App', { exact: true }).waitFor();
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'tool-sources-narrow.png') });
  assert.deepEqual(errors, []);
  mark('Conversation tool cards and compact rows show App and MCP sources and omit builtin labels; legacy records are explicitly unknown; 390px layout fits');
  await fs.writeFile(path.join(output, 'validation.json'), JSON.stringify({ checks, errors }, null, 2));
} catch (error) { console.error(error.stack); throw error; } finally { await browser?.close(); await server?.close(); await host?.shutdown(); await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
