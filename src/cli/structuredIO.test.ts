import { expect, test } from 'bun:test'
import { StructuredIO } from './structuredIO.js'
import { SDKControlResponseSchema } from '../entrypoints/sdk/controlSchemas.js'

test('model error responses preserve the request, rejection code and unchanged model', () => {
  const reply = {
    type: 'control_response',
    response: {
      subtype: 'error',
      request_id: 'model-change',
      error: 'set_model: model must be a string',
      error_code: 'invalid_request',
      model: 'local',
    },
  } as const
  expect(SDKControlResponseSchema().parse(reply)).toEqual(reply)
})

test('blank CRLF and whitespace lines do not interrupt stream-json input', async () => {
  const request = {
    type: 'control_request',
    request_id: 'next',
    request: { subtype: 'set_model', model: ' local ' },
  }
  async function* chunks() {
    yield '\r'
    yield '\n \t \n\u3000\n' + JSON.stringify(request) + '\r'
    yield '\n \r'
  }
  const io = new StructuredIO(chunks())
  const messages = []
  for await (const message of io.structuredInput) messages.push(message)
  expect(messages).toEqual([request])
})
