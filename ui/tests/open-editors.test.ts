import { expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createOpenEditors } from '../src/presentation/open-editors.mjs';

test('open editor list is bounded, scoped, deduplicated and cleared with its window', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'moss-editors-'));
  try {
    const dir = path.join(root,'workspace');
    await fs.mkdir(dir);
    const outside = path.join(root,'private');
    await fs.writeFile(outside,'');
    const paths = Array.from({length:106},(_,i)=>path.join(dir,String(i)));
    await Promise.all(paths.map(p=>fs.writeFile(p,'')));
    const link = path.join(dir,'outside');
    await fs.symlink(outside,link);
    const service = createOpenEditors(), owner = new EventEmitter();
    const rows = paths.map(p=>({sessionId:'a',path:p}));
    service.update(owner,[...rows,{...rows.at(-1),visible:true,unsaved:true},{sessionId:'b',path:outside},{sessionId:'a',path:link}]);
    const session = {id:'a',workspace:dir};
    const list = await service.list(session,owner);
    expect(list).toHaveLength(100);
    expect(list[0]).toMatchObject({path:paths.at(-1),active:true,unsaved:true});
    expect(new Set(list.map(r=>r.path)).size).toBe(100);
    service.update(owner,[{sessionId:'a',path:link},{sessionId:'b',path:paths[0]}]);
    expect(await service.list(session,owner)).toEqual([]);
    for (const event of ['did-navigate','destroyed']) {
      service.update(owner,[rows[0]]); owner.emit(event);
      expect(await service.list(session,owner)).toEqual([]);
    }
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
