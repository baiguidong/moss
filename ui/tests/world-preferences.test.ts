import { afterEach, beforeEach, expect, test } from 'bun:test';
import { forestOffice, skyline, worldTemplates } from '../../worlds/studio/templates';
import { readAtmosphere, readRoom, roomKey } from '../src/renderer-react/lib/world-preferences';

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
  expect(room.designs[forestOffice.id].layout.salon?.angle).toBe(15);
  expect(readRoom('other', 'a', worldTemplates).designs).toEqual({});
  expect(readRoom('owner', null, worldTemplates).designs).toEqual({});
  storage.set(roomKey('owner','a'), JSON.stringify({active:forestOffice.id,designs:{[forestOffice.id]:{layout:{}}}}));
  expect(readRoom('owner','a',worldTemplates).designs[forestOffice.id].layout).toEqual({});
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
  expect(fallback.designs[forestOffice.id].layout.library?.x).toBe(-1);
  expect(fallback.designs[second.id].layout.library?.x).toBe(2);
  expect(fallback.designs.invalid).toBeUndefined();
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
  expect(readRoom('owner','new',worldTemplates)).toEqual({active:skyline.id,designs:{}});
  storage.set(roomKey('owner','saved'), JSON.stringify({active:forestOffice.id,designs:{}}));
  expect(readRoom('owner','saved',worldTemplates).active).toBe(forestOffice.id);
});
