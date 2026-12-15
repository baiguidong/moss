import assert from 'node:assert/strict';
const requests = [];
let release,
  closed = false;
export async function respond(body, res) {
  if (!body.stream || !body.tools?.some((t) => ['Read', 'Agent'].includes(t.name))) return;
  const text = JSON.stringify(body.messages);
  if (text.includes('CHILD_WAIT') && !text.includes('启动检查员')) {
    console.log('child started');
    const closedEarly = () => {
      closed = true;
    };
    res.once('close', closedEarly);
    await new Promise((resolve) => {
      release = resolve;
    });
    res.off('close', closedEarly);
    return 'CHILD_RESULT';
  }
  requests.push(text);
  if (requests.length === 2) {
    await new Promise((resolve) => res.once('close', resolve));
    return;
  }
  console.log('main', requests.length, text.includes('待办乙'), text.includes('CHILD_RESULT'));
  if (text.includes('CHILD_RESULT')) return '子任务已交付';
  if (text.includes('待办乙')) return '已接收两条消息';
}

export async function run({ page, capture, calls }) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const label = (text) => page.getByText(text, { exact: true });
  const field = page.locator('textarea:visible').last();
  calls.push({
    name: 'Agent',
    input: {
      description: '检查清单',
      prompt: 'CHILD_WAIT',
      subagent_type: 'general-purpose',
      run_in_background: false,
    },
  });
  await label('暂无消息').waitFor();
  await button('选择模型：test-model').waitFor();
  await field.fill('启动检查员');
  await button('发送').click();
  const deadline = Date.now() + 14000;
  while (!release && Date.now() < deadline) await page.waitForTimeout(100);
  assert(release, 'child not started');
  try {
    for (const text of ['待办甲', '待办乙']) {
      await field.fill(text);
      await button('加入队列').click();
      await label(text).waitFor();
    }
    await capture('agent-queued');
    await button('全部立即发送').click();
    await label('已接收两条消息').waitFor();
    assert.deepEqual(requests.at(-1).match(/待办甲|待办乙/g), ['待办甲', '待办乙']);
    assert.equal(closed, false);
    await capture('agent-working');
  } finally {
    release();
  }
  await label('子任务已交付').waitFor();
  assert.equal(requests.filter((text) => text.includes('CHILD_RESULT')).length, 1);
  await capture('agent-result');
  console.log('CDP PASS queued messages keep child alive and deliver result');
}
