export type VoiceInputState = 'idle' | 'listening' | 'stopping' | 'error';

export type VoiceInputCallbacks = {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (error: Error) => void;
  onEnd: () => void;
};

export type VoiceInputProvider = {
  id: string;
  source: 'system' | 'app';
  isAvailable: () => boolean | Promise<boolean>;
  start: (callbacks: VoiceInputCallbacks) => Promise<{
    stop: () => void;
    cancel: () => void;
  }>;
};

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  [index: number]: { transcript: string };
};

type SpeechRecognitionEventLike = Event & {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionErrorEventLike = Event & {
  error?: string;
  message?: string;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const host = window as SpeechRecognitionWindow;
  return host.SpeechRecognition || host.webkitSpeechRecognition || null;
}

export function isVoiceInputSupported(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('moss-mobile')) {
    return false;
  }
  if (typeof window !== 'undefined' && window.agentDesktop?.ipcInvoke && !window.mossWeb) {
    return true;
  }
  return getSpeechRecognitionConstructor() !== null;
}

function speechError(event: SpeechRecognitionErrorEventLike): Error {
  switch (event.error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return new Error('麦克风权限被拒绝，请在系统或浏览器设置中允许麦克风访问。');
    case 'network':
      return new Error('听写服务暂时不可用。');
    case 'no-speech':
      return new Error('没有检测到语音。');
    case 'audio-capture':
      return new Error('无法访问麦克风。');
    case 'aborted':
      return new Error('听写已取消。');
    default:
      return new Error(event.message || '听写失败，请重试。');
  }
}

function createBrowserVoiceInputProvider(): VoiceInputProvider | null {
  const Recognition = getSpeechRecognitionConstructor();
  if (!Recognition || !isVoiceInputSupported()) return null;

  return {
    id: 'system-speech-recognition',
    source: 'system',
    isAvailable: () => isVoiceInputSupported(),
    start: async callbacks => {
      const recognition = new Recognition();
      let ended = false;
      let reportedError = false;
      let finalizedResultCount = 0;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = typeof navigator !== 'undefined' && navigator.language
        ? navigator.language
        : 'zh-CN';
      recognition.onresult = event => {
        let interim = '';
        for (let index = 0; index < event.results.length; index += 1) {
          const result = event.results[index];
          const text = result?.[0]?.transcript || '';
          if (!text) continue;
          if (result.isFinal) {
            if (index >= finalizedResultCount) {
              callbacks.onFinal(text);
              finalizedResultCount = index + 1;
            }
          } else {
            interim += text;
          }
        }
        callbacks.onInterim(interim);
      };
      recognition.onerror = event => {
        if (event.error === 'aborted') return;
        reportedError = true;
        callbacks.onError(speechError(event));
      };
      recognition.onend = () => {
        if (ended) return;
        ended = true;
        callbacks.onEnd();
      };

      try {
        recognition.start();
      } catch (error) {
        reportedError = true;
        callbacks.onError(error instanceof Error ? error : new Error(String(error)));
        ended = true;
        callbacks.onEnd();
      }

      return {
        stop: () => {
          if (ended) return;
          try {
            recognition.stop();
          } catch (error) {
            if (!reportedError) callbacks.onError(error instanceof Error ? error : new Error(String(error)));
          }
        },
        cancel: () => {
          if (ended) return;
          ended = true;
          try {
            recognition.abort();
          } finally {
            callbacks.onEnd();
          }
        },
      };
    },
  };
}

type NativeVoiceEvent = {
  sessionId?: string;
  type?: 'ready' | 'interim' | 'final' | 'error' | 'end';
  text?: string;
  code?: string;
  message?: string;
};

function nativeVoiceError(event: NativeVoiceEvent): Error {
  switch (event.code) {
    case 'permission':
      return new Error(event.message || '系统语音识别权限被拒绝，请在系统设置中允许 Moss 使用语音识别。');
    case 'audio':
      return new Error(event.message || '无法访问麦克风，请在系统设置中允许 Moss 使用麦克风。');
    case 'unavailable':
      return new Error(event.message || '系统语音输入当前不可用。');
    default:
      return new Error(event.message || '系统语音识别失败，请重试。');
  }
}

function createNativeVoiceInputProvider(): VoiceInputProvider | null {
  if (typeof window === 'undefined' || !window.agentDesktop?.ipcInvoke || window.mossWeb) return null;
  return {
    id: 'native-system-speech',
    source: 'system',
    isAvailable: async () => {
      try {
        const status = await window.agentDesktop.ipcInvoke('voice-native:status');
        return status?.available === true;
      } catch {
        return false;
      }
    },
    start: async callbacks => {
      let ended = false;
      let reportedError = false;
      let sessionId: string | null = null;
      const pendingEvents: NativeVoiceEvent[] = [];
      let listener: unknown = null;
      const unsubscribe = () => {
        if (listener) window.agentDesktop.ipcOff('voice-native:event', listener);
        listener = null;
      };
      const end = () => {
        if (ended) return;
        ended = true;
        unsubscribe();
        callbacks.onEnd();
      };
      const eventHandler = (event: NativeVoiceEvent) => {
        if (!sessionId) {
          pendingEvents.push(event);
          return;
        }
        if (event.sessionId !== sessionId) return;
        if (event.type === 'interim') callbacks.onInterim(event.text || '');
        else if (event.type === 'final') callbacks.onFinal(event.text || '');
        else if (event.type === 'error') {
          if (reportedError) return;
          reportedError = true;
          callbacks.onError(nativeVoiceError(event));
        } else if (event.type === 'end') end();
      };
      listener = window.agentDesktop.ipcOn('voice-native:event', eventHandler);
      try {
        const result = await window.agentDesktop.ipcInvoke('voice-native:start', {
          language: typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US',
        });
        sessionId = typeof result?.sessionId === 'string' ? result.sessionId : null;
        if (!sessionId) throw new Error('系统语音输入启动失败。');
        for (const event of pendingEvents.splice(0)) eventHandler(event);
      } catch (error) {
        unsubscribe();
        ended = true;
        throw error instanceof Error ? error : new Error(String(error));
      }
      return {
        stop: () => {
          if (ended || !sessionId) return;
          void window.agentDesktop.ipcInvoke('voice-native:stop', { sessionId }).catch(error => {
            if (!reportedError) {
              reportedError = true;
              callbacks.onError(error instanceof Error ? error : new Error(String(error)));
            }
          });
        },
        cancel: () => {
          if (ended || !sessionId) return;
          void window.agentDesktop.ipcInvoke('voice-native:cancel', { sessionId }).catch(() => undefined);
          end();
        },
      };
    },
  };
}

export function createSystemVoiceInputProvider(): VoiceInputProvider | null {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('moss-mobile')) return null;
  return createNativeVoiceInputProvider() || createBrowserVoiceInputProvider();
}

export function replaceVoiceRange(value: string, start: number, end: number, text: string): {
  value: string;
  start: number;
  end: number;
} {
  const safeStart = Math.max(0, Math.min(start, value.length));
  const safeEnd = Math.max(safeStart, Math.min(end, value.length));
  return {
    value: value.slice(0, safeStart) + text + value.slice(safeEnd),
    start: safeStart,
    end: safeStart + text.length,
  };
}

export function voiceTextForInsertion(value: string, start: number, text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const before = value.slice(0, start);
  const after = value.slice(start);
  const needsLeadingSpace = Boolean(before) && !/\s$/u.test(before) && !/^[,.;!?，。！？；：]/u.test(trimmed)
    && !(/[\u3400-\u9fff]$/u.test(before) || /^[\u3400-\u9fff]/u.test(trimmed));
  const needsTrailingSpace = Boolean(after) && !/^\s/u.test(after) && !/[,.;!?，。！？；：]$/u.test(trimmed)
    && !(/[\u3400-\u9fff]$/u.test(trimmed) || /^[\u3400-\u9fff]/u.test(after));
  return `${needsLeadingSpace ? ' ' : ''}${trimmed}${needsTrailingSpace ? ' ' : ''}`;
}
