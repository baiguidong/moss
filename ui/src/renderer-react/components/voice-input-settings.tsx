import * as React from 'react';
import { Download, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';

const steps = {
  idle: '', downloading: '正在下载', extracting: '正在解压', checking: '正在检查引擎',
  installing: '正在安装', removing: '正在删除',
};

type Pack = {
  engine: 'system' | 'x-asr';
  target?: string;
  total?: number;
  received: number;
  stage: keyof typeof steps;
  installed: boolean;
  removable: boolean;
  error: string;
};

function platformLabel(target: string) {
  const [os, arch] = target.split('-');
  const name = os === 'darwin' ? 'macOS' : os === 'win32' ? 'Windows' : 'Linux';
  return name + ' ' + (arch === 'arm64' ? 'ARM64' : arch);
}

export function VoiceInputSettings() {
  const [pack, setPack] = React.useState<Pack>();
  const [confirm, setConfirm] = React.useState(false);
  const [error, setError] = React.useState('');
  const manage = React.useCallback(async (action: string) => {
    setError('');
    setConfirm(false);
    try {
      const next = await window.agentDesktop.ipcInvoke('voice-offline:manage', { action });
      if (next) setPack(next);
    } catch (cause) {
      setError(cleanIpcErrorMessage(cause instanceof Error ? cause.message : String(cause)));
    }
  }, []);

  React.useEffect(() => {
    const desktop = window.agentDesktop;
    if (!desktop?.ipcOn) return;
    const handler = desktop.ipcOn('voice-offline:change', setPack);
    void manage('status');
    return () => desktop.ipcOff('voice-offline:change', handler);
  }, [manage]);

  if (!pack && !error) return null;
  const busy = pack && pack.stage !== 'idle';
  const total = Math.ceil((pack?.total || 0) / 1e6);
  const percent = pack?.total ? Math.floor(pack.received * 100 / pack.total) : 0;
  const problem = error || pack?.error;
  const selected = pack?.engine === 'x-asr';
  const system = pack?.target?.startsWith('linux') ? '关闭听写' : '系统听写';
  return (
    <div className="py-3.5" data-voice-settings>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <label className="text-[13px] font-medium text-foreground" htmlFor="voice-engine">语音输入</label>
          <div className="mt-1 text-xs leading-5 text-muted-foreground" role="status">
            {pack?.target ? <>
              X-ASR 中英离线听写 · {platformLabel(pack.target)}
              {busy ? ' · ' + steps[pack.stage] : pack.installed ? ' · 已安装' : ' · ' + total + ' MB'}
              {pack.stage === 'downloading' && ` ${percent}%`}
            </> : pack ? '当前平台暂不支持 X-ASR' : null}
          </div>
        </div>
        {pack && <div className="flex flex-wrap items-center gap-2">
          <select className="h-9 rounded-lg border border-border bg-background px-3 text-[13px] text-foreground disabled:opacity-60"
            id="voice-engine" value={pack.engine} disabled={busy || (!pack.installed && !selected) || confirm}
            onChange={event => void manage(event.target.value)}>
            <option value="system">{system}</option>
            <option value="x-asr" disabled={!pack.installed}>X-ASR</option>
          </select>
          {busy ? (['downloading', 'extracting', 'checking'].includes(pack.stage) &&
            <Button type="button" size="sm" variant="outline" onClick={() => void manage('cancel')}>
              <X className="size-3.5" />取消
            </Button>
          ) : confirm ? <>
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirm(false)}>取消</Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => void manage('remove')}>确认删除</Button>
          </> : <>
            {!pack.installed && pack.target && <Button type="button" size="sm" variant="outline" onClick={() => void manage('install')}>
              <Download className="size-3.5" />{problem ? '重新下载' : '下载并启用'}
            </Button>}
            {pack.removable && <Button type="button" size="icon" variant="ghost" aria-label="删除 X-ASR 离线包"
              title="删除 X-ASR 离线包" onClick={() => setConfirm(true)}><Trash2 className="size-4" /></Button>}
          </>}
        </div>}
      </div>
      {pack?.stage === 'downloading' && <progress aria-label="离线包下载进度"
        max={pack.total} value={pack.received} className="mt-2 block h-1 w-full accent-primary" />}
      {confirm && <p className="mt-1.5 text-xs text-muted-foreground">
        {selected ? `删除 X-ASR 并${system === '系统听写' ? '切回系统听写' : system}？` : '删除本机的 X-ASR 离线包？'}
      </p>}
      {problem && <p role="alert" className="mt-1.5 text-xs text-destructive">{problem}</p>}
    </div>
  );
}
