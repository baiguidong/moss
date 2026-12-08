import { randomUUID } from 'node:crypto';
import { normalizeStringList } from './shared/string-list.mjs';
import { connectorIdFromApp } from '../../packages/app-sdk/src/discovery.mjs';

const previousDevelopmentInstructions = '先了解仓库约定和相关代码，根据需求实施改动，运行相关检查，并说明改动和验证结果。';

// Match only the exact configurations written by earlier initializers.
const retiredPresets = [
  ['office', '办公', '根据用户目标整理资料、分析数据或撰写文档。使用适合的办公技能，核对数据和来源，并按用户需要的格式交付成果。'],
  ['development', '开发', ''],
  ['development', '开发', previousDevelopmentInstructions],
];

function modeFields(input) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new Error('请输入模式名称');
  const assistantName = typeof input.assistantName === 'string' ? input.assistantName.trim() : null;
  return {
    name, instructions: typeof input.instructions === 'string' ? input.instructions : '',
    skillIds: normalizeStringList(input.skillIds),
    expertIds: normalizeStringList([...(input.expertIds || []), assistantName]),
    assistantName, appIds: normalizeStringList(input.appIds),
    appServiceIds: normalizeStringList(input.appServiceIds), connectorIds: normalizeStringList(input.connectorIds),
  };
}

export function workModeFromProject(project, apps) {
  const fields = modeFields({ ...project, instructions: '' });
  const legacy = new Set(fields.connectorIds);
  for (const app of apps) {
    const connector = connectorIdFromApp(app);
    if (connector && legacy.delete(connector)) fields.appIds.push(app.id || app.name);
  }
  return { ...fields, appIds: normalizeStringList(fields.appIds), connectorIds: [...legacy] };
}

export function createWorkModeStore(db) {
  db.exec('SAVEPOINT initialize_work_modes');
  try {
    db.exec('CREATE TABLE IF NOT EXISTS work_modes (id TEXT PRIMARY KEY, config TEXT NOT NULL)');
    const removePreset = db.prepare('DELETE FROM work_modes WHERE id = ? AND config = ?');
    for (const [id, name, instructions] of retiredPresets) {
      const fields = modeFields({ name, instructions });
      removePreset.run(id, JSON.stringify(fields));
      removePreset.run(id, JSON.stringify({ version: 2, ...fields }));
      // SQLite appended the version field when it migrated the development prompt.
      removePreset.run(id, JSON.stringify({ ...fields, version: 2 }));
    }
    db.exec('RELEASE initialize_work_modes');
  } catch (error) {
    db.exec('ROLLBACK TO initialize_work_modes; RELEASE initialize_work_modes');
    throw error;
  }
  const decode = row => ({ id: row.id, ...modeFields(JSON.parse(row.config)) });
  return {
    list: () => db.prepare('SELECT * FROM work_modes ORDER BY rowid').all().map(decode),
    get(id) {
      const row = db.prepare('SELECT * FROM work_modes WHERE id = ?').get(id);
      if (!row) throw new Error('工作模式已删除，请重新选择');
      return decode(row);
    },
    save(input) {
      const fields = modeFields(input);
      const config = JSON.stringify({ version: 3, ...fields });
      const id = input.id || randomUUID();
      if (input.id) {
        if (!db.prepare('UPDATE work_modes SET config = ? WHERE id = ?').run(config, id).changes) throw new Error('工作模式已删除');
      } else db.prepare('INSERT INTO work_modes VALUES (?, ?)').run(id, config);
      return { id, ...fields };
    },
    remove(id) { db.prepare('DELETE FROM work_modes WHERE id = ?').run(id); },
  };
}
