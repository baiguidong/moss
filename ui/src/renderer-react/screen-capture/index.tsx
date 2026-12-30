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

// Electron's native bitmap is already a top-down 32-bit BGRA image. A BMP
// header lets Chromium display it without a synchronous PNG encode in main.
function frameUrl(bitmap: Uint8Array<ArrayBuffer>, width: number, height: number) {
  if (bitmap.byteLength !== width * height * 4) throw new Error('截图像素尺寸无效');
  const header = new DataView(new ArrayBuffer(54));
  header.setUint16(0, 0x4d42, true);
  header.setUint32(2, 54 + bitmap.byteLength, true);
  header.setUint32(10, 54, true);
  header.setUint32(14, 40, true);
  header.setInt32(18, width, true);
  header.setInt32(22, -height, true);
  header.setUint16(26, 1, true);
  header.setUint16(28, 32, true);
  return URL.createObjectURL(new Blob([header, bitmap], { type: 'image/bmp' }));
}

async function openEditor() {
  const init = await bridge.init();
  if (!init) return;
  document.documentElement.dataset.theme = init.dark ? 'dark' : 'light';
  const url = frameUrl(init.bitmap, init.width, init.height);
  createRoot(document.getElementById('capture')).render(
    <App initial={{ url, width: init.width, height: init.height }} allowScroll={init.allowScroll}/>,
  );
}

if (bridge) void openEditor().catch(() => bridge.cancel());
