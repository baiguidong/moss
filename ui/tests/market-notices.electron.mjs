// Run after build:renderer and build:hostd with electron tests/market-notices.electron.mjs.
import { app, dialog, Notification } from 'electron'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { writePackageChecksums } from '../../packages/app-runtime/src/index.mjs'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-market-desktop-'))
process.env.MOSS_HOME = process.env.MOSS_CONFIG_DIR = path.join(root, 'home')
process.env.MOSS_RUNTIME_HOME = path.join(root, 'runtimes')
process.env.MOSS_OPEN_DEVTOOLS = 'false'
app.setAppPath(fileURLToPath(new URL('..', import.meta.url)))
app.setPath('userData', path.join(root, 'electron'))
app.on('window-all-closed', () => {})
let win
app.on('browser-window-created', (_, window) => {
  win ??= window
  window.show = window.showInactive = () => {}
  window.isFocused = () => true
})
Notification.isSupported = () => false
dialog.showErrorBox = (title, message) => console.error(title, message)
dialog.showMessageBox = async () => ({ response: 0 })
let apps = []
const server = createServer((req, res) => {
  const detail = apps.find(item => req.url.startsWith('/' + item.id + '.json'))
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(detail ? { ...detail, schemaVersion: 1, versions: [detail.latest] }
    : { schemaVersion: 1, catalogId: 'demo', displayName: '测试市场', generatedAt: new Date().toISOString(), apps }))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
process.env.MOSS_APP_MARKET_INDEX_URL = 'http://127.0.0.1:' + server.address().port + '/index.json'
const execute = code => win.webContents.executeJavaScript(code)
async function wait(code, attempts = 180) {
  for (let i = 0; i < attempts; i++) {
    if (win && await execute(code)) return
    await delay(100)
  }
  throw new Error(code + ' timed out ' + (win ? await execute('document.body.innerText.slice(-500)') : 'no window'))
}
const refresh = 'window.agentDesktop.appMarketplace.list({forceRefresh:true})'
const notices = 'window.agentDesktop.appMarketplace.notices()'
const fixture = path.join(process.env.MOSS_HOME, 'apps', 'demo.installed')
const versionDir = path.join(fixture, 'versions', '0.9.0')
await fs.mkdir(path.join(versionDir, 'dist'), { recursive: true })
await fs.writeFile(path.join(versionDir, 'app.moss.json'), JSON.stringify({
  schemaVersion: 2, id: 'demo.installed', displayName: '更新测试', version: '0.9.0', hostApi: '^3.4.0',
  navigation: { location: 'more', viewId: 'home' }, permissions: [], ui: { entry: 'dist/index.html' },
  contributes: { views: [{ id: 'home', title: 'Home', route: '#/' }] },
}))
await fs.writeFile(path.join(versionDir, 'dist', 'index.html'), '<h1>Demo</h1>')
await writePackageChecksums(versionDir)
await fs.writeFile(path.join(fixture, 'current.json'), '{"version":"0.9.0"}')
await fs.writeFile(path.join(process.env.MOSS_HOME, 'app-registry.json'), JSON.stringify({
  version: 2, apps: [{ id: 'demo.installed', currentVersion: '0.9.0', displayName: '更新测试' }],
}))
await fs.mkdir(path.join(process.env.MOSS_HOME, 'app-market'), { recursive: true })
await fs.writeFile(path.join(process.env.MOSS_HOME, 'app-market', 'catalog-v1.json'), JSON.stringify({
  schemaVersion: 3, indexUrl: process.env.MOSS_APP_MARKET_INDEX_URL, fetchedAt: Date.now(), details: {},
  index: { schemaVersion: 1, catalogId: 'demo', displayName: '测试市场', generatedAt: new Date().toISOString(), apps: [] },
}))
await import('../src/main.mjs')
async function run() {
  await wait('!!window.agentDesktop?.appMarketplace && !!document.querySelector(\'[title="待处理与消息中心"]\')')
  apps = ['demo.notes', 'demo.calendar'].map((id, i) => ({
    id, displayName: i ? '日历测试' : '笔记测试', summary: '测试一条应用上新',
    detailUrl: '/' + id + '.json', latestVersion: '1.0.0',
    latest: { version: '1.0.0', hostApi: '*', platforms: [process.platform + '-' + process.arch],
      permissions: [], releaseNotes: '市场跳转验证成功', artifact: { fileName: 'demo.zip', size: 1, sha256: '0'.repeat(64), downloadUrl: '/demo.zip' } },
  }))
  // Stay on the home screen until hostd dispatches its startup check.
  await wait('!!document.querySelector(\'[aria-label="应用市场提醒"]\')', 500)
  const state = await execute(notices)
  assert.equal(state.notices.length, 2)
  await execute('document.querySelector(\'[title="待处理与消息中心"]\').click()')
  await wait('document.querySelectorAll("[data-pending-work-item]").length >= 2')
  await execute('document.querySelector(\'[aria-label="忽略 · 日历测试"]\').click()')
  await wait('document.querySelectorAll("[data-pending-work-item]").length === 1')
  await execute('document.querySelector("[data-pending-work-item] button").click()')
  await wait('document.body.innerText.includes("市场跳转验证成功")')
  await wait(notices + '.then(state => state.notices.length === 0)')
  await execute(refresh)
  assert.equal((await execute(notices)).notices.length, 0)
  const installed = { ...apps[0], id: 'demo.installed', displayName: '更新测试', detailUrl: '/demo.installed.json' }
  apps.push(installed)
  await execute(refresh)
  const update = await execute(notices)
  assert.equal(update.notices[0]?.kind, 'update')
  await wait('document.querySelector(\'[aria-label="应用市场提醒"]\')?.innerText.includes("更新测试")')
  await execute('document.querySelector(\'[aria-label="应用市场提醒"] button:not([aria-label])\').click()')
  await wait('document.querySelector("header h1")?.innerText === "更新测试" && document.body.innerText.includes("市场跳转验证成功")')
  assert.equal((await execute(notices)).notices.length, 1)
  await execute('document.querySelector(\'[aria-label="市场详情导航"] button\').click()')
  await execute('document.querySelector(\'[title="待处理与消息中心"]\').click()')
  await wait('!!document.querySelector(\'[aria-label="忽略此版本 · 更新测试"]\')')
  await execute('document.querySelector(\'[aria-label="忽略此版本 · 更新测试"]\').click()')
  await wait(notices + '.then(state => state.notices.length === 0)')
  await execute(refresh)
  assert.equal((await execute(notices)).notices.length, 0)
  installed.latestVersion = '1.1.0'
  installed.latest = { ...installed.latest, version: '1.1.0' }
  await execute(refresh)
  assert.equal((await execute(notices)).notices[0]?.targetVersion, '1.1.0')
  console.log('Verified prompt, pending items, ignore, direct details and refresh')
}
void run().then(() => 0, error => { console.error(error); return 1 }).then(async exit => {
  server.close()
  await fs.rm(root, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  app.exit(exit)
})
