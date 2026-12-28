import { constants } from 'node:fs'

// Windows Bun 1.3.10 exposes the Windows constants but interprets numeric
// open/openSync flags as Linux bits. In particular, 'a' is not a substitute
// for append without create when a transcript has been deleted.
const bunWindows = process.platform === 'win32' && process.versions.bun === '1.3.10'
export const appendFlag = bunWindows ? 0x400 : constants.O_APPEND
export const createFlag = bunWindows ? 0x40 : constants.O_CREAT
