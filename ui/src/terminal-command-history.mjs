import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { redactSessionSource } from './apps/session-source-redaction.mjs';

const maxOutput = 8000;
const maxRecords = 20;
let sequence = 0;
const interactive = /\x1b\[\?(?:\d{1,4};)*(?:47|1047|1049|2004)(?:;\d{1,4})*h/;
const sensitive = /(?<![\w-])(?:[\w-]*(?:token|password|secret|api[-_]?key)\s*(?:=|:|\s)\s*)(?:"([^"]*)"|'([^']*)'|([^\s;&|]+))/gi;

function sanitize(value, secrets = []) {
  if (/-----\s*(?:BEGIN|END) [^\n]*PRIVATE KEY/.test(value)) return '[private key omitted]';
  const plain = stripVTControlCharacters(value.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\|$)/g, ''))
    .replace(/\r\n/g,'\n').replace(/[^\n]*[\b\r][^\n]*/g,'[overwritten line omitted]').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g,'');
  let clean = redactSessionSource(plain).replace(sensitive, match => match.replace(/([=:\s]+)(?:"[^"]*"|'[^']*'|[^\s;&|]+)$/, '$1[REDACTED]'))
    .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[A-Za-z0-9]{20,})/g,'[REDACTED]');
  for (const secret of secrets) if (secret.length >= 6) clean = clean.replaceAll(secret,'[REDACTED]');
  return clean;
}

export function createTerminalCommandHistory(workspace, onStart) {
  const root = fs.realpathSync(workspace);
  const id = randomUUID();
  const prefix = '\x1b]633;Moss;' + id + ';';
  const records = [];
  let current, pending = '', discardingHeader = false, ready = false;
  const startup = [
    "autoload -Uz add-zsh-hook",
    "_moss_encode_arg() { builtin print -rn -- \"$1\" | /usr/bin/base64 | /usr/bin/tr -d '\\r\\n'; }",
    "_moss_command_start() { builtin printf '\\033]633;Moss;" + id + ";S;%s;%s\\007' \"$(_moss_encode_arg \"\${PWD:A}\")\" \"$(_moss_encode_arg \"$1\")\"; }",
    "_moss_command_end() { local _moss_result=$?; builtin printf '\\033]633;Moss;" + id + ";E;%d\\007' \"$_moss_result\"; return $_moss_result; }",
    'add-zsh-hook preexec _moss_command_start',
    'precmd_functions=(_moss_command_end \${precmd_functions:#_moss_command_end})',
  ].join('\n');

  function boundary(payload) {
    if (payload.startsWith('E;')) {
      ready = true;
      if (current) { current.exitCode = Number(payload.slice(2)); current.ended = Date.now(); current.order = ++sequence; current = undefined; }
      return;
    }
    current = undefined;
    const [type, directory, command] = payload.split(';');
    if (type !== 'S' || !directory || !command) return;
    const cwd = Buffer.from(directory,'base64').toString('utf8');
    const relative = path.relative(root,cwd);
    if (!path.isAbsolute(cwd) || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return;
    const raw = Buffer.from(command,'base64').toString('utf8');
    // Agent CLI sessions can emit a transcript without entering the alternate screen.
    if (/(?:^|[;&|])\s*(?:\w+=\S+\s+)*(?:[^\s]*\/)?(?:claude|moss)(?:\.exe)?(?:\s|$)/i.test(raw)) return;
    const secrets = Array.from(raw.matchAll(sensitive), match=>match[1] || match[2] || match[3] || '');
    current = {cwd,command:sanitize(raw,secrets).slice(0,1000),secrets,order:++sequence,output:'',interactive:false,truncated:false};
    records.push(current);
    if (records.length > maxRecords) records.shift();
    onStart?.();
    ready = true;
  }

  function output(chunk) {
    if (!current || current.interactive || !chunk) return;
    if (current.dropUntilNewline) {
      const end = chunk.indexOf('\n');
      if (end < 0) return;
      current.dropUntilNewline = false;
      chunk = chunk.slice(end + 1);
    }
    const combined = current.output + chunk;
    if (interactive.test(combined) || /-----BEGIN [^\n]*PRIVATE KEY/.test(combined)) {
      current.interactive = true;
      current.output = '';
      return;
    }
    if (combined.length <= 2 * maxOutput) { current.output = combined; return; }
    // Drop an entire leading line so a masked assignment is never split in half.
    const newline = combined.indexOf('\n',combined.length - maxOutput);
    current.truncated = true;
    current.dropUntilNewline = newline < 0;
    current.output = newline < 0 ? '' : combined.slice(newline + 1);
  }

  return {
    startup, prefix,
    get ready() { return ready; },
    get records() { return records; },
    input() { if (current) { current.interactive = true; current.output = ''; } },
    data(chunk) {
      let data = pending + chunk;
      pending = '';
      while (data) {
        if (discardingHeader) {
          const end = data.indexOf('\x07');
          if (end < 0) return;
          discardingHeader = false;
          data = data.slice(end+1);
        }
        const at = data.indexOf(prefix);
        if (at < 0) {
          let keep = Math.min(data.length,prefix.length-1);
          while (keep && !data.endsWith(prefix.slice(0,keep))) keep--;
          const plain = data.slice(0,data.length-keep);
          output(plain);
          pending = data.slice(data.length-keep);
          return;
        }
        output(data.slice(0,at));
        const end = data.indexOf('\x07',at+prefix.length);
        if (end < 0) {
          if (data.length - at > 32768) { current = undefined; discardingHeader = true; }
          else pending = data.slice(at);
          return;
        }
        if (end-at <= 32768) boundary(data.slice(at+prefix.length,end));
        else current = undefined;
        data = data.slice(end+1);
      }
    },
  };
}

export function boundTerminalHistory(entries) {
  const records = entries.flatMap(entry => (entry.history?.records || []).map(record => ({history:entry.history, record})));
  if (records.length <= maxRecords) return;
  // Keep running commands when a completed record is available for eviction.
  records.sort((a,b) => Number(!a.record.ended) - Number(!b.record.ended) || a.record.order - b.record.order);
  for (const {history, record} of records.slice(0, records.length - maxRecords)) {
    history.records.splice(history.records.indexOf(record),1);
  }
}

export function terminalSnapshot(entries, {filter = '',limit = 3} = {}) {
  const available = entries.flatMap(entry => (entry.history?.records || []).map(record=>({entry,record})))
    .filter(({entry,record}) => (entry.launch.title + '\n' + record.command).toLowerCase().includes(filter.toLowerCase()))
    .sort((a,b)=>Number(!b.record.ended)-Number(!a.record.ended) || b.record.order - a.record.order)
    .slice(0,maxRecords);
  const selected = available.slice(0,limit);
  const budget = Math.floor(maxOutput / Math.max(1,selected.length));
  const commands = selected.map(({entry,record}) => {
    const text = sanitize(record.output,record.secrets).trimEnd();
    const cut = '[earlier output cut]\n';
    const output = record.interactive ? '[interactive program: output not kept]' :
      record.truncated || text.length > budget ? cut + text.slice(-(budget-cut.length)) : text;
    return {terminal:sanitize(entry.launch.title).slice(0,100),cwd:record.cwd,command:record.command,
      ...(record.ended ? {exitCode:record.exitCode,endedSecondsAgo:Math.round((Date.now()-record.ended)/1000)} : {running:true}),output};
  });
  const sources = [...new Set(selected.map(item=>item.entry))].map(entry=>({entry,history:entry.history}));
  return {text:JSON.stringify({commands,olderCommandsNotShown:available.length-selected.length,
    unreadableTerminals:entries.filter(entry=>!entry.history?.ready).length},null,2),
    hasCommands:commands.length > 0, valid:()=>sources.every(({entry,history})=>entry.history === history && !!entry.pty)};
}
