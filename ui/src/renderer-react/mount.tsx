import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { RendererStallObserver } from './components/stall-diagnostics';
import WebAppWindow from './WebAppWindow';
import PreviewWindow from './PreviewWindow';
import '@fontsource-variable/material-symbols-outlined';
import './globals.css';

const isPreviewWindow = new URLSearchParams(window.location.search).get('window') === 'preview';
const isTerminalWindow = new URLSearchParams(window.location.search).get('window') === 'terminal';
const TerminalWindow = React.lazy(() => import('./TerminalWindow'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.mossWeb && new URLSearchParams(location.search).get('window') === 'app' ? <WebAppWindow /> : isTerminalWindow ? <React.Suspense><TerminalWindow /></React.Suspense> : isPreviewWindow ? <PreviewWindow /> : <><RendererStallObserver /><App /></>}
  </React.StrictMode>,
);
