import React, { useEffect, useState } from 'react';
import type { CommandResultDisplay } from 'src/commands.js';
import { logEvent } from 'src/services/analytics/index.js';
import { logForDebugging } from 'src/utils/debug.js';
import { Box, Text } from '../ink.js';
import { getPlansDirectory } from '../utils/plans.js';
import { setCwd } from '../utils/Shell.js';
import { cleanupWorktree, getCurrentWorktreeSession, inspectWorktreeForExit, keepWorktree, killTmuxSession } from '../utils/worktree.js';
import { Select } from './CustomSelect/select.js';
import { Dialog } from './design-system/Dialog.js';
import { Spinner } from './Spinner.js';

// Inline require breaks the cycle this file would otherwise close:
// sessionStorage → commands → exit → ExitFlow → here. All call sites
// are inside callbacks, so the lazy require never sees an undefined import.
function recordWorktreeExit(): void {
  /* eslint-disable @typescript-eslint/no-require-imports */
  ;
  (require('../utils/sessionStorage.js') as typeof import('../utils/sessionStorage.js')).saveWorktreeState(null);
  /* eslint-enable @typescript-eslint/no-require-imports */
}
type Props = {
  onDone: (result?: string, options?: {
    display?: CommandResultDisplay;
  }) => void;
  onCancel?: () => void;
};
export function WorktreeExitDialog({
  onDone,
  onCancel
}: Props): React.ReactNode {
  const [status, setStatus] = useState<'loading' | 'asking' | 'keeping' | 'removing' | 'stale' | 'done'>('loading');
  const [changedFiles, setChangedFiles] = useState<number | null>(null);
  const [commitCount, setCommitCount] = useState<number | null>(null);
  const [resultMessage, setResultMessage] = useState<string | undefined>();
  // A pending exit must never switch to a different worktree on re-render.
  const [worktreeSession] = useState(getCurrentWorktreeSession);
  useEffect(() => {
    let cancelled = false;
    async function loadChanges() {
      if (worktreeSession) {
        const summary = await inspectWorktreeForExit(worktreeSession);
        if (cancelled) return;
        if (getCurrentWorktreeSession() !== worktreeSession) {
          setStatus('stale');
          return;
        }
        setChangedFiles(summary.changedFiles);
        setCommitCount(summary.commits);
        if (summary.changedFiles === 0 && summary.commits === 0) {
          setStatus('removing');
          let retainedBranch: string | undefined;
          void cleanupWorktree({
            expectedSession: worktreeSession,
            interactiveExit: true,
            onBranchDeleteFailure: branch => { retainedBranch = branch; }
          }).then(exitCwd => {
            setCwd(exitCwd);
            recordWorktreeExit();
            getPlansDirectory.cache.clear?.();
            setResultMessage(retainedBranch
              ? `Worktree removed. Git could not delete branch ${retainedBranch}. Check the branch before deleting it manually.`
              : 'Worktree removed (no changes)');
          }).catch(error => {
            logForDebugging(`Failed to clean up worktree: ${error}`, {
              level: 'error'
            });
            setResultMessage(`Worktree cleanup failed. Check for remaining files at ${worktreeSession.worktreePath}.`);
          }).then(() => {
            setStatus('done');
          });
          return;
        } else {
          setStatus('asking');
        }
      }
    }
    void loadChanges();
    return () => { cancelled = true; };
  }, [worktreeSession]);
  useEffect(() => {
    if (!worktreeSession) {
      onDone('No active worktree session found', { display: 'system' });
    } else if (status === 'stale') {
      if (onCancel) onCancel();
      else onDone('Worktree session changed. No worktree was removed.');
    } else if (status === 'done') {
      onDone(resultMessage);
    }
  }, [worktreeSession, status, onCancel, onDone, resultMessage]);
  if (!worktreeSession || status === 'done' || status === 'stale') return null;
  if (status === 'loading') {
    return <Box flexDirection="row" marginY={1}>
        <Spinner />
        <Text>Checking worktree files and commits…</Text>
      </Box>;
  }
  function handleSelect(value: string) {
    if (getCurrentWorktreeSession() !== worktreeSession) {
      setStatus('stale');
      return;
    }
    void exitWorktree(value).catch(error => {
      logForDebugging(`Failed to exit worktree: ${error}`, { level: 'error' });
      setResultMessage('Worktree exit failed. Check the worktree before retrying.');
      setStatus('done');
    });
  }
  async function exitWorktree(value: string) {
    if (!worktreeSession) return;
    const hasTmux = Boolean(worktreeSession.tmuxSessionName);
    if (value === 'keep' || value === 'keep-with-tmux') {
      setStatus('keeping');
      logEvent('tengu_worktree_kept', {
        commits: commitCount,
        changed_files: changedFiles
      });
      setCwd(await keepWorktree());
      recordWorktreeExit();
      getPlansDirectory.cache.clear?.();
      if (hasTmux) {
        setResultMessage(`Worktree kept. Your work is saved at ${worktreeSession.worktreePath} on branch ${worktreeSession.worktreeBranch}. Reattach to tmux session with: tmux attach -t ${worktreeSession.tmuxSessionName}`);
      } else {
        setResultMessage(`Worktree kept. Your work is saved at ${worktreeSession.worktreePath} on branch ${worktreeSession.worktreeBranch}`);
      }
      setStatus('done');
    } else if (value === 'keep-kill-tmux') {
      setStatus('keeping');
      logEvent('tengu_worktree_kept', {
        commits: commitCount,
        changed_files: changedFiles
      });
      if (worktreeSession.tmuxSessionName) {
        await killTmuxSession(worktreeSession.tmuxSessionName);
      }
      setCwd(await keepWorktree());
      recordWorktreeExit();
      getPlansDirectory.cache.clear?.();
      setResultMessage(`Worktree kept at ${worktreeSession.worktreePath} on branch ${worktreeSession.worktreeBranch}. Tmux session terminated.`);
      setStatus('done');
    } else if (value === 'remove' || value === 'remove-with-tmux') {
      setStatus('removing');
      const current = await inspectWorktreeForExit(worktreeSession);
      if (getCurrentWorktreeSession() !== worktreeSession) {
        setStatus('stale');
        return;
      }
      if (changedFiles === null || commitCount === null ||
          current.changedFiles !== changedFiles || current.commits !== commitCount) {
        setResultMessage('Worktree kept. Review the current files and commits before removing it.');
        setStatus('done');
        return;
      }
      logEvent('tengu_worktree_removed', {
        commits: commitCount,
        changed_files: changedFiles
      });
      if (worktreeSession.tmuxSessionName) {
        await killTmuxSession(worktreeSession.tmuxSessionName);
      }
      let retainedBranch: string | undefined;
      try {
        setCwd(await cleanupWorktree({
          discardChanges: true,
          expectedSession: worktreeSession,
          onBranchDeleteFailure: branch => { retainedBranch = branch; }
        }));
        recordWorktreeExit();
        getPlansDirectory.cache.clear?.();
      } catch (error) {
        logForDebugging(`Failed to clean up worktree: ${error}`, {
          level: 'error'
        });
        setResultMessage(`Worktree cleanup failed. Check for remaining files at ${worktreeSession.worktreePath}.`);
        setStatus('done');
        return;
      }
      const tmuxNote = hasTmux ? ' Tmux session terminated.' : '';
      if (retainedBranch) {
        const discarded = changedFiles > 0 ? ' Uncommitted changes were discarded.' : '';
        setResultMessage(`Worktree removed.${discarded} Git could not delete branch ${retainedBranch}. Check the branch before deleting it manually.${tmuxNote}`);
      } else if (commitCount > 0 && changedFiles > 0) {
        setResultMessage(`Worktree removed. ${commitCount} ${commitCount === 1 ? 'commit' : 'commits'} and uncommitted changes were discarded.${tmuxNote}`);
      } else if (commitCount > 0) {
        setResultMessage(`Worktree removed. ${commitCount} ${commitCount === 1 ? 'commit' : 'commits'} on ${worktreeSession.worktreeBranch} ${commitCount === 1 ? 'was' : 'were'} discarded.${tmuxNote}`);
      } else if (changedFiles > 0) {
        setResultMessage(`Worktree removed. Uncommitted changes were discarded.${tmuxNote}`);
      } else {
        setResultMessage(`Worktree removed.${tmuxNote}`);
      }
      setStatus('done');
    }
  }
  if (status === 'keeping') {
    return <Box flexDirection="row" marginY={1}>
        <Spinner />
        <Text>Keeping worktree…</Text>
      </Box>;
  }
  if (status === 'removing') {
    return <Box flexDirection="row" marginY={1}>
        <Spinner />
        <Text>Removing worktree…</Text>
      </Box>;
  }
  const branchName = worktreeSession.worktreeBranch;
  const hasUncommitted = changedFiles !== null && changedFiles > 0;
  const hasCommits = commitCount !== null && commitCount > 0;
  const incomplete = changedFiles === null || commitCount === null;
  let subtitle = '';
  if (incomplete) {
    const files = changedFiles === null ? 'an unknown number of uncommitted files' : `${changedFiles} uncommitted ${changedFiles === 1 ? 'file' : 'files'}`;
    const commits = commitCount === null ? 'an unknown number of commits' : `${commitCount} ${commitCount === 1 ? 'commit' : 'commits'}`;
    subtitle = `Git could not finish checking the worktree. You have ${files} and ${commits}. Keep the worktree and review it before removing it.`;
  } else if (hasUncommitted && hasCommits) {
    subtitle = `You have ${changedFiles} uncommitted ${changedFiles === 1 ? 'file' : 'files'} and ${commitCount} ${commitCount === 1 ? 'commit' : 'commits'} on ${branchName}. All will be lost if you remove.`;
  } else if (hasUncommitted) {
    subtitle = `You have ${changedFiles} uncommitted ${changedFiles === 1 ? 'file' : 'files'}. These will be lost if you remove the worktree.`;
  } else if (hasCommits) {
    subtitle = `You have ${commitCount} ${commitCount === 1 ? 'commit' : 'commits'} on ${branchName}. The branch will be deleted if you remove the worktree.`;
  } else {
    subtitle = 'You are working in a worktree. Keep it to continue working there, or remove it to clean up.';
  }
  function handleCancel() {
    if (onCancel) {
      // Abort exit and return to the session
      onCancel();
      return;
    }
    // Fallback: treat Escape as "keep" if no onCancel provided
    void handleSelect('keep');
  }
  const removeDescription = hasUncommitted || hasCommits ? 'All changes and commits will be lost.' : 'Clean up the worktree directory.';
  const hasTmuxSession = Boolean(worktreeSession.tmuxSessionName);
  const options = hasTmuxSession ? [{
    label: 'Keep worktree and tmux session',
    value: 'keep-with-tmux',
    description: `Stays at ${worktreeSession.worktreePath}. Reattach with: tmux attach -t ${worktreeSession.tmuxSessionName}`
  }, {
    label: 'Keep worktree, kill tmux session',
    value: 'keep-kill-tmux',
    description: `Keeps worktree at ${worktreeSession.worktreePath}, terminates tmux session.`
  }, {
    label: 'Remove worktree and tmux session',
    value: 'remove-with-tmux',
    description: removeDescription
  }] : [{
    label: 'Keep worktree',
    value: 'keep',
    description: `Stays at ${worktreeSession.worktreePath}`
  }, {
    label: 'Remove worktree',
    value: 'remove',
    description: removeDescription
  }];
  const defaultValue = hasTmuxSession ? 'keep-with-tmux' : 'keep';
  return <Dialog title="Exiting worktree session" subtitle={subtitle} onCancel={handleCancel}>
      <Select defaultFocusValue={defaultValue} options={incomplete ? options.filter(option => option.value.startsWith('keep')) : options} onChange={handleSelect} />
    </Dialog>;
}
