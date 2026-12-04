// Opens a temporary employee profile and exercises the production conversation picker and tool loop.
import { app } from 'electron'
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
const token = process.env.MOSS_CLOCK_EMPLOYEE_TOKEN
delete process.env.MOSS_CLOCK_EMPLOYEE_TOKEN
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
  enterpriseAccountAccessToken:token, enterpriseAccountUserEmail:process.env.MOSS_CLOCK_EMPLOYEE_NAME,
}), {mode:0o600})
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
  const appRow = (await call('listServerApps')).find(row => row.displayName === displayName)
  assert.ok(appRow, 'employee catalog')
  assert.ok(!(await call('listApps')).some(row => row.id === appRow.id))
  await until(() => js("!!document.querySelector('[aria-label=添加内容]')"),'new session composer')
  await js("document.querySelector('button[title=插件]').click()")
  const hub = "[...document.querySelectorAll('[role=tab]')].find(el => el.textContent === '企业应用')"
  await until(() => js('!!(' + hub + ')'), 'enterprise directory tab')
  await js('(' + hub + ').click()')
  const start = "[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === " + JSON.stringify('使用' + displayName + '开始对话') + ")"
  await until(() => js('!!(' + start + ')'), 'clock in enterprise directory')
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
  console.log('PASS local Electron enterprise directory, composer send, authenticated MCP time lookup and visible reply')
}
app.once('browser-window-created',(_event, win) => win.webContents.once('did-finish-load', () => {
  run(win).then(() => app.exit(0), e => {console.error(e.message);app.exit(1)})
}))
setTimeout(() => app.exit(1), 110000).unref()
await import('../../src/main.mjs')
