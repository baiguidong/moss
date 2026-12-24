import * as React from 'react';

type SpeechSnapshot = {
  messageId: string | null;
  supported: boolean;
  failedMessageId: string | null;
};

type AndroidUtterance = {
  text: string;
  lang: string;
  onend?: () => void;
  onerror?: () => void;
};

declare global {
  interface Window {
    mossAndroidSpeech?: { speak(value: AndroidUtterance): void; cancel(): void };
  }
}

function hasSpeech() {
  // Reading the getter during boot makes Chromium enumerate macOS voices synchronously.
  return typeof window !== 'undefined' && (Boolean(window.mossAndroidSpeech) ||
    ('speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'));
}

const serverSnapshot: SpeechSnapshot = { messageId: null, supported: false, failedMessageId: null };
let snapshot = { ...serverSnapshot, supported: hasSpeech() };
const listeners = new Set<() => void>();
let queue: string[] = [];
let queueIndex = 0;
let activeMessageId: string | null = null;
let speechGeneration = 0;

function emit(failedMessageId: string | null = null) {
  snapshot = { messageId: activeMessageId, supported: hasSpeech(), failedMessageId };
  for (const listener of listeners) listener();
}

function textForSpeech(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, '代码块已省略。')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[>*_`~]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitSpeechText(value: string, maxLength = 900): string[] {
  const normalized = textForSpeech(value);
  if (!normalized) return [];
  const chunks: string[] = [];
  let current = '';
  for (const part of normalized.split(/(?<=[。！？!?；;\n])\s*/u)) {
    if (!part) continue;
    if (current && current.length + part.length > maxLength) {
      chunks.push(current);
      current = '';
    }
    // A long paragraph or URL can exceed the engine limit without any sentence break.
    for (const character of part) {
      if (current.length + character.length > maxLength) {
        chunks.push(current);
        current = '';
      }
      current += character;
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [normalized.slice(0, maxLength)];
}

function finish(generation = speechGeneration, failedMessageId: string | null = null) {
  if (generation !== speechGeneration) return;
  queue = [];
  queueIndex = 0;
  activeMessageId = null;
  emit(failedMessageId);
}

function speakNext(generation: number) {
  if (generation !== speechGeneration) return;
  if (!activeMessageId || queueIndex >= queue.length || typeof window === 'undefined') {
    finish(generation);
    return;
  }
  const text = queue[queueIndex];
  const lang = navigator.language?.toLowerCase().startsWith('zh') ? 'zh-CN' : navigator.language || 'en-US';
  const onend = () => {
    if (generation !== speechGeneration) return;
    queueIndex += 1;
    speakNext(generation);
  };
  const onerror = () => finish(generation, activeMessageId);
  try {
    if (window.mossAndroidSpeech) {
      window.mossAndroidSpeech.speak({ text, lang, onend, onerror });
    } else {
      const utterance = new SpeechSynthesisUtterance(text);
      Object.assign(utterance, { lang, onend, onerror });
      window.speechSynthesis.speak(utterance);
    }
  } catch { onerror(); }
}

function cancelSpeech() {
  if (!activeMessageId) return;
  if (window.mossAndroidSpeech) window.mossAndroidSpeech.cancel();
  else window.speechSynthesis?.cancel();
}

if (typeof window !== 'undefined') window.addEventListener('moss-android-speech-ready', () => emit());

export function useSpeechSynthesis() {
  const current = React.useSyncExternalStore(
    React.useCallback(listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }, []),
    () => snapshot,
    () => serverSnapshot,
  );

  const stop = React.useCallback(() => {
    speechGeneration += 1;
    cancelSpeech();
    finish();
  }, []);

  const speak = React.useCallback((messageId: string, text: string) => {
    if (!hasSpeech()) { emit(messageId); return; }
    const chunks = splitSpeechText(text);
    if (!chunks.length) return;
    speechGeneration += 1;
    const generation = speechGeneration;
    cancelSpeech();
    queue = chunks;
    queueIndex = 0;
    activeMessageId = messageId;
    emit();
    speakNext(generation);
  }, []);

  return {
    ...current,
    speak,
    stop,
  };
}
