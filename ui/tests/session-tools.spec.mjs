import { test, expect, button } from './mobile/fixtures.mjs';

test.use({ viewport: { width: 1320, height: 840 }, locale: 'zh-CN' });
test('the inbox shows unread notifications beside pending work', async ({ page, host }, info) => {
  const response = await page.request.post(host.origin + '/api/login', {
    headers: { Origin: host.origin }, data: { token: host.token },
  });
  expect(response.ok()).toBe(true);
  await page.goto(host.origin);
  await expect(button(page, '待处理')).toBeVisible();
  await expect(button(page, '消息中心')).toHaveCount(0);
  await page.evaluate(() => window.agentDesktop.notifications.create({
    title: '工作区更新', source: 'Moss', severity: 'info', message: '文件同步完成',
  }));
  const inbox = button(page, '待处理，1 项');
  await expect(inbox).toBeVisible();
  await inbox.click();
  const messages = button(page, '消息中心');
  await expect(messages).toHaveAttribute('aria-pressed', 'true');
  await expect(messages).toContainText('1');
  await expect(page.getByText('文件同步完成', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('inbox.png') });
  await button(page, '全部标为已读').click();
  await expect(messages).toContainText('0');
  await expect(inbox).toHaveCount(0);
  await button(page, '删除这条消息').click();
  await expect(page.getByText('暂无消息', { exact: true })).toBeVisible();
});

test('desktop session shortcuts, drafts and settings', async ({ page, host }, info) => {
  const response = await page.request.post(host.origin + '/api/login', {
    headers: { Origin: host.origin }, data: { token: host.token },
  });
  expect(response.ok()).toBe(true);
  await page.goto(host.origin);
  await page.waitForFunction(() => Boolean(window.agentDesktop?.createSession));
  await page.evaluate(async workspace => {
    await window.agentDesktop.createSession({ title: '工具布局验收', workspace, agentMode: 'local' });
  }, host.home);
  await page.reload();
  await page.getByText('工具布局验收', { exact: true }).first().click();
  const rail = page.getByRole('navigation', { name: '会话工具' });
  await expect(rail).toBeVisible();
  await expect(rail.getByRole('button').nth(1)).toHaveAccessibleName('浏览器');
  await expect(button(page, '查看 App 操作详情')).toHaveCount(0);
  await rail.getByRole('button', { name: '工作区' }).click();
  await expect(button(page, '搜索工作区文件')).toBeVisible();
  await button(page, '侧问').click();
  const draft = page.getByLabel('侧问内容');
  await draft.fill('保留这份侧问草稿');
  await page.screenshot({ path: info.outputPath('side-question.png') });
  await button(page, '返回上一个内容').click();
  await expect(button(page, '搜索工作区文件')).toBeVisible();
  await button(page, '侧问').click();
  await expect(draft).toHaveValue('保留这份侧问草稿');
  await button(page, '打开会话操作').click();
  await expect(page.getByRole('menuitem', { name: '会话操作', exact: true })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: '导出会话' })).toBeVisible();
  await page.getByRole('menuitem', { name: /^工具展示/ }).hover();
  await expect(page.getByRole('menu')).toHaveCount(2);
  await expect(page.getByRole('menuitemradio').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await button(page, '打开会话操作').click();
  await expect(page.getByRole('menuitem').last()).toHaveText('会话设置');
  await page.getByRole('menuitem', { name: '会话设置' }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('tools-settings.png') });
  await button(page, '减少一个').click();
  await button(page, '减少一个').click();
  await expect(rail.getByRole('button', { name: '侧问' })).toHaveCount(0);
  await button(page, '上移侧问').click();
  await button(page, '上移侧问').click();
  await expect(rail.getByRole('button', { name: '侧问' })).toBeVisible();
  await button(page, '恢复默认').click();
  await button(page, '返回上一个内容').click();
  await expect(draft).toHaveValue('保留这份侧问草稿');
  await button(page, '收起右侧栏').click();
  await expect(draft).toHaveCount(0);
  await page.setViewportSize({ width: 560, height: 750 });
  await button(page, '侧问').click();
  await expect(draft).toHaveValue('保留这份侧问草稿');
  await page.getByRole('button', { name: '收起右侧栏' }).last().click();
  await expect(rail).toBeVisible();
  await page.evaluate(() => {
    window.agentDesktop.getAppAuthoringOperations = async () => [
      { operationRef: 'example', kind: 'build', status: 'running' },
    ];
  });
  const build = rail.getByRole('button', { name: '查看 App 操作详情' });
  await expect(build).toBeVisible({ timeout: 9000 });
  await build.click();
  await expect(page.getByText('构建 · 运行中')).toBeVisible();
});
