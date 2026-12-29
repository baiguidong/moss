import { expect, test } from 'bun:test'
import { gitBashDescendants } from './gitBashTree.js'

const rows = [
  ' PID PPID PGID WINPID TTY UID STIME COMMAND',
  ' 33 32 31 430 ? 1 12:00:01 /usr/bin/node',
  ' 31 1 31 410 ? 1 12:00:00 /usr/bin/bash',
  ' 32 31 31 420 ? 1 12:00:01 /usr/bin/bash',
  ' 41 1 41 510 ? 1 12:00:01 /usr/bin/bash',
  ' 42 41 41 520 ? 1 12:00:02 /usr/bin/node',
].join('\n')

test('Git Bash descendants use MSYS parent links and return only native task PIDs', () => {
  expect(gitBashDescendants(rows, 31).sort()).toEqual([420, 430])
  expect(gitBashDescendants(rows, 41)).toEqual([520])
  expect(gitBashDescendants(rows, 999)).toEqual([])
  expect(gitBashDescendants('unexpected format', 410)).toEqual([])
})
