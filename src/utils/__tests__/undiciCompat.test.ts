import { describe, expect, it } from 'bun:test'
import type * as undici from 'undici'
import { makeUndiciDispatcherFetchCompatible } from '../mtls.js'
import { getModelFetchOptions, getProxyFetchOptions, getProxyUrl, modelTransportTimeouts } from '../proxy.js'

it('accepts bare HTTPS proxy hosts in non-terminal processes without changing other URLs', () => {
  for (const address of ['127.0.0.1:3128', '[::1]:8080', 'proxy.local:80']) {
    expect(getProxyUrl({ HTTPS_PROXY: address }, true)).toBe('http://' + address)
    expect(getProxyUrl({ https_proxy: address, HTTPS_PROXY: 'https://other' }, true)).toBe('http://' + address)
    expect(getProxyUrl({ HTTPS_PROXY: address }, false)).toBe(address)
    expect(getProxyUrl({ HTTP_PROXY: address }, true)).toBe(address)
  }
  for (const value of ['https://example.org:8080', 'user:pass@host:80', 'host:port', 'host:99999', 'host:80/path']) {
    expect(getProxyUrl({ HTTPS_PROXY: value }, true)).toBe(value)
  }
})

describe('Undici dispatcher compatibility', () => {
  it('extends the body idle deadline independently of the response header deadline', () => {
    expect(modelTransportTimeouts(600_000, 345_000)).toEqual({
      headersTimeout: 600_000, bodyTimeout: 345_000,
    })
    expect(modelTransportTimeouts(1200, 345_000)).toEqual({ bodyTimeout: 345_000 })
    expect(modelTransportTimeouts(600_000, Number.NaN)).toEqual({ headersTimeout: 600_000 })
    expect(modelTransportTimeouts(300_000, 300_000)).toEqual({})
  })

  it('lets the SDK time model requests under Bun while retaining the ordinary fetch options', () => {
    const options = getProxyFetchOptions()
    expect(getModelFetchOptions(345_000)).toEqual({ ...options, timeout: false })
    expect(options).not.toHaveProperty('timeout')
  })

  it('wraps a current dispatcher for runtimes using the legacy fetch handler contract', () => {
    const inner = { dispatch() { return true } } as unknown as undici.Dispatcher
    class FakeDispatcher1Wrapper {
      constructor(readonly dispatcher: undici.Dispatcher) {}
    }
    const undiciModule = {
      Dispatcher1Wrapper: FakeDispatcher1Wrapper,
    } as unknown as typeof undici

    const compatible = makeUndiciDispatcherFetchCompatible(undiciModule, inner)

    expect(compatible).toBeInstanceOf(FakeDispatcher1Wrapper)
    expect((compatible as unknown as FakeDispatcher1Wrapper).dispatcher).toBe(inner)
  })

  it('keeps the dispatcher when the runtime does not expose the compatibility wrapper', () => {
    const inner = { dispatch() { return true } } as unknown as undici.Dispatcher
    const compatible = makeUndiciDispatcherFetchCompatible(
      {} as typeof undici,
      inner,
    )

    expect(compatible).toBe(inner)
  })
})
