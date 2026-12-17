import * as React from 'react';
import { ArrowRightLeft, CheckCircle2, Copy, Download, ExternalLink, Globe, Loader2, Monitor, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';
import type { StoredApp } from '@/types';
import { settingsFormFields } from './app-settings-form';

const modes = [
  { id: 'embedded', name: 'Moss 内置浏览器', note: '无需下载或安装扩展', icon: Monitor },
  { id: 'extension', name: '日常 Chrome', note: '使用现有标签页和登录状态', icon: Globe },
  { id: 'managed', name: '独立浏览器', note: '独立的 Chrome 和登录配置', icon: Download },
  { id: 'cdp', name: '已有 CDP 服务', note: '连接已有的调试地址', icon: Globe },
];
const title = (mode: string) => modes.find(item => item.id === mode)?.name;
const store = 'https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm';
type Fields = Record<string, any>;
function api(app: StoredApp) {
  const base = { appId: app.id || app.name, version: app.currentVersion || app.currentVersionId || '', settingId: 'connection' };
  return {
    read: () => window.agentDesktop.appSettingsForm({ ...base, operation: 'read' }),
    action: async (action: string, input: Fields = {}) =>
      (await window.agentDesktop.appSettingsForm({ ...base, operation: 'browser', values: { action, input } })).values,
  };
}

export function BrowserConnectionEntry({ app, disabled, open, onOpen }: { app: StoredApp; disabled: boolean; open: boolean; onOpen(): void }) {
  const [summary, setSummary] = React.useState({ text: '', verified: false });
  React.useEffect(() => {
    let live = true;
    if (!disabled && !open) {
      const client = api(app);
      void client.read().then(async result => {
        const status = await client.action('info').catch(() => ({} as Fields));
        if (live) setSummary({ text: '正在使用 ' + title(result.values.mode), verified: !!status.verified });
      }).catch(cause => { if (live) setSummary({ text: cleanIpcErrorMessage(cause), verified: false }); });
    }
    return () => { live = false; };
  }, [app, disabled, open]);
  return <section className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
    <Globe className="size-5 text-primary" />
    <div className="min-w-0 flex-1 basis-36"><h3 className="text-sm font-semibold">浏览器连接设置</h3>
      <p role="status" className="mt-1 flex flex-wrap items-center gap-2 break-words text-sm text-muted-foreground">
        {disabled && !open ? '请启用应用并授权' : summary.text || '正在读取…'}
        {!disabled && summary.verified && <span className="inline-flex items-center gap-1 font-medium text-green-700 dark:text-green-400">
          <CheckCircle2 className="size-4" />验证通过</span>}
      </p></div>
    <Button disabled={disabled} aria-expanded={open} onClick={onOpen}><ArrowRightLeft className="size-4" />切换浏览器</Button>
  </section>;
}

export function BrowserConnectionSettings({ app, onSaved, onClose, onBusyChange }: {
  app: StoredApp; onSaved(): Promise<unknown>; onClose(): void; onBusyChange(value: boolean): void;
}) {
  const client = React.useMemo(() => api(app), [app.currentVersion, app.id, app.name]);
  const [form, setForm] = React.useState<Awaited<ReturnType<typeof client.read>>>();
  const [values, setValues] = React.useState<Fields>({});
  const [info, setInfo] = React.useState<Fields>({});
  const [job, setJob] = React.useState<Fields>({});
  const pending = React.useRef<AbortController | null>(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [advanced, setAdvanced] = React.useState(false);
  const [guide, setGuide] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const fail = (cause: unknown) => setError(cleanIpcErrorMessage(cause));
  React.useEffect(() => {
    let live = true;
    const refresh = () => void client.action('info').then(state => { if (live) setInfo(state); }).catch(fail);
    void client.read().then(result => {
      if (!live) return;
      setForm(result); setValues(result.values); setAdvanced(result.values.mode === 'cdp'); refresh();
    }).catch(fail);
    window.addEventListener('focus', refresh);
    return () => { live = false; pending.current?.abort(); window.removeEventListener('focus', refresh); };
  }, [client]);

  if (!form) return <p className="p-5 text-sm">{error || '正在读取设置…'}</p>;
  const mode = values.mode, current = form.values.mode;
  const running = !!job.stage;
  const { properties } = settingsFormFields(form.schema, values);
  const input = Object.fromEntries(Object.keys(properties).map(k => [k, values[k] ?? '']));
  const changed = Object.keys(input).some(k => input[k] !== (form.values[k] ?? ''));
  const switching = mode !== current;
  const run = async () => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setError(''); setJob({ stage: '正在准备…' }); onBusyChange(true);
    let id: string | undefined;
    try {
      id = (await client.action('start', input)).id;
      if (!id) throw new Error('无法启动浏览器验证，请重试。');
      while (!signal.aborted) {
        const result = await client.action('status', { id });
        if (signal.aborted) return;
        if (result.error) throw new Error(result.error);
        if (result.expires) {
          if (!changed) {
            setInfo(previous => ({ ...previous, verified: true }));
            return;
          }
          setJob({ saving: true, stage: switching ? '正在切换到' + title(mode) + '…' : '正在保存设置…' });
          const saved = await client.action('commit', { id });
          if (!saved.saved) throw new Error('浏览器设置未保存，请重试。');
          id = undefined;
          try { await onSaved(); } finally { onClose(); }
          return;
        }
        setJob({ stage: mode === 'embedded' ? '正在后台验证内置浏览器…' : result.stage || '正在验证连接…', progress: result.progress });
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    } catch (cause) {
      if (!signal.aborted) fail(cause);
    } finally {
      // Discard unused verification results, including late replies after cancellation.
      if (id) await client.action('cancel', { id }).catch(() => {});
      pending.current = null;
      setJob({}); onBusyChange(false);
    }
  };
  const update = (patch: Fields) => { setError(''); setJob({}); setValues(v => ({ ...v, ...patch })); };
  const act = async (action: string, payload: Fields = {}) => {
    setBusy(true); setError(''); onBusyChange(true);
    try {
      const result = await client.action(action, payload);
      if (result.exported) setGuide(true);
      if (result.certificates) setInfo(previous => ({ ...previous, certificates: result.certificates }));
    } catch (cause) { fail(cause); }
    finally { setBusy(false); onBusyChange(false); }
  };
  const choice = ({ id, name, note, icon: Icon }: typeof modes[number]) => (
    <label key={id} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-primary/5">
      <input type="radio" name="browserMode" value={id} checked={mode === id} className="accent-primary"
        onChange={() => update({ mode: id, extraArguments: id === current ? form.values.extraArguments : '' })} />
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0"><span className="font-medium">{name}</span>
        <span className="mt-1 block text-xs leading-5 text-muted-foreground">{note}</span></span>
      {current === id && <span className="ml-auto shrink-0 text-xs text-primary">当前使用</span>}
    </label>);
  const field = ([key, f]: [string, Fields]) => {
    const props = { value: values[key] || '', placeholder: form.configuredFields?.includes(key) ? '已保存，留空保留' : f.examples?.[0],
      className: 'mt-1 w-full rounded-md border bg-background px-3 py-2', maxLength: f.maxLength,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update({ [key]: e.target.value }) };
    return <label key={key} className="block">{f.title}
      {key === 'extraArguments' ? <textarea {...props} rows={3} /> : <input {...props} autoComplete="off" type={f.writeOnly ? 'password' : 'text'} />}
      <span className="block text-xs leading-5 text-muted-foreground">{f.description}</span>
    </label>;
  };
  const download = mode === 'managed' && !info.installed;
  return <div className="flex min-h-0 flex-1 flex-col text-sm">
    <div className="min-h-0 flex-1 overflow-y-auto p-5">
      <fieldset disabled={running || busy} className="min-w-0 space-y-4">
        <legend className="mb-3 font-medium">选择浏览器</legend>
        <div className="grid gap-2">{modes.slice(info.embedded ? 0 : 1, 3).map(choice)}</div>
        {mode === 'extension' && <div className="space-y-3">
          <p>{info.extension ? '已检测到 Playwright 扩展' : '首次使用请安装 Playwright 扩展'}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void window.agentDesktop.shell.openExternal(store).catch(fail)}><ExternalLink />在线安装</Button>
            <Button size="sm" variant="outline" onClick={() => void act('export', { format: 'crx' })}><Download />下载离线扩展</Button>
          </div>
          <details open={guide} onToggle={e => setGuide(e.currentTarget.open)}>
            <summary className="cursor-pointer text-primary">离线安装教程</summary>
            <ol className="mt-2 list-decimal space-y-2 pl-5 leading-6">
              <li>在 Chrome 中打开 <code>chrome://extensions/</code>
                <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText('chrome://extensions/').then(() => setCopied(true)).catch(fail)}><Copy />{copied ? '已复制' : '复制地址'}</Button></li>
              <li>开启右上角的「开发者模式」。</li>
              <li>将下载的 .crx 文件拖到扩展程序管理页。</li>
              <li>如果弹出安装确认，点击「添加扩展程序」。</li>
              <li>返回这里点击「{switching ? '切换到日常 Chrome' : changed ? '保存设置' : '验证连接'}」，在 Chrome 中允许连接。</li>
            </ol>
            <p className="my-2 text-xs leading-5 text-muted-foreground">若无法拖入且允许本地安装，解压备用 ZIP，点击「加载已解压的扩展程序」，选择包含 manifest.json 的文件夹并保留它。组织限制安装时请联系管理员。</p>
            <Button size="sm" variant="outline" onClick={() => void act('export', { format: 'zip' })}><Download />下载备用 ZIP</Button>
          </details>
        </div>}
        {mode === 'managed' && <div className="space-y-2">
          <p>{info.installed ? '独立浏览器已安装' : '首次下载约 ' + Math.ceil((info.total || 0) / 1000000) + ' MB，安装完成后自动验证。'}</p>
          <Button size="sm" variant="outline" onClick={() => void window.agentDesktop.installAppArchive().then(async result => {
            if (result.ok) { await onSaved(); onClose(); } else if (!result.canceled) setError(result.error || '导入失败');
          }).catch(fail)}>导入离线安装包</Button>
        </div>}
        <details open={advanced || mode === 'cdp'} onToggle={e => setAdvanced(e.currentTarget.open)} className="border-t pt-4">
          <summary className="cursor-pointer font-medium">高级设置</summary>
          {mode === 'embedded' && <div className="mt-3 space-y-2 text-xs">
            <p>已手动信任的站点证书</p>
            {!info.certificates?.length && <p className="text-muted-foreground">暂无证书例外</p>}
            {info.certificates?.map(({ origin, fingerprint }: { origin: string; fingerprint: string }) =>
              <div key={origin} className="space-y-1 break-all">
                <p>{origin}</p><p className="font-mono text-muted-foreground">{fingerprint}</p>
                <Button variant="outline" size="sm" onClick={() => void act('untrust', { origin, fingerprint })}>撤销信任</Button>
              </div>)}
          </div>}
          <div className="mt-3 space-y-3">{choice(modes[3])}{Object.entries(properties).filter(([key]) => key !== 'mode').map(field)}</div>
        </details>
      </fieldset>
    </div>
    <footer className="space-y-3 border-t p-4">
      {error && <p role="alert" className="break-words text-destructive">{error}</p>}
      {running && <div role="status" className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" />
        {job.stage} {job.progress != null && job.progress + '%'}</div>}
      {!error && !running && !changed && info.verified && (
        <div role="status" className="flex items-center gap-2 rounded-md bg-green-500/10 p-3 text-green-800 dark:text-green-300">
          <CheckCircle2 className="size-5 shrink-0" />
          <span><strong>验证通过</strong> · {title(mode)}，正在使用</span>
        </div>
      )}
      {job.progress != null && <progress className="w-full accent-primary" max="100" value={job.progress} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy || job.saving} onClick={() => running ? pending.current?.abort() : onClose()}>
          {running ? switching ? '取消切换' : '取消验证' : '关闭'}
        </Button>
        {!running && <Button disabled={busy} onClick={() => void run()}>
          {download ? <Download /> : switching ? <ArrowRightLeft /> : <RefreshCw />}
          {switching ? download ? '下载并切换到独立浏览器' : '切换到' + title(mode)
            : changed ? '保存设置' : download ? '下载并验证' : '验证连接'}
        </Button>}
      </div>
    </footer>
  </div>;
}
