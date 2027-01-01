import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { expandGlobPattern } from '@anthropic-ai/sandbox-runtime/dist/sandbox/sandbox-utils.js'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tryParseShellCommand } from '../bash/shellQuote.js'
import {
  cleanupBwrapMountPoints,
  wrapCommandWithSandboxLinux,
} from '@anthropic-ai/sandbox-runtime/dist/sandbox/linux-sandbox-utils.js'

test.skipIf(process.platform === 'win32')('Linux read globs preserve bracketed route names and valid character classes', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'linux-routes-')))
  try {
    for (const name of ['a', 'b', 'c', '[ab]', '[user-id]']) {
      mkdirSync(join(root, name))
      writeFileSync(join(root, name, 'key'), 'fixture')
    }
    const paths = (name: string) => expandGlobPattern(join(root, name, '*')).sort()
    expect(paths('[user-id]')).toEqual([join(root, '[user-id]', 'key')])
    expect(paths('[ab]')).toEqual(['[ab]', 'a', 'b'].map(name => join(root, name, 'key')))
    expect(paths('[a-b]')).toEqual(['a', 'b'].map(name => join(root, name, 'key')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test.skipIf(process.platform === 'win32')('Linux protects config links and their targets without mounting on links', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'linux-links-')))
  const config = join(root, '.moss')
  const target = join(root, 'real')
  const link = join(config, 'hooks')
  try {
    mkdirSync(config)
    mkdirSync(target)
    symlinkSync('../real', link)
    const command = await wrapCommandWithSandboxLinux({
      command: 'true',
      binShell: 'sh',
      needsNetworkRestriction: false,
      allowAllUnixSockets: true,
      writeConfig: { allowOnly: [root], denyWithinAllow: [link] },
    })
    try {
      const args = tryParseShellCommand(command)
      if (!args.success) throw new Error(args.error)
      expect(args.tokens).not.toContain(link)
      for (const dir of [config, target]) {
        const i = args.tokens.indexOf(dir)
        expect(args.tokens.slice(i - 1, i + 2)).toEqual(['--ro-bind', dir, dir])
      }
      expect(args.tokens[args.tokens.indexOf(root) - 1]).toBe('--bind')
    } finally {
      cleanupBwrapMountPoints()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test.skipIf(process.platform === 'win32')('Linux sandbox invokes the bundled apply-seccomp helper', async () => {
  const wrapper = await wrapCommandWithSandboxLinux({
    command: 'true',
    binShell: 'sh',
    needsNetworkRestriction: false,
    allowAllUnixSockets: false,
    writeConfig: { allowOnly: [tmpdir()], denyWithinAllow: [] },
  })
  try {
    expect(wrapper).toContain('apply-seccomp')
  } finally {
    cleanupBwrapMountPoints()
  }
})

function lastArgument(command: string) {
  const parsed = tryParseShellCommand(command)
  if (!parsed.success) throw new Error(parsed.error)
  const last = parsed.tokens.at(-1)
  if (typeof last !== 'string') throw new Error('Missing script argument')
  return last
}

test.skipIf(process.platform === 'win32')('Linux sandbox keeps nested write denies from exposing hidden files', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'linux-mounts-')))
  const hidden = join(root, 'hidden')
  const child = join(hidden, 'child')
  const missing = join(root, 'missing')
  mkdirSync(child, { recursive: true })
  try {
    for (const [readonly, grant] of [[root, root], [child, root], [child, hidden]] as const) {
      const wrapper = await wrapCommandWithSandboxLinux({
        command: 'true',
        binShell: 'sh',
        needsNetworkRestriction: false,
        allowAllUnixSockets: true,
        readConfig: { denyOnly: [hidden], allowWithinDeny: [] },
        writeConfig: { allowOnly: [root, grant], denyWithinAllow: [missing, readonly] },
      })
      try {
        const args = tryParseShellCommand(wrapper)
        if (!args.success) throw new Error(args.error)
        const mask = args.tokens.indexOf('--tmpfs')
        expect(mask).toBeGreaterThan(0)
        if (grant === hidden) {
          expect(args.tokens.slice(mask)).toContain(child)
          expect(args.tokens.lastIndexOf(child)).toBeGreaterThan(args.tokens.lastIndexOf(hidden))
        } else {
          expect(args.tokens.slice(mask)).not.toContain(child)
        }
        if (readonly === root) expect(args.tokens).not.toContain(missing)
      } finally {
        cleanupBwrapMountPoints()
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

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
