import { expect, test } from 'bun:test';
import { browserCertificateBlocked } from '../src/desktop-control/feature.mjs';

const prompt = { type: 'user', prompt: '继续' };
function call(name: string, id: string, content: string, is_error = false) {
  return [
    { message: { content: [{ type: 'tool_use', name, id }] } },
    { message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } },
  ];
}
test('blocks desktop fallback after certificate failure and follow-up on the browser error page', () => {
  const failed = [prompt, ...call('browser_navigate', 'one', 'net::ERR_CERT_AUTHORITY_INVALID', true)];
  expect(browserCertificateBlocked(failed)).toBe(true);
  expect(browserCertificateBlocked([...failed, prompt])).toBe(false);
  const followUp = [...failed, prompt, ...call('browser_snapshot', 'two', 'chrome-error://chromewebdata/')];
  expect(browserCertificateBlocked(followUp)).toBe(true);
  expect(browserCertificateBlocked([...followUp, ...call('browser_navigate', 'three', 'OK')])).toBe(false);
  expect(browserCertificateBlocked([prompt, ...call('Read', 'one', 'net::ERR_CERT_AUTHORITY_INVALID', true)])).toBe(false);
});
