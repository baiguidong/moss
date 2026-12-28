// Production Electron, preload and renderer against a fresh profile and loopback model.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDesktopDataPaths } from '../src/desktop-data-layout.mjs';
import { resizeDesktopWindow } from './helpers/desktop-viewport.mjs';
import { launchTestInstance } from '../src/app-testing/instance.mjs';

const ui = fileURLToPath(new URL('..', import.meta.url));
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-desktop-review-'));
const home = path.join(root, 'profile');
const workspace = path.join(root, 'workspace');
await fs.mkdir(workspace);
const report = process.env.MOSS_ACCEPTANCE_OUTPUT;
const terminalMode = process.argv.includes('--terminal-commands');
const recoveryMode = process.argv.includes('--reply-recovery');
let replyFailure;
const grepMode = process.argv.includes('--grep-crlf');
const notebookMode = process.argv.includes('--notebook-range');
const editorsMode = process.argv.includes('--open-editors');
const questionMode = process.argv.includes('--question-replan');
const mentionMode = process.argv.includes('--file-mentions');
const recapMode = process.argv.includes('--recap');
const stepMode = process.argv.includes('--conversation-step');
const filterMode = process.argv.includes('--session-filter');
const planReviewMode = process.argv.includes('--plan-review');
const reviewText = '检查本地文件\n核对范围\n检查本地文件';
let planStage = '';
let fixturePlanFile;
const suggestionMode = process.argv.includes('--suggest-session');
const queueMode = process.argv.includes('--queue-now');
const selectionMode = process.argv.includes('--reply-selection');
const findMode = process.argv.includes('--session-find');
const formMode = process.argv.includes('--mcp-form');
const formLog = path.join(root, 'mcp-receipts.jsonl');
const disconnectForm = path.join(root, 'disconnect');
const formTool = 'mcp__localform__choose';
const formSteps = new Map();
let modelAnswer;
let pendingTool;
let nextInputTokens = 1;
const requests = [];
let holdRequest = () => false;
let pendingWrite;
let lastPromptMessages;
const answer = '本地验收回答。';
const model = createServer(async (req, res) => {
  req.setEncoding('utf8');
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw || '{}');
  if ((grepMode || terminalMode || notebookMode || editorsMode || questionMode || mentionMode || stepMode || filterMode || planReviewMode || suggestionMode || recapMode || queueMode || selectionMode || findMode || formMode) && body.stream
    || recoveryMode && Array.isArray(body.messages) && !req.url.includes('count_tokens')) requests.push(body);
  if (replyFailure && body.tools?.some(t => t.name === 'Read')) {
    const failure = replyFailure(body);
    if (failure) {
      res.writeHead(failure.status, { 'Content-Type':'application/json', 'Retry-After':'0' });
      res.end(JSON.stringify({type:'error', error:{type:'api_error', message:failure.message}}));
      return;
    }
  }
  const held = holdRequest(body);
  if (held === true) return;
  if (held) await held;
  if (body.stream) lastPromptMessages = body.messages;
  const write = body.stream && body.tools?.some(tool => tool.name === 'Write') && pendingWrite;
  if (write) pendingWrite = null;
  let formToolCall;
  if (formMode && body.stream) {
    const userText = (body.messages ?? []).filter(m => m.role === 'user').flatMap(m =>
      typeof m.content === 'string' ? [m.content] : m.content.filter(c => c.type === 'text').map(c => c.text)).join('\n');
    const tag = [...userText.matchAll(/FORM-CASE=([a-z]+)/g)].at(-1)?.[1];
    const step = formSteps.get(tag);
    if (step === 'start' || step === 'discovered') {
      if (step === 'start' && !body.tools?.some(t => t.name === formTool)) {
        formSteps.set(tag, 'discovered');
        formToolCall = { name: 'ToolSearch', input: { query: 'select:' + formTool } };
      } else {
        formSteps.set(tag, 'requested');
        formToolCall = { name: formTool, input: { tag } };
      }
    }
  }
  if (planReviewMode && planStage && body.stream) {
    const text = JSON.stringify(body.messages);
    const file = /(?:create your plan at |plan file already exists at )([^"\n]*?\.md)/i.exec(text)?.[1];
    if (file && planStage === 'write') {
      fixturePlanFile = file;
      formToolCall = {name:'Write',input:{file_path:file,content:reviewText}};
      planStage = 'exit';
    } else if (planStage === 'revise' && fixturePlanFile) {
      formToolCall = {name:'Write',input:{file_path:fixturePlanFile,content:modelAnswer}};
      planStage = 'exit';
    } else if (planStage === 'exit' || planStage === 'discover') {
      if (body.tools?.some(t=>t.name==='ExitPlanMode')) {
        formToolCall = {name:'ExitPlanMode',input:{}};planStage='';
      } else if (planStage === 'exit') {
        formToolCall = {name:'ToolSearch',input:{query:'select:ExitPlanMode'}};planStage='discover';
      }
    }
  }
  const tool = formToolCall ?? (write ? { name: 'Write', input: write } : body.stream && pendingTool && body.tools?.some(t => t.name === pendingTool.name) ? pendingTool : undefined);
  if (tool === pendingTool) pendingTool = null;

  const message = { id: randomUUID(), type: 'message', role: 'assistant', model: body.model, content: [], usage: { input_tokens: nextInputTokens, output_tokens: 1 } };
  if (body.stream) nextInputTokens = 1;
  if (!body.stream) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ...message, content: [{ type: 'text', text: answer }], stop_reason: 'end_turn' })); return; }
  const response = recapMode && JSON.stringify(body.messages?.at(-1)).includes('会话回顾')
    ? '已将发布目标改为预览版，构建已验证。下一步等待审批后签名。' : modelAnswer ?? answer;
  const events = [
    { type: 'message_start', message },
    ...[tool, ...(tool?.following ?? [])].flatMap((item, index) => [
      { type: 'content_block_start', index, content_block: item ? {type:'tool_use', id:randomUUID(), name:item.name, input:{}} : {type:'text',text:''} },
      { type: 'content_block_delta', index, delta: item ? {type:'input_json_delta',partial_json:JSON.stringify(item.input)} : {type:'text_delta',text:response} },
      { type: 'content_block_stop', index },
    ]),
    { type: 'message_delta', delta: { stop_reason: tool ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 6 } },
    { type: 'message_stop' },
  ];
  res.setHeader('Content-Type', 'text/event-stream');
  res.end(events.map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''));
});
await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
let target, browser, page;
async function launch() {
  const id = randomUUID();
  target = await launchTestInstance({ run: { id, directory: root, home }, executable: process.env.MOSS_TEST_ELECTRON || path.join(ui, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),
    args: [ui], cwd: ui,
    env: terminalMode ? {...process.env,SHELL:'/bin/zsh'} : planReviewMode ? {...process.env, CLAUDE_CONFIG_DIR:path.join(root,"claude"), ENABLE_TOOL_SEARCH:"true"} : formMode ? { ...process.env, ENABLE_TOOL_SEARCH: 'true', MCP_ELICITATION_TIMEOUT: '12000' } : process.env,
    settings: { ...(recoveryMode ? {modelListMode:'manual', availableModels:['test-model','backup-model']} : {}), ...(formMode ? { mcp: { servers: { localform: { enabled: true, config: {
      type: 'stdio', command: process.execPath, args: [path.join(ui, 'tests/fixtures/mcp-form-server.mjs'), formLog, disconnectForm],
    } } } } } : {}), localModelEnabled: true, agentMode: 'local', language: 'chinese', model: 'test-model', apiKey: 'fixture', url: 'http://127.0.0.1:' + model.address().port + '/v1' },
    runtimeHome: process.env.MOSS_TEST_RUNTIME_HOME, prepareEnvironment: false, signal: new AbortController().signal, timeoutMs: 60000 });
  let chromium;
  try { ({ chromium } = await import('playwright')); }
  catch {
    const modules = path.resolve(ui, '../../moss-apps/node_modules/.bun');
    const installed = (await fs.readdir(modules)).filter(name => name.startsWith('playwright@')).sort().at(-1);
    ({ chromium } = await import(pathToFileURL(path.join(modules, installed, 'node_modules/playwright/index.mjs'))));
  }
  browser = await chromium.connectOverCDP(target.endpoint);
  page = browser.contexts().flatMap(ctx => ctx.pages()).find(p => p.url().includes(id));
  page.setDefaultTimeout(20000);
  await page.waitForSelector('button:visible');
}
async function openSession(title) {
  await page.reload();
  await page.getByText(title, { exact: true }).first().click();
}
async function capture(name) {
  if (!report) return;
  await fs.mkdir(report, { recursive: true });
  await page.screenshot({ animations: 'disabled', path: path.join(report, name + '.png') });
}
async function testSavingOff(off) {
  const { summary } = await page.evaluate(workspace => window.agentDesktop.createSession({
    workspace, title: '本地记录检查',
  }), workspace);
  await openSession(summary.title);
  const warning = page.getByRole('alert').filter({ hasText: 'CLAUDE_CODE_SKIP_PROMPT_HISTORY' });
  const prompt = '检查本次会话保存';
  await page.evaluate(payload => window.agentDesktop.send(payload), { sessionId: summary.id, prompt });
  await page.getByText(answer, { exact: true }).first().waitFor();
  await page.waitForFunction(async id => !(await window.agentDesktop.getSession({ sessionId: id })).busy, summary.id);
  const detail = await page.evaluate(id => window.agentDesktop.getSession({ sessionId: id }), summary.id);
  assert.equal(detail.transcriptSavingOff, off);
  assert.equal(await warning.count(), off ? 1 : 0);
  assert.equal(await page.getByRole('button', { name: '重试保存' }).count(), 0);
  assert.ok(detail.sessionId);
  const transcript = createDesktopDataPaths(home).sessionTranscriptPath(summary.id, detail.sessionId);
  const stored = await fs.readFile(transcript, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  assert.equal(stored.includes(prompt), !off);
  await capture(off ? '会话保存关闭' : '会话保存正常');
  console.log('PASS Electron transcript warning and actual transcript, saving off:', off);
}
async function testSessionFilter() {
  const create = async title => (await page.evaluate(p=>window.agentDesktop.createSession(p),{workspace,title})).summary;
  const [waiting,running,done,empty]=await Promise.all(['等待计划确认','运行样例','完成样例','空白样例'].map(create));
  const send=(sessionId,prompt,mode)=>page.evaluate(p=>window.agentDesktop.send(p),{sessionId,prompt,mode});
  await send(done.id,'完成一轮对话');await send(waiting.id,'给我一个待确认计划','plan');
  await openSession(done.title);
  const sidebar=page.locator('[data-sidebar-shell]').first();
  const title=s=>sidebar.getByText(s.title,{exact:true});
  await sidebar.getByRole('button',{name:'打开“完成样例”的会话设置',exact:true}).click();
  await page.getByRole('menuitem',{name:'置顶会话'}).click();
  let release;
  holdRequest=body=>body.stream&&JSON.stringify(body.messages?.at(-1)).includes('FILTER_HOLD')&&new Promise(r=>{release=r;});
  const run=send(running.id,'FILTER_HOLD');
  try {
    for(let i=0;i<300&&!release;i++)await page.waitForTimeout(50);
    assert.ok(release);
    const filter=sidebar.getByRole('button',{name:'按会话状态筛选'});
    const toggle=async label=>{await filter.click();await page.getByRole('menuitemcheckbox',{name:label}).click();await page.keyboard.press('Escape');await page.getByRole('menu').waitFor({state:'hidden'});};
    const count=requests.length;
    await toggle('等我处理');await title(waiting).waitFor();await title(running).waitFor({state:'hidden'});
    await toggle('工作中');await title(running).waitFor();await title(done).waitFor({state:'hidden'});
    await capture('04-会话状态筛选');
    await sidebar.getByPlaceholder('搜索会话...').fill('运行');await title(waiting).waitFor({state:'hidden'});
    assert.equal(requests.length,count);
    release();await run;await sidebar.getByText('没有符合条件的会话').waitFor();
    await sidebar.getByRole('button',{name:'清除筛选'}).click();
    await title(empty).waitFor();
    await toggle('已结束');await title(done).waitFor();await title(running).waitFor();await title(empty).waitFor({state:'hidden'});
    await sidebar.getByRole('region',{name:'置顶会话'}).getByText(done.title).waitFor();
    await page.evaluate(id=>window.agentDesktop.rejectPlan({sessionId:id}),waiting.id);
    await title(waiting).waitFor();
  } finally { holdRequest=()=>false;release?.();await run; }
  console.log('PASS Electron live multi-status filter, waiting/working/finished/empty, title search, pin and clear');
}

async function testPlanReview() {
  const create=async (title,permissionMode)=>(await page.evaluate(p=>window.agentDesktop.createSession(p),{workspace,title,permissionMode})).summary;
  const card=page.getByRole('region',{name:'计划评审'});
  const revised='已修订：先核对编码，再补充回归。';
  const review=async (permission=false) => {
    const pre=card.locator('pre');
    await pre.waitFor();
    assert.equal(await pre.innerText(),reviewText);
    const annotate=async (last,note)=>{
      await pre.evaluate((el,last)=>{
        const text=el.firstChild; const from=last?text.textContent.lastIndexOf('检查本地文件'):0;
        const range=document.createRange();range.setStart(text,from);range.setEnd(text,from+'检查本地文件'.length);
        getSelection().removeAllRanges();getSelection().addRange(range);
        el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
      },last);
      const field=card.getByRole('textbox',{name:'选段批注'});
      await field.fill(note);
      await field.dispatchEvent('keydown',{key:'Enter',isComposing:true});await field.dispatchEvent('keyup',{key:'Enter',isComposing:true});
      await card.getByRole('button',{name:'添加批注'}).click();
    };
    await annotate(false,'核对编码');await annotate(true,'补充回归');
    await card.getByRole('textbox',{name:'整体反馈'}).fill('优先兼容旧版本');
    assert.ok(await card.getByRole('button',{name:'批准并执行'}).isDisabled());
    await capture('03-计划选段反馈');
    modelAnswer=revised;
    if(permission) planStage='revise';
    await card.getByRole('button',{name:'反馈后继续规划'}).press('Enter');
  };
  const legacy=await create('原有待审计划','default');
  await openSession(legacy.title);modelAnswer=reviewText;
  const original=await page.evaluate(p=>window.agentDesktop.send(p),{sessionId:legacy.id,prompt:'制定检查方案',mode:'plan'});
  const version=original.pendingPlanApproval.requestedAt;
  let before=requests.length;
  pendingTool = {name:'Write',input:{file_path:path.join(workspace,'must-not-write.txt'),content:'unexpected'}};
  await review();
  await card.getByRole('alert').waitFor();
  await assert.rejects(fs.stat(path.join(workspace,'must-not-write.txt')), {code:'ENOENT'});
  assert.equal(await card.locator('pre').innerText(),reviewText);
  before=requests.length;
  await card.getByRole('button',{name:'反馈后继续规划'}).click();
  await card.locator('pre').filter({hasText:revised}).waitFor();
  assert.equal(requests.length,before+1);
  assert.ok(JSON.stringify(requests.at(-1).messages).includes('优先兼容旧版本'));
  await assert.rejects(page.evaluate(p=>window.agentDesktop.rejectPlan(p),{sessionId:legacy.id,requestedAt:version,feedback:'过期批注'}),/计划已更新/);
  await card.getByRole('button',{name:'退回计划'}).click();await card.waitFor({state:'hidden'});
  const normal=await create('权限计划评审','plan');await openSession(normal.title);
  planStage='write';
  const field=page.locator('[data-session-composer-input]');await field.fill('审核计划原文');await field.press('Enter');
  await review(true);
  await card.locator('pre').filter({hasText:revised}).waitFor();
  assert.ok(await card.getByRole('button',{name:'批准并执行'}).isEnabled());
  await card.getByRole('button',{name:'退回计划'}).click();
  await card.waitFor({state:'hidden'});
  for(let n=0;n<200&&!requests.some(r=>r.messages?.some(m=>Array.isArray(m.content)&&m.content.some(b=>b.type==='tool_result'&&JSON.stringify(b).includes('补充回归'))));n++) await page.waitForTimeout(50);
  const results=requests.flatMap(r=>r.messages??[]).flatMap(m=>Array.isArray(m.content)?m.content:[])
    .filter(b=>b.type==='tool_result'&&JSON.stringify(b).includes('优先兼容旧版本'));
  assert.ok(results.some(b=>b.is_error && JSON.stringify(b).includes('核对编码') && JSON.stringify(b).includes('补充回归')));
  console.log('PASS Electron plan selection, repeated text, IME, two distinct paths, single revision and stale rejection');
}

async function testSuggestedSession() {
  const create = async p => (await page.evaluate(p => window.agentDesktop.createSession(p),p)).summary;
  const sessions = () => page.evaluate(() => window.agentDesktop.listSessions());
  const source = await create({workspace, title:'建议来源', permissionMode:'default'});
  await create({workspace,title:'对照权限',permissionMode:'bypassPermissions'});
  await openSession(source.title);
  const count = (await sessions()).length;
  const prompt = '检查 docs/changes.md 并列出需要补充的示例';
  pendingTool = {name:'suggestSession',input:{title:'补充变更示例',prompt}};
  await page.evaluate(p => window.agentDesktop.send(p),{sessionId:source.id,prompt:'CURRENT_ONLY_SENTINEL'});
  const card = page.getByRole('region',{name:'建议的后续任务'});
  await card.getByText(prompt).waitFor();
  assert.equal((await sessions()).length,count);
  await capture('02-建议的后续任务');
  const toolUseId = await card.getAttribute('data-tool-use-id');
  const first = requests.length;
  const start = card.getByRole('button',{name:'在新会话开始'});
  // Two click events arriving before React has painted the disabled button.
  await start.evaluate(el=>{el.click();el.click();});
  await page.getByText(prompt,{exact:true}).first().waitFor();
  for(let n=0;n<300 && requests.length===first;n++) await page.waitForTimeout(50);
  const target = (await sessions()).find(x=>x.title==='补充变更示例');
  assert.ok(target);
  assert.equal(target.permissionMode,source.permissionMode);
  assert.equal(target.workspace,source.workspace);
  assert.equal((await sessions()).length,count+1);
  assert.equal(requests.slice(first).filter(r=>JSON.stringify(r.messages).includes(prompt)).length,1);
  assert.ok(!JSON.stringify(requests.slice(first).map(r=>r.messages)).includes('CURRENT_ONLY_SENTINEL'));
  await openSession(source.title);
  await card.getByRole('button',{name:'已启动会话'}).waitFor();
  const replay=await page.evaluate(p=>window.agentDesktop.startSuggestedSession(p),{sessionId:source.id,toolUseId});
  assert.equal(replay.sessionId,target.id);assert.equal((await sessions()).length,count+1);
  assert.equal(requests.length,first+1);
  const project = await page.evaluate(workspace=>window.agentDesktop.createProject({name:'建议项目',workspaces:[workspace],mode:'chat'}),workspace);
  const projectSource = await create({projectId:project.id, workspace, title:'项目建议来源', permissionMode:'default'});
  await create({projectId:project.id, workspace, title:'项目对照会话',permissionMode:'bypassPermissions'});
  pendingTool={name:'suggestSession',input:{title:'项目后续检查',prompt:'独立验证项目文档'}};
  await page.evaluate(p=>window.agentDesktop.send(p),{sessionId:projectSource.id,prompt:'项目内建议'});
  const call=await page.evaluate(async id=>(await window.agentDesktop.getSession({sessionId:id})).history
    .flatMap(e=>Array.isArray(e.message?.content)?e.message.content:[]).find(b=>b.name==='suggestSession').id,projectSource.id);
  const payload={sessionId:projectSource.id,toolUseId:call};
  const startProject=()=>page.evaluate(p=>window.agentDesktop.startSuggestedSession(p),payload);
  await fs.rename(workspace,workspace+'-offline');
  try { await assert.rejects(startProject(),/工作目录/); } finally {await fs.rename(workspace+'-offline',workspace);}
  const [projectTarget,again]=await Promise.all([startProject(),startProject()]);
  assert.equal(projectTarget.sessionId,again.sessionId);
  const created=await page.evaluate(id=>window.agentDesktop.getSession({sessionId:id}),projectTarget.sessionId);
  assert.equal(created.projectId,project.id);assert.equal(created.permissionMode,projectSource.permissionMode);
  assert.equal(created.history.filter(e=>e.type==='user' && e.clientMessageId===projectTarget.sessionId).length,1);
  console.log('PASS Electron explicit suggestion, inherited project/mode/workspace, isolated initial request, failed start retry, concurrent starts and reload');
}

async function testFailurePreview() {
  const session = (await page.evaluate(p => window.agentDesktop.createSession(p), {
    workspace, title: '失败输出验收', permissionMode: 'bypassPermissions',
  })).summary;
  await openSession(session.title);
  const setup = Array.from({length:44}, (_,i) => 'preparing ' + i + ' ' + '.'.repeat(91));
  const log = [...setup, 'PASS error handling passed', 'FAILED - RETRYING test_preview', 'FAIL test_choice',
    '  expected 2, received 1', ...Array.from({length:9}, (_,i) => 'detail ' + i), '1 failed'].join('\n');
  await fs.writeFile(path.join(workspace, 'fixture-output.txt'), log + '\n');
  for (const failure of [true, false]) {
    pendingTool = {name:'Bash',input:{command:'cat fixture-output.txt' + (failure ? ' && exit 1' : ''), description:'读取本地测试输出'}};
    await page.evaluate(p => window.agentDesktop.send(p), {sessionId:session.id,prompt:failure ? '运行失败样例' : '运行成功样例'});
    const row = page.locator('[data-tool-use-id]').last();
    const toggle = row.locator('button[aria-expanded]').first();
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
    const preview = row.locator('pre').first();
    if (failure) {
      assert.equal(await preview.innerText(), 'FAIL test_choice\n  expected 2, received 1\n1 failed');
      await capture('01-失败命令预览');
      await row.getByRole('button', {name:/click to expand/}).click();
      assert.ok((await preview.innerText()).includes(log));
      const copy = row.getByRole('button',{name:/复制/}).first();
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{writeText: async value => {window.copiedFixture = value;}}}));
      await copy.click();
      assert.ok((await page.evaluate(() => window.copiedFixture)).includes(log));
    } else assert.ok((await preview.innerText()).startsWith('preparing 0'));
  }
  console.log('PASS Electron failed command preview, full output, clipboard and successful command');
}

async function testRecap() {
  const send = (id, prompt) => page.evaluate(({ id, prompt }) => window.agentDesktop.send({ sessionId: id, prompt }), { id, prompt });
  const input = () => page.locator('[data-session-composer-input]');
  const panel = () => page.getByRole('region', { name: '会话回顾' });
  const menu = async () => {
    await page.getByRole('button', { name: '打开会话操作' }).click();
    await page.getByRole('menuitem', { name: '回顾会话' }).click();
  };
  const slash = async () => { await input().fill('/recap'); await input().press('Enter'); };
  const recaps = () => requests.filter(body => JSON.stringify(body.messages.at(-1)).includes('会话回顾'));
  const create = async options => (await page.evaluate(payload => window.agentDesktop.createSession(payload), options)).summary;
  const work = await create({ title: '工作回顾验收', workspace });
  await openSession(work.title);
  await slash();
  await panel().getByText('还没有可回顾的已完成对话。').waitFor();
  assert.equal(requests.length, 0);
  const goal = '最初计划正式发布';
  const correction = '纠正目标，只发布预览版';
  const waiting = '构建已验证，签名等待审批';
  const prompts = [goal, correction, ...Array.from({ length: 15 }, (_, i) => '检查记录 ' + i), waiting];
  for (const prompt of prompts) await send(work.id, prompt);
  assert.equal(recaps().length, 0);
  await input().fill('保留我的草稿');
  await menu();
  await panel().getByText('已将发布目标改为预览版', { exact: false }).waitFor();
  assert.equal(await input().inputValue(), '保留我的草稿');
  assert.equal(recaps().length, 1);
  const body = recaps()[0];
  assert.equal(body.model, 'test-model');
  assert.deepEqual(body.tools ?? [], []);
  assert.ok(body.messages.length > 30);
  for (const fact of [goal, correction, waiting]) assert.ok(JSON.stringify(body.messages).includes(fact));
  await capture('手动会话回顾');
  await panel().getByRole('button', { name: '关闭回顾' }).click();
  await slash();
  await panel().getByText('已将发布目标改为预览版', { exact: false }).waitFor();
  assert.equal(recaps().length, 1);
  const title = await page.evaluate(async id => (await window.agentDesktop.getSession({ sessionId: id })).title, work.id);
  await browser.close(); await target.close(); await launch(); await openSession(title);
  // Restoration is asynchronous. The saved recap is available before a refresh.
  await panel().getByText('已将发布目标改为预览版', { exact: false }).waitFor();
  assert.equal(recaps().length, 1);
  await panel().getByRole('button', { name: '重新生成' }).click();
  for (let i = 0; i < 400 && recaps().length < 2; i++) await new Promise(r => setTimeout(r, 25));
  await panel().getByText('已将发布目标改为预览版', { exact: false }).waitFor();
  assert.equal(recaps().length, 2);
  assert.ok(JSON.stringify(recaps()[1].messages).includes(correction));
  const plain = await create({ title: '轻量回顾验收', workModeId: 'conversation' });
  await openSession(plain.title);
  await send(plain.id, '核对轻量对话');
  holdRequest = body => JSON.stringify(body.messages?.at(-1)).includes('会话回顾');
  await slash();
  await panel().getByRole('button', { name: '取消回顾' }).waitFor();
  for (let i = 0; i < 400 && recaps().length < 3; i++) await new Promise(r => setTimeout(r, 25));
  assert.equal(recaps().length, 3);
  await panel().getByRole('button', { name: '取消回顾' }).click();
  await panel().waitFor({ state: 'hidden' });
  holdRequest = () => false;
  await menu();
  await panel().getByText('已将发布目标改为预览版', { exact: false }).waitFor();
  assert.equal(recaps().length, 4);
  assert.ok(!JSON.stringify(recaps().at(-1).messages).includes(goal));
  const detail = await page.evaluate(id => window.agentDesktop.getSession({ sessionId: id }), plain.id);
  const saved = event => event.type === 'system' && event.subtype === 'away_summary';
  assert.ok(detail.history.some(event => saved(event) && event.content.includes('已将发布目标改为预览版')));
  assert.ok(!JSON.stringify(detail.history.filter(event => !saved(event))).includes('已将发布目标改为预览版'));
  const next = '回顾之后继续轻量对话';
  await send(plain.id, next);
  const after = requests.find(body => JSON.stringify(body.messages).includes(next));
  assert.ok(after);
  assert.ok(!JSON.stringify(after.messages).includes('已将发布目标改为预览版'));
  console.log('PASS Electron manual recap: both modes and entry points, empty, 18 turns, corrected goal, current model, no tools, cache, restore, cancel, retry, draft and transcript isolation');
}

async function testReplySelection() {
  const create = async payload => (await page.evaluate(p => window.agentDesktop.createSession(p), payload)).summary;
  const session = await create({ workspace, title: '引用验收' });
  await openSession(session.title);
  await page.evaluate(id => window.agentDesktop.send({ sessionId: id, prompt: '请给出进展' }), session.id);
  const main = page.locator('[data-session-composer-input]');
  const side = page.getByRole('textbox', { name: '侧问内容' });
  const reply = page.getByText(answer, { exact: true }).first();
  const button = name => page.getByRole('button', { name, exact: true });
  const select = async (menu = false) => {
    await reply.scrollIntoViewIfNeeded();
    const rect = await reply.evaluate(el => {
      const r = document.createRange(); r.selectNodeContents(el);
      return r.getBoundingClientRect().toJSON();
    });
    const y = rect.top + rect.height / 2;
    await page.mouse.move(rect.left + 1, y); await page.mouse.down();
    await page.mouse.move(rect.right - 1, y, { steps: 8 }); await page.mouse.up();
    assert.equal(await page.evaluate(() => getSelection().toString()), answer);
    if (menu) await page.mouse.click(rect.left + 3, y, { button: 'right' });
  };
  const busyPrompt = '保持主任务执行中';
  let release;
  holdRequest = body => body.stream && JSON.stringify(body.messages?.at(-1)).includes(busyPrompt)
    && !release && new Promise(resolve => { release = resolve; });
  await main.fill(busyPrompt); await main.press('Enter');
  for (let i = 0; i < 500 && !release; i++) await new Promise(r => setTimeout(r, 30));
  assert.ok(release);
  await main.evaluate(el => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['content'], 'selection-fixture.txt', { type: 'text/plain' }));
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  });
  const attachment = page.getByText('selection-fixture.txt', { exact: false }).first();
  await attachment.waitFor();
  const before = requests.length;
  await main.fill('保留主草稿');
  await select();
  await capture('选中回答');
  await button('引用').click();
  const expected = '保留主草稿\n\n> ' + answer + '\n';
  assert.equal(await main.inputValue(), expected);
  await select(true);
  await button('复制选中内容').waitFor();
  await button('侧问选区').click();
  assert.equal(await side.inputValue(), '> ' + answer + '\n');
  await side.fill('保留侧问草稿');
  await button('收起侧问').click();
  await select();
  await button('侧问选区').click();
  assert.equal(await side.inputValue(), '保留侧问草稿\n\n> ' + answer + '\n');
  assert.equal(await main.inputValue(), expected);
  assert.equal(requests.length, before);
  await capture('选区侧问草稿');
  await button('发送侧问').click();
  await page.getByText('已回答', { exact: true }).waitFor();
  assert.equal(requests.length, before + 1);
  assert.ok(JSON.stringify(requests.at(-1).messages).includes('保留侧问草稿'));
  await button('收起侧问').click();
  assert.equal(await main.inputValue(), expected);
  await attachment.waitFor();
  assert.ok(await page.evaluate(async id => (await window.agentDesktop.getSession({ sessionId: id })).busy, session.id));
  holdRequest = () => false; release();
  const plain = await create({ title: '轻量引用', workModeId: 'conversation' });
  await openSession(plain.title);
  assert.equal(await main.inputValue(), '');
  await page.evaluate(id => window.agentDesktop.send({ sessionId: id, prompt: '新的会话' }), plain.id);
  await select();
  await button('引用').waitFor();
  assert.equal(await button('侧问选区').count(), 0);
  await page.keyboard.press('Escape');
  await button('引用').waitFor({ state: 'hidden' });
  console.log('PASS Electron reply selection: real drag, first click, context menu, existing drafts, explicit side submission, session isolation and conversation mode');
}

async function testConversationStep() {
  const create = async title => (await page.evaluate(title =>
    window.agentDesktop.createSession({ title, workModeId: 'conversation' }), title)).summary;
  const neighbor = await create('相邻草稿会话');
  const session = await create('提问导航验收');
  await openSession(session.title);
  const questions = ['当前的迁移范围有哪些？', '哪些地方会影响历史会话？', '先看客户端的改动。', '需要覆盖哪些边界？', '怎么验证草稿保留？', '整理一下验收记录。'];
  const longHistory = Array.from({ length: 90 }, (_, n) => '第' + n + '段 ' + '供导航验收的长回复。'.repeat(30));
  modelAnswer = [...longHistory, '### 桌面验收记录', '1. 从末尾逐个回到较早的提问。\n2. 打开会话查找，检查方向键焦点。\n3. 切到相邻会话，再返回检查草稿。',
    '### 复核范围', '本次使用本地会话，检查编辑中的草稿、已加载的历史和会话顺序。', '### 下一步', '逐项核对实际窗口中的操作结果。'].join('\n\n');
  for (const prompt of questions) await page.evaluate(p => window.agentDesktop.send(p), { sessionId: session.id, prompt });
  modelAnswer = undefined;
  const before = requests.length;
  const scroller = page.locator('[data-virtuoso-scroller]').first();
  const composer = page.locator('[data-session-composer-input]');
  const toolbar = page.getByRole('button', { name: '打开会话操作' });
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
  const key = dir => modifier + '+Alt+Arrow' + (dir === 1 ? 'Down' : 'Up');
  const atPrompt = text => page.waitForFunction(text => {
    const row = document.querySelector('[data-highlighted=true]');
    if (!row || !row.innerText.includes(text)) return false;
    const bounds = row.getBoundingClientRect();
    const view = row.closest('[data-virtuoso-scroller]').getBoundingClientRect();
    return bounds.top < view.bottom && bounds.bottom > view.top;
  }, text);
  const focusItem = async name => {
    const item = page.getByRole('menuitem', { name, exact: true });
    for (let i = 0; i < 20 && !await item.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('ArrowDown');
    assert.ok(await item.evaluate(el => el === document.activeElement), 'keyboard reaches ' + name);
    return item;
  };
  const menu = async () => {
    await toolbar.press('Enter');
    const parent = await focusItem('会话导航');
    await parent.press('ArrowRight');
    await page.getByRole('menu', { name: '会话导航' }).waitFor();
  };
  await page.getByText(questions[0], { exact: true }).waitFor({ state: 'detached' });
  await menu();
  assert.equal(await page.getByRole('menuitem', { name: '上一个会话' }).getAttribute('aria-disabled'), 'true');
  await capture('05-提问和会话导航');
  await page.getByRole('menuitem', { name: '上一个提问' }).press('Enter');
  await atPrompt(questions.at(-1));
  await page.getByRole('menu').first().waitFor({ state: 'detached' });
  for (const prompt of questions.slice(0, -1).reverse()) {
    await page.keyboard.press(key(-1));
    await atPrompt(prompt);
  }
  await page.keyboard.press(key(-1));
  await page.waitForFunction(() => document.querySelector('[data-virtuoso-scroller]').scrollTop === 0);
  for (const prompt of questions.slice(1)) {
    await page.keyboard.press(key(1));
    await atPrompt(prompt);
  }
  await page.keyboard.press(key(1));
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-virtuoso-scroller]');
    return el.scrollHeight - el.clientHeight - el.scrollTop < 2;
  });
  await page.keyboard.press(key(-1));
  await atPrompt(questions.at(-1));

  await composer.fill('切换后保留的草稿');
  const beforeEditKey = await scroller.evaluate(el => el.scrollTop);
  await composer.press(key(1));
  assert.equal(await scroller.evaluate(el => el.scrollTop), beforeEditKey);
  await composer.press(modifier + '+f');
  const find = page.getByRole('textbox', { name: '查找会话正文' });
  await find.press(key(-1));
  assert.equal(await scroller.evaluate(el => el.scrollTop), beforeEditKey);
  await find.press('Escape');
  await composer.press(modifier + '+k');
  const search = page.getByRole('dialog', { name: '搜索所有会话' });
  await search.getByRole('button', { name: '关闭搜索' }).press(key(-1));
  assert.equal(await scroller.evaluate(el => el.scrollTop), beforeEditKey);
  await search.getByRole('button', { name: '关闭搜索' }).click();
  const ignoredComposition = await toolbar.evaluate((el, mac) => el.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowUp', altKey: true, metaKey: mac, ctrlKey: !mac, isComposing: true, bubbles: true, cancelable: true,
  })), modifier === 'Meta');
  assert.ok(ignoredComposition);
  assert.equal(await scroller.evaluate(el => el.scrollTop), beforeEditKey);

  await menu();
  await (await focusItem('下一个会话')).press('Enter');
  await page.locator('span[title="' + neighbor.title + '"]').first().waitFor();
  assert.equal(await composer.inputValue(), '');
  await composer.fill('相邻会话自己的草稿');
  await menu();
  assert.equal(await page.getByRole('menuitem', { name: '下一个会话' }).getAttribute('aria-disabled'), 'true');
  await (await focusItem('上一个会话')).press('Enter');
  await page.locator('span[title="' + session.title + '"]').first().waitFor();
  await page.waitForFunction(() => document.querySelector('[data-session-composer-input]').value === '切换后保留的草稿');
  assert.equal(requests.length, before);
  console.log('PASS Electron conversation navigation: keyboard menu, six virtualized prompts, both scroll boundaries, composer and search focus, modal and IME handling, session boundaries, draft restoration, no model requests');
}

async function testSessionFind() {
  const session = (await page.evaluate(() => window.agentDesktop.createSession({ title: '会话查找验收', workModeId: 'conversation' }))).summary;
  await openSession(session.title);
  const send = prompt => page.evaluate(({ id, prompt }) => window.agentDesktop.send({ sessionId: id, prompt }), { id: session.id, prompt });
  modelAnswer = ['开头 **Fo**o；第二个 foo。', '```js', ...Array.from({ length: 40 }, (_, i) => 'line' + i), '深处命中', '```'].join('\n');
  await send('开头正文');
  modelAnswer = undefined;
  for (let i = 0; i < 5; i++) await send(i + ' 长段落 ' + '占位文字'.repeat(6600));
  const main = page.locator('[data-session-composer-input]');
  await main.focus();
  const early = page.getByText('开头正文', { exact: true });
  await early.waitFor({ state: 'detached' });
  const before = requests.length;
  await page.keyboard.press('Meta+f');
  const input = page.getByRole('textbox', { name: '查找会话正文' });
  const mark = page.locator('mark[data-session-find-hit]');
  await input.fill('foo');
  await page.getByText('1/2', { exact: true }).waitFor();
  await mark.nth(1).waitFor();
  assert.deepEqual(await mark.allTextContents(), ['Fo', 'o']);
  await input.press('Enter');
  await page.getByText('2/2', { exact: true }).waitFor();
  assert.equal(await mark.first().textContent(), 'foo');
  await input.press('Enter'); await page.getByText('1/2', { exact: true }).waitFor();
  await input.press('Shift+Enter'); await page.getByText('2/2', { exact: true }).waitFor();
  await input.fill('深处命中');
  await mark.filter({ hasText: '深处命中' }).waitFor();
  await capture('会话内查找折叠代码');
  await input.fill('未见结果');
  await page.getByText('无匹配', { exact: true }).waitFor();
  assert.equal(requests.length, before);
  modelAnswer = '补充：未见结果';
  await send('增加最新回答');
  await mark.filter({ hasText: '未见结果' }).waitFor();
  await input.press('Escape');
  assert.ok(await main.evaluate(el => el === document.activeElement));
  assert.equal(await mark.count(), 0);
  await page.getByRole('button', { name: '在当前会话中查找' }).click();
  await input.fill('开头正文');
  await mark.filter({ hasText: '开头正文' }).waitFor();
  console.log('PASS Electron session find: unmounted history, cross-inline and repeated hits, wrap both directions, hidden code, live update, user and assistant bodies, no model requests, focus restoration');
}

async function testMcpForm() {
  const fixture = path.join(ui, 'tests/fixtures/mcp-form-server.mjs');
  const quoteArg = value => "'" + value.replaceAll("'", "'\\''") + "'";
  const config = path.join(workspace, '.moss');
  await fs.mkdir(config, { recursive: true });
  await fs.writeFile(path.join(config, 'settings.json'), JSON.stringify({ hooks: { Elicitation: [
    { matcher: 'localform', hooks: [{ type: 'command', command: [process.execPath, fixture, '--hook'].map(quoteArg).join(' ') }] },
  ] } }));
  const create = async title => (await page.evaluate(p => window.agentDesktop.createSession(p), { workspace, title, permissionMode: 'bypassPermissions' })).summary;
  const records = async () => (await fs.readFile(formLog, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map(s => JSON.parse(s));
  const until = async (test, label) => {
    const end = Date.now() + 40000;
    while (!await test()) {
      if (Date.now() > end) throw new Error(label);
      await new Promise(r => setTimeout(r, 50));
    }
  };
  const pending = () => page.evaluate(() => window.agentDesktop.ipcInvoke('agent:list-pending-questions'));
  const sendCase = async (session, tag) => {
    formSteps.set(tag, 'start');
    await page.evaluate(({ id, tag }) => { void window.agentDesktop.send({ sessionId: id, prompt: 'FORM-CASE=' + tag }).catch(() => {}); }, { id: session.id, tag });
  };
  const start = async (session, tag) => {
    await sendCase(session, tag);
    await until(async () => (await pending()).some(q => q.sessionId === session.id && q.mcpForm?.message.endsWith(' ' + tag)), 'No form for ' + tag);
    return (await pending()).find(q => q.sessionId === session.id && q.mcpForm);
  };
  const receipt = async (tag, action) => {
    await until(async () => (await records()).some(r => r.event === 'reply' && r.tag === tag && r.result?.action === action), tag + ' ' + action);
    const replies = (await records()).filter(r => r.event === 'reply' && r.tag === tag);
    assert.equal(replies.length, 1);
    return replies[0];
  };
  const a = await create('表单验收甲'), b = await create('表单验收乙');
  await openSession(a.title);
  await resizeDesktopWindow(target, page, { width: 860, height: 620 });
  const qa = await start(a, 'accept'), qb = await start(b, 'decline');
  assert.notEqual(qa.requestId, qb.requestId);
  const submit = p => page.evaluate(p => window.agentDesktop.answerQuestion(p), p);
  const address = { sessionId: a.id, requestId: qa.requestId };
  await assert.rejects(submit({ sessionId: b.id, requestId: qa.requestId, formContent: {} }), /does not belong/);
  await assert.rejects(submit({ ...address, formContent: {} }), /必填/);
  const card = page.getByRole('form', { name: 'MCP 工具表单' });
  await card.getByLabel('颜色', { exact: false }).selectOption('blue');
  await card.getByLabel('数量', { exact: false }).fill('3');
  await card.getByLabel('通知').uncheck();
  await card.getByRole('checkbox', { name: 'x', exact: true }).uncheck();
  await page.getByText(b.title, { exact: true }).first().click();
  await card.getByText('填写本地工具参数 decline').waitFor();
  await page.getByText(a.title, { exact: true }).first().click();
  assert.equal(await card.getByLabel('数量', { exact: false }).inputValue(), '3');
  assert.equal(await card.getByLabel('颜色', { exact: false }).inputValue(), 'blue');
  await card.getByRole('checkbox', { name: 'a', exact: true }).check();
  await card.getByRole('button', { name: '提交表单' }).click();
  await card.getByRole('alert').filter({ hasText: '至少选择 2 项' }).waitFor();
  await card.getByRole('checkbox', { name: 'c', exact: true }).check();
  assert.equal(await card.getByRole('alert').count(), 0);
  const submitButton = card.getByRole('button', { name: '提交表单' });
  await submitButton.scrollIntoViewIfNeeded();
  for (const button of [submitButton, card.getByRole('button', { name: '拒绝填写' })]) {
    assert.ok(await button.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }));
  }
  await capture('本地MCP表单');
  await card.getByRole('button', { name: '提交表单' }).click();
  const accepted = await receipt('accept', 'accept');
  assert.deepEqual(accepted.result.content, { color: 'blue', count: 3, confirmed: false, tags: ['a', 'c'], notify: false, later: [], when: '2026-12-11T09:12:31.000Z' });
  await assert.rejects(submit({ ...address, formContent: accepted.result.content }), /no longer pending/);
  await openSession(b.title);
  await card.getByRole('button', { name: '拒绝填写' }).click();
  const declined = await receipt('decline', 'decline');
  assert.notEqual(declined.pid, accepted.pid);
  await until(() => requests.some(body => JSON.stringify(body.messages.at(-1)).includes('local form receipt accept')), 'original tool returned to model');
  await start(b, 'stop');
  await page.getByRole('button', { name: '停止', exact: true }).click();
  await receipt('stop', 'cancel');
  await card.waitFor({ state: 'hidden' });
  await start(a, 'timeout');
  await receipt('timeout', 'cancel');
  assert.ok(!(await pending()).some(q => q.sessionId === a.id));
  await start(b, 'disconnect');
  await fs.writeFile(disconnectForm, '');
  await until(async () => !(await pending()).some(q => q.sessionId === b.id), 'disconnected request withdrawn');
  await start(b, 'reconnect');
  await card.getByRole('button', { name: '拒绝填写' }).click();
  assert.notEqual((await receipt('reconnect', 'decline')).pid, declined.pid);
  const observed = await page.evaluateHandle(() => {
    const requests = [];
    window.agentDesktop.onQuestionRequest(q => requests.push(q.mcpForm?.message));
    return requests;
  });
  await sendCase(a, 'hook');
  const handled = await receipt('hook', 'decline');
  assert.ok(handled && !(await observed.jsonValue()).includes('填写本地工具参数 hook'));
  await observed.dispose();
  console.log('PASS Electron MCP forms: real stdio tool completion, typed accept, required fields, multi-select validation, decline, duplicate and foreign responses, same RPC ID in two sessions, Stop, timeout, reconnect and hook short circuit');
}

async function testTerminalCommands() {
  const create = async title => (await page.evaluate(p=>window.agentDesktop.createSession(p),{title,workspace,permissionMode:'bypassPermissions'})).summary;
  const primary = await create('终端分享验收'), foreign = await create('隔离终端');
  await openSession(primary.title);
  const term = async session => {
    const prior = new Set(browser.contexts().flatMap(c=>c.pages()));
    await page.evaluate(id=>window.agentDesktop.ipcInvoke('terminal:open',{sessionId:id,action:'terminal'}),session.id);
    let target;
    for (let i=0;i<300 && !target;i++) {
      target=browser.contexts().flatMap(c=>c.pages()).find(p=>!prior.has(p) && p.url().includes('window=terminal'));
      if (!target) await page.waitForTimeout(50);
    }
    assert.ok(target,'missing terminal window');
    await target.getByText('运行中',{exact:true}).waitFor();
    await target.evaluate(() => {
      window.shellEventTail = '';
      window.mossTerminal.onData(({data})=>{ window.shellEventTail = (window.shellEventTail + data).slice(-8192); });
    });
    return target;
  };
  const command = async (target,line,marker) => {
    const input = target.locator('.xterm-helper-textarea');
    await input.pressSequentially(line); await input.press('Enter');
    for (let i=0;i<400;i++) {
      if (await fs.stat(path.join(workspace,marker)).then(()=>true,()=>false)) return;
      await page.waitForTimeout(50);
    }
    throw new Error('Terminal command did not run: '+marker);
  };
  const a = await term(primary), b = await term(foreign);
  await command(b,'print FOREIGN_OUTPUT; touch foreign-ran','foreign-ran');
  await command(a,'print FAILED_TEST; touch failed-ran; false','failed-ran');
  await a.waitForFunction(()=>window.shellEventTail.includes(';E;1\x07'));
  await fs.writeFile(path.join(workspace,'later.txt'),'AFTER_APPROVAL_MARKER\n');
  await command(a,'print RUNNING_BUILD; touch running; while [[ ! -f release ]]; do sleep 0.1; done; cat later.txt; touch done','running');
  const ask = async () => {
    pendingTool = {name:'getTerminalCommands',input:{}};
    return page.evaluate(p=>window.agentDesktop.send(p),{sessionId:primary.id,prompt:'检查刚才的终端命令'});
  };
  const last = () => requests.at(-1).messages.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(b=>b.type==='tool_result').at(-1);
  const review = page.getByText('分享近期终端命令和输出？',{exact:true});
  const first = ask();
  await review.waitFor();
  const card = page.locator('section').filter({has:review}).last();
  const frozen = await card.locator('pre').innerText();
  const snapshot = JSON.parse(frozen);
  assert.equal(snapshot.commands.length,2); assert.equal(snapshot.commands[0].running,true);
  assert.equal(snapshot.commands[1].exitCode,1); assert.match(snapshot.commands[1].output,/FAILED_TEST/);
  assert.doesNotMatch(frozen,/FOREIGN_OUTPUT|AFTER_APPROVAL_MARKER/);
  await capture('05-终端分享审批');
  await fs.writeFile(path.join(workspace,'release'),'');
  for (let i=0;i<300 && !(await fs.stat(path.join(workspace,'done')).catch(()=>null));i++) await page.waitForTimeout(50);
  await card.getByRole('button',{name:'分享一次',exact:true}).click(); await first;
  const content = last().content;
  assert.deepEqual(JSON.parse(typeof content === 'string' ? content : content[0].text),snapshot);
  await page.getByText('近期终端命令 · 2 条',{exact:true}).last().click();
  await page.getByText(/终端分享验收 · 退出码 1/).last().waitFor();
  await capture('05-已分享的终端结果');
  const second = ask(); await review.waitFor();
  assert.match(await card.locator('pre').innerText(),/AFTER_APPROVAL_MARKER/);
  await card.getByRole('button',{name:'拒绝',exact:true}).click(); await second;
  assert.ok(last().is_error); assert.doesNotMatch(JSON.stringify(last()),/AFTER_APPROVAL_MARKER/);
  const stale = ask(); await review.waitFor();
  await a.close();
  await card.getByRole('button',{name:'分享一次',exact:true}).click(); await stale;
  assert.ok(last().is_error); assert.doesNotMatch(JSON.stringify(last()),/AFTER_APPROVAL_MARKER/);
  await ask();
  assert.match(JSON.stringify(last().content),/commands/);
  assert.doesNotMatch(JSON.stringify(last().content),/FAILED_TEST|FOREIGN_OUTPUT|AFTER_APPROVAL_MARKER/);
  console.log('PASS Electron two real zsh terminals, scoped command history, failed exit, running output, one-time frozen approval, denial and close');
}

async function testReplyRecovery() {
  const create = async title => (await page.evaluate(args => window.agentDesktop.createSession(args), {workspace,title})).summary;
  const send = (sessionId, prompt, extra = {}) => page.evaluate(args => window.agentDesktop.send(args), {sessionId,prompt,...extra});
  const retry = page.getByRole('button', {name:'再试一次', exact:true});
  const switchModel = page.getByRole('button', {name:'切换模型', exact:true});
  const session = await create('模型故障恢复');
  await openSession(session.title);
  const marker = path.join(workspace, 'write-count');
  pendingTool = {name:'Bash', input:{command:'echo once >> write-count', description:'记录一次执行'}};
  replyFailure = body => JSON.stringify(body.messages).includes('tool_result') && body.messages.some(m =>
    Array.isArray(m.content) && m.content.some(b => b.type === 'tool_result')) ? {status:503,message:'fixture service unavailable'} : null;
  await send(session.id, '记录一次执行后继续');
  await retry.waitFor();
  await capture('模型失败后重试');
  const failed = await page.evaluate(async id => (await window.agentDesktop.getSession({sessionId:id})).history
    .findLast(e => e.type === 'assistant' && e.error === 'server_error')?.uuid, session.id);
  assert.ok(failed);
  const other = await create('其他会话');
  await openSession(other.title);
  assert.equal(await retry.count(), 0);
  await openSession(session.title);
  await retry.waitFor();
  await page.locator('[data-session-composer-input]').fill('保留正在写的草稿');
  const before = requests.length;
  replyFailure = undefined;
  await retry.evaluate(button => { button.click(); button.click(); });
  await page.getByText(answer,{exact:true}).last().waitFor();
  await retry.waitFor({state:'hidden'});
  const resumed = requests.slice(before).filter(b => b.tools?.some(t => t.name === 'Read'));
  assert.equal(resumed.length, 1);
  assert.match(JSON.stringify(resumed[0].messages.at(-1)),/从中断处继续/);
  assert.match(JSON.stringify(resumed[0].messages),/tool_result/);
  assert.equal(await fs.readFile(marker,'utf8'), 'once\n');
  assert.equal(await page.locator('[data-session-composer-input]').inputValue(), '保留正在写的草稿');
  await page.waitForFunction(async id => !(await window.agentDesktop.getSession({sessionId:id})).busy,session.id);
  await assert.rejects(send(session.id, '过期操作', {retryReplyId:failed}), /已失效/);
  await assert.rejects(send(other.id, '跨会话操作', {retryReplyId:failed}), /已失效/);

  await openSession(other.title);
  for (const [status, message] of [[403,'permission denied'],[404,'Invalid URL (POST /v1/v1/messages)']]) {
    replyFailure = () => ({status,message});
    await send(other.id, '检查错误分类 ' + status);
    await page.getByText(new RegExp('API Error: ' + status)).last().waitFor();
    assert.equal(await retry.count(), 0);
    assert.equal(await switchModel.count(), 0);
  }
  replyFailure = () => ({status:404,message:'model test-model not found'});
  await send(other.id,'检查模型名称');
  await switchModel.waitFor();
  const failedModelCalls = requests.length;
  await switchModel.click();
  await capture('模型不可用时切换');
  await page.getByRole('menuitemradio',{name:'backup-model'}).click();
  await page.getByRole('button',{name:'选择模型：backup-model'}).waitFor();
  await switchModel.waitFor({state:'hidden'});
  assert.equal(requests.length,failedModelCalls);
  await openSession(other.title);
  assert.equal(await switchModel.count(),0);
  replyFailure = undefined;
  await send(other.id,'验证模型');
  assert.equal(requests.at(-1).model,'backup-model');
  const checks = await create('恢复操作与中止');
  await openSession(checks.title);
  pendingTool = {name:'AskUserQuestion',input:{questions:[{header:'选择',question:'要继续哪项工作？',options:[
    {label:'选 A',description:'第一项'},{label:'选 B',description:'第二项'}],multiSelect:false}]}};
  const asking = send(checks.id,'先问我一个问题');
  await page.getByText('要继续哪项工作？',{exact:true}).first().waitFor();
  assert.equal(await retry.count(),0);
  const field = page.locator('[data-session-composer-input]');
  await page.getByRole('button',{name:'停止',exact:true}).click();
  await asking;
  await page.waitForFunction(async id => !(await window.agentDesktop.getSession({sessionId:id})).busy,checks.id);
  assert.equal(await retry.count(),0);
  holdRequest = body => body.stream && JSON.stringify(body.messages.at(-1)).includes('RECOVERY-QUEUE-HOLD');
  const held = send(checks.id,'RECOVERY-QUEUE-HOLD');
  await page.getByRole('button',{name:'停止',exact:true}).waitFor();
  await field.fill('排队的消息');
  await page.getByRole('button',{name:'加入队列',exact:true}).click();
  assert.equal(await retry.count(),0);
  await page.getByRole('button',{name:'停止',exact:true}).click();
  await held;
  holdRequest = () => false;
  assert.equal(await retry.count(),0);
  console.log('PASS Electron final failure, scoped continuation, duplicate click, durable history, unchanged draft, model picker and non-recoverable failures');
}

async function testGrepLineEndings() {
  for (const [name, ending] of [['unix', '\n'], ['win', '\r\n']]) {
    await fs.writeFile(path.join(workspace, name + '.fixture'), ['header', 'KEY=on', 'last'].join(ending));
  }
  const session = (await page.evaluate(args => window.agentDesktop.createSession(args), {workspace, title:'跨平台文件搜索'})).summary;
  await openSession(session.title);
  for (const mode of ['content', 'count', 'files_with_matches']) {
    pendingTool = {name:'Grep', input:{pattern:'^KEY=on$', path:workspace, glob:'*.fixture', output_mode:mode}};
    await page.evaluate(args => window.agentDesktop.send(args), {sessionId:session.id, prompt:'检查配置 ' + mode});
    const result = requests.at(-1).messages.flatMap(m => Array.isArray(m.content) ? m.content : [])
      .filter(block => block.type === 'tool_result').at(-1);
    assert.ok(result && !result.is_error);
    for (const name of ['unix.fixture', 'win.fixture']) {
      const suffix = mode === 'content' ? ':2:KEY=on' : mode === 'count' ? ':1' : '';
      assert.ok(JSON.stringify(result.content).includes(name + suffix));
    }
  }
  console.log('PASS Electron Grep returns both LF and CRLF files in content, count and file-list modes');
}

async function testNotebookRange() {
  const file = path.join(workspace,'analysis.ipynb');
  const cells = Array.from({length:12},(_,i)=>({cell_type:'markdown',metadata:{},source:'MARK_CELL_' + (i+1) + '_ ' + (i===3 || i===4 ? 'brief' : 'x'.repeat(32000))}));
  await fs.writeFile(file,JSON.stringify({metadata:{},nbformat:4,nbformat_minor:4,cells}));
  const session = (await page.evaluate(p=>window.agentDesktop.createSession(p),{workspace,title:'Notebook 分段验收'})).summary;
  await openSession(session.title);
  const read = async args => {
    pendingTool = {name:'Read',input:{file_path:file,...args}};
    await page.evaluate(p=>window.agentDesktop.send(p),{sessionId:session.id,prompt:'读取 Notebook'});
    const blocks = requests.at(-1).messages.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(b=>b.type==='tool_result');
    return JSON.stringify(blocks.at(-1));
  };
  const selected = await read({offset:4,limit:2});
  assert.deepEqual(selected.match(/MARK_CELL_\d+_/g),['MARK_CELL_4_','MARK_CELL_5_']);
  assert.match(selected,/cells 4 to 5 of 12/);
  await page.getByText(/第 4–5 个单元，共 12 个/).last().waitFor();
  await capture('04-Notebook 单元范围');
  assert.match(await read({}),/It has 12 cells/);
  console.log('PASS Electron notebook range, exact model markers, visible position and uncached oversized full read');
}

async function testOpenEditors() {
  const create = async title => (await page.evaluate(p => window.agentDesktop.createSession(p),{title,workspace})).summary;
  const primary = await create('当前文件验收'), other = await create('其他会话文件');
  await openSession(primary.title);
  const open = async (session,name) => {
    const filePath = path.join(workspace,name);
    await fs.writeFile(filePath,'PRIVATE_BODY_' + name);
    await page.evaluate(async ({sessionId,filePath}) => {
      const file = await window.agentDesktop.preview.readFile({sessionId,filePath});
      await window.agentDesktop.preview.open({file:{...file,contentType:'text',metadata:{...file.metadata,sessionId}}});
    },{sessionId:session.id,filePath});
  };
  for (const name of ['foreign-a.txt','foreign-b.txt']) await open(other,name);
  for (const name of ['alpha.txt','beta.txt']) await open(primary,name);
  let preview;
  for (let i=0; i<300 && !preview; i++) {
    preview = browser.contexts().flatMap(ctx=>ctx.pages()).find(p=>p.url().includes('window=preview'));
    if (!preview) await page.waitForTimeout(50);
  }
  assert.ok(preview);
  await preview.waitForFunction(() => document.title.includes('beta.txt'));
  await preview.getByRole('button',{name:'编辑',exact:true}).click();
  await preview.locator('textarea:visible').last().fill('UNSAVED_PRIVATE_MARKER');
  const ask = async (session) => {
    pendingTool = {name:'getOpenEditors',input:{}};
    await page.evaluate(p=>window.agentDesktop.send(p),{sessionId:session.id,prompt:'列出当前打开的文件'});
    const blocks = requests.at(-1).messages.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(b=>b.type==='tool_result');
    assert.ok(blocks.length, 'missing tool result');
    return JSON.stringify(blocks.at(-1));
  };
  const result = await ask(primary);
  assert.match(result,/alpha\.txt/); assert.match(result,/beta\.txt/);
  assert.doesNotMatch(result,/foreign-|PRIVATE/);
  await page.getByText(/beta\.txt · 当前 · 未保存/).last().waitFor();
  await capture('03-打开的文件');
  const foreign = await ask(other);
  assert.match(foreign,/foreign-a/); assert.match(foreign,/foreign-b/); assert.doesNotMatch(foreign,/alpha|beta/);
  await page.evaluate(()=>window.agentDesktop.updateSettings({shareOpenEditors:false}));
  const disabled = await ask(primary);
  assert.match(disabled,/未共享/); assert.doesNotMatch(disabled,/alpha|beta|foreign/);
  await page.evaluate(()=>window.agentDesktop.updateSettings({shareOpenEditors:true}));
  await preview.getByRole('button',{name:'查看',exact:true}).click();
  await preview.getByRole('button',{name:'保存',exact:true}).click();
  await preview.waitForFunction(() => {
    const button = [...document.querySelectorAll('button')].find(el=>el.textContent.trim()==='保存');
    return button?.disabled && !document.querySelector('[data-preview-header-row="tabs"]')?.textContent.includes('未保存');
  });
  assert.equal(await fs.readFile(path.join(workspace,'beta.txt'),'utf8'),'UNSAVED_PRIVATE_MARKER');
  await Promise.all([
    preview.waitForEvent('close'),
    preview.getByRole('button',{name:'关闭预览窗口',exact:true}).click(),
  ]);
  const closed = await ask(primary);
  assert.doesNotMatch(closed,/alpha|beta|PRIVATE/);
  for (const name of ['alpha.txt','beta.txt']) {
    await page.evaluate(p=>window.agentDesktop.presentation.open(p),{sessionId:primary.id,input:{items:[{path:path.join(workspace,name)}]}});
    await page.locator('[data-preview-header-row]').first().waitFor();
  }
  const embedded = await ask(primary);
  assert.match(embedded,/alpha.txt/); assert.match(embedded,/beta.txt/); assert.doesNotMatch(embedded,/foreign/);
  console.log('PASS Electron embedded preview and local preview windows, active dirty tab, separate sessions, disabled sharing and close');
}

async function testQuestionReplan(streaming) {
  await page.evaluate(value => window.agentDesktop.updateSettings({advanced:{moss_streaming_tool_execution:value}}), streaming);
  const session = (await page.evaluate(p => window.agentDesktop.createSession(p), {
    title:'回答后重新规划 ' + streaming, workspace, permissionMode:'bypassPermissions',
  })).summary;
  await openSession(session.title);
  const marker = path.join(workspace, 'calls.txt');
  await fs.rm(marker,{force:true});
  await fs.writeFile(path.join(workspace,'parallel.txt'), 'PARALLEL_READ_OK');
  const append = {name:'Bash',input:{command:'echo called >> calls.txt',description:'记录执行次数'}};
  pendingTool = {name:'AskUserQuestion',input:{questions:[{header:'方向',question:'选择下一步？',multiSelect:false,
    options:[{label:'A',description:'原计划'},{label:'B',description:'重新规划'}]}]},
    following:[{name:'Read',input:{file_path:path.join(workspace,'parallel.txt')}},append]};
  const field = page.locator('[data-session-composer-input]');
  await field.fill('确认下一步'); await field.press('Enter');
  await page.getByRole('radio',{name:'B',exact:true}).check();
  await page.getByRole('button',{name:'提交',exact:true}).click();
  await page.getByText(/已跳过，等待按回答重新决定/).first().waitFor();
  await page.getByText(answer,{exact:true}).first().waitFor();
  const results = requests.at(-1).messages.flatMap(m => Array.isArray(m.content) ? m.content.filter(c=>c.type==='tool_result') : []);
  assert.equal(new Set(results.map(r=>r.tool_use_id)).size,3);
  assert.equal(results.length,3);
  assert.equal(results.filter(r=>r.is_error).length,1);
  assert.match(JSON.stringify(results),/PARALLEL_READ_OK/);
  assert.match(JSON.stringify(results),/B/);
  await assert.rejects(fs.stat(marker), {code:'ENOENT'});
  await openSession(session.title);
  await page.getByText(/已跳过，等待按回答重新决定/).first().waitFor();
  await capture('02-回答后重新规划');
  pendingTool = append;
  await page.evaluate(p=>window.agentDesktop.send(p),{sessionId:session.id,prompt:'按新计划执行一次'});
  assert.equal(await fs.readFile(marker,'utf8'),'called\n');
  console.log('PASS Electron answered question, parallel read, skipped side effect, restored history, explicit retry once');
}

async function testFileMentions() {
  await fs.writeFile(path.join(workspace, 'budget'), 'WRONG_PREFIX_MARKER');
  await fs.writeFile(path.join(workspace, 'budget 预算.txt'), 'RIGHT_FILE_MARKER');
  const create = async title => (await page.evaluate(p => window.agentDesktop.createSession(p), { title, workspace })).summary;
  for (const queued of [false, true]) {
    const session = await create(queued ? '队列文件引用' : '句中文件引用');
    await openSession(session.title);
    const field = page.locator('[data-session-composer-input]');
    let release;
    if (queued) {
      holdRequest = body => body.stream && !release && new Promise(r => { release = r; });
      await field.fill('等待当前轮次'); await field.press('Enter');
      for (let i=0; i<300 && !release; i++) await page.waitForTimeout(50);
      assert.ok(release);
    }
    const before = requests.length;
    try {
      await field.fill('读取  保留后文');
      await field.evaluate(el => el.setSelectionRange(3,3));
      await field.pressSequentially('@bud');
      await page.locator('button[data-active]').filter({hasText:'budget 预算.txt'}).click();
      assert.equal(await field.inputValue(), '读取 @"budget 预算.txt"  保留后文');
      if (queued) await page.getByRole('button',{name:'加入队列',exact:true}).click();
      else { await capture('01-文件引用'); await field.press('Enter'); }
    } finally { holdRequest = () => false; release?.(); }
    for (let i=0; i<300 && requests.length===before; i++) await page.waitForTimeout(50);
    const messages = JSON.stringify(requests.slice(before).map(body=>body.messages));
    assert.ok(messages.includes('RIGHT_FILE_MARKER') && messages.includes('保留后文'));
    assert.ok(!messages.includes('WRONG_PREFIX_MARKER'));
  }
  console.log('PASS Electron file picker, caret suffix, immediate and queued model input');
}

async function testFileMentionChanges() {
  // Write and @mention must resolve to the same cache key on macOS (/private/var).
  const directory = await fs.realpath(workspace);
  const original = 'Header\nSecond line\nThird line\nFourth line\nOriginal owner\nEnd\n';
  const edited = original.replace('Original owner', 'Owner changed by user');
  for (const mode of ['range', 'whole', 'plain']) {
    const name = mode + '.txt';
    const file = path.join(directory, name);
    const { summary } = await page.evaluate(opts => window.agentDesktop.createSession(opts), {
      workspace: directory, title: '文件外部修改 ' + mode, permissionMode: 'bypassPermissions',
    });
    await openSession(summary.title);
    pendingWrite = { file_path: file, content: original };
    await page.evaluate(args => window.agentDesktop.send(args), { sessionId: summary.id, prompt: '创建 ' + name });
    assert.equal(await fs.readFile(file, 'utf8'), original);
    const before = (await fs.stat(file)).mtimeMs;
    await fs.writeFile(file, edited);
    const later = Math.ceil(before / 1000) + 1;
    await fs.utimes(file, later, later);

    const reference = { range: '@' + name + '#L2-2', whole: '@' + name, plain: name }[mode];
    const prompt = '查看 ' + reference + ' 并只改第二行，保留其他修改。';
    let input;
    holdRequest = body => {
      if (body.stream && body.tools?.some(t => t.name === 'Write') && JSON.stringify(body.messages).includes(prompt)) {
        input = body.messages.flatMap(m => typeof m.content === 'string' ? [m.content]
          : m.content.filter(b => b.type === 'text').map(b => b.text));
        const known = input.some(text => text.includes('Owner changed by user')) ? edited : original;
        pendingWrite = { file_path: file, content: known.replace('Second line', 'Second line updated') };
        holdRequest = () => false;
      }
      return false;
    };
    modelAnswer = '已完成文件修改 ' + mode;
    const field = page.locator('[data-session-composer-input]');
    await field.fill(prompt);
    await field.press('Enter');
    await page.getByText(modelAnswer, { exact: true }).last().waitFor();
    assert.ok(input?.some(text => text.includes('Owner changed by user')), mode + ': missing external edit');
    if (mode === 'range') {
      const selection = input.find(text => text.includes('Result of calling the Read tool:'));
      assert.match(selection, /2\tSecond line/);
      assert.doesNotMatch(selection, /Third line|Owner changed by user/);
      assert.equal(input.filter(text => text.includes('5\tOwner changed by user')).length, 1);
    }
    assert.equal(await fs.readFile(file, 'utf8'), edited.replace('Second line', 'Second line updated'));
    console.log('PASS Electron external edit preserved with ' + mode + ' reference');
  }
}

async function testQueueNow() {
  const { summary } = await page.evaluate(workspace => window.agentDesktop.createSession({
    title: '队列验收', workspace, permissionMode: 'bypassPermissions',
  }), workspace);
  await openSession(summary.title);
  const input = page.locator('[data-session-composer-input]');
  const button = name => page.getByRole('button', { name, exact: true });
  const send = async message => { await input.fill(message); await input.press('Enter'); };
  const queue = async message => { await input.fill(message); await button('加入队列').click(); };
  const detail = () => page.evaluate(id => window.agentDesktop.getSession({ sessionId: id }), summary.id);
  const until = async (test, label) => {
    const deadline = Date.now() + 20000;
    while (!(await test())) {
      if (Date.now() > deadline) throw new Error(label);
      await new Promise(r => setTimeout(r, 40));
    }
  };
  const initial = '挂起前台轮次', a = '队列甲', b = '队列乙', c = '后来加入丙';
  const tail = body => JSON.stringify(body.messages?.at(-1));
  const previous = '已核对的原始目标';
  await send(previous);
  await until(() => requests.some(body => tail(body).includes(previous)), 'completed context setup');
  await until(async () => !(await detail()).busy, 'first turn completed');
  let release;
  holdRequest = body => {
    if (!body.stream) return false;
    if (tail(body).includes(initial) && !tail(body).includes(b)) return true;
    if (tail(body).includes(b) && !tail(body).includes(c)) return new Promise(resolve => { release = resolve; });
    return false;
  };
  await send(initial);
  await until(() => requests.some(body => tail(body).includes(initial)), 'initial model request');
  await queue(a);
  await button('立即发送').waitFor();
  await capture('队列单条立即发送');
  await queue(b);
  await button('全部立即发送').waitFor();
  assert.equal(await button('立即发送').count(), 0);
  assert.equal(await button('全部立即发送').count(), 1);
  await capture('队列全部立即发送');
  await send('/recap');
  const recap = page.getByRole('region', { name: '会话回顾' });
  await recap.getByText(answer, { exact: true }).waitFor();
  const recapBody = requests.find(body => tail(body).includes('会话回顾'));
  assert.ok(recapBody && JSON.stringify(recapBody.messages).includes(previous));
  for (const excluded of [initial, a, b]) assert.ok(!JSON.stringify(recapBody.messages).includes(excluded));
  assert.ok((await detail()).busy);
  await recap.getByRole('button', { name: '关闭回顾' }).click();
  await button('全部立即发送').click();
  await until(() => !!release, 'next model request containing B');
  const inputSent = JSON.stringify(requests.at(-1).messages);
  assert.ok(inputSent.indexOf(a) >= 0 && inputSent.indexOf(a) < inputSent.indexOf(b));
  assert.ok(!inputSent.includes(c));
  await queue(c);
  const accepted = (await detail()).history.filter(event => event.type === 'user' && event.clientMessageId);
  const text = event => JSON.stringify(event.prompt ?? event.message?.content);
  for (const marker of [a, b]) assert.equal(accepted.filter(event => text(event).includes(marker)).length, 1);
  assert.equal(accepted.filter(event => text(event).includes(c)).length, 0);
  assert.equal(new Set(accepted.map(event => event.clientMessageId)).size, accepted.length);
  holdRequest = () => false; release();
  await until(() => requests.some(body => tail(body).includes(c)), 'C dispatched after A and B');
  await until(async () => !(await detail()).busy, 'idle after C');
  const final = await detail();
  const transcript = createDesktopDataPaths(home).sessionTranscriptPath(summary.id, final.sessionId);
  const rows = (await fs.readFile(transcript, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  for (const marker of [a, b, c]) assert.equal(rows.filter(e => e.type === 'user' && text(e).includes(marker)).length, 1);
  console.log('PASS Electron: one tail button, foreground preemption, A+B share the next request; C stays queued; unique live and durable receipts');

  const nested = ['首个等待', '第二个等待', '再次立即发送'];
  holdRequest = body => body.stream && (!tail(body).includes(nested[2]) && nested.slice(0, 2).some(text => tail(body).includes(text)));
  await send(nested[0]);
  await until(() => requests.some(body => tail(body).includes(nested[0])), 'initial nested request');
  for (const marker of nested.slice(1)) {
    await queue(marker);
    await button('立即发送').click();
    await until(() => requests.some(body => tail(body).includes(marker)), 'explicit handoff ' + marker);
  }
  holdRequest = () => false;
  await until(async () => !(await detail()).busy, 'idle after a second explicit handoff');
  console.log('PASS Electron: recap while busy preserves both queued inputs; an accepted priority turn can itself yield');

  const shellStarted = path.join(workspace, 'shell-started');
  const releaseShell = path.join(workspace, 'release-shell');
  const shellDone = path.join(workspace, 'shell-done');
  const exists = file => fs.access(file).then(() => true, () => false);
  pendingTool = { name: 'Bash', input: { command: 'touch shell-started && for i in {1..100}; do test -e release-shell && break; sleep 0.3; done && touch shell-done', description: '等待工作区验收信号' } };
  await send('启动可转入后台的本地命令');
  await until(() => exists(shellStarted), 'foreground shell started');
  await input.evaluate(el => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['fixture'], 'queue-attachment.txt', { type: 'text/plain' }));
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  });
  await page.getByText('queue-attachment.txt', { exact: false }).first().waitFor();
  const attachmentPrompt = '核对排队附件';
  await queue(attachmentPrompt);
  await button('立即发送').click();
  await until(() => requests.some(body => tail(body).includes(attachmentPrompt)), 'attached input delivered while shell still running');
  assert.ok(!await exists(shellDone));
  const attachedBody = requests.find(body => tail(body).includes(attachmentPrompt));
  assert.ok(tail(attachedBody).includes('queue-attachment.txt'));
  assert.ok(JSON.stringify(attachedBody.messages).includes('background'));
  await fs.writeFile(releaseShell, '');
  await until(() => exists(shellDone), 'background command finished independently');
  await until(async () => !(await detail()).busy, 'idle after attached input');
  console.log('PASS Electron: a real Bash process continues in background and a dropped file reaches the next model request');

  // A full Stop also owns the shell explicitly moved by this handoff.
  const pidFile = path.join(workspace, 'stop-shell-pid');
  const stoppedMarker = path.join(workspace, 'stopped-shell-wrote');
  pendingTool = { name: 'Bash', input: { command: 'echo $$ > stop-shell-pid; for i in {1..150}; do test -e stop-release && break; sleep 0.2; done; test -e stop-release && touch stopped-shell-wrote', description: '等待 Stop 回归测试' } };
  await send('启动需要停止的本地命令');
  await until(() => exists(pidFile), 'shell waiting before handoff');
  const pid = Number(await fs.readFile(pidFile, 'utf8'));
  assert.ok(Number.isInteger(pid) && pid > 1);
  const replacement = '在接管后停止当前工作';
  holdRequest = body => body.stream && tail(body).includes(replacement);
  await queue(replacement);
  await button('立即发送').click();
  await until(() => requests.some(body => tail(body).includes(replacement)), 'new turn received');
  process.kill(pid, 0);
  await button('停止').click();
  await until(async () => !(await detail()).busy, 'full Stop acknowledged');
  await until(() => {
    try { process.kill(pid, 0); return false; }
    catch (error) { if (error.code === 'ESRCH') return true; throw error; }
  }, 'handed-off shell exited');
  await fs.writeFile(path.join(workspace, 'stop-release'), '');
  assert.equal(await exists(stoppedMarker), false);
  holdRequest = () => false;
  console.log('PASS Electron: Stop terminates the shell moved by Send now');

  nextInputTokens = 1800000;
  await send('记录本轮上下文使用量');
  await until(() => requests.some(body => tail(body).includes('记录本轮上下文使用量')), 'token usage setup');
  await until(async () => !(await detail()).busy, 'token usage persisted');
  let releaseCompact;
  holdRequest = body => {
    if (body.stream && /detailed summary of the conversation|detailed summary of the RECENT/.test(tail(body))) {
      return new Promise(resolve => { releaseCompact = resolve; });
    }
    return false;
  };
  await send('继续刚才的工作');
  await until(() => !!releaseCompact, 'actual automatic compaction at model boundary');
  await queue('压缩结束后处理');
  await button('立即发送').click();
  await page.getByText(/等待接收/).first().waitFor();
  assert.ok(!requests.some(body => tail(body).includes('压缩结束后处理')));
  holdRequest = () => false; releaseCompact();
  await until(() => requests.some(body => tail(body).includes('压缩结束后处理')), 'delivery after compaction');
  await until(async () => !(await detail()).busy, 'idle after compaction');
  assert.ok((await detail()).history.some(e => e.subtype === 'compact_boundary'));
  console.log('PASS Electron: automatic compaction completed before queued delivery');

  // AskUserQuestion can only finish through a real host decision or Stop.
  pendingTool = { name: 'AskUserQuestion', input: { questions: [{ question: '选择目标渠道？', header: '渠道', multiSelect: false,
    options: [{ label: '预览', description: '预览发布' }, { label: '正式', description: '正式发布' }] }] } };
  await send('向我确认渠道');
  await until(async () => (await page.evaluate(() => window.agentDesktop.ipcInvoke('agent:list-pending-questions'))).length > 0, 'real user question');
  await queue('停止后保留此项');
  await button('立即发送').waitFor();
  assert.ok(await button('立即发送').isDisabled());
  await capture('队列等待确认');
  await button('停止').click();
  await page.getByText(/已保留草稿/).first().waitFor();
  await until(async () => !(await detail()).busy, 'Stop finished');
  assert.ok(!requests.some(body => tail(body).includes('停止后保留此项')));
  const title = (await detail()).title;
  await browser.close(); await target.close(); await launch(); await openSession(title);
  await page.getByText(/已保留草稿/).first().waitFor();
  assert.ok(!requests.some(body => tail(body).includes('停止后保留此项')));
  console.log('PASS Electron: confirmation disables send-now; Stop and restart preserve the waiting draft');
}

async function runPreviousMigrations() {
  const title = '本地迁移验收';
  const { summary } = await page.evaluate(({ title, workspace }) => window.agentDesktop.createSession({ title, workspace, permissionMode: 'bypassPermissions' }), { title, workspace });
  await openSession(title);
  pendingWrite = { file_path: path.join(workspace, 'review.txt'), content: 'verified change\n' };
  await page.evaluate(id => window.agentDesktop.send({ sessionId: id, prompt: '生成验收文件' }), summary.id);
  await page.getByRole('button', { name: '会话改动总览' }).click();
  const dialog = page.getByRole('dialog', { name: '会话改动总览' });
  await dialog.getByRole('button', { name: /review\.txt/ }).click();
  await dialog.getByText('verified change', { exact: false }).first().waitFor();
  assert.equal(await fs.readFile(path.join(workspace, 'review.txt'), 'utf8'), 'verified change\n');
  assert.equal(await dialog.getByText(/工具涉及 1 个文件/).count(), 1);
  await capture('会话改动总览');
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  console.log('PASS Electron workspace edit, session overview, net counts and file diff');
  const bookmark = () => page.getByRole('button', { name: '收藏回答', exact: true }).last();
  const panel = () => page.getByRole('dialog', { name: '回答书签' });
  const db = new DatabaseSync(path.join(home, 'moss.db'));
  try {
    db.exec("CREATE TRIGGER test_bookmark_failure BEFORE INSERT ON session_bookmarks BEGIN SELECT RAISE(ABORT, '书签写入测试失败'); END");
    await bookmark().click();
    await page.getByRole('alert').filter({ hasText: '书签读写失败' }).waitFor();
    db.exec('DROP TRIGGER test_bookmark_failure');
    await bookmark().click();
    await page.getByRole('button', { name: '取消收藏回答' }).last().waitFor();
  } finally { db.close(); }
  const currentTitle = await page.evaluate(async id => (await window.agentDesktop.getSession({sessionId:id})).title, summary.id);
  await browser.close(); await target.close(); await launch(); await openSession(currentTitle);
  await page.getByRole('button', { name: '回答书签', exact:true }).click();
  await panel().getByRole('button', { name: new RegExp(answer) }).waitFor();
  await capture('回答书签');
  await panel().getByRole('button', { name: new RegExp(answer) }).click();
  await page.getByRole('dialog', { name: '回答书签' }).waitFor({state:'hidden'});
  await page.locator('[data-chat-message-list][class*="shadow-[inset"]').filter({ hasText: answer }).waitFor();
  const plain = await page.evaluate(() => window.agentDesktop.createSession({ title:'轻量书签验收', workModeId:'conversation' }));
  await openSession(plain.summary.title);
  await page.evaluate(id => window.agentDesktop.send({ sessionId:id, prompt:'给出一条结论' }), plain.summary.id);
  await bookmark().click();
  await page.getByRole('button', { name:'取消收藏回答' }).waitFor();
  await page.getByRole('button', { name:'回答书签', exact:true }).click();
  await panel().getByRole('button', { name:'移除书签' }).click();
  await panel().getByText('还没有收藏的回答。').waitFor();
  assert.equal((await page.evaluate(id => window.agentDesktop.getBookmarks({sessionId:id}), summary.id)).length,1);
  console.log('PASS Electron answer bookmarks: failed write, restart, jump, plain chat and independent removal');
  await page.getByRole('dialog', { name: '回答书签' }).getByRole('button', { name: '关闭', exact: true }).click();
  const plainId = plain.summary.id;
  const detail = await page.evaluate(id => window.agentDesktop.getSession({ sessionId: id }), plainId);
  const retry = page.getByRole('button', { name: '重试保存' });
  const store = new DatabaseSync(path.join(home, 'moss.db'));
  try {
    const before = store.prepare('SELECT message_count FROM sessions WHERE id = ?').get(plainId).message_count;
    store.exec("CREATE TRIGGER test_save_failure BEFORE UPDATE ON sessions WHEN NEW.tool_display_mode='collapsed' BEGIN SELECT RAISE(ABORT,'database or disk is full'); END");
    await assert.rejects(page.evaluate(id => window.agentDesktop.setSessionToolDisplayMode({ sessionId: id, mode: 'collapsed' }), plainId), /disk is full/);
    await page.getByRole('alert').filter({ hasText: '请释放磁盘空间' }).waitFor();
    await capture('会话保存失败');
    // Switching sessions must not transfer the active warning.
    await openSession(currentTitle);
    assert.equal(await page.getByRole('button', { name: '重试保存' }).count(), 0);
    await openSession(detail.title);
    await retry.waitFor();
    await retry.click();
    await page.getByText(/disk is full/).last().waitFor();
    store.exec('DROP TRIGGER test_save_failure');
    await retry.click();
    await retry.waitFor({ state: 'hidden' });
    assert.deepEqual({ ...store.prepare('SELECT message_count AS count, tool_display_mode AS mode FROM sessions WHERE id = ?').get(plainId) }, { count: before, mode: 'collapsed' });
  } finally { store.close(); }
  console.log('PASS Electron SQLite save failure, persistent warning, manual retry and durable settings');

  const transcript = createDesktopDataPaths(home).sessionTranscriptPath(plainId, detail.sessionId);
  const entries = async () => (await fs.readFile(transcript, 'utf8')).trimEnd().split('\n').map(line => JSON.parse(line));
  const prompt = '保留这条尚未写入的消息';
  await fs.chmod(transcript, 0o400);
  try {
    await page.evaluate(({ id, prompt }) => window.agentDesktop.send({ sessionId: id, prompt }), { id: plainId, prompt });
    await page.getByRole('alert').filter({ hasText: 'Agent 会话记录未保存' }).waitFor();
    await page.getByText(prompt, { exact: true }).first().waitFor();
    assert.ok(!(await entries()).some(e => (JSON.stringify(e.message?.content) || '').includes(prompt)));
    await capture('Agent记录保存失败');
  } finally { await fs.chmod(transcript, 0o600); }
  await retry.click();
  await retry.waitFor({ state: 'hidden' });
  const stored = await entries();
  const targetEntry = stored.find(e => e.type === 'user' && JSON.stringify(e.message.content).includes(prompt));
  assert.ok(targetEntry?.parentUuid);
  assert.equal(stored.filter(e => e.uuid === targetEntry.uuid).length, 1);
  assert.equal(await page.getByText(/Agent 只恢复了部分会话/).count(), 0);
  console.log('PASS Electron read-only JSONL, preserved live message, byte-safe retry');

  await browser.close(); await target.close();
  async function setParent(uuid) {
    const rows = await entries();
    rows.find(e => e.uuid === targetEntry.uuid).parentUuid = uuid;
    await fs.writeFile(transcript, rows.map(e => JSON.stringify(e)).join('\n') + '\n');
  }
  const send = prompt => page.evaluate(({ id, prompt }) => window.agentDesktop.send({ sessionId: id, prompt }), { id: plainId, prompt });
  async function reopenPlain() {
    await launch();
    const title = await page.evaluate(async id => (await window.agentDesktop.getSession({ sessionId: id })).title, plainId);
    await openSession(title);
  }
  await setParent(randomUUID());
  await reopenPlain();
  await send('从剩余上下文继续');
  await page.getByRole('status').filter({ hasText: 'Agent 只恢复了部分会话' }).waitFor();
  assert.ok(JSON.stringify(lastPromptMessages).includes(prompt));
  assert.ok(!JSON.stringify(lastPromptMessages).includes('给出一条结论'));
  await capture('恢复缺少早期消息');
  await browser.close(); await target.close();
  await setParent(targetEntry.parentUuid);
  await reopenPlain();
  await send('验证完整恢复');
  assert.ok(JSON.stringify(lastPromptMessages).includes('给出一条结论'));
  assert.equal(await page.getByText(/Agent 只恢复了部分会话/).count(), 0);
  console.log('PASS Electron interrupted and repaired ancestry verified against actual messages sent to the local model');

  await browser.close(); await target.close();
  // A metadata-only transcript has no resumable messages.
  await fs.writeFile(transcript, JSON.stringify({ type: 'custom-title', sessionId: detail.sessionId, customTitle: detail.title }) + '\n');
  await reopenPlain();
  await assert.rejects(send('检查只读恢复'));
  const unavailable = await page.evaluate(id => window.agentDesktop.getSession({ sessionId: id }), plainId);
  assert.ok(unavailable.resumeReadOnlyReason);
  assert.ok(JSON.stringify(unavailable.history).includes('给出一条结论'));
  assert.equal(unavailable.incompleteHistory, false);
  assert.equal(await page.getByText(/Agent 只恢复了部分会话/).count(), 0);
  console.log('PASS Electron failed full resume retains its separate read-only state');
}
try {
  await launch();
  if (process.argv.includes('--failure-preview')) await testFailurePreview();
  else if (process.argv.includes('--saving-off')) await testSavingOff(true);
  else if (process.argv.includes('--saving-on')) await testSavingOff(false);
  else if (recoveryMode) await testReplyRecovery();
  else if (grepMode) await testGrepLineEndings();
  else if (terminalMode) await testTerminalCommands();
  else if (notebookMode) await testNotebookRange();
  else if (editorsMode) await testOpenEditors();
  else if (questionMode) {
    await testQuestionReplan(false);
    await testQuestionReplan(true);
  }
  else if (mentionMode) await testFileMentions();
  else if (process.argv.includes('--file-mention-changes')) await testFileMentionChanges();
  else if (stepMode) await testConversationStep();
  else if (filterMode) await testSessionFilter();
  else if (planReviewMode) await testPlanReview();
  else if (suggestionMode) await testSuggestedSession();
  else if (recapMode) await testRecap();
  else if (formMode) await testMcpForm();
  else if (findMode) await testSessionFind();
  else if (selectionMode) await testReplySelection();
  else if (queueMode) await testQueueNow();
  else await runPreviousMigrations();
} catch (error) {
  console.error('Fixture:', root, await page?.locator('body').innerText().catch(() => ''));
  throw error;
} finally {
  await browser?.close().catch(() => {});
  await target?.close();
  model.closeAllConnections();
  model.close();
  await fs.rm(root, { recursive: true, force: true });
}
