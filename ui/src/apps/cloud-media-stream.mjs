import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { pipeline } from 'node:stream/promises'

function rangeFor(value, size) {
  if (!value) return [0, size - 1]
  const m = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!m || (!m[1] && !m[2])) return
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1
  if (start <= end) return [start, end]
}

// The loopback capability exposes only one immutable file. Never forward client headers.
export async function cloudMediaStream(host, context, binding, file) {
  const secret = '/' + randomBytes(32).toString('hex')
  const etag = '"' + file.revision + '"'
  const pending = new Set()
  let lastUsed = Date.now(), closed = false, address
  const server = createServer(async (req, res) => {
    if (closed || req.headers.host !== address || req.url !== secret || !['HEAD','GET'].includes(req.method)) {
      return res.writeHead(404).end()
    }
    const controller = new AbortController()
    pending.add(controller)
    res.once('close', () => controller.abort())
    let upstream
    try {
      await host.allowed(context, 'cloud-storage:read')
      await host.connection(binding)
      const range = rangeFor(req.headers.range, file.size)
      if (!range) return res.writeHead(416, { 'Content-Range': 'bytes */' + file.size }).end()
      const [start,end] = range
      const part = 'bytes ' + start + '-' + end + '/' + file.size
      const headers = {
        'Access-Control-Allow-Origin':'*', 'Accept-Ranges':'bytes', 'Cache-Control':'no-store',
        'Content-Length':end-start+1, 'Content-Type':'application/octet-stream',
        'X-Content-Type-Options':'nosniff', ...(req.headers.range && {'Content-Range':part})
      }
      const status = req.headers.range ? 206 : 200
      if (req.method === 'HEAD') return res.writeHead(status,headers).end()
      if (pending.size > 6) return res.writeHead(429).end()
      const timeout = setTimeout(() => controller.abort(), 30000)
      try {
        upstream = await host.request(binding, '/files/' + encodeURIComponent(file.id) + '/content', {
          headers:{ 'if-match':etag, range:'bytes=' + start + '-' + end, 'accept-encoding':'identity' }
        },controller.signal,true)
      } finally { clearTimeout(timeout) }
      if (closed || upstream.status !== 206 || upstream.headers.get('etag') !== etag ||
          upstream.headers.get('content-range') !== part || Number(upstream.headers.get('content-length')) !== end-start+1) {
        return res.writeHead(412).end()
      }
      res.writeHead(status,headers)
      await pipeline(upstream.body,res,{signal:controller.signal})
    } catch (err) {
      if (res.headersSent) res.destroy()
      else res.writeHead(err.status === 412 ? 412 : 502).end()
    } finally {
      pending.delete(controller)
      lastUsed = Date.now()
      await upstream?.body?.cancel().catch(()=>{})
    }
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  server.unref()
  address = '127.0.0.1:' + server.address().port
  return {
    url:'http://' + address + secret,
    context,
    expired:()=>!pending.size && Date.now()-lastUsed > 30*60000,
    close() {
      closed = true
      for (const controller of pending) controller.abort()
      server.close()
      server.closeAllConnections()
    }
  }
}
