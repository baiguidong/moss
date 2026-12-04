import { createHash } from 'node:crypto'
import { decodeAccessTokenIdentity } from '../enterprise-account-client.mjs'

const prefix = 'enterprise:'
export const isServerApp = (id) => typeof id === 'string' && id.startsWith(prefix)
export const serverAppName = (id) => 'enterprise_' + id.slice(prefix.length)

export function createServerAppClient({ resolveConnection, fetchImpl = fetch }) {
  const leases = new Map()
  async function account(boundLogin) {
    const { serverUrl, authToken, headers, loginId } = await resolveConnection(boundLogin)
    const { userId, orgId } = decodeAccessTokenIdentity(authToken)
    if (!authToken || !userId || !orgId) throw new Error('请登录 Moss Server')
    const server = new URL(serverUrl)
    const origin = server.origin + server.pathname.replace(/\/+$/, '')
    return { origin, authToken, headers, orgId, userId, loginId }
  }
  async function json(conn, path, method = 'GET', data) {
    const response = await fetchImpl(conn.origin + path, {
      method,
      redirect: 'error',
      credentials: 'omit',
      headers: { ...conn.headers, authorization: 'Bearer ' + conn.authToken, 'content-type': 'application/json' },
      ...(data ? { body: JSON.stringify(data) } : {}),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw new Error('企业应用请求失败 (' + response.status + ')')
    return response.json()
  }
  const identity = (conn, instance, generation) =>
    prefix +
    createHash('sha256')
      .update(
        JSON.stringify(
          generation > 1 ? [conn.origin, conn.orgId, instance, generation] : [conn.origin, conn.orgId, instance],
        ),
      )
      .digest('hex')
      .slice(0, 24)
  async function catalog(conn) {
    const { apps } = await json(conn, '/api/v1/server-apps')
    return apps.map((app) => ({ ...app, appId: identity(conn, app.instanceId, app.generation) }))
  }
  async function list() {
    const apps = await catalog(await account())
    return apps.map((app) => ({
      id: app.appId,
      name: app.appId,
      title: app.displayName,
      displayName: app.displayName,
      description: app.description,
      enterprise: { version: app.version, tools: app.tools || [], prompts: app.prompts || [], skills: (app.skills || []).map(skill => skill.name) },
      enabled: true,
      serverProvided: true,
      toolScope: 'session',
      toolSelection: 'app',
      category: 'ai',
      grants: [],
      mcpServices: [{ name: app.displayName, status: 'unchecked', tools: [] }],
    }))
  }
  async function remove(record, ids) {
    for (const id of ids.filter(isServerApp)) {
      const key = record.id + '/' + id
      const pending = leases.get(key)
      leases.delete(key)
      if (!pending) continue
      try {
        const lease = await pending
        const conn = await account()
        if (lease.user === conn.userId && lease.origin === conn.origin && lease.org === conn.orgId)
          await json(conn, '/api/v1/server-app-bindings', 'DELETE', { token: lease.token })
      } catch {
        /* The host has revoked dispatch; offline capabilities expire server-side. */
      }
    }
  }
  async function prepare(record, ids) {
    const selected = ids.filter(isServerApp)
    const servers = {},
      owners = {},
      instructions = [],
      transports = new Map()
    if (!selected.length) return { servers, owners, instructions, transports }
    const conn = await account()
    const apps = await catalog(conn)
    for (const id of selected) {
      const app = apps.find((item) => item.appId === id)
      if (!app) throw new Error('已选企业应用不可用，请从会话移除或重新授权')
      const name = serverAppName(id)
      const path = '/api/v1/server-apps/' + encodeURIComponent(app.instanceId) + '/mcp'
      const url = conn.origin + path
      servers[name] = { type: 'http', url }
      owners[name] = { appId: id, appDisplayName: app.displayName, toolScope: 'session', toolSelection: 'app' }
      for (const skill of app.skills ?? (app.skill ? [app.skill] : []))
        instructions.push(
          JSON.stringify({ app: app.displayName, skill: skill.name, server: name, uri: skill.uri }),
        )
      transports.set(name, async (input, init = {}) => {
        if (String(input) !== url || record.deleted || !record.appIds?.includes(id))
          throw new Error('企业应用的会话授权已变化')
        const current = await account(conn.loginId)
        if (current.origin !== conn.origin || current.orgId !== conn.orgId || current.userId !== conn.userId)
          throw new Error('企业账号已变更')
        const key = record.id + '/' + id
        let pending = leases.get(key)
        const previous = pending && (await pending)
        if (!previous || previous.user !== current.userId || previous.loginId !== current.loginId || previous.expires < Date.now() + 15000) {
          pending = json(current, '/api/v1/server-app-bindings', 'POST', {
            sessionId: record.id,
            instanceId: app.instanceId,
            generation: app.generation ?? 1,
          }).then((lease) => ({ ...lease, loginId: current.loginId, user: current.userId, org: current.orgId, origin: current.origin }))
          leases.set(key, pending)
        }
        try {
          const lease = await pending
          if (!record.appIds.includes(id) || leases.get(key) !== pending) throw new Error('企业应用已从会话移除')
          const headers = new Headers(init.headers)
          for (const [field, value] of Object.entries(current.headers || {})) headers.set(field, value)
          headers.set('authorization', 'Bearer ' + lease.token)
          const response = await fetchImpl(url, { ...init, headers, credentials: 'omit', redirect: 'error' })
          if ((response.status === 401 || response.status === 403) && leases.get(key) === pending)
            leases.delete(key)
          return response
        } catch (error) {
          if (leases.get(key) === pending) leases.delete(key)
          throw error
        }
      })
    }
    return { servers, owners, instructions, transports }
  }
  async function prompts(record) {
    if (!record || record.isSubAgent || record.channelAppId || record.agentMode === 'remote-direct' || !record.appIds?.some(isServerApp)) return []
    const apps = await catalog(await account())
    return apps.filter(app => record.appIds.includes(app.appId)).flatMap(app => (app.prompts || []).map(prompt => ({
      id: app.appId + '/' + prompt, name: serverAppName(app.appId) + ':' + prompt,
      description: app.displayName + ' · ' + prompt, appId: app.appId, prompt,
    })))
  }
  async function expandPrompt(record, name, args) {
    const entry = (await prompts(record)).find(item => item.name === name)
    if (!entry) throw new Error('此企业模板已失效，请重新选择 App')
    const runtime = await prepare(record, [entry.appId])
    const server = serverAppName(entry.appId)
    const [{ Client }, { StreamableHTTPClientTransport }] = await Promise.all([
      import('@modelcontextprotocol/sdk/client/index.js'), import('@modelcontextprotocol/sdk/client/streamableHttp.js'),
    ])
    const client = new Client({ name: 'moss-prompt', version: '1' })
    try {
      await client.connect(new StreamableHTTPClientTransport(new URL(runtime.servers[server].url), { fetch:runtime.transports.get(server) }))
      const result = await client.getPrompt({ name: entry.prompt, arguments: args })
      if (!result.messages.length || result.messages.some(m => m.content.type !== 'text')) throw new Error('此模板需要支持多媒体提示的客户端')
      return entry.description + '\n' + result.messages.map(m => m.content.text).join('\n')
    } finally { await client.close() }
  }
  return { list, prepare, remove, prompts, expandPrompt }
}
