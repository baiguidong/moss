import { once } from 'node:events'
import { Readable } from 'node:stream'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { audienceOptions, canUse, employeeGroups, readAudience, saveAudience, saveToolAudience } from './audience.js'
import { importPackage } from './importPackage.js'
import { serveAudit } from './audit.js'
import { previewServerApp } from './preview.js'
import { digest, market, parseSnapshot } from './market.js'
import { AuthService, AuthServiceError } from '../auth/service.js'
import type { AuthContext } from '../auth/token.js'
import type { Database } from '../model/database.js'
import { ServerCredentialStore } from '../security/credentialStore.js'

import { credentialFields, missingCredentials } from '../../../shared/serverAppCredentials.js'

type Actor = Pick<AuthContext, 'orgId' | 'userId'>
const fail = (status: number, message: string): never => {
  throw new AuthServiceError(status, message)
}

export function serverAppRoutes(
  db: Database,
  authService: AuthService,
  rootDir: string,
  readBody: (req: IncomingMessage, max?: number) => Promise<Record<string, unknown>>,
) {
  async function syncRuntime(id: string, revision?: number) {
    const host = process.env.MOSS_SERVER_APP_HOST_URL
    if (!host) return fail(503, '应用容器宿主未配置')
    try {
      const response = await fetch(new URL('/sync/' + id + (revision === undefined ? '' : '/prepare/' + revision), host), {
        method: 'POST', headers: { authorization: 'Bearer ' + process.env.MOSS_SERVER_APP_GATEWAY_SECRET },
        redirect: 'error', signal: AbortSignal.timeout(120000),
      })
      if (!response.ok) throw Error()
    } catch {
      return fail(503, '配置已保存，应用容器尚未就绪。宿主将自动重试，请检查宿主日志。')
    }
  }
  async function requireInstaller(auth: Parameters<typeof authService.requireSystemAdmin>[0]) {
    authService.requireSystemAdmin(auth)
    const current = await authService.getUserOrNull(auth.userId, auth.orgId)
    if (!(current?.role === 'admin' || current?.roles.some(role => role.systemKey === 'admin')))
      return fail(403, '仅企业管理员可以安装、更新和卸载应用')
  }
  const credentials = new ServerCredentialStore(rootDir)
  const storedCredentials = (ref: unknown): Promise<Record<string, string>> =>
    ref ? credentials.get('server-app', String(ref)) : Promise.resolve({})
  async function requireCredentials(release: ReturnType<typeof parseSnapshot>, ref: unknown) {
    const saved = await storedCredentials(ref)
    const missing = missingCredentials(release, Object.keys(saved))
    if (missing.length) return fail(409, '请先配置' + missing.map(field => field.label).join('、'))
    return Object.fromEntries(credentialFields(release).filter(field => saved[field.key]).map(field => [field.key, saved[field.key]!]))
  }
  const audit = async (actor: Actor, instance: string, session: string, op: string, outcome: string) => {
    const id = randomUUID()
    await db
      .prepare('INSERT INTO server_app_audit VALUES (?,?,?,?,?,?,?,?)')
      .run(id, actor.orgId, actor.userId, instance, session, op, outcome, Date.now())
    return id
  }
  const instanceQuery =
    'SELECT a.*, p.policy FROM server_apps a LEFT JOIN server_app_audiences p ON p.instance_id=a.id'
  const lookup = (org: string, id: string) =>
    db.prepare(instanceQuery + ' WHERE a.org_id=? AND a.id=?').get(org, id)
  async function bind(auth: AuthContext, session: string, instance: string, requestedGeneration: unknown) {
    if (!session || session.length > 128) return fail(400, '会话标识无效')
    const token = randomBytes(32).toString('base64url')
    const expires = Math.min(Date.now() + 15 * 60_000, auth.expiresAt ?? 0)
    const hash = await authService.serverAppBindingHash(token)
    await db.transaction(async () => {
      const row = await lookup(auth.orgId, instance)
      if (
        row?.state !== 'published' ||
        !canUse(readAudience(row.policy), await employeeGroups(db, auth.orgId, auth.userId))
      )
        return fail(403, '无权使用企业应用')
      const generation = Number(row.generation)
      if (requestedGeneration !== generation) return fail(409, '应用版本已变化，请重新选择')
      await db.prepare('DELETE FROM server_app_bindings WHERE expires_at<=?').run(Date.now())
      const active = await db.prepare('SELECT COUNT(*) AS count FROM server_app_bindings').get()
      if (Number(active?.count) >= 20_000) return fail(429, '企业应用并发绑定已达上限')
      await db
        .prepare(
          'INSERT INTO server_app_bindings (token_hash,org_id,user_id,instance_id,session_ref,generation,expires_at) VALUES (?,?,?,?,?,?,?)',
        )
        .run(hash, auth.orgId, auth.userId, instance, session, generation, expires)
    })
    return { token, expires, path: '/api/v1/server-apps/' + instance + '/mcp' }
  }
  const list = async (actor: Actor, admin: boolean) => {
    const rows = await db
      .prepare(instanceQuery + " WHERE a.org_id=? AND (a.state='published' OR ?=1) ORDER BY a.product")
      .all(actor.orgId, Number(admin))
    const policies = new Map<string, Map<string, ReturnType<typeof readAudience>>>()
    if (admin) {
      const rules = await db.prepare(
        'SELECT t.instance_id,t.tool_name,t.policy FROM server_app_tool_audiences t JOIN server_apps a ON a.id=t.instance_id WHERE a.org_id=?',
      ).all(actor.orgId)
      for (const rule of rules) {
        const id = String(rule.instance_id)
        const tools = policies.get(id) ?? new Map()
        tools.set(String(rule.tool_name), readAudience(rule.policy))
        policies.set(id, tools)
      }
    }
    const employee = admin ? null : await employeeGroups(db, actor.orgId, actor.userId)
    const configured = credentials.fieldNames('server-app', admin ? rows.flatMap(row => row.secret_ref ? [String(row.secret_ref)] : []) : [])
    return rows
      .filter((row) => !employee || canUse(readAudience(row.policy), employee))
      .map((row) => {
        const release = parseSnapshot(row.release_json)
        const savedKeys = configured.get(String(row.secret_ref)) || []
        return {
          ...release,
          // Older desktops read the first Skill from the singular field.
          tool: release.tools[0],
          prompt: release.prompts[0],
          skill: release.skills[0],
          displayName: row.instance_name ? release.displayName + ' · ' + row.instance_name : release.displayName,
          instanceName: row.instance_name,
          instanceId: row.id,
          state: row.state,
          generation: Number(row.generation),
          ...(admin
            ? {
                audience: readAudience(row.policy),
                toolAudiences: Object.fromEntries(policies.get(String(row.id)) ?? []),
                revision: Number(row.revision),
                configuredKeys: savedKeys,
                configured: !!savedKeys.length && !missingCredentials(release, savedKeys).length,
                requiresKey: credentialFields(release).some(field => field.required !== false),
                pending: row.pending_json ? parseSnapshot(row.pending_json) : null,
                previousVersion: row.previous_json ? parseSnapshot(row.previous_json).version : null,
              }
            : {}),
        }
      })
  }
  const send = (res: ServerResponse, value: unknown) => {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
    return true
  }
  return async function route(req: IncomingMessage, res: ServerResponse, path: string) {
    const bearer = /^Bearer (.+)$/i.exec(String(req.headers.authorization || ''))?.[1] || ''
    if (path.startsWith('/internal/server-apps/')) {
      const serviceKey = process.env.MOSS_SERVER_APP_GATEWAY_SECRET
      if (
        req.method !== 'POST' ||
        !serviceKey ||
        !timingSafeEqual(Buffer.from(digest(bearer)), Buffer.from(digest(serviceKey)))
      ) {
        return fail(403, '需要企业网关身份')
      }
      const input = await readBody(req, 8192)
      if (path === '/internal/server-apps/runtime-plan') {
        const rows = await db.prepare('SELECT id,revision,release_json,pending_json FROM server_apps').all()
        return send(res, { apps: rows.flatMap(row => {
          const { artifact } = parseSnapshot(row.release_json)
          const pending = row.pending_json ? parseSnapshot(row.pending_json).artifact : undefined
          return artifact ? [{ id: row.id, artifact, revision: Number(row.revision), pending }] : []
        }) })
      }
      if (path === '/internal/server-apps/finish') {
        if (!['ok', 'error', 'unknown'].includes(String(input.outcome))) return fail(400, '无效审计结果')
        await db
          .prepare("UPDATE server_app_audit SET outcome=? WHERE id=? AND outcome='started'")
          .run(String(input.outcome), String(input.auditId))
        return send(res, { ok: true })
      }
      if (path !== '/internal/server-apps/authorize') return fail(404, 'Not found')
      const tokenHash = await authService.serverAppBindingHash(String(input.token))
      const decision = await db.transaction(async () => {
        const binding = await db.prepare('SELECT * FROM server_app_bindings WHERE token_hash=?').get(tokenHash)
        if (!binding || Number(binding.expires_at) <= Date.now() || binding.instance_id !== input.instance)
          return new AuthServiceError(401, '会话绑定无效或已过期')
        const auth = { orgId: String(binding.org_id), userId: String(binding.user_id) }
        const instance = String(binding.instance_id),
          session = String(binding.session_ref)
        const row = await lookup(auth.orgId, instance)
        const employee = await employeeGroups(db, auth.orgId, auth.userId)
        try {
          await authService.requireServerAppEmployee(auth.orgId, auth.userId)
          if (
            Number(binding.revoked) ||
            row?.state !== 'published' ||
            Number(row.generation) !== Number(binding.generation) ||
            !canUse(readAudience(row.policy), employee)
          )
            fail(403, '企业应用授权已变化，请重新选择')
        } catch (error) {
          if (!(error instanceof AuthServiceError)) throw error
          await audit(auth, instance, session, 'mcp', 'denied')
          return error
        }
        const release = parseSnapshot(row!.release_json)
        const method = String(input.method)
        const allowed =
          [
            'initialize',
            'notifications/initialized',
            'ping',
            'tools/list',
            'prompts/list',
            'resources/list',
            'notifications/cancelled',
          ].includes(method) ||
          (method === 'tools/call' && release.tools.includes(String(input.name))) ||
          (method === 'prompts/get' && release.prompts.includes(String(input.name))) ||
          (method === 'resources/read' && release.skills.some((skill) => skill.uri === input.uri))
        if (!allowed) {
          await audit(auth, instance, session, 'unsupported-method-or-capability', 'denied')
          return new AuthServiceError(403, '应用没有发布该能力')
        }
        if (method === 'tools/call') {
          const name = String(input.name)
          const rule = await db.prepare(
            'SELECT policy FROM server_app_tool_audiences WHERE instance_id=? AND tool_name=?',
          ).get(instance, name)
          if (!canUse(readAudience(rule?.policy), employee)) {
            await audit(auth, instance, session, 'tools/call/' + name, 'denied')
            return { code: 'tool_access_denied' } as const
          }
        }
        const values = await requireCredentials(release, row!.secret_ref)
        const operation = method === 'tools/call' ? method + '/' + String(input.name) : method
        const auditId = await audit(auth, instance, session, operation, 'started')
        return {
          auditId,
          org: auth.orgId,
          user: auth.userId,
          key: values.key || '',
          credentials: release.credentialFields ? values : {},
          adapter: release.adapter,
          ...(release.artifact ? { packageDigest: release.artifact.sha256 } : {}),
          tools: release.tools,
          prompts: release.prompts,
          skillUris: release.skills.map((s) => s.uri),
        }
      })
      if (decision instanceof AuthServiceError) throw decision
      if ('code' in decision) {
        res.writeHead(403, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        res.end(JSON.stringify(decision))
        return true
      }
      return send(res, decision)
    }
    const admin = path.startsWith('/api/v1/admin/server-apps')
    if (!admin && !path.startsWith('/api/v1/server-apps') && path !== '/api/v1/server-app-bindings') return false
    // Same-origin fallback for a standalone control plane; production ingress can route MCP directly to Go.
    if (/^\/api\/v1\/server-apps\/[\w-]+\/mcp$/.test(path)) {
      if (req.method !== 'POST') {
        res.writeHead(405, { allow: 'POST' })
        res.end()
        return true
      }
      if (req.headers.origin) return fail(403, 'MCP 应由会话宿主访问')
      const gateway = process.env.MOSS_SERVER_APP_GATEWAY_URL
      if (!gateway) return fail(503, '企业网关未配置')
      const rpc = await readBody(req, 128 * 1024)
      const controller = new AbortController()
      res.once('close', () => controller.abort())
      const response = await fetch(new URL(path, gateway), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: 'Bearer ' + bearer,
          ...(req.headers['mcp-protocol-version']
            ? { 'mcp-protocol-version': String(req.headers['mcp-protocol-version']) }
            : {}),
        },
        body: JSON.stringify(rpc),
      })
      const streaming = response.headers.get('content-type')?.startsWith('text/event-stream')
      res.writeHead(response.status, {
        'content-type': streaming ? 'text/event-stream' : 'application/json',
        'cache-control': 'no-store',
      })
      if (response.body) {
        res.flushHeaders()
        for await (const bytes of Readable.fromWeb(response.body)) {
          if (!res.write(bytes)) await once(res, 'drain', { signal: controller.signal })
        }
      }
      res.end()
      return true
    }
    const auth = await authService.verifyAccessToken(bearer)
    if (!auth) return fail(401, '请登录 Moss')
    if (admin) {
      const operation = path.split('/').at(-1)
      if (['import', 'install', 'stage', 'rollback', 'discard', 'uninstall', 'repair'].includes(operation || '')) {
        await requireInstaller(auth)
      }
      let scopes: string[]
      switch (operation) {
        case 'runtime':
        case 'preview':
        case 'server-apps':
          scopes = ['install', 'configure', 'publish']
          break
        case 'versions':
          scopes = ['install', 'publish']
          break
        case 'audit':
          scopes = ['audit']
          break
        case 'audience-options':
        case 'tool-audience':
        case 'audience':
        case 'publish':
        case 'disable':
          scopes = ['publish']
          break
        case 'configure':
          scopes = ['configure']
          break
        case 'repair':
        case 'market':
        case 'import':
        case 'install':
        case 'stage':
        case 'rollback':
        case 'discard':
        case 'uninstall':
          scopes = ['install']
          break
        default:
          return fail(404, 'Not found')
      }
      await authService.requireAnyCurrentScope(auth, ['admin:settings', ...scopes.map((s) => 'server-apps:' + s)])
    } else await authService.requireCurrentScope(auth, 'sessions:create')
    const runtime = /^\/api\/v1\/admin\/server-apps\/([a-f0-9-]+)\/(runtime|repair)$/.exec(path)
    if (runtime) {
      const [, id, verb] = runtime
      const row = await lookup(auth.orgId, id!)
      if (!row) return fail(404, '应用不存在')
      if (!parseSnapshot(row.release_json).artifact) return fail(409, '此应用使用外部服务')
      if (verb === 'repair' && req.method === 'POST') {
        try {
          await syncRuntime(id!)
        } catch (error) {
          await audit(auth, id!, '', 'repair', 'error')
          throw error
        }
        await audit(auth, id!, '', 'repair', 'ok')
        return send(res, { ok: true })
      }
      if (verb !== 'runtime' || req.method !== 'GET') return fail(405, '请求方法无效')
      try {
        const response = await fetch(new URL('/runtime/' + id, process.env.MOSS_SERVER_APP_HOST_URL), {
          headers: { authorization: 'Bearer ' + process.env.MOSS_SERVER_APP_GATEWAY_SECRET },
          signal: AbortSignal.timeout(5000), redirect: 'error',
        })
        if (!response.ok) throw Error()
        const {state} = await response.json() as {state: string}
        return send(res, { state: ['healthy','unhealthy','starting','missing','stopped'].includes(state) ? state : 'unknown' })
      } catch {
        return fail(503, '暂时无法读取容器状态')
      }
    }
    if (req.method === 'GET') {
      if (path === '/api/v1/server-apps' || path === '/api/v1/admin/server-apps')
        return send(res, { apps: await list(auth, admin) })
      if (path === '/api/v1/admin/server-apps/audience-options')
        return send(res, await audienceOptions(db, auth.orgId))
      if (path === '/api/v1/admin/server-apps/market') {
        const catalog = await market(db, true)
        const query = new URL(req.url || '/', 'http://localhost').searchParams
        const size = Number(query.get('limit') ?? 500)
        const offset = Number(query.get('offset') ?? 0)
        if (!Number.isSafeInteger(size) || size < 1 || size > 500 || !Number.isSafeInteger(offset) || offset < 0)
          return fail(400, '市场分页无效')
        return send(res, {
          ...catalog,
          total: catalog.apps.length,
          apps: catalog.apps.slice(offset, offset + size),
        })
      }
      const versions = /^\/api\/v1\/admin\/server-apps\/([\w-]+)\/versions$/.exec(path)
      if (versions) {
        if (!(await lookup(auth.orgId, versions[1]!))) return fail(404, '应用实例不存在')
        const events = await db.prepare(
          "SELECT id,operation,created_at FROM server_app_audit WHERE org_id=? AND instance_id=? AND (operation='install' OR operation LIKE 'publish/%') ORDER BY created_at DESC, id DESC LIMIT 100",
        ).all(auth.orgId, versions[1]!)
        return send(res, { events })
      }
      if (path === '/api/v1/admin/server-apps/audit')
        return serveAudit(db, auth.orgId, new URL(req.url!, 'http://localhost').searchParams, res)

    }
    const preview = /^\/api\/v1\/admin\/server-apps\/([\w-]+)\/preview$/.exec(path)
    if (preview && req.method === 'POST') {
      await authService.requireCurrentScope(auth, 'sessions:create')
      const body = await readBody(req, 8192)
      const gateway = process.env.MOSS_SERVER_APP_GATEWAY_URL
      if (!gateway) return fail(503, '企业网关未配置')
      const binding = await bind(auth, 'admin-preview-' + randomUUID(), preview[1]!, body.generation)
      try {
        return send(res, await previewServerApp(new URL(binding.path, gateway), binding.token, body))
      } finally {
        await db.prepare('DELETE FROM server_app_bindings WHERE token_hash=?')
          .run(await authService.serverAppBindingHash(binding.token))
      }
    }
    if (path === '/api/v1/server-app-bindings') {
      const input = await readBody(req, 8192)
      if (req.method === 'DELETE') {
        const token = await authService.serverAppBindingHash(String(input.token || ''))
        await db
          .prepare('UPDATE server_app_bindings SET revoked=1 WHERE token_hash=? AND user_id=? AND org_id=?')
          .run(token, auth.userId, auth.orgId)
        return send(res, { ok: true })
      }
      if (req.method !== 'POST') return fail(405, 'Method not allowed')
      return send(res, await bind(auth, String(input.sessionId || ''), String(input.instanceId || ''), input.generation ?? 1))
    }
    const importing = path === '/api/v1/admin/server-apps/import'
    if ((importing || path === '/api/v1/admin/server-apps/install') && req.method === 'POST') {
      const body = importing ? {} : await readBody(req, 8192)
      const instanceName = body.instanceName ?? ''
      if (
        typeof instanceName !== 'string' ||
        instanceName.length > 64 ||
        /[\x00-\x1f\x7f]/.test(instanceName) ||
        instanceName.trim() !== instanceName
      )
        return fail(400, '实例名称无效')
      const source = typeof body.sourceInstance === 'string' ? await lookup(auth.orgId, body.sourceInstance) : null
      const snapshot = source ? parseSnapshot(source.release_json) : null
      const localClone = instanceName && snapshot?.artifact?.url.startsWith('moss-upload:') && snapshot.id === body.id && snapshot.version === body.version
      const release = importing ? await importPackage(req, db) : localClone ? snapshot :
        (await market(db)).apps.find(r => r.id === body.id && r.version === body.version)
      if (!release) return fail(404, '市场中没有此发行版本')
      if (release.artifact && !process.env.MOSS_SERVER_APP_HOST_URL) return fail(503, '应用容器宿主未配置')
      if (body.audience !== undefined)
        await authService.requireAnyCurrentScope(auth, ['admin:settings', 'server-apps:publish'])
      const installed = await db.transaction(async () => {
          const existing = await db
            .prepare('SELECT id, release_json,pending_json FROM server_apps WHERE org_id=? AND product=? AND instance_name=?')
            .get(auth.orgId, release.id, instanceName)
          if (existing) {
            const current = parseSnapshot(existing.release_json)
            if (JSON.stringify(current) === JSON.stringify(release)) return { instanceId: existing.id }
            if (!importing || current.version === release.version) return fail(409, '此配置已安装其他发行包，请核对版本号')
            if (existing.pending_json && JSON.stringify(parseSnapshot(existing.pending_json)) !== JSON.stringify(release))
              return fail(409, '已有待发布变更，请先发布或取消变更')
            if (!existing.pending_json) {
              await db.prepare('UPDATE server_apps SET pending_json=?,revision=revision+1 WHERE id=?').run(JSON.stringify(release), String(existing.id))
              await audit(auth, String(existing.id), '', 'stage/' + release.version, 'ok')
            }
            return { instanceId: existing.id, staged: true }
          }
          const id = randomUUID()
          await db
            .prepare(
              'INSERT INTO server_apps (id,org_id,product,release_json,state,instance_name) VALUES (?,?,?,?,?,?)',
            )
            .run(id, auth.orgId, release.id, JSON.stringify(release), 'draft', instanceName)
          if (body.audience !== undefined) await saveAudience(db, auth.orgId, id, body.audience)
          await audit(auth, id, '', 'install', 'ok')
          return { instanceId: id }
      })
      if (release.artifact) await syncRuntime(String(installed.instanceId))
      return send(res, installed)
    }
    const action =
      /^\/api\/v1\/admin\/server-apps\/([\w-]+)\/(configure|publish|disable|uninstall|stage|rollback|discard|audience|tool-audience)$/.exec(
        path,
      )
    if (!action || req.method !== 'POST') return fail(404, 'Not found')
    const id = action[1]!,
      verb = action[2]!
    const body = await readBody(req, verb === 'tool-audience' || verb === 'audience' || verb === 'configure' ? 128 * 1024 : 8192)
    // A publisher may withdraw an update between staging and activation. Previously
    // activated snapshots remain eligible for the enterprise's explicit rollback.
    const before = verb === 'publish' ? await lookup(auth.orgId, id) : null
    if (before?.pending_json) await requireInstaller(auth)
    const previousRelease = before?.previous_json ? parseSnapshot(before.previous_json) : null
    const uploaded = before?.pending_json && parseSnapshot(before.pending_json).artifact?.url.startsWith('moss-upload:')
    const onlineCheck = before?.pending_json && !uploaded && JSON.stringify(parseSnapshot(before.pending_json)) !== JSON.stringify(previousRelease)
    const catalog = verb === 'stage' || onlineCheck ? (await market(db)).apps : []
    if (before?.pending_json && parseSnapshot(before.pending_json).artifact) {
      const pending = parseSnapshot(before.pending_json)
      if (body.expectedRevision !== Number(before.revision)) return fail(409, '实例已变化，请刷新后重试')
      await requireCredentials(pending, before.secret_ref)
      if (onlineCheck && !catalog.some(release => JSON.stringify(release) === JSON.stringify(pending)))
        return fail(409, '待发布版本已撤回或发生变化')
      await syncRuntime(id, Number(before.revision))
    }
    let runtimeChanged = false
    let oldRef = '',
      newRef = ''
    try {
      await db.transaction(async () => {
        const row = await lookup(auth.orgId, id)
        if (!row) return fail(404, '应用实例不存在')
        const current = parseSnapshot(row.release_json)
        const pending = row.pending_json ? parseSnapshot(row.pending_json) : null
        const requiresRevision =
          ['stage', 'rollback', 'discard', 'audience', 'tool-audience'].includes(verb) || (verb === 'publish' && !!pending)
        if (
          (requiresRevision || body.expectedRevision !== undefined) &&
          body.expectedRevision !== Number(row.revision)
        )
          return fail(409, '实例已变化，请刷新后重试')
        let operation = verb
        if (verb === 'tool-audience') {
          const tool = body.tool
          if (typeof tool !== 'string' || !(current.tools.includes(tool) || pending?.tools.includes(tool)))
            return fail(400, '应用未声明此工具')
          await saveToolAudience(db, auth.orgId, id, tool, body.audience)
          operation += '/' + tool
        } else if (verb === 'audience') {
          await saveAudience(db, auth.orgId, id, body.audience)
        } else if (verb === 'stage' || verb === 'rollback') {
          const target =
            verb === 'rollback'
              ? row.previous_json
                ? parseSnapshot(row.previous_json)
                : null
              : catalog.find((r) => r.id === row.product && r.version === body.version)
          if (!target) return fail(404, '目标发行版本不可用')
          if (target.version === current.version) return fail(409, '当前已使用此版本')
          await db.prepare('UPDATE server_apps SET pending_json=? WHERE id=?').run(JSON.stringify(target), id)
          operation += '/' + String(target.version)
        } else if (verb === 'discard') {
          await db.prepare('UPDATE server_apps SET pending_json=NULL WHERE id=?').run(id)
        } else if (verb === 'configure') {
          const patch = body.credentials ?? { key: body.key }
          if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !Object.keys(patch).length)
            return fail(400, '请输入密钥')
          const fields = [...credentialFields(current), ...(pending ? credentialFields(pending) : [])]
          const values = await storedCredentials(row.secret_ref)
          for (const [name, value] of Object.entries(patch)) {
            if (!fields.some(field => field.key === name) || typeof value !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(value))
              return fail(400, '密钥名称或格式无效')
            values[name] = value
          }
          newRef = randomUUID()
          await credentials.set('server-app', newRef, values)
          oldRef = String(row.secret_ref || '')
          await db.prepare('UPDATE server_apps SET secret_ref=? WHERE id=?').run(newRef, id)
        } else if (verb === 'uninstall') {
          runtimeChanged = !!current.artifact
          oldRef = String(row.secret_ref || '')
          await db.prepare('DELETE FROM server_app_tool_audiences WHERE instance_id=?').run(id)
          await db.prepare('DELETE FROM server_app_audiences WHERE instance_id=?').run(id)
          await db.prepare('DELETE FROM server_apps WHERE id=?').run(id)
        } else {
          if (verb === 'publish') await requireCredentials(pending ?? current, row.secret_ref)
          if (verb === 'publish' && pending) {
            runtimeChanged = !!(pending.artifact || current.artifact)
            if (
              !pending.artifact?.url.startsWith('moss-upload:') &&
              (!row.previous_json || JSON.stringify(pending) !== JSON.stringify(parseSnapshot(row.previous_json))) &&
              !catalog.some((release) => JSON.stringify(release) === JSON.stringify(pending))
            )
              return fail(409, '待发布版本已撤回或发生变化')

            await db
              .prepare(
                'UPDATE server_apps SET previous_json=release_json,release_json=pending_json,pending_json=NULL,generation=generation+1 WHERE id=?',
              )
              .run(id)
            operation += '/' + current.version + '/' + pending.version
          }
          await db
            .prepare('UPDATE server_apps SET state=? WHERE id=?')
            .run(verb === 'publish' ? 'published' : 'disabled', id)
        }
        if (['audience', 'uninstall', 'disable'].includes(verb) || (verb === 'publish' && pending))
          await db.prepare('UPDATE server_app_bindings SET revoked=1 WHERE instance_id=?').run(id)
        if (verb !== 'uninstall')
          await db.prepare('UPDATE server_apps SET revision=revision+1 WHERE id=?').run(id)
        await audit(auth, id, '', operation, 'ok')
      })
    } catch (error) {
      if (newRef) await credentials.remove('server-app', newRef)
      throw error
    }
    if (oldRef) await credentials.remove('server-app', oldRef)
    if (runtimeChanged) await syncRuntime(id)
    return send(res, { ok: true })
  }
}
