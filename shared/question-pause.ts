export const QUESTION_PAUSE_RESULT =
  '[Tool call skipped: the turn paused before this call ran. Nothing refused it and it had no effects; re-run it if still needed.]'

export function isQuestionPause(result?: { isError?: boolean; content: string; rawContent?: unknown }) {
  return result?.isError && (result.rawContent === QUESTION_PAUSE_RESULT || result.content === QUESTION_PAUSE_RESULT)
}
