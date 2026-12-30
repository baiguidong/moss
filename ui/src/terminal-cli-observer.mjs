// Preloaded only in the managed Node launcher. The launcher can map a child's
// signal to a generic exit code, so observe the original ChildProcess here.
import { channel } from 'node:diagnostics_channel';
import { errorMonitor } from 'node:events';
import http from 'node:http';
import path from 'node:path';

const command = new URL(import.meta.url).searchParams.get('command');
if (command === 'codex' || command === 'opencode') {
  const prefix = 'MOSS_' + command.toUpperCase() + '_';
  const endpoint = process.env[prefix + 'ENDPOINT'];
  const ticket = process.env[prefix + 'TICKET'];
  const data = process.env[prefix + 'DATA'];
  if (data && ticket && /^http:\/\/127\.0\.0\.1:\d+$/.test(endpoint)) observe(command, data, endpoint, ticket);
}

function observe(command, data, endpoint, ticket) {
  const events = channel('child_process');
  const binary = command + (process.platform === 'win32' ? '.exe' : '');
  const runtime = path.join(data, 'runtime');
  const agent = new http.Agent({ maxSockets: 1 });
  const report = (event, code, signal) => {
    const headers = { authorization: 'Bearer ' + ticket, 'x-moss-cli-event': event };
    if (Number.isInteger(code)) headers['x-moss-cli-code'] = String(code);
    if (signal) headers['x-moss-cli-signal'] = signal;
    // Diagnostics must not block the CLI if the host has gone away.
    const request = http.request(endpoint + '/cli-event', {
      agent, method: 'POST', headers, signal: AbortSignal.timeout(750),
    }, response => response.resume());
    request.on('error', () => {});
    request.end();
  };
  function onChild({ process: child }) {
    // Node publishes before it populates spawnfile. Ignore tar and any other
    // setup processes, even a namesake outside the App's extracted runtime.
    const claim = () => {
      const file = child.spawnfile;
      if (!file || !path.isAbsolute(file) || path.basename(file) !== binary) return false;
      const relative = path.relative(runtime, file);
      if (path.isAbsolute(relative) || relative.startsWith('..' + path.sep)) return false;
      events.unsubscribe(onChild);
      return true;
    };
    const failed = () => { if (claim()) report('spawn-failed'); };
    child.once(errorMonitor, failed);
    child.once('spawn', () => {
      child.off(errorMonitor, failed);
      if (!claim()) return;
      report('started');
      child.once('exit', (code, signal) => report('exit', code, signal));
    });
  }
  events.subscribe(onChild);
}
