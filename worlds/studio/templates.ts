import type { ObjectId } from '../../ui/src/renderer-react/lib/world-design';

export type Placement = {
  position: [number, number, number];
  angle?: number;
  scale?: number;
};

export type WorldTemplate = {
  id: string;
  name: string;
  description: string;
  dashboard?: boolean;
  placement: Record<ObjectId, Placement>;
  finishes: { walnut: string; brass: string; green: string; books: string[] };
  light: { sky: number; ground: number; day: number; night: number; lamp: number; background: number };
  camera: {
    fov: number;
    yaw: number;
    pitch: number;
    zoom: number;
    zones: { name: string; x: number; z: number; yaw: number }[];
  };
  // A template can reuse the office renderer or supply a completely different room.
  load: () => Promise<typeof import('./live.js')>;
};

export const forestOffice: WorldTemplate = {
  id: 'forest-studio',
  name: '林间办公室',
  description: '主桌居中，陈列柜在左后，成果台和决策板在右后。沙发靠右墙朝向中央，茶几在沙发前方。自定义陈设原点在主桌左前方地面。',
  placement: {
    executive: { position: [0, 0, 0] },
    library: { position: [-6.17, 0, -4.56], scale: 1.2 },
    delivery: { position: [5.57, 0, -1.95] },
    board: { position: [6.14, 4.18, -5.71] },
    salon: { position: [7.12, 0, 2.13], angle: -90, scale: .94 },
    table: { position: [4.86, 0, 2.56], scale: .9 },
    custom: { position: [-4.35, 0, 3.2] },
  },
  finishes: {
    walnut: '665043', brass: 'cf9351', green: '20483b',
    books: ['#28524b','#a15535','#334a5e','#68523c','#36594c','#8d6938'],
  },
  light: { sky: 0xfff4df, ground: 0xffc0a3, day: 0xffe5bc, night: 0x809fff, lamp: 0xffac50, background: 0x588873 },
  camera: {
    fov: 39, yaw: -.11, pitch: .309, zoom: 1.065,
    zones: [
      { name:'资料区', x:-5.9, z:-.42, yaw:.3 },
      { name:'主工位', x:0, z:0, yaw:-.11 },
      { name:'会客区', x:6.36, z:2.24, yaw:-.78 },
    ],
  },
  load: () => import('./live.js'),
};

export const skyline: WorldTemplate = {
  id: 'skyline',
  name: '云端会客厅',
  dashboard: true,
  description: '城市高层行政办公室，左右墙 x=±11.5，前后墙 z=±10。双屏主桌在中间偏前，正对胡桃木墙上的交互大屏。左侧是皮沙发和茶几，右窗边是项目档案柜和成果台，新增陈设原点在左前方。',
  placement: {
    executive: { position:[0,0,4.12], scale:.83 },
    library: { position:[10.25,0,1.85], angle:-90 },
    delivery: { position:[10.25,0,-4.22], angle:-90 },
    board: { position:[0,4.12,-9.68], scale:.94 },
    salon: { position:[-10,0,-1.45], angle:90 },
    table: { position:[-7.55,0,-1.45], angle:90 },
    custom: { position:[-6.25,0,5.75] },
  },
  finishes: {
    walnut:'694537', brass:'ba9659', green:'324243',
    books:['#283542','#384b50','#6c4330','#222831'],
  },
  light:{sky:0xfff8ed,ground:0xf3ccab,day:0xffdeb4,night:0x94baff,lamp:0xffb55c,background:0x998875},
  camera:{
    fov:43, yaw:0, pitch:.17, zoom:1,
    zones:[
      {name:'会客区', x:-8.1, z:-1.45, yaw:1.13},
      {name:'主工位', x:0, z:0, yaw:-.055},
      {name:'档案区', x:9.35, z:-1, yaw:-1.12},
    ],
  },
  load: () => import('./skyline/index.js'),
};

export const worldTemplates: readonly WorldTemplate[] = [forestOffice, skyline];
