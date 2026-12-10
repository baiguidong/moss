import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildSessionShareMessages } from '../src/session-share-messages.mjs';

test('shares files from a reloaded transcript and resolves the generated download link', async t => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'session-share-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const workspace = path.join(dir, 'workspace');
  await fsp.mkdir(workspace);
  for (const name of ['one.jpg', 'two.jpg', '结果 图.png']) await fsp.writeFile(path.join(workspace, name), name);
  await fsp.writeFile(path.join(dir, 'outside.txt'), 'private');
  await fsp.symlink(path.join(dir, 'outside.txt'), path.join(workspace, 'alias.txt'));
  const history = [
    { type: 'user', message: { content: '请求\n\n[Attached files]\n- '+workspace+'/one.jpg\n- '+workspace+'/two.jpg\nUse the Read tool to view the attached files.' } },
    { type: 'assistant', message: { content: [{ type: 'text', text: '[下载](<结果 图.png>)\n\n[再次下载](%E7%BB%93%E6%9E%9C%20%E5%9B%BE.png)\n\n`[example](one.jpg)`\n\n[外部](https://example.com/file.png)' }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: '[引用](alias.txt)' }, { type: 'tool_use', input: { filePath: path.join(dir, 'outside.txt') } }] } },
  ];
  const [first, last, scoped] = await buildSessionShareMessages(history, { workspace, ownedWorkspace: workspace });
  assert.equal(first.content, '请求');
  assert.deepEqual(first.attachments.map(a => a.name), ['one.jpg', 'two.jpg']);
  assert.ok(first.attachments.every(a => a.dataUrl.startsWith('data:image/jpeg;base64,')));
  assert.equal(last.attachments.length, 1);
  assert.equal(last.attachments[0].name, '结果 图.png');
  assert.match(last.content, /^\[下载\]\(moss-attachment:0\)/);
  assert.match(last.content, /\[再次下载\]\(moss-attachment:0\)/);
  assert.ok(last.content.includes('`[example](one.jpg)`'));
  assert.ok(last.content.includes('[外部](https://example.com/file.png)'));
  assert.equal(scoped.attachments.length, 1);
  assert.equal(scoped.attachments[0].dataUrl, undefined);
});
