import { afterEach, beforeEach, expect, test } from 'bun:test';
import { forestOffice, skyline } from '../../worlds/studio/templates';
import { readAtmosphere, legacyRooms } from '../src/renderer-react/lib/world-preferences';

const storage = new Map<string, string>();
const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
beforeEach(() => {
  storage.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { get length(){return storage.size;},key:(index:number)=>[...storage.keys()][index],getItem: (key: string) => storage.get(key) ?? null },
  });
});
afterEach(() => {
  if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

test('same-account layouts from older storage groups form one library', () => {
  storage.set(JSON.stringify(['moss.office.v1','owner','a']),JSON.stringify({layout:{salon:{angle:15}}}));
  storage.set(JSON.stringify(['moss.office.v2','owner','b']),JSON.stringify({
    rooms:[{id:'ok',name:'新房间',templateId:skyline.id,design:{layout:{}}},{id:'bad',name:'无效',templateId:skyline.id,design:{pipe:'bad'}}],
  }));
  expect(legacyRooms('owner').rooms.map(room=>room.templateId)).toEqual([forestOffice.id,skyline.id]);
  expect(legacyRooms('owner').rooms[0].design.layout.salon?.angle).toBe(15);
  expect(legacyRooms('other').rooms).toEqual([]);
});

test('atmosphere preserves lights off and rejects invalid levels', () => {
  storage.set('one', JSON.stringify({night:true,rain:true,brightness:0}));
  storage.set('two', JSON.stringify({night:'yes',rain:1,brightness:-20}));
  expect(readAtmosphere('one')).toEqual({night:true,rain:true,brightness:0});
  expect(readAtmosphere('two')).toEqual({night:false,rain:false,brightness:45});
  storage.set('one','{');
  expect(readAtmosphere('one').brightness).toBe(45);
});
