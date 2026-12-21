import { isEnvTruthy } from '../../utils/envUtils.js'

export async function readMcpConfig(
  input: AsyncIterable<string | Buffer> & { isTTY?: boolean } = process.stdin,
  childSession = isEnvTruthy(process.env.CLAUDE_CODE_CHILD_SESSION),
): Promise<string> {
  if (childSession) {
    throw new Error('Run this command outside the session. The permission prompt cannot show the server supplied on stdin.')
  }
  const chunks: Buffer[] = []
  let size = 0
  if (!input.isTTY) {
    for await (const chunk of input) {
      const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      size += bytes.length
      if (size > 1048576) throw new Error('The JSON on stdin is over the limit of 1 MiB.')
      chunks.push(bytes)
    }
  }
  const json = Buffer.concat(chunks, size).toString('utf8')
  if (!json.trim()) throw new Error('There is no JSON on stdin. Pipe it in or pass it as an argument.')
  return json
}
