import fs from 'node:fs/promises';
import path from 'node:path';

const materials = ['ROOM.md', 'BOB.md', 'scenes.md', 'template.pipe', 'default.json', 'scene.json', 'geometry.json', 'room.json'];
export const isWorldDesign = id => typeof id === 'string' && /^world-design-[a-f0-9-]{36}$/.test(id);

// Only the host owns the turn. Clients can disconnect and read the receipt later.
export function createWorldDesignTasks({ createSession, getSession, send, allowFullAccess }) {
  const running = new Map();
  const receipt = record => path.join(record.sessionDir, 'world-design.json');

  async function execute(id, request, files, retry) {
    let record;
    try {
      if (!allowFullAccess()) throw Error('当前主机不允许完全访问，无法启动房间设计');
      if (!retry) {
        await createSession({
          title: 'Moss 世界 · 空间设计', mode: 'chat', workModeId: 'work', agentMode: 'local',
          permissionMode: 'bypassPermissions', skillIds: ['bob'], connectorIds: [], appIds: [],
        }, { id });
      }
      record = getSession(id);
      if (!retry) {
        for (const [name, content] of Object.entries(files)) {
          await fs.writeFile(path.join(record.workspace, name), content, { flag: 'wx' });
        }
      }
      const prompt = retry ? '请在当前目录修正工作副本。' + request.slice(0, 160)
        : '请按当前目录的 ROOM.md 直接修改房间工作副本。' + request;
      const result = await send({ sessionId: id, prompt });
      if (!result.ok || result.interrupted) throw Error(result.error || '设计任务已中断');
      await fs.writeFile(receipt(record), JSON.stringify({ state: 'done', retry }));
    } catch (error) {
      const failed = { state: 'failed', error: error.message || String(error) };
      if (record) await fs.writeFile(receipt(record), JSON.stringify(failed)).catch(() => {});
      return failed;
    }
    return { state: 'done', retry, workspace: record.workspace };
  }

  const failures = new Map();
  return async function worldDesign({ action, id, request, files }) {
    if (!isWorldDesign(id)) throw Error('无效的设计任务编号');
    if (running.has(id)) return { state: 'running' };
    if (failures.has(id)) return failures.get(id);
    const retry = action === 'retry';
    if (action === 'status' || retry) {
      const record = getSession(id);
      if (!record) throw Error('设计任务不存在');
      const result = JSON.parse(await fs.readFile(receipt(record), 'utf8'));
      if (running.has(id)) return { state: 'running' };
      if (!retry || result.state !== 'done' || result.retry) return { ...result, workspace: record.workspace };
    } else {
      if (action !== 'start' || !files || !materials.every(name => typeof files[name] === 'string') ||
          Object.keys(files).length > materials.length + 31 || Object.entries(files).some(([name, value]) =>
            typeof value !== 'string' || value.length > 4000000 ||
            (!materials.includes(name) && !/^(custom|item-[a-z0-9-]{1,48})\.pipe$/.test(name)))) {
        throw Error('房间工作副本无效');
      }
      if (getSession(id)) throw Error('设计任务已存在');
    }
    if (typeof request !== 'string' || !request.trim() || request.length > 4000) throw Error('设计需求无效');
    const job = execute(id, request, files, retry);
    running.set(id, job);
    void job.then(result => {
      if (result.state === 'failed') failures.set(id, result);
      running.delete(id);
    });
    return { state: 'running' };
  };
}
