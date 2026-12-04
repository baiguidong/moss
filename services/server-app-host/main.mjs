// Only this private infrastructure service controls Docker. Packages run as uid 1000 in a stock Node image.
import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, writeFile, rename, mkdtemp, rm, chown, chmod } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { unzipSync } from 'fflate'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Docker } from '../../cloud/docker.mjs'

const copy = promisify(execFile)
const docker = new Docker()
const root = process.env.MOSS_APP_STATE
const owner = process.env.MOSS_APP_PROJECT
const image = process.env.MOSS_APP_NODE_IMAGE
const gateway = process.env.MOSS_APP_GATEWAY_CONTAINER
const control = process.env.MOSS_SERVER_APP_CONTROL_URL
const secret = process.env.MOSS_SERVER_APP_GATEWAY_SECRET
if (!root?.startsWith('/') || !owner || !image || !gateway || !control || !secret || secret.length < 32)
  throw Error('Missing app host configuration')
const label = 'com.moss.server-app.owner'
const owned = { [label]: owner }
const filters = '?filters=' + encodeURIComponent(JSON.stringify({ label: [label + '=' + owner] }))
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const headers = { authorization: 'Bearer ' + secret, 'content-type': 'application/json' }
let pulling
async function baseImage() {
  try {
    return (await docker.image(image)).Id
  } catch (e) {
    if (e.status !== 404) throw e
  }
  pulling ??= (async () => {
    const stream = await docker.request(
      'POST',
      '/images/create?fromImage=' + encodeURIComponent(image),
      undefined,
      { stream: true },
    )
    for await (const _ of stream) {
      /* drain engine progress */
    }
    return (await docker.image(image)).Id
  })().finally(() => {
    pulling = undefined
  })
  return pulling
}
async function stage(artifact) {
  const { size, sha256, url } = artifact
  if (
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > 10 * 1024 * 1024 ||
    new URL(url).protocol !== 'https:'
  )
    throw Error('Invalid Node package')
  const dir = path.join(root, 'packages', sha256)
  try {
    await readFile(path.join(dir, 'server.mjs'))
    return dir
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60000) })
  if (!r.ok) throw Error('Package download HTTP ' + r.status)
  const parts = []
  let length = 0
  for await (const chunk of r.body) {
    if ((length += chunk.length) > size) throw Error('Package size mismatch')
    parts.push(chunk)
  }
  const bytes = Buffer.concat(parts)
  if (length !== size || digest(bytes) !== sha256) throw Error('Package SHA-256 mismatch')
  let entries = 0
  const files = unzipSync(bytes, {
    filter(entry) {
      if (++entries !== 1 || entry.name !== 'server.mjs' || entry.originalSize > 8 * 1024 * 1024)
        throw Error('Invalid Node package contents')
      return true
    },
  })
  if (!files['server.mjs']?.length) throw Error('Missing Node entry')
  await mkdir(path.dirname(dir), { recursive: true })
  const temp = await mkdtemp(dir + '-')
  try {
    await writeFile(path.join(temp, 'server.mjs'), files['server.mjs'], { mode: 0o444 })
    // The package root must be traversable by the workload uid.
    await chmod(temp, 0o755)
    await rename(temp, dir)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
  return dir
}

async function ready(name) {
  for (let i = 0; i < 25; i++) {
    const { State } = await docker.inspect(name)
    if (State.Health?.Status === 'healthy') return
    if (!State.Running || State.Health?.Status === 'unhealthy') break
    await sleep(500)
  }
  throw Error('App container did not pass /healthz')
}

async function ensure(app, existing, preparing) {
  const { id, artifact } = app
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid installation id')
  const name = 'moss-app-' + id
  const network = 'moss-app-net-' + id
  const net = await docker.network(network, { ...owned, 'com.moss.installation': id })
  if (net.Labels?.[label] !== owner) throw Error('Network ownership mismatch')
  await docker.connect(network, gateway)
  const data = path.join(root, 'data', id)
  const backupRoot = path.join(root, 'backups', id)
  const journal = path.join(backupRoot, 'switch.json')
  let pending
  try {
    pending = JSON.parse(await readFile(journal, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  // An interrupted or rejected publication still points at the old digest in the control plane.
  if (pending && !preparing && artifact.sha256 !== pending.to) {
    if (existing) {
      if (existing.State === 'running') await docker.stop(existing.Id)
      await docker.removeOwnedContainer(existing.Id, owned)
      existing = undefined
    }
    const restored = await mkdtemp(path.join(backupRoot, 'restore-'))
    await copy('cp', ['-aT', pending.backup, restored])
    const displaced = await mkdtemp(path.join(backupRoot, 'rejected-'))
    try {
      await rename(data, displaced)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    await rename(restored, data)
    await rm(journal)
    pending = undefined
  }
  if (existing?.Labels['com.moss.package'] === artifact.sha256) {
    if (existing.State !== 'running') await docker.start(existing.Id)
    await ready(existing.Id)
    if (pending && !preparing) await rm(journal)
    return
  }
  const dir = await stage(artifact)
  const imageId = await baseImage()
  await mkdir(data, { recursive: true, mode: 0o700 })
  await chown(data, 1000, 1000)
  if (existing) {
    if (existing.State === 'running') await docker.stop(existing.Id)
    try {
      await mkdir(backupRoot, { recursive: true, mode: 0o700 })
      const backup = await mkdtemp(path.join(backupRoot, existing.Labels['com.moss.package'] + '-'))
      await copy('cp', ['-aT', '--reflink=auto', data, backup])
      await writeFile(journal + '.tmp', JSON.stringify({ backup, to: artifact.sha256 }), { mode: 0o600 })
      await rename(journal + '.tmp', journal)
    } catch (error) {
      await docker.start(existing.Id)
      throw error
    }
    await docker.removeOwnedContainer(existing.Id, owned)
  }
  const labels = { ...owned, 'com.moss.installation': id, 'com.moss.package': artifact.sha256 }
  const { Id } = await docker.create(name, {
    Image: imageId,
    User: '1000:1000',
    WorkingDir: '/app',
    Entrypoint: ['node'],
    Cmd: ['/app/server.mjs'],
    Env: ['PORT=8080', 'MOSS_APP_DATA=/data', 'NODE_ENV=production'],
    Labels: labels,
    Healthcheck: {
      Test: [
        'CMD',
        'node',
        '-e',
        "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))",
      ],
      Interval: 2000000000,
      Timeout: 2000000000,
      Retries: 3,
    },
    HostConfig: {
      NetworkMode: network,
      Binds: [dir + ':/app:ro', data + ':/data:rw'],
      ReadonlyRootfs: true,
      CapDrop: ['ALL'],
      SecurityOpt: ['no-new-privileges'],
      Tmpfs: { '/tmp': 'rw,noexec,nosuid,size=32m' },
      Memory: 256 * 1024 * 1024,
      NanoCpus: 1000000000,
      PidsLimit: 128,
      Init: true,
      RestartPolicy: { Name: 'unless-stopped' },
      LogConfig: { Type: 'json-file', Config: { 'max-size': '5m', 'max-file': '2' } },
    },
    NetworkingConfig: {
      EndpointsConfig: {
        [network]: { Aliases: ['app-' + id.replaceAll('-', '') + '-' + artifact.sha256.slice(0, 16)] },
      },
    },
  })
  await docker.start(Id)
  await ready(Id)
}

async function converge(target) {
  const reply = await fetch(new URL('/internal/server-apps/runtime-plan', control), {
    method: 'POST',
    headers,
    body: '{}',
    signal: AbortSignal.timeout(10000),
  })
  if (!reply.ok) throw Error('Control plane unavailable: ' + reply.status)
  const { apps } = await reply.json()
  if (target) {
    const app = apps.find((row) => row.id === target.id)
    if (!app?.pending || app.revision !== target.revision) throw Error('Prepared release has changed')
    app.artifact = app.pending
  }
  if (!Array.isArray(apps)) throw Error('Invalid desired state')
  const desired = new Set(apps.map((app) => app.id))
  const containers = await docker.request('GET', '/containers/json' + filters + '&all=1')
  const installed = new Map(containers.map((c) => [c.Labels['com.moss.installation'], c]))
  const failed = new Map()
  for (const app of apps) {
    try {
      await ensure(app, installed.get(app.id), target?.id === app.id)
    } catch (err) {
      failed.set(app.id, err.message)
      console.error('App reconciliation failed', app.id, err.message)
    }
  }
  for (const [id, c] of installed) {
    if (!desired.has(id)) {
      if (c.State === 'running') await docker.stop(c.Id)
      await docker.removeOwnedContainer(c.Id, owned)
    }
  }
  for (const net of await docker.request('GET', '/networks' + filters)) {
    if (desired.has(net.Labels['com.moss.installation'])) continue
    const state = await docker.request('GET', '/networks/' + net.Id)
    const gatewayId = (await docker.inspect(gateway)).Id
    if (state.Containers?.[gatewayId])
      await docker.request('POST', '/networks/' + net.Id + '/disconnect', { Container: gatewayId })
    await docker.request('DELETE', '/networks/' + net.Id)
  }
  return failed
}
let queue = Promise.resolve()
function enqueue(target) {
  const task = queue.then(() => converge(target))
  queue = task.catch(() => {})
  return task
}
async function periodic() {
  try {
    await enqueue()
  } catch (err) {
    console.error('App host:', err.message)
  }
  setTimeout(periodic, 30000).unref()
}
createServer(async (req, res) => {
  const match = /^\/sync\/([a-f0-9-]{36})(?:\/prepare\/(\d+))?$/.exec(req.url)
  if (
    req.method !== 'POST' ||
    !match ||
    !timingSafeEqual(
      Buffer.from(digest(req.headers.authorization || '')),
      Buffer.from(digest(headers.authorization)),
    )
  )
    return res.writeHead(403).end()
  try {
    const failed = await enqueue(match[2] ? { id: match[1], revision: Number(match[2]) } : undefined)
    if (failed.has(match[1])) {
      if (match[2]) await enqueue()
      throw Error(failed.get(match[1]))
    }
    res.writeHead(200).end()
  } catch (e) {
    console.error('App host:', e.message)
    res.writeHead(503).end()
  }
}).listen(43243)
void periodic()
