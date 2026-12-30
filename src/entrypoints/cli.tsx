import { feature } from 'bun:bundle';
import { version } from '../../package.json';

// Bugfix for corepack auto-pinning, which adds yarnpkg to peoples' package.jsons
// eslint-disable-next-line custom-rules/no-top-level-side-effects
process.env.COREPACK_ENABLE_AUTO_PIN = '0';

// Terminal dependencies read the color level during module initialization.
if (Number.parseInt(process.env.FORCE_COLOR ?? '', 10) < 0) {
  process.env.FORCE_COLOR = '0';
}

/**
 * Bootstrap entrypoint - checks for special flags before loading the full CLI.
 * All imports are dynamic to minimize module evaluation for fast paths.
 * The version check does not load the CLI runtime.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);

  // Fast-path for --version/-v: zero module loading needed
  if (args.length === 1 && (args[0] === '--version' || args[0] === '-v' || args[0] === '-V')) {
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log(`${version} (Moss)`);
    return;
  }

  // Runtime imports resolve the working directory during initialization.
  try {
    process.cwd();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    process.stderr.write('The current directory no longer exists. Start Moss from an existing directory.\n');
    process.exit(1);
  }

  // For all other paths, load the startup profiler
  const {
    profileCheckpoint
  } = await import('../utils/startupProfiler.js');
  profileCheckpoint('cli_entry');

  // These launchers run before the normal option parser and cannot read
  // settings or permissions sent in a stream-json initialize request.
  const separator = args.indexOf('--');
  const options = separator === -1 ? args : args.slice(0, separator);
  const background = options.includes('--bg') || options.includes('--background');
  const tmuxWorktree =
    (options.includes('--tmux') || options.includes('--tmux=classic')) &&
    options.some(arg => arg === '-w' || arg === '--worktree' || arg.startsWith('--worktree='));
  if (options.includes('--await-initialize') && (background || tmuxWorktree)) {
    console.error(
      'Error: --await-initialize cannot be combined with --bg, --background or --worktree --tmux. ' +
      'These launchers cannot read the initialize request. Nothing was started. ' +
      'Remove --await-initialize and pass settings and permissions as CLI options.',
    );
    process.exit(1);
  }

  // Fast-path for `claude ps|logs|attach|kill` and `--bg`/`--background`.
  // Session management against the ~/.moss/sessions/ registry. Flag
  // literals are inlined so bg.js only loads when actually dispatching.
  if (feature('BG_SESSIONS') && (args[0] === 'ps' || args[0] === 'logs' || args[0] === 'attach' || args[0] === 'kill' || background)) {
    profileCheckpoint('cli_bg_path');
    const {
      enableConfigs
    } = await import('../utils/config.js');
    enableConfigs();
    const bg = await import('../cli/bg.js');
    switch (args[0]) {
      case 'ps':
        await bg.psHandler(args.slice(1));
        break;
      case 'logs':
        await bg.logsHandler(args[1]);
        break;
      case 'attach':
        await bg.attachHandler(args[1]);
        break;
      case 'kill':
        await bg.killHandler(args[1]);
        break;
      default:
        await bg.handleBgFlag(args);
    }
    return;
  }

  // Fast-path for template job commands.
  if (feature('TEMPLATES') && (args[0] === 'new' || args[0] === 'list' || args[0] === 'reply')) {
    profileCheckpoint('cli_templates_path');
    const {
      templatesMain
    } = await import('../cli/handlers/templateJobs.js');
    await templatesMain(args);
    // process.exit (not return) — mountFleetView's Ink TUI can leave event
    // loop handles that prevent natural exit.
    // eslint-disable-next-line custom-rules/no-process-exit
    process.exit(0);
  }

  // Fast-path for --worktree --tmux: exec into tmux before loading full CLI
  if (tmuxWorktree) {
    profileCheckpoint('cli_tmux_worktree_fast_path');
    const {
      enableConfigs
    } = await import('../utils/config.js');
    enableConfigs();
    const {
      isWorktreeModeEnabled
    } = await import('../utils/worktreeModeEnabled.js');
    if (isWorktreeModeEnabled()) {
      const {
        execIntoTmuxWorktree
      } = await import('../utils/worktree.js');
      const result = await execIntoTmuxWorktree(args);
      if (result.handled) {
        return;
      }
      // If not handled (e.g., error), fall through to normal CLI
      if (result.error) {
        const {
          exitWithError
        } = await import('../utils/process.js');
        exitWithError(result.error);
      }
    }
  }

  // Redirect common update flag mistakes to the update subcommand
  if (args.length === 1 && (args[0] === '--update' || args[0] === '--upgrade')) {
    process.argv = [process.argv[0]!, process.argv[1]!, 'update'];
  }

  // --bare: set SIMPLE early so gates fire during module eval / commander
  // option building (not just inside the action handler).
  if (args.includes('--bare')) {
    process.env.CLAUDE_CODE_SIMPLE = '1';
  }

  // No special flags detected, load and run the full CLI
  const {
    startCapturingEarlyInput
  } = await import('../utils/earlyInput.js');
  startCapturingEarlyInput();
  profileCheckpoint('cli_before_main_import');
  const {
    main: cliMain
  } = await import('../main.js');
  profileCheckpoint('cli_after_main_import');
  await cliMain();
  profileCheckpoint('cli_after_main_complete');
}

// eslint-disable-next-line custom-rules/no-top-level-side-effects
void main().catch(async (error: unknown) => {
  const details = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`Moss failed to start: ${details}\n`);

  try {
    const { gracefulShutdown } = await import('../utils/gracefulShutdown.js');
    await gracefulShutdown(1);
  } finally {
    // Imports can fail before shutdown is available. Always release early
    // input capture and exit, even when initialization left live watchers.
    try {
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
    } finally {
      // eslint-disable-next-line custom-rules/no-process-exit
      process.exit(1);
    }
  }
});
