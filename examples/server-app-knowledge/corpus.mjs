// Deterministic private retrieval backend for the isolated 181 acceptance tenant.
import { createServer } from 'node:http'
const chunks = ['a', 'b'].map(id => ({
  id: 'chunk-' + id, document_id: 'document-' + id, dataset_id: 'dataset-' + id,
  content: id === 'a' ? '制度 A：差旅报销在五个工作日内提交。' : '制度 B：采购申请需要填写项目编号。',
}))
const key = process.env.KNOWLEDGE_API_KEY
if (!key) throw Error('KNOWLEDGE_API_KEY required')
createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json')
  if (req.headers.authorization !== 'Bearer ' + key || !req.headers['x-request-id']) return res.writeHead(403).end()
  const url = new URL(req.url, 'http://localhost')
  let result
  if (req.method === 'POST' && url.pathname === '/api/v1/retrieval') {
    const buffers = []
    for await (const buffer of req) buffers.push(buffer)
    let body
    try { body = JSON.parse(Buffer.concat(buffers).toString()) } catch { return res.writeHead(400).end() }
    if (!Array.isArray(body.dataset_ids) || !body.dataset_ids.length || typeof body.question !== 'string') return res.writeHead(400).end()
    result = chunks.filter(c => body.dataset_ids.includes(c.dataset_id) && c.content.includes(body.question))
  } else if (req.method === 'GET') {
    result = chunks.filter(c => url.pathname === '/api/v1/datasets/' + c.dataset_id + '/documents/' + c.document_id + '/chunks' && url.searchParams.get('id') === c.id)
  } else return res.writeHead(404).end()
  res.end(JSON.stringify({ code: 0, data: { chunks: result } }))
}).listen(43247,'0.0.0.0')
