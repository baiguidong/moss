import stripAnsi from 'strip-ansi'
import { toAgentId, type AgentId } from '../types/ids.js'
import { createUserMessage } from '../utils/messages.js'
import { readAgentMetadata } from '../utils/sessionStorage.js'
import { escapeXml } from '../utils/xml.js'

type ResumeMessage = {
  type: string
  message?: { content?: unknown }
  toolUseResult?: unknown
}

export async function resumeAgentNotices(
  messages: readonly ResumeMessage[],
  readMetadata = readAgentMetadata,
) {
  const launched = new Map<AgentId, string>()
  for (const message of messages) {
    if (message.type !== 'user') continue
    const content = message.message?.content
    if (typeof content === 'string' && content.startsWith('<task-notification>')) {
      if (/<status>(completed|failed|stopped|killed)<\/status>/.test(content)) {
        for (const match of content.matchAll(/<task-id>([^<]+)<\/task-id>/g)) {
          const agent = toAgentId(match[1]!)
          if (agent) launched.delete(agent)
        }
      }
    }
    const result = message.toolUseResult
    if (!result || typeof result !== 'object' ||
        !('status' in result) || result.status !== 'async_launched' ||
        !('agentId' in result) || typeof result.agentId !== 'string') continue
    const id = toAgentId(result.agentId)
    if (!id || /[\\/]/.test(id)) continue
    const description = 'description' in result && typeof result.description === 'string'
      ? result.description : id
    // Descriptions come from disk and must fit on one notification line.
    const clean = stripAnsi(description).replace(/[\p{Cc}\s]+/gu, ' ').trim()
    const chars = Array.from(clean.slice(0, 514))
    launched.set(id, chars.length > 256 ? chars.slice(0, 255).join('') + '\u2026' : clean || id)
  }

  const unfinished = []
  for (const [id, description] of launched) {
    // A missing or malformed sidecar must not prevent resuming the main session.
    const metadata = await readMetadata(id).catch(() => null)
    if (metadata?.status !== 'running' || metadata.teamName) continue
    unfinished.push({ id: escapeXml(id), description: escapeXml(description) })
  }
  if (!unfinished.length) return []
  const summary = unfinished.length === 1
    ? `Background agent "${unfinished[0]!.description}" has no completion record from the previous session.`
    : `${unfinished.length} background agents didn't finish before the previous session ended: ` +
      unfinished.map(({ id, description }) => `"${description}" (${id})`).join(', ') + '.'
  return [createUserMessage({
    isMeta: true,
    origin: { kind: 'task-notification' },
    content: [
      '<task-notification>',
      ...unfinished.map(({ id }) => `<task-id>${id}</task-id>`),
      '<status>stopped</status>',
      `<summary>${summary}</summary>`,
      '<note>Check the saved work before assuming a task finished. To resume an agent, use SendMessage with its task ID.</note>',
      '</task-notification>',
    ].join('\n'),
  })]
}
