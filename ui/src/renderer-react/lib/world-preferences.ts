import { forestOffice, type WorldTemplate } from '../../../../worlds/studio/templates';
import { designFromText, original, type Design } from './world-design';

export type Room = { active: string; designs: Record<string, Design> };
export type Atmosphere = { night: boolean; rain: boolean; brightness: number };

export function roomKey(account: string | undefined, project: string | null) {
  return JSON.stringify(['moss.office.v2', account, project]);
}

export function readRoom(account: string | undefined, project: string | null, templates: readonly WorldTemplate[]): Room {
  const designs: Record<string, Design> = {};
  let active = forestOffice.id;
  try {
    const saved = JSON.parse(localStorage.getItem(roomKey(account, project)) || 'null');
    const choice = saved?.active ?? (project ? JSON.parse(localStorage.getItem(roomKey(account, null)) || 'null')?.active : undefined);
    if (templates.some(template => template.id === choice)) active = choice;
    const previous = saved?.designs ?? {};
    if (!Object.hasOwn(previous, forestOffice.id)) {
      const legacy = localStorage.getItem(JSON.stringify(['moss.office.v1', account, project]));
      if (legacy) previous[forestOffice.id] = JSON.parse(legacy);
    }
    for (const [id, value] of Object.entries(previous)) {
      try { designs[id] = designFromText(JSON.stringify(value), original); }
      catch { /* A broken design should not reset the other rooms. */ }
    }
  } catch { /* Local storage may be disabled. */ }
  return { active, designs };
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
