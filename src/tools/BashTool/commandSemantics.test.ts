import { expect, test } from 'bun:test'
import { interpretCommandResult } from './commandSemantics.js'

test('MCP Bash directs callers to the output path without promising notifications', async () => {
  const { getSimplePrompt } = await import('./prompt.js')
  const mcp = getSimplePrompt('mcp')
  expect(mcp).toContain('backgroundOutputPath')
  expect(mcp).not.toContain('be notified')
  expect(getSimplePrompt()).toContain('be notified')
})

test('nested instructions follow only a single explicit file view', async () => {
  const { singleFileView } = await import('./commandSemantics.js')
  for (const command of [
    'cat a', 'head -n 3 a', 'tail -2 a', "sed -n '1,2p' a", 'grep BODY a',
  ]) expect(singleFileView(command)).toBe('a')
  expect(singleFileView("cat 'folder/my file'")).toBe('folder/my file')
  for (const command of [
    'cat a b', 'cat a | head', 'cat a > b', 'cat *.ts', 'cat "$FILE"',
    'cat -', 'cat < a', 'head -n 5', 'tail -f a', 'grep -c BODY a',
    'grep -r BODY a', 'sed s/a/b/ a', "sed -i -n '1p' a", 'cat a\ncat b',
  ]) expect(singleFileView(command)).toBeUndefined()
})

test('cat with inline input does not count as reading a file', async () => {
  const { isSearchOrReadBashCommand: classify } = await import('./BashTool.js')
  for (const command of [
    'cat <<EOF\nhello\nEOF',
    "cat > new.txt <<'EOF'\nhello\nEOF",
    'cat >> new.txt <<EOF\nhello\nEOF',
  ]) {
    expect(classify(command).isRead).toBe(false)
  }
  expect(classify("cat 'notes<<1'").isRead).toBe(true)
})

test('file writes and deletes do not collapse into read or search summaries', async () => {
  const { isSearchOrReadBashCommand: classify } = await import('./BashTool.js')
  for (const command of [
    'cat a > b', 'cat a >> b', 'cat a 2>errors', 'ls > files',
    'sort -o b a', 'sort -ob a', 'sort --output=b a', 'sort --output b a',
    'find . -name a -delete', 'cat a | sort -o b', 'find . | grep a > b',
  ]) {
    expect(classify(command)).toEqual({ isRead: false, isSearch: false, isList: false })
  }
  for (const command of ['cat a', 'cat a 2>&1', 'cat a 2>/dev/null', 'cat a > /dev/null', 'sort a', 'sort -- -old']) {
    expect(classify(command).isRead).toBe(true)
  }
  expect(classify('find . -name a').isSearch).toBe(true)
})

test('sleep with arguments stays in the foreground only when it leads the command', async () => {
  const { isAutobackgroundingAllowed } = await import('./BashTool.js')
  for (const command of ['sleep 3', 'sleep 3 && echo done', '  sleep\t2']) {
    expect(isAutobackgroundingAllowed(command)).toBe(false)
  }
  for (const command of ['echo first && sleep 3', "sh -c 'sleep 3'", 'sleeper 1']) {
    expect(isAutobackgroundingAllowed(command)).toBe(true)
  }
})

test('distinguishes a killed process from an ordinary search exit code', () => {
  for (const command of ['grep missing fixture', 'diff a b']) {
    expect(interpretCommandResult(command, 1, '', '', 'SIGKILL')).toEqual({ isError: true })
    expect(interpretCommandResult(command, 1, '', '').isError).toBe(false)
  }
})

test('interprets simple assignment prefixes for search and diff commands', () => {
  for (const command of [
    'LC_ALL=C grep missing file', 'A= B=/tmp/a rg missing file', 'LC_ALL=C diff a b',
    'LC_ALL=C git diff --exit-code', 'git -C . diff --quiet', 'true | LC_ALL=C grep missing',
    'A=foo#bar grep missing', 'A=中文 grep missing', 'true; LC_ALL=C grep missing', 'false || LC_ALL=C grep missing',
  ]) {
    expect(interpretCommandResult(command, 1, '', '').isError).toBe(false)
    expect(interpretCommandResult(command, 2, '', '').isError).toBe(true)
  }
  for (const command of [
    'true && LC_ALL=C grep missing', 'LC_ALL=C grep missing && echo done', 'A=1 false',
    "A='x y' grep missing", 'A=$PWD grep missing', 'A=x\\y grep missing', 'env A=1 grep missing', 'git config --get diff',
  ]) expect(interpretCommandResult(command, 1, '', '').isError).toBe(true)
})
