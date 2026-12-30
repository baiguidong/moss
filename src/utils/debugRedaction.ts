// A debug line may contain JSON embedded in a shell command, so the
// surrounding text is not necessarily a JSON document.
const credentialField =
  /("(?:password|api[_-]?key|token|access_token|refresh_token|client_secret|authorization)"\s*:\s*")((?:[^"\\\r\n]|\\[^\r\n])+)"/gi

export function redactDebugJson(message: string): string {
  return message.replace(credentialField, '$1[REDACTED]"')
}
