import { jsonStringify } from '../utils/slowOperations.js'

// Keep line separators, controls and format characters out of raw CLI output.
// JSON escapes encode UTF-16 units, including both halves of a surrogate pair.
export function ndjsonSafeStringify(value: unknown): string {
  return jsonStringify(value).replace(/[\u007f-\u009f\u2028\u2029\p{Cf}]/gu, char => {
    let escaped = ''
    for (let i = 0; i < char.length; i++) {
      escaped += '\\u' + char.charCodeAt(i).toString(16).padStart(4, '0')
    }
    return escaped
  })
}
