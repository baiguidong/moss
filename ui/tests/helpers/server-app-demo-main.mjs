// Runs a complete Moss Desktop against the signed finance release on the demo server.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { app, BrowserWindow } from 'electron'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const base = process.env.MOSS_DEMO_URL || 'http://127.0.0.1:43241'
const root = await mkdtemp(path.join(tmpdir(), 'moss-enterprise-app-'))
process.env.MOSS_HOME = root
process.env.MOSS_CONFIG_DIR = root
const accounts = JSON.parse(await readFile(process.env.MOSS_DEMO_ACCOUNTS, 'utf8'))
const login = await fetch(base + '/api/v1/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'demo-member-a', password: accounts.a }),
})
assert.ok(login.ok)
const { access_token, user, organization } = await login.json()
const webMode = process.env.MOSS_DEMO_WEB === '1'
if (webMode) Object.assign(process.env, {
  MOSS_WEB_MODE: '1', MOSS_WEB_AUTH_SERVER: base, MOSS_WEB_OWNER_ID: user.id,
  MOSS_WEB_OWNER_ORG_ID: organization.id, MOSS_WEB_PORT: '0', MOSS_WEB_HOST: '127.0.0.1',
})
let phase = 0,
  failure,
  resourceName
const instanceName = '界面验收-' + Date.now()
const displayName = '财务智能体 Demo · ' + instanceName
const sku = 'moss-skill://finance/expense-status/SKILL.md'
const model = createServer(async (req, res) => {
  try {
    if (req.method === 'GET') return res.end(JSON.stringify({ data: [{ id: 'gpt-5.5' }] }))
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    const tool = body.tools?.find((item) => item.name.endsWith('expense_status'))
    if (!tool) {
      res.setHeader('content-type', 'application/json')
      return res.end(
        JSON.stringify({
          id: 'title',
          type: 'message',
          role: 'assistant',
          model: body.model,
          content: [{ type: 'text', text: '报销查询' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      )
    }
    const previous = (body.messages || [])
      .flatMap((msg) => (Array.isArray(msg.content) ? msg.content : []))
      .filter((block) => block.type === 'tool_result')
    assert.ok(!previous.some((block) => block.is_error), '工具返回错误 ' + JSON.stringify(previous).slice(-400))
    const nextPhase = phase + 1
    let next
    if (nextPhase === 1) {
      assert.match(JSON.stringify(body.messages), /请按报销查询 Skill 说明我的演示报销进度/, '员工模板应通过 MCP 展开到对话')
      assert.ok(body.tools.some(item => item.name.endsWith('expense_policy')), 'v2 制度工具应已装配')
      assert.ok(JSON.stringify(body.system).includes('moss-skill://finance/expense-policy/SKILL.md'), 'v2 第二个 Skill 应已装配')
      assert.ok(JSON.stringify(body.system).includes(sku), '会话应包含 Skill 摘要')
      next = { name: 'ReadMcpResourceTool', input: { server: resourceName, uri: sku } }
    } else if (nextPhase === 2) {
      assert.ok(JSON.stringify(previous).includes('向员工展示单号'), 'Skill 正文应来自远程网关')
      next = { name: tool.name, input: {} }
    } else {
      assert.match(JSON.stringify(previous), /DEMO-[a-f0-9]+/)
      assert.ok(JSON.stringify(previous).includes('待打款'))
    }
    phase = nextPhase
    console.log('DEMO model turn', phase, next?.name || 'final')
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
          : { type: 'text_delta', text: '这笔演示报销为 128 元，已审核，待打款。' },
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
await new Promise((resolve) => model.listen(0, '127.0.0.1', resolve))
await writeFile(
  path.join(root, 'settings.json'),
  JSON.stringify({
    localModelEnabled: true,
    model: 'gpt-5.5',
    url: 'http://127.0.0.1:' + model.address().port,
    apiKey: 'demo-model',
    permissionMode: 'bypassPermissions',
    ...(webMode ? {} : { enterpriseAccountServerUrl: base, enterpriseAccountAccessToken: access_token, enterpriseAccountUserEmail: 'demo-member-a' }),
  }),
  { mode: 0o600 },
)
app.setAppPath(fileURLToPath(new URL('../..', import.meta.url)))
const workspace = path.join(root, 'workspace')
await mkdir(workspace)
let win
const ready = webMode ? startBrowser() : new Promise((resolve) =>
  app.once('browser-window-created', (_event, window) => {
    win = window
    window.webContents.once('did-finish-load', resolve)
  }),
)
async function startBrowser() {
  // The real Web Host picks a free port and reports it after registering its handlers.
  const port = await new Promise(resolve => {
    const write = process.stdout.write
    process.stdout.write = function(buffer, ...args) {
      const match = /\[moss-web\] Ready on [^ ]+:(\d+)/.exec(String(buffer))
      if (match) { process.stdout.write = write; resolve(Number(match[1])) }
      return write.call(this, buffer, ...args)
    }
  })
  win = new BrowserWindow({ show: false, webPreferences: { partition: 'server-app-demo-employee' } })
  const origin = 'http://127.0.0.1:' + port
  await win.loadURL(origin + '/api/auth')
  const status = await win.webContents.executeJavaScript('fetch("/api/login", { method:"POST", headers:{"content-type":"application/json"}, body:' +
    JSON.stringify(JSON.stringify({username:'demo-member-a', password: accounts.a})) + ' }).then(r=>r.status)')
  assert.equal(status, 200)
  await win.loadURL(origin)
}
async function run() {
  try {
    await ready
    const js = (code) => win.webContents.executeJavaScript(code)
    async function until(fn, label) {
      for (let i = 0; i < 120; i++) {
        if (await fn()) return
        await delay(100)
      }
      throw Error('UI 缺少 ' + label)
    }
    const adminWindow = new BrowserWindow({ show: false, webPreferences: { partition: 'server-app-demo-admin' } })
    const adminJs = (code) => adminWindow.webContents.executeJavaScript(code)
    await adminWindow.loadURL(base + '/admin/login')
    await until(() => adminJs("!!document.querySelector('#username')"), '后台登录表单')
    await adminJs(`(() => {
      const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      for(const [id,value] of Object.entries(${JSON.stringify({ username: 'demo-admin', password: accounts.admin })})) {
        const input=document.getElementById(id);set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));
      }
      document.querySelector('form').requestSubmit()
    })()`)
    await until(() => adminJs("!!document.querySelector('a[href$=server-apps]')"), '服务端应用导航')
    await adminJs("document.querySelector('a[href$=server-apps]').click()")
    const adminButton = label => `[...document.querySelectorAll('button,[role=menuitem]')].find(b=>b.textContent.trim()===${JSON.stringify(label)} && !b.disabled)`
    async function adminAction(label) {
      const selector = adminButton(label)
      await until(() => adminJs(`!!(${selector})`), label)
      await adminJs(`(${selector}).click()`)
    }
    async function adminTab(label) {
      const selector = adminButton(label)
      await until(() => adminJs(`!!(${selector})`), label)
      await adminJs(`(${selector}).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))`)
    }
    async function fill(selector, value) {
      await adminJs(`(() => {
        const input = document.querySelector(${JSON.stringify(selector)})
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)})
        input.dispatchEvent(new Event('input',{bubbles:true}))
      })()`)
    }
    await adminTab('应用市场')
    const financeCard = 'button[aria-label="查看 财务智能体 Demo"]'
    await until(() => adminJs(`!!document.querySelector('${financeCard}')`), '财务市场卡片')
    assert.equal(await adminJs(`document.querySelectorAll('${financeCard}').length`), 1)
    adminWindow.setContentSize(1280, 800)
    await delay(120)
    if (process.env.MOSS_DEMO_SCREENSHOTS) {
      await writeFile(path.join(process.env.MOSS_DEMO_SCREENSHOTS, 'market.png'), (await adminWindow.webContents.capturePage()).toPNG())
    }
    adminWindow.setContentSize(400, 720)
    await delay(120)
    assert.ok(await adminJs('document.querySelector("main").scrollWidth <= document.querySelector("main").clientWidth'), '窄窗口市场应正常换行')
    await fill('input[type=search]', '没有此应用')
    await until(() => adminJs("document.body.innerText.includes('没有匹配的结果')"), '搜索空态')
    await fill('input[type=search]', '财务')
    await adminJs(`document.querySelector('${financeCard}').click()`)
    adminWindow.setContentSize(1100, 760)
    await adminAction('更新至 2.0.0')
    await until(() => adminJs("document.querySelector('[role=tab][aria-selected=true]')?.textContent === '版本'"), '直接进入已安装应用的版本页')
    await adminAction('取消变更')
    await adminTab('独立配置')
    await adminAction('新建独立配置')
    await adminJs("const version=document.querySelector('[role=dialog] select[aria-label=安装版本]');version.value='1.0.0';version.dispatchEvent(new Event('change',{bubbles:true}))")
    await fill('[role=dialog] input[maxlength="64"]', instanceName)
    await adminAction('创建并打开设置')
    await until(() => adminJs(`document.querySelector('h1')?.textContent === ${JSON.stringify(displayName)}`), '具名实例详情')
    await adminTab('设置')
    await fill('input[type=password]', accounts.enterpriseKey)
    await adminAction('保存密钥')
    await until(() => adminJs("document.body.innerText.includes('已配置') && document.querySelector('input[type=password]').value === ''"), '已保存且清空 Key')
    await adminJs("const mode=document.querySelector('select[aria-label=使用范围]');mode.value='all';mode.dispatchEvent(new Event('change',{bubbles:true}))")
    await adminAction('保存范围')
    await adminAction('发布给全员')
    await adminAction('停用')
    await adminAction('确认停用')
    await until(() => adminJs("document.body.innerText.includes('已停用')"), '停用结果')
    await adminAction('发布给全员')
    await adminTab('版本')
    await adminAction('选择升级至 2.0.0')
    await until(() => adminJs("document.body.innerText.includes('+ expense_policy')"), '升级能力差异')
    await adminAction('确认发布 2.0.0')
    await until(() => adminJs("document.body.innerText.includes('已是最新版本') && document.body.innerText.includes('发布 1.0.0 → 2.0.0')"), 'v2 发布和版本历史')
    await adminTab('应用信息')
    await adminAction('测试 MCP 连接')
    await until(() => adminJs("document.querySelector('[role=dialog]')?.innerText.includes('MCP 连接正常')"), '连接测试')
    await adminJs("document.querySelector('[data-slot=dialog-close]').click()")
    for (const [label, content] of [['报销制度', '使用 expense_policy 查看企业报销制度'], ['explain_expense', '说明我的演示报销进度']]) {
      await adminAction(label)
      await until(() => adminJs(`document.querySelector('[role=dialog]')?.innerText.includes(${JSON.stringify(content)})`), label + ' 实时预览')
      await adminJs("document.querySelector('[data-slot=dialog-close]').click()")
    }
    await adminTab('设置')
    async function saveAudience(mode) {
      await adminJs(`(() => {
        const el = document.querySelector('select[aria-label=使用范围]')
        el.value = ${JSON.stringify(mode)}
        el.dispatchEvent(new Event('change',{bubbles:true}))
      })()`)
      await adminAction('保存范围')
      await until(() => adminJs("document.querySelector('[aria-label=刷新]')?.disabled === false && !(" + adminButton('保存范围') + ")"), '使用范围已保存')
    }
    await saveAudience('selected')
    await adminTab('应用信息')
    await adminAction('测试 MCP 连接')
    await until(() => adminJs("document.querySelector('[role=dialog] [role=alert]')?.innerText.includes('无权使用企业应用')"), '预览遵守实例授权范围')
    await adminJs("document.querySelector('[data-slot=dialog-close]').click()")
    await adminTab('设置')
    await saveAudience('all')
    const bobLogin = await fetch(base + '/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'demo-member-b', password: accounts.b }) })
    assert.equal(bobLogin.status, 200)
    const bob = await bobLogin.json()
    const connections = []
    try {
      for (const token of [access_token, bob.access_token]) {
        const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' }
        const catalog = await (await fetch(base + '/api/v1/server-apps', { headers })).json()
        const app = catalog.apps.find(entry => entry.displayName === displayName)
        assert.ok(app && !('toolAudiences' in app))
        const res = await fetch(base + '/api/v1/server-app-bindings', { method: 'POST', headers,
          body: JSON.stringify({ instanceId: app.instanceId, generation: app.generation, sessionId: 'verify-tool-grants' }) })
        assert.equal(res.status, 200)
        const lease = await res.json()
        const client = new Client({ name: 'verify-tool-permissions', version: '1' })
        await client.connect(new StreamableHTTPClientTransport(new URL(lease.path, base), {
          requestInit: { headers: { authorization: 'Bearer ' + lease.token } },
        }))
        connections.push(client)
      }
      const [aliceClient, bobClient] = connections
      const call = (client, name) => client.callTool({ name, arguments: {} })
      assert.ok(!(await call(bobClient, 'expense_policy')).isError)
      await adminTab('工具权限')
      const configureTool = () => adminJs(`document.querySelector('button[aria-label="配置 expense_policy"]').click()`)
      await configureTool()
      await adminJs("const range=document.querySelector('select[aria-label=使用范围]');range.value='selected';range.dispatchEvent(new Event('change',{bubbles:true}))")
      await adminJs("document.querySelector('input[aria-label=demo-member-a]').click()")
      await adminAction('保存范围')
      await until(() => adminJs("document.body.innerText.includes('1 位员工')"), '工具授权保存')
      assert.ok(!(await call(aliceClient, 'expense_policy')).isError)
      const denied = await call(bobClient, 'expense_policy')
      assert.equal(denied.isError, true)
      assert.match(denied.content[0].text, /expense_policy.*请向企业管理员申请/)
      assert.ok(!(await call(bobClient, 'expense_status')).isError)
      const recorded = await adminJs(`fetch('/api/v1/admin/server-apps/audit',{headers:{authorization:'Bearer '+localStorage.getItem('moss_access_token')}}).then(r=>r.json()).then(r=>r.events.some(e=>e.instance_id===new URLSearchParams(location.search).get('id') && e.user_id===${JSON.stringify(bob.user.id)} && e.operation==='tools/call/expense_policy' && e.outcome==='denied'))`)
      assert.equal(recorded, true)
      await configureTool()
      await saveAudience('all')
      assert.ok(!(await call(bobClient, 'expense_policy')).isError)
      console.log('PASS per-tool admin UI, two employee identities, denial with application guidance and audit, sibling tool and same-session regrant')
    } finally {
      await Promise.all(connections.map(client => client.close()))
    }
    await adminTab('版本')
    console.log('PASS admin MCP connection, scoped Skill and prompt preview')
    console.log('PASS admin login, grouped catalog, narrow layout, search, named install, configure, publish, disable and upgrade')
    const rows = await js('window.agentDesktop.listServerApps()')
    const finance = rows.find((a) => a.displayName === displayName)
    assert.ok(finance, '已发布实例需出现在员工目录')
    assert.ok(!(await js('window.agentDesktop.listApps()')).some((a) => a.id === finance.id), '桌面没有安装企业包')
    // Exercise the normal new-conversation picker before testing the persisted session API.
    await until(() => js("!!document.querySelector('[aria-label=添加内容]')"), '新会话添加内容按钮')
    await js(
      "document.querySelector('[aria-label=添加内容]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}))",
    )
    await until(
      () => js("[...document.querySelectorAll('[role=menuitem]')].some(el=>el.textContent.trim()==='App')"),
      'App 菜单',
    )
    await js("[...document.querySelectorAll('[role=menuitem]')].find(el=>el.textContent.trim()==='App').click()")
    await until(
      () =>
        js(
          `[...document.querySelectorAll('button[aria-pressed]')].some(b=>b.textContent.includes(${JSON.stringify(displayName)}))`,
        ),
      '企业 App 选择项',
    )
    await js(
      `[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.textContent.includes(${JSON.stringify(displayName)})).click()`,
    )
    await js("[...document.querySelectorAll('button')].find(b=>b.textContent==='确定').click()")
    await until(
      () =>
        js(
          "[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')?.includes('移除 App：财务智能体 Demo'))",
        ),
      '已选 App 标签',
    )
    console.log('PASS Electron new-conversation resource picker and selected chip')
    const record = await js(
      'window.agentDesktop.createSession(' +
        JSON.stringify({ workspace, agentMode: 'local', mode: 'chat', permissionMode: 'bypassPermissions' }) +
        ')',
    )
    const sessionId = record.summary.id
    const select = () =>
      js('window.agentDesktop.setSessionApps(' + JSON.stringify({ sessionId, toggleAppId: finance.id }) + ')')
    assert.equal((await select()).success, true)
    resourceName = 'enterprise_' + finance.id.slice('enterprise:'.length)
    const commands = await js('window.agentDesktop.listAppCommands(' + JSON.stringify({sessionId}) + ')')
    const template = commands.find(item => item.name.endsWith(':explain_expense'))
    assert.ok(template, '已选企业应用模板应出现在会话命令列表')
    const sent = await js(
      'window.agentDesktop.send(' +
        JSON.stringify({
          sessionId,
          prompt: '/' + template.name,
          mode: 'chat',
        }) +
        ')',
    )
    if (sent?.success === false) throw Error(sent.error)
    const deadline = Date.now() + 70000
    let detail
    do {
      if (failure) throw failure
      detail = await js('window.agentDesktop.getSession(' + JSON.stringify({ sessionId }) + ')')
      if (phase >= 3 && JSON.stringify(detail.history).includes('这笔演示报销为 128 元')) break
      await delay(250)
    } while (Date.now() < deadline)
    assert.ok(
      phase >= 3 && JSON.stringify(detail.history).includes('这笔演示报销为 128 元'),
      '未收到工具结果的最终答复；模型轮次 ' + phase + '；' + JSON.stringify(detail.history).slice(-500),
    )
    const removed = await select()
    assert.equal(removed.success, true)
    assert.ok(!removed.data.appIds.includes(finance.id))
    console.log(
      'PASS local Electron: employee catalog, session selection, remote Skill read, authenticated finance tool, result returned to conversation, removal',
    )
    await adminJs("document.querySelector('[role=tabpanel][data-state=active] details summary').click()")
    await adminAction('选择回滚至 1.0.0')
    await until(() => adminJs("document.body.innerText.includes('− expense_policy')"), '回滚能力差异')
    await adminAction('确认发布 1.0.0')
    await until(() => adminJs("document.body.innerText.includes('选择升级至 2.0.0')"), 'v1 回滚结果')
    const after = await js('window.agentDesktop.listServerApps()')
    assert.notEqual(after.find(a => a.displayName === finance.displayName)?.id, finance.id)
    await adminAction('停用')
    await adminAction('确认停用')
    await until(() => adminJs("document.body.innerText.includes('已停用')"), '回滚后停用')
    await adminJs(`document.querySelector('[aria-label="应用管理"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}))`)
    await adminAction('卸载应用')
    await adminAction('确认卸载')
    await until(() => adminJs("document.querySelector('[role=tab][aria-selected=true]')?.textContent.startsWith('已安装') && !location.search.includes('id=')"), '卸载后回到实例列表')
    assert.ok(!(await js('window.agentDesktop.listServerApps()')).some(a => a.displayName === displayName))
    await adminTab('审计记录')
    await until(() => adminJs("document.querySelector('main table')?.innerText.includes('卸载应用')"), '卸载审计')
    await adminAction('详情')
    await until(() => adminJs("document.querySelector('[role=dialog]')?.innerText.includes('记录编号')"), '审计详情')
    adminWindow.close()
    console.log('PASS actual admin upgrade/rollback, v2 desktop tool discovery and both Skills')
    if (webMode) {
      const status = await js('fetch("/api/logout", {method:"POST"}).then(r=>r.status)')
      assert.equal(status, 200)
      assert.equal(await js('fetch("/api/auth").then(r=>r.json()).then(r=>r.authenticated)'), false)
      console.log('PASS browser WebUI, authenticated employee session, live MCP conversation and logout')
    }
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    app.exit(0)
  } catch (error) {
    console.error('DEMO FAILED', error.stack)
    // Clean up only this run's named test instance, including failures before the UI returns its ID.
    try {
      const res = await fetch(base + '/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'demo-admin', password: accounts.admin }) })
      if (!res.ok) throw Error('后台登录失败')
      const headers = { authorization: 'Bearer ' + (await res.json()).access_token, 'content-type': 'application/json' }
      const url = base + '/api/v1/admin/server-apps'
      const installed = await (await fetch(url, { headers })).json()
      const owned = installed.apps.find(a => a.id === 'moss.finance-demo' && a.instanceName === instanceName)
      if (owned) {
        const removed = await fetch(url + '/' + owned.instanceId + '/uninstall', { method: 'POST', headers,
          body: JSON.stringify({ expectedRevision: owned.revision }) })
        if (!removed.ok) throw Error('卸载返回 ' + removed.status)
      }
    } catch (cleanupError) {
      console.error('请检查测试实例', instanceName, cleanupError.message)
    }
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    app.exit(1)
  }
}
setTimeout(() => {
  console.error('DEMO timed out', phase, failure?.message)
  app.exit(1)
}, 110000).unref()
void run()
await import('../../src/main.mjs')
