import assert from 'node:assert/strict';
import { once } from 'node:events';

const recap = '已完成草稿，下一步是核对清单。';
const history = [];
const models = [];
const summaries = [];
const recapModels = [];
let holdNext = false;
let canceled = 0;

export async function onRequest(body, main, res) {
  const text = JSON.stringify(body.messages);
  const isRecap = text.includes('一两句简短的会话回顾');
  if (!main && !isRecap) return;
  if (isRecap) recapModels.push(body.model);
  if (isRecap) summaries.push(text);
  else {
    history.push(text);
    models.push(body.model);
  }
  console.log('request', isRecap ? 'summary' : 'main', history.length, summaries.length);
  if (holdNext) {
    holdNext = false;
    await once(res, 'close');
    canceled++;
    return;
  }
  return isRecap ? recap : '主对话回答' + history.length;
}

export async function testSession({ page, capture, reopen }) {
  const field = page.locator('textarea:visible').last();
  const button = (name) => page.getByRole('button', { name, exact: true });
  const label = (text) => page.getByText(text, { exact: true });
  const panel = page.locator('section[aria-label="会话回顾"]');
  const submit = async (text) => {
    await field.fill(text);
    await button('发送').and(page.locator(':enabled')).waitFor();
    await field.press('Enter');
  };
  const idle = () => button('停止').waitFor({ state: 'hidden' });
  const enqueue = async (text) => {
    await field.fill(text);
    await button('加入队列').click();
    await label(text).waitFor();
  };
  const waitFor = async (check) => {
    const deadline = Date.now() + 8000;
    while (!check() && Date.now() < deadline) await page.waitForTimeout(50);
    assert(check(), String(check));
  };
  await label('暂无消息').waitFor();
  await button('选择模型：test-model').waitFor();
  await field.fill('/recap');
  await button('发送').and(page.locator(':enabled')).waitFor();
  assert.equal(await field.inputValue(), '/recap');
  await field.press('Enter');
  await panel.getByText('还没有可回顾的已完成对话。').waitFor();
  await button('关闭回顾').click();
  assert.equal(history.length + summaries.length, 0);
  await submit('请整理工作草稿');
  await label('主对话回答1').waitFor();
  await idle();
  for (let i = 0; i < 2; i++) {
    await submit('/recap');
    await panel.getByText(recap).waitFor();
    assert.equal(await panel.locator('strong').getAttribute('title'), '当前上下文 · 1 轮');
    if (!i) await capture('recap');
    await button('关闭回顾').click();
  }
  assert.equal(summaries.length, 1);
  assert.match(summaries[0], /请整理工作草稿.*主对话回答1/);
  assert.equal(history.length, 1);
  console.log('CDP PASS recap empty, keyboard, context, cache');
  holdNext = true;
  await submit('正在处理的工作');
  await waitFor(() => history.length === 2);
  await enqueue('先核查甲项');
  await button('立即发送').waitFor();
  await enqueue('再核查乙项');
  await button('全部立即发送').waitFor();
  assert.equal(await button('立即发送').count(), 0);
  await capture('queued');
  await button('全部立即发送').click();
  await label('主对话回答3').waitFor();
  await idle();
  await waitFor(() => canceled === 1);
  assert.equal(history.length, 3);
  assert.deepEqual(history.at(-1).match(/先核查甲项|再核查乙项/g), ['先核查甲项', '再核查乙项']);
  assert(!history.at(-1).includes(recap));
  assert.equal(await button('移除排队消息').count(), 0);
  await reopen();
  await label('主对话回答3').waitFor();
  for (const text of ['先核查甲项', '再核查乙项']) assert.equal(await label(text).count(), 1);
  await capture('restored');
  console.log('CDP PASS queue and restore');
  holdNext = true;
  await submit('/recap');
  await waitFor(() => summaries.length === 2);
  await button('取消回顾').click();
  await waitFor(() => canceled === 2);
  await panel.waitFor({ state: 'hidden' });
  await submit('/recap');
  await panel.getByText(recap).waitFor();
  assert.equal(summaries.length, 3);
  assert.match(summaries.at(-1), /先核查甲项.*再核查乙项.*主对话回答3/);
  await button('关闭回顾').click();
  console.log('CDP PASS recap cancellation and retry');
  holdNext = true;
  await submit('核查单条发送');
  await waitFor(() => history.length === 4);
  await enqueue('仅一次发送');
  await button('立即发送').click();
  await label('主对话回答5').waitFor();
  await idle();
  await waitFor(() => canceled === 3);
  assert.equal(history.at(-1).match(/仅一次发送/g)?.length, 1);
  holdNext = true;
  await submit('测试停止');
  await waitFor(() => history.length === 6);
  await enqueue('这条不要自动发');
  await button('停止').click();
  await idle();
  await waitFor(() => canceled === 4);
  await button('编辑草稿').waitFor();
  await capture('stopped');
  assert.equal(await button('立即发送').count(), 0);
  await button('编辑草稿').click();
  await waitForInput(field, '这条不要自动发');
  await submit('继续核对');
  await label('主对话回答7').waitFor();
  await idle();
  assert.equal(history.length, 7);
  assert(!history.some((text) => text.includes('这条不要自动发')));
  assert.match(history.at(-1), /请整理工作草稿.*先核查甲项.*再核查乙项.*仅一次发送.*继续核对/);
  console.log('CDP PASS single send, stop, recover draft and continue');
}

async function waitForInput(field, expected) {
  await field
    .page()
    .waitForFunction(
      (text) => Array.from(document.querySelectorAll('textarea')).some((node) => node.value === text),
      expected,
    );
  assert.equal(await field.inputValue(), expected);
}

export async function testRestart({ page, capture }) {
  const label = (text) => page.getByText(text, { exact: true });
  await label('主对话回答7').waitFor();
  for (const text of ['先核查甲项', '再核查乙项', '仅一次发送', '继续核对']) {
    assert.equal(await label(text).count(), 1);
  }
  const field = page.locator('textarea:visible').last();
  await field.fill('/recap');
  await field.press('Enter');
  await page.locator('section[aria-label="会话回顾"]').getByText(recap).waitFor();
  assert.equal(summaries.length, 4);
  assert.match(summaries.at(-1), /请整理工作草稿.*先核查甲项.*再核查乙项.*仅一次发送.*继续核对.*主对话回答7/);
  await capture('restart');
  await page.getByRole('button', { name: '关闭回顾' }).click();
  await field.fill('重启后继续');
  await field.press('Enter');
  await label('主对话回答8').waitFor();
  assert.equal(history.length, 8);
  assert.deepEqual(history.at(-1).match(/先核查甲项|再核查乙项|仅一次发送|继续核对|重启后继续/g), [
    '先核查甲项',
    '再核查乙项',
    '仅一次发送',
    '继续核对',
    '重启后继续',
  ]);
  assert(!history.at(-1).includes(recap));
  console.log('CDP PASS restart, restored recap and next request');
  await page.getByRole('button', { name: '选择模型：test-model' }).click();
  await page.getByRole('menuitemradio', { name: 'second-model' }).click();
  await page.getByRole('button', { name: '选择模型：second-model' }).waitFor();
  await field.fill('/recap');
  await field.press('Enter');
  await page.locator('section[aria-label="会话回顾"]').getByText(recap).waitFor();
  assert.deepEqual(recapModels, ['test-model', 'test-model', 'test-model', 'test-model', 'second-model']);
  assert.match(summaries.at(-1), /重启后继续.*主对话回答8/);
  await capture('model');
  console.log('CDP PASS recap after model switch', recapModels);
  await page.getByRole('button', { name: '关闭回顾' }).click();
  await page.getByRole('button', { name: '从此处打开新会话' }).click();
  await label('会话交互验收 (Fork)').first().waitFor();
  await page.getByRole('button', { name: '选择模型：second-model' }).waitFor();
  await field.fill('仅在分支中提交');
  await field.press('Enter');
  await label('主对话回答9').waitFor();
  assert.deepEqual(models.slice(-2), ['test-model', 'second-model']);
  assert.match(history.at(-1), /重启后继续.*主对话回答8.*仅在分支中提交/);
  await capture('fork');
  await label('会话交互验收').first().click();
  await label('主对话回答9').waitFor({ state: 'hidden' });
  await label('主对话回答8').waitFor();
  assert.equal(await label('仅在分支中提交').count(), 0);
  console.log('CDP PASS fork model, history and isolation');
}
