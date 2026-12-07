import * as React from 'react';

function modifiers(event: React.KeyboardEvent | React.MouseEvent) {
  return [event.shiftKey && 'shift', event.ctrlKey && 'control', event.altKey && 'alt', event.metaKey && 'meta'].filter(Boolean);
}

export function CloudBrowserViewport({ sessionId, tabId }: { sessionId: string; tabId: string }) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const keyboard = React.useRef<HTMLTextAreaElement>(null);
  const moving = React.useRef(false);
  const queue = React.useRef(Promise.resolve());
  const [error, setError] = React.useState('');
  const lifetime = React.useRef<AbortController | null>(null);
  const request = React.useCallback(async (method: 'input' | 'frame', data: object, signal: AbortSignal) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (window.mossWeb?.generation !== undefined) headers['X-Moss-Generation'] = String(window.mossWeb.generation);
    const response = await fetch('/api/browser/' + method, { method: 'POST', headers, signal,
      body: JSON.stringify({ sessionId, tabId, ...data }) });
    if (!response.ok) throw new Error((await response.json()).error || '云电脑浏览器连接失败');
    return response;
  }, [sessionId, tabId]);

  React.useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    let timer: ReturnType<typeof setTimeout>;
    const capture = async () => {
      const surface = canvas.current;
      if (!surface || controller.signal.aborted) return;
      try {
        if (document.visibilityState === 'visible' && surface.clientWidth && surface.clientHeight) {
          const scale = Math.min(1, 2560 / Math.max(surface.clientWidth, surface.clientHeight));
          const width = Math.max(1, Math.round(surface.clientWidth * scale));
          const height = Math.max(1, Math.round(surface.clientHeight * scale));
          const response = await request('frame', { width, height }, controller.signal);
          const frame = await createImageBitmap(await response.blob());
          if (!controller.signal.aborted) {
            if (surface.width !== width || surface.height !== height) { surface.width = width; surface.height = height; }
            surface.getContext('2d')?.drawImage(frame, 0, 0, width, height);
            setError('');
          }
          frame.close();
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(String(e instanceof Error ? e.message : e));
      }
      if (!controller.signal.aborted) timer = setTimeout(capture, document.hidden ? 1000 : 140);
    };
    void capture();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [request]);

  const send = (event: object) => {
    const controller = lifetime.current;
    if (!controller) return Promise.resolve();
    queue.current = queue.current.then(async () => { if (!controller.signal.aborted) await request('input', event, controller.signal); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return queue.current;
  };
  const point = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const surface = event.currentTarget, rect = surface.getBoundingClientRect();
    return { x: Math.max(0, Math.min(surface.width - 1, Math.floor((event.clientX - rect.left) * surface.width / rect.width))),
      y: Math.max(0, Math.min(surface.height - 1, Math.floor((event.clientY - rect.top) * surface.height / rect.height))) };
  };
  const mouse = (type: string, event: React.MouseEvent<HTMLCanvasElement>) => {
    return send({ type, ...point(event), button: ['left', 'middle', 'right'][event.button] || 'left', clickCount: event.detail, modifiers: modifiers(event) });
  };
  const key = (type: string, event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.key === 'Process' || event.key === 'Dead') return;
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') return;
    const keys: Record<string,string> = { ArrowDown: 'Down', ArrowUp: 'Up', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Escape' };
    event.preventDefault();
    send({ type, keyCode: keys[event.key] || event.key, modifiers: modifiers(event) });
  };
  return <div className="absolute inset-0">
    <canvas ref={canvas} aria-label="云电脑浏览器画面" className="block h-full w-full touch-none"
      onMouseDown={e => { e.preventDefault(); keyboard.current?.focus({ preventScroll: true }); mouse('mouseDown', e); }}
      onMouseUp={e => mouse('mouseUp', e)}
      onMouseMove={e => {
        if (moving.current) return;
        moving.current = true;
        void mouse('mouseMove', e).finally(() => { moving.current = false; });
      }}
      onWheel={e => send({ type: 'mouseWheel', ...point(e), deltaX: -Math.round(e.deltaX), deltaY: -Math.round(e.deltaY) })}
      onContextMenu={e => e.preventDefault()} />
    <textarea ref={keyboard} aria-label="网页键盘输入" autoCapitalize="off" autoComplete="off" className="absolute left-0 top-0 h-px w-px opacity-0"
      onKeyDown={e => key('keyDown', e)} onKeyUp={e => key('keyUp', e)}
      onInput={e => { if (!(e.nativeEvent as InputEvent).isComposing && e.currentTarget.value) { send({ type: 'text', text: e.currentTarget.value }); e.currentTarget.value = ''; } }}
      onCompositionEnd={e => { if (e.currentTarget.value) { send({ type: 'text', text: e.currentTarget.value }); e.currentTarget.value = ''; } }} />
    {error && <span role="status" className="absolute bottom-2 left-2 rounded bg-background px-2 py-1 text-xs">{error}</span>}
  </div>;
}
