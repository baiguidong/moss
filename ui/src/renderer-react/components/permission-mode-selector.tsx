import * as React from 'react';
import { Check, ChevronDown, ShieldCheck } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { ResourceTooltip } from './resource-tooltip';
import { SessionDialog } from './session-dialog';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { PermissionMode } from '../types';

export const PERMISSION_MODE_OPTIONS: Array<{
  id: PermissionMode;
  label: string;
  description: string;
}> = [
  { id: 'plan', label: '计划模式', description: '只分析和规划，不执行修改。' },
  { id: 'acceptEdits', label: '自动接受编辑', description: '自动允许文件编辑，其他敏感操作仍确认。' },
  { id: 'default', label: '默认询问', description: '按项目规则执行，需要时向你确认。' },
  { id: 'dontAsk', label: '禁止询问', description: '不能自动允许的操作直接拒绝。' },
  { id: 'bypassPermissions', label: '完全放行', description: '跳过常规权限确认，风险最高。' },
];

export function getPermissionModeLabel(mode: PermissionMode): string {
  return PERMISSION_MODE_OPTIONS.find((option) => option.id === mode)?.label ?? '默认询问';
}

export function PermissionModeSelector({
  value,
  onChange,
  disabled = false,
  compact = true,
  centered = false,
}: {
  value: PermissionMode;
  onChange: (mode: PermissionMode) => void | Promise<boolean | void>;
  disabled?: boolean;
  compact?: boolean;
  centered?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirmBypass, setConfirmBypass] = useState(false);
  const confirmation = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  // A mode changed elsewhere or a running task invalidates this confirmation.
  useEffect(() => setConfirmBypass(false), [value, disabled]);
  useEffect(() => {
    const dialog = confirmation.current;
    if (!dialog) return;
    if (confirmBypass && !disabled) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) dialog.close();
  }, [confirmBypass, disabled]);
  useEffect(() => {
    if (!confirmBypass) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !confirmation.current?.open
        || Array.from(document.querySelectorAll('dialog:modal')).at(-1) !== confirmation.current) return;
      // Radix menus listen at document level too; only dismiss the top dialog.
      event.preventDefault();
      event.stopPropagation();
      setConfirmBypass(false);
    };
    window.addEventListener('keydown', cancel, true);
    return () => window.removeEventListener('keydown', cancel, true);
  }, [confirmBypass]);
  const selectMode = (rawMode: string) => {
    const mode = rawMode as PermissionMode;
    if (mode === value) return;
    if (mode === 'bypassPermissions') {
      setConfirmBypass(true);
      return;
    }
    void onChange(mode);
  };

  const currentOption = PERMISSION_MODE_OPTIONS.find(option => option.id === value);
  const hoverTitle = `权限模式 · ${getPermissionModeLabel(value)}`;
  return (
    <>
    {centered ? <>
      <ResourceTooltip title={hoverTitle} details={[currentOption?.description]}>
        <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog"
          aria-label={`权限模式：${getPermissionModeLabel(value)}`}
          className="composer-picker-trigger session-permission">
          <ShieldCheck className="size-3.5 shrink-0" /><span className="composer-control-label truncate">{getPermissionModeLabel(value)}</span>
        </button>
      </ResourceTooltip>
      {open && <SessionDialog title="权限模式" onClose={() => setOpen(false)}>
        <div className="p-2">{PERMISSION_MODE_OPTIONS.map(option =>
          <button key={option.id} type="button" disabled={disabled} aria-pressed={value === option.id}
            className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-muted"
            onClick={() => { setOpen(false); selectMode(option.id); }}>
            <span><span className="block text-sm">{option.label}</span><span className="text-xs text-muted-foreground">{option.description}</span></span>
            {value === option.id && <Check className="size-4 shrink-0 text-primary" />}
          </button>)}</div>
      </SessionDialog>}
    </> : <DropdownMenu>
      <ResourceTooltip title={hoverTitle} details={[currentOption?.description]}>
        <DropdownMenuTrigger asChild disabled={disabled}>
          <button
            type="button"
            className={cn(
              'composer-picker-trigger composer-control inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border/70 bg-muted/35 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50',
              compact ? 'px-2.5 py-1.5' : 'h-9 px-3',
            )}
            aria-label={`权限模式：${getPermissionModeLabel(value)}`}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="composer-control-label">{getPermissionModeLabel(value)}</span>
            <ChevronDown className="composer-control-detail h-3 w-3 shrink-0 opacity-60" />
          </button>
        </DropdownMenuTrigger>
      </ResourceTooltip>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>权限模式</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={value} onValueChange={selectMode}>
          {PERMISSION_MODE_OPTIONS.map((option) => (
            <DropdownMenuRadioItem key={option.id} value={option.id} className="items-start py-2">
              <span className="grid gap-0.5 pr-2">
                <span className="text-sm">{option.label}</span>
                <span className="whitespace-normal text-xs leading-4 text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>}
    <dialog ref={confirmation} aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={() => setConfirmBypass(false)} onClose={() => setConfirmBypass(false)}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-border bg-card p-6 text-foreground shadow-2xl backdrop:bg-black/45">
      <h2 id={titleId} className="text-base font-semibold">启用完全放行？</h2>
      <p id={descriptionId} className="mt-3 text-sm leading-6 text-muted-foreground">完全放行会跳过常规权限确认，Agent 可直接修改文件并执行命令。确定启用吗？</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" autoFocus className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted"
          onClick={() => setConfirmBypass(false)}>取消</button>
        <button type="button" disabled={disabled} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          onClick={() => { setConfirmBypass(false); void onChange('bypassPermissions'); }}>确定启用</button>
      </div>
    </dialog>
    </>
  );
}
