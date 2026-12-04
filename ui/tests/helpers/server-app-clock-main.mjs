// Opens a temporary employee profile and exercises the production conversation picker and tool loop.
import { app, BrowserWindow } from 'electron'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { X509Certificate } from 'node:crypto'
import { createRemoteDirectTrustStore } from '../../src/remote-direct-tls.mjs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const root = process.env.MOSS_HOME
const workspace = path.join(root, 'workspace')
const displayName = process.env.MOSS_CLOCK_DISPLAY
const password = process.env.MOSS_CLOCK_EMPLOYEE_PASSWORD
delete process.env.MOSS_CLOCK_EMPLOYEE_PASSWORD
// The disposable profile pins the same production leaf certificate verified over SSH.
const pinned = new X509Certificate(await readFile(process.env.NODE_EXTRA_CA_CERTS))
const store = createRemoteDirectTrustStore({ trustDir:path.join(root,'certificates','remote-direct') })
const observed = await store.ensureTrusted(process.env.MOSS_ACCEPT_URL, {
  confirmUntrustedCertificate: ({newFingerprint}) => newFingerprint === pinned.fingerprint256,
})
assert.equal(observed.fingerprint256, pinned.fingerprint256)
let phase = 0, reply = '', failure
const model = createServer(async (req, res) => {
  try {
    if (req.method === 'GET') return res.end(JSON.stringify({data:[{id:'gpt-5.5'}]}))
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks))
    const tool = body.tools?.find(item => item.name.endsWith('current_time'))
    if (!tool) return res.end(JSON.stringify({ id:'title', type:'message', role:'assistant', model:body.model,
      content:[{type:'text',text:'上海时间'}], stop_reason:'end_turn', usage:{input_tokens:1,output_tokens:1} }))
    const result = (body.messages || []).flatMap(m => Array.isArray(m.content) ? m.content : []).find(b => b.type === 'tool_result')
    const next = result ? undefined : {name:tool.name,input:{timezone:'Asia/Shanghai'}}
    if (result) {
      assert.ok(!result.is_error)
      reply = JSON.stringify(result.content)
      assert.match(reply, /Asia\/Shanghai/)
    }
    phase++
    const events = [
      {
        type: 'message_start',
        message: {
          id: 'demo' + phase,
          type: 'message',
          role: 'assistant',
          model: body.model,
          content: [],
          stop_reason: null,
          usage: { input_tokens: 12, output_tokens: 0 },
        },
      },
      {
        type: 'content_block_start',
        index: 0,
        content_block: next
          ? { type: 'tool_use', id: 'call' + phase, name: next.name, input: {} }
          : { type: 'text', text: '' },
      },
      {
        type: 'content_block_delta',
        index: 0,
        delta: next
          ? { type: 'input_json_delta', partial_json: JSON.stringify(next.input) }
          : { type: 'text_delta', text: '时钟结果：' + reply },
      },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'message_delta',
        delta: { stop_reason: next ? 'tool_use' : 'end_turn', stop_sequence: null },
        usage: { output_tokens: 30 },
      },
      { type: 'message_stop' },
    ]
    res.setHeader('content-type', 'text/event-stream')
    res.end(events.map((event) => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''))
  } catch (error) {
    failure = error
    res.writeHead(500).end()
  }
})
await new Promise(resolve => model.listen(0,'127.0.0.1',resolve))
await mkdir(workspace, {recursive:true})
await writeFile(path.join(root, 'settings.json'), JSON.stringify({
  localModelEnabled:true, model:'gpt-5.5', url:'http://127.0.0.1:' + model.address().port,
  apiKey:'clock-acceptance', permissionMode:'bypassPermissions', enterpriseAccountServerUrl:process.env.MOSS_ACCEPT_URL,
}), {mode:0o600})
// Reproduce a signed-out desktop that had a failed heartbeat in a previous run.
await writeFile(path.join(root, 'host-control-state.json'), JSON.stringify({account:null,accessDenied:'企业身份验证失败，请重新登录或联系管理员。'}), {mode:0o600})
app.setAppPath(fileURLToPath(new URL('../..',import.meta.url)))
async function until(test, label, ms = 15000) {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (failure) throw failure
    if (await test()) return
    await delay(120)
  }
  throw Error(label)
}
async function run(win) {
  const js = code => win.webContents.executeJavaScript(code)
  const call = (method, args) => js('window.agentDesktop.' + method + '(' + (args ? JSON.stringify(args) : '') + ')')
  await until(() => js("!!document.querySelector('[aria-label=添加内容]')"),'new session composer')
  await js("document.querySelector('button[title=插件]').click()")
  const marketTab = "[...document.querySelectorAll('[role=tab]')].find(el => el.textContent === 'Apps')"
  await until(() => js('!!(' + marketTab + ')'), 'Apps tab')
  await js('(' + marketTab + ').click()')
  await until(() => js("!!document.querySelector('[data-app-market-open]')"), 'signed-out public marketplace entries', 45000)
  const hub = "[...document.querySelectorAll('[role=tab]')].find(el => el.textContent === '企业应用')"
  await until(() => js('!!(' + hub + ')'), 'enterprise directory tab')
  await js('(' + hub + ').click()')
  const login = "[...document.querySelectorAll('button')].find(el => el.textContent === '登录企业账号')"
  await until(() => js('!!(' + login + ')'), 'signed-out enterprise directory')
  await js('(' + login + ').click()')
  let authWindow
  await until(async () => {
    authWindow = BrowserWindow.getAllWindows().find(w => w !== win && w.webContents.getURL().startsWith(process.env.MOSS_ACCEPT_URL + '/api/v1/auth/oauth/authorize/'))
    return authWindow && !authWindow.webContents.isLoadingMainFrame()
  }, 'enterprise OAuth login form', 30000)
  const browser = authWindow.webContents.debugger
  browser.attach('1.3')
  const {root: page} = await browser.sendCommand('DOM.getDocument')
  async function focus(selector) {
    const {nodeId} = await browser.sendCommand('DOM.querySelector', {nodeId:page.nodeId, selector})
    assert.ok(nodeId, 'Login page field: ' + selector)
    await browser.sendCommand('DOM.focus', {nodeId})
  }
  await browser.sendCommand('Network.enable')
  browser.on('message', (_event,method,params) => {
    if (method === 'Network.responseReceived' && params.type === 'Document') console.log('OAuth form HTTP', params.response.status)
  })
  await focus('#login_identifier')
  await browser.sendCommand('Input.insertText', {text:process.env.MOSS_CLOCK_EMPLOYEE_NAME})
  await focus('#password')
  await browser.sendCommand('Input.insertText', {text:password})
  const {nodeId: submit} = await browser.sendCommand('DOM.querySelector', {nodeId:page.nodeId,selector:'button[value=authorize]'})
  const {model: box} = await browser.sendCommand('DOM.getBoxModel', {nodeId:submit})
  const x = (box.content[0] + box.content[4]) / 2, y = (box.content[1] + box.content[5]) / 2
  for (const type of ['mousePressed','mouseReleased']) await browser.sendCommand('Input.dispatchMouseEvent', {type, x, y, button:'left', clickCount:1})
  const start = "[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === " + JSON.stringify('使用' + displayName + '开始对话') + ")"
  await until(() => js('!!(' + start + ')'), 'clock in enterprise directory')
  const appRow = (await call('listServerApps')).find(row => row.displayName === displayName)
  assert.ok(appRow, 'employee catalog')
  assert.ok(!(await call('listApps')).some(row => row.id === appRow.id))
  if (process.env.MOSS_CLOCK_SCREENSHOTS) {
    await mkdir(process.env.MOSS_CLOCK_SCREENSHOTS, { recursive: true })
    await writeFile(path.join(process.env.MOSS_CLOCK_SCREENSHOTS, 'employee-directory.png'), (await win.webContents.capturePage()).toPNG())
  }
  await js('(' + start + ').click()')
  await until(() => js("[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')?.includes('移除 App：世界时钟'))"),'selected App')
  await js(`(() => {
    const input = document.querySelector('.new-session-pane textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, '查询上海的当前时间')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await until(() => js("!!document.querySelector('.new-session-pane button[aria-label=发送]:not(:disabled)')"), 'composer send button')
  await js("document.querySelector('.new-session-pane button[aria-label=发送]').click()")
  await until(() => js("document.body.innerText.includes('时钟结果：')") , 'reply visible in the selected conversation', 75000)
  assert.ok(phase >= 2)
  const sessions = await call('listSessions')
  const sessionId = sessions.find(item => !item.isSubAgent)?.id
  const detail = await call('getSession', { sessionId })
  assert.ok(detail.appIds.includes(appRow.id))
  assert.match(JSON.stringify(detail.history), /Asia\/Shanghai/)
  console.log('PASS signed-out desktop marketplace, 181 OAuth login, live enterprise directory, composer send, authenticated MCP time lookup and visible reply')
}
app.once('browser-window-created',(_event, win) => win.webContents.once('did-finish-load', () => {
  run(win).then(() => app.exit(0), e => {console.error(e.message);app.exit(1)})
}))
setTimeout(() => app.exit(1), 170000).unref()
await import('../../src/main.mjs')
