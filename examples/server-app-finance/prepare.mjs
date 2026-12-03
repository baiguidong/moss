import { appendFileSync, mkdirSync, readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { randomBytes, generateKeyPairSync, createPrivateKey, createPublicKey, sign } from 'node:crypto'
const target = resolve(process.argv[2])
mkdirSync(target, { recursive: true, mode: 0o700 })
mkdirSync(join(target, 'state'), { recursive: true, mode: 0o700 })
for (const name of ['market.json', 'market-server.mjs', 'upstream.mjs', 'compose.yaml'])
  copyFileSync(new URL('./' + name, import.meta.url), join(target, name))
if (!existsSync(join(target, 'demo-accounts.json'))) {
  const random = () => randomBytes(24).toString('hex')
  const secrets = { admin: random(), a: random(), b: random(), enterpriseKey: random() }
  writeFileSync(join(target, 'demo-accounts.json'), JSON.stringify(secrets), { mode: 0o600, flag: 'wx' })
  writeFileSync(
    join(target, '.env'),
    'GATEWAY_SECRET=' + random() + '\nFINANCE_DEMO_KEY=' + secrets.enterpriseKey + '\n',
    { mode: 0o600, flag: 'wx' },
  )
  writeFileSync(
    join(target, 'state/server.json'),
    JSON.stringify({
      server: { host: '0.0.0.0', port: 43241 },
      bootstrapAdmin: { username: 'demo-admin', password: secrets.admin },
    }),
    { mode: 0o600, flag: 'wx' },
  )
}
copyFileSync(new URL('../server-app-knowledge/corpus.mjs', import.meta.url), join(target, 'corpus.mjs'))
const policy = join(target, 'knowledge-policy')
mkdirSync(policy, { recursive: true, mode: 0o700 })
if (!existsSync(join(policy, 'grants.json'))) writeFileSync(join(policy, 'grants.json'), '[]', { flag: 'wx', mode: 0o600 })
const envFile = join(target, '.env')
const accountsFile = join(target, 'demo-accounts.json')
const accounts = JSON.parse(readFileSync(accountsFile, 'utf8'))
if (!accounts.knowledgeKey) {
  accounts.knowledgeKey = randomBytes(32).toString('hex')
  writeFileSync(accountsFile, JSON.stringify(accounts), { mode: 0o600 })
}
const envText = readFileSync(envFile, 'utf8')
if (!/^KNOWLEDGE_GATEWAY_TOKEN=/m.test(envText)) appendFileSync(envFile, 'KNOWLEDGE_GATEWAY_TOKEN=' + randomBytes(32).toString('hex') + '\n')
if (!/^KNOWLEDGE_API_KEY=/m.test(envText)) appendFileSync(envFile, 'KNOWLEDGE_API_KEY=' + accounts.knowledgeKey + '\n')
// The signing key stays on the publisher machine, outside the deployed files.
const signingFile = join(target, 'publisher-private.pem')
if (!existsSync(signingFile)) {
  const { privateKey } = generateKeyPairSync('ed25519')
  writeFileSync(signingFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 })
}
const signingKey = createPrivateKey(readFileSync(signingFile))
const publicKey = createPublicKey(signingKey).export({ type: 'spki', format: 'pem' }).toString()
const trustFile = join(target, 'market.pub')
const trusted = existsSync(trustFile) ? readFileSync(trustFile, 'utf8') : ''
if (!trusted.includes(publicKey)) writeFileSync(trustFile, trusted.trimEnd() + (trusted ? '\n' : '') + publicKey)
writeFileSync(
  join(target, 'market.sig'),
  sign(null, readFileSync(join(target, 'market.json')), signingKey).toString('base64'),
)
