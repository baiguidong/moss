import React from 'react';
import { createRoot } from 'react-dom/client';
import Screenshots, { type Bounds } from 'react-screenshots';
import { bridge, type CaptureSource } from './bridge';
import { EditorControls, renderTool } from './tools';
import { ScrollBar } from './scroll-bar';
import './screen-capture.css';

function App({ initial, allowScroll }: { initial: CaptureSource; allowScroll: boolean }) {
  const [source, setSource] = React.useState(initial);
  const [scroll, setScroll] = React.useState<Bounds | null>(null);
  const [fit, setFit] = React.useState(false);
  const [size, setSize] = React.useState({ width: innerWidth, height: innerHeight });
  const review = React.useCallback((result: CaptureSource) => {
    setSize({ width: innerWidth, height: innerHeight });
    setSource(result);
    setScroll(null);
  }, []);
  React.useEffect(() => {
    const resize = () => setSize({ width: innerWidth, height: innerHeight });
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  React.useEffect(() => () => URL.revokeObjectURL(source.url), [source]);

  if (scroll) return <ScrollBar region={scroll} review={review}/>;
  const scale = fit
    ? Math.min(1, (size.width - 48) / source.width, (size.height - 124) / source.height)
    : 1 / window.devicePixelRatio;
  const view = source.long ? {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
  } : size;
  return <main className={source.long ? 'long-capture' : 'capture-frame'}>
    <Screenshots url={source.url} width={view.width} height={view.height} renderButton={renderTool}>
      <EditorControls source={source} allowScroll={allowScroll} fit={fit} toggleFit={() => setFit(!fit)}
        beginScroll={setScroll}/>
    </Screenshots>
  </main>;
}

async function openEditor() {
  const init = await bridge.init();
  if (!init) return;
  document.documentElement.dataset.theme = init.dark ? 'dark' : 'light';
  const url = URL.createObjectURL(new Blob([new Uint8Array(init.png)], { type: 'image/png' }));
  createRoot(document.getElementById('capture')).render(
    <App initial={{ url, width: init.width, height: init.height }} allowScroll={init.allowScroll}/>,
  );
}

if (bridge) void openEditor().catch(() => bridge.cancel());
