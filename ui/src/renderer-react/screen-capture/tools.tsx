import React from 'react';
import { createPortal } from 'react-dom';
import { ScreenshotsContext, operations, useHistory, type Bounds } from 'react-screenshots';
import {
  ArrowUpRight, Check, Circle, Download, Grid2X2, Maximize2, Minimize2, Mouse,
  PenLine, Redo2, RotateCcw, Scissors, Square, Type, Undo2, X,
} from 'lucide-react';
import { logicalSelection, mapSelection, maxAttachmentBytes, moveSelection } from '../../shared/screen-capture-geometry.mjs';
import { bridge, errorMessage, type CaptureSource } from './bridge';
import { encodePng, renderCapture, segmentCount, splitCapture } from './export';

const tools = [
  { name: 'Rectangle', icon: Square, key: 'R' },
  { name: 'Ellipse', icon: Circle, key: 'E' },
  { name: 'Arrow', icon: ArrowUpRight, key: 'A' },
  { name: 'Brush', icon: PenLine, key: 'B' },
  { name: 'Text', icon: Type, key: 'T' },
  { name: 'Mosaic', icon: Grid2X2, key: 'M' },
];
const commands = operations.slice(0, tools.length);
const nativeModifier = /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl+';

type ToolProps = { title: string; icon: string; option?: React.ReactNode; checked?: boolean; onClick(): void };
function ToolButton({ title, icon, option, onClick, checked }: ToolProps) {
  const { dispatcher } = React.useContext(ScreenshotsContext);
  const tool = tools.find(t => 'icon-' + t.name.toLowerCase() === icon);
  if (!tool) return null;
  const Icon = tool.icon;
  function click() {
    if (checked) {
      dispatcher.setCursor('move');
      dispatcher.setOperation(undefined);
    } else onClick();
  }
  return <>
    <button aria-label={title} title={title + ' (' + tool.key + ')'} aria-pressed={checked} onClick={click}><Icon/></button>
    {checked && option && <div className="tool-options">{option}</div>}
  </>;
}

export function renderTool(props: ToolProps) {
  return <ToolButton {...props}/>;
}

type Props = {
  source: CaptureSource;
  allowScroll: boolean;
  fit: boolean;
  toggleFit(): void;
  beginScroll(rect: Bounds): void;
};

export function EditorControls({ source, allowScroll, fit, toggleFit, beginScroll }: Props) {
  const { store, dispatcher } = React.useContext(ScreenshotsContext);
  const { bounds, image, width, height, operation, history } = store;
  const [, edits] = useHistory();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [split, setSplit] = React.useState(false);
  const [oversize, setOversize] = React.useState(false);
  const [reselect, setReselect] = React.useState(false);
  const toolbar = React.useRef<HTMLDivElement>(null);
  const confirmOnLoad = React.useRef(false);
  const selected = React.useRef(false);
  const view = { width, height };
  const area = bounds && mapSelection(bounds, view, source);
  const dirty = history.index >= 0;
  const canScroll = allowScroll && !source.long && !dirty && area?.width >= 96 && area?.height >= 96;
  const count = area ? segmentCount(area.width, area.height) : 0;
  const canSplit = (source.long || oversize) && count > 1;

  React.useLayoutEffect(() => {
    if (!image || source.long) return;
    const unsubscribe = bridge.onSelection((rect, confirm) => {
      confirmOnLoad.current = Boolean(confirm);
      dispatcher.setBounds(rect);
    });
    void bridge.ready();
    return unsubscribe;
  }, [image, source.long, dispatcher.setBounds]);
  React.useEffect(() => {
    if (source.long && image) dispatcher.setBounds({ x: 0, y: 0, width, height });
  }, [image, source.long, width, height, dispatcher.setBounds]);
  React.useEffect(() => {
    if (area && !selected.current) {
      selected.current = true;
      void bridge.select();
    }
  }, [area]);

  React.useLayoutEffect(() => {
    const el = toolbar.current;
    if (!el || !bounds) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const bottom = bounds.y + bounds.height + 12;
    const top = bounds.y - h - 12;
    const below = bottom + h <= innerHeight - 6;
    const y = source.long ? 12 : below ? bottom : top >= 6 ? top : innerHeight - h - 12;
    const x = source.long ? (innerWidth - w) / 2 : bounds.x + bounds.width - w;
    el.style.left = Math.max(6, Math.min(innerWidth - w - 6, Math.round(x))) + 'px';
    el.style.top = Math.max(6, Math.round(y)) + 'px';
    el.dataset.above = String(y + h + 48 > innerHeight);
  });

  function clearTool() {
    dispatcher.setOperation(undefined);
    dispatcher.setCursor('move');
    edits.clearSelect();
  }

  function reset() {
    if (dirty && !reselect) { setReselect(true); return; }
    setReselect(false);
    setError('');
    setSplit(false);
    setOversize(false);
    clearTool();
    edits.reset();
    dispatcher.setBounds(source.long ? { x: 0, y: 0, width, height } : null);
  }

  async function run(action: 'complete' | 'save' | 'scroll') {
    if (busy || !bounds || !image || !area || bounds.width <= 0 || bounds.height <= 0) return;
    setError('');
    setBusy(true);
    try {
      if (action === 'scroll') {
        if (canScroll && await bridge.scroll(area)) beginScroll(area);
        return;
      }
      const canvas = renderCapture(image, area, bounds, history);
      const png = await encodePng(canvas);
      if (action === 'save') {
        await bridge.save(png);
      } else if (canSplit && split) {
        await bridge.complete(png, await splitCapture(canvas));
      } else if (png.byteLength > maxAttachmentBytes) {
        setOversize(true);
        setError(count > 1 ? '图片超过 20 MiB，请分段添加或另存为' : '图片超过 20 MiB，请缩小选区或另存为');
      } else {
        await bridge.complete(png);
      }
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  React.useEffect(() => {
    if (confirmOnLoad.current && bounds && image) {
      confirmOnLoad.current = false;
      void run('complete');
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
      const field = document.querySelector<HTMLTextAreaElement>('.screenshots-textarea');
      if (field || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) {
        if (event.key === 'Escape' && field) { event.preventDefault(); field.blur(); }
        return;
      }
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toUpperCase();
      if (event.altKey || busy) return;
      if (key === 'ESCAPE') {
        if (reselect) setReselect(false);
        else if (operation) clearTool();
        else void bridge.cancel();
      } else if (mod && key === 'A' && !dirty) {
        clearTool();
        dispatcher.setBounds({ x: 0, y: 0, width, height });
      } else if (!area) return;
      else if (mod && key === 'S') void run('save');
      else if (mod && key === 'Z') event.shiftKey ? edits.redo() : edits.undo();
      else if (mod && key === 'Y') edits.redo();
      else if (mod) return;
      else if (key === 'ENTER' && !(event.target instanceof HTMLButtonElement)) void run('complete');
      else if (key === 'L' && canScroll) void run('scroll');
      else if (key.startsWith('ARROW') && !dirty && !operation) {
        const moved = moveSelection(area, source, event.key, event.shiftKey);
        dispatcher.setBounds(logicalSelection(moved, source, view));
      } else {
        const tool = tools.find(t => t.key === key);
        if (!tool) return;
        if (tool.name === operation) clearTool();
        else {
          edits.clearSelect();
          dispatcher.setOperation(tool.name);
          dispatcher.setCursor(tool.name === 'Text' ? 'default' : 'crosshair');
        }
      }
      event.preventDefault();
    };
    const doubleClick = (event: MouseEvent) => {
      if (event.button === 0 && operation !== 'Text' && event.target instanceof Element && event.target.closest('.screenshots-canvas-mask')) {
        void run('complete');
      }
    };
    const contextMenu = (event: MouseEvent) => {
      if (event.target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      if (!busy) void bridge.cancel();
    };
    window.addEventListener('keydown', keydown);
    window.addEventListener('dblclick', doubleClick);
    window.addEventListener('contextmenu', contextMenu);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('dblclick', doubleClick);
      window.removeEventListener('contextmenu', contextMenu);
    };
  });

  // Lay out the real toolbar and size label while hidden. Loading the system
  // fonts on the first pointer move can otherwise cost most of a frame.
  return createPortal(<>
    <div className="capture-tools" role="toolbar" aria-label="截图工具" ref={toolbar} aria-busy={busy} aria-hidden={!area}>
      {source.long && <button title={fit ? '实际大小' : '适应窗口'} disabled={dirty} onClick={toggleFit}>
        {fit ? <Maximize2/> : <Minimize2/>}
      </button>}
      {commands.map((Component, i) => typeof Component === 'string' ? null : <Component key={tools[i].name}/>)}
      <i/>
      <button title={'撤销 (' + nativeModifier + 'Z)'} disabled={!dirty} onClick={edits.undo}><Undo2/></button>
      <button title="重做" disabled={history.index + 1 >= history.stack.length} onClick={edits.redo}><Redo2/></button>
      <button title="重新选区" onClick={reset}><RotateCcw/></button>
      <i/>
      {(canScroll || (!area && allowScroll && !source.long)) && <button className="labeled" aria-label="长截图" title="滚动长截图 (L)" onClick={() => run('scroll')}><Mouse/>长截图</button>}
      {canSplit && <button className="labeled" aria-label="分段添加" title="分段加入对话" aria-pressed={split}
        onClick={() => { setSplit(!split); setError(''); }}><Scissors/>分 {count} 段</button>}
      <button title={'另存为 (' + nativeModifier + 'S)'} onClick={() => run('save')}><Download/></button>
      <button title="取消 (Esc)" aria-label="取消" onClick={() => bridge.cancel()}><X/></button>
      <button title="复制并添加 (Enter)" aria-label="复制并添加" className="primary" disabled={busy} onClick={() => run('complete')}><Check/></button>
      {reselect && <div className="reselect" role="alertdialog">
        放弃已有标注？
        <button className="labeled" onClick={() => setReselect(false)}>保留</button>
        <button className="primary labeled" onClick={reset}>重选</button>
      </div>}
    </div>
    {!source.long && !operation && <output className="capture-size" aria-hidden={!area} style={bounds && {
      left: Math.min(innerWidth - 130, Math.max(4, bounds.x)),
      top: bounds.y >= 32 ? bounds.y - 30 : bounds.y + 7,
    }}>{area?.width ?? source.width} × {area?.height ?? source.height}</output>}
    {error && <div role="alert" className="capture-error">{error}</div>}
  </>, document.body);
}
