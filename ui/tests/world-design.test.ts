import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorkspaceFileService } from '../src/workspace-files.mjs';
import { createWorldDesignTasks } from '../src/world-design-tasks.mjs';
import * as T from '../node_modules/three/build/three.module.js';
import { forestOffice, skyline } from '../../worlds/studio/templates';
import { customParts, placeItem, syncDecorations } from '../../worlds/studio/placement.js';
import { decorations, proposalFromText, designFromText, original, parsePipe, samplePipe } from '../src/renderer-react/lib/world-design';

test('design session edits a private file copy and receives only a short task', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const workspace = mkdtempSync(join(tmpdir(),'moss-room-'));
  const id = 'world-design-'+crypto.randomUUID();
  const summary = {id,workspace,sessionDir:workspace,agentMode:'local'};
  let created = false;
  const service = createWorkspaceFileService({assertWorkspaceVersionIdle(){},allowMediaRoot(){}});
  const load = name=>readFileSync(join(workspace,name),'utf8');
  const worldDesign = createWorldDesignTasks({
    getSession:()=>created ? summary : undefined,
    allowFullAccess:()=>true,
    async createSession(request) {
      expect(request.permissionMode).toBe('bypassPermissions');
      created = true;
      expect(request.skillIds).toEqual(['bob']);
      return {summary};
    },
    async send({sessionId,prompt}) {
      expect(sessionId).toBe(id);
      expect(prompt.length).toBeLessThan(100);
      expect(prompt).toContain('ROOM.md');
      expect(prompt).toContain('调整布局');
      expect(load('BOB.md')).toBe(readFileSync(new URL('../../skills/bob/SKILL.md',import.meta.url),'utf8'));
      expect(load('scene.json')).toContain(skyline.description);
      expect(load('template.pipe').length).toBeGreaterThan(100000);
      expect(load('custom.pipe')).toBe(samplePipe);
      const copy=JSON.parse(load('room.json'));
      copy.layout.library={x:-1};
      writeFileSync(join(workspace,'room.json'),JSON.stringify(copy));
      writeFileSync(join(workspace,'default.json'),'{}');
      return {ok:true,assistantText:'已完成'};
    },
  });
  const agentDesktop = {worldDesign,readWorkspaceFile:({filePath})=>service.readWorkspaceFile(summary,filePath)};
  try {
    Object.defineProperty(globalThis,'window',{configurable:true,value:{agentDesktop}});
    const start = {...original,pipe:samplePipe};
    const {startDesign,awaitDesign} = await import('../src/renderer-react/lib/world-design-workspace');
    await startDesign(id,'调整布局',start,skyline);
    const result = await awaitDesign(id,start,skyline);
    expect(result.layout.library.x).toBe(-1);
    expect(result.pipe).toBe(samplePipe);
    expect(start.layout).toEqual({});
    expect(original).toEqual({layout:{},pipe:''});
  } finally {
    rmSync(workspace,{recursive:true,force:true});
    if (previous) Object.defineProperty(globalThis,'window',previous);
    else Reflect.deleteProperty(globalThis,'window');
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

test('additional objects survive edit, undo snapshot and reload without replacing legacy geometry', () => {
  const propose = (data,base=original) => proposalFromText(JSON.stringify(data),base);
  const first = placeItem(propose({pipe:samplePipe}), 'custom',skyline,true);
  const second = propose({op:'add',name:'球',pipe:'p=sphere(.3)|move(0,0,.3)'},first);
  const target = second.items![0].id;
  const placed = placeItem(second,target,skyline,true);
  expect(placed.pipe).toEqual(first.pipe);
  expect(placed.layout).toEqual(first.layout);
  expect(placed.items![0].transform).not.toEqual(first.layout.custom);
  const edited = propose({op:'edit',target,transform:{angle:42}},placed);
  expect(edited.items![0].transform.angle).toBe(42);
  expect(placed.items![0].transform.angle).toBe(0);
  expect(decorations(designFromText(JSON.stringify(edited),original))).toEqual(decorations(edited));
  expect(()=>propose({layout:{}},first)).toThrow();
  expect(()=>propose({op:'edit',target:'missing',pipe:samplePipe},first)).toThrow();
  expect(()=>propose({op:'delete',target},placed)).toThrow();
  expect(()=>placeItem(propose({op:'edit',target,transform:{x:-8}},placed),target,skyline)).toThrow();
  expect(()=>placeItem(propose({op:'edit',target,transform:first.layout.custom},placed),target,skyline)).toThrow();
});

for (const template of [skyline,forestOffice]) {
  test(template.id + ' aligns the cup base with the transformed desktop after reload', () => {
    const reply = x=>JSON.stringify({op:'add',pipe:'cup=cyl(.14,.42)|move(0,0,1.91)',transform:{support:'executive',x,z:.65}});
    const first = placeItem(proposalFromText(reply(2.85),original),'custom',template);
    const more = proposalFromText(reply(3.25),first);
    const both = placeItem(more,more.items[0].id,template,true);
    const design = designFromText(JSON.stringify({...both,layout:{...both.layout,executive:{angle:35,scale:.8,x:.5,z:-1}}}),original);
    const scene = new T.Scene();
    const groups = {custom:new T.Group()};
    scene.add(groups.custom);
    customParts(groups.custom,design.pipe);
    syncDecorations(scene,groups,template)(design);
    const boxes = decorations(design).map(item=>{
      expect(item.transform.support).toBe('executive');
      expect(placeItem(design,item.id,template)).toBe(design);
      const box = new T.Box3().setFromObject(groups[item.id],true);
      expect(box.min.y).toBeCloseTo((template===skyline ? .83*1.6995 : 1.69)*.8,5);
      return box;
    });
    expect(boxes[0].intersectsBox(boxes[1])).toBe(false);
    const huge = proposalFromText(JSON.stringify({op:'add',pipe:'v=box(4,4,4)',transform:{support:'executive',x:0,z:0}}),original);
    expect(()=>placeItem(huge,'custom',template,true)).toThrow('边界');
  });
}
