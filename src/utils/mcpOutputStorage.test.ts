import { expect, test } from 'bun:test'
import { zipSync } from 'fflate'
import { extensionForMimeType, resolveBinaryMimeType } from './mcpOutputStorage.js'

test('MCP resource blobs use readable web asset extensions', () => {
  for (const [type, extension] of Object.entries({
    'TEXT/CSS; charset=UTF-8': 'css',
    'text/javascript': 'js', 'application/javascript': 'js',
    'application/xml': 'xml', 'text/xml': 'xml',
    'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico',
    'font/woff2': 'woff2', 'application/font-woff2': 'woff2',
    'font/woff': 'woff', 'application/font-woff': 'woff',
    'font/ttf': 'ttf', 'font/otf': 'otf',
    'application/manifest+json': 'webmanifest', 'application/wasm': 'wasm',
    'application/other': 'bin', 'text/css-extra': 'bin',
  })) expect(extensionForMimeType(type)).toBe(extension)
  expect(extensionForMimeType(undefined)).toBe('bin')
})

const raw = 'application/octet-stream'

test('unknown blobs require a supported signature and a matching end marker', async () => {
  const samples = [
    ['application/pdf', '%PDF-1.7\n%%EOF'],
    ['image/png', '\x89PNG....IEND'],
    ['image/jpeg', '\xff\xd8\xff.\xff\xd9'],
    ['image/gif', 'GIF89a\0;'],
    ['image/webp', 'RIFF\x04\0\0\0WEBP'],
  ] as const
  for (const [type, sample] of samples) {
    const bytes = Buffer.from(sample, 'latin1')
    expect(await resolveBinaryMimeType(bytes, raw)).toBe(type)
    expect(await resolveBinaryMimeType(bytes.subarray(0, -1), raw)).toBe(raw)
    expect(await resolveBinaryMimeType(bytes, 'text/plain')).toBe('text/plain')
  }
  expect(await resolveBinaryMimeType(Buffer.from('%PDF-%%EOF' + ' '.repeat(1024)), raw)).toBe(raw)
  expect(await resolveBinaryMimeType(Buffer.alloc(0))).toBeUndefined()
})

test('Office recognition uses only a bounded root content type manifest', async () => {
  for (const kind of ['wordprocessingml.document', 'spreadsheetml.sheet', 'presentationml.presentation']) {
    const mime = 'application/vnd.openxmlformats-officedocument.' + kind
    const xml = Buffer.from(mime + '.main+xml')
    const zip = (name: string, content: Buffer) => Buffer.from(zipSync({ [name]: content }))
    expect(await resolveBinaryMimeType(zip('[Content_Types].xml', xml), raw)).toBe(mime)
    expect(await resolveBinaryMimeType(zip('other.xml', xml), raw)).toBe(raw)
    expect(await resolveBinaryMimeType(zip('[Content_Types].xml', Buffer.concat([xml, Buffer.alloc(2100000)])), raw)).toBe(raw)
  }
  expect(await resolveBinaryMimeType(Buffer.from('PK\x03\x04broken'), raw)).toBe(raw)
})
