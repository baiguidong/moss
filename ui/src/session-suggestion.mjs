import { createHash } from 'node:crypto';

export function suggestionSessionId(sessionId, toolUseId) {
  // The same source call can be replayed across windows or after a restart.
  const id = createHash('sha256').update(JSON.stringify(['suggestSession', sessionId, toolUseId])).digest('hex');
  return [id.slice(0, 8), id.slice(8, 12), '8' + id.slice(13, 16), 'a' + id.slice(17, 20), id.slice(20, 32)].join('-');
}

export function findSessionSuggestion(history, toolUseId) {
  let suggestion;
  for (const event of history) {
    if (event.isSidechain || event.parent_tool_use_id || !Array.isArray(event.message?.content)) continue;
    for (const block of event.message.content) {
      if (event.type === 'assistant' && block.type === 'tool_use' && block.name === 'suggestSession' && block.id === toolUseId) {
        const title = typeof block.input?.title === 'string' && block.input.title.trim();
        const prompt = typeof block.input?.prompt === 'string' && block.input.prompt.trim();
        if (title && prompt && prompt.length <= 1500) suggestion = { title, prompt };
      }
      if (suggestion && event.type === 'user' && block.type === 'tool_result' && block.tool_use_id === toolUseId) {
        return block.is_error ? undefined : suggestion;
      }
    }
  }
}
