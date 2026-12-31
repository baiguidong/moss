import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createXAsrInstall } from './x-asr-install.mjs';

function launch(directory) {
  const child = fork(new URL('./x-asr-worker.cjs', import.meta.url), [], {
    cwd: directory,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    execArgv: [], serialization: 'advanced', windowsHide: true,
  });
  const closed = new Promise(resolve => child.once('close', resolve));
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('X-ASR 启动超时，请重试。'));
      child.kill();
    }, 30000);
    child.once('message', message => {
      if (message.type === 'loaded') {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once('error', () => child.kill());
    closed.then(() => {
      clearTimeout(timer);
      reject(new Error('无法加载 X-ASR，请检查系统兼容性或重新安装离线包。'));
    });
  });
  return { child, ready, closed };
}

// sherpa's hotword encoder reads a SentencePiece text vocabulary. This pinned
// model stores 5,000 short protobuf pieces, with single-byte length fields.
export function xAsrVocabulary(model) {
  const entries = [];
  for (let pos = 0; model[pos] === 0x0a;) {
    const size = model[pos + 1];
    const start = pos + 4;
    const end = start + model[pos + 3];
    const next = pos + 2 + size;
    if (size >= 128 || model[pos + 2] !== 0x0a || model[end] !== 0x15 ||
        end + 5 > next || next > model.length) break;
    entries.push(model.toString('utf8', start, end) + ' ' + model.readFloatLE(end + 1));
    pos = next;
  }
  if (entries.length !== 5000) throw new Error('无法读取 X-ASR 分词文件。');
  return entries.join('\n') + '\n';
}

async function verify(directory, signal) {
  const vocabulary = xAsrVocabulary(await readFile(path.join(directory, 'bpe.model')));
  await writeFile(path.join(directory, 'bpe.vocab'), vocabulary);
  await writeFile(path.join(directory, 'moss-hotwords.txt'),
    'Moss\nGitHub\nGit\nElectron\nTypeScript\nJavaScript\nPython\nDocker\nAPI\nSQL\nBun\nNode\nWindows\nmacOS\nLinux\n');
  signal.throwIfAborted();
  const probe = launch(directory);
  const abort = () => probe.child.kill();
  signal.addEventListener('abort', abort, { once: true });
  try {
    await probe.ready;
  } finally {
    signal.removeEventListener('abort', abort);
    probe.child.kill();
    await probe.closed;
  }
}

export function createXAsrController({ root, emit, fetchImpl, spawnWorker = launch }) {
  let worker;
  let active;
  let unload;
  const install = createXAsrInstall({
    root, verify, fetchImpl,
    notify: status => emit('voice-offline:change', status),
    release: async () => {
      if (active) throw new Error('请先结束当前听写。');
      await release();
    },
  });

  function release() {
    clearTimeout(unload);
    const current = worker;
    worker = null;
    current?.child.kill();
    return current?.closed;
  }

  function unloadWhenIdle() {
    clearTimeout(unload);
    unload = setTimeout(release, 120000);
    unload.unref();
  }

  function finish(error) {
    if (!active) return;
    const { sessionId } = active;
    clearTimeout(active.timer);
    active = null;
    if (error) {
      emit('voice-native:event', { sessionId, type: 'error', message: error.message });
      release();
    } else {
      unloadWhenIdle();
    }
    emit('voice-native:event', { sessionId, type: 'end' });
  }

  function ensureWorker() {
    if (worker) return;
    const current = worker = spawnWorker(install.directory);
    current.ready.catch(error => {
      if (worker === current && active) finish(error);
    });
    current.closed.then(() => {
      if (worker !== current) return;
      worker = null;
      finish(new Error('X-ASR 已退出，请重新开始听写。'));
    });
    current.child.on('message', event => {
      if (current !== worker || !active || event.sessionId !== active.sessionId) return;
      if (event.type === 'end') finish();
      else if (event.type === 'interim' || event.type === 'final') emit('voice-native:event', event);
    });
  }

  function send(action, samples) {
    const { sessionId } = active;
    const child = worker.child;
    const failed = error => {
      if (error && active?.sessionId === sessionId) finish(new Error('离线识别进程连接中断。'));
    };
    if (child.connected === false) return failed(true);
    child.send({ action, sessionId, samples }, failed);
  }

  function warm() {
    if (!install.selected || active) return;
    ensureWorker();
    unloadWhenIdle();
  }

  function start() {
    if (active) throw new Error('已有语音输入正在进行。');
    clearTimeout(unload);
    ensureWorker();
    const sessionId = randomUUID();
    active = { sessionId, stopping: false };
    active.timer = setTimeout(() => finish(new Error('麦克风启动超时，请检查权限。')), 30000);
    send('start');
    return { sessionId, captureAudio: true };
  }

  function audio({ sessionId, samples }) {
    if (!active || sessionId !== active.sessionId || active.stopping) return;
    if (!(samples instanceof Float32Array) || samples.length > 4096 || !samples.length) {
      finish(new Error('离线语音数据格式无效。'));
      return;
    }
    clearTimeout(active.timer);
    send('audio', samples);
  }

  function stop(sessionId) {
    if (!active || sessionId !== active.sessionId || active.stopping) return;
    active.stopping = true;
    clearTimeout(active.timer);
    active.timer = setTimeout(() => finish(new Error('离线识别结束超时，请检查已输入的文字。')), 15000);
    send('stop');
  }

  function cancel(sessionId) {
    if (!active || sessionId !== active.sessionId) return;
    send('cancel');
    finish();
  }

  function dispose() {
    install.dispose();
    clearTimeout(active?.timer);
    active = null;
    release();
  }

  return {
    get selected() { return install.selected; },
    manage: install.manage, warm, start, audio, stop, cancel, dispose,
  };
}
