import type { WorldTemplate } from '../../../../worlds/studio/templates';
import bobSkill from '../../../../skills/bob/SKILL.md?raw';
import bobScenes from '../../../../skills/bob/scenes.md?raw';

export const furniture = {
  executive: '主桌和工椅', library: '项目陈列柜', delivery: '成果台', salon: '会客沙发',
  table: '茶几', board: '决策板', custom: '自定义陈设',
};
export type ObjectId = keyof typeof furniture;
export type Transform = { x: number; z: number; angle: number; scale: number; color?: string };
export type Decoration = { id: string; name: string; pipe: string; transform: Transform };
export type Design = {
  layout: Partial<Record<ObjectId, Transform>>;
  pipe: string;
  name?: string;
  items?: Decoration[];
  theme?: number;
  plant?: number;
};
export const original: Design = {layout:{}, pipe:''};
export const identity: Transform = { x:0, z:0, angle:0, scale:1 };
export const limits = { x:[-8,8], z:[-5,5], angle:[-180,180], scale:[0.55,1.45] } as const;

export const decorationLimits = {...limits,x:[-20,20],z:[-18,18]} as const;

function numbers(value: string, count: number, min: number, max: number) {
  const list = value.split(',').map(part => part.trim());
  if (list.length !== count || list.some(part => !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(part) || +part < min || +part > max))
    throw Error('需要 '+count+' 个 '+min+' 至 '+max+' 的数值');
  return list.map(Number);
}

// This subset is shared with the browser renderer. No eval, imports or file operations.
export function parsePipe(source: string) {
  if (typeof source !== 'string' || source.length > 18000) throw Error('脚本最多 18000 个字符');
  const seen = new Set<string>();
  const parts = [];
  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    try {
      const fields = line.split('|').map(s => s.replaceAll(/\s/g, ''));
      const shape = /^([a-zA-Z]\w{0,47})=(box|sphere|cyl|cone|torus)\(([^()]+)\)$/.exec(fields.shift() || '');
      if (!shape || seen.has(shape[1])) throw Error('请给每个几何体指定唯一的名字和支持的形状');
      const [,name,type,dimensions] = shape;
      const size = numbers(dimensions, {box:3,sphere:1,cyl:2,cone:3,torus:2}[type]!, 0, 5);
      if (size.some((v,i) => v < .001 && !(type === 'cone' && i === 1))) throw Error('尺寸过小');
      let position = [0,0,0], rotation = [0,0,0], color = [.6,.75,.52];
      const rot = /^rot\(([^()]+)\)$/.exec(fields[0]);
      if (rot) { rotation = numbers(rot[1], 3, -360,360); fields.shift(); }
      const move = /^move\(([^()]+)\)$/.exec(fields[0]);
      if (move) { position = numbers(move[1],3,-9,9); fields.shift(); }
      const mat = /^mat\(color=\(([^()]+)\)\)$/.exec(fields[0]);
      if (mat) { color = numbers(mat[1],3,0,1); fields.shift(); }
      if (fields.length) throw Error('仅支持按顺序使用 rot、move、mat');
      seen.add(name);
      parts.push({name,type,size,position,rotation,color});
      if (parts.length > 100) throw Error('最多 100 个零件');
    } catch (error) {
      throw Error('第 '+(index+1)+' 行 · '+(error as Error).message);
    }
  }
  return parts;
}

export function designFromText(text:string, base: Design): Design {
  const raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (!raw.layout && !('pipe' in raw))) throw Error('未收到布置方案');
  const layout = {...base.layout};
  for (const [id,change] of Object.entries(raw.layout ?? {})) {
    if (!Object.hasOwn(furniture,id) || !change || typeof change !== 'object') throw Error('未知物件 '+id);
    const item = {...identity, ...layout[id as ObjectId], ...change};
    for (const [key, [lo,hi]] of Object.entries(id === 'custom' ? decorationLimits : limits)) {
      const v = item[key];
      if (!Number.isFinite(v) || v < lo || v > hi) throw Error(id+' 的 '+key+' 超出范围');
    }
    if (item.color !== undefined && !/^#[a-f\d]{6}$/i.test(item.color)) throw Error('颜色格式应为 #RRGGBB');
    layout[id as ObjectId] = {x:item.x,z:item.z,angle:item.angle,scale:item.scale,color:item.color};
  }
  const pipe = 'pipe' in raw ? raw.pipe : base.pipe;
  parsePipe(pipe);
  const next: Design = {...base,layout,pipe};
  for (const key of ['theme','plant'] as const) {
    if ([0,1,2].includes(raw[key])) next[key] = raw[key];
  }
  if (typeof raw.name === 'string') next.name = raw.name.slice(0,32);
  if ('items' in raw) {
    const seen = new Set<string>();
    if (!Array.isArray(raw.items) || raw.items.length > 30) throw Error('最多 30 件附加陈设');
    next.items = raw.items.map((entry: Decoration) => {
      if (!/^item-[a-z0-9-]{1,48}$/.test(entry.id) || seen.has(entry.id) || !parsePipe(entry.pipe).length)
        throw Error('无效的陈设');
      seen.add(entry.id);
      const transform = designFromText(JSON.stringify({layout:{custom:entry.transform}}), original).layout.custom!;
      return {id:entry.id,name:String(entry.name).slice(0,32),pipe:entry.pipe,transform};
    });
  }
  return next;
}

export const samplePipe = [
  'base = cyl(0.52,0.14) | move(0,0,0.07) | mat(color=(0.16,0.27,0.23))',
  'column = cyl(0.26,1.12) | move(0,0,0.67) | mat(color=(0.32,0.22,0.14))',
  'top = cyl(0.47,0.09) | move(0,0,1.26) | mat(color=(0.22,0.31,0.28))',
  'ring = torus(0.58,0.07) | rot(85,15,25) | move(0,0,1.94) | mat(color=(0.79,0.48,0.14))',
  'jade = sphere(0.25) | move(0,0,1.94) | mat(color=(0.12,0.46,0.32))',
].join('\n');

export function decorations(design: Design): Decoration[] {
  const first = {id:'custom', name:design.name || furniture.custom, pipe:design.pipe, transform:design.layout.custom || identity};
  return [...(design.pipe ? [first] : []), ...design.items ?? []];
}

export function putDecoration(base: Design, item: Decoration): Design {
  if (item.id === 'custom') return {...base, pipe:item.pipe, name:item.name, layout:{...base.layout,custom:item.transform}};
  const items = [...base.items ?? []];
  const index = items.findIndex(row => row.id === item.id);
  if (index < 0) items.push(item);
  else items[index] = item;
  return {...base,items};
}

export function proposalFromText(text: string, base: Design): Design {
  const raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('未收到布置方案');
  const {layout = {}, op, pipe, target, name, transform} = raw;
  if (op && !['add','edit','layout'].includes(op)) throw Error('请在布置面板中确认删除物件');
  const objectOperation = op === 'edit' || op === 'add' || pipe !== undefined;
  if (objectOperation && (Object.keys(layout).length || op === 'layout'))
    throw Error('请一次只调整一件陈设，原有布局已保留');
  if (Object.hasOwn(layout,'custom')) throw Error('请通过物件编号修改陈设');
  let next = designFromText(JSON.stringify({layout}),base);
  if (objectOperation) {
    const existing = op === 'edit' ? decorations(base).find(item => item.id === target) : undefined;
    if (op === 'edit' && !existing) throw Error('找不到要修改的物件');
    const source = pipe ?? existing?.pipe;
    if (!source || !parsePipe(source).length) throw Error('没有收到有效的物件，已保留原布局');
    if (!existing && base.pipe && !op && source.includes(base.pipe)) throw Error('请只生成新增物件，已保留原布局');
    const change = designFromText(JSON.stringify({layout:{custom:{...existing?.transform,...transform}}}),original);
    const id = existing?.id ?? (base.pipe ? 'item-'+(crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(3)).join('-')) : 'custom');
    next = putDecoration(next,{
      id, pipe:source, name:typeof name === 'string' && name.trim() ? name.trim().slice(0,32) :
        existing?.name || '陈设 '+(decorations(base).length+1),
      transform:change.layout.custom!,
    });
  }
  const normalized = designFromText(JSON.stringify(next),original);
  const signature = (value:Design) => JSON.stringify([
    Object.keys(furniture).map(key=>({...identity,...value.layout[key]})), decorations(value),
  ]);
  if (signature(base) === signature(normalized)) throw Error('方案没有产生变化，已保留原布局');
  return normalized;
}

export async function proposeDesign(request:string, base:Design, template:WorldTemplate, selected?: string) {
  const {summary} = await window.agentDesktop.createSession({
    title:'Moss 世界 · 空间设计',mode:'chat',permissionMode:'default',skillIds:['bob'],connectorIds:[],appIds:[],
  });
  const result = await window.agentDesktop.send({sessionId:summary.id, prompt:[
    '你是 Moss 房间设计师。以下是内置 Bob 技能和场景参考。请用其中的建模方法规划部件、接触面、比例和材质。',
    '<bob-skill>', bobSkill, bobScenes, '</bob-skill>',
    '本次只生成 Moss 实时预览方案。只输出 JSON，不使用工具、不执行命令、不读写文件。按要求调整已有家具，新增陈设则写 Bob Pipe。',
    '预览器仅接受下文的语法子集。把复杂形体拆成多个有名字的基础几何体，每个零件一种材质，注意底面与支撑面接触。不要使用参考中的完整 CLI 命令、函数、循环或十六进制材质。',
    '只返回一个 JSON 操作。调整内置家具用 {"op":"layout","layout":{"library":{"x":0.5,"color":"#234533"}}}，未改的键一律省略。',
    '新增用 {"op":"add","name":"落地灯","pipe":"...","transform":{"x":0,"z":0}}，pipe 只含新物件。编辑已有陈设用 {"op":"edit","target":"物件ID","pipe":"..."}，只重绘这一件，保留其未改的部件。只移动可省略 pipe。禁止删除。',
    '陈设的 transform 相对模板 custom 原点偏移。建议用 transform 定位，pipe 在自身原点附近建模，底部高度为 0。当前选中物件及可编辑陈设如下。',
    JSON.stringify({selected,items:decorations(base)}),
    JSON.stringify({furniture,limits,decorationLimits}),
    template.name, template.description, JSON.stringify(template.placement),
    '模板位置格式为 [x,y,z]，x 向右，y 向上，z 向前，单位米。layout 的 x、z、angle 是相对模板的偏移，angle 绕竖轴，scale 为相对倍率。',
    'pipe 为多行字符串，最多100个唯一命名零件。Bob 坐标 Z 向上，Y 向后，仅支持 box(w,d,h)、cyl(r,h)、sphere(r)、cone(r1,r2,h)、torus(R,r)。尺寸0.001到5，仅十进制数值。依次可选 rot、move、mat。颜色 0 到 1。示例：',
    samplePipe, '当前家具偏移', JSON.stringify(base.layout), '用户需求',request,
  ].join('\n')});
  if (!result.ok || !('assistantText' in result)) throw Error('error' in result ? result.error : '设计会话未返回方案');
  return proposalFromText(result.assistantText,base);
}
