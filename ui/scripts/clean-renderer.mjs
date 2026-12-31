import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rendererDir = path.join(uiRoot, 'dist', 'renderer');

// Release builds must not carry stale Vite chunks from previous development builds.
await fsp.rm(rendererDir, { recursive: true, force: true });
