import { afterEach, beforeEach, expect, test } from 'bun:test';
import { forestOffice, skyline, worldTemplates } from '../../worlds/studio/templates';
import { readAtmosphere, readRoom, roomKey, saveRoom } from '../src/renderer-react/lib/world-preferences';

const storage = new Map<string, string>();
const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
beforeEach(() => {
  storage.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => storage.get(key) ?? null },
  });
});
afterEach(() => {
  if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

test('old layouts belong to the default template and the original account and project', () => {
  const legacy = JSON.stringify(['moss.office.v1', 'owner', 'a']);
  storage.set(legacy, JSON.stringify({layout:{salon:{angle:15}}}));
  const room = readRoom('owner', 'a', worldTemplates);
  expect(room.active).toBe(forestOffice.id);
  expect(room.rooms[0].design.layout.salon?.angle).toBe(15);
  expect(readRoom('other', 'a', worldTemplates).rooms).toEqual([]);
  expect(readRoom('owner', null, worldTemplates).rooms).toEqual([]);
  storage.set(roomKey('owner','a'), JSON.stringify({active:forestOffice.id,designs:{[forestOffice.id]:{layout:{}}}}));
  expect(readRoom('owner','a',worldTemplates).rooms[0].design.layout).toEqual({});
});

test('unavailable templates retain their designs, invalid data is isolated', () => {
  const second = {...forestOffice, id:'test'};
  storage.set(roomKey('owner',null), JSON.stringify({
    active:second.id, designs:{
      [forestOffice.id]:{layout:{library:{x:-1}}},
      [second.id]:{layout:{library:{x:2}}},
      invalid:{pipe:'invalid()'},
    },
  }));
  const fallback = readRoom('owner',null,worldTemplates);
  expect(fallback.active).toBe(forestOffice.id);
  expect(fallback.rooms[0].design.layout.library?.x).toBe(-1);
  expect(fallback.rooms[1].design.layout.library?.x).toBe(2);
  expect(fallback.rooms).toHaveLength(2);
  expect(readRoom('owner',null,[...worldTemplates,second]).active).toBe(second.id);
});

test('atmosphere preserves lights off and rejects invalid levels', () => {
  storage.set('one', JSON.stringify({night:true,rain:true,brightness:0}));
  storage.set('two', JSON.stringify({night:'yes',rain:1,brightness:-20}));
  expect(readAtmosphere('one')).toEqual({night:true,rain:true,brightness:0});
  expect(readAtmosphere('two')).toEqual({night:false,rain:false,brightness:45});
  storage.set('one','{');
  expect(readAtmosphere('one').brightness).toBe(45);
});

test('projects inherit the room style until their own layout is saved', () => {
  storage.set(roomKey('owner',null), JSON.stringify({active:skyline.id,designs:{[skyline.id]:{layout:{salon:{angle:10}}}}}));
  expect(readRoom('owner','new',worldTemplates)).toEqual({active:skyline.id,rooms:[]});
  storage.set(roomKey('owner','saved'), JSON.stringify({active:forestOffice.id,designs:{}}));
  expect(readRoom('owner','saved',worldTemplates).active).toBe(forestOffice.id);
});

test('draft and named copies stay separate from templates and previous layouts', () => {
  const key = roomKey('owner',null);
  storage.set(JSON.stringify(['moss.office.v1','owner',null]),JSON.stringify({layout:{library:{x:2}}}));
  const read = ()=>readRoom('owner',null,worldTemplates);
  const room = read();
  expect(room.selected).toBe(room.rooms[0].id);
  room.draft = {name:'  工作间 ',templateId:room.active,design:{layout:{},pipe:'',theme:2}};
  storage.set(key,JSON.stringify(room));
  expect(read().rooms).toHaveLength(1);
  const saved = saveRoom(read(),'my-copy');
  expect(saved.rooms.map(r=>r.name)).toEqual([forestOffice.name+' 1','工作间']);
  expect(saved.rooms[0].design.layout.library.x).toEqual(2);
  storage.set(key,JSON.stringify(saved));
  expect(read().selected).toBe('my-copy');
  expect(read().draft).toBeUndefined();
  expect(()=>saveRoom({...saved,draft:room.draft},'other')).toThrow('同名');
  storage.set(key,JSON.stringify({active:room.active,rooms:[]}));
  expect(read().rooms).toEqual([]);
});
