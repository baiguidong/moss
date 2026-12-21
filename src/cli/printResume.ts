import { asSessionId } from '../types/ids.js'
import { runWithSessionIdContext } from '../utils/sessionIdContext.js'
import { validateUuid } from '../utils/uuid.js'

export function withPrintResumeSession<T>(
  sessionId: string,
  engineDir: string | null,
  run: () => T,
): T {
  if (!validateUuid(sessionId)) throw new Error('Invalid session ID in transcript')
  return runWithSessionIdContext(asSessionId(sessionId), engineDir, run)
}
