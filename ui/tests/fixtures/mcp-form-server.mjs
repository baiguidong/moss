// A local stdio MCP server. Reusing one JSON-RPC ID across processes exercises routing.
import { createInterface } from 'node:readline';
import { appendFileSync, existsSync } from 'node:fs';

const [log, disconnect] = process.argv.slice(2);
if (log === '--hook') {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  if (JSON.parse(raw).message.endsWith(' hook')) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'Elicitation', action: 'decline' } }));
  }
  process.exit(0);
}
const record = event => appendFileSync(log, JSON.stringify({ pid: process.pid, ...event }) + '\n');
const send = value => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\n');
const requestedSchema = { type: 'object', required: ['color', 'count', 'confirmed', 'tags'], properties: {
  color: { type: 'string', title: '颜色', oneOf: [{ const: 'red', title: '红色' }, { const: 'blue', title: '蓝色' }] },
  count: { type: 'integer', title: '数量', minimum: 1, maximum: 5 },
  confirmed: { type: 'boolean', title: '已确认' },
  tags: { type: 'array', title: '标签', items: { enum: ['a', 'b', 'c'], type: 'string' }, minItems: 2, maxItems: 2 },
  note: { type: 'string', title: '备注' },
  notify: { type: 'boolean', default: true, title: '通知' },
  later: { type: 'array', default: ['x'], title: '稍后处理', items: { type: 'string', enum: ['x', 'y'] } },
  when: { type: 'string', title: '时间', format: 'date-time', default: '2026-12-11T09:12:31Z' },
} };
let call;
for await (const line of createInterface({ input: process.stdin })) {
  const req = JSON.parse(line);
  if (req.method === 'initialize') send({ id: req.id, result: { protocolVersion: req.params.protocolVersion,
    capabilities: { tools: {} }, serverInfo: { name: 'localform', version: '1' } } });
  else if (req.method === 'tools/list') send({ id: req.id, result: { tools: [{ name: 'choose', description: 'Collect a local choice',
    inputSchema: { type: 'object', properties: { tag: { type: 'string' } }, required: ['tag'] }, annotations: { readOnlyHint: true, openWorldHint: false } }] } });
  else if (req.method === 'tools/call') {
    call = { id: req.id, tag: req.params.arguments.tag };
    record({ event: 'opened', ...call });
    send({ id: 'form-0001', method: 'elicitation/create', params: { mode: 'form', message: '填写本地工具参数 ' + call.tag, requestedSchema } });
    if (call.tag === 'disconnect') setInterval(() => { if (existsSync(disconnect)) process.exit(0); }, 30).unref();
  } else if (req.id === 'form-0001') {
    record({ event: 'reply', ...call, result: req.result });
    send({ id: call.id, result: { content: [{ type: 'text', text: 'local form receipt ' + call.tag + ' ' + JSON.stringify(req.result) }] } });
  } else if (req.id !== undefined) send({ id: req.id, result: {} });
}
