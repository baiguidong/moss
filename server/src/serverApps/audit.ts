import type { ServerResponse } from 'node:http'
import { once } from 'node:events'
import { AuthServiceError } from '../auth/service.js'
import type { Database, SqlRow, SqlValue } from '../model/database.js'

function numeric(params: URLSearchParams, name: string, fallback: number, max: number) {
  if (!params.has(name)) return fallback
  const raw = params.get(name)!
  const value = Number(raw)
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value > max)
    throw new AuthServiceError(400, '审计查询参数无效')
  return value
}

function csvRow(values: unknown[]) {
  return values.map(value => {
    const text = String(value ?? '')
    const safe = /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',') + '\r\n'
}

export async function serveAudit(db: Database, org: string, params: URLSearchParams, res: ServerResponse) {
  const now = Date.now()
  const from = numeric(params, 'from', 0, Number.MAX_SAFE_INTEGER)
  const until = numeric(params, 'until', now + 1, Number.MAX_SAFE_INTEGER)
  if (until <= from) throw new AuthServiceError(400, '结束日期应在开始日期之后')
  const limit = numeric(params, 'limit', 100, 250)
  const offset = numeric(params, 'offset', 0, Number.MAX_SAFE_INTEGER)
  if (!limit) throw new AuthServiceError(400, '页大小无效')
  const displayName = db.sql("json_extract(a.release_json,'$.displayName')", "JSON_UNQUOTE(JSON_EXTRACT(a.release_json,'$.displayName'))")
  const appName = db.sql(`${displayName} || CASE WHEN a.instance_name<>'' THEN ' · ' || a.instance_name ELSE '' END`,
    `CONCAT_WS(' · ', ${displayName}, NULLIF(a.instance_name,''))`)
  const source = `(SELECT e.id,e.org_id,e.instance_id,e.user_id,e.created_at,e.operation,e.session_ref,
    CASE WHEN e.outcome='started' AND e.created_at<? THEN 'unknown' ELSE e.outcome END AS outcome,
    u.name AS user_name, ${appName} AS app_name
    FROM server_app_audit e LEFT JOIN users u ON u.id=e.user_id AND u.org_id=e.org_id AND u.deleted_at IS NULL
    LEFT JOIN server_apps a ON a.id=e.instance_id AND a.org_id=e.org_id
    WHERE e.org_id=? AND e.created_at>=? AND e.created_at<?) records`
  const values: SqlValue[] = [now - 120000, org, from, Math.min(until, now + 1)]
  const conditions = ['1=1']
  for (const [param, columns] of [['app', ['app_name','instance_id']], ['actor', ['user_name','user_id']], ['search', ['operation','session_ref','id']]] as const) {
    const term = params.get(param)?.trim()
    if (!term) continue
    conditions.push('(' + columns.map(column => `INSTR(LOWER(${column}),LOWER(?))>0`).join(' OR ') + ')')
    values.push(...columns.map(() => term))
  }
  const op = params.get('operation')
  if (op) {
    conditions.push("(operation=? OR INSTR(operation,?)=1)")
    values.push(op, op + '/')
  }
  if (params.get('outcome')) {
    conditions.push('outcome=?')
    values.push(params.get('outcome')!)
  }
  const query = ' FROM ' + source + ' WHERE ' + conditions.join(' AND ')
  const order = ' ORDER BY created_at DESC,id DESC'
  res.setHeader('Cache-Control','no-store')
  if (params.get('format') === 'csv') {
    res.setHeader('Content-Type','text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="server-app-audit.csv"')
    let cursor: SqlValue[] = []
    let first = true
    const abort = new AbortController()
    res.once('close', () => abort.abort())
    while (!res.destroyed) {
      const after = cursor.length ? ' AND (created_at<? OR (created_at=? AND id<?))' : ''
      const rows: SqlRow[] = await db.prepare('SELECT *' + query + after + order + ' LIMIT 500').all(...values, ...cursor)
      let chunk = first ? '\uFEFF' + csvRow(['时间（UTC）','应用','实例编号','操作人','用户编号','操作','结果','会话','记录编号']) : ''
      first = false
      for (const row of rows) chunk += csvRow([new Date(Number(row.created_at)).toISOString(), row.app_name,row.instance_id,row.user_name,row.user_id,row.operation,row.outcome,row.session_ref,row.id])
      if (res.destroyed) break
      if (!res.write(chunk)) {
        try { await once(res, 'drain', { signal: abort.signal }) } catch { break }
      }
      if (rows.length < 500) break
      const last = rows[rows.length - 1]!
      cursor = [Number(last.created_at), Number(last.created_at), String(last.id)]
    }
    res.end()
  } else {
    const total = await db.prepare('SELECT COUNT(*) AS count' + query).get(...values)
    const events = await db.prepare('SELECT *' + query + order + ` LIMIT ${limit} OFFSET ${offset}`).all(...values)
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({ events,total: Number(total?.count) }))
  }
  return true
}
