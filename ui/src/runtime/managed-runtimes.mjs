import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import electron from 'electron';
import { mossLog } from '../log-ipc.mjs';
import { MOSS_HOME } from '../moss-home.mjs';
import { MANAGED_RUNTIME_VERSIONS } from './runtime-manifest.mjs';

const { app } = electron;

export { MANAGED_RUNTIME_VERSIONS };

const RUNTIME_HOME = process.env.MOSS_RUNTIME_HOME ? path.resolve(process.env.MOSS_RUNTIME_HOME) : path.join(MOSS_HOME, 'runtimes');
export const getManagedRuntimeHome = () => RUNTIME_HOME;
const REGISTRY_PATH = path.join(RUNTIME_HOME, 'registry.json');

function platformId() {
  return `${process.platform}-${process.arch}`;
}

function resourcesRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'runtimes');
  }
  return path.resolve(app.getAppPath(), 'resources', 'runtimes');
}

function commandExists(command) {
  return new Promise((resolve) => {
    const child = spawn(command, ['--version'], { stdio: 'ignore', shell: process.platform === 'win32' });
    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      ...options,
    });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited with ${code}${stderr ? `: ${stderr.trim()}` : ''}`));
      }
    });
  });
}

async function readRegistry() {
  try {
    const raw = await fsp.readFile(REGISTRY_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { version: 1, runtimes: {} };
  }
}

async function writeRegistry(registry) {
  await fsp.mkdir(path.dirname(REGISTRY_PATH), { recursive: true });
  await fsp.writeFile(REGISTRY_PATH, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
}

function runtimeInstallDir(name, version) {
  return path.join(RUNTIME_HOME, name, 'versions', version);
}

function nodeExecutablePath() {
  if (process.env.MOSS_WEB_MODE === '1' && process.env.MOSS_WEB_NODE_PATH) return process.env.MOSS_WEB_NODE_PATH;
  const root = runtimeInstallDir('node', MANAGED_RUNTIME_VERSIONS.node);
  return process.platform === 'win32' ? path.join(root, 'node.exe') : path.join(root, 'bin', 'node');
}

function pythonExecutableCandidates() {
  if (process.env.MOSS_WEB_MODE === '1' && process.env.MOSS_WEB_PYTHON_PATH) return [process.env.MOSS_WEB_PYTHON_PATH];
  const root = runtimeInstallDir('python', MANAGED_RUNTIME_VERSIONS.python);
  if (process.platform === 'win32') {
    return [
      path.join(root, 'install', 'python.exe'),
      path.join(root, 'python.exe'),
    ];
  }
  return [
    path.join(root, 'install', 'bin', 'python3'),
    path.join(root, 'bin', 'python3'),
  ];
}

function pythonExecutablePath() {
  return pythonExecutableCandidates().find((candidate) => fs.existsSync(candidate)) || pythonExecutableCandidates()[0];
}

function gitRoot() {
  return path.join(RUNTIME_HOME, 'git', 'MinGit');
}

function legacyGitRoot() {
  return path.join(RUNTIME_HOME, 'git', 'PortableGit');
}

function gitBashExecutablePath() {
  const candidates = [
    path.join(gitRoot(), 'bin', 'bash.exe'),
    path.join(legacyGitRoot(), 'bin', 'bash.exe'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

function gitExecutablePath() {
  const candidates = [
    path.join(gitRoot(), 'cmd', 'git.exe'),
    path.join(legacyGitRoot(), 'cmd', 'git.exe'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

function archiveCandidates(name) {
  const id = platformId();
  if (name === 'node') {
    return process.platform === 'win32'
      ? [`node-${id}.zip`]
      : [`node-${id}.tar.gz`];
  }
  if (name === 'python') {
    return [`python-${id}.tar.gz`, `python-${id}.zip`];
  }
  if (name === 'git' && process.platform === 'win32') {
    return [`mingit-${id}.zip`, `portablegit-${id}.zip`, `portablegit-${id}.7z.exe`];
  }
  return [];
}

function findResource(name) {
  const root = resourcesRoot();
  for (const filename of archiveCandidates(name)) {
    const candidate = path.join(root, filename);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function clearDirectory(targetDir) {
  await fsp.rm(targetDir, { recursive: true, force: true });
  await fsp.mkdir(targetDir, { recursive: true });
}

async function extractTarGz(archivePath, targetDir) {
  await clearDirectory(targetDir);
  await run('tar', ['-xzf', archivePath, '-C', targetDir]);
}

async function extractZip(archivePath, targetDir) {
  await clearDirectory(targetDir);
  if (process.platform === 'win32') {
    await run('tar.exe', ['-xf', archivePath, '-C', targetDir]);
    return;
  }
  await run('unzip', ['-q', archivePath, '-d', targetDir]);
}

async function extractGitRuntime(archivePath, targetDir) {
  if (archivePath.endsWith('.zip')) {
    await extractZip(archivePath, targetDir);
    return;
  }
  await clearDirectory(targetDir);
  await run(archivePath, ['-y', `-o${targetDir}`]);
}

async function flattenSingleTopLevelDir(targetDir, expectedExecutable) {
  if (fs.existsSync(expectedExecutable)) return;
  const entries = await fsp.readdir(targetDir, { withFileTypes: true });
  const dirs = entries.filter((entry) => entry.isDirectory());
  if (entries.length !== 1 || dirs.length !== 1) return;
  const childDir = path.join(targetDir, dirs[0].name);
  const childEntries = await fsp.readdir(childDir);
  for (const entry of childEntries) {
    await fsp.rename(path.join(childDir, entry), path.join(targetDir, entry));
  }
  await fsp.rmdir(childDir);
}

async function chmodExecutable(filePath) {
  if (process.platform !== 'win32' && fs.existsSync(filePath)) {
    await fsp.chmod(filePath, 0o755);
  }
}

async function verifyExecutable(filePath, args = ['--version']) {
  if (!fs.existsSync(filePath)) return false;
  try {
    await run(filePath, args);
    return true;
  } catch {
    return false;
  }
}

async function markInstalled(name, version, executablePath, installPath) {
  const registry = await readRegistry();
  registry.runtimes ??= {};
  registry.runtimes[name] ??= {};
  const previous = registry.runtimes[name][version];
  if (previous?.verified && previous.executablePath === executablePath && previous.installPath === installPath) return;
  registry.runtimes[name][version] = {
    source: 'managed',
    executablePath,
    installPath,
    installedAt: Date.now(),
    verified: true,
  };
  registry.lastUpdated = Date.now();
  await writeRegistry(registry);
}

async function pruneObsoleteRuntimeVersions(name, currentVersion) {
  const versionsRoot = path.join(RUNTIME_HOME, name, 'versions');
  const removed = [];
  let entries = [];
  try {
    entries = await fsp.readdir(versionsRoot, { withFileTypes: true });
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  for (const entry of entries) {
    if (entry.name === currentVersion || (!entry.isDirectory() && !entry.isSymbolicLink())) continue;
    await fsp.rm(path.join(versionsRoot, entry.name), { recursive: true, force: true });
    removed.push(entry.name);
  }

  const registry = await readRegistry();
  const versions = registry.runtimes?.[name];
  let registryChanged = false;
  if (versions && typeof versions === 'object') {
    for (const version of Object.keys(versions)) {
      if (version === currentVersion) continue;
      delete versions[version];
      registryChanged = true;
    }
  }
  if (registryChanged) {
    registry.lastUpdated = Date.now();
    await writeRegistry(registry);
  }
  if (removed.length > 0) {
    mossLog('info', 'runtime', `${name} obsolete runtime versions removed`, {
      currentVersion,
      removed,
    });
  }
  return removed;
}

async function ensureNodeRuntime() {
  const version = MANAGED_RUNTIME_VERSIONS.node;
  const installDir = runtimeInstallDir('node', version);
  const executablePath = nodeExecutablePath();
  if (await verifyExecutable(executablePath)) {
    await markInstalled('node', version, executablePath, installDir);
    await pruneObsoleteRuntimeVersions('node', version);
    return { ok: true, executablePath, installPath: installDir, installed: false };
  }
  const resource = findResource('node');
  if (!resource) return { ok: false, missing: true, name: 'node' };
  if (resource.endsWith('.zip')) {
    await extractZip(resource, installDir);
  } else {
    await extractTarGz(resource, installDir);
  }
  await flattenSingleTopLevelDir(installDir, executablePath);
  await chmodExecutable(executablePath);
  if (!(await verifyExecutable(executablePath))) {
    throw new Error(`Managed Node.js runtime failed verification: ${executablePath}`);
  }
  await markInstalled('node', version, executablePath, installDir);
  await pruneObsoleteRuntimeVersions('node', version);
  return { ok: true, executablePath, installPath: installDir, installed: true };
}

async function ensurePythonRuntime() {
  const version = MANAGED_RUNTIME_VERSIONS.python;
  const installDir = runtimeInstallDir('python', version);
  const executablePath = pythonExecutablePath();
  if (await verifyExecutable(executablePath)) {
    await markInstalled('python', version, executablePath, installDir);
    await pruneObsoleteRuntimeVersions('python', version);
    return { ok: true, executablePath, installPath: installDir, installed: false };
  }
  const resource = findResource('python');
  if (!resource) return { ok: false, missing: true, name: 'python' };
  if (resource.endsWith('.zip')) {
    await extractZip(resource, installDir);
  } else {
    await extractTarGz(resource, installDir);
  }
  await flattenSingleTopLevelDir(installDir, pythonExecutableCandidates()[0]);
  const verifiedPath = pythonExecutableCandidates().find((candidate) => fs.existsSync(candidate)) || pythonExecutableCandidates()[0];
  await chmodExecutable(verifiedPath);
  if (!(await verifyExecutable(verifiedPath))) {
    throw new Error(`Managed Python runtime failed verification: ${verifiedPath}`);
  }
  await markInstalled('python', version, verifiedPath, installDir);
  await pruneObsoleteRuntimeVersions('python', version);
  return { ok: true, executablePath: verifiedPath, installPath: installDir, installed: true };
}

async function ensureGitRuntime() {
  if (process.platform !== 'win32') {
    return { ok: true, skipped: true };
  }
  const version = MANAGED_RUNTIME_VERSIONS.git;
  const installDir = gitRoot();
  const executablePath = gitExecutablePath();
  if (await verifyExecutable(executablePath)) {
    const existingInstallDir = path.dirname(path.dirname(executablePath));
    await markInstalled('git', version, executablePath, existingInstallDir);
    return { ok: true, executablePath, installPath: existingInstallDir, installed: false };
  }
  const resource = findResource('git');
  if (!resource) return { ok: false, missing: true, name: 'git' };
  await extractGitRuntime(resource, installDir);
  const verifiedPath = gitExecutablePath();
  if (!(await verifyExecutable(verifiedPath))) {
    throw new Error(`Managed Git runtime failed verification: ${verifiedPath}`);
  }
  await markInstalled('git', version, verifiedPath, installDir);
  return { ok: true, executablePath: verifiedPath, installPath: installDir, installed: true };
}

function managedPathEntries() {
  const entries = [path.dirname(nodeExecutablePath()), path.dirname(pythonExecutablePath())];
  if (process.platform === 'win32') {
    entries.push(
      path.dirname(gitExecutablePath()),
    );
    const bashPath = gitBashExecutablePath();
    if (fs.existsSync(bashPath)) {
      entries.push(path.dirname(bashPath), path.join(path.dirname(bashPath), '..', 'usr', 'bin'));
    }
    entries.push(path.join(path.dirname(pythonExecutablePath()), 'Scripts'));
  }
  return entries;
}

function prependPathEntries(entries) {
  const delimiter = path.delimiter;
  const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') || 'PATH';
  const existing = process.env[pathKey] || '';
  const filtered = entries.filter(Boolean).filter((entry) => fs.existsSync(entry));
  const managedEntries = new Set(managedPathEntries());
  const currentParts = existing.split(delimiter).filter(Boolean);
  const next = [
    ...filtered,
    ...currentParts.filter((entry) => !managedEntries.has(entry) && !filtered.includes(entry)),
  ];
  process.env[pathKey] = next.join(delimiter);
}

export function applyManagedRuntimeEnv(options = {}) {
  const nodeEnabled = options.node !== false;
  const pythonEnabled = options.python !== false;
  const gitEnabled = options.git !== false;
  const entries = [];
  const nodePath = nodeExecutablePath();
  if (nodeEnabled && fs.existsSync(nodePath)) {
    entries.push(path.dirname(nodePath));
    process.env.MOSS_NODE_PATH = nodePath;
  } else {
    delete process.env.MOSS_NODE_PATH;
  }
  const pythonPath = pythonExecutablePath();
  if (pythonEnabled && fs.existsSync(pythonPath)) {
    entries.push(path.dirname(pythonPath));
    if (process.platform === 'win32') {
      entries.push(path.join(path.dirname(pythonPath), 'Scripts'));
    }
    process.env.MOSS_PYTHON_PATH = pythonPath;
  } else {
    delete process.env.MOSS_PYTHON_PATH;
  }
  if (process.platform === 'win32' && gitEnabled) {
    const bashPath = gitBashExecutablePath();
    const gitPath = gitExecutablePath();
    delete process.env.MOSS_GIT_BASH_PATH;
    delete process.env.CLAUDE_CODE_GIT_BASH_PATH;
    if (fs.existsSync(gitPath)) {
      entries.push(path.dirname(gitPath));
      process.env.MOSS_GIT_PATH = gitPath;
      if (fs.existsSync(bashPath)) {
        entries.push(path.dirname(bashPath), path.join(path.dirname(bashPath), '..', 'usr', 'bin'));
        process.env.MOSS_GIT_BASH_PATH = bashPath;
        process.env.CLAUDE_CODE_GIT_BASH_PATH = bashPath;
      }
    } else {
      delete process.env.MOSS_GIT_PATH;
    }
  } else {
    delete process.env.MOSS_GIT_BASH_PATH;
    delete process.env.CLAUDE_CODE_GIT_BASH_PATH;
    delete process.env.MOSS_GIT_PATH;
  }
  prependPathEntries(entries);
}

export async function ensureManagedRuntimes(options = {}) {
  const results = {};
  for (const [name, fn] of [
    ['node', ensureNodeRuntime],
    ['python', ensurePythonRuntime],
    ['git', ensureGitRuntime],
  ]) {
    if (options[name] === false) {
      results[name] = { ok: true, disabled: true };
      continue;
    }
    try {
      const external = process.env.MOSS_WEB_MODE === '1' && ({ node: process.env.MOSS_WEB_NODE_PATH, python: process.env.MOSS_WEB_PYTHON_PATH })[name];
      results[name] = external
        ? { ok: await verifyExecutable(external), executablePath: external, external: true }
        : await fn();
      if (results[name]?.ok) {
        mossLog('info', 'runtime', `${name} runtime ready`, {
          installed: Boolean(results[name].installed),
          path: results[name].executablePath,
        });
      } else if (results[name]?.missing) {
        mossLog('warn', 'runtime', `${name} runtime resource missing`, {
          resourcesRoot: resourcesRoot(),
          platform: platformId(),
        });
      }
    } catch (error) {
      results[name] = { ok: false, error: error instanceof Error ? error.message : String(error) };
      mossLog('error', 'runtime', `${name} runtime failed`, results[name]);
    }
  }
  applyManagedRuntimeEnv(options);
  return results;
}

export function getManagedRuntimeStatus() {
  return {
    node: {
      path: nodeExecutablePath(),
      installed: fs.existsSync(nodeExecutablePath()),
      resourceAvailable: Boolean(findResource('node')),
    },
    python: {
      path: pythonExecutablePath(),
      installed: fs.existsSync(pythonExecutablePath()),
      resourceAvailable: Boolean(findResource('python')),
    },
    git: process.platform === 'win32'
      ? {
          path: gitExecutablePath(),
          installed: fs.existsSync(gitExecutablePath()),
          bashPath: gitBashExecutablePath(),
          bashInstalled: fs.existsSync(gitBashExecutablePath()),
          resourceAvailable: Boolean(findResource('git')),
        }
      : { skipped: true },
    registryPath: REGISTRY_PATH,
    resourcesRoot: resourcesRoot(),
  };
}
