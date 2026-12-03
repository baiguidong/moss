import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocket } from 'ws'
const accounts = JSON.parse(await readFile(process.argv[2], 'utf8'))
for (const [member, port] of [
  ['a', 43248],
  ['b', 43249],
]) {
  const base = 'http://127.0.0.1:' + port
  const username = 'demo-member-' + member
  const login = await fetch(base + '/api/login', {
    method: 'POST',
    headers: { origin: base, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: accounts[member] }),
  })
  assert.equal(login.status, 200, 'employee Web Host login')
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const ws = new WebSocket(base.replace('http:', 'ws:') + '/api/ws', { headers: { origin: base, cookie } })
  const pending = new Map()
  const ready = new Promise((resolve, reject) => {
    ws.on('error', reject)
    ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', version: 1 })))
    ws.on('message', (data) => {
      const m = JSON.parse(String(data))
      if (m.type === 'ready') resolve()
      if (m.type === 'result' && pending.has(m.id)) {
        const cb = pending.get(m.id)
        pending.delete(m.id)
        cb(m)
      }
    })
  })
  async function invoke(method, ...args) {
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(Error(method + ' timeout'))
      }, 65000)
      pending.set(id, (m) => {
        clearTimeout(timer)
        m.ok ? resolve(m.value) : reject(Error(method + ' ' + m.error))
      })
      ws.send(JSON.stringify({ type: 'request', id, createdAt: Date.now(), method, args }))
    })
  }
  try {
    await ready
    const apps = await invoke('agent:list-server-apps')
    for (const [name, question, expected] of [
      ['企业知识库', '检索知识库制度', member === 'a' ? '五个工作日' : '采购申请'],
      ['财务智能体 Demo', '查询我的报销', 'DEMO-'],
    ]) {
      const app = apps.find((a) => a.displayName === name)
      assert.ok(app, name)
      const session = await invoke('agent:create-session', {
        workspace: '/home/moss',
        agentMode: 'local',
        mode: 'chat',
        permissionMode: 'bypassPermissions',
      })
      const sessionId = session.summary.id
      const selected = await invoke('agent:set-apps', { sessionId, toggleAppId: app.id })
      assert.ok(selected.success)
      const sent = await invoke('agent:send', { sessionId, prompt: question, mode: 'chat' })
      assert.notEqual(sent?.success, false, sent?.error)
      let ok = false,
        last = ''
      for (let i = 0; i < 100; i++) {
        const { history } = await invoke('agent:get-session', { sessionId })
        const assistant = history.filter((e) => e.type === 'assistant')
        last = JSON.stringify(assistant.at(-1) || history.at(-1))
        if (last.includes(expected) && (name !== '企业知识库' || last.includes('引用'))) {
          ok = true
          break
        }
        await sleep(300)
      }
      assert.ok(ok, question + ' ' + last.slice(-500))
      console.log('PASS deployed WebUI', username, name, 'conversation')
    }
  } finally {
    ws.close()
    await fetch(base + '/api/logout', { method: 'POST', headers: { origin: base, cookie } })
  }
}
