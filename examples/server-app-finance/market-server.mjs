// Serve pre-signed demo metadata. This process never has a signing key.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
const catalog = readFileSync(new URL('./market.json', import.meta.url))
const signature = readFileSync(new URL('./market.sig', import.meta.url), 'utf8').trim()
createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== '/server-apps.json') return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': 'application/json', 'x-moss-signature': signature })
  res.end(catalog)
}).listen(Number(process.env.PORT || 43244), process.env.HOST || '127.0.0.1')
