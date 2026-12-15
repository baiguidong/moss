import { expect, test } from 'bun:test'
import { extensionForMimeType } from './mcpOutputStorage.js'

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
