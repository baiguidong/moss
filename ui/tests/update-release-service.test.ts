import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { assetFromMetadata, assetFromChecksums, createReleaseService, fetchUpdateResource } from '../src/update-release-service.mjs';

const digest = createHash('sha512').update('ok').digest('base64');
const repo = 'baiguidong/moss';
const caps = { platform: 'darwin', arch: 'arm64', packageType: 'dmg' };
const makeRelease = (version: string, options = {}) => ({
  tag_name: `v${version}`, draft: false, prerelease: false, body: 'notes', ...options,
  assets: [
    { name: `Moss-${version}-arm64.dmg`, size: 2, browser_download_url: `https://github.com/${repo}/releases/download/v${version}/Moss-${version}-arm64.dmg` },
    { name: 'latest-mac.yml', size: 200, browser_download_url: `https://github.com/${repo}/releases/download/v${version}/latest-mac.yml` },
  ],
});
const metadata = (version: string) => JSON.stringify({ version, files: [{ url: `Moss-${version}-arm64.dmg`, size: 2, sha512: digest }] });

function service(releases: unknown[], currentVersion = '1.0.0', extra = {}) {
  const urls: string[] = [];
  const result = createReleaseService({ repo, currentVersion, capabilities: caps, fetchImpl: async (url: string) => {
    urls.push(url);
    return new Response(url.includes('api.github') ? JSON.stringify(releases) : metadata('1.10.0'));
  }, ...extra });
  return { result, urls };
}

describe('release discovery', () => {
  test('uses SemVer, excludes drafts and all prereleases, binds metadata to the selected tag', async () => {
    const { result, urls } = service([makeRelease('1.2.0'), makeRelease('1.10.0'), makeRelease('9.0.0', { draft: true }), makeRelease('8.0.0', { prerelease: true }), makeRelease('7.0.0-beta.1'), makeRelease('bad')]);
    const candidate = await result.check();
    expect(candidate.version).toBe('1.10.0');
    expect(candidate.asset.sha512).toBe(digest);
    expect(candidate.id).toMatch(/^[a-f0-9]{64}$/);
    expect(urls[1]).toBe(`https://github.com/${repo}/releases/download/v1.10.0/latest-mac.yml`);
  });
  test('includes the intervening stable releases across pages in descending version order', async () => {
    const firstPage = Array.from({ length: 30 }, (_, i) => makeRelease(`2.0.${i}`, { draft: true }));
    firstPage[0] = makeRelease('1.10.0', { body: '最新版说明' });
    const older = [makeRelease('1.2.0', { body: '中间版说明' }), makeRelease('1.0.0'), makeRelease('1.3.0-beta.1')];
    const { result } = service([], '1.0.0', { fetchImpl: async (url: string) => {
      if (!url.includes('api.github')) return new Response(metadata('1.10.0'));
      return Response.json(new URL(url).searchParams.get('page') === '1' ? firstPage : older);
    } });
    expect((await result.check()).notes).toBe('v1.10.0\n最新版说明\n\nv1.2.0\n中间版说明');
  });
  test('never downgrades or reinstalls the same version', async () => {
    for (const current of ['1.10.0', '2.0.0', '2.0.0-beta.1']) {
      const { result, urls } = service([makeRelease('1.10.0')], current);
      expect(await result.check()).toBeNull();
      expect(urls.length).toBe(1);
    }
  });
  test('distinguishes unsupported packages and missing releases from up-to-date', async () => {
    const { result } = service([makeRelease('1.10.0')], '1.0.0', { capabilities: { ...caps, arch: 'x64' } });
    expect((await result.check()).unsupported).toBe(true);
    await expect(service([]).result.check()).rejects.toThrow('稳定版本');
    await expect(service([makeRelease('1.10.0')], 'bad').result.check()).rejects.toThrow('版本号无效');
  });
  test('rejects cross-repository assets and absent checksums', async () => {
    const release = makeRelease('1.10.0');
    release.assets[0].browser_download_url = release.assets[0].browser_download_url.replace('/moss/', '/other/');
    await expect(service([release]).result.check()).rejects.toThrow('不属于');
    const missing = makeRelease('1.10.0'); missing.assets.pop();
    await expect(service([missing]).result.check()).rejects.toThrow('latest-mac.yml');
  });
  test('checks size, version, filename and SHA-512 schema', () => {
    const asset = { name: 'Moss-1.10.0-arm64.dmg', size: 2 };
    expect(assetFromMetadata(metadata('1.10.0'), '1.10.0', asset).sha512).toBe(digest);
    expect(() => assetFromMetadata(metadata('1.10.0'), '1.9.0', asset)).toThrow();
    expect(() => assetFromMetadata(metadata('1.10.0'), '1.10.0', { ...asset, size: 3 })).toThrow();
    expect(() => assetFromMetadata(metadata('1.10.0').replace(digest, 'invalid'), '1.10.0', asset)).toThrow();
    const hex = Buffer.from(digest, 'base64').toString('hex');
    expect(assetFromChecksums(`${hex}  ${asset.name}\n`, asset).sha512).toBe(digest);
    expect(() => assetFromChecksums(`${hex}  other.exe\n`, asset)).toThrow();
  });
  test('validates every redirect and caps redirect loops', async () => {
    let calls = 0;
    const fetchImpl = async () => { calls++; return new Response(null, { status: 302, headers: { location: 'http://localhost/private' } }); };
    await expect(fetchUpdateResource('https://github.com/file', { fetchImpl })).rejects.toThrow('不受信任');
    expect(calls).toBe(1);
    await expect(fetchUpdateResource('https://github.com/file', { fetchImpl: async () => new Response(null, { status: 302, headers: { location: '/loop' } }) })).rejects.toThrow('次数过多');
    await expect(fetchUpdateResource('https://github.com/file', { fetchImpl: async () => new Response('', { status: 403 }) })).rejects.toThrow('HTTP 403');
  });
});

describe('desktop update migration reference', () => {
  // These IDs are persisted in ready, skip and installAttempt across versions.
  test.each([
    ['darwin', 'arm64', 'zip', 'Moss-1.10.0-arm64-mac.zip', 'latest-mac.yml', 'daa0072c50c82b1bc423c2a669f521a9a0969394c2c7562766c21226e30a2e6b'],
    ['win32', 'x64', 'nsis', 'Moss-Setup-1.10.0-x64.exe', 'latest.yml', 'a6c47b33fce3ea5aa42c558173e4d1dbc17e0fe0a1c9967caa72c6991a910464'],
    ['win32', 'arm64', 'portable', 'Moss-Portable-1.10.0-arm64.exe', 'SHA512SUMS', '2d6fb44142e152d229a03441eacfb4030d85532d019bc4c78f10a7a7ef3f2ca3'],
  ])('keeps persisted candidate identity for %s %s %s', async (platform, arch, packageType, name, manifest, id) => {
    const tag = 'v1.10.0', version = '1.10.0';
    const feedUrl = `https://github.com/${repo}/releases/download/${tag}/`;
    const assets = [name, manifest].map(n => ({ name: n, size: 2, browser_download_url: feedUrl + n }));
    const stage = packageType === 'nsis' ? { windowsStage: 1 } : {};
    const { result } = service([], '1.0.0', { capabilities: { platform, arch, packageType }, fetchImpl: async (url: string) => {
      if (url.startsWith('https://api.github.com/')) return Response.json([{ tag_name: tag, assets }]);
      expect(url).toBe(feedUrl + manifest);
      if (packageType === 'portable') return new Response(Buffer.from(digest, 'base64').toString('hex') + '  ' + name);
      return Response.json({ version, files: [{ url: name, size: 2, sha512: digest }], mossWindowsStage: packageType === 'nsis' ? 1 : 0 });
    } });
    expect(await result.check()).toEqual({ id, tag, version, feedUrl, htmlUrl: `https://github.com/${repo}/releases/tag/${tag}`,
      asset: { name, size: 2, url: feedUrl + name, sha512: digest, ...stage }, notes: tag + '\n该版本未提供更新说明。' });
  });

  test('distinguishes withdrawn assets from a transient or incomplete response', async () => {
    const asset = { name: 'Moss-Setup-1.10.0-x64.exe', size: 10 };
    const candidate = { tag: 'v1.10.0', asset };
    for (const [response, withdrawn] of [
      [Response.json({ assets: [asset] }), false], [Response.json({ assets: [] }), true],
      [Response.json({ assets: [{ ...asset, size: 9 }] }), true], [Response.json({ draft: true }), true],
      [Response.json({ prerelease: true }), true], [Response.json({}), false],
      [new Response(null, { status: 404 }), true], [new Response(null, { status: 503 }), false],
      [new Response('invalid JSON'), false],
    ] as const) {
      const { result } = service([], '1.0.0', { fetchImpl: async () => response });
      expect(await result.withdrawn(candidate)).toBe(withdrawn);
    }
  });
});
