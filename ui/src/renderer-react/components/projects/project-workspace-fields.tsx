import * as React from 'react';
import { Plus, FolderOpen, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { ProjectInstructionsPreview } from './project-instructions-field';

export function projectError(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

export function useProjectDirectory(directories: string[] = [], defaultDirectory?: string | null, currentDirectory?: string | null) {
  const [input, setInput] = React.useState('');
  const [preview, setPreview] = React.useState<{ directory: string; content: string | null; error?: string }>();
  const pending = input.trim();
  const directory = defaultDirectory || directories[0] || pending;
  const inspect = directory && directory !== currentDirectory ? directory : '';
  const result = inspect && preview?.directory === inspect ? preview : undefined;
  React.useEffect(() => {
    let stale = false;
    setPreview(undefined);
    if (!inspect) return;
    const timer = setTimeout(async () => {
      try {
        const content = await window.agentDesktop.previewProjectInstructions({ directory: inspect });
        if (!stale) setPreview({ directory: inspect, content });
      } catch (error) {
        if (!stale) setPreview({ directory: inspect, content: null, error: projectError(error) });
      }
    }, pending ? 250 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [inspect, pending]);
  const existing = result?.content != null;
  const previewField = existing ? <div className="grid min-w-0 gap-2">
    <p role="status" className="text-xs font-medium text-primary">将沿用此目录的 AGENTS.md，保留原文件。</p>
    <ProjectInstructionsPreview value={result.content!} plainText />
  </div> : null;
  async function resolve() {
    if (inspect) {
      const content = await window.agentDesktop.previewProjectInstructions({ directory: inspect });
      if (content !== (result?.content ?? null)) {
        setPreview({ directory: inspect, content });
        throw new Error('目录指令已更新，请查看后再确认。');
      }
    }
    return {
      workspaces: pending && !directories.includes(pending) ? [...directories, pending] : directories,
      defaultWorkspace: directory || null,
    };
  }
  return { input, setInput, previewField, existing, error: result?.error, resolve };
}

export function ProjectWorkspaceFields({ directories, defaultDirectory, onChange, entry }: {
  entry?: ReturnType<typeof useProjectDirectory>;
  directories: string[]; defaultDirectory?: string | null;
  onChange: (directories: string[], defaultDirectory: string | null) => void;
}) {
  const local = React.useState('');
  const [input, setInput] = entry ? [entry.input, entry.setInput] as const : local;
  const [error, setError] = React.useState('');
  const id = React.useId();
  const add = (raw: string) => {
    const directory = raw.trim();
    if (!directory) return;
    if (!/^(\/|[a-zA-Z]:[\\/]|\\\\)/.test(directory)) { setError('请输入绝对路径'); return; }
    if (!directories.includes(directory)) onChange([...directories, directory], defaultDirectory || directory);
    setInput(''); setError('');
  };
  return <div className="grid min-w-0 gap-2 text-xs">
    <label htmlFor={id}>项目工作目录</label>
    {directories.map(directory => <div key={directory} className="flex min-w-0 items-center gap-2">
      <input type="radio" name={id} aria-label={`默认目录 ${directory}`} checked={(defaultDirectory || directories[0]) === directory} onChange={() => onChange(directories, directory)} />
      <span className="min-w-0 flex-1 break-all">{directory}</span>
      <button type="button" aria-label={`移除目录 ${directory}`} onClick={() => { const next = directories.filter(item => item !== directory); onChange(next, directory === (defaultDirectory || directories[0]) ? next[0] || null : defaultDirectory || null); }}><X className="h-3.5 w-3.5" /></button>
    </div>)}
    <div className="flex min-w-0 gap-1">
      <Input id={id} className="h-8 min-w-0 text-xs" value={input} placeholder={directories.length ? '添加目录路径' : '自动创建默认目录，或输入新路径'} onChange={event => { setError(''); setInput(event.target.value); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(input); } }} />
      <Button type="button" variant="ghost" size="icon-sm" aria-label="添加目录" disabled={!input.trim()} onClick={() => add(input)}><Plus className="h-4 w-4" /></Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="选择目录" title="选择目录" onClick={() => void window.agentDesktop.pickDirectory().then(directory => { if (directory) add(directory); }).catch(error => setError(String(error)))}><FolderOpen className="h-4 w-4" /></Button>
    </div>
    {(error || entry?.error) && <p role="alert" className="break-all text-destructive">{error || entry?.error}</p>}
  </div>;
}
