import { z } from 'zod/v4'
import { AuthServiceError } from '../auth/service.js'
import type { Database } from '../model/database.js'

const ids = z.array(z.string().min(1).max(128)).max(200)
const schema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('all') }).strict(),
  z.object({ mode: z.literal('selected'), users: ids, departments: ids, roles: ids }).strict(),
])
type Audience = z.infer<typeof schema>
export const readAudience = (stored: unknown): Audience =>
  stored == null ? { mode: 'all' } : schema.parse(JSON.parse(String(stored)))

export async function employeeGroups(db: Database, org: string, user: string) {
  const membership = await db
    .prepare(
      `SELECT u.department_id, r.id AS role_id FROM users u
    LEFT JOIN user_roles ur ON ur.user_id=u.id LEFT JOIN roles r ON r.id=ur.role_id AND r.org_id=u.org_id
    WHERE u.org_id=? AND u.id=? AND u.status='active'`,
    )
    .all(org, user)
  return {
    user,
    department: String(membership[0]?.department_id || ''),
    roles: membership.map((r) => String(r.role_id || '')),
  }
}

export function canUse(audience: Audience, employee: Awaited<ReturnType<typeof employeeGroups>>) {
  return (
    audience.mode === 'all' ||
    audience.users.includes(employee.user) ||
    audience.departments.includes(employee.department) ||
    audience.roles.some((id) => employee.roles.includes(id))
  )
}

async function validateAudience(db: Database, org: string, value: unknown) {
  const result = schema.safeParse(value)
  if (!result.success) throw new AuthServiceError(400, '授权范围无效')
  const policy = result.data
  if (policy.mode === 'selected') {
    for (const table of ['users', 'departments', 'roles'] as const) {
      const members = [...new Set(policy[table])]
      if (!members.length) continue
      const placeholders = members.map(() => '?').join(',')
      const rows = await db
        .prepare(`SELECT id FROM ${table} WHERE org_id=? ${table === 'users' ? "AND deleted_at IS NULL AND status='active'" : ''} AND id IN (${placeholders})`)
        .all(org, ...members)
      if (rows.length !== members.length) throw new AuthServiceError(400, '授权对象不属于当前企业或已删除')
    }
  }
  return policy
}

export async function saveToolAudience(db: Database, org: string, instance: string, tool: string, value: unknown) {
  const policy = await validateAudience(db, org, value)
  await db.prepare('DELETE FROM server_app_tool_audiences WHERE instance_id=? AND tool_name=?').run(instance, tool)
  if (policy.mode === 'selected') {
    await db.prepare('INSERT INTO server_app_tool_audiences (instance_id,tool_name,policy) VALUES (?,?,?)')
      .run(instance, tool, JSON.stringify(policy))
  }
}

export async function saveAudience(db: Database, org: string, instance: string, value: unknown) {
  const policy = await validateAudience(db, org, value)
  await db.prepare('DELETE FROM server_app_audiences WHERE instance_id=?').run(instance)
  await db.prepare('INSERT INTO server_app_audiences VALUES (?,?)').run(instance, JSON.stringify(policy))
}

export async function audienceOptions(db: Database, org: string) {
  const list = (table: 'users' | 'departments' | 'roles') =>
    db.prepare(`SELECT id,name FROM ${table} WHERE org_id=? ORDER BY name,id`).all(org)
  const users = await db.prepare(`SELECT u.id,u.name,u.email,d.name AS department
    FROM users u LEFT JOIN departments d ON d.id=u.department_id AND d.org_id=u.org_id
    WHERE u.org_id=? AND u.deleted_at IS NULL AND u.status='active' ORDER BY u.name,u.id`).all(org)
  return { users, departments: await list('departments'), roles: await list('roles') }
}
