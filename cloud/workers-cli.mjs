import http from 'node:http';
import fs from 'node:fs';
const [command = 'list', arg, max, mode] = process.argv.slice(2);
let method, data;
if (command === 'list') method = 'GET';
else if (command === 'add') {
  method = 'POST';
  data = JSON.parse(fs.readFileSync(arg === '-' ? 0 : arg, 'utf8'));
  data.capacity = Number(max ?? 20);
} else if (command === 'set' && ['accept', 'drain'].includes(mode)) {
  method = 'PATCH';
  data = { id: arg, capacity: Number(max), accepting: mode === 'accept' };
} else
  throw new Error(
    'Usage: workers-cli.mjs list | add <pair.json or -> <capacity> | set <id> <capacity> accept|drain'
  );
const req = http.request(
  {
    method,
    path: '/workers',
    socketPath: (process.env.MOSS_CLOUD_STATE || '/state') + '/admin.sock',
    headers: { 'content-type': 'application/json' }
  },
  async (res) => {
    for await (const chunk of res) process.stdout.write(chunk);
    process.stdout.write('\n');
    if (res.statusCode >= 300) process.exitCode = 1;
  }
);
req.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
req.end(data && JSON.stringify(data));
