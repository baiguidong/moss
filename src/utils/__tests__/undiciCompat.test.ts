import { describe, expect, it } from 'bun:test'
import type * as undici from 'undici'
import { makeUndiciDispatcherFetchCompatible } from '../mtls.js'
import { getModelFetchOptions, getProxyAgent, getProxyFetchOptions, getProxyUrl, modelTransportTimeouts, shouldBypassProxy } from '../proxy.js'

it('uses the latest proxy exclusions for Bun requests and Node dispatchers', async () => {
  const previous = new Map(['NO_PROXY', 'no_proxy', 'HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy'].map(key => [key, process.env[key]]))
  let hits = 0
  const proxy = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => {
    hits++
    return new Response('proxy')
  } })
  const target = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response('direct') })
  try {
    for (const key of previous.keys()) delete process.env[key]
    const address = proxy.url.origin
    process.env.HTTPS_PROXY = address
    const url = target.url.href
    const request = async () => (await fetch(url, getProxyFetchOptions(url))).text()
    process.env.NO_PROXY = 'example.invalid'
    const dispatcher = getProxyAgent(address)
    expect(await request()).toBe('proxy')
    process.env.NO_PROXY = '127.0.0.1'
    expect(await request()).toBe('direct')
    expect(getProxyAgent(address)).not.toBe(dispatcher)
    delete process.env.NO_PROXY
    process.env.no_proxy = '127.0.0.1'
    expect(await request()).toBe('direct')
    expect(hits).toBe(1)
    expect(shouldBypassProxy('wss://localhost/ws', 'localhost:443')).toBe(true)
    expect(shouldBypassProxy('https://[::1]/', '[::1]')).toBe(true)
    expect(shouldBypassProxy('https://outside.invalid/', 'localhost')).toBe(false)
  } finally {
    target.stop(true)
    proxy.stop(true)
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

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
