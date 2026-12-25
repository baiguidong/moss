import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createServer } from 'node:http'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { launchTestInstance } from '../src/app-testing/instance.mjs'
import { buildConnectorCatalog } from '../../../moss-apps/scripts/build-connector-catalog.mjs'
import { listConnectors } from '../../../moss-apps/scripts/connector-catalog.mjs'

const ui = path.resolve(import.meta.dirname, '..')
const modules = path.resolve(ui, '../../moss-apps/node_modules/.bun')
const version = (await fs.readdir(modules)).filter(name => name.startsWith('playwright@')).sort().pop()
const { chromium } = await import(path.join(modules, version, 'node_modules/playwright/index.mjs'))
const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-catalog-cdp-'))
const live = process.argv.includes('--live')
const output = path.resolve(ui, '../output/connector-catalog-cdp', live ? 'live' : 'local')
const site = path.join(directory, 'site')
const home = path.join(directory, 'profile')
const app = path.join(directory, 'ui')
const requests = []
const server = createServer(async (request, response) => {
  requests.push(request.url)
  try {
    if (!/^\/(index.json|connectors.json|connector-assets\/[a-f0-9]+\.(svg|png|bin))$/.test(request.url)) throw Error()
    response.end(await fs.readFile(path.join(site, request.url)))
  } catch { response.writeHead(404).end() }
})
async function mirror(from, to, exceptions) {
  await fs.mkdir(to, { recursive: true })
  for (const name of await fs.readdir(from)) {
    if (!exceptions.includes(name)) await fs.symlink(path.join(from, name), path.join(to, name))
  }
}
let target, browser, page
const exceptions = []
async function stop() {
  await browser?.close()
  await target?.close()
}
async function start() {
  const id = randomUUID()
  target = await launchTestInstance({ run: { id, directory, home }, executable: path.join(ui, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),
    args: [live ? ui : app], cwd: live ? ui : app, settings: { language: 'chinese', agentMode: 'local' }, prepareEnvironment: false,
    runtimeHome: path.join(directory, 'runtime'), signal: new AbortController().signal, timeoutMs: 60000 })
  browser = await chromium.connectOverCDP(target.endpoint)
  page = browser.contexts().flatMap(context => context.pages()).find(p => p.url().includes(id))
  page.setDefaultTimeout(live ? 45000 : 8000)
  page.on('pageerror', e => exceptions.push(e.message))
  await page.getByRole('button', { name: '插件', exact: true }).first().click()
  await page.getByRole('tab', { name: '连接器', exact: true }).click()
}
async function prepareFixture() {
  await fs.mkdir(site)
  await fs.writeFile(path.join(site, 'index.json'), JSON.stringify({ schemaVersion: 1, catalogId: 'test', displayName: 'Moss', generatedAt: new Date().toISOString(), apps: [] }))
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const sample = listConnectors({ schemaVersion: 1, connectors: [{ id: 'cdp-test', name: 'CDP 服务', category: 'development',
    mcp: { mcpServers: { demo: { type: 'http', url: 'https://example.invalid/mcp' } } } }] })
  await buildConnectorCatalog(site, privateKey, publicKey, [...sample, listConnectors().find(item => item.manifest.id === 'moss.connector.notion')])
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  await mirror(ui, app, ['src', 'resources'])
  await mirror(path.join(ui, 'src'), path.join(app, 'src'), ['main.mjs'])
  await fs.copyFile(path.join(ui, 'src/main.mjs'), path.join(app, 'src/main.mjs'))
  for (const name of ['packages', 'shared', 'src', 'node_modules', 'bin']) await fs.symlink(path.resolve(ui, '..', name), path.join(directory, name))
  await mirror(path.join(ui, 'resources'), path.join(app, 'resources'), ['app-market'])
  const market = path.join(app, 'resources/app-market')
  await fs.cp(path.join(ui, 'resources/app-market'), market, { recursive: true })
  await fs.writeFile(path.join(market, 'catalog.json'), JSON.stringify({ schemaVersion: 1, indexUrl: 'http://127.0.0.1:' + server.address().port + '/index.json' }))
  await fs.writeFile(path.join(market, 'publishers/moss/release-1.pem'), publicKey.export({ type: 'spki', format: 'pem' }))
}
try {
  await fs.mkdir(output, { recursive: true })
  if (!live) await prepareFixture()
  await start()
  await page.locator('[data-app-hub-tab="marketplace"]').click()
  const samples = live ? [['linear-mcp', 'Linear'], ['tencent-map', '腾讯地图'], ['yunke-cli', '云客'],
    ['filesystem', '文件系统'], ['notion', 'Notion']] : [['cdp-test', 'CDP']]
  for (const [id, name] of samples) {
    await page.getByLabel('搜索连接器').fill(name)
    await page.locator('[data-app-market-open="moss.connector.' + id + '"]').click()
    await page.getByRole('button', { name: '启用', exact: true }).click()
    await page.getByRole('button', { name: /安装并授权|确认安装|允许安装/ }).last().click()
    await page.getByText('已启用', { exact: true }).first().waitFor()
    const back = page.getByRole('button', { name: '连接器市场', exact: true })
    await back.waitFor()
    assert.equal(await page.getByText('connectors.json').count(), 0)
    await page.screenshot({ path: path.join(output, live ? id + '.png' : 'enabled.png') })
    console.log('PASS enable', id)
    await back.click()
  }
  await stop()
  await start()
  await page.locator('[data-app-hub-tab="installed"]').click()
  for (const [id] of samples) await page.locator('[data-app-open="moss.connector.' + id + '"]').waitFor()
  const selected = '[data-app-open="moss.connector.' + samples.at(-1)[0] + '"]'
  await page.locator(selected).click()
  await page.screenshot({ path: path.join(output, 'restart.png') })
  await page.getByRole('button', { name: '卸载应用', exact: true }).click()
  await page.getByRole('button', { name: '卸载应用', exact: true }).last().click()
  await page.getByRole('button', { name: '确认卸载', exact: true }).click()
  await page.locator('[data-app-hub-tab="installed"]').waitFor()
  assert.equal(await page.locator(selected).count(), 0)
  if (live) {
    await page.getByRole('tab', { name: '应用', exact: true }).click()
    await page.locator('[data-app-hub-tab="marketplace"]').click()
    await page.getByLabel('搜索应用').fill('知识库')
    await page.locator('[data-app-market-open="moss.library"]').click()
    await page.getByRole('button', { name: '安装', exact: true }).click()
    await page.getByRole('button', { name: /安装并授权|确认安装|允许安装/ }).last().click()
    await page.locator('[data-app-open="moss.library"]').waitFor()
    await page.screenshot({ path: path.join(output, 'app.png') })
    console.log('PASS ordinary ZIP installation')
  }
  if (!live) assert.ok(requests.includes('/connectors.json'))
  assert.ok(!requests.some(url => /\.(bin|zip)$/.test(url)))
  assert.deepEqual(exceptions, [])
  console.log('PASS catalog, search, enable, restart, remove', requests)
} catch (error) {
  console.log(directory, requests, exceptions, await page?.locator('body').innerText().catch(() => ''))
  if (!page) console.log((await fs.readFile(path.join(directory, 'instance.log'), 'utf8').catch(() => '')).slice(-900))
  throw error
} finally {
  await stop()
  if (server.listening) server.close()
  await fs.rm(directory, { recursive: true, force: true })
}
