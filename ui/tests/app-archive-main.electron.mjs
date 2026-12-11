// Opt-in acceptance for a real archive through the complete Desktop Main.
// File selection and the install review use deterministic test input.
import { app, ipcMain, dialog } from 'electron'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const archive = process.env.MOSS_APP_INSTALL_ARCHIVE
assert.ok(archive && path.isAbsolute(archive), 'Set MOSS_APP_INSTALL_ARCHIVE to an absolute App ZIP path')
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-archive-main-'))
process.env.MOSS_HOME = root
process.env.MOSS_CONFIG_DIR = root
process.env.MOSS_OPEN_DEVTOOLS = 'false'
app.setAppPath(fileURLToPath(new URL('..', import.meta.url)))
app.setPath('userData', path.join(root, 'electron'))
app.on('window-all-closed', () => {})
const handlers = new Map(), handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (name, callback) => { handlers.set(name, callback); return handle(name, callback) }
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [archive] })
let mainWindow
const ready = new Promise(resolve => app.on('browser-window-created', (_event, window) => {
  window.show = () => {}; window.showInactive = () => {}
  if (mainWindow) return
  mainWindow = window
  window.webContents.once('did-finish-load', resolve)
}))
const timeout = setTimeout(() => { console.error('Archive Desktop acceptance timed out'); app.exit(1) }, 60000)
app.on('will-quit', () => { clearTimeout(timeout); void fs.rm(root, { recursive: true, force: true }) })
const fail = error => { console.error(error.stack); clearTimeout(timeout); app.exit(1) }
await import('../src/main.mjs').catch(fail)
// Electron emits ready once its ESM entry point has finished evaluating.
ready.then(async () => {
  const invoke = (name, input) => handlers.get(name)({ sender: mainWindow.webContents }, input)
  const { hostIpc } = await import('../src/host/ipc.mjs')
  const changes = []
  const respondToInstallReview = async () => {
    const { requests } = await invoke('host:confirmations-list')
    const review = requests.find(request => request.disclosure?.type === 'app-installation')
    if (review) await invoke('host:confirmations-respond', { id: review.id, revision: review.revision, allowed: true })
  }
  const unsubscribe = hostIpc.subscribe((method, change) => {
    if (method === 'host:confirmations-changed') void respondToInstallReview().catch(fail)
    if (method === 'app:changed' && ['install', 'installed'].includes(change.action)) changes.push(change)
  })
  const result = await invoke('app:install-archive')
  unsubscribe()
  assert.equal(result.ok, true)
  const id = result.app.id
  assert.deepEqual(changes.filter(change => (change.appId || change.app?.id) === id).map(change => change.action), ['installed'])
  const listed = await invoke('app:list')
  assert.ok(listed.some(item => item.id === id && item.enabled))
  const stored = await invoke('app:get-runtime-state', { appId: id })
  assert.equal(stored.manifest.id, id)
  console.log(JSON.stringify({ passed: true, archive, id, version: stored.manifest.version, checks: ['complete Electron Main', 'production install IPC', 'registry publication', 'runtime activation', 'single install notification', 'App list visibility'] }))
  app.quit()
}).catch(fail)
