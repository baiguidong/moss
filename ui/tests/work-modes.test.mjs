import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createWorkModeStore, workModeFromProject } from '../src/work-modes.mjs';

test('saving a project as a mode starts with blank instructions and keeps its resource selections', () => {
  const service = JSON.stringify(['sheet', 'read']);
  const draft = workModeFromProject({
    id: 'project-id', name: '周报', instructions: '规则\n', workspace: '/project',
    permissionMode: 'bypassPermissions', skillIds: ['report'], expertIds: ['author'], assistantName: 'editor',
    appIds: ['mail-app'], appServiceIds: [service], connectorIds: ['mail', 'legacy'],
  }, [{ id: 'mail-app', connectorApp: { id: 'mail' } }]);
  assert.deepEqual(draft, {
    name: '周报', instructions: '', skillIds: ['report'], expertIds: ['author', 'editor'], assistantName: 'editor',
    appIds: ['mail-app'], appServiceIds: [service], connectorIds: ['legacy'],
  });
});

test('renaming retains identity, stale edits cannot recreate deleted modes and an empty store stays empty', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const store = createWorkModeStore(db);
    assert.deepEqual(store.list(), []);
    const original = store.save({ name: '周报', instructions: '原指令' });
    const saved = store.save({ ...original, name: '月报', instructions: '新指令' });
    assert.equal(saved.id, original.id);
    assert.equal(original.instructions, '原指令');
    for (const mode of store.list()) store.remove(mode.id);
    assert.throws(() => store.save(saved), /已删除/);
    assert.deepEqual(createWorkModeStore(db).list(), []);
  } finally {
    db.close();
  }
});

test('upgrade removes historical presets and preserves customer configurations and namesakes', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const store = createWorkModeStore(db);
    const { id, ...blank } = store.save({ name: '开发' });
    const insert = db.prepare('INSERT OR REPLACE INTO work_modes VALUES (?, ?)');
    for (const config of [
      { ...blank, instructions: '先了解仓库约定和相关代码，根据需求实施改动，运行相关检查，并说明改动和验证结果。' },
      { version: 2, ...blank },
      { ...blank, version: 2 },
      { version: 2, ...blank, name: '办公', instructions: '根据用户目标整理资料、分析数据或撰写文档。使用适合的办公技能，核对数据和来源，并按用户需要的格式交付成果。' },
    ]) {
      insert.run(config.name === '办公' ? 'office' : 'development', JSON.stringify(config));
      assert.deepEqual(createWorkModeStore(db).list().map(mode => mode.id), [id]);
    }
    insert.run('development', JSON.stringify({ version: 2, ...blank, skillIds: ['review'] }));
    const customized = createWorkModeStore(db).get('development');
    assert.deepEqual(customized.skillIds, ['review']);
    store.save({ ...customized, skillIds: [] });
    assert.equal(createWorkModeStore(db).get('development').name, '开发');
  } finally {
    db.close();
  }
});
