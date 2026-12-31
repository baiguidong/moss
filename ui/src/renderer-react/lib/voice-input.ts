import { captureVoiceAudio } from './voice-capture';

export type VoiceInputState = 'idle' | 'starting' | 'listening' | 'stopping';

export type VoiceInputCallbacks = {
  onReady: () => void;
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (error: Error) => void;
  onEnd: () => void;
};

export type VoiceInputProvider = {
  id: string;
  source: 'system' | 'app';
  isAvailable: () => boolean | Promise<boolean>;
  warm?: () => void;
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
  onaudiostart: (() => void) | null;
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
      let ready = false;
      let stopTimer: ReturnType<typeof setTimeout> | undefined;
      let finalizedResultCount = 0;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = typeof navigator !== 'undefined' && navigator.language
        ? navigator.language
        : 'zh-CN';
      const markReady = () => {
        if (ended || ready) return;
        ready = true;
        callbacks.onReady();
      };
      recognition.onaudiostart = markReady;
      recognition.onresult = event => {
        if (ended) return;
        markReady();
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
      const finish = (abort = false, error?: Error) => {
        if (ended) return;
        ended = true;
        clearTimeout(stopTimer);
        if (abort) {
          try {
            recognition.abort();
          } catch {
            // Recognition may already have stopped without sending an end event.
          }
        }
        if (error) callbacks.onError(error);
        callbacks.onEnd();
      };
      recognition.onerror = event => finish(false, event.error === 'aborted' ? undefined : speechError(event));
      recognition.onend = () => finish();

      try {
        recognition.start();
      } catch (error) {
        finish(false, error instanceof Error ? error : new Error(String(error)));
      }

      return {
        stop: () => {
          if (ended || stopTimer !== undefined) return;
          stopTimer = setTimeout(() => finish(true, new Error('语音识别结束超时，请检查已输入的文字。')), 5000);
          try {
            recognition.stop();
          } catch (error) {
            finish(true, error instanceof Error ? error : new Error(String(error)));
          }
        },
        cancel: () => finish(true),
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
    case 'win-component':
      return new Error('无法加载 Windows 语音识别组件。请检查系统的语音功能。');
    case 'win-no-engine':
      return new Error('未找到 Windows 语音识别引擎。请在“时间和语言”中安装语音识别语言包。');
    case 'win-language':
      return new Error('Windows 未安装当前语言的语音识别包。请在“时间和语言”中添加对应的语音功能。');
    case 'win-audio':
      return new Error('Windows 语音识别无法读取麦克风音频，请重试。');
    case 'win-no-speech':
      return new Error('没有检测到语音。请检查 Windows 默认麦克风和输入音量。');
    case 'win-rejected':
      return new Error('Windows 没有听清，请靠近麦克风重试，或在设置中选择 X-ASR。');
    case 'win-start':
      return new Error('Windows 语音识别启动失败，请检查系统语音组件并重试。');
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
  let offline = false;
  return {
    id: 'native-system-speech',
    source: 'system',
    isAvailable: async () => {
      try {
        const status = await window.agentDesktop.ipcInvoke('voice-native:status');
        offline = status?.engine === 'x-asr';
        // Windows checks the installed speech language when starting, so an
        // unavailable engine must not hide the only way to retry or see why.
        return status?.available === true || status?.platform === 'win32';
      } catch {
        return false;
      }
    },
    warm: () => {
      if (offline) void window.agentDesktop.ipcInvoke('voice-offline:manage', { action: 'warm' }).catch(() => undefined);
    },
    start: async callbacks => {
      let ended = false;
      let reportedError = false;
      let sessionId: string | null = null;
      let closeCapture: ReturnType<typeof captureVoiceAudio> | undefined;
      const pendingEvents: NativeVoiceEvent[] = [];
      let listener: unknown = null;
      const unsubscribe = () => {
        if (listener) window.agentDesktop.ipcOff('voice-native:event', listener);
        listener = null;
      };
      const end = () => {
        if (ended) return;
        ended = true;
        closeCapture?.();
        unsubscribe();
        callbacks.onEnd();
      };
      const eventHandler = (event: NativeVoiceEvent) => {
        if (ended) return;
        if (!sessionId) {
          pendingEvents.push(event);
          return;
        }
        if (event.sessionId !== sessionId) return;
        if (event.type === 'ready') callbacks.onReady();
        else if (event.type === 'interim') callbacks.onInterim(event.text || '');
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
          language: typeof navigator !== 'undefined' ? navigator.language : undefined,
        });
        sessionId = typeof result?.sessionId === 'string' ? result.sessionId : null;
        if (!sessionId) throw new Error('系统语音输入启动失败。');
        for (const event of pendingEvents.splice(0)) eventHandler(event);
        if (result.captureAudio && !ended && !reportedError) {
          closeCapture = captureVoiceAudio(sessionId, callbacks.onReady, error => {
            if (ended) return;
            callbacks.onError(error);
            if (!ended) {
              void window.agentDesktop.ipcInvoke('voice-native:cancel', { sessionId }).catch(() => undefined);
              end();
            }
          });
        }
      } catch (error) {
        unsubscribe();
        ended = true;
        throw error instanceof Error ? error : new Error(String(error));
      }
      return {
        stop: () => {
          if (ended || !sessionId) return;
          closeCapture?.(true);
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

export function insertVoiceTranscript(value: string, start: number, end: number, text: string) {
  if (!text.trim()) return { value, start, end };
  const base = replaceVoiceRange(value, start, end, '');
  const insertion = voiceTextForInsertion(base.value, base.start, text);
  return replaceVoiceRange(base.value, base.start, base.start, insertion);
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
