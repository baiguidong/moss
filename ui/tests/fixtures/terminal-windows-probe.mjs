// Executed inside the real Windows console. Return observations only, never
// the launch environment, local tickets, URLs or full command line.
import fs from 'node:fs';

const apps = [];
for (const command of ['codex', 'claude', 'opencode']) {
  const prefix = 'MOSS_' + command.toUpperCase() + '_';
  const url = process.env[prefix + 'ENDPOINT'];
  if (!url) continue;
  const response = await fetch(url + '/connection', {
    headers: { authorization: 'Bearer ' + process.env[prefix + 'TICKET'] },
    signal: AbortSignal.timeout(5000),
  });
  if (response.ok && (await response.json()).model === 'fixture') apps.push(command);
}
const args = process.argv.slice(2);
const workspace = process.env.TEST_TERMINAL_WORKSPACE;
// PowerShell can expand an 8.3 short name from TEMP. Compare the underlying
// volume and file ID, and prove we can open the probe by its relative name.
const expected = fs.statSync(workspace, { bigint: true });
const actual = fs.statSync('.', { bigint: true });
const sameSpelling = fs.realpathSync(process.cwd()) === fs.realpathSync(workspace);
fs.writeFileSync(process.env.TEST_TERMINAL_RESULT, JSON.stringify({
  input: Boolean(process.stdin.isTTY), output: Boolean(process.stdout.isTTY),
  cwd: expected.dev === actual.dev && expected.ino === actual.ino && fs.existsSync("probe ' $.mjs"),
  sameSpelling,
  node: process.execPath === process.env.MOSS_NODE_PATH,
  directory: args[0] === '--trust-directory' && args[1] === workspace,
  resumed: args[2] === '--resume' && args[3] === process.env.TEST_TERMINAL_TRANSCRIPT,
  scrollback: args.includes('--no-alt-screen'), bypass: args.includes('--yolo'), apps,
}));
