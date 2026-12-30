import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorldRooms } from '../src/world-rooms.mjs';
import { worldRoomEngine } from '../../src/tools/WorldRoomTool/worldRoomEngine';
import * as T from '../node_modules/three/build/three.module.js';
import { forestOffice, skyline } from '../../worlds/studio/templates';
import { customParts, validatePlacements, syncDecorations } from '../../worlds/studio/placement.js';
import { createInspection } from '../../worlds/studio/inspection.js';
import { decorations, designFromText, original, parsePipe, samplePipe } from '../src/renderer-react/lib/world-design';

test('ordinary chats operate on one account library and keep built-ins immutable', async () => {
  const root = mkdtempSync(join(tmpdir(),'moss-library-'));
  let owner='one';
  const setup = () => createWorldRooms({root,owner:()=>owner,engine:async()=>worldRoomEngine,confirmDelete:async()=>true});
  const host = setup();
  const record = {id:crypto.randomUUID(), sessionDir:join(root,'session'),skillIds:['bob']};
  try {
    expect(host.tools({...record,skillIds:[]})).toBeNull();
    await host.bind(record,{roomId:'skyline',version:0,focused:'library',geometry:[['library','book',[0,0,0],[1,1,1]]]});
    const {call,prompt}=host.tools(record)!;
    expect(prompt).toContain('WorldQuery');
    const list=await call('WorldList',{});
    expect(list.templates.map(row=>row.id)).toEqual(['forest-studio','skyline']);
    const scene=await call('WorldQuery',{geometry:true});
    expect(scene.focused).toBe('library');
    expect(scene.geometry).toHaveLength(1);
    await expect(call('WorldDelete',{roomId:'skyline',version:0,name:'云端会客厅'})).rejects.toThrow('模板');
    const created=await call('WorldSave',{roomId:'skyline',version:0,name:'云边',
      items:[{id:'item-cup',name:'杯子',pipe:'cup=cyl(.14,.42)',support:'executive',x:3,z:.65}]});
    const roomId=created.saved.id;
    expect(created.saved.version).toBe(1);
    expect((await call('WorldQuery',{roomId:'skyline'})).scene.items).toEqual([]);
    expect((await call('WorldQuery',{objectId:'item-cup'})).scene.items[0].pipe).toContain('cyl');
    expect((await setup().tools({...record})!.call('WorldQuery',{})).id).toBe(roomId);
    await expect(call('WorldSave',{roomId,version:1,items:[{id:'item-cup',x:12}]})).rejects.toThrow('边界');
    const updated=await call('WorldSave',{roomId,version:1,name:'云上',items:[{id:'item-cup',color:'#102030'}]});
    expect(updated.saved.id).toBe(roomId);
    expect(updated.saved.version).toBe(2);
    expect((await call('WorldList',{})).rooms).toHaveLength(1);
    await expect(call('WorldSave',{roomId,version:1,theme:1})).rejects.toThrow('已经更新');
    await expect(call('WorldSave',{roomId,version:2,copy:true,name:'云上'})).rejects.toThrow('同名');
    const copy=await call('WorldSave',{roomId,version:2,copy:true,name:'新副本',remove:['item-cup']});
    expect(copy.saved.id).not.toBe(roomId);
    const view = await host.library({action:'list'});
    expect(view.rooms.filter(room => room.design).map(room => room.id)).toEqual([copy.saved.id]);
    const selection = await host.library({action:'select', id:roomId});
    expect(selection.rooms.find(room=>room.id===roomId)?.design.items[0].pipe).toContain('cyl');
    expect(selection.rooms.find(room=>room.id===copy.saved.id)).not.toHaveProperty('design');
    const builtin = await host.library({action:'select',id:'skyline'});
    expect(builtin.rooms.some(room=>'design' in room)).toBe(false);
    expect((await call('WorldQuery',{})).scene.items).toHaveLength(0);
    expect((await call('WorldQuery',{roomId})).scene.items).toHaveLength(1);
    await expect(call('WorldDelete',{roomId,version:2,name:'错误'})).rejects.toThrow('核对');
    await call('WorldDelete',{roomId:copy.saved.id,version:1,name:'新副本'});
    expect((await call('WorldList',{})).current).toBe('skyline');
    owner='two';
    expect(host.tools(record)).toBeNull();
    expect((await host.library({action:'list'})).rooms).toEqual([]);
    await expect(call('WorldList',{})).rejects.toThrow('账号已切换');
  } finally {rmSync(root,{recursive:true,force:true});}
});

test('deletion requires one explicit decision on the same account, room and revision', async () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-delete-'));
  try {
    let owner = 'me';
    const base = { root, owner: () => owner, engine: async () => worldRoomEngine };
    let decisions = 0;
    let decide = async () => false;
    const host = createWorldRooms({ ...base, confirmDelete: async () => { decisions++; return decide(); } });
    const record = { id: 'design', sessionDir: join(root, 'session'), skillIds: ['bob'] };
    await host.bind(record, { roomId: forestOffice.id, version: 0 });
    const { call } = host.tools(record)!;
    const { saved } = await call('WorldSave', { roomId: forestOffice.id, version: 0, name: '书房' });
    const input = { roomId: saved.id, name: saved.name, version: saved.version };
    await expect(call('WorldDelete', { ...input, name: '卧室' })).rejects.toThrow('核对');
    expect(decisions).toBe(0);
    await expect(createWorldRooms(base).tools(record)!.call('WorldDelete', input)).rejects.toThrow('未获确认');
    expect(await call('WorldDelete', input)).toMatchObject({ cancelled: true, name: '书房' });
    expect((await call('WorldQuery', {})).version).toBe(1);
    decide = async () => { owner = 'other'; return true; };
    await expect(call('WorldDelete', input)).rejects.toThrow('账号已切换');
    owner = 'me';
    const controller = new AbortController();
    decide = async () => { controller.abort(); return true; };
    await expect(call('WorldDelete', input, controller.signal)).rejects.toThrow();
    decide = async () => {
      // A concurrent save must finish without waiting for the pending decision.
      await call('WorldSave', { ...input, theme: 1 });
      return true;
    };
    await expect(call('WorldDelete', input)).rejects.toThrow('已经更新');
    expect((await call('WorldQuery', {})).version).toBe(2);
    decide = async () => true;
    await call('WorldDelete', { ...input, version: 2 });
    expect(decisions).toBe(5);
    expect((await call('WorldList', {})).rooms).toHaveLength(0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('concurrent chats cannot overwrite each other or turn a template into a saved room', async () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-chats-'));
  try {
    const host = createWorldRooms({ root, owner: () => 'owner', engine: async () => worldRoomEngine });
    const chat = async (id, roomId, version) => {
      const record = { id, sessionDir: join(root, id), skillIds: ['bob'] };
      await host.bind(record, { roomId, version });
      return host.tools(record)!.call;
    };
    const first = await chat('first', forestOffice.id, 0);
    const list = await first('WorldList', {});
    expect(list.templates.map(({ id, name }) => [id, name])).toEqual(
      [forestOffice, skyline].map(({ id, name }) => [id, name]));
    await expect(first('WorldSave', { roomId: forestOffice.id, version: 0 })).rejects.toThrow('名称');
    const created = await first('WorldSave', { roomId: forestOffice.id, version: 0, name: '工作室' });
    const roomId = created.saved.id;
    const second = await chat('second', roomId, 1);
    const result = await Promise.allSettled([
      first('WorldSave', { roomId, version: 1, name: '更新后的名字' }),
      second('WorldSave', { roomId, version: 1, theme: 2 }),
    ]);
    expect(result.filter(row => row.status === 'fulfilled')).toHaveLength(1);
    expect(result.find(row => row.status === 'rejected')?.reason.message).toContain('WorldQuery');
    const current = await second('WorldQuery', {});
    expect(current.version).toBe(2);
    expect(current.name).toBe('更新后的名字');
    expect(current.scene.theme).toBe(0);
    await second('WorldSave', { roomId, version: current.version, theme: 2 });
    expect((await first('WorldQuery', {})).name).toBe('更新后的名字');
    expect((await first('WorldQuery', {})).scene.theme).toBe(2);
    expect((await first('WorldQuery', { roomId: forestOffice.id })).scene.theme).toBe(0);
    expect((await host.library({ action: 'list' })).rooms).toHaveLength(1);
    await expect(host.library({ action: 'delete', id: roomId })).rejects.toThrow('未知');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a legacy room is imported only once, even after being deleted',async()=>{
  const root=mkdtempSync(join(tmpdir(),'moss-migrate-'));
  try {
    const host=createWorldRooms({root,owner:()=>null,engine:async()=>worldRoomEngine,confirmDelete:async()=>true});
    const legacy={rooms:[{name:'旧版',id:'a',templateId:'forest-studio',design:original}],selected:'a'};
    const migrated=await host.library({action:'list',legacy});
    expect(migrated.rooms).toHaveLength(1);
    expect(migrated.selected).toBe(migrated.rooms[0].id);
    const record={id:'one',sessionDir:join(root,'one'),skillIds:['bob']};
    await host.bind(record,{roomId:migrated.selected,version:1});
    await host.tools(record)!.call('WorldDelete',{roomId:migrated.selected,name:'旧版',version:1});
    expect((await host.library({action:'list',legacy})).rooms).toHaveLength(0);
  } finally {rmSync(root,{recursive:true,force:true});}
});

test('inspection centers visible geometry in desktop and mobile viewers',()=>{
  const scene = new T.Scene(), root = new T.Group();
  const mesh = new T.Mesh(new T.BoxGeometry(4,2,1));
  root.add(mesh);
  const hidden = new T.Mesh(new T.BoxGeometry(100,100,100));
  hidden.visible = false;
  root.add(hidden);
  root.position.set(6,1,2);
  scene.add(root);
  for(const [width,height] of [[1280,760],[390,804]]) {
    const camera = new T.PerspectiveCamera(40,width/height,.1,100);
    const inspection = createInspection(camera,{groups:{salon:root},width,height},scene);
    expect(inspection.pick(mesh)).toBe('salon');
    inspection.select('salon');
    inspection.frame();
    const center = root.position.clone().project(camera);
    expect((center.x+1)*width/2).toBeCloseTo(width/2);
    expect((1-center.y)*height/2).toBeCloseTo((height+56)/2);
    const distance=camera.position.distanceTo(root.position);
    inspection.zoom(.8);
    inspection.frame();
    expect(camera.position.distanceTo(root.position)).toBeLessThan(distance);
    inspection.select('');
    inspection.frame();
    expect(camera.view.enabled).toBe(false);
  }
});

test('agent output keeps unchanged objects and accepts fenced JSON', () => {
  const base = designFromText(JSON.stringify({layout:{salon:{x:-1}},pipe:samplePipe}), original);
  const edited = designFromText('```json\n{"layout":{"salon":{"angle":90}}}\n```', base);
  expect(edited.layout.salon?.x).toBe(-1);
  expect(edited.layout.salon?.angle).toBe(90);
  expect(parsePipe(edited.pipe)).toHaveLength(5);
  expect(base.layout.salon?.angle).toBe(0);
});

test('invalid geometry and unbounded layouts do not reach the renderer', () => {
  for (const line of ['x = sphere(-2)','x = box(1,1,1) | move(1,90,1)','x = eval(1)','x=box(1,1,1) | file()','x=cyl(1,1)\nx=cyl(1,1)']) {
    expect(()=>parsePipe(line)).toThrow();
  }
  expect(()=>designFromText('{"layout":{"library":{"scale":90}}}',original)).toThrow();
  expect(()=>designFromText('{"layout":{"unknown":{}}}',original)).toThrow();
  expect(()=>parsePipe(Array.from({length:101},(_,i)=>'p'+i+'=sphere(1)').join('\n'))).toThrow();
});

test('partial saves preserve imported objects and reject invalid changes atomically', () => {
  const change = (design, patch) => worldRoomEngine.change({ templateId: 'skyline', design },
    { roomId: 'room', version: 1, ...patch });
  const base = worldRoomEngine.normalize({
    pipe: samplePipe, name: '旧摆件', layout: { custom: { support: 'floor', x: -4.2, z: 2.7, angle: 0, scale: 1 } },
  });
  const sphere = { id: 'item-sphere', name: '球', support: 'floor', x: 5.55, z: 2.4, pipe: 'p=sphere(.3)' };
  const placed = change(base, { items: [sphere] });
  expect(placed.pipe).toEqual(base.pipe);
  expect(placed.layout).toEqual(base.layout);
  const edit = patch => change(placed, { items: [{ id: sphere.id, ...patch }] });
  const edited = edit({ angle: 42, name: '蓝球' });
  expect(edited.items[0].transform.angle).toBe(42);
  expect(placed.items[0].transform.angle).toBe(0);
  expect(decorations(worldRoomEngine.normalize(edited))).toEqual(decorations(edited));
  expect(() => edit({ x: 14 })).toThrow('边界');
  expect(() => edit({ x: -4.2, z: 2.7 })).toThrow('重叠');
  expect(() => edit({ pipe: '#空脚本' })).toThrow();
  expect(() => change(placed, { remove: ['item-missing'] })).toThrow();
  expect(() => change(placed, { remove: [sphere.id], items: [sphere] })).toThrow('重复');
  expect(() => change(placed, { items: [{ id: 'item-missing', pipe: samplePipe }] })).toThrow('新增');
  expect(() => change(original, { items: [{ ...sphere, id: 'custom' }] })).toThrow('编号');
  const removed = change(edited, { remove: ['custom'] });
  expect(removed.layout.custom).toBeUndefined();
  expect(decorations(removed).map(row => row.name)).toEqual(['蓝球']);
  expect(decorations(placed).map(row => row.name)).toEqual(['旧摆件', '球']);
});

for (const template of [skyline, forestOffice]) {
  test(template.id + ' aligns the cup base with the transformed desktop after reload', () => {
    const change = (design, patch) => worldRoomEngine.change({ templateId: template.id, design },
      { roomId: 'room', version: 1, ...patch });
    const cup = { id: 'item-cup', name: '杯子', pipe: 'cup=cyl(.14,.42)|move(0,0,1.91)',
      support: 'executive', x: 3.25, z: .65 };
    const first = worldRoomEngine.normalize({ pipe: cup.pipe, layout: {
      custom: { support: 'executive', x: 2.85, z: .65, angle: 0, scale: 1 },
    } });
    const both = change(first, { items: [cup] });
    const moved = change(both, { layout: [{ id: 'executive', angle: 35, scale: .8, x: .5, z: -1 }] });
    const design = worldRoomEngine.normalize(moved);
    const scene = new T.Scene();
    const groups = { custom: new T.Group() };
    scene.add(groups.custom);
    customParts(groups.custom, design.pipe);
    syncDecorations(scene, groups, template)(design);
    validatePlacements(design, template);
    const boxes = decorations(design).map(item => {
      expect(item.transform.support).toBe('executive');
      const box = new T.Box3().setFromObject(groups[item.id], true);
      expect(box.min.y).toBeCloseTo((template === skyline ? .83 * 1.6995 : 1.69) * .8, 5);
      return box;
    });
    expect(boxes[0].intersectsBox(boxes[1])).toBe(false);
    expect(() => change(original, { items: [{ ...cup, pipe: 'v=box(4,4,4)' }] })).toThrow('边界');
  });
}
