import { expect, test } from 'bun:test';
import { bobArtifact, bobFallbackRelease, latestRelease } from '../scripts/download-bob.mjs';

const targets = [
  ['darwin-arm64', 'bob-macos-arm64', 'bob'],
  ['darwin-x64', 'bob-macos-x86_64', 'bob'],
  ['linux-x64', 'bob-linux-x86_64', 'bob'],
  ['win32-x64', 'bob-windows-x86_64.exe', 'bob.exe'],
];
const sha = '1'.repeat(64);
const release = {
  tag_name: 'v1.3.3',
  assets: [
    { name: 'bob-gpu-linux-x86_64', digest: 'sha256:' + '3'.repeat(64) },
    { name: 'bob-fbx-macos-arm64', digest: 'sha256:' + '2'.repeat(64) },
    ...targets.map(([,name]) => ({name, digest:'sha256:' + sha})),
  ],
};

test('selects the standard Bob CLI for the packaging target, independent of the build host', () => {
  for (const [target,name,filename] of targets) {
    expect(bobArtifact(target, release)).toEqual({
      name, filename, tag:release.tag_name, sha256:sha,
      url:'https://github.com/Bndrwe/bob/releases/download/v1.3.3/' + name,
    });
  }
});

test('preserves two-part stable Bob tags when downloading a verified asset', () => {
  const artifact = bobArtifact('darwin-arm64', { ...release, tag_name: 'v1.4' });
  expect(artifact.url).toBe('https://github.com/Bndrwe/bob/releases/download/v1.4/bob-macos-arm64');
  expect(artifact.sha256).toBe(sha);
});

test('uses the verified stable fallback when GitHub rate limits release metadata', async () => {
  const release = await latestRelease(async () => ({ ok: false, status: 403 }));
  expect(release).toBe(bobFallbackRelease);
  expect(bobArtifact('darwin-arm64', release).tag).toBe('v1.4');
});

test('rejects missing, unverified and unsupported Bob releases', () => {
  for (const tag of ['v1', 'v1.4.', 'v1.4.0.1', 'v1.4-rc', 'v1.4/other']) {
    expect(() => bobArtifact('darwin-arm64', { ...release, tag_name: tag })).toThrow('Invalid Bob release');
  }
  expect(() => bobArtifact('darwin-arm64', { ...release, tag_name: 'v1.4', draft: true })).toThrow('Invalid Bob release');
  for (const target of ['linux-arm64', 'win32-arm64', '../other', 'constructor']) {
    expect(() => bobArtifact(target, release)).toThrow('Unsupported Bob target');
  }
  expect(() => bobArtifact('darwin-arm64', {...release, assets:[]})).toThrow('Missing Bob asset');
  expect(() => bobArtifact('linux-x64', {...release, assets:[{name:'bob-linux-x86_64'}]})).toThrow('SHA-256');
  expect(() => bobArtifact('win32-x64', {...release, prerelease:true})).toThrow('Invalid Bob release');
});
