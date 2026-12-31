import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createNativeVoiceInputController } from '../src/native-voice-input.mjs';

function voiceFixture(t, platform = 'win32') {
  const children = [];
  const events = [];
  const controller = createNativeVoiceInputController({
    platform,
    helper: fileURLToPath(import.meta.url),
    emit: (channel, payload) => {
      assert.equal(channel, 'voice-native:event');
      events.push(payload);
    },
    spawnHelper(command, args, options) {
      const child = Object.assign(new EventEmitter(), {
        command, args, options,
        stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
        killed: false,
        kill() { this.killed = true; },
        write(event) { this.stdout.write(JSON.stringify(event) + '\r\n'); },
      });
      children.push(child);
      if (platform === 'darwin') queueMicrotask(() => child.write({ type: 'helper-ready' }));
      return child;
    },
  });
  t.after(() => controller.dispose());
  return { controller, children, events };
}

test('Windows PowerShell can report the installed speech engines without opening the microphone', {
  skip: process.platform !== 'win32',
}, () => {
  const script = fileURLToPath(new URL('../build/native-voice/windows/voice-input.ps1', import.meta.url));
  const response = execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Probe',
  ], { encoding: 'utf8', timeout: 15000, windowsHide: true });
  const status = JSON.parse(response);
  assert.equal(status.type, 'status');
  assert.ok(['available', 'win-component', 'win-no-engine', 'win-language'].includes(status.code));
});

test('Windows shows the entry without probing PowerShell and reports failures only on use', async t => {
  const { controller, children, events } = voiceFixture(t);
  assert.equal((await controller.status()).available, true);
  assert.equal(children.length, 0);
  const { sessionId } = await controller.start({ language: 'zh-CN' });
  const first = children[0];
  assert.equal(first.command, 'powershell.exe');
  assert.equal(first.options.env.MOSS_VOICE_LANGUAGE, 'zh-CN');
  assert.equal(first.args.includes('-Probe'), false);
  first.write({ type: 'error', code: 'win-no-engine' });
  first.write({ type: 'end' });
  first.emit('close', 1);
  assert.deepEqual(events.map(e => e.type), ['error', 'end']);
  assert.equal(events[0].code, 'win-no-engine');
  assert.ok(events.every(e => e.sessionId === sessionId));
  await controller.start();
  assert.equal(children.length, 2);
});

test('ready, UTF-8 text split across reads, and a late final are delivered once', async t => {
  const { controller, children, events } = voiceFixture(t);
  const { sessionId } = await controller.start();
  const [child] = children;
  assert.deepEqual(events, []);
  child.write({ type: 'ready' });
  const partial = Buffer.from('{"type":"interim","text":"你好"}\r\n');
  const split = partial.indexOf('你') + 1;
  child.stdout.write(partial.subarray(0, split));
  child.stdout.write(partial.subarray(split));
  controller.stop('other');
  controller.stop(sessionId);
  controller.stop(sessionId);
  assert.deepEqual(JSON.parse(child.stdin.read()), { action: 'stop' });
  child.write({ type: 'final', text: '你好。' });
  child.write({ type: 'end' });
  child.emit('close', 0);
  assert.deepEqual(events.map(e => e.type), ['ready', 'interim', 'final', 'end']);
  assert.equal(events[1].text, '你好');
  assert.equal(events[2].text, '你好。');
});

test('an unexpected Windows process exit reports an error and allows immediate retry', async t => {
  const { controller, children, events } = voiceFixture(t);
  await controller.start();
  children[0].emit('close', 1);
  assert.deepEqual(events.map(e => e.type), ['error', 'end']);
  assert.match(events[0].message, /PowerShell/);
  const { sessionId } = await controller.start();
  controller.cancel(sessionId);
  assert.equal(children[1].killed, true);
  await controller.start();
  children[1].write({ type: 'ready' });
  children[1].write({ type: 'final', text: '已取消' });
  children[1].emit('close', 1);
  children[2].write({ type: 'ready' });
  assert.deepEqual(events.map(e => e.type), ['error', 'end', 'end', 'ready']);
});

test('Mac system dictation keeps a late first transcript and bounds the remaining stop time', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { controller, children, events } = voiceFixture(t, 'darwin');
  const { sessionId } = await controller.start({ language: 'zh-CN' });
  const [child] = children;
  child.write({ type: 'ready' });
  controller.stop(sessionId);
  t.mock.timers.tick(12000);
  assert.equal(child.killed, false);
  child.write({ type: 'interim', text: '系统' });
  child.write({ type: 'final', text: '系统听写' });
  child.write({ type: 'end' });
  assert.deepEqual(events.map(e => e.type), ['ready', 'interim', 'final', 'end']);
  const next = await controller.start();
  child.write({ type: 'interim', text: '下一句' });
  controller.stop(next.sessionId);
  t.mock.timers.tick(5001);
  assert.equal(child.killed, true);
});

test('Mac helper starts an asynchronous language warmup before the first session', async t => {
  const { controller, children } = voiceFixture(t, 'darwin');
  await controller.status();
  assert.deepEqual(JSON.parse(children[0].stdin.read()), {
    action: 'warm', language: 'zh-CN',
  });
});

test('a stalled start or stop cannot leave a session locked', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { controller, children, events } = voiceFixture(t);
  await controller.start();
  t.mock.timers.tick(15001);
  assert.equal(children[0].killed, true);
  const { sessionId } = await controller.start();
  children[1].write({ type: 'ready' });
  t.mock.timers.tick(16000);
  assert.equal(children[1].killed, false);
  controller.stop(sessionId);
  t.mock.timers.tick(5001);
  assert.equal(children[1].killed, true);
  assert.deepEqual(events.map(e => e.type), ['error', 'end', 'ready', 'error', 'end']);
  await controller.start();
});
