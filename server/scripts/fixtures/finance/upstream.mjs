// Run only in the private demo network. All expense records are synthetic.
import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (value) => createHash('sha256').update(value).digest()
const enterpriseKey = process.env.FINANCE_DEMO_KEY
if (!enterpriseKey) throw new Error('FINANCE_DEMO_KEY is required')
createServer((req, res) => {
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  if (req.url !== '/me/expense' || req.method !== 'GET') return res.writeHead(404).end()
  if (!timingSafeEqual(digest(req.headers.authorization || ''), digest('Bearer ' + enterpriseKey)))
    return res.writeHead(401).end()
  const employee = req.headers['x-moss-user']
  const org = req.headers['x-moss-org']
  if (typeof employee !== 'string' || typeof org !== 'string' || !employee || !org) return res.writeHead(403).end()
  const owner = digest(JSON.stringify([org, employee]))
    .toString('hex')
    .slice(0, 10)
  res.end(
    JSON.stringify({
      expenseId: 'DEMO-' + owner,
      amount: 128,
      currency: 'CNY',
      status: '已审核，待打款',
      synthetic: true,
    }),
  )
}).listen(Number(process.env.PORT || 43243), process.env.HOST || '127.0.0.1')
