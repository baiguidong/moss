import { afterEach, describe, expect, test } from 'bun:test';
import {
  createSystemVoiceInputProvider,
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

  test('desktop Electron prefers the native provider and hides it when the helper is unavailable', async () => {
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

  test('streams interim and final text without using a session transport', async () => {
    installSpeechEnvironment();
    const provider = createSystemVoiceInputProvider();
    expect(provider?.id).toBe('system-speech-recognition');
    const interim: string[] = [];
    const final: string[] = [];
    const ended: boolean[] = [];
    const controls = await provider!.start({
      onInterim: text => interim.push(text),
      onFinal: text => final.push(text),
      onError: error => { throw error; },
      onEnd: () => ended.push(true),
    });
    const recognition = FakeRecognition.current!;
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
});

describe('voice text insertion', () => {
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
