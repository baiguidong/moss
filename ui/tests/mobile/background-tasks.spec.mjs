import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHostdClient } from '../../src/resource-monitor/hostd-client.mjs';
import { test, expect, button, checkLayout, checkTarget } from './fixtures.mjs';

test('会话顶部可展开后台任务、查看输出，停止后入口消失', async ({ mobile: page, host }) => {
  const workspace = await mkdtemp(path.join(host.home, '后台任务 '));
  const title = '手机验收 ' + randomUUID().slice(0, 8);
  const session = await page.evaluate(async args => (await window.agentDesktop.createSession(args)).summary.id,
    { title, workspace, agentMode: 'local' });
  const client = createHostdClient({ home: host.home, executable: fileURLToPath(
    new URL('../../dist/hostd/' + (process.platform === 'win32' ? 'moss-hostd.exe' : 'moss-hostd'), import.meta.url)) });
  const id = randomUUID();
  const script = 'console.log("mobile task ready"); setTimeout(() => {}, 30000)';
  const { task } = await client.shells(session, 'start', {
    id, requestId: id, agentId: 'root', description: 'Mobile background task', isBackgrounded: true,
    binary: process.execPath, args: ['-e', script], cwd: workspace, outputPath: path.join(workspace, id + '.output'),
    env: { SystemRoot: process.env.SystemRoot }, fingerprint: createHash('sha256').update(script).digest('hex'),
    timeoutMs: 35000, maxOutputBytes: 50000,
  });
  try {
    await page.reload();
    await page.getByRole('region', { name: '会话列表' }).getByRole('button', { name: new RegExp('^' + title) }).tap();
    const trigger = button(page, '后台任务 · 1 个运行中');
    await checkTarget(trigger);
    const input = page.locator('[data-session-composer-input]:visible');
    const before = await input.boundingBox();
    await checkLayout(page, '后台任务入口');
    await trigger.tap();
    const dialog = page.getByRole('dialog', { name: '后台任务' });
    await button(dialog, '后台命令 · ' + id).tap();
    await expect(dialog.locator('pre')).toContainText('mobile task ready');
    await checkLayout(page, '后台任务详情');
    await button(dialog, '停止该后台任务').tap();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^后台任务 · / })).toHaveCount(0);
    expect(await input.boundingBox()).toEqual(before);
    const { tasks } = await client.shells(session, 'list', { history: true });
    expect(tasks.find(item => item.id === id)).toMatchObject({ status: 'stopped', confirmed: true });
  } finally {
    await client.shells(session, 'stop', { id, instanceId: task.instanceId }).catch(() => {});
  }
});
