import type { Decoration, Design, ObjectId } from '../../ui/src/renderer-react/lib/world-design';
import type { RoomTemplate } from './room-templates';

type Vector = { x: number; y: number; z: number };
type Box = { min: Vector; max: Vector };

export function roomSnapshot(design: Design, template: RoomTemplate): {
  template: string;
  description: string;
  room: Box;
  finishes: RoomTemplate['finishes'];
  theme: number;
  plant: number;
  placements: Record<Exclude<ObjectId, 'custom'>, {
    name: string; base: RoomTemplate['placement'][ObjectId]; position: number[];
    angle: number; scale: number; color?: string;
  }>;
  surfaces: Record<'floor' | 'executive' | 'table', {
    width: number; depth: number; height: number; ellipse?: boolean; worldCenter: number[];
  }>;
  customOrigin: RoomTemplate['placement']['custom'];
  items: (Decoration & { worldBounds: Box })[];
};
export function validatePlacements(design: Design, template: RoomTemplate, changed?: ReadonlySet<string>): void;
export function customParts(parent: unknown, source: string): void;
export function syncDecorations(scene: unknown, groups: Record<string, unknown>, template: RoomTemplate): (design: Design) => void;
