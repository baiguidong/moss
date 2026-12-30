import React from 'react';
import { Check, Pause, Play, Undo2, X } from 'lucide-react';
import type { Bounds } from 'react-screenshots';
import { bridge, errorMessage, type CaptureSource } from './bridge';

const messages = {
  backward: '请回到上次位置',
  uncertain: '未对齐，请回滚',
  limit: '已到长度上限',
  undo: '已撤回上一段',
};

export function ScrollBar({ region, review }: { region: Bounds; review: (image: CaptureSource) => void }) {
  const [info, setInfo] = React.useState({ height: 0, canUndo: false });
  const [notice, setNotice] = React.useState('');
  const [paused, setPaused] = React.useState(false);
  const [finishing, setFinishing] = React.useState(false);
  const worker = React.useRef<Worker | null>(null);
  const finishButton = React.useRef<HTMLButtonElement>(null);
  const stopped = React.useRef(false);
  const pending = React.useRef(false);

  const pause = React.useCallback((message = '') => {
    stopped.current = true;
    setPaused(true);
    setNotice(message);
  }, []);

  React.useEffect(() => {
    const processor = new Worker(new URL('./scroll-worker.mjs', import.meta.url), { type: 'module' });
    worker.current = processor;
    const unsubscribe = bridge.onPause(() => {
      pause();
      finishButton.current?.focus();
    });
    const sample = async () => {
      if (stopped.current || pending.current) return;
      pending.current = true;
      try {
        const frame = await bridge.frame();
        if (!frame || stopped.current) {
          pending.current = false;
          return;
        }
        const buffer = frame.byteOffset === 0 && frame.byteLength === frame.buffer.byteLength ? frame.buffer : frame.slice().buffer;
        processor.postMessage({ buffer, width: region.width, height: region.height }, [buffer]);
      } catch (error) {
        pending.current = false;
        pause(errorMessage(error));
      }
    };
    processor.onmessage = async ({ data }) => {
      pending.current = false;
      if (data.status === 'finished') {
        await bridge.review();
        review({ width: data.width, height: data.height, url: URL.createObjectURL(data.blob), long: true });
      } else if (data.status === 'error') {
        setFinishing(false);
        pause(data.error);
      } else {
        setInfo({ height: data.height, canUndo: data.canUndo });
        if (messages[data.status]) pause(messages[data.status]);
      }
    };
    processor.onerror = () => { pause('拼接失败，请重新截图'); setFinishing(false); };
    const timer = window.setInterval(sample, 175);
    void sample();
    return () => {
      stopped.current = true;
      unsubscribe();
      clearInterval(timer);
      processor.terminate();
    };
  }, [region, review, pause]);

  const finish = React.useCallback(() => {
    if (finishing || !info.height) return;
    stopped.current = true;
    setFinishing(true);
    worker.current.postMessage({ action: 'finish' });
  }, [finishing, info.height]);

  React.useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void bridge.cancel();
      if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) finish();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [finish]);

  const toggle = async () => {
    if (!paused) { pause(); return; }
    await bridge.resume();
    stopped.current = false;
    setNotice('');
    setPaused(false);
  };

  return <div className="scroll-bar" role="toolbar" aria-label="滚动长截图">
    <output title={notice} data-height={info.height}>{finishing ? '正在合成…' : notice || (info.height ? (paused ? '已暂停 · ' : '') + info.height + ' px' : '正在取图…')}</output>
    <button title="撤回上一段" disabled={!info.canUndo || finishing} onClick={() => {
      pause();
      worker.current.postMessage({ action: 'undo' });
    }}><Undo2/></button>
    <button disabled={finishing} title={paused ? '继续' : '暂停'} onClick={toggle}>{paused ? <Play/> : <Pause/>}</button>
    <button title="取消" onClick={() => bridge.cancel()}><X/></button>
    <button title="完成拼接" className="primary" ref={finishButton} disabled={!info.height || finishing} onClick={finish}><Check/></button>
  </div>;
}
