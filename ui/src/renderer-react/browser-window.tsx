import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserPanel } from './components/browser-panel';
import './globals.css';

document.title = 'Moss 内置浏览器';
createRoot(document.getElementById('root')!).render(
  <div className="flex h-screen min-h-0 flex-col bg-background text-foreground"><BrowserPanel /></div>,
);
