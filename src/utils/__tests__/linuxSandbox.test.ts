import { expect, test } from 'bun:test'
import { tryParseShellCommand } from '../bash/shellQuote.js'
import {
  cleanupBwrapMountPoints,
  wrapCommandWithSandboxLinux,
} from '@anthropic-ai/sandbox-runtime/dist/sandbox/linux-sandbox-utils.js'

function lastArgument(command: string) {
  const parsed = tryParseShellCommand(command)
  if (!parsed.success) throw new Error(parsed.error)
  const last = parsed.tokens.at(-1)
  if (typeof last !== 'string') throw new Error('Missing script argument')
  return last
}

for (const binShell of ['zsh', 'bash']) {
  test.skipIf(!Bun.which(binShell) || process.platform === 'win32')(
    `Linux proxy cleanup preserves ${binShell} command status`,
    async () => {
      for (const status of [42, 0]) {
        const wrapper = await wrapCommandWithSandboxLinux({
          command: 'sh -c "exit ' + status + '"',
          binShell,
          needsNetworkRestriction: true,
          httpSocketPath: '/dev/null',
          socksSocketPath: '/dev/null',
          allowAllUnixSockets: true,
        })
        try {
          const proxy = lastArgument(lastArgument(wrapper))
          // Run just the generated proxy script with inert local listeners.
          const script = 'socat() { :; }\n' + proxy
          const child = Bun.spawnSync([binShell, '-c', script])
          expect(child.exitCode).toBe(status)
        } finally {
          cleanupBwrapMountPoints()
        }
      }
    },
  )
}
