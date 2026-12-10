import * as React from 'react';

type SpeechSnapshot = {
  messageId: string | null;
  supported: boolean;
};

let snapshot: SpeechSnapshot = {
  messageId: null,
  supported: typeof window !== 'undefined' && 'speechSynthesis' in window,
};
const listeners = new Set<() => void>();
let queue: string[] = [];
let queueIndex = 0;
let activeMessageId: string | null = null;
let speechGeneration = 0;

function emit() {
  snapshot = { messageId: activeMessageId, supported: snapshot.supported };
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
    current += part;
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [normalized.slice(0, maxLength)];
}

function finish(generation = speechGeneration) {
  if (generation !== speechGeneration) return;
  queue = [];
  queueIndex = 0;
  activeMessageId = null;
  emit();
}

function speakNext(generation: number) {
  if (generation !== speechGeneration) return;
  if (!activeMessageId || queueIndex >= queue.length || typeof window === 'undefined') {
    finish(generation);
    return;
  }
  const utterance = new SpeechSynthesisUtterance(queue[queueIndex]);
  utterance.lang = navigator.language?.toLowerCase().startsWith('zh') ? 'zh-CN' : navigator.language || 'en-US';
  utterance.rate = 1;
  utterance.onend = () => {
    if (generation !== speechGeneration) return;
    queueIndex += 1;
    speakNext(generation);
  };
  utterance.onerror = () => finish(generation);
  window.speechSynthesis.speak(utterance);
}

export function useSpeechSynthesis() {
  const current = React.useSyncExternalStore(
    React.useCallback(listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }, []),
    () => snapshot,
    () => ({ messageId: null, supported: false }),
  );

  const stop = React.useCallback(() => {
    speechGeneration += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    finish();
  }, []);

  const speak = React.useCallback((messageId: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const chunks = splitSpeechText(text);
    if (!chunks.length) return;
    speechGeneration += 1;
    const generation = speechGeneration;
    window.speechSynthesis.cancel();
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
