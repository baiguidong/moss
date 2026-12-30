import { forestOffice as forest, skyline as city, type RoomTemplate } from './room-templates';
export type { Placement } from './room-templates';

export type WorldTemplate = RoomTemplate & {
  load: () => Promise<typeof import('./live.js')>;
};

export const forestOffice: WorldTemplate = { ...forest, load: () => import('./live.js') };
export const skyline: WorldTemplate = { ...city, load: () => import('./skyline/index.js') };
export const worldTemplates: readonly WorldTemplate[] = [forestOffice, skyline];
