import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLSPServerInstance } from './LSPServerInstance.js'

test.each([0, 1])('an LSP that exits with code %i during initialize fails promptly', async code => {
  const server = createLSPServerInstance('fixture', {
    command: process.execPath,
    args: ['-e', `
      let input = ''
      process.stdin.on('data', chunk => {
        input += chunk
        if (input.includes('"initialize"')) process.exit(${code})
      })
      setTimeout(() => process.exit(1), 4000)
    `],
    extensionToLanguage: { '.test472': 'fixture' },
    startupTimeout: 3000,
  })
  await expect(server.start()).rejects.toThrow(/exited|closed/i)
}, 8000)

test('silent initialization times out and stops the uninitialized process', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsp-silent-'))
  const pidFile = join(dir, 'pid')
  const server = createLSPServerInstance('silent', {
    command: process.execPath,
    args: ['-e', `
      require('node:fs').writeFileSync(process.env.PID_FILE, String(process.pid))
      process.stdin.resume()
      setTimeout(() => process.exit(1), 8000)
    `],
    env: { PID_FILE: pidFile },
    extensionToLanguage: { '.test472': 'fixture' },
    startupTimeout: 1500,
  })
  try {
    await expect(server.start()).rejects.toThrow(/timed out after 1500ms/)
    const pid = Number(await readFile(pidFile, 'utf8'))
    for (let i = 0; i < 30; i++) {
      try {
        process.kill(pid, 0)
      } catch {
        return
      }
      await Bun.sleep(50)
    }
    throw new Error('Silent server remained alive after timeout')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}, 10000)

test('an initialized LSP still responds and shuts down normally', async () => {
  const server = createLSPServerInstance('healthy', {
    command: process.execPath,
    args: ['-e', `
      const rpc = require('vscode-jsonrpc/node.js')
      const connection = rpc.createMessageConnection(process.stdin, process.stdout)
      connection.onRequest('initialize', () => ({capabilities: {}}))
      connection.onRequest('shutdown', () => null)
      connection.onNotification('exit', () => process.exit(0))
      connection.listen()
      setTimeout(() => process.exit(1), 6000)
    `],
    extensionToLanguage: { '.test472': 'fixture' },
    startupTimeout: 3000,
  })
  await server.start()
  expect(server.state).toBe('running')
  await server.stop()
  expect(server.state).toBe('stopped')
}, 9000)
