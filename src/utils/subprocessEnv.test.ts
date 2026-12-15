import { describe, expect, it, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { asSessionId } from '../types/ids.js'
import {
  runWithSessionContextOverridesGenerator,
  runWithSessionIdContext,
} from './sessionIdContext.js'
import { subprocessEnv } from './subprocessEnv.js'

describe('session subprocess environment', () => {
  it('adds connector credentials only inside the active session context', () => {
    const key = 'MOSS_TEST_CONNECTOR_SECRET'
    expect(subprocessEnv()[key]).toBeUndefined()

    const value = runWithSessionIdContext(
      asSessionId('connector-env-test'),
      null,
      () => subprocessEnv()[key],
      undefined,
      { [key]: 'session-secret' },
    )

    expect(value).toBe('session-secret')
    expect(subprocessEnv()[key]).toBeUndefined()
  })

  it('replaces root connector credentials with the worker assignment', async () => {
    const rootKey = 'MOSS_TEST_ROOT_CONNECTOR_SECRET'
    const workerKey = 'MOSS_TEST_WORKER_CONNECTOR_SECRET'
    const values = await runWithSessionIdContext(
      asSessionId('worker-env-test'),
      null,
      async () => {
        const observed: Array<[string | undefined, string | undefined]> = []
        const stream = runWithSessionContextOverridesGenerator(
          { environment: { [workerKey]: 'worker-secret' } },
          async function* () {
            observed.push([subprocessEnv()[rootKey], subprocessEnv()[workerKey]])
            await Promise.resolve()
            observed.push([subprocessEnv()[rootKey], subprocessEnv()[workerKey]])
            yield undefined
          },
        )
        for await (const _ of stream) {}
        return observed
      },
      undefined,
      { [rootKey]: 'root-secret' },
    )

    expect(values).toEqual([
      [undefined, 'worker-secret'],
      [undefined, 'worker-secret'],
    ])
  })
})

for (const scrub of ['0', '1']) {
  test(`child telemetry filtering is independent of the credential scrub flag (${scrub})`, () => {
    const flag = process.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB
    const parent = process.env.OTEL_FIXTURE
    const remove = ['OTEL_', 'otel_service_name', 'Input_Otel_Config', 'OTEL_EXPORTER_OTLP_ENDPOINT',
      'CLAUDE_CODE_OTEL_DIAG_STDERR', 'INPUT_CLAUDE_CODE_OTEL_DIAG_STDERR']
    const keep = ['TRACEPARENT', 'ANT_OTEL_X', 'INPUT_INPUT_OTEL_URL', 'OTEL', 'OTEL-LOG-TOOL', 'OTELISH_TEST']
    const session = Object.fromEntries([...remove, ...keep, 'ANTHROPIC_API_KEY'].map(k => [k, 'fixture']))
    try {
      process.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB = scrub
      process.env.OTEL_FIXTURE = 'host'
      expect(subprocessEnv().OTEL_FIXTURE).toBeUndefined()
      const env = runWithSessionIdContext(asSessionId(randomUUID()), undefined, subprocessEnv, undefined, session)
      for (const name of remove) {
        expect(env[name]).toBeUndefined()
        expect(session[name]).toBe('fixture')
      }
      for (const name of keep) expect(env[name]).toBe('fixture')
      expect(env.ANTHROPIC_API_KEY).toBe(scrub === '1' ? undefined : 'fixture')
      expect(process.env.OTEL_FIXTURE).toBe('host')
    } finally {
      if (parent === undefined) delete process.env.OTEL_FIXTURE
      else process.env.OTEL_FIXTURE = parent
      if (flag === undefined) delete process.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB
      else process.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB = flag
    }
  })
}
