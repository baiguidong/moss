import { forestOffice, type WorldTemplate } from '../../../../worlds/studio/templates';
import { designFromText, original, type Design } from './world-design';

export type SavedRoom = { id: string; name: string; templateId: string; design: Design };
export type Draft = Omit<SavedRoom, 'id'> & { task?: string; preview?: string; request?: string };
export type Room = { active: string; selected?: string; rooms: SavedRoom[]; draft?: Draft };

export function nextRoomName(room: Room, template: WorldTemplate) {
  let index = 1;
  while (room.rooms.some(item => item.name === template.name + ' ' + index)) index++;
  return template.name + ' ' + index;
}

export function saveRoom(room: Room, id: string) {
  const draft = room.draft;
  if (!draft || draft.task) throw Error('请等待设计完成');
  const name = draft.name.trim();
  if (!name) throw Error('请输入房间名称');
  if (room.rooms.some(item => item.name === name)) throw Error('已有同名房间，请换个名称');
  const saved = { id, name, design: draft.design, templateId: draft.templateId };
  return { active: saved.templateId, selected: id, rooms: [...room.rooms, saved] };
}
export type Atmosphere = { night: boolean; rain: boolean; brightness: number };

export function roomKey(account: string | undefined, project: string | null) {
  return JSON.stringify(['moss.office.v2', account, project]);
}

export function readRoom(account: string | undefined, project: string | null, templates: readonly WorldTemplate[]): Room {
  const room: Room = { active: forestOffice.id, rooms: [] };
  const available = (id: string) => templates.some(template => template.id === id);
  const parse = (value: unknown) => designFromText(JSON.stringify(value), original);
  try {
    const saved = JSON.parse(localStorage.getItem(roomKey(account, project)) || 'null');
    const choice = saved?.active ?? (project ? JSON.parse(localStorage.getItem(roomKey(account, null)) || 'null')?.active : undefined);
    if (available(choice)) room.active = choice;
    if (Array.isArray(saved?.rooms)) {
      for (const item of saved.rooms) {
        try {
          if (!item?.id || typeof item.name !== 'string' || !item.name.trim()) continue;
          room.rooms.push({ ...item, design: parse(item.design) });
          if (item.id === saved.selected && item.templateId === room.active) room.selected = item.id;
        } catch { /* Ignore a broken room independently. */ }
      }
      if (available(saved.draft?.templateId) && typeof saved.draft.name === 'string') {
        room.draft = { ...saved.draft, design: parse(saved.draft.design) };
      }
      return room;
    }
    // Convert each old template slot once. An empty rooms array also marks a completed migration.
    const previous = saved?.designs ?? {};
    if (!Object.hasOwn(previous, forestOffice.id)) {
      const legacy = localStorage.getItem(JSON.stringify(['moss.office.v1', account, project]));
      if (legacy) previous[forestOffice.id] = JSON.parse(legacy);
    }
    for (const [templateId, value] of Object.entries(previous)) {
      try {
        const id = 'legacy-' + templateId;
        const template = templates.find(item => item.id === templateId);
        room.rooms.push({ id, templateId, name: (template?.name || templateId) + ' 1', design: parse(value) });
        if (room.active === templateId) room.selected = id;
      } catch { /* A broken design should not reset the other rooms. */ }
    }
  } catch { /* Local storage may be disabled. */ }
  return room;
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
