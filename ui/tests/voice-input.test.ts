import { afterEach, describe, expect, test } from 'bun:test';
import {
  createSystemVoiceInputProvider,
  insertVoiceTranscript,
  isVoiceInputSupported,
  replaceVoiceRange,
  voiceTextForInsertion,
} from '../src/renderer-react/lib/voice-input';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;

class FakeRecognition {
  static current: FakeRecognition | null = null;
  continuous = false;
  interimResults = false;
  lang = '';
  onresult: ((event: any) => void) | null = null;
  onaudiostart: (() => void) | null = null;
  onerror: ((event: any) => void) | null = null;
  onend: (() => void) | null = null;

  constructor() {
    FakeRecognition.current = this;
  }

  start() {}
  stop() { this.onend?.(); }
  abort() { this.onend?.(); }
}

function installSpeechEnvironment(mobile = false) {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { SpeechRecognition: FakeRecognition },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { documentElement: { classList: { contains: () => mobile } } },
  });
}

afterEach(() => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument });
  FakeRecognition.current = null;
});

describe('voice input capability', () => {
  test('does not create a provider when the host has no speech API', () => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { documentElement: { classList: { contains: () => false } } },
    });
    expect(isVoiceInputSupported()).toBe(false);
    expect(createSystemVoiceInputProvider()).toBeNull();
  });

  test('recognizes the host speech API and hides it in mobile mode', () => {
    installSpeechEnvironment();
    expect(isVoiceInputSupported()).toBe(true);
    installSpeechEnvironment(true);
    expect(isVoiceInputSupported()).toBe(false);
  });

  test('an unsupported Electron host cannot fall back to browser recognition', async () => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        SpeechRecognition: FakeRecognition,
        agentDesktop: { ipcInvoke: async () => ({ available: false }) },
      },
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { documentElement: { classList: { contains: () => false } } },
    });
    const provider = createSystemVoiceInputProvider();
    expect(provider?.id).toBe('native-system-speech');
    expect(await provider?.isAvailable()).toBe(false);
  });

  test('Windows retains the microphone even after a failed speech probe', async () => {
    installSpeechEnvironment();
    window.agentDesktop = { ipcInvoke: async () => ({ platform: 'win32', supported: true, available: false }) } as any;
    expect(await createSystemVoiceInputProvider()!.isAvailable()).toBe(true);
  });

  test('only a native ready event for this session starts the listening indicator', async () => {
    installSpeechEnvironment();
    const events: string[] = [];
    let send: (event: any) => void;
    window.agentDesktop = {
      ipcOn: (_: string, handler: typeof send) => { send = handler; return handler; },
      ipcInvoke: async () => {
        send({ sessionId: 'other', type: 'ready' });
        return { sessionId: 'current' };
      },
      ipcOff: () => events.push('off'),
    } as any;
    await createSystemVoiceInputProvider()!.start({
      onReady: () => events.push('ready'),
      onInterim: text => events.push(text),
      onFinal: text => events.push(text),
      onError: error => events.push(error.message),
      onEnd: () => events.push('end'),
    });
    expect(events).toEqual([]);
    send!({ sessionId: 'current', type: 'ready' });
    send!({ sessionId: 'current', type: 'interim', text: '你好' });
    send!({ sessionId: 'current', type: 'end' });
    send!({ sessionId: 'current', type: 'ready' });
    expect(events).toEqual(['ready', '你好', 'off', 'end']);
  });

  test('captured speech starts on the first frame and sends the partial tail before stop', async () => {
    installSpeechEnvironment();
    const events: string[] = [];
    const chunks: Float32Array[] = [];
    let send: (event: any) => void;
    let receive: (event: { data: Float32Array }) => void;
    let onConnected: () => void;
    const connected = new Promise<void>(resolve => { onConnected = resolve; });
    const track = { stop: () => events.push('release') };
    const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
    const mocks = {
      navigator: {
        language: 'zh-CN',
        mediaDevices: { getUserMedia: async (options: MediaStreamConstraints) => {
          events.push('microphone');
          expect(options.audio).toMatchObject({ channelCount: 1, noiseSuppression: true, autoGainControl: true });
          return stream;
        } },
      },
      AudioContext: class {
        constructor(options: AudioContextOptions) { expect(options.sampleRate).toBe(16000); }
        audioWorklet = { addModule: async () => { events.push('worklet'); } };
        createMediaStreamSource() { return { connect: () => onConnected() }; }
        async resume() { events.push('resume'); }
        async close() {}
      },
      AudioWorkletNode: class {
        port = { close() {}, set onmessage(handler: typeof receive) { receive = handler; } };
        disconnect() {}
      },
    };
    const originals = Object.keys(mocks).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
    try {
      for (const [name, value] of Object.entries(mocks)) {
        Object.defineProperty(globalThis, name, { configurable: true, value });
      }
      window.agentDesktop = {
        ipcOn: (_: string, handler: typeof send) => { send = handler; return handler; },
        ipcOff: () => {},
        ipcInvoke: async (channel: string, payload: any) => {
          if (channel === 'voice-native:start') {
            expect(payload.language).toBe('zh-CN');
            return { sessionId: 'current', captureAudio: true };
          }
          expect(payload.sessionId).toBe('current');
          if (channel === 'voice-native:audio') chunks.push(payload.samples);
          events.push(channel);
        },
      } as any;
      const controls = await createSystemVoiceInputProvider()!.start({
        onReady: () => events.push('ready'),
        onInterim: text => events.push(text),
        onFinal: text => events.push(text),
        onError: error => { throw error; },
        onEnd: () => events.push('end'),
      });
      await connected;
      expect(events.splice(0)).toEqual(['worklet', 'resume', 'microphone']);
      for (let i = 0; i < 6; i++) receive!({ data: new Float32Array(128).fill(i / 8) });
      controls.stop();
      receive!({ data: new Float32Array(128) });
      send!({ sessionId: 'current', type: 'final', text: '最后一句' });
      send!({ sessionId: 'current', type: 'end' });
      expect(events).toEqual(['ready', 'voice-native:audio', 'release', 'voice-native:audio', 'voice-native:stop', '最后一句', 'end']);
      expect(chunks.map(chunk => chunk.length)).toEqual([640, 128]);
      expect(chunks[1][127]).toBe(5 / 8);
    } finally {
      for (const [name, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    }
  });

  test('streams interim and final text without using a session transport', async () => {
    installSpeechEnvironment();
    const provider = createSystemVoiceInputProvider();
    expect(provider?.id).toBe('system-speech-recognition');
    const interim: string[] = [];
    const final: string[] = [];
    const ended: boolean[] = [];
    let ready = false;
    const controls = await provider!.start({
      onReady: () => { ready = true; },
      onInterim: text => interim.push(text),
      onFinal: text => final.push(text),
      onError: error => { throw error; },
      onEnd: () => ended.push(true),
    });
    const recognition = FakeRecognition.current!;
    expect(ready).toBe(false);
    recognition.onaudiostart?.();
    expect(ready).toBe(true);
    expect(recognition.continuous).toBe(true);
    expect(recognition.interimResults).toBe(true);
    recognition.onresult?.({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: '你好' } }] });
    recognition.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: '你好' } }] });
    recognition.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: '你好' } }] });
    expect(interim).toEqual(['你好', '', '']);
    expect(final).toEqual(['你好']);
    controls.stop();
    expect(ended).toEqual([true]);
  });

  test('a browser error closes once even if end is missing or results arrive later', async () => {
    installSpeechEnvironment();
    const events: string[] = [];
    const controls = await createSystemVoiceInputProvider()!.start({
      onReady: () => events.push('ready'),
      onInterim: text => events.push(text),
      onFinal: text => events.push(text),
      onError: error => events.push(error.message),
      onEnd: () => events.push('end'),
    });
    const recognition = FakeRecognition.current!;
    recognition.onerror?.({ error: 'not-allowed' });
    expect(events).toEqual([expect.stringContaining('麦克风权限'), 'end']);
    recognition.onaudiostart?.();
    recognition.onresult?.({ results: [{ isFinal: true, 0: { transcript: '迟到' } }] });
    recognition.onend?.();
    controls.cancel();
    expect(events).toHaveLength(2);
  });
});

describe('voice text insertion', () => {
  test('hypotheses replace the selection without overwriting the text around it', () => {
    const draft = '帮我修改这段文字。';
    expect(insertVoiceTranscript(draft, 4, 8, '语音').value).toBe('帮我修改语音。');
    expect(insertVoiceTranscript(draft, 4, 8, '语音输入')).toEqual({
      value: '帮我修改语音输入。', start: 4, end: 8,
    });
    expect(insertVoiceTranscript(draft, 4, 8, '').value).toBe(draft);
  });

  test('replaces a selected range and returns the new caret range', () => {
    expect(replaceVoiceRange('hello world', 6, 11, 'Moss')).toEqual({
      value: 'hello Moss',
      start: 6,
      end: 10,
    });
  });

  test('adds a separator for English and preserves CJK adjacency', () => {
    expect(voiceTextForInsertion('hello', 5, 'world')).toBe(' world');
    expect(voiceTextForInsertion('你好', 2, '世界')).toBe('世界');
  });
});
