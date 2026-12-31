import { existsSync } from 'node:fs';
import { mkdir, rename, rm, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { downloadXAsr, xAsrPackage } from './x-asr-download.mjs';

export function createXAsrInstall({
  root, notify, verify, release, fetchImpl, spec = xAsrPackage(), download = downloadXAsr,
}) {
  const directory = path.join(root, 'x-asr');
  const marker = path.join(root, 'use-x-asr');
  const staging = path.join(root, '.installing');
  const version = spec && `${spec.target}-${spec.version}`;
  let selected = existsSync(marker);
  let job;
  let stage = 'idle';
  let received = 0;
  let error = '';
  let lastProgress = 0;

  function installed() {
    return !!version && existsSync(path.join(directory, version))
      && existsSync(path.join(directory, 'sherpa-onnx.node'))
      && existsSync(path.join(directory, 'encoder.int8.onnx'));
  }

  function status() {
    return {
      engine: selected ? 'x-asr' : 'system',
      target: spec?.target, total: spec?.bytes, installed: installed(),
      removable: existsSync(directory) || selected,
      stage, received, error,
    };
  }

  function progress(next, bytes) {
    received = bytes;
    if (next === stage && Date.now() - lastProgress < 150) return;
    stage = next;
    lastProgress = Date.now();
    notify(status());
  }

  async function select(useXAsr) {
    if (useXAsr) {
      if (!installed()) throw new Error('请先安装 X-ASR 离线包。');
      await writeFile(marker, '', { mode: 0o600 });
    } else {
      await rm(marker, { force: true });
    }
    selected = useXAsr;
  }

  async function install(signal) {
    if (!spec) throw new Error('当前平台暂不支持 X-ASR。');
    progress('downloading', 0);
    await mkdir(root, { recursive: true, mode: 0o700 });
    await rm(staging, { recursive: true, force: true });
    const disk = await statfs(root);
    if (disk.bavail * disk.bsize < 400_000_000) throw new Error('安装离线包需要至少 400 MB 可用空间。');
    await mkdir(staging, { mode: 0o700 });
    try {
      await download({ spec, directory: staging, signal, fetchImpl, onProgress: progress });
      signal.throwIfAborted();
      progress('checking', spec.bytes);
      await verify(staging, signal);
      signal.throwIfAborted();
      await writeFile(path.join(staging, version), '');
      progress('installing', spec.bytes);
      await release();
      await rm(directory, { recursive: true, force: true });
      await rename(staging, directory);
      await select(true);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async function manage(action) {
    if (action === 'status') return status();
    if (action === 'cancel') {
      if (['downloading', 'extracting', 'checking'].includes(stage)) job?.abort();
      return status();
    }
    if (job) throw new Error('正在处理离线包，请稍后重试。');
    error = '';
    job = new AbortController();
    try {
      if (action === 'install') {
        if (installed()) throw new Error('X-ASR 已安装。');
        await install(job.signal);
      } else if (action === 'remove') {
        progress('removing', 0);
        await release();
        await select(false);
        await rm(directory, { recursive: true, force: true });
      } else if (action === 'system' || action === 'x-asr') {
        if (action === 'system') await release();
        await select(action === 'x-asr');
      } else {
        throw new Error('未知的语音设置操作。');
      }
    } catch (cause) {
      if (!job.signal.aborted) {
        error = cause.code === 'ENOSPC' ? '磁盘空间不足，请清理后重试。'
          : cause.code ? '无法更新离线包，请检查目录权限后重试。' : cause.message;
      }
    } finally {
      job = null;
      stage = 'idle';
      received = 0;
      notify(status());
    }
    return status();
  }

  return {
    status, manage,
    get selected() { return selected; },
    get directory() {
      if (job || !installed()) throw new Error('X-ASR 离线包不可用，请在设置中检查语音输入。');
      return directory;
    },
    dispose() { job?.abort(); },
  };
}
