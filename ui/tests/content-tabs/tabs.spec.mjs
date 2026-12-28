import { test, expect, checkLayout } from '../mobile/fixtures.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { initialPresentationState, transitionPresentation } from '../../src/shared/presentation-contracts.mjs';

async function session(page, host, info) {
  const mobile = info.project.name === 'mobile';
  const response = await page.request.post(host.origin + '/api/login', {
    headers: { Origin: host.origin }, data: { token: host.token, mobile },
  });
  expect(response.ok()).toBe(true);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await page.goto(host.origin + (mobile ? '/m' : '/'));
  await page.waitForFunction(() => window.agentDesktop?.createSession != null);
  const title = 'Tabs ' + randomUUID().slice(0, 8);
  const workspace = join(host.home, title);
  await mkdir(workspace);
  await writeFile(join(workspace, 'revenue.ts'), 'export const revenue = 42');
  const id = await page.evaluate(async args => (await window.agentDesktop.createSession(args)).summary.id,
    { title, workspace, agentMode: 'local' });
  const otherTitle = 'Other ' + title.slice(5);
  if (info.title.startsWith('18e ')) {
    await page.evaluate(args => window.agentDesktop.createSession(args), { title: otherTitle, workspace, agentMode: 'local' });
  }
  if (info.title.startsWith('18d ')) {
    await page.getByRole('button', { name:'个人中心' }).click();
    await page.getByRole('menuitem', { name:'设置', exact:true }).click();
    if (mobile) await page.getByRole('navigation', { name:'设置分类' }).getByRole('button',{name:'通用', exact:true}).click();
    const toggle = page.getByRole('switch', { name:'自动回顾会话' });
    await expect(toggle).toBeChecked();
    await toggle.press('Space');
    await expect.poll(() => page.evaluate(async () => (await window.agentDesktop.getSettings()).automaticSessionRecap)).toBe(false);
  }
  if (info.title.startsWith('13 ')) {
    const folder = join(host.home, 'tasks', id);
    await mkdir(folder, {recursive:true});
    for (const task of [
      { id:'1', subject:'检查订单', status:'completed', blockedBy:[] },
      { id:'2', subject:'验证退款', status:'in_progress', owner:'测试助手', blockedBy:['1'] },
    ]) await writeFile(join(folder, task.id + '.json'), JSON.stringify(task));
  }
  await page.reload();
  if (info.title.startsWith('20 ')) {
    await page.waitForFunction(() => window.agentDesktop?.getSession != null);
    await page.evaluate(() => {
      window.agentDesktop.getAppAuthoringOperations = async () => [
        { operationRef:'1',kind:'build',status:'running' },
        { operationRef:'2',kind:'test',status:'failed',error:'缺少测试文件',result:{logs:['验证日志']} },
      ];
      window.agentDesktop.cancelAppAuthoringOperation = async (_,ref) => { window.canceledBuild = ref; };
    });
  }
  if (/^(17|18[b-e]?) /.test(info.title)) {
    await page.waitForFunction(() => window.agentDesktop?.getSession != null);
    await page.evaluate(scenario => {
      const getSession = window.agentDesktop.getSession;
      window.recaps = [];
      window.agentDesktop.sessionRecap = async payload => {
        window.recaps.push(payload);
        return {text:'已核对 11 月退款，差异集中在两笔跨月订单。下一步是确认这两笔订单的实际入账日期，再更新月度对账表。', turns:15};
      };
      window.agentDesktop.getSession = async args => {
        const detail = await getSession(args);
        const history = Array.from({length:15},(_,i)=>[
          { type:'user', uuid:'question-'+i, message:{role:'user', content:'统计口径第'+(i+1)+'轮'} },
          { type:'assistant', uuid:'response-'+i, message:{role:'assistant', content:[{type:'text',text:'示例回复'+i}]} },
        ]).flat();
        if (scenario === '18b' || (scenario === '18e' && detail.title.startsWith('Other '))) return { ...detail, history };
        if (scenario === '18c' || scenario === '18d') return { ...detail, history, updatedAt: Date.now() - 31 * 60000 };
        return { ...detail, history:[...history, { type:'system', subtype:'away_summary', uuid:'auto-1',
          recapTurnId:'question-14', timestamp:'2026-12-23T10:00:00Z', content:'已自动复核月度退款。' }] };
      };
    }, info.title.split(' ')[0]);
  }
  if (info.title.startsWith('29 ')) {
    await page.waitForFunction(() => window.agentDesktop?.agentTeams?.list != null);
    await page.evaluate(() => {
      window.agentDesktop.agentTeams.list = async ({ sessionId }) => ({
        sessionId,
        teams: [{
          status: 'completed',
          snapshots: [{
            phase: 'completed',
            taskCounts: { total: 1, completed: 1, inProgress: 0, pending: 0, blocked: 0 },
            team: { leadAgentId: 'lead', members: [{ agentId: 'lead', name: 'lead', agentType: 'lead', status: 'idle' }] },
            tasks: [],
            messages: [],
          }],
        }],
      });
    });
  }
  await page.getByRole('button', { name: new RegExp(title) }).first().click({ timeout: 6000 });
  const action = (type, key) => page.evaluate(({ sessionId, type, key }) =>
    window.agentDesktop.presentation.action({ sessionId, action: { type, id: key } }), { sessionId: id, type, key });
  const snapshot = () => page.evaluate(sessionId => window.agentDesktop.presentation.snapshot({ sessionId }), id);
  const capture = async name => {
    await info.attach(name, { body: Buffer.from((await cdp.send('Page.captureScreenshot')).data, 'base64'), contentType: 'image/png' });
    if (mobile) await checkLayout(page, name);
  };
  return { id, title, otherTitle, workspace, mobile, action, snapshot, capture, cdp };
}

test('01 close selects last used content and hides the empty panel', async ({ page, host }, info) => {
  const { action, snapshot, capture, mobile } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
  } else await action('select', 'workspace');
  await expect(page.getByText('revenue.ts', { exact: true }).first()).toBeVisible();
  await capture('workspace');
  await action('select', 'results');
  await action('select', 'workspace');
  await expect(page.getByLabel('返回上一个内容')).toHaveCount(0);
  if (mobile) await action('dismiss', 'workspace');
  else await page.getByLabel('关闭 工作区', { exact: true }).click();
  await expect.poll(async () => (await snapshot()).state.activeId).toBe('results');
  await action('dismiss', 'results');
  await expect.poll(async () => (await snapshot()).state.visible).toBe(false);
  await capture('closed');
});

test('02 rail collapses and restores content without duplicate controls', async ({ page, host }, info) => {
  const { action, snapshot, capture, mobile } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await page.getByLabel('返回会话', { exact: true }).tap();
    await expect(page.getByLabel('消息内容')).toBeVisible();
  } else {
    await action('select', 'status');
    const workspace = page.getByRole('button', { name: '工作区', exact: true }).first();
    await workspace.click({ timeout: 3500 });
    await expect(page.getByRole('tab', { name: '会话状态' })).toBeVisible();
    await workspace.click();
    await expect.poll(async () => (await snapshot()).state.visible).toBe(false);
    await workspace.click();
    await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
    expect((await snapshot()).state.openedIds).toEqual(['status', 'workspace']);
    await expect(page.getByLabel('收起右侧栏')).toHaveCount(0);
  }
  await capture('restore');
});

test('03 reuse the same file without pinning', async ({ page, host }, info) => {
  const { id, workspace, snapshot, capture, mobile } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
  }
  for (let i = 0; i < 2; i++) {
    await page.evaluate(({ sessionId, path }) => window.agentDesktop.presentation.open({
      sessionId, input: { items: [{ path }] },
    }), { sessionId: id, path: join(workspace, 'revenue.ts') });
  }
  await expect(page.getByText('revenue.ts', { exact: true }).first()).toBeVisible();
  const value = await snapshot();
  expect(value.state.openedIds.filter(key => key === value.state.activeId)).toHaveLength(1);
  await expect(page.getByLabel('固定当前内容')).toHaveCount(0);
  await capture('reuse');
});

test('04 first result, unread update and manual hold', async ({ page, host }, info) => {
  const { cdp, action, capture } = await session(page, host, info);
  const result = await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const transition = ${transitionPresentation};
      const auto = (state, id, seq) => transition(state, { type: 'auto', foreground: true, id, seq,
        userIntentVersion: state.userIntentVersion, turnId: state.turnId });
      const first = auto(${JSON.stringify(initialPresentationState())}, 'a', 1);
      const second = auto(first, 'b', 2);
      const closed = transition(transition(second, { type: 'close' }), { type: 'turn', turnId: 'next' });
      return [first.activeId, second.activeId, second.unreadIds, auto(closed, 'c', 3).visible];
    })()`, returnByValue: true,
  });
  expect(result.result.value).toEqual(['a', 'a', ['b'], false]);
  await action('select', 'workspace');
  await expect(page.getByText('跟随新结果')).toHaveCount(0);
  await capture('follow');
});

test('05 create separate blank pages and focus the address', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await page.getByLabel('新建网页').click();
    await expect(page.getByRole('textbox', { name: /云电脑网页地址|网址或 localhost/ })).toBeFocused();
  }
  await expect(page.getByRole('tab', { name: '新标签页' })).toHaveCount(2);
  await capture('blank');
});

test('06 maximize and restore the same content and split width', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  const bar = page.getByRole('tablist', { name: '已打开的内容' }).locator('..');
  const width = () => bar.evaluate(el => el.clientWidth);
  const before = await width();
  await page.getByLabel('最大化内容').click();
  await expect.poll(width).toBeGreaterThan(before + 100);
  await capture('maximized');
  await page.keyboard.press('Escape');
  await expect.poll(width).toBe(before);
  await expect(page.getByRole('tab', { name: '工作区', selected: true })).toBeVisible();
  const selectedTabClass = await page.getByRole('tab', { name: '工作区', selected: true }).evaluate(element => element.parentElement?.className || '');
  expect(selectedTabClass).toContain('bg-emerald-500/10');
  expect(selectedTabClass).toContain('text-emerald-700');
});

test('25 keep conversation available on a single narrow strip', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await page.setViewportSize({ width: 560, height: 750 });
  const chat = page.getByRole('tab', { name: '主会话' });
  await expect(chat).toBeVisible();
  await chat.click();
  await expect(chat).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: '工作区' }).click();
  await expect(page.getByText('revenue.ts', { exact: true }).first()).toBeVisible();
  await capture('narrow');
  await page.setViewportSize({ width: 1500, height: 860 });
  await expect(chat).toHaveCount(0);
});

test('27 switch project code between tree, compact and temporary directory', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await page.getByText('revenue.ts', { exact: true }).first().click();
  const split = page.locator('[data-workspace-split]');
  const tree = page.getByRole('region', { name: '工作区目录' });
  await expect(page.getByLabel('显示文件树')).toBeVisible();
  await page.getByLabel('最大化内容').click();
  await expect(tree).toBeVisible();
  await capture('wide');
  for (const [width, visible] of [[760,true],[700,true],[699,false],[759,false],[760,true]]) {
    await split.evaluate((node, width) => { node.style.width = width + 'px'; }, width);
    await expect.poll(() => tree.isVisible()).toBe(visible);
  }
  await split.evaluate(node => { node.style.width = ''; });
  await page.keyboard.press('Escape');
  await expect(tree).toBeHidden();
  await page.getByLabel('显示文件树').click();
  await expect(tree).toBeVisible();
  await capture('temporary');
  await page.keyboard.press('Escape');
  await expect(tree).toBeHidden();
});

test('10 workspace actions use a single directory menu', async ({ page, host }, info) => {
  const { mobile, action, capture } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
  } else await action('select', 'workspace');
  await expect(page.getByLabel('打开工作区', { exact: true })).toContainText('Tabs');
  await page.getByLabel('更多工作区操作').click();
  await expect(page.getByRole('menuitem')).toHaveCount(3);
  await capture('directory-menu');
  await page.getByRole('menuitem', { name: '刷新工作区' }).click();
  await expect(page.getByText('revenue.ts', { exact: true })).toBeVisible();
});

test('07 contextual open and bulk closing', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await page.getByText('revenue.ts', { exact: true }).first().click();
  const file = page.getByRole('tab', { name: 'revenue.ts' });
  await file.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: '在独立窗口打开' })).toBeVisible();
  await capture('file-actions');
  await page.getByRole('menuitem', { name: '关闭其他标签页' }).click();
  await expect(page.getByRole('tab', { name: '工作区' })).toHaveCount(0);
  await file.click({ button: 'right' });
  await page.getByRole('menuitem', { name: '关闭全部标签页' }).click();
  await expect(file).toHaveCount(0);
});

test('08 hover, middle click and unsaved close cancellation', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await page.getByText('revenue.ts', { exact: true }).first().click();
  const file = page.getByRole('tab', { name: 'revenue.ts' });
  await expect(file).toBeVisible();
  const workspaceTab = page.getByRole('tab', { name: '工作区' });
  await file.hover();
  await expect(page.getByLabel('关闭 工作区', { exact: true })).toHaveCSS('opacity', '0');
  await workspaceTab.hover();
  await expect(page.getByLabel('关闭 工作区', { exact: true })).toHaveCSS('opacity', '1');
  await workspaceTab.click({ button: 'middle' });
  await expect(workspaceTab).toHaveCount(0);
  const key = (await snapshot()).state.activeId;
  await page.evaluate(({sessionId, key}) => window.agentDesktop.presentation.action({sessionId, action:{type:'dirty', id:key, value:true}}), {sessionId:id,key});
  await expect(page.getByLabel('未保存', { exact: true })).toBeVisible();
  await file.click({ button: 'middle' });
  await page.getByRole('dialog',{name:'关闭前保存修改'}).getByText('取消').click();
  await expect(file).toBeVisible();
  await capture('unsaved');
});

test('09 drag, activate and navigate overflowing tabs', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await action('select','results');
  const result = page.getByRole('tab', { name:'结果' });
  const folder = page.getByRole('tab', { name:'工作区' });
  await result.dragTo(folder);
  await expect.poll(async () => (await snapshot()).state.openedIds[0]).toBe('results');
  for (const item of ['outline','recap','status','settings']) await action('select', item);
  await page.getByLabel('所有标签页').click({ timeout:4000 });
  await capture('overflow');
  await page.getByRole('menuitem', { name:'工作区' }).click();
  await expect(folder).toHaveAttribute('aria-selected','true');
  await folder.press('Home');
  await expect(result).toHaveAttribute('aria-selected','true');
});

test('11 embedded browser uses one address row', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await page.getByLabel('新建网页').click();
  await expect(page.getByRole('textbox', { name:/网址或 localhost/ })).toBeFocused();
  await expect(page.getByLabel('浏览器标签页')).toHaveCount(0);
  await expect(page.getByLabel('全屏', {exact:true})).toHaveCount(0);
  await page.getByLabel('浏览器操作').click();
  await expect(page.getByRole('menuitem', {name:'在系统浏览器中打开'})).toBeVisible();
  await capture('browser-menu');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name:'工作区' }).click();
  await expect(page.getByText('revenue.ts', {exact:true})).toBeVisible();
});

test('22 browser rail restores pages and tracks native close', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  for (let i = 1; i <= 2; i++) {
    await page.getByLabel('新建网页').click();
    await expect(page.getByRole('button', {name: '浏览器 ' + i + ' 个标签页'})).toBeVisible();
    await expect(page.getByRole('tab', {name:'新标签页'}).nth(i-1)).toHaveAttribute('aria-selected','true');
  }
  await action('select','status');
  await expect(page.getByRole('textbox', {name:/网址或 localhost/})).toHaveCount(0);
  const rail = page.getByRole('button', {name: '浏览器 2 个标签页'});
  await rail.click({button:'right'});
  await expect(page.getByRole('menuitem', {name:'新标签页'})).toHaveCount(2);
  await capture('page-list');
  await page.getByRole('menuitem', {name:'新标签页'}).first().click();
  await expect(page.getByRole('textbox', {name:/网址或 localhost/})).toBeVisible();
  await page.getByRole('tab', {name:'新标签页'}).first().click({button:'middle'});
  await expect(page.getByRole('button', {name:'浏览器 1 个标签页'})).toBeVisible();
});

test('26 resize without collapsing and restore by edge', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  const handle = page.getByRole('separator', {name:'调整会话与内容宽度'});
  await handle.press('ArrowLeft');
  await handle.hover({position:{x:4,y:80}});
  const width = await handle.getAttribute('aria-valuenow');
  await capture('edge');
  await page.getByLabel('收起内容区').click({timeout:3000});
  await expect(page.getByRole('tab', {name:'工作区'})).toHaveCount(0);
  await handle.hover({position:{x:4,y:80}});
  const restore = page.getByLabel('恢复内容区');
  await expect(restore.locator('svg')).toHaveAttribute('class', /lucide-chevron-right/);
  await restore.click({timeout:3000});
  await expect(handle).toHaveAttribute('aria-valuenow',width);
  await expect(page.getByRole('tab', { name:'工作区' })).toBeVisible();
});

test('28 drag past the split limit expands content and keeps restore visible', async ({ page, host }, info) => {
  const { action, mobile } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('separator', { name: '调整会话与内容宽度' })).toHaveCount(0);
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  const handle = page.getByRole('separator', { name: '调整会话与内容宽度' });
  const box = await handle.boundingBox();
  if (!box) throw new Error('resize handle is not visible');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await expect(page.locator('body')).toHaveClass(/layout-resizing/);
  await page.mouse.move(0, y, { steps: 8 });
  await expect(handle).not.toHaveAttribute('aria-valuenow', '440');
  await page.mouse.up();
  const restore = handle.getByLabel('恢复分栏', { exact: true });
  await expect(restore).toBeVisible();
  await expect(page.getByRole('tab', { name: '主会话' })).toHaveCount(0);
  await restore.click();
  await expect(page.getByText('暂无消息')).toBeVisible();
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
});

test('29 team status follows the conversation when content is full width', async ({ page, host }, info) => {
  const { action, mobile } = await session(page, host, info);
  if (mobile) return;
  await action('select', 'workspace');
  await expect(page.getByRole('group', { name: 'Agent 协作状态' })).toBeVisible();
  const handle = page.getByRole('separator', { name: '调整会话与内容宽度' });
  const box = await handle.boundingBox();
  if (!box) throw new Error('resize handle is not visible');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(0, y, { steps: 8 });
  await page.mouse.up();
  await expect(handle.getByLabel('恢复分栏', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Agent 协作状态' })).toBeHidden();
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
});

test('30 ordinary content resize keeps the workspace visible', async ({ page, host }, info) => {
  const { action, mobile } = await session(page, host, info);
  if (mobile) return;
  await action('select', 'workspace');
  await expect(page.getByText('revenue.ts', { exact: true }).first()).toBeVisible();
  const handle = page.getByRole('separator', { name: '调整会话与内容宽度' });
  const box = await handle.boundingBox();
  if (!box) throw new Error('resize handle is not visible');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, y, { steps: 6 });
  await page.mouse.up();
  await page.mouse.move((await handle.boundingBox()).x + 2, y);
  await page.mouse.down();
  await page.mouse.move((await handle.boundingBox()).x - 120, y, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await expect(page.getByText('revenue.ts', { exact: true }).first()).toBeVisible();
});

test('31 session tools stay centered in the right gutter', async ({ page, host }, info) => {
  const { action, mobile, capture } = await session(page, host, info);
  if (mobile) return;
  await action('select', 'workspace');
  await capture('right-gutter');
  const transcript = page.locator('[data-chat-transcript]');
  const toolHost = page.locator('.session-tool-host');
  await expect(toolHost).toBeVisible();
  const layout = await Promise.all([
    transcript.boundingBox(),
    toolHost.boundingBox(),
    page.locator('.chat-content-gutters').first().evaluate(element => ({
      paddingLeft: getComputedStyle(element).paddingLeft,
      paddingRight: getComputedStyle(element).paddingRight,
    })),
  ]);
  const [transcriptBox, hostBox, padding] = layout;
  if (!transcriptBox || !hostBox) throw new Error('chat tool gutter is not visible');
  expect(hostBox.x + hostBox.width).toBeLessThan(transcriptBox.x + transcriptBox.width - 20);
  expect(Number.parseFloat(padding.paddingRight)).toBeGreaterThan(Number.parseFloat(padding.paddingLeft));
});

test('13 open tasks after a browser and inspect dependencies', async ({ page, host }, info) => {
  const { mobile, capture, action } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
  } else {
    await action('select','workspace');
    await page.getByLabel('新建网页').click();
    await expect(page.getByRole('textbox',{name:/网址或 localhost/})).toBeVisible();
  }
  if (mobile) {
    await page.getByLabel('切换右侧视图').tap();
    await page.getByRole('menuitemradio', {name:/会话任务/}).tap({timeout:4000});
  } else await page.getByRole('button',{name:/会话任务 2 项/}).first().click({timeout:4000});
  await expect(page.getByText('已完成 1/2')).toBeVisible();
  await page.getByText('验证退款',{exact:true}).click();
  await expect(page.getByText(/负责人.*测试助手/)).toBeVisible();
  await expect(page.getByText(/依赖.*检查订单/)).toBeVisible();
  await expect(page.getByRole('textbox',{name:/网址或 localhost/})).toHaveCount(0);
  await capture('tasks');
});

test('23 open only the primary or a single batch list', async ({ page, host }, info) => {
  const { mobile, id, workspace, capture, snapshot } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
  }
  const second = join(workspace,'period.ts');
  await writeFile(second, 'export const period = 10');
  for (const primary of [false,true]) {
    const before = (await snapshot()).state.openedIds.length;
    const items = [{ path: join(workspace,'revenue.ts') }, { path:second, role:primary ? 'primary' : 'supporting' }];
    await page.evaluate(data => window.agentDesktop.presentation.open(data), { sessionId:id, input:{items} });
    const value = await snapshot();
    expect(value.state.openedIds).toHaveLength(before+1);
    expect(value.resources.find(r=>r.id===value.state.activeId)?.kind).toBe(primary ? 'file':'collection');
    if (!mobile) await expect(page.getByRole('tab',{ name:primary?'period.ts':'结果',selected:true })).toBeVisible();
    await capture(primary?'primary':'collection');
  }
});

test('14 group and deduplicate result rows with scoped actions', async ({ page, host }, info) => {
  const { mobile, id, workspace, capture, snapshot } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
  }
  const second = join(workspace,'period.ts');
  await writeFile(second, 'export const period = 10');
  const items = [second, join(workspace,'revenue.ts'), second].map(path => ({ path }));
  await page.evaluate(data => window.agentDesktop.presentation.open(data), { sessionId:id, input:{items} });
  const list = page.getByLabel('结果列表');
  await expect(list.getByText('今天')).toBeVisible();
  await expect(list.getByText('period.ts',{exact:true})).toHaveCount(1);
  await list.getByLabel('period.ts 操作').click();
  await capture('result-actions');
  await page.getByRole('menuitem', { name:'打开', exact:true }).click();
  await expect.poll(async () => {
    const value = await snapshot();
    return value.resources.find(item => item.id === value.state.activeId)?.title;
  }).toBe('period.ts');
});

test('12 file toolbar keeps editing and file actions accessible', async ({ page, host }, info) => {
  const { action, mobile, capture } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name:'工作区与结果' }).tap();
  } else await action('select','workspace');
  await page.getByText('revenue.ts',{exact:true}).first().click();
  await expect(page.locator('code').first()).toContainText('revenue');
  if (!mobile) {
    await expect(page.locator('[data-preview-header-row]')).toHaveCount(1);
    await page.getByRole('button',{name:'编辑',exact:true}).click();
    await expect(page.locator('[data-workspace-split] textarea')).toHaveValue('export const revenue = 42');
    await page.getByLabel('文件操作',{exact:true}).click();
    await expect(page.getByRole('menuitem',{name:'复制路径'})).toBeVisible();
  }
  await capture('file');
  if (mobile) await page.getByLabel('返回会话',{exact:true}).tap();
});

test('15 preserve an independent side question draft across close and reopen', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  const ask = page.getByRole('button',{name:'侧问',exact:true});
  await ask.click({timeout:4000});
  const draft = page.getByLabel('侧问内容');
  await draft.fill('退款怎样计入？');
  await page.getByRole('tab',{name:'工作区'}).click();
  await page.getByRole('tab',{name:'侧问'}).click();
  await expect(draft).toHaveValue('退款怎样计入？');
  await page.getByLabel('关闭 侧问',{exact:true}).click();
  await expect(draft).toHaveCount(0);
  await ask.click();
  await expect(draft).toHaveValue('退款怎样计入？');
  await capture('side-ask');
});

test('16 show populated plugin groups with tools initially closed', async ({ page, host }, info) => {
  const { mobile, action, capture } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name:'工作区与结果' }).tap();
  }
  await action('select','plugins');
  const tools = page.locator('[data-plugin-group=tools]');
  await expect(tools).toBeVisible();
  await expect(tools).not.toHaveAttribute('open','');
  await tools.locator('summary').click();
  await expect(tools.getByRole('group').first()).toBeVisible();
  const groups = await page.locator('[data-plugin-group]').evaluateAll(els => els.map(el=>el.dataset.pluginGroup));
  expect(groups).toEqual(['apps','skills','experts','tools'].filter(key=>groups.includes(key)));
  await capture('catalog');
});

test('17 filter numbered prompts without showing answer excerpts', async ({ page, host }, info) => {
  const { mobile, action, capture } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', {name:'工作区与结果'}).tap();
  }
  await action('select','outline');
  const panel = page.getByRole('complementary',{name:'会话大纲'});
  await expect(panel.getByText(/示例回复/)).toHaveCount(0);
  await expect(panel.getByLabel('搜索提问')).toBeVisible();
  await panel.getByLabel('搜索提问').fill('第12轮');
  const entry = panel.getByRole('button',{name:/12.*第12轮/});
  await expect(entry).toBeVisible();
  await capture('search');
  await entry.click();
  if (!mobile) await expect(entry).toHaveAttribute('aria-current','true');
});

test('18 show a recorded recap inline and regenerate without opening a panel', async ({ page, host }, info) => {
  const { mobile, capture, snapshot } = await session(page, host, info);
  const recap = page.locator('[data-chat-transcript]').getByRole('region',{name:'会话回顾'});
  await expect(recap.getByText('已自动复核月度退款。')).toBeVisible();
  await expect(page.getByText('已自动复核月度退款。')).toHaveCount(1);
  if (!mobile) await page.getByRole('button',{name:/回顾会话.*有新消息/}).click({timeout:3500});
  expect(await page.evaluate(() => window.recaps.length)).toBe(0);
  await recap.getByRole('button', { name:'重新生成' }).click();
  await expect(recap.getByText(/已核对 11 月退款/)).toBeVisible();
  expect(await page.evaluate(() => window.recaps[0].refresh)).toBe(true);
  expect((await snapshot()).state.visible).toBe(false);
  await page.mouse.move(0,0);
  await capture('recap');
  await recap.getByRole('button', { name:'关闭回顾' }).click();
  await expect(recap).toHaveCount(0);
});

test('18b returning after 30 minutes never requests a recap', async ({ page, host }, info) => {
  await session(page, host, info);
  await expect(page.getByText('示例回复14', { exact:true })).toBeVisible();
  const recap = page.locator('[data-chat-transcript] [aria-label="会话回顾"]');
  const leaveFor = async minutes => {
    await page.evaluate(minutes => {
      window.dispatchEvent(new Event('blur'));
      const now = Date.now();
      Date.now = () => now + minutes * 60000;
      window.dispatchEvent(new Event('focus'));
    }, minutes);
    await page.waitForTimeout(300);
  };
  await page.waitForTimeout(350);
  await leaveFor(29);
  await expect(recap).toHaveCount(0);
  await leaveFor(30);
  await leaveFor(31);
  await expect(recap).toHaveCount(0);
  expect(await page.evaluate(() => window.recaps.length)).toBe(0);
});

test('18c reopening an old session does not generate a recap', async ({ page, host }, info) => {
  await session(page, host, info);
  await expect(page.getByText('示例回复14', { exact:true })).toBeVisible();
  await page.waitForTimeout(350);
  await expect(page.locator('[data-chat-transcript] [aria-label="会话回顾"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.recaps.length)).toBe(0);
});

test('18e switching sessions preserves the original recap without another request', async ({ page, host }, info) => {
  const { title, otherTitle, mobile } = await session(page, host, info);
  const recap = page.getByText('已自动复核月度退款。');
  const select = async name => {
    if (mobile) await page.getByRole('button', { name: '返回会话列表', exact: true }).tap();
    await page.getByRole('button', { name: new RegExp(name) }).first().click({ timeout: 6000 });
    await expect(page.getByText('示例回复14', { exact: true })).toBeVisible();
  };
  await expect(recap).toBeVisible();
  await select(otherTitle);
  await expect(recap).toHaveCount(0);
  await select(title);
  await expect(recap).toBeVisible();
  expect(await page.evaluate(() => window.recaps)).toEqual([]);
});

test('18d disabling automatic recap survives reload and keeps manual recap available', async ({ page, host }, info) => {
  await session(page, host, info);
  await expect(page.getByText('示例回复14', { exact:true })).toBeVisible();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.recaps.length)).toBe(0);
  const field = page.locator('[data-session-composer-input]').last();
  await field.fill('/recap');
  await field.press('Enter');
  await expect(page.locator('[data-chat-transcript] [aria-label="会话回顾"]')).toBeInViewport();
  expect(await page.evaluate(() => window.recaps.length)).toBe(1);
  await page.evaluate(() => window.agentDesktop.updateSettings({automaticSessionRecap:true}));
});

test('19 show essential status before expandable accounting details', async ({ page, host }, info) => {
  const { mobile, action, capture } = await session(page,host,info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem',{name:'工作区与结果'}).tap();
  }
  await action('select','status');
  const panel = page.getByRole('complementary',{name:'会话状态'});
  for (const label of ['运行状态','当前模型','最近一轮耗时','最近上下文']) await expect(panel.getByText(label,{exact:true})).toBeVisible();
  await expect(panel.getByText('累计 Token')).toBeHidden();
  await panel.getByText('Token 用量',{exact:true}).click();
  await expect(panel.getByText('累计 Token')).toBeVisible();
  await panel.getByText('任务与资源').click();
  await expect(panel.getByText('后台任务',{exact:true})).toBeVisible();
  await capture('status');
});

test('20 inspect active builds, failed verification logs and cancellation', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await page.getByRole('button',{name:'构建与调试'}).click({timeout:4000});
  const panel = page.getByRole('complementary',{name:'构建与调试'});
  await expect(panel).toContainText(/构建 · 运行中.*验证 · 失败.*缺少测试文件/);
  await panel.getByText('日志', {exact:true}).click();
  await expect(panel.getByText('验证日志')).toBeVisible();
  await panel.getByRole('button',{name:'取消'}).click();
  expect(await page.evaluate(()=>window.canceledBuild)).toBe('1');
  await capture('builds');
});

test('21 restore editor selection, draft and session order', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  await page.getByText('revenue.ts',{exact:true}).first().click();
  const edit = page.getByRole('button',{name:'编辑',exact:true});
  await edit.click({timeout:4000});
  const editor = page.locator('[data-workspace-split] textarea');
  await editor.fill('export const revenue = 46');
  await editor.evaluate(el=>el.setSelectionRange(7,12));
  await expect(page.getByLabel('未保存',{exact:true})).toBeVisible();
  const before = (await snapshot()).state;
  await page.getByRole('tab',{name:'工作区'}).click();
  await expect(page.getByRole('region',{name:'工作区目录'})).toBeVisible();
  await page.getByRole('tab',{name:'revenue.ts'}).click();
  await expect(editor).toHaveValue('export const revenue = 46');
  expect(await editor.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([7,12]);
  expect((await snapshot()).state.openedIds).toEqual(before.openedIds);
  await capture('restore');
});

test('24 compare an external update before saving and closing', async ({ page, host }, info) => {
  const { id, action, snapshot, workspace, capture, mobile, cdp } = await session(page, host, info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem', { name: '工作区与结果' }).tap();
    await expect(page.getByLabel('返回会话', { exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '已打开的内容' })).toHaveCount(0);
    await capture('mobile-workspace');
    return;
  }
  await action('select', 'workspace');
  await expect(page.getByRole('tab', { name: '工作区' })).toBeVisible();
  const path = join(workspace, 'revenue.ts');
  await page.getByText('revenue.ts',{exact:true}).first().click();
  await page.getByRole('button',{name:'编辑',exact:true}).click({timeout:4500});
  const editor = page.locator('[data-workspace-split] textarea').first();
  await editor.fill('export const mine = 100');
  await expect(page.getByLabel('未保存',{exact:true})).toBeVisible();
  await writeFile(path, 'export const disk = 150');
  await page.getByLabel('保存',{exact:true}).click();
  const conflict = page.getByRole('region',{name:'文件版本冲突'});
  await expect.poll(async () => (await page.locator('[data-workspace-split]').innerText()).slice(-260), {timeout:1500}).toContain('磁盘版本');
  await expect(conflict).toBeVisible();
  await expect(conflict.getByLabel('磁盘版本')).toHaveValue('export const disk = 150');
  await capture('conflict');
  await conflict.getByText('保留当前修改').click();
  await expect(conflict).toHaveCount(0);
  expect(await readFile(path,'utf8')).toBe('export const disk = 150');
  await page.getByRole('tab',{name:'revenue.ts'}).click({button:'right'});
  await page.getByRole('menuitem',{name:'关闭全部标签页'}).click();
  const dialog = page.getByRole('dialog',{name:'关闭前保存修改'});
  await capture('batch-close');
  await dialog.getByRole('button',{name:'保存'}).click({timeout:4000});
  await expect(dialog).toHaveCount(0);
  expect(await readFile(path,'utf8')).toBe('export const mine = 100');
});

test('24 reload disk and save two modified documents in a single confirmation', async ({ page, host }, info) => {
  const { id,workspace,action,capture,mobile } = await session(page,host,info);
  if (mobile) {
    await page.getByLabel('打开会话操作').tap();
    await page.getByRole('menuitem',{name:'工作区与结果'}).tap();
  } else await action('select','workspace');
  const path = join(workspace,'revenue.ts');
  await page.getByText('revenue.ts',{exact:true}).first().click();
  await page.getByRole('button',{name:'编辑',exact:true}).click({timeout:4500});
  const editor = page.locator('[data-workspace-split] textarea').first();
  await editor.fill('temporary local draft');
  await writeFile(path, 'external change');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  const conflict = page.getByRole('region',{name:'文件版本冲突'});
  await expect(conflict).toBeVisible();
  await conflict.getByText('加载新版本').click();
  await expect(conflict).toHaveCount(0);
  await expect(editor).toHaveValue('external change');
  await capture('reload-disk');
  if (mobile) return;
  await editor.fill('saved first');
  await expect(page.getByLabel('未保存',{exact:true})).toHaveCount(1);
  const second = join(workspace, 'test.ts');
  await writeFile(second,'test');
  await page.evaluate(data => window.agentDesktop.presentation.open(data), {sessionId:id,input:{items:[{path:second}]}});
  await page.getByRole('button',{name:'编辑',exact:true}).click({timeout:4500});
  await editor.fill('saved second');
  await expect(page.getByLabel('未保存',{exact:true})).toHaveCount(2);
  await page.getByRole('tab',{name:'test.ts'}).click({button:'right'});
  await page.getByRole('menuitem',{name:'关闭全部标签页'}).click();
  const dialog = page.getByRole('dialog',{name:'关闭前保存修改'});
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await capture('batch');
  await dialog.getByRole('button',{name:'保存'}).click();
  await expect(dialog).toHaveCount(0);
  expect(await readFile(path,'utf8')).toBe('saved first');
  expect(await readFile(second,'utf8')).toBe('saved second');
});
