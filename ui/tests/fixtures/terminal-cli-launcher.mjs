import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';

const [command, mode] = process.argv.slice(2);
const root = process.env['MOSS_' + command.toUpperCase() + '_DATA'];
const name = command + (process.platform === 'win32' ? '.exe' : '');

// Simulate a launcher that starts a setup process, then the actual CLI.
// The launcher intentionally hides the native status behind a generic 1.
const setup = spawn(process.execPath, ['-e', 'process.exit(0)']);
await once(setup, 'exit');
const file = path.join(root, 'runtime', 'fixture', 'package', 'bin', name);
const child = spawn(file, ['-e', mode === 'signal' ? "process.kill(process.pid,'SIGTERM')" : 'process.exit(73)', 'private-argument'], { stdio: 'inherit' });
try { await once(child, 'exit'); } catch { /* Exercise failed spawn. */ }
process.exitCode = 1;
