import { getSessionId } from '../../bootstrap/state.js'
import type { LocalCommandCall } from '../../types/command.js'
import {
  cacheSessionTitle,
  getCurrentSessionTitle,
  getTranscriptPath,
  saveCustomTitle,
} from '../../utils/sessionStorage.js'
import { clearConversation } from './conversation.js'

export const call: LocalCommandCall = async (args, context) => {
  const label = args.trim()
  const sessionId = getSessionId()
  const title = label ? undefined : getCurrentSessionTitle(sessionId)
  if (label) await saveCustomTitle(sessionId, label, getTranscriptPath())
  await clearConversation(context)
  if (title) cacheSessionTitle(title)
  return { type: 'text', value: '' }
}
