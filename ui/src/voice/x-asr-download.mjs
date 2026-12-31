import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const model = 'sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05';
const runtimeVersion = '1.13.8';
const modelArchive = {
  file: 'model.tar.bz2',
  entries: ['encoder.int8.onnx', 'decoder.onnx', 'joiner.int8.onnx', 'tokens.txt', 'bpe.model', 'README.md']
    .map(name => model + '/' + name),
  urls: [
    'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + model + '.tar.bz2',
    'https://api.github.com/repos/k2-fsa/sherpa-onnx/releases/assets/460927283',
  ],
  bytes: 133898007,
  sha256: '8a6fca056e1a342546edd78be4d50274e2c01898e7b8ae8fc336f6410319c399',
};

// The Node-API binary and its shared libraries must match the running process,
// including x64 Electron under Rosetta or Windows emulation.
const runtimes = {
  'win32-x64': [8894875, 'fe522f02a5c113c2567a43982107ef41ae517f9a431931e90731e7e4d4341073'],
  'darwin-arm64': [10047754, 'e1abc1d9676478996574de922e55714d80b4500b860bc4e7349aa01cd0ea4929'],
  'darwin-x64': [11191481, '3e583d3423160cb8a0f9316008e293ad9a6b66c63e1966ad399a88300390fbaa'],
  'linux-arm64': [13910679, 'e1671ad6e94e51947229a5736d06022780f3fba967da8d917173cd9765902ee8'],
  'linux-x64': [11089653, '13291bcd825da5858ca27a35443e9a2c229a40616c0910086de2db12c5c9312c'],
};

export function xAsrPackage(platform = process.platform, arch = process.arch) {
  const target = `${platform}-${arch}`;
  const runtime = runtimes[target];
  if (!runtime) return null;
  const name = 'sherpa-onnx-' + target.replace('win32-', 'win-');
  const [bytes, sha256] = runtime;
  return {
    target,
    version: '2026-06-05-' + runtimeVersion,
    bytes: bytes + modelArchive.bytes,
    archives: [{
      file: 'runtime.tgz',
      urls: [`https://registry.npmjs.org/${name}/-/${name}-${runtimeVersion}.tgz`],
      bytes, sha256,
    }, modelArchive],
  };
}

async function download(url, archive, output, { fetchImpl, signal, progress }) {
  const timeout = new AbortController();
  const requestSignal = AbortSignal.any([signal, timeout.signal]);
  let timer;
  const resetTimeout = ms => {
    clearTimeout(timer);
    timer = setTimeout(() => timeout.abort(), ms);
  };
  resetTimeout(20000);
  try {
    const response = await fetchImpl(url, {
      signal: requestSignal, credentials: 'omit', headers: { Accept: 'application/octet-stream' },
    });
    if (!response.ok || !response.body || (response.url && !response.url.startsWith('https://'))) {
      await response.body?.cancel();
      throw new Error('下载服务暂不可用，请稍后重试。');
    }
    const hash = createHash('sha256');
    let bytes = 0;
    await pipeline(response.body, async function* (chunks) {
      for await (const chunk of chunks) {
        resetTimeout(45000);
        bytes += chunk.byteLength;
        if (bytes > archive.bytes) throw new Error('离线包大小异常。');
        hash.update(chunk);
        progress(bytes);
        yield chunk;
      }
    }, createWriteStream(output, { flags: 'wx', mode: 0o600 }), { signal: requestSignal });
    if (bytes !== archive.bytes || hash.digest('hex') !== archive.sha256) {
      throw new Error('离线包校验失败，请重新下载。');
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadXAsr({ spec, directory, signal, onProgress, fetchImpl = fetch }) {
  let completed = 0;
  for (const archive of spec.archives) {
    const output = path.join(directory, archive.file);
    for (const url of archive.urls) {
      signal.throwIfAborted();
      try {
        await download(url, archive, output, {
          signal, fetchImpl, progress: bytes => onProgress('downloading', completed + bytes),
        });
        break;
      } catch (error) {
        signal.throwIfAborted();
        if (error.code === 'ENOSPC') throw error;
        if (url === archive.urls.at(-1)) {
          if (error.message?.startsWith('离线包')) throw error;
          throw new Error('下载失败，请检查网络连接后重试。', { cause: error });
        }
        await rm(output, { force: true });
      }
    }
    completed += archive.bytes;
  }

  onProgress('extracting', completed);
  // Use the OS archive reader only after both pinned archives have been verified.
  const tar = process.platform === 'win32'
    ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : '/usr/bin/tar';
  for (const { file, entries = [] } of spec.archives) {
    signal.throwIfAborted();
    try {
      await run(tar, ['--strip-components', '1', '-xf', file, ...entries], {
        cwd: directory, signal, windowsHide: true, timeout: 180000,
      });
    } catch (error) {
      signal.throwIfAborted();
      throw new Error('无法解压离线包，请检查可用空间和系统 tar 工具。', { cause: error });
    }
    await rm(path.join(directory, file));
  }
}
