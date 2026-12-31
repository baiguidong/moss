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

test('the Windows helper drains silent PCM to EOF without opening a microphone', {
  skip: process.platform !== 'win32',
}, t => {
  const script = fileURLToPath(new URL('../build/native-voice/windows/voice-input.ps1', import.meta.url));
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script];
  const options = { encoding: 'utf8', timeout: 20000, windowsHide: true };
  const status = JSON.parse(execFileSync('powershell.exe', [...args, '-Probe'], options));
  if (status.code !== 'available') return t.skip('Windows speech language unavailable');
  const output = execFileSync('powershell.exe', args, { ...options, input: Buffer.alloc(64000) });
  const events = output.trim().split(/\r?\n/u).map(line => JSON.parse(line));
  assert.deepEqual(events.map(e => e.type), ['ready', 'error', 'end']);
  assert.equal(events[1].code, 'win-no-speech');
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

test('Windows streams clipped mono PCM, drains the last frame and pads only one stop', async t => {
  const { controller, children, events } = voiceFixture(t);
  const { sessionId, captureAudio } = await controller.start({ language: 'zh-CN' });
  assert.equal(captureAudio, true);
  const [child] = children;
  controller.audio({ sessionId: 'other', samples: new Float32Array([1]) });
  controller.audio({ sessionId, samples: new Float32Array([-2, -1, -0.5, 0]) });
  child.write({ type: 'ready' });
  controller.audio({ sessionId, samples: new Float32Array([0.5, 1, 2]) });
  controller.stop('other');
  assert.equal(child.stdin.writableEnded, false);
  controller.stop(sessionId);
  controller.stop(sessionId);
  controller.audio({ sessionId, samples: new Float32Array([1]) });
  const pcm = child.stdin.read();
  assert.deepEqual(Array.from({ length: 7 }, (_, i) => pcm.readInt16LE(i * 2)),
    [-32768, -32768, -16384, 0, 16384, 32767, 32767]);
  assert.deepEqual(pcm.subarray(14), Buffer.alloc(38400));
  assert.equal(child.stdin.writableEnded, true);
  assert.deepEqual(events, []);
});

test('a malformed Windows frame ends the session and cannot affect the next one', async t => {
  const { controller, children, events } = voiceFixture(t);
  const { sessionId } = await controller.start();
  controller.audio({ sessionId, samples: new Float32Array(4097) });
  assert.equal(children[0].killed, true);
  assert.deepEqual(events.map(e => e.type), ['error', 'end']);
  await controller.start();
  controller.audio({ sessionId, samples: new Float32Array(640) });
  assert.equal(children[1].stdin.read(), null);
});

test('Windows UTF-8 text split across reads and a late final are delivered once', async t => {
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
  assert.equal(child.stdin.writableEnded, true);
  child.write({ type: 'final', text: '你好。' });
  child.write({ type: 'end' });
  child.emit('close', 0);
  assert.deepEqual(events.map(e => e.type), ['interim', 'final', 'end']);
  assert.equal(events[0].text, '你好');
  assert.equal(events[1].text, '你好。');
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
  assert.deepEqual(events.map(e => e.type), ['error', 'end', 'end']);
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
  controller.audio({ sessionId, samples: new Float32Array(640) });
  t.mock.timers.tick(16000);
  assert.equal(children[1].killed, false);
  controller.stop(sessionId);
  t.mock.timers.tick(5001);
  assert.equal(children[1].killed, true);
  assert.deepEqual(events.map(e => e.type), ['error', 'end', 'error', 'end']);
  await controller.start();
});

test('Windows waits for both the microphone and engine, and drains a cold stop', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { controller, children, events } = voiceFixture(t);
  await controller.start();
  children[0].write({ type: 'ready' });
  t.mock.timers.tick(15001);
  assert.equal(children[0].killed, true);
  assert.match(events[0].message, /麦克风/);

  const { sessionId } = await controller.start();
  controller.audio({ sessionId, samples: new Float32Array(640) });
  controller.stop(sessionId);
  t.mock.timers.tick(6000);
  children[1].write({ type: 'ready' });
  assert.equal(children[1].killed, false);
  children[1].write({ type: 'final', text: '短句' });
  children[1].write({ type: 'end' });
  t.mock.timers.tick(15000);
  assert.deepEqual(events.map(e => e.type), ['error', 'end', 'final', 'end']);
});
