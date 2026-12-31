import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sha256File } from './download-runtimes.mjs';

const repo = 'Bndrwe/bob';
const vendorRoot = fileURLToPath(new URL('../../vendor/bob/', import.meta.url));
export const bobAssets = Object.freeze({
  'darwin-arm64': 'bob-macos-arm64',
  'darwin-x64': 'bob-macos-x86_64',
  'linux-x64': 'bob-linux-x86_64',
  'win32-x64': 'bob-windows-x86_64.exe',
});

// GitHub's unauthenticated release API can be rate limited inside Docker builds.
// Keep a verified fallback for the latest stable release so packaging remains
// reproducible while the normal API path continues to pick up newer releases.
export const bobFallbackRelease = Object.freeze({
  tag_name: 'v1.4',
  draft: false,
  prerelease: false,
  assets: [
    { name: 'bob-macos-arm64', digest: 'sha256:5b0856df44a9b0b3c1d0c03f1945a4eb114a3623a3dbff65cfbad150027b240d' },
    { name: 'bob-macos-x86_64', digest: 'sha256:53772c83c162aae5d5977fa398278ce26d11c84716a29828ba7f18d64e1c0a4c' },
    { name: 'bob-linux-x86_64', digest: 'sha256:2a3dd9dfe9662a1d1102e6c570ca616c8ec1fc40fb0a387c3bdc3e0955964b2f' },
    { name: 'bob-windows-x86_64.exe', digest: 'sha256:086e0b3cc08ebcf2597b311156ff30740c5593369c40c788a454b9f40fee518a' },
  ],
});

function assetName(target) {
  if (!Object.hasOwn(bobAssets, target)) throw new Error(`Unsupported Bob target: ${target}`);
  return bobAssets[target];
}

export function bobArtifact(target, release) {
  const name = assetName(target);
  const tag = release.tag_name;
  const asset = release.assets?.find(item => item.name === name);
  if (release.draft || release.prerelease || !/^v\d+\.\d+(?:\.\d+)?$/.test(tag)) {
    throw new Error(`Invalid Bob release: ${tag}`);
  }
  if (!/^sha256:[a-f0-9]{64}$/.test(asset?.digest)) {
    throw new Error(`Missing Bob asset or SHA-256 for ${name} in ${tag}`);
  }
  return {
    tag, name, filename: name.endsWith('.exe') ? 'bob.exe' : 'bob',
    sha256: asset.digest.slice(7),
    url: `https://github.com/${repo}/releases/download/${tag}/${name}`,
  };
}

export async function latestRelease(fetchImpl = fetch) {
  const response = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { 'user-agent': 'moss-bob-downloader', accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 403 || response.status === 429) return bobFallbackRelease;
  if (!response.ok) throw new Error(`Cannot resolve latest Bob release: HTTP ${response.status}`);
  return response.json();
}

export async function downloadBob(target = `${process.platform}-${process.arch}`, release) {
  assetName(target);
  const artifact = bobArtifact(target, release ?? bobFallbackRelease);
  const binary = path.join(vendorRoot, target, artifact.filename);
  const stat = await fs.stat(binary).catch(() => null);
  if (!stat?.isFile() || stat.size === 0) {
    throw new Error(`Vendored Bob ${target} is missing: ${binary}`);
  }
  const actualHash = await sha256File(binary);
  if (actualHash !== artifact.sha256) {
    throw new Error(`Vendored Bob checksum mismatch for ${target}: ${actualHash}`);
  }
  if (!target.startsWith('win32-')) await fs.chmod(binary, 0o755);
  return { binary, artifact };
}

export async function localBob() {
  const target = `${process.platform}-${process.arch}`;
  const executable = assetName(target).endsWith('.exe') ? 'bob.exe' : 'bob';
  return (await downloadBob(target, bobFallbackRelease)).binary;
}

export async function installBob(resourcesDir, target) {
  const { binary, artifact } = await downloadBob(target);
  const directory = path.join(resourcesDir, 'bob');
  const destination = path.join(directory, artifact.filename);
  await fs.mkdir(directory, { recursive: true });
  await fs.copyFile(binary, destination);
  if (!target.startsWith('win32-')) await fs.chmod(destination, 0o755);
  if (await sha256File(destination) !== artifact.sha256) throw new Error('Packaged Bob checksum mismatch');
  await fs.rm(path.join(directory, 'release.json'), { force: true });
  return destination;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const target = args.find(arg => arg.startsWith('--target='))?.slice(9);
  if (args.includes('--all')) {
    const release = await latestRelease();
    for (const key of Object.keys(bobAssets)) await downloadBob(key, release);
  } else {
    await downloadBob(target);
  }
}
