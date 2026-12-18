import { spawn } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../build/native-voice');

function helperRoot(packaged) {
  return packaged ? path.join(process.resourcesPath, 'native-voice') : sourceRoot;
}

function helperPath(packaged) {
  const root = helperRoot(packaged);
  if (process.platform === 'darwin') return path.join(root, 'macos', 'moss-speech');
  if (process.platform === 'win32') return path.join(root, 'windows', 'voice-input.ps1');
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

function nativeStatus(packaged) {
  const file = helperPath(packaged);
  return {
    platform: process.platform,
    helper: file,
    supported: Boolean(file),
  };
}

function probeWindowsHelper(helper) {
  return new Promise(resolve => {
    const child = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helper, '-Probe',
    ], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    let buffer = '';
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => { child.kill(); finish(false); }, 3000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      for (const line of buffer.split(/\r?\n/u).slice(0, -1)) {
        try {
          const event = JSON.parse(line);
          if (event.type === 'status') finish(event.code !== 'unavailable');
        } catch {}
      }
      buffer = buffer.includes('\n') ? buffer.slice(buffer.lastIndexOf('\n') + 1) : buffer;
    });
    child.on('error', () => finish(false));
    child.on('close', () => finish(false));
  });
}

export function createNativeVoiceInputController({ emit, packaged = false }) {
  let active = null;
  let statusPromise = null;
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
    const child = spawn(helper, [], { stdio: ['pipe', 'pipe', 'pipe'] });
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
      if (event.type === 'helper-ready') {
        clearTimeout(timer);
        resolveReady();
        return;
      }
      if (event.type === 'end' && active) {
        finish(active);
        return;
      }
      emitSessionEvent(active?.id, event);
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      buffer = parseOutput(buffer, handleEvent);
    });
    child.stderr.resume();
    child.on('error', error => {
      clearTimeout(timer);
      rejectReady(error);
      if (active) {
        emitSessionEvent(active.id, { type: 'error', code: error.code, message: error.message });
        finish(active);
      }
      closeMacHelper();
    });
    child.on('close', () => {
      clearTimeout(timer);
      rejectReady(new Error('系统语音输入 helper 已退出。'));
      if (active) finish(active);
      if (macHelper?.child === child) {
        macHelper = null;
        macHelperReady = null;
      }
    });
    return ready;
  }

  async function status() {
    statusPromise ??= (async () => {
      const result = nativeStatus(packaged);
      const helperAvailable = await canRead(result.helper);
      if (!helperAvailable) return { ...result, available: false };
      if (process.platform === 'win32') {
        return { ...result, available: await probeWindowsHelper(result.helper) };
      }
      if (process.platform === 'darwin') {
        try {
          await ensureMacHelper(result.helper);
        } catch {
          closeMacHelper();
          return { ...result, available: false };
        }
      }
      return { ...result, available: true };
    })();
    return statusPromise;
  }

  function sendControl(session, command, payload = {}) {
    if (!session?.child.stdin?.writable) return;
    session.child.stdin.write(`${JSON.stringify({ action: command, ...payload })}\n`);
  }

  function finish(session) {
    if (!session || active !== session) return;
    active = null;
    if (!session.ended) {
      session.ended = true;
      emit('voice-native:event', { sessionId: session.id, type: 'end' });
    }
  }

  async function start({ language } = {}) {
    const available = await status();
    if (!available.available) throw new Error('系统语音输入当前不可用。');
    if (active) throw new Error('已有语音输入正在进行。');

    const id = randomUUID();
    if (process.platform === 'darwin') {
      if (!macHelper) throw new Error('系统语音输入 helper 未就绪。');
      const session = { id, child: macHelper.child, ended: false };
      active = session;
      sendControl(session, 'start', { language: language || 'en-US' });
      return { sessionId: id };
    }
    const args = process.platform === 'win32'
      ? ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', available.helper]
      : [language || 'en-US'];
    const command = process.platform === 'win32' ? 'powershell.exe' : available.helper;
    const child = spawn(command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, MOSS_VOICE_LANGUAGE: language || 'en-US' },
    });
    const session = { id, child, ended: false, buffer: '' };
    active = session;

    const handleLine = line => {
      if (!line.trim()) return;
      try {
        const event = JSON.parse(line);
        if (event && typeof event === 'object') emitSessionEvent(id, event);
      } catch {
        // Ignore diagnostic output that is not part of the JSON-lines protocol.
      }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      session.buffer += chunk;
      const lines = session.buffer.split(/\r?\n/u);
      session.buffer = lines.pop() || '';
      for (const line of lines) handleLine(line);
    });
    child.stderr.resume();
    child.on('error', error => {
      emit('voice-native:event', { sessionId: id, type: 'error', code: error.code, message: error.message });
      finish(session);
    });
    child.on('close', () => finish(session));
    return { sessionId: id };
  }

  function stop(sessionId) {
    if (!active || active.id !== sessionId) return;
    sendControl(active, 'stop');
  }

  function cancel(sessionId) {
    if (!active || active.id !== sessionId) return;
    sendControl(active, 'cancel');
    if (process.platform !== 'darwin') {
      active.child.kill();
      finish(active);
    }
  }

  function dispose() {
    if (active) {
      if (process.platform === 'darwin') {
        sendControl(active, 'cancel');
      } else {
        active.child.kill();
      }
      finish(active);
    }
    if (process.platform === 'darwin') {
      if (macHelper?.child.stdin?.writable) sendControl(macHelper, 'quit');
      closeMacHelper();
    }
  }

  return { status, start, stop, cancel, dispose };
}
