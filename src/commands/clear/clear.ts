import { getSessionId } from '../../bootstrap/state.js'
import type { LocalCommandCall } from '../../types/command.js'
import { cacheSessionTitle, getCurrentSessionTitle } from '../../utils/sessionStorage.js'
import { clearConversation } from './conversation.js'

export const call: LocalCommandCall = async (args, context) => {
  const title = args.trim() ? undefined : getCurrentSessionTitle(getSessionId())
  await clearConversation(context)
  if (title) cacheSessionTitle(title)
  return { type: 'text', value: '' }
}
