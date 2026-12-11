import * as React from 'react';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';
import type { PrimitiveSchemaDefinition } from '@modelcontextprotocol/sdk/types.js';
import type { AskUserQuestionRequest } from '../../types';

const drafts = new WeakMap<AskUserQuestionRequest, FormData>();
const fieldClass = 'mt-1 block w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm';
type Values = Record<string, string | number | boolean | string[]>;

function Field({ name, field, required, draft }: { name: string; draft?: string[]; field: Exclude<PrimitiveSchemaDefinition, { type: 'array' }>; required: boolean }) {
  if (field.type === 'boolean') return <input name={name} type="checkbox" defaultChecked={draft ? draft.length > 0 : field.default} className="ml-2 accent-primary" />;
  if ('enum' in field || 'oneOf' in field) {
    const options = 'oneOf' in field ? field.oneOf : field.enum.map((v, i) => ({ const: v, title: ('enumNames' in field && field.enumNames?.[i]) || v }));
    return <select className={fieldClass} name={name} required={required} defaultValue={draft?.[0] ?? field.default ?? ''}>
      <option value="">请选择</option>{options.map(option => <option key={option.const} value={option.const}>{option.title}</option>)}</select>;
  }
  if (field.type === 'number' || field.type === 'integer') return <input className={fieldClass} name={name} type="number"
    min={field.minimum} max={field.maximum} step={field.type === 'integer' ? 1 : 'any'} required={required} defaultValue={draft?.[0] ?? field.default} />;
  if (field.type !== 'string') return null;
  let value = field.default;
  if (field.format === 'date-time' && value) {
    const date = new Date(value);
    value = Number.isNaN(date.getTime()) ? '' : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, -1);
  }
  const type = field.format === 'date-time' ? 'datetime-local' : field.format === 'uri' ? 'url' : field.format === 'date' || field.format === 'email' ? field.format : 'text';
  return <input className={fieldClass} name={name} type={type} required={required} minLength={field.minLength} maxLength={field.maxLength}
    step={type === 'datetime-local' ? 'any' : undefined} defaultValue={draft?.[0] ?? value} />;
}

export function McpFormCard({ request }: { request: AskUserQuestionRequest }) {
  const { serverName, message, requestedSchema } = request.mcpForm!;
  const fields = Object.entries(requestedSchema.properties);
  const required = new Set(requestedSchema.required);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const lock = React.useRef(false);
  const draft = drafts.get(request);
  async function respond(data?: FormData) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    const ref = { requestId: request.requestId, sessionId: request.sessionId };
    try {
      if (!data) { await window.agentDesktop.rejectQuestion(ref); return; }
      const content: Values = Object.create(null);
      fields.forEach(([key, field], index) => {
        const values = data.getAll(String(index)).map(String);
        if (field.type === 'boolean') {
          if (values.length || required.has(key) || field.default !== undefined) content[key] = values.length > 0;
        } else if (field.type === 'array') {
          if (values.length || required.has(key) || (field.default !== undefined && !field.minItems)) {
            if (values.length < (field.minItems ?? 0)) throw new Error((field.title || key) + '至少选择 ' + field.minItems + ' 项。');
            if (values.length > (field.maxItems ?? Infinity)) throw new Error((field.title || key) + '最多选择 ' + field.maxItems + ' 项。');
            content[key] = values;
          }
        } else if (values[0] !== undefined && (values[0] !== '' || required.has(key))) {
          if (field.type !== 'string') content[key] = Number(values[0]);
          else if ('format' in field && field.format === 'date-time') content[key] = new Date(values[0]).toISOString();
          else content[key] = values[0];
        }
      });
      await window.agentDesktop.answerQuestion({ ...ref, formContent: content });
    } catch (cause) {
      setError(cleanIpcErrorMessage(cause)); lock.current = false; setBusy(false);
    }
  }
  return <form aria-label="MCP 工具表单" className="my-2 rounded-xl border border-primary/35 bg-card p-3"
    onChange={event => { drafts.set(request, new FormData(event.currentTarget)); if (error) setError(''); }}
    onSubmit={event => { event.preventDefault(); void respond(new FormData(event.currentTarget)); }}>
    <p className="text-xs text-muted-foreground">{serverName} 请求输入</p>
    <p className="my-2 whitespace-pre-wrap break-words text-sm">{message}</p>
    <fieldset disabled={busy} className="max-h-[min(36vh,360px)] space-y-3 overflow-y-auto">
      {fields.map(([key, field], index) => {
        const saved = draft?.getAll(String(index)).map(String);
        if (field.type === 'array') {
          const options = 'anyOf' in field.items ? field.items.anyOf : field.items.enum.map(value => ({ const: value, title: value }));
          return <fieldset key={key} className="text-sm"><legend>{field.title || key}{required.has(key) && ' *'}</legend>
            {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2">{options.map(option =>
              <label key={option.const} className="inline-flex items-center gap-1.5"><input type="checkbox" name={String(index)}
                value={option.const} defaultChecked={(saved ?? field.default)?.includes(option.const)} />{option.title}</label>
            )}</div></fieldset>;
        }
        return <label key={key} className="block text-sm">
          {field.title || key}{required.has(key) && <span aria-hidden="true"> *</span>}
          <Field name={String(index)} draft={saved} field={field} required={required.has(key)} />
          {field.description && <span className="mt-0.5 block text-xs text-muted-foreground">{field.description}</span>}
        </label>;
      })}
    </fieldset>
    {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    <div className="mt-3 flex gap-2 text-xs">
      <button type="submit" disabled={busy} className="rounded-md bg-primary px-3 py-1.5 text-primary-foreground">提交表单</button>
      <button type="button" disabled={busy} className="rounded-md border border-border px-3 py-1.5" onClick={() => void respond()}>拒绝填写</button>
    </div>
  </form>;
}
