import { spawn } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../build/native-voice');
const windowsPcmBytesPerSecond = 16000 * 2;

function helperRoot(packaged) {
  return packaged ? path.join(process.resourcesPath, 'native-voice') : sourceRoot;
}

function helperPath(packaged, platform) {
  const root = helperRoot(packaged);
  if (platform === 'darwin') return path.join(root, 'macos', 'moss-speech');
  if (platform === 'win32') return path.join(root, 'windows', 'voice-input.ps1');
  return null;
}

async function canRead(filePath) {
  if (!filePath) return false;
  try {
    await access(filePath, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export function createNativeVoiceInputController({
  emit, packaged = false, platform = process.platform, spawnHelper = spawn,
  helper = helperPath(packaged, platform),
}) {
  let active = null;
  let macHelper = null;
  let macHelperReady = null;

  function emitSessionEvent(sessionId, event) {
    if (!sessionId) return;
    if (event.type === 'error') {
      emit('voice-native:event', { sessionId, type: 'error', code: event.code, message: event.message });
    } else if (event.type === 'interim' || event.type === 'final') {
      emit('voice-native:event', { sessionId, type: event.type, text: String(event.text || '') });
    } else if (event.type === 'end' || event.type === 'ready') {
      emit('voice-native:event', { sessionId, type: event.type });
    }
  }

  function parseOutput(buffer, onEvent) {
    const lines = buffer.split(/\r?\n/u);
    const remainder = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line);
        if (event && typeof event === 'object') onEvent(event);
      } catch {
        // Ignore diagnostic output that is not part of the JSON-lines protocol.
      }
    }
    return remainder;
  }

  function closeMacHelper() {
    if (!macHelper) return;
    macHelper.child.kill();
    macHelper = null;
    macHelperReady = null;
  }

  function ensureMacHelper(helper) {
    if (macHelper?.child && !macHelper.child.killed) return macHelperReady;
    const child = spawnHelper(helper, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    let buffer = '';
    let resolveReady;
    let rejectReady;
    const ready = new Promise((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    const timer = setTimeout(() => rejectReady(new Error('系统语音输入预热超时。')), 5000);
    macHelper = { child };
    macHelperReady = ready;
    const handleEvent = event => {
      if (macHelper?.child !== child) return;
      if (event.type === 'helper-ready') {
        clearTimeout(timer);
        resolveReady();
        sendControl({ child }, 'warm', { language: process.env.MOSS_VOICE_LANGUAGE || 'zh-CN' });
        return;
      }
      if (event.type === 'end' && active) {
        finish(active);
        return;
      }
      if (active && (event.type === 'interim' || event.type === 'final') && event.text && !active.hasText) {
        active.hasText = true;
        if (active.stopping) expireAfter(active, 5000, '语音识别结束超时，请检查已输入的文字。');
      }
      emitSessionEvent(active?.id, event);
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      buffer = parseOutput(buffer, handleEvent);
    });
    child.stderr.resume();
    const onFailure = error => {
      clearTimeout(timer);
      rejectReady(error);
      if (macHelper?.child !== child) return;
      if (active) fail(active, '系统语音输入已中断，请重试。');
      closeMacHelper();
    };
    child.on('error', onFailure);
    child.stdin.on('error', onFailure);
    child.on('close', () => {
      onFailure(new Error('系统语音输入已退出。'));
    });
    return ready;
  }

  async function status() {
    const result = { platform, helper, supported: Boolean(helper) };
    if (!await canRead(helper)) return { ...result, available: false };
    // Enumerate Windows recognizers only in the recording process. A separate
    // PowerShell probe previously hid the button permanently on slow starts.
    if (platform === 'darwin') {
      try {
        await ensureMacHelper(helper);
      } catch {
        closeMacHelper();
        return { ...result, available: false };
      }
    }
    return { ...result, available: true };
  }

  function sendControl(session, command, payload = {}) {
    if (!session?.child.stdin?.writable) return;
    session.child.stdin.write(`${JSON.stringify({ action: command, ...payload })}\n`);
  }

  function finish(session) {
    if (active !== session) return;
    clearTimeout(session.timer);
    active = null;
    emitSessionEvent(session.id, { type: 'end' });
  }

  function fail(session, message) {
    if (active !== session) return;
    emitSessionEvent(session.id, { type: 'error', message });
    finish(session);
  }

  function expireAfter(session, ms, message) {
    clearTimeout(session.timer);
    session.timer = setTimeout(() => {
      if (active !== session) return;
      fail(session, message);
      if (platform === 'darwin') closeMacHelper();
      else session.child.kill();
    }, ms);
  }

  async function start({ language } = {}) {
    if (!(await status()).available) {
      throw new Error(platform === 'win32'
        ? '找不到 Windows 语音组件，请检查 Moss 安装是否完整。'
        : '系统语音输入当前不可用。');
    }
    if (active) throw new Error('已有语音输入正在进行。');

    const id = randomUUID();
    if (platform === 'darwin') {
      if (!macHelper) throw new Error('系统语音输入未就绪，请重试。');
      active = { id, child: macHelper.child };
      sendControl(active, 'start', { language: language || 'en-US' });
      return { sessionId: id };
    }

    const child = spawnHelper('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helper,
    ], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, MOSS_VOICE_LANGUAGE: language || '' },
    });
    const session = { id, child, ready: false, hasAudio: false, stopping: false };
    active = session;
    expireAfter(session, 15000, 'Windows 语音识别启动超时，请重试。');
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer = parseOutput(buffer + chunk, event => {
        if (active !== session) return;
        if (event.type === 'end') {
          finish(session);
          return;
        }
        if (event.type === 'ready') {
          session.ready = true;
          if (!session.stopping) {
            if (session.hasAudio) clearTimeout(session.timer);
            else expireAfter(session, 15000, '麦克风启动超时，请检查 Windows 输入设备和权限。');
          }
          // The renderer indicates listening as soon as the first frame is captured.
          return;
        }
        emitSessionEvent(id, event);
        if (event.type === 'error') finish(session);
      });
    });
    child.stderr.resume();
    const onFailure = () => {
      if (active !== session) return;
      fail(session, session.ready ? 'Windows 语音识别已中断，请重试。'
        : '无法启动 Windows 语音组件，请检查 PowerShell 是否可用。');
      child.kill();
    };
    child.on('error', onFailure);
    child.stdin.on('error', onFailure);
    child.on('close', onFailure);
    return { sessionId: id, captureAudio: true };
  }

  function audio({ sessionId, samples }) {
    if (platform !== 'win32' || !active || active.id !== sessionId || active.stopping) return;
    const session = active;
    const input = session.child.stdin;
    if (!(samples instanceof Float32Array) || !samples.length || samples.length > 4096) {
      fail(session, 'Windows 语音数据格式无效。');
      session.child.kill();
      return;
    }
    // Bound the queue even if PowerShell stalls after startup (15 s of mono PCM).
    if (!input.writable || input.writableLength > windowsPcmBytesPerSecond * 15) {
      fail(session, 'Windows 语音识别没有响应，请重试。');
      session.child.kill();
      return;
    }
    const pcm = Buffer.allocUnsafe(samples.length * 2);
    for (let i = 0; i < samples.length; i++) {
      pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), i * 2);
    }
    if (!session.hasAudio) {
      session.hasAudio = true;
      if (session.ready) clearTimeout(session.timer);
    }
    input.write(pcm);
  }

  function stop(sessionId) {
    if (!active || active.id !== sessionId || active.stopping) return;
    active.stopping = true;
    if (platform === 'win32') {
      expireAfter(active, active.ready ? 5000 : 15000, '语音识别结束超时，请检查已输入的文字。');
      // End the last phrase with silence, then signal EOF after all queued audio.
      active.child.stdin.end(Buffer.alloc(windowsPcmBytesPerSecond * 1.2));
      return;
    }
    // Apple Speech may still be loading the on-device model after endAudio().
    // Capture has already stopped. Give the first result time to arrive.
    const cold = platform === 'darwin' && !active.hasText;
    expireAfter(active, cold ? 30000 : 5000, cold
      ? '系统听写响应超时，请检查语音识别语言和系统资源后重试。'
      : '语音识别结束超时，请检查已输入的文字。');
    sendControl(active, 'stop');
  }

  function cancel(sessionId) {
    if (!active || active.id !== sessionId) return;
    if (platform === 'darwin') {
      expireAfter(active, 2000, '取消听写超时。');
      sendControl(active, 'cancel');
    } else {
      const session = active;
      finish(session);
      session.child.kill();
    }
  }

  function dispose() {
    if (active) {
      if (platform === 'darwin') {
        sendControl(active, 'cancel');
      } else {
        active.child.kill();
      }
      finish(active);
    }
    if (platform === 'darwin') {
      if (macHelper?.child.stdin?.writable) sendControl(macHelper, 'quit');
      closeMacHelper();
    }
  }

  return { status, start, audio, stop, cancel, dispose };
}
