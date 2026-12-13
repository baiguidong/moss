import fs from 'node:fs/promises';
import path from 'node:path';

export function createOpenEditors() {
  const windows = new Map();
  const watched = new WeakSet();
  return {
    update(sender, rows) {
      if (!watched.has(sender)) {
        watched.add(sender);
        const clear = () => windows.delete(sender);
        sender.on('did-navigate', clear);
        sender.once('destroyed', clear);
      }
      windows.set(sender, Array.isArray(rows) ? rows.filter(row => typeof row?.sessionId === 'string'
        && typeof row.path === 'string' && path.isAbsolute(row.path) && !/^[\\/]{2}/.test(row.path))
        .sort((a,b) => Number(Boolean(b.visible)) - Number(Boolean(a.visible))).slice(0, 200) : []);
    },
    async list(session, preferred) {
      const root = await fs.realpath(session.workspace);
      const candidates = [...windows.entries()].flatMap(([sender, rows]) => rows
        .filter(row => row.sessionId === session.id)
        .map(row => ({row, preferred: sender === preferred, group: sender === preferred ? 1 : 2})));
      candidates.sort((a,b) => Number(Boolean(b.row.visible)) - Number(Boolean(a.row.visible)) || Number(b.preferred) - Number(a.preferred));
      const files = new Map();
      for (const {row, group} of candidates) {
        const real = await fs.realpath(row.path).catch(() => null);
        if (!real) continue;
        const relative = path.relative(root, real);
        if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) continue;
        const existing = files.get(real);
        if (existing) { existing.unsaved ||= row.unsaved === true; continue; }
        if (files.size >= 100 || !(await fs.stat(real).catch(() => null))?.isFile()) continue;
        const visible = row.visible === true;
        files.set(real, {path:row.path, group, active:visible && !files.size, visible, unsaved:row.unsaved === true, diff:row.diff === true});
      }
      return [...files.values()];
    },
  };
}
