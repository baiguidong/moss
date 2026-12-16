import { test, expect, button, menuItem, checkLayout, checkTarget } from './fixtures.mjs';

test('登录失败可重试，手机登录刷新后保留，退出后回到登录页', async ({ page, host }) => {
  await page.goto(host.origin + '/m');
  const token = page.getByLabel('访问密钥', { exact: true });
  await token.fill('invalid');
  await button(page, '登录').tap();
  await expect(page.getByRole('alert')).toBeVisible();
  await token.fill(host.token);
  await button(page, '登录').tap();
  await expect(button(page, '新会话')).toBeVisible();
  await page.reload();
  await button(page, '个人中心').tap();
  await menuItem(page, '退出登录').tap();
  const dialog = page.getByRole('dialog', { name: '退出当前登录？' });
  await dialog.getByRole('button', { name: '退出登录' }).tap();
  await expect(token).toBeVisible();
  expect((await (await page.request.get(host.origin + '/api/auth')).json()).authenticated).toBe(false);
});

test('首页、搜索空态、待处理与消息中心可用触摸进出', async ({ mobile: page }) => {
  const shortcuts = page.getByRole('navigation', { name: '主要功能' }).getByRole('button');
  const names = await shortcuts.evaluateAll(controls => controls.map(control => control.getAttribute('aria-label') || control.textContent.trim()));
  expect(names.sort(), '新增首页入口需要对应的手机操作用例').toEqual(['更多功能', '插件', '项目'].sort());
  await checkLayout(page, '首页');
  await button(page, '搜索会话').tap();
  await page.getByRole('searchbox').fill('没有这个会话');
  await expect(page.getByText('没有匹配的会话')).toBeVisible();
  await button(page, '收起搜索').tap();
  await button(page, '待处理').tap();
  await expect(button(page.getByRole('group', { name: '事项状态' }), '待处理')).toHaveAttribute('aria-pressed', 'true');
  await button(page, '进行中').tap();
  await expect(button(page, '进行中')).toHaveAttribute('aria-pressed', 'true');
  await button(page, '已结束').tap();
  await expect(button(page, '已结束')).toHaveAttribute('aria-pressed', 'true');
  await button(page, '按项目').tap();
  await expect(button(page, '按项目')).toHaveAttribute('aria-pressed', 'true');
  await checkLayout(page, '待处理');
  await button(page, '返回会话列表').tap();
  await button(page, '消息中心').tap();
  const dialog = page.getByRole('dialog', { name: '消息中心' });
  await checkTarget(dialog.getByRole('button', { name: '关闭消息中心' }));
  await dialog.getByRole('button', { name: '关闭消息中心' }).tap();
  await expect(dialog).toBeHidden();
});

test('项目表单、资源选择和列表操作适合当前视口', async ({ mobile: page }) => {
  await button(page, '项目').tap();
  await expect(page.getByRole('textbox', { name: '描述要创建的项目' })).toBeVisible();
  await checkLayout(page, '项目');
  await checkTarget(button(page, '选择资源'));
  await button(page, '使用表单创建').tap();
  await page.getByPlaceholder('项目', { exact: true }).fill('手机项目');
  await checkTarget(button(page, '创建项目'));
  await checkLayout(page, '创建项目');
  await button(page, '创建项目').tap();
  await expect(page.getByRole('heading', { name: '手机项目' })).toBeVisible();
  for (const name of ['会话', '成果', '概览']) {
    await button(page, name).tap();
    await checkLayout(page, '项目/' + name);
  }
  await button(page, '项目设置').tap();
  await checkTarget(button(page, '保存配置'));
  await button(page, '项目设置').tap();
  await button(page, '返回项目').tap();
  await expect(button(page, '打开项目：手机项目')).toBeVisible();
});

test('遍历插件页实际展示的每个资源分类', async ({ mobile: page }) => {
  await button(page, '插件').tap();
  const tabs = page.getByRole('tablist', { name: '资源分类' }).getByRole('tab');
  await expect(tabs.first()).toBeVisible();
  const labels = await tabs.allTextContents();
  expect(labels).toEqual(expect.arrayContaining(['常用', '技能', '专家', '连接器', 'Apps', '企业应用']));
  for (const name of labels) {
    await test.step(name, async () => {
      const tab = page.getByRole('tab', { name, exact: true });
      await tab.tap();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible();
      await checkLayout(page, name);
    });
  }
});

test('更多功能中的内置页面都能进入并返回', async ({ mobile: page }) => {
  const more = button(page, '更多功能');
  await more.tap();
  const items = page.locator('[role=menuitem]:not([data-app-id])');
  const labels = await items.allTextContents();
  expect(labels).toEqual(expect.arrayContaining(['概览', '草稿箱', '定时任务']));
  for (const [index, name] of labels.entries()) {
    await test.step(name, async () => {
      if (index) await more.tap();
      await menuItem(page, name).tap();
      await expect(page.locator('.moss-mobile-topbar:visible')).toContainText(name);
      if (name === '概览') {
        const tabs = page.getByRole('tablist', { name: '概览内容' }).getByRole('tab');
        for (const label of await tabs.allTextContents()) {
          const tab = page.getByRole('tab', { name: label, exact: true });
          await tab.tap();
          await expect(tab).toHaveAttribute('aria-selected', 'true');
          await checkLayout(page, label);
        }
      }
      await checkLayout(page, name);
      await button(page, '返回会话列表').tap();
      await expect(more).toBeVisible();
    });
  }
});

test('设置分类逐项打开、检查内容、返回，关于页可达', async ({ mobile: page }) => {
  await button(page, '个人中心').tap();
  await menuItem(page, '设置').tap();
  const nav = page.getByRole('navigation', { name: '设置分类' });
  await expect(nav).toBeVisible();
  const labels = await nav.getByRole('button').allTextContents();
  expect(labels).toEqual(expect.arrayContaining(['通用', '外观', '存储']));
  for (const label of labels) {
    await test.step(label, async () => {
      await nav.getByRole('button', { name: label, exact: true }).tap();
      await expect(page.locator('.settings-detail')).toBeVisible();
      await checkLayout(page, '设置/' + label);
      await button(page, '设置分类').tap();
      await expect(nav).toBeVisible();
    });
  }
  await button(page, '返回会话列表').tap();
  await button(page, '个人中心').tap();
  await menuItem(page, '关于').tap();
  await expect(page.locator('.moss-mobile-topbar:visible')).toContainText('关于');
});

test('输入框在可用高度缩短后仍可输入和操作', async ({ mobile: page }) => {
  await button(page, '新会话').tap();
  const editor = page.getByRole('textbox', { name: '消息内容' });
  await editor.tap();
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width, height: Math.min(360, height) });
  await editor.fill('保留输入的长标题。'.repeat(12));
  await expect(button(page, '发送')).toBeEnabled();
  await checkTarget(button(page, '发送'));
  await checkLayout(page, '输入法可用高度');
  await page.setViewportSize({ width, height });
  await expect(editor).toHaveValue('保留输入的长标题。'.repeat(12));
});
