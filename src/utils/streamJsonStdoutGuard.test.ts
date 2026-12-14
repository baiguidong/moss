import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

test('stream-json stdout decodes byte fragments across writes and flushes the decoder at shutdown', async () => {
  const guard = fileURLToPath(new URL('./streamJsonStdoutGuard.ts', import.meta.url))
  const cleanup = fileURLToPath(new URL('./cleanupRegistry.ts', import.meta.url))
  const child = Bun.spawn([process.execPath, '-e', `
    import { installStreamJsonStdoutGuard } from ${JSON.stringify(guard)}
    import { runCleanupFunctions } from ${JSON.stringify(cleanup)}
    installStreamJsonStdoutGuard()
    const bytes = Buffer.from(JSON.stringify({ text: '中文😀' }) + '\\n')
    for (const byte of bytes) process.stdout.write(Uint8Array.of(byte))
    process.stdout.write('diagnostic ')
    process.stdout.write(Uint8Array.of(0xe4, 0xb8))
    await runCleanupFunctions()
  `], { stdout: 'pipe', stderr: 'pipe' })
  const [output, diagnostic, code] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ])
  expect(code).toBe(0)
  expect(output).toBe('{"text":"中文😀"}\n')
  expect(diagnostic).toBe('[stdout-guard] diagnostic \uFFFD\n')
})
