import type { Bounds } from 'react-screenshots';

export type CaptureSource = {
  url: string;
  width: number;
  height: number;
  long?: boolean;
};

type EditorBridge = {
  init(): Promise<{ png: Uint8Array; width: number; height: number; dark: boolean; allowScroll: boolean }>;
  ready(): Promise<boolean>;
  select(): Promise<boolean>;
  scroll(bounds: Bounds): Promise<boolean>;
  frame(): Promise<Uint8Array | null>;
  resume(): Promise<void>;
  review(): Promise<boolean>;
  cancel(): Promise<void>;
  complete(png: Uint8Array, parts?: Uint8Array[]): Promise<boolean>;
  save(png: Uint8Array): Promise<boolean>;
  onPause(callback: () => void): () => void;
};

declare global {
  interface Window { captureEditor: EditorBridge }
}

export const bridge = window.captureEditor;

export function errorMessage(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/^.*?Error: /, '');
}
