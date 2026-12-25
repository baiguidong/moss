import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// The desktop owns the transport and validated catalog. Only hostd decides
// which events exist, when to refresh and whether they have already been shown.
export function createMarketNotices({ home, client, indexUrl, getOwner, getInstalled, getMarket,
  getWindow, createWindow, Notification, log }) {
  const scope = () => createHash('sha256').update(JSON.stringify([getOwner(), indexUrl])).digest('hex')
  let owner = scope()
  let current = { revision: -1, notices: [] }
  let controller, wait, readyWindow, system, pendingOpen, timer
  let resumedAt = 0
  let deferred = []
  let queue = Promise.resolve()
  const serialize = fn => {
    const next = queue.then(fn)
    queue = next.catch(log)
    return next
  }
  const send = payload => {
    const win = getWindow()
    if (win && win === readyWindow && !win.isDestroyed()) win.webContents.send('app-market:notices-changed', payload)
  }
  function publish(result) {
    if (result.revision < current.revision) return
    current = { revision: result.revision, notices: result.notices }
    if (system && system.ids.some(id => !current.notices.some(item => item.eventId === id))) {
      system.notification.close()
      system = null
    }
    send(current)
  }

  function open(ids) {
    if (owner !== scope()) return
    pendingOpen = ids
    let win = getWindow()
    if (!win || win.isDestroyed()) {
      createWindow()
      win = getWindow()
    }
    if (win?.isMinimized()) win.restore()
    win?.show()
    win?.focus()
    if (win && win === readyWindow) {
      send({ ...current, open: pendingOpen })
      pendingOpen = null
    }
  }

  async function deliver() {
    const win = getWindow()
    const focused = win && !win.isDestroyed() && win.isFocused()
    if (focused && win === readyWindow && deferred.length) {
      send({ ...current, prompt: deferred })
      deferred = []
    }
    const ids = current.notices.filter(n => !n.announced).map(n => n.eventId)
    if (!ids.length || owner !== scope()) return
    if (focused ? win !== readyWindow : !Notification?.isSupported()) return
    const key = owner
    const result = await client.marketNotices(key, 'claim', { mode: 'claim', events: ids })
    if (key !== scope() || key !== owner) return
    publish(result)
    if (!result.claimed?.length) return
    const claimed = result.claimed
    if (focused) return send({ ...current, prompt: claimed })
    const items = result.notices.filter(item => claimed.includes(item.eventId))
    const updates = items.filter(item => item.kind === 'update').length
    const body = items.length === 1
      ? items[0].displayName + (updates ? ' 可更新至 ' + items[0].targetVersion : ' 新上架')
      : [updates && updates + ' 个应用可更新', items.length > updates && (items.length - updates) + ' 个应用新上架'].filter(Boolean).join('，')
    const notification = new Notification({ title: 'Moss · 应用市场', body, silent: true })
    system?.notification.close()
    system = { notification, ids: claimed }
    notification.on('click', () => { if (key === owner) open(claimed) })
    const failed = () => {
      if (key !== owner || system?.notification !== notification) return
      deferred.push(...claimed)
      system = null
      void serialize(deliver).catch(() => {})
    }
    notification.once('failed', failed)
    try { notification.show() } catch { failed() }
  }

  async function sync(mode, catalog, previous) {
    const key = owner
    const migration = path.join(home, 'hostd', 'market-notices', key + '.seed')
    let seed
    try { seed = JSON.parse(await fs.readFile(migration, 'utf8')) } catch {}
    if (!seed && previous) seed = { catalogId: previous.catalogId, ids: previous.apps.map(app => app.appId) }
    try {
      const installed = Object.fromEntries((await getInstalled()).map(item => {
        const source = item.marketplaceSource
        return [item.id || item.name, { version: item.currentVersion || '', modified: !!item.localModification,
          publisher: source?.publisherId, blocked: !!source?.catalogUrl && source.catalogUrl !== indexUrl }]
      }))
      if (key !== scope()) return
      const previousIds = seed && seed.catalogId === catalog?.catalogId ? seed.ids : undefined
      const result = await client.marketNotices(key, 'sync', { mode, ...catalog, installed, previous: previousIds })
      if (key !== scope()) return
      if (seed && catalog) await fs.rm(migration, { force: true }).catch(log)
      publish(result)
    } catch (error) {
      if (seed) {
        await fs.mkdir(path.dirname(migration), { recursive: true, mode: 0o700 })
        await fs.writeFile(migration, JSON.stringify(seed), { flag: 'wx', mode: 0o600 }).catch(() => {})
      }
      throw error
    }
    await deliver()
  }

  async function run(signal) {
    const startedAt = Date.now()
    while (!signal.aborted) {
      try {
        if (!(await client.health()).capabilities?.includes('appMarketNotices')) return
        await serialize(() => {
          const cached = getMarket().cachedCatalog()
          return sync(cached ? 'cache' : 'installed', cached)
        })
        while (!signal.aborted) {
          const key = owner
          wait = new AbortController()
          const result = await client.marketNotices(key, 'wait', { revision: current.revision, startedAt, resumedAt },
            AbortSignal.any([signal, wait.signal]))
          if (signal.aborted || key !== scope()) return
          if (!result.due) {
            await serialize(async () => { publish(result); await deliver() })
            continue
          }
          const refreshed = await getMarket().refreshIndex().catch(() => null)
          if (!refreshed || refreshed.cached) {
            publish(await client.marketNotices(key, 'sync', { mode: 'failed' }))
          }
        }
      } catch (error) {
        if (signal.aborted) return
        if (error.name !== 'AbortError') {
          log(error)
          await delay(15000, null, { signal }).catch(() => {})
        }
      }
    }
  }

  function start() {
    controller?.abort()
    owner = scope()
    system?.notification.close()
    system = pendingOpen = null
    deferred = []
    current = { revision: -1, notices: [] }
    send(current)
    controller = new AbortController()
    void run(controller.signal).catch(log)
  }
  function resume() {
    if (owner !== scope()) return start()
    resumedAt = Date.now()
    wait?.abort()
    void serialize(deliver).catch(() => {})
  }
  return {
    start, resume, focus: () => { void serialize(deliver).catch(() => {}) },
    stop() { clearTimeout(timer); controller?.abort(); system?.notification.close() },
    async index(catalog, previous) {
      if (owner !== scope()) start()
      await serialize(() => sync('fresh', catalog, previous)).catch(() => {})
    },
    installed() {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (owner !== scope()) return start()
        void serialize(() => sync('installed')).catch(() => {})
      }, 250)
    },
    list() {
      if (owner !== scope()) start()
      readyWindow = getWindow()
      const open = pendingOpen
      pendingOpen = null
      void serialize(deliver).catch(() => {})
      return { ...current, open }
    },
    action({ mode, events } = {}) {
      if (!['ignore', 'viewed'].includes(mode) || !Array.isArray(events) || !events.every(id => typeof id === 'string')) {
        throw new Error('无效的应用市场提醒操作')
      }
      return serialize(async () => {
        if (owner !== scope()) throw new Error('当前用户已变化')
        const key = owner
        const result = await client.marketNotices(key, 'action', { mode, events })
        if (key !== scope()) throw new Error('当前用户已变化')
        publish(result)
        return current
      })
    },
  }
}
