import * as React from 'react';
import { SessionDialog } from './session-dialog';
import { Pencil, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { WorkMode, WorkModeDraft } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ProjectAppDefaultsPicker } from '@/components/projects/project-app-defaults';
import { ProjectInstructionsField } from '@/components/projects/project-instructions-field';
import { ProjectResourcePicker } from '@/components/projects/project-resource-picker';
import { AppToolSelectionContext, describeModeApps } from '@/lib/app-tool-selection';
import { InstalledAppsContext } from '@/lib/app-composer';
import { cn } from '@/lib/utils';

export function useWorkModes(enabled = true) {
  const [modes, setModes] = React.useState<WorkMode[] | null>(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    if (!enabled) return;
    let active = true;
    let request = 0;
    const refresh = async () => {
      const current = ++request;
      try {
        const result = await window.agentDesktop.listWorkModes();
        if (active && current === request) { setModes(result); setError(''); }
      } catch (err) { if (active && current === request) setError(String(err)); }
    };
    void refresh();
    const unsubscribe = window.agentDesktop.onWorkModesChanged(refresh);
    return () => { active = false; unsubscribe(); };
  }, [enabled]);
  return { modes: modes ?? [], loading: modes === null && !error, error };
}

export function WorkModePicker({ modes, selected, onSelect }: {
  modes: WorkMode[]; selected?: string; onSelect: (id?: string) => void;
}) {
  const choices = [{ id: 'work', name: '工作' }, { id: 'conversation', name: '对话' }, ...modes];
  return <div role="group" aria-label="工作模式" className="mb-6 inline-flex max-w-full shrink-0 gap-0.5 overflow-x-auto rounded-full border border-border/60 bg-muted p-1">
    {choices.map(mode => {
      const isSelected = (selected ?? 'work') === mode.id;
      return <button key={mode.id} type="button" aria-pressed={isSelected} onClick={() => onSelect(isSelected ? 'work' : mode.id)}
        className={cn('max-w-56 shrink-0 truncate rounded-full px-4 py-1.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#658c47]',
          isSelected ? 'bg-[#cee7b6] text-[#2d501f] dark:bg-[#38552e] dark:text-[#d9efcb]' : 'text-muted-foreground hover:text-foreground')}>
        {mode.name}
      </button>;
    })}
  </div>;
}

export function WorkModeEditor({ initial, onClose }: { initial: WorkModeDraft; onClose: () => void }) {
  const apps = React.useContext(InstalledAppsContext);
  const [draft, setDraft] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const patch = (values: Partial<WorkModeDraft>) => setDraft(previous => ({ ...previous, ...values }));
  async function save() {
    setBusy(true);
    try {
      await window.agentDesktop.saveWorkMode(draft);
      onClose();
    } catch (err) { setError(String(err)); setBusy(false); }
  }
  return <SessionDialog title={initial.id ? '编辑工作模式' : '新建工作模式'} wide draggable
    dismissOnOutside={false} closeDisabled={busy} onClose={() => { if (!busy) onClose(); }}
    className="flex flex-col">
      <div className="grid min-w-0 gap-4 overflow-y-auto px-5 py-4 sm:px-6 [&_[data-project-resource-kind]]:pt-3 [&_[data-project-resource-kind]>div:first-child]:items-center">
        <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">名称<Input className="text-foreground" placeholder="工作模式名称" data-initial-focus value={draft.name} onChange={event => patch({ name: event.target.value })} /></label>
        <ProjectInstructionsField label="指令" value={draft.instructions} onChange={instructions => patch({ instructions })} />
        <ProjectResourcePicker compactTrigger kind="skill" title="技能" selectedIds={draft.skillIds} onChange={skillIds => patch({ skillIds })} />
        <ProjectResourcePicker compactTrigger kind="expert" title="专家" selectedIds={draft.expertIds} onChange={expertIds =>
          patch({ expertIds, assistantName: draft.assistantName && expertIds.includes(draft.assistantName) ? draft.assistantName : null })} />
        {draft.expertIds.length > 0 && <label className="flex items-center gap-3 text-sm">默认专家
          <select className="min-w-0 rounded-md border border-border bg-background p-1.5" value={draft.assistantName ?? '__auto'}
            onChange={event => patch({ assistantName: event.target.value === '__auto' ? null : event.target.value })}>
            <option value="__auto">自动选择</option><option value="">无</option>
            {draft.expertIds.map(id => <option key={id} value={id}>{id}</option>)}
          </select></label>}
        <ProjectAppDefaultsPicker apps={apps} value={draft} onChange={patch} />
        {draft.connectorIds.map(id => <button type="button" key={id} className="flex w-fit items-center gap-1 text-xs" aria-label={`移除 ${id}`}
          onClick={() => patch({ connectorIds: draft.connectorIds.filter(value => value !== id) })}>{id}<X className="size-3" /></button>)}
      </div>
      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-muted/20 px-5 py-3 sm:px-6">
        {error && <span role="alert" className="mr-auto text-xs text-destructive">{error}</span>}
        <Button variant="ghost" disabled={busy} onClick={onClose}>取消</Button>
        <Button disabled={busy || !draft.name.trim()} onClick={() => void save()}>保存</Button>
      </footer>
  </SessionDialog>;
}

export function WorkModeManager({ searchResult = false }: { searchResult?: boolean }) {
  const { modes, error, loading } = useWorkModes();
  const { apps } = React.useContext(AppToolSelectionContext);
  const Heading = searchResult ? 'h2' : 'h1';
  const [editing, setEditing] = React.useState<WorkModeDraft | null>(null);
  const [removing, setRemoving] = React.useState<string | null>(null);
  const [failure, setFailure] = React.useState('');
  async function remove(id: string) {
    try {
      await window.agentDesktop.deleteWorkMode(id);
      setRemoving(null);
      setFailure('');
    } catch (err) { setFailure(String(err)); }
  }
  return <div className="min-w-0 space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <Heading className={cn('font-semibold tracking-tight', searchResult ? 'text-sm' : 'text-xl')}>工作模式</Heading>
      <Button size="sm" className="rounded-lg" onClick={() => setEditing({
        name: '', instructions: '', skillIds: [], expertIds: [], appIds: [], appServiceIds: [], connectorIds: [], assistantName: null,
      })}><Plus aria-hidden="true" className="size-3.5" />新建工作模式</Button>
    </header>
    {(error || failure) && <p role="alert" className="text-sm text-destructive">{failure || error}</p>}
    {loading && <p role="status" className="py-4 text-sm text-muted-foreground">正在读取工作模式…</p>}
    {!loading && !error && modes.length === 0 && <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-4 py-10">
      <SlidersHorizontal aria-hidden="true" className="size-6 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">还没有工作模式</p>
    </div>}
    {modes.length > 0 && <ul aria-label="工作模式列表" className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
      {modes.map(mode => {
        const appNames = describeModeApps(apps, mode).map(item => item.title);
        const summary = [
          mode.instructions.trim() && '含指令',
          mode.skillIds.length > 0 && `${mode.skillIds.length} 个技能`,
          mode.expertIds.length > 0 && `${mode.expertIds.length} 位专家`,
          ...appNames,
        ].filter(Boolean).join(' · ') || '尚未配置指令或资源';
        return <li key={mode.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5 sm:px-4">
          <button type="button" aria-label={`编辑 ${mode.name}`} onClick={() => setEditing(mode)}
            className="group flex min-w-0 flex-1 items-center gap-3 rounded-md py-1 text-left focus-visible:outline-2 focus-visible:outline-ring">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
              <SlidersHorizontal aria-hidden="true" className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground" title={mode.name}>{mode.name}</span>
              <span className="mt-0.5 block truncate text-xs leading-5 text-muted-foreground" title={summary}>{summary}</span>
            </span>
            <Pencil aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" />
          </button>
          {removing === mode.id ? <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setRemoving(null)}>取消</Button>
            <Button variant="destructive" size="sm" onClick={() => void remove(mode.id)}>确认删除</Button>
          </div> : <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={`删除 ${mode.name}`} title="删除" onClick={() => setRemoving(mode.id)}><Trash2 className="size-3.5" /></Button>}
        </li>;
      })}
    </ul>}
    {editing && <WorkModeEditor key={editing.id ?? 'new'} initial={editing} onClose={() => setEditing(null)} />}
  </div>;
}
