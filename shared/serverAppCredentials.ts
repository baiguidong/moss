export type AppCredentialField = { key: string; label: string; required?: boolean }
type CredentialRelease = { credentialFields?: AppCredentialField[]; artifact?: unknown; adapter: string }

export function credentialFields(release: CredentialRelease): AppCredentialField[] {
  if (release.credentialFields) return release.credentialFields
  if (release.artifact && release.adapter === 'node/mcp-no-credentials') return []
  return [{ key: 'key', label: '企业 Key' }]
}

export function missingCredentials(release: CredentialRelease, savedKeys: string[]) {
  return credentialFields(release).filter(field => field.required !== false && !savedKeys.includes(field.key))
}
