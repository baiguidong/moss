import { forestOffice, worldTemplates } from '../../../../worlds/studio/templates';
import { designFromText, original, type Design, type SceneGeometry } from './world-design';

export type SavedRoom = { id: string; name: string; templateId: string; design: Design; version: number };
export type RoomLibrary = { selected: string; rooms: SavedRoom[] };
export type RoomView = { selected: string; rooms: (Omit<SavedRoom, 'design'> & { design?: Design })[] };
export type WorldContext = { roomId: string; version: number; focused?: string; geometry?: SceneGeometry['geometry'] };
export type Atmosphere = { night: boolean; rain: boolean; brightness: number };

// Read old device-local layouts once. The host tracks imported IDs even after a room is deleted.
export function legacyRooms(account?: string): RoomLibrary {
  const result: RoomLibrary = { selected: forestOffice.id, rooms: [] };
  const keys = new Set<string>();
  try {
    for (let i=0;i<localStorage.length;i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith('["moss.office.v')) continue;
      try {
        const [kind,owner,group] = JSON.parse(key);
        if ((kind==='moss.office.v2'||kind==='moss.office.v1') && owner===(account??null)) keys.add(group);
      } catch { /* Ignore a malformed storage key. */ }
    }
    for (const group of keys) {
      const read = (kind:string)=>JSON.parse(localStorage.getItem(JSON.stringify([kind,account,group])) || 'null');
      try {
        const saved = read('moss.office.v2');
        const add = (id:string, templateId:string, name:string, design:unknown)=>{
          if (!id || !worldTemplates.some(row=>row.id===templateId) || !name?.trim()) return;
          try {
            const key = JSON.stringify([group,id]);
            result.rooms.push({id:key,templateId,name,design:designFromText(JSON.stringify(design),original),version:1});
            if (!group && saved?.selected===id) result.selected = key;
          } catch { /* A bad layout must not block the remaining rooms. */ }
        };
        if (Array.isArray(saved?.rooms)) {
          for (const room of saved.rooms) if (room) add(room.id,room.templateId,room.name,room.design);
          const draft = saved.draft;
          if (draft?.design) add('draft',draft.templateId,draft.name || '旧版试摆',draft.design);
        } else {
          const designs = saved?.designs ?? {};
          const old = read('moss.office.v1');
          if (old && !designs[forestOffice.id]) designs[forestOffice.id]=old;
          for (const template of worldTemplates) {
            if (designs[template.id]) add(template.id,template.id,template.name+' 1',designs[template.id]);
          }
        }
      } catch { /* Preserve valid layouts from other storage entries. */ }
    }
  } catch { /* Storage can be disabled. */ }
  return result;
}

export function readAtmosphere(key: string): Atmosphere {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key) || 'null'); }
  catch { /* Use daylight defaults. */ }
  const level = saved?.brightness;
  return {
    night: saved?.night === true,
    rain: saved?.rain === true,
    brightness: Number.isInteger(level) && level >= 0 && level <= 100 ? level : 45,
  };
}
