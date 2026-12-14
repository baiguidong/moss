import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { FileReadTool } from './FileReadTool.js'

test('Read routes binary document and image extensions before decoding text', async () => {
  const context = {
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as ToolUseContext
  for (const ext of ['xlsm', 'epub', 'PARQUET', 'HEIC']) {
    const result = await FileReadTool.validateInput!({ file_path: 'example.' + ext }, context)
    expect(result).toMatchObject({ result: false, errorCode: 4, message: expect.stringContaining(ext.toLowerCase()) })
  }
})
