import { execa } from 'execa'

export async function runParserProcess(
  executable: string,
  args: string[],
  input: string | undefined,
  timeout: number,
) {
  const child = execa(executable, args, { input, timeout, reject: false })
  if (process.platform !== 'win32') return child

  // Execa terminates the parser at the deadline, but can keep waiting for
  // inherited handles. Give it a short drain period before closing our pipes.
  const drain = setTimeout(() => {
    child.stdout?.destroy()
    child.stderr?.destroy()
  }, timeout + 100)
  try {
    return await child
  } finally {
    clearTimeout(drain)
  }
}
