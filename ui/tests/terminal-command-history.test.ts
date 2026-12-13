import { expect, test } from 'bun:test';
import { realpathSync } from 'node:fs';
import { boundTerminalHistory, createTerminalCommandHistory, terminalSnapshot } from '../src/terminal-command-history.mjs';

test('shell boundaries survive split packets and omit interactive or sensitive output', () => {
  const cwd = realpathSync(process.cwd());
  const history = createTerminalCommandHistory(cwd);
  const entry = {history,pty:{},launch:{title:'终端'}};
  const start = (command:string,dir=cwd) => {
    const marker = history.prefix+'S;'+Buffer.from(dir).toString('base64')+';'+Buffer.from(command).toString('base64')+'\x07';
    for (const char of marker) history.data(char);
  };
  const end = (code=0) => history.data(history.prefix+'E;'+code+'\x07');
  history.data('before prompt'); start('build --token verySecretMarker');
  history.data('Bearer verySecretMarker\nverySecretMarker\nfailed\n'); end(2);
  start('vim'); history.data('\x1b[?104');history.data('9hSENSITIVE_TUI');end();
  start('read reply');history.input();history.data('SENSITIVE_STDIN');end();
  start('outside','/');history.data('OUTSIDE_CONTENT');end();
  start('claude --print task');history.data('AGENT_CONTEXT');end();
  start('long build');history.data('currently running\n');
  const snapshot = terminalSnapshot([entry],{limit:10});
  const result = JSON.parse(snapshot.text);
  expect(result.commands.map(r=>r.command)).toEqual(['long build','read reply','vim','build --token [REDACTED]']);
  expect(result.commands.at(-1).exitCode).toBe(2);
  expect(snapshot.text).not.toMatch(/verySecretMarker|SENSITIVE_|OUTSIDE_CONTENT|AGENT_CONTEXT|before prompt/);
  history.data('later\n');
  expect(snapshot.text).not.toContain('later');
  expect(snapshot.valid()).toBe(true);
  entry.pty=null;
  expect(snapshot.valid()).toBe(false);
});

test('bounded history and aggregate output with unsupported terminals', () => {
  const cwd = realpathSync(process.cwd()), history = createTerminalCommandHistory(cwd);
  for (let i=0;i<25;i++) {
    history.data(history.prefix+'S;'+Buffer.from(cwd).toString('base64')+';'+Buffer.from('run '+i).toString('base64')+'\x07');
    history.data('output\n'.repeat(1800));history.data(history.prefix+'E;0\x07');
  }
  const entries=[{history,pty:{},launch:{title:'local'}},{history:null,pty:{},launch:{title:'bash'}}];
  expect(history.records.length).toBe(20);
  const second = createTerminalCommandHistory(cwd);
  second.data(second.prefix+'S;'+Buffer.from(cwd).toString('base64')+';'+Buffer.from('other terminal').toString('base64')+'\x07');
  boundTerminalHistory([...entries,{history:second}]);
  expect(history.records).toHaveLength(19);
  expect(history.records[0].command).toBe('run 6');
  const result=JSON.parse(terminalSnapshot(entries).text);
  expect(result.commands).toHaveLength(3);
  expect(result.commands.reduce((n,r)=>n+r.output.length,0)).toBeLessThanOrEqual(8000);
  expect(result.unreadableTerminals).toBe(1);
  expect(JSON.parse(terminalSnapshot(entries,{filter:'unmatched'}).text).commands).toEqual([]);
});
