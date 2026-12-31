import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { downloadXAsr, xAsrPackage } from '../src/voice/x-asr-download.mjs';
import { createXAsrInstall } from '../src/voice/x-asr-install.mjs';
import { assertNoBundledVoiceEngine } from '../scripts/verify-package.mjs';

async function temporaryRoot(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'moss-offline-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function fakeDownload({ directory, onProgress }) {
  onProgress('downloading', 200);
  await writeFile(path.join(directory, 'sherpa-onnx.node'), 'fake');
  await writeFile(path.join(directory, 'encoder.int8.onnx'), 'fake');
  onProgress('extracting', 500);
}

const defaults = {
  spec: xAsrPackage('darwin', 'arm64'),
  notify() {}, verify() {}, release() {},
  download: fakeDownload,
};

test('release checks reject bundled model weights and native voice runtimes', () => {
  assertNoBundledVoiceEngine(['src/voice/x-asr-worker.cjs', 'native-voice/windows/voice-input.ps1']);
  for (const entry of ['voice/encoder.int8.onnx', 'libsherpa-onnx-c-api.dylib', 'node_modules/sherpa-onnx-node',
    'app.asar.unpacked\\voice\\onnxruntime.dll', 'libonnxruntime.so', 'sherpa-onnx.node']) {
    assert.throws(() => assertNoBundledVoiceEngine([entry]), /downloaded on demand/);
  }
});

test('the offline catalog picks only a matching native build and one shared model', () => {
  const specs = new Set();
  for (const os of ['win32', 'linux', 'darwin']) {
    for (const arch of ['arm64', 'x64']) {
      if (os === 'win32' && arch === 'arm64') continue;
      const spec = xAsrPackage(os, arch);
      const [runtime, model] = spec.archives;
      assert.ok(runtime.urls[0].includes('sherpa-onnx-' + os.replace('win32', 'win') + '-' + arch));
      assert.equal(model.sha256, defaults.spec.archives[1].sha256);
      assert.equal(spec.bytes, model.bytes + runtime.bytes);
      specs.add(runtime.sha256);
    }
  }
  assert.equal(specs.size, 5);
  assert.equal(xAsrPackage('win32', 'arm64'), null);
  assert.equal(xAsrPackage('freebsd', 'x64'), null);
});

test('a clean profile uses the system with no network, persists explicit choices and deletes the pack', async t => {
  const root = await temporaryRoot(t);
  const stages = [];
  let downloads = 0;
  const open = () => createXAsrInstall({
    ...defaults, root, notify: status => stages.push(status.stage),
    download: async options => { downloads++; await fakeDownload(options); },
  });
  const first = open();
  assert.equal((await first.manage('status')).engine, 'system');
  assert.equal(downloads, 0);
  assert.deepEqual(await readdir(root), []);
  assert.equal((await first.manage('x-asr')).engine, 'system');
  assert.equal((await first.manage('install')).engine, 'x-asr');
  assert.equal(first.status().installed, true);
  assert.ok(stages.includes('checking'));
  const second = open();
  assert.equal(second.selected, true);
  await second.manage('system');
  assert.equal(open().status().engine, 'system');
  assert.equal((await second.manage('x-asr')).engine, 'x-asr');
  assert.equal(downloads, 1);
  assert.equal((await second.manage('remove')).engine, 'system');
  assert.deepEqual(await readdir(root), []);
});

test('a failed probe never activates downloaded code, and the next install can succeed', async t => {
  const root = await temporaryRoot(t);
  let fail = true;
  const kit = createXAsrInstall({
    ...defaults, root,
    verify() { if (fail) throw new Error('验证失败'); },
  });
  assert.equal((await kit.manage('install')).error, '验证失败');
  assert.deepEqual(await readdir(root), []);
  assert.equal(kit.selected, false);
  fail = false;
  assert.equal((await kit.manage('install')).error, '');
  assert.equal(kit.selected, true);
  await rm(path.join(kit.directory, 'encoder.int8.onnx'));
  assert.equal(kit.status().installed, false);
  assert.equal(kit.selected, true);
  assert.throws(() => kit.directory, /不可用/);
  assert.equal((await kit.manage('install')).installed, true);
});

test('cancellation prevents concurrent downloads and removes staged files', async t => {
  const root = await temporaryRoot(t);
  const started = Promise.withResolvers();
  const kit = createXAsrInstall({
    ...defaults, root,
    download: async ({ signal, directory }) => {
      await writeFile(path.join(directory, 'partial'), '');
      started.resolve();
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
    },
  });
  const download = kit.manage('install');
  await started.promise;
  await assert.rejects(kit.manage('install'), /正在处理/);
  await kit.manage('cancel');
  const status = await download;
  assert.equal(status.error, '');
  assert.equal(status.installed, false);
  assert.deepEqual(await readdir(root), []);
});

test('same-length corrupt downloads fail verification before extraction, including fallback', async t => {
  const root = await temporaryRoot(t);
  const calls = [];
  const urls = ['https://example.test/first', 'https://example.test/second'];
  const archive = { urls, file: 'test.tgz', bytes: 3, sha256: createHash('sha256').update('abc').digest('hex') };
  const kit = createXAsrInstall({
    ...defaults, root, spec: { ...defaults.spec, archives: [archive] }, download: downloadXAsr,
    fetchImpl: async url => { calls.push(url); return new Response('xyz'); },
  });
  assert.match((await kit.manage('install')).error, /校验失败/);
  assert.deepEqual(calls, urls);
  assert.deepEqual(await readdir(root), []);
});
