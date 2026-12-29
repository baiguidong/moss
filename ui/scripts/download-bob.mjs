import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ensureArtifact, sha256File } from './download-runtimes.mjs';

const repo = 'Bndrwe/bob';
const cache = fileURLToPath(new URL('../node_modules/.cache/moss-bob/', import.meta.url));
export const bobAssets = Object.freeze({
  'darwin-arm64': 'bob-macos-arm64',
  'darwin-x64': 'bob-macos-x86_64',
  'linux-x64': 'bob-linux-x86_64',
  'win32-x64': 'bob-windows-x86_64.exe',
});

function assetName(target) {
  if (!Object.hasOwn(bobAssets, target)) throw new Error(`Unsupported Bob target: ${target}`);
  return bobAssets[target];
}

export function bobArtifact(target, release) {
  const name = assetName(target);
  const tag = release.tag_name;
  const asset = release.assets?.find(item => item.name === name);
  if (release.draft || release.prerelease || !/^v\d+\.\d+\.\d+$/.test(tag)) {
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

async function latestRelease() {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { 'user-agent': 'moss-bob-downloader', accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Cannot resolve latest Bob release: HTTP ${response.status}`);
  return response.json();
}

export async function downloadBob(target = `${process.platform}-${process.arch}`, release) {
  assetName(target);
  const artifact = bobArtifact(target, release ?? await latestRelease());
  const directory = path.join(cache, target);
  const binary = await ensureArtifact(artifact, { directory });
  if (!target.startsWith('win32-')) await fs.chmod(binary, 0o755);
  console.log(`Bob ${artifact.tag} ${target}: ${binary}`);
  return { binary, artifact };
}

export async function localBob() {
  const target = `${process.platform}-${process.arch}`;
  const executable = assetName(target).endsWith('.exe') ? 'bob.exe' : 'bob';
  const binary = path.join(cache, target, executable);
  try {
    await fs.access(binary, fs.constants.X_OK);
    return binary;
  } catch {
    return (await downloadBob(target)).binary;
  }
}

export async function installBob(resourcesDir, target) {
  const { binary, artifact } = await downloadBob(target);
  const directory = path.join(resourcesDir, 'bob');
  const destination = path.join(directory, artifact.filename);
  await fs.mkdir(directory, { recursive: true });
  await fs.copyFile(binary, destination);
  if (!target.startsWith('win32-')) await fs.chmod(destination, 0o755);
  if (await sha256File(destination) !== artifact.sha256) throw new Error('Packaged Bob checksum mismatch');
  await fs.writeFile(path.join(directory, 'release.json'), JSON.stringify({ ...artifact, target }, null, 2) + '\n');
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
