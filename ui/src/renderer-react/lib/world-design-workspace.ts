import bobSkill from '../../../../skills/bob/SKILL.md?raw';
import bobScenes from '../../../../skills/bob/scenes.md?raw';
import { lines } from '../../../../worlds/studio/studio-source.mjs';
import { placeItem, roomSnapshot } from '../../../../worlds/studio/placement.js';
import type { WorldTemplate } from '../../../../worlds/studio/templates';
import {
  decorations, designFromText, limits, decorationLimits, original, parsePipe, putDecoration,
  type Design, type SceneGeometry,
} from './world-design';

const guide = `当前目录是房间工作副本。先读 room.json，按需查看 scene.json 中的当前家具、表面和物件范围，以及 geometry.json 中的世界包围盒 [所属组,名称,minXYZ,maxXYZ]。
template.pipe 是模板原始几何参考，实际位置以 scene.json 为准。default.json 是重置参考。Bob 建模资料在 BOB.md 和 scenes.md。
仅修改 room.json 和各陈设同名的 .pipe 文件。保留未要求改变的内容和所有原有 ID，不要删除陈设。完成后简短回复，不要粘贴文件。
room.json 的 layout 记录内置家具相对模板的偏移。可修改 x、z、angle、scale、color（#RRGGBB）。theme 和 plant 均为 0 到 2 的整数。
items 每项包含 id、name 和 transform。新增时使用唯一的 item- 加小写英文数字和连字符，写入对应的 <id>.pipe 文件。原有的 custom 是兼容编号。
根据房间和需求自行选择 transform.support、x、z。floor 使用世界坐标，executive 和 table 使用对应支撑面的局部坐标，原点在表面中心。x 向右、z 向前，程序自动贴合底部。angle 为角度，scale 为倍率。没有 support 的旧陈设相对 customOrigin 偏移。
陈设 Pipe 仅支持每行一个唯一英文名 = 形状，最多 100 个零件。Bob 的 Z 向上，Y 向后。支持 box(w,d,h)、cyl(r,h)、sphere(r)、cone(r1,r2,h)、torus(R,r)，尺寸 0.001 到 5。依次可选 | rot(x,y,z) | move(x,y,z) | mat(color=(r,g,b))，移动范围 ±9，颜色 0 到 1。仅用十进制数值。模板脚本的高级语法不能用于新增陈设。`;

function manifest(design: Design) {
  const {custom,...layout} = design.layout;
  return {
    layout,theme:design.theme ?? 0,plant:design.plant ?? 0,
    items:decorations(design).map(({id,name,transform})=>({id,name,transform})),
  };
}

async function importRoom(base:Design, template:WorldTemplate, read:(name:string)=>Promise<string>) {
  const raw = JSON.parse(await read('room.json'));
  const before = decorations(base);
  if (!raw?.layout || typeof raw.layout !== 'object' || Array.isArray(raw.layout) || 'custom' in raw.layout ||
      !Array.isArray(raw.items) || raw.items.length>31 || ![0,1,2].includes(raw.theme) || ![0,1,2].includes(raw.plant))
    throw Error('room.json 的布局、配色或陈设清单无效');
  const ids = new Set<string>();
  for (const row of raw.items) {
    if (typeof row?.id !== 'string' || !/^(?:custom|item-[a-z0-9-]{1,48})$/.test(row.id) ||
        ids.has(row.id) || typeof row.name !== 'string' || !row.name.trim())
      throw Error('陈设名称或编号无效，编号必须唯一');
    ids.add(row.id);
  }
  if (before.some(row=>!ids.has(row.id))) throw Error('请保留已有陈设和编号');
  let next = designFromText(JSON.stringify({layout:raw.layout,theme:raw.theme,plant:raw.plant}),base);
  for (const {id,name,transform} of raw.items) {
    if (!transform || (!before.some(row=>row.id===id) && (!transform.support ||
        !Number.isFinite(transform.x) || !Number.isFinite(transform.z)))) throw Error('请为新增陈设选择支撑面和坐标');
    const pipe = await read(id+'.pipe');
    if (!parsePipe(pipe).length) throw Error(id+'.pipe 没有内容');
    next = putDecoration(next,{id,name,transform,pipe});
  }
  next = designFromText(JSON.stringify(next),original);
  const signature = (design:Design) => JSON.stringify({...manifest(design),items:decorations(design)});
  if (signature(next)===signature(base)) throw Error('未检测到工作副本的变化');
  const furnitureChanged = JSON.stringify(manifest(base).layout)!==JSON.stringify(manifest(next).layout);
  for (const item of decorations(next)) {
    const previous = before.find(row=>row.id===item.id);
    if (JSON.stringify(previous)!==JSON.stringify(item) || furnitureChanged)
      placeItem(next,item.id,template);
  }
  return next;
}

function reader(sessionId:string,workspace:string) {
  return async (name:string) => {
    const filePath = workspace.replace(/[\\/]+$/,'')+'/'+name;
    const result = await window.agentDesktop.readWorkspaceFile({sessionId,filePath});
    if (result.truncated || typeof result.content !== 'string') throw Error(name+' 无法完整读取');
    return result.content;
  };
}

export function startDesign(id:string, request:string, base:Design, template:WorldTemplate, selected?:string, scene?:SceneGeometry) {
  const active = scene && new Set(scene.sourceIds);
  const snapshot = roomSnapshot(base,template);
  const json = (value:unknown)=>JSON.stringify(value,null,2);
  const files:Record<string,string> = {
    'ROOM.md':guide, 'BOB.md':bobSkill, 'scenes.md':bobScenes,
    'template.pipe':lines.filter(line=>!active || active.has(line.split(' ')[0])).join('\n'),
    'default.json':json(manifest(original)),
    'scene.json':json({...snapshot,items:snapshot.items.map(({pipe,...item})=>item),selected,limits,decorationLimits}),
    'geometry.json':(scene?.geometry ?? []).length ? '[\n'+scene.geometry.map(row=>JSON.stringify(row)).join(',\n')+'\n]' : '[]',
    'room.json':json(manifest(base)),
  };
  for (const item of decorations(base)) files[item.id+'.pipe']=item.pipe;
  return window.agentDesktop.worldDesign({action:'start',id,request,files});
}

export async function awaitDesign(id:string, base:Design, template:WorldTemplate, signal?:AbortSignal) {
  const api = window.agentDesktop;
  while (true) {
    signal?.throwIfAborted();
    const result = await api.worldDesign({id,action:'status'});
    if (result.state === 'running') {
      await new Promise(resolve => setTimeout(resolve,750));
      continue;
    }
    if (result.state === 'failed' || !result.workspace) throw Error(result.error || '设计任务失败');
    try {
      return await importRoom(base,template,reader(id,result.workspace));
    } catch(error) {
      signal?.throwIfAborted();
      if (result.retry) throw error;
      await api.worldDesign({id,action:'retry',request:(error as Error).message.slice(0,160)});
    }
  }
}

// Old design sessions have no task receipt. Only offer missing additions on the matching original scene.
export async function recoverDesign(base:Design, template:WorldTemplate, sessionId:string, workspace:string) {
  const read = reader(sessionId,workspace);
  const scene = JSON.parse(await read('scene.json'));
  const current = roomSnapshot(base,template);
  if (scene.template !== template.name || !Array.isArray(scene.items) ||
      JSON.stringify(scene.placements)!==JSON.stringify(current.placements) ||
      scene.items.some(item=>!current.items.some(row=>row.id===item.id &&
        JSON.stringify(row.transform)===JSON.stringify(item.transform)))) return;
  const raw = JSON.parse(await read('room.json'));
  const added = raw.items.filter(item=>!current.items.some(row=>row.id===item.id));
  if (!added.length) return;
  const copy = manifest(base);
  const source = new Map(decorations(base).map(row=>[row.id+'.pipe',row.pipe]));
  return importRoom(base,template,async name=>name==='room.json'
    ? JSON.stringify({...copy,items:[...copy.items,...added]}) : source.get(name) ?? read(name));
}
