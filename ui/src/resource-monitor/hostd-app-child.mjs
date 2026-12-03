import { EventEmitter, once } from 'node:events';
import http from 'node:http';
import { createInterface } from 'node:readline';

// Same message, stdout, stderr and exit events consumed by AppProcessSupervisor.
// Opening a launch stream is a single submission. It is never auto-retried.
export async function launchHostdApp(socketPath, spec) {
  const req = http.request({ socketPath, path: '/v1/apps/processes/run', method: 'POST', agent: false,
    headers: { 'Content-Type': 'application/x-ndjson' } });
  const headers = once(req, 'response');
  req.write(JSON.stringify(spec) + '\n');
  let response;
  req.on('error', error => response?.destroy(error));
  try {
    [response] = await headers;
    const reader = createInterface({ input: response, crlfDelay: Infinity });
    response.on('error', () => reader.close());
    reader.on('error', () => reader.close());
    const lines = reader[Symbol.asyncIterator]();
    if (response.statusCode !== 200) req.end();
    const first = await lines.next();
    if (first.done) throw new Error('App 启动连接已关闭。');
    const initial = JSON.parse(first.value);
    if (initial.code === 'unsupported_app_layout') { req.destroy(); return null; }
    if (!Number.isSafeInteger(initial.pid) || initial.pid <= 0) throw new Error(initial.message || 'App 启动失败。');
    let confirmExit;
    const exited = new Promise(resolve => { confirmExit = resolve; });
    const child = Object.assign(new EventEmitter(), {
      startHeartbeat(interval, timeout) { req.write(JSON.stringify({ heartbeat: { interval, timeout } }) + '\n'); },
      pid: initial.pid, connected: true, signalCode: null, exitCode: null,
      stdout: new EventEmitter(), stderr: new EventEmitter(),
      send(message, callback) { return req.write(JSON.stringify({ message }) + '\n', callback); },
      kill() { if (!req.writableEnded) req.end('{}\n'); },
      async terminateTree() {
        if (this.connected) this.kill();
        return exited;
      },
    });
    // Listeners are attached by the caller immediately after awaiting launch.
    setImmediate(async () => {
      let code = -1, reaped = false;
      try {
        for await (const line of lines) {
          const event = JSON.parse(line);
          if (event.failure) child.emit('failure', event.failure);
          else if (event.message) child.emit('message', event.message);
          else if (event.stream === 'stdout' || event.stream === 'stderr') child[event.stream].emit('data', Buffer.from(event.data, 'base64'));
          else if (Number.isInteger(event.exitCode)) { code = event.exitCode; reaped = event.treeReaped === true; child.restartDecision = event.restart; break; }
        }
      } catch (error) { child.emit('error', error); }
      finally {
        child.connected = false;
        child.exitCode = code;
        req.destroy();
        confirmExit(reaped);
        child.emit('exit', code, null);
      }
    });
    return child;
  } catch (error) { req.destroy(); throw error; }
}
