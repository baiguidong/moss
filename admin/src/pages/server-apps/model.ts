import { rcompare, valid } from 'semver'

import { missingCredentials, type AppCredentialField } from '../../../../shared/serverAppCredentials'
export { credentialFields } from '../../../../shared/serverAppCredentials'

export const api = '/api/v1/admin/server-apps'
export type Group = 'users' | 'departments' | 'roles'
export type Audience = { mode: 'all' } | ({ mode: 'selected' } & Record<Group, string[]>)
export type Directory = Record<Group, { id: string; name: string; email?: string; department?: string }[]>
export type Release = {
  id: string
  version: string
  displayName: string
  description: string
  artifact?: { runtime: string; url?: string }
  credentialFields?: AppCredentialField[]
  adapter: string
  tools: string[]
  prompts: string[]
  skills: { name: string; uri: string }[]
}
export type Instance = Release & {
  instanceName: string
  instanceId: string
  state: 'draft' | 'published' | 'disabled'
  audience: Audience
  toolAudiences?: Record<string, Audience>
  requiresKey?: boolean
  configuredKeys?: string[]
  configured: boolean
  generation: number
  revision: number
  previousVersion: string | null
  pending: Release | null
}
export type AuditEvent = {
  id: string
  instance_id: string
  user_name?: string
  app_name?: string
  session_ref: string
  org_id: string
  user_id: string
  created_at: number
  operation: string
  outcome: string
}
export type Access = Record<'install' | 'publish' | 'configure' | 'audit', boolean>
export const stateLabels = { published: '已发布', disabled: '已停用', draft: '草稿' }
export function groupReleases(releases: Release[]) {
  const products = new Map<string, Release[]>()
  for (const release of releases) {
    const versions = products.get(release.id)
    if (versions) versions.push(release)
    else products.set(release.id, [release])
  }
  for (const versions of products.values()) {
    // Legacy manifests also allow arbitrary version labels. Keep those in catalog order.
    versions.sort((a, b) => {
      const left = valid(a.version),
        right = valid(b.version)
      return left && right ? rcompare(left, right) : Number(!!right) - Number(!!left)
    })
  }
  return products
}
export function hasUpdate(app: Instance, release?: Release) {
  return (
    !!release && !!valid(app.version) && !!valid(release.version) && rcompare(release.version, app.version) < 0
  )
}

export function needsCredential(app: Instance, target: Release = app) {
  return !!missingCredentials(target, app.configuredKeys ?? (app.configured ? ['key'] : [])).length
}
export function audienceLabel(audience: Audience) {
  if (audience.mode === 'all') return '全体员工'
  const parts = [audience.users.length && audience.users.length + ' 位员工',
    audience.departments.length && audience.departments.length + ' 个部门',
    audience.roles.length && audience.roles.length + ' 个角色'].filter(Boolean)
  return parts.join('、') || '尚未选择人员'
}
