import type { Command } from '../commands.js'
import { getIsNonInteractiveSession } from '../bootstrap/state.js'
import { checkHasTrustDialogAccepted } from '../utils/config.js'
import { getCwd, getSessionOriginalCwd } from '../utils/cwd.js'
import { isBareMode } from '../utils/envUtils.js'
import { findGitRoot, gitExe } from '../utils/git.js'
import { matchingRuleForInput } from '../utils/permissions/filesystem.js'
import { isSettingSourceEnabled } from '../utils/settings/constants.js'
import { localReviewPrompt } from './localReview.js'

const review: Command = {
  type: 'prompt',
  name: 'review',
  aliases: ['code-review'],
  description: 'Review local branch changes, a Git range, a path, or a pull request',
  progressMessage: 'reviewing changes',
  contentLength: 0,
  source: 'builtin',
  async getPromptForCommand(args, context) {
    const cwd = getCwd()
    let skipRules: string | undefined
    if (isBareMode() || !isSettingSourceEnabled('projectSettings')) {
      skipRules = 'project instructions are disabled'
    } else if (findGitRoot(cwd) !== findGitRoot(getSessionOriginalCwd())) {
      skipRules = 'the session started in a different repository'
    } else if (!getIsNonInteractiveSession() && !checkHasTrustDialogAccepted()) {
      skipRules = 'the workspace is not trusted'
    }
    const permissions = context.getAppState().toolPermissionContext
    const text = await localReviewPrompt(args.trim(), {
      cwd, git: gitExe(), skipRules, signal: context.abortController.signal,
      canRead: path => !matchingRuleForInput(path, permissions, 'read', 'deny') &&
        !matchingRuleForInput(path, permissions, 'read', 'ask'),
    })
    return [{ type: 'text', text }]
  },
}

export default review
