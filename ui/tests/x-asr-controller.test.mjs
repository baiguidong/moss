import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createXAsrController, xAsrVocabulary } from '../src/voice/x-asr-controller.mjs';
import { xAsrPackage } from '../src/voice/x-asr-download.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'moss-asr-worker-'));
  const children = [];
  const events = [];
  const controller = createXAsrController({
    root,
    emit(channel, event) {
      if (channel === 'voice-native:event') events.push(event);
    },
    spawnWorker() {
      const exited = Promise.withResolvers();
      const child = Object.assign(new EventEmitter(), {
        commands: [],
        send(message, callback) { this.commands.push(message); callback(); },
        kill() { this.killed = true; exited.resolve(); },
      });
      children.push(child);
      return { child, ready: Promise.resolve(), closed: exited.promise };
    },
  });
  t.after(async () => {
    controller.dispose();
    await rm(root, { recursive: true, force: true });
  });
  async function install() {
    const spec = xAsrPackage();
    await mkdir(path.join(root, 'x-asr'));
    for (const file of ['sherpa-onnx.node', 'encoder.int8.onnx', spec.target + '-' + spec.version]) {
      await writeFile(path.join(root, 'x-asr', file), '');
    }
    await controller.manage('x-asr');
  }
  return { children, controller, events, install };
}

test('X-ASR does not load a worker on a clean install', async t => {
  const { children, controller } = await fixture(t);
  assert.equal(children.length, 0);
  assert.equal(controller.selected, false);
  controller.warm();
  assert.throws(() => controller.start(), /不可用/);
  assert.equal(children.length, 0);
});

test('X-ASR reuses one process, drops cancelled results and refuses to delete during recording', {
  skip: !xAsrPackage(),
}, async t => {
  const { controller, children, events, install } = await fixture(t);
  await install();
  controller.warm();
  assert.equal(children.length, 1);
  assert.deepEqual(children[0].commands, []);
  const first = controller.start();
  controller.cancel(first.sessionId);
  const current = controller.start();
  assert.equal(current.captureAudio, true);
  assert.equal(children.length, 1);
  assert.match((await controller.manage('remove')).error, /先结束/);
  assert.throws(() => controller.start(), /正在进行/);
  const child = children[0];
  child.emit('message', { ...first, type: 'final', text: 'stale' });
  controller.audio({ ...first, samples: new Float32Array(640) });
  controller.audio({ ...current, samples: new Float32Array(640) });
  controller.stop(current.sessionId);
  controller.stop(current.sessionId);
  child.emit('message', { ...current, type: 'final', text: '你好' });
  child.emit('message', { ...current, type: 'end' });
  assert.deepEqual(events.map(event => event.type), ['end', 'final', 'end']);
  assert.deepEqual(child.commands.map(event => event.action), ['start', 'cancel', 'start', 'audio', 'stop']);
  await controller.manage('system');
  assert.equal(child.killed, true);
});

test('the pinned SentencePiece vocabulary converts binary scores and rejects truncated pieces', () => {
  const piece = Buffer.from([10, 8, 10, 1, 65, 21, 0, 0, 0, 0]);
  piece.writeFloatLE(-3.25, 6);
  const model = Buffer.concat(Array(5000).fill(piece));
  assert.equal(xAsrVocabulary(model), 'A -3.25\n'.repeat(5000));
  assert.throws(() => xAsrVocabulary(model.subarray(0, -1)), /分词/);
});

test('X-ASR times out if capture never begins and releases resources on disposal', {
  skip: !xAsrPackage(),
}, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { controller, children, events, install } = await fixture(t);
  await install();
  controller.start();
  t.mock.timers.tick(30001);
  assert.equal(children[0].killed, true);
  assert.deepEqual(events.map(event => event.type), ['error', 'end']);
  controller.start();
  controller.dispose();
  assert.equal(children[1].killed, true);
});
