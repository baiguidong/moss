import type { ModelName } from '../utils/model/model.js'

/** JSON payload passed to a configured status-line command. */
export type StatusLineCommandInput = {
  session_id?: string
  session_name?: string
  model: { id: ModelName; display_name: string }
  workspace: {
    current_dir: string
    project_dir: string
    added_dirs: string[]
    /** Name of a linked Git worktree. Omitted for the main worktree. */
    git_worktree?: string
  }
  version: string
  output_style: { name: string }
  cost: {
    total_cost_usd: number
    total_duration_ms: number
    total_api_duration_ms: number
    total_lines_added: number
    total_lines_removed: number
  }
  context_window: {
    total_input_tokens: number
    total_output_tokens: number
    context_window_size: number
    current_usage: unknown
    used_percentage: number
    remaining_percentage: number
  }
  exceeds_200k_tokens: boolean
  rate_limits?: Record<string, unknown>
  vim?: { mode: string }
  agent?: { name: string }
  remote?: { session_id: string }
  worktree?: {
    name: string
    path: string
    branch?: string
    original_cwd: string
    original_branch?: string
  }
}
