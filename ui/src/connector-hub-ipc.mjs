import { mcpServerLoadingOption } from './desktop-mcp-settings.mjs';
import { hostIpc as ipcMain } from './host/ipc.mjs';
import electron from 'electron';

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import semver from 'semver';
import { mossLog } from './log-ipc.mjs';
import { readServiceJson } from './apps/app-service-storage.mjs';
import { appServiceStorage, legacyUpgrade } from './apps/app-service-context.mjs';
import { resolveAppServiceCommand, resolveAppServiceInvocation } from './apps/app-service-command.mjs';

// Explicitly supplied catalog inputs are used only by offline package tooling.
// Desktop runtime installs and activates App packages, never a global catalog.
let catalogInputs = {};
const CONNECTOR_META_FILE = 'connector.json';
const MAX_CONNECTOR_ZIP_BYTES = 80 * 1024 * 1024;
const COMMAND_OUTPUT_LIMIT = 64 * 1024;
const DEFAULT_COMMAND_TIMEOUT_MS = 120 * 1000;
const DEFAULT_INSTALL_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_AUTH_TIMEOUT_MS = 6 * 60 * 1000;
const DEFAULT_CREDENTIAL_PROVISION_TIMEOUT_MS = 15 * 1000;
const MAX_CREDENTIAL_PROVISION_RESPONSE_BYTES = 64 * 1024;
const CLI_STATUS_REFRESH_TIMEOUT_MS = 15 * 1000;
const AUTH_STATUS_POLL_MS = 3000;
const ICON_MIME_TYPES = Object.freeze({
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
});
let connectorAppLifecycle = null;
export function setConnectorAppLifecycle(value) { connectorAppLifecycle = value; }
function connectorAvailable(meta) {
  if (!meta || meta.enabled === false) return false;
  // App installation, active version and grants are the only authority.
  if (!meta.appId) return false;
  const installation = connectorAppLifecycle?.getInstallation?.(meta.appId);
  return Boolean(installation?.enabled && installation.activeVersion === meta.appVersion && installation.grants?.includes('connector:use'));
}
function requireConnectorAppAccess(id) {
  const meta = appServiceStorage.read(id, CONNECTOR_META_FILE);
  if (!connectorAvailable(meta)) throw new Error('请先从应用市场安装、启用并授权此 App');
}
function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readJsonFile(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function readJsonFileAsync(filePath, fallback = null) {
  try {
    return JSON.parse(await fsp.readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJsonFileAsync(filePath, value) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readConnectorCredentials(id) {
  const data = appServiceStorage.credentials(id).read();
  return isPlainObject(data) ? data : {};
}

async function updateConnectorCredentials(id, mutator) {
  appServiceStorage.credentials(id).update((current) => {
    const next = mutator(isPlainObject(current) ? current : {});
    return isPlainObject(next) ? next : {};
  });
}

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeStringList(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const item of value) {
    const text = normalizeString(item);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
  }
  return result;
}

function normalizeHttpsUrl(value) {
  const text = normalizeString(value);
  if (!text) return '';
  try {
    const url = new URL(text);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

export function normalizeConnectorCredentialProvision(input, fieldKeys = []) {
  if (!isPlainObject(input)) return null;
  const url = normalizeHttpsUrl(input.url);
  const targetField = normalizeString(input.targetField || input.target_field);
  const responseField = normalizeString(input.responseField || input.response_field);
  if (!url || !fieldKeys.includes(targetField) || !/^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/.test(responseField)) {
    return null;
  }

  let validation;
  if (isPlainObject(input.validation)) {
    const validationUrl = normalizeHttpsUrl(input.validation.url);
    if (validationUrl && new URL(validationUrl).origin === new URL(url).origin) {
      const headers = isPlainObject(input.validation.headers)
        ? Object.fromEntries(
            Object.entries(input.validation.headers)
              .filter(([key, value]) => normalizeString(key) && typeof value === 'string')
              .map(([key, value]) => [key, value]),
          )
        : {};
      validation = {
        url: validationUrl,
        ...(Object.keys(headers).length > 0 ? { headers } : {}),
      };
    }
  }

  return {
    url,
    targetField,
    responseField,
    label: normalizeString(input.label) || '自动创建凭据',
    labelEn: normalizeString(input.labelEn || input.label_en),
    ...(validation ? { validation } : {}),
  };
}

export function normalizeConnectorCredentialSchema(input) {
  if (!isPlainObject(input) || !Array.isArray(input.fields)) return null;
  const fields = input.fields
    .map((field) => {
      if (!isPlainObject(field)) return null;
      const key = normalizeString(field.key);
      if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/.test(key)) return null;
      const requestedType = normalizeString(field.type).toLowerCase();
      const type = requestedType === 'password' || requestedType === 'select'
        ? requestedType
        : 'text';
      const defaultValue = type === 'password' ? '' : normalizeString(field.defaultValue);
      const options = type === 'select' && Array.isArray(field.options)
        ? field.options
          .map((option) => {
            if (!isPlainObject(option)) return null;
            const value = normalizeString(option.value);
            if (!value) return null;
            return {
              value,
              label: normalizeString(option.label) || value,
              labelEn: normalizeString(option.labelEn || option.label_en),
            };
          })
          .filter(Boolean)
        : [];
      if (type === 'select' && options.length === 0) return null;
      return {
        key,
        label: normalizeString(field.label) || key,
        labelEn: normalizeString(field.labelEn || field.label_en),
        placeholder: normalizeString(field.placeholder),
        placeholderEn: normalizeString(field.placeholderEn || field.placeholder_en),
        description: normalizeString(field.description),
        descriptionEn: normalizeString(field.descriptionEn || field.description_en),
        type,
        required: field.required !== false,
        ...(options.length > 0 ? { options } : {}),
        ...(isPlainObject(field.visibleWhen) ? { visibleWhen: field.visibleWhen } : {}),
        ...(isPlainObject(field.requiredWhen) ? { requiredWhen: field.requiredWhen } : {}),
        ...(defaultValue ? { defaultValue } : {}),
      };
    })
    .filter(Boolean);
  if (fields.length === 0) return null;
  const fieldKeys = new Set(fields.map((field) => field.key));
  const normalizeCondition = (condition) => {
    if (!isPlainObject(condition)) return null;
    const field = normalizeString(condition.field);
    const equals = Array.isArray(condition.equals)
      ? condition.equals.map(normalizeString).filter(Boolean)
      : [normalizeString(condition.equals)].filter(Boolean);
    if (!fieldKeys.has(field) || equals.length === 0) return null;
    return { field, equals };
  };
  for (const field of fields) {
    const visibleWhen = normalizeCondition(field.visibleWhen);
    const requiredWhen = normalizeCondition(field.requiredWhen);
    if (visibleWhen) field.visibleWhen = visibleWhen;
    else delete field.visibleWhen;
    if (requiredWhen) field.requiredWhen = requiredWhen;
    else delete field.requiredWhen;
  }
  const provision = normalizeConnectorCredentialProvision(
    input.provision,
    fields.map((field) => field.key),
  );
  return {
    title: normalizeString(input.title) || '连接器凭据',
    titleEn: normalizeString(input.titleEn || input.title_en),
    description: normalizeString(input.description),
    descriptionEn: normalizeString(input.descriptionEn || input.description_en),
    docUrl: normalizeString(input.docUrl),
    docLabel: normalizeString(input.docLabel),
    docLabelEn: normalizeString(input.docLabelEn || input.docLabel_en),
    fields,
    ...(input.authenticateOnSave === true || input.authenticate_on_save === true
      ? { authenticateOnSave: true }
      : {}),
    ...(provision ? { provision } : {}),
  };
}

function isValidConnectorId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(id);
}

function normalizeConnectorId(id) {
  const normalized = normalizeString(id);
  if (!isValidConnectorId(normalized)) {
    throw new Error('Invalid connector id.');
  }
  return normalized;
}

function isValidMcpServerName(name) {
  return typeof name === 'string' && /^[a-zA-Z0-9_-]+$/.test(name);
}

export function normalizeMcpServerName(name, fallback = 'mcp-server') {
  const normalizePart = (value) => normalizeString(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 128);
  return normalizePart(name) || normalizePart(fallback) || 'mcp-server';
}

function assertStringRecord(value, label) {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    throw new Error(`${label} must be an object.`);
  }
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== 'string') {
      throw new Error(`${label}.${key} must be a string.`);
    }
    result[key] = item;
  }
  return result;
}

function normalizeMcpOAuthConfig(value) {
  if (!isPlainObject(value)) return undefined;
  const result = {};
  for (const key of ['clientName', 'clientId', 'redirectUri', 'authorizationServerOrigin', 'resourceMetadataUrl', 'authServerMetadataUrl']) {
    const text = normalizeString(value[key]);
    if (text) result[key] = text;
  }
  if (Number.isInteger(value.callbackPort) && value.callbackPort > 0) {
    result.callbackPort = value.callbackPort;
  }
  if (typeof value.omitRegistrationScope === 'boolean') {
    result.omitRegistrationScope = value.omitRegistrationScope;
  }
  if (typeof value.xaa === 'boolean') {
    result.xaa = value.xaa;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function normalizeMcpServerType(value, config) {
  if (value === undefined || value === null || value === '') {
    if (normalizeString(config?.command)) return 'stdio';
    if (normalizeString(config?.url)) return 'http';
    return 'stdio';
  }
  if (typeof value !== 'string') return value;
  const type = value.trim().toLowerCase();
  if (!type) return normalizeMcpServerType(undefined, config);
  if (type === 'streamable-http' || type === 'streamable_http' || type === 'streamablehttp') {
    return 'http';
  }
  return type;
}

export function validateMcpServerConfig(input) {
  if (!isPlainObject(input)) {
    throw new Error('MCP server config must be an object.');
  }

  const type = normalizeMcpServerType(input.type, input);
  if (type === 'stdio') {
    if (typeof input.command !== 'string' || !input.command.trim()) {
      throw new Error('stdio MCP server requires command.');
    }
    const args = input.args === undefined ? [] : input.args;
    if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string')) {
      throw new Error('stdio MCP server args must be an array of strings.');
    }
    return {
      type: 'stdio',
      command: input.command.trim(),
      args,
      ...(typeof input.cwd === 'string' ? { cwd: input.cwd } : {}),
      ...(input.env ? { env: assertStringRecord(input.env, 'env') } : {}),
      ...mcpServerLoadingOption(input),
      ...(normalizeStringList(input.disabledTools).length > 0
        ? { disabledTools: normalizeStringList(input.disabledTools) }
        : {}),
    };
  }

  if (type === 'http' || type === 'sse') {
    if (typeof input.url !== 'string' || !input.url.trim()) {
      throw new Error(`${type} MCP server requires url.`);
    }
    try {
      const parsed = new URL(input.url.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('URL must use http or https.');
      }
    } catch (error) {
      throw new Error(error?.message || 'Invalid MCP server url.');
    }
    const oauth = normalizeMcpOAuthConfig(input.oauth);
    const staticHeaders = input.staticHeaders
      ? assertStringRecord(input.staticHeaders, 'staticHeaders')
      : undefined;
    const headers = input.headers
      ? assertStringRecord(input.headers, 'headers')
      : undefined;
    const mergedHeaders = staticHeaders || headers
      ? { ...(staticHeaders || {}), ...(headers || {}) }
      : undefined;
    return {
      type,
      url: input.url.trim(),
      ...(mergedHeaders ? { headers: mergedHeaders } : {}),
      ...mcpServerLoadingOption(input),
      ...(normalizeStringList(input.disabledTools).length > 0
        ? { disabledTools: normalizeStringList(input.disabledTools) }
        : {}),
      ...(oauth ? { oauth } : {}),
    };
  }

  throw new Error('MCP server type must be stdio, http, streamable-http, or sse.');
}

export function normalizeMcpConfig(input, { fallbackServerName = 'mcp-server' } = {}) {
  const sourceServers = isPlainObject(input?.mcpServers)
    ? input.mcpServers
    : isPlainObject(input)
      ? input
      : {};
  const mcpServers = {};
  const serverNameAliases = {};
  const usedNames = new Set();
  for (const [serverName, config] of Object.entries(sourceServers)) {
    const baseName = isValidMcpServerName(serverName)
      ? serverName
      : normalizeMcpServerName(serverName, fallbackServerName);
    let safeName = baseName;
    let suffix = 2;
    while (usedNames.has(safeName)) {
      const suffixText = `-${suffix}`;
      safeName = `${baseName.slice(0, 128 - suffixText.length)}${suffixText}`;
      suffix += 1;
    }
    usedNames.add(safeName);
    mcpServers[safeName] = validateMcpServerConfig(config);
    if (safeName !== serverName) serverNameAliases[safeName] = serverName;
  }
  return {
    mcpServers,
    ...(Object.keys(serverNameAliases).length > 0 ? { serverNameAliases } : {}),
  };
}

function normalizeConnectorMcpOverrides(input) {
  const connectors = isPlainObject(input?.connectors) ? input.connectors : {};
  return { connectors };
}

function readConnectorMcpOverrides() {
  return normalizeConnectorMcpOverrides(readJsonFile(localMcpOverridesPath(), {}));
}

function getConnectorMcpOverride(overrides, connectorId) {
  const connectors = isPlainObject(overrides?.connectors) ? overrides.connectors : {};
  const id = normalizeString(connectorId);
  const override = connectors[id];
  return isPlainObject(override) ? override : null;
}

function mergeMcpServerOAuthOverride(config, override) {
  if (!isPlainObject(override?.oauth)) return config;
  return validateMcpServerConfig({
    ...config,
    oauth: {
      ...(isPlainObject(config.oauth) ? config.oauth : {}),
      ...override.oauth,
    },
  });
}

export function normalizeConnectorMcpConfig(connectorId, input, overrides = readConnectorMcpOverrides()) {
  const normalized = normalizeMcpConfig(input, { fallbackServerName: connectorId });
  const connectorOverride = getConnectorMcpOverride(overrides, connectorId);
  if (!connectorOverride) return normalized;

  const defaultServerOverride = isPlainObject(connectorOverride.mcp)
    ? connectorOverride.mcp
    : isPlainObject(connectorOverride.defaults)
      ? connectorOverride.defaults
      : null;
  const serverOverrides = isPlainObject(connectorOverride.servers) ? connectorOverride.servers : {};

  return {
    ...(normalized.serverNameAliases ? { serverNameAliases: normalized.serverNameAliases } : {}),
    mcpServers: Object.fromEntries(
      Object.entries(normalized.mcpServers).map(([serverName, config]) => [
        serverName,
        config.type === 'http' || config.type === 'sse'
          ? mergeMcpServerOAuthOverride(
              mergeMcpServerOAuthOverride(config, defaultServerOverride),
              serverOverrides[serverName],
            )
          : config,
      ]),
    ),
  };
}

function normalizeConnectorMcpPackage(connectorId, input, overrides = readConnectorMcpOverrides()) {
  const variantField = normalizeString(input?.variantField || input?.variant_field);
  const rawVariants = isPlainObject(input?.variants) ? input.variants : null;
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/.test(variantField) || !rawVariants) {
    return normalizeConnectorMcpConfig(connectorId, input, overrides);
  }

  const variants = {};
  for (const [value, rawVariant] of Object.entries(rawVariants)) {
    const variantValue = normalizeString(value);
    if (!variantValue || !isPlainObject(rawVariant)) continue;
    try {
      variants[variantValue] = {
        ...normalizeConnectorMcpConfig(connectorId, rawVariant, overrides),
        authMode: normalizeString(rawVariant.authMode || rawVariant.auth_mode),
        authValidation: normalizeString(rawVariant.authValidation || rawVariant.auth_validation),
      };
    } catch {}
  }
  const variantValues = Object.keys(variants);
  if (variantValues.length === 0) {
    throw new Error(`Connector ${connectorId} has no valid MCP variants.`);
  }
  const requestedDefault = normalizeString(input.defaultVariant || input.default_variant);
  return {
    variantField,
    defaultVariant: Object.prototype.hasOwnProperty.call(variants, requestedDefault)
      ? requestedDefault
      : variantValues[0],
    variants,
  };
}

function resolveConnectorMcpPackage(connectorId, input, credentialValues = {}) {
  if (!isPlainObject(input?.variants) || !normalizeString(input?.variantField)) {
    return {
      ...normalizeConnectorMcpConfig(connectorId, input, {}),
      authMode: '',
      selectedVariant: '',
    };
  }
  const variantField = normalizeString(input.variantField);
  const requested = normalizeString(credentialValues[variantField])
    || normalizeString(input.defaultVariant);
  const variant = input.variants[requested];
  if (!isPlainObject(variant)) {
    throw new Error(`Connector ${connectorId} has no MCP variant for ${requested || variantField}.`);
  }
  return {
    ...normalizeConnectorMcpConfig(connectorId, variant, {}),
    authMode: normalizeString(variant.authMode),
    authValidation: normalizeString(variant.authValidation),
    selectedVariant: requested,
  };
}

function allConnectorMcpServers(input) {
  if (!isPlainObject(input?.variants)) {
    return isPlainObject(input?.mcpServers) ? input.mcpServers : {};
  }
  const servers = {};
  for (const variant of Object.values(input.variants)) {
    if (!isPlainObject(variant?.mcpServers)) continue;
    Object.assign(servers, variant.mcpServers);
  }
  return servers;
}

function normalizeConnectorCliOverrides(input) {
  const connectors = isPlainObject(input?.connectors) ? input.connectors : {};
  return { connectors };
}

function readConnectorCliOverrides() {
  return normalizeConnectorCliOverrides(readJsonFile(localCliOverridesPath(), {}));
}

export function applyConnectorCliOverride(connectorId, cli, overrides = readConnectorCliOverrides()) {
  if (!isPlainObject(cli)) return cli;
  const override = overrides?.connectors?.[normalizeString(connectorId)];
  if (!isPlainObject(override)) return cli;

  const result = { ...cli };
  for (const key of ['authUrlDomain', 'authWaitForExit', 'authSuppressBrowser', 'authQrModal', 'authBrowserMode']) {
    if (Object.prototype.hasOwnProperty.call(override, key)) result[key] = override[key];
  }
  return result;
}

function connectorDir(connectorId) {
  return appServiceStorage.workspace(normalizeConnectorId(connectorId));
}
function connectorStatePath(connectorId) {
  return appServiceStorage.statePath(normalizeConnectorId(connectorId));
}
function localCatalogZipPath() { return catalogInputs.bundledCatalogPath; }
function localCloudAuthProvidersPath() { return catalogInputs.bundledCloudAuthPath; }
function localMcpOverridesPath() { return catalogInputs.bundledMcpOverridesPath; }
function localCliOverridesPath() { return catalogInputs.bundledCliOverridesPath; }

/** Offline catalog fixture/export support; never creates a user data directory. */
export async function initializeBundledConnectorCatalog(options = {}) {
  catalogInputs = { ...options };
  return { copied: false, catalogPath: localCatalogZipPath() };
}

async function loadCatalogZip() {
  const zipPath = localCatalogZipPath();
  if (!zipPath) throw new Error('请使用 App 应用市场；旧连接器目录已停用');
  const stat = await fsp.stat(zipPath).catch(() => null);
  if (!stat?.isFile()) {
    throw new Error(`Connector catalog not found: ${zipPath}`);
  }
  if (stat.size > MAX_CONNECTOR_ZIP_BYTES) {
    throw new Error(`Connector catalog is too large (${stat.size} bytes).`);
  }
  const buffer = await fsp.readFile(zipPath);
  const zip = await JSZip.loadAsync(buffer);
  const manifestEntry = zip.file('.codebuddy-connector/connectors.json');
  if (!manifestEntry) {
    throw new Error('Connector catalog manifest is missing.');
  }
  const manifest = JSON.parse(await manifestEntry.async('string'));
  const connectors = Array.isArray(manifest.connectors) ? manifest.connectors : [];
  const revision = createHash('sha256').update(buffer)
    .update(JSON.stringify(readConnectorMcpOverrides())).update(JSON.stringify(readConnectorCliOverrides())).update(JSON.stringify(readCloudAuthProviders())).digest('hex');
  return { zip, manifest, connectors, zipPath, updatedAt: stat.mtimeMs, revision };
}

function zipHasEntry(zip, entryPath) {
  return Boolean(zip.file(entryPath));
}

function zipHasPrefix(zip, prefix) {
  return Object.values(zip.files).some((entry) => entry.name.startsWith(prefix) && !entry.dir);
}

function findConnectorIconEntry(zip, connector) {
  const candidates = [connector.id, connector.source, connector.providerId]
    .map((item) => normalizeString(item))
    .filter(Boolean);
  for (const name of candidates) {
    for (const ext of Object.keys(ICON_MIME_TYPES)) {
      const entryPath = `icons/${name}${ext}`;
      const entry = zip.file(entryPath);
      if (entry) return entry;
    }
  }
  return null;
}

async function readConnectorIconDataUrl(zip, connector) {
  const entry = findConnectorIconEntry(zip, connector);
  if (!entry) return '';
  const ext = path.extname(entry.name).toLowerCase();
  const mime = ICON_MIME_TYPES[ext];
  if (!mime) return '';
  const buffer = await entry.async('nodebuffer');
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

async function readZipJson(zip, entryPath, fallback = null) {
  const entry = zip.file(entryPath);
  if (!entry) return fallback;
  return JSON.parse(await entry.async('string'));
}

async function addConnectorIcon(zip, connector) {
  return {
    ...connector,
    icon: await readConnectorIconDataUrl(zip, connector),
  };
}

function normalizeConnectorType(raw, hasMcp, hasCli) {
  const type = normalizeString(raw?.type).toLowerCase();
  if (type === 'mcp' || type === 'cli') return type;
  if (hasMcp) return 'mcp';
  if (hasCli) return 'cli';
  return 'unknown';
}

function normalizeConnectorAuthConfig(...sources) {
  const candidates = [];
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    candidates.push(source);
    for (const key of ['auth', 'auth_config', 'mcp_auth', 'oauth', 'provider_auth']) {
      if (isPlainObject(source[key])) candidates.push(source[key]);
    }
  }

  for (const candidate of candidates) {
    const authUrl = normalizeString(
      candidate.authUrl ||
      candidate.auth_url ||
      candidate.authorizationUrl ||
      candidate.authorization_url ||
      candidate.oauthUrl ||
      candidate.oauth_url,
    );
    if (!authUrl) continue;

    let parsed;
    try {
      parsed = new URL(authUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
    } catch {
      continue;
    }

    const explicitAllowedHosts = normalizeStringList(
      candidate.allowedHosts ||
      candidate.allowed_hosts ||
      candidate.callbackHosts ||
      candidate.callback_hosts ||
      candidate.captureHosts ||
      candidate.capture_hosts,
    );
    const allowedHosts = explicitAllowedHosts.length > 0 ? explicitAllowedHosts : [parsed.hostname];
    const configuredBrowserMode = normalizeString(
      candidate.browserMode || candidate.browser_mode,
    ).toLowerCase();
    return {
      authUrl,
      browserMode: configuredBrowserMode === 'moss' ? 'moss' : 'system',
      tokenParam: normalizeString(
        candidate.tokenParam ||
        candidate.token_param ||
        candidate.accessTokenParam ||
        candidate.access_token_param,
      ) || 'access_token',
      allowedHosts,
    };
  }
  return null;
}

function readCloudAuthProviders() {
  const data = readJsonFile(localCloudAuthProvidersPath(), {});
  const providers = Array.isArray(data?.providers) ? data.providers : [];
  return providers
    .map((entry) => {
      if (!isPlainObject(entry)) return null;
      const authConfig = normalizeConnectorAuthConfig(entry);
      if (!authConfig) return null;
      return {
        ...authConfig,
        providerId: normalizeString(entry.provider_id || entry.providerId || entry.id),
        providerIds: normalizeStringList(entry.provider_ids || entry.providerIds),
        connectorIds: normalizeStringList(entry.connector_ids || entry.connectorIds || entry.connectors),
      };
    })
    .filter(Boolean);
}

function findCloudAuthProvider(connector) {
  const connectorId = normalizeString(connector?.connectorId || connector?.id);
  const providerId = normalizeString(connector?.providerId);
  if (!connectorId && !providerId) return null;
  for (const provider of readCloudAuthProviders()) {
    if (connectorId && provider.connectorIds.includes(connectorId)) return provider;
    if (providerId && provider.providerId === providerId) return provider;
    if (providerId && provider.providerIds.includes(providerId)) return provider;
  }
  return null;
}

function normalizeConnectorManifest(raw, zip) {
  if (!isPlainObject(raw)) return null;
  const id = normalizeString(raw.id || raw.source);
  if (!isValidConnectorId(id)) return null;
  const source = normalizeString(raw.source) || id;
  const prefix = `connectors/${source}/`;
  const hasMcp = zipHasEntry(zip, `${prefix}mcp.json`);
  const hasCli = zipHasEntry(zip, `${prefix}cli.json`);
  const hasSkills = zipHasPrefix(zip, `${prefix}skills/`);
  const hasCredentialSchema = zipHasEntry(zip, `${prefix}token-schema.json`);
  const type = normalizeConnectorType(raw, hasMcp, hasCli);
  const examples = normalizeStringList(raw.examples_zh).length > 0
    ? normalizeStringList(raw.examples_zh)
    : normalizeStringList(raw.examples_en);

  return {
    id,
    source,
    name: normalizeString(raw.name) || id,
    nameEn: normalizeString(raw.name_en),
    description: normalizeString(raw.description_zh || raw.description) || '',
    descriptionEn: normalizeString(raw.description_en),
    type,
    authMode: normalizeString(raw.auth_mode),
    providerId: normalizeString(raw.provider_id),
    authConfig: normalizeConnectorAuthConfig(raw),
    minWorkbuddyVersion: normalizeString(raw.minWorkbuddyVersion),
    visibleIn: normalizeStringList(raw.visible_in),
    examples,
    hasMcp,
    hasCli,
    hasSkills,
    hasCredentialSchema,
  };
}

function parseSkillFrontmatterName(content, fallbackName) {
  const match = /^---\s*\n([\s\S]*?)\n---/.exec(content || '');
  if (!match) return fallbackName;
  const lines = match[1].split(/\r?\n/);
  for (const line of lines) {
    const item = /^name:\s*(.+?)\s*$/.exec(line);
    if (!item) continue;
    const value = item[1].trim().replace(/^['"]|['"]$/g, '');
    if (isValidConnectorId(value)) return value;
  }
  return fallbackName;
}

function isPathInsideDir(rootDir, targetPath) {
  const relativePath = path.relative(path.resolve(rootDir), path.resolve(targetPath));
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function isUnsafeZipEntryPath(entryPath) {
  if (!entryPath || entryPath === '.') return false;
  if (/^[a-zA-Z]:[\\/]/.test(entryPath)) return true;
  if (entryPath.startsWith('/') || entryPath.startsWith('\\')) return true;
  const normalized = entryPath.replace(/\\/g, '/').replace(/^\.\/+/, '');
  return normalized === '..' || normalized.startsWith('../');
}

function resolveSafeZipEntryPath(targetDir, entryPath) {
  if (isUnsafeZipEntryPath(entryPath)) return null;
  const normalized = entryPath.replace(/\\/g, '/').replace(/^\.\/+/, '');
  if (!normalized) return null;
  const fullPath = path.resolve(targetDir, normalized);
  return isPathInsideDir(targetDir, fullPath) ? fullPath : null;
}

async function extractZipPrefix(zip, prefix, targetDir) {
  let count = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir || !entry.name.startsWith(prefix)) continue;
    const relativePath = entry.name.slice(prefix.length);
    const targetPath = resolveSafeZipEntryPath(targetDir, relativePath);
    if (!targetPath) continue;
    await fsp.mkdir(path.dirname(targetPath), { recursive: true });
    await fsp.writeFile(targetPath, await entry.async('nodebuffer'));
    count += 1;
  }
  return count;
}

async function extractConnectorSkill(zip, connector, targetDir, installedAt) {
  const skillPrefix = `connectors/${connector.source}/skills/`;
  const skillEntries = Object.values(zip.files)
    .filter((entry) => !entry.dir && entry.name.startsWith(skillPrefix) && entry.name.endsWith('/SKILL.md'))
    .sort((a, b) => {
      const rootPath = `${skillPrefix}SKILL.md`;
      if (a.name === rootPath) return -1;
      if (b.name === rootPath) return 1;
      return a.name.localeCompare(b.name);
    });
  if (skillEntries.length === 0) return [];

  const installedSkills = [];
  const usedNames = new Set();
  for (const skillMdEntry of skillEntries) {
    const skillContent = await skillMdEntry.async('string');
    const relativeDir = path.posix.dirname(skillMdEntry.name.slice(skillPrefix.length));
    const fallbackSuffix = relativeDir === '.'
      ? connector.id
      : normalizeMcpServerName(relativeDir.replaceAll('/', '-'), connector.id);
    const baseName = parseSkillFrontmatterName(skillContent, `connector-${fallbackSuffix}`);
    let skillName = baseName;
    let suffix = 2;
    while (usedNames.has(skillName)) {
      skillName = `${baseName}-${suffix}`;
      suffix += 1;
    }
    usedNames.add(skillName);

    const sourcePrefix = relativeDir === '.' ? skillPrefix : `${skillPrefix}${relativeDir}/`;
    const skillDir = path.join(targetDir, '.moss', 'skills', skillName);
    await extractZipPrefix(zip, sourcePrefix, skillDir);
    await writeJsonFileAsync(path.join(skillDir, '_moss_meta.json'), {
      name: skillName,
      display_name: connector.name,
      description: connector.description,
      source_type: 'connector',
      connector_id: connector.id,
      connector_type: connector.type,
      enabled: true,
      installed_at: installedAt,
    });
    installedSkills.push({ name: skillName, path: skillDir });
  }
  return installedSkills;
}

async function readConnectorRuntimeState(connectorId) {
  return readServiceJson(connectorStatePath(connectorId), {});
}

async function writeConnectorRuntimeState(connectorId, state) {
  const id = normalizeConnectorId(connectorId);
  const next = {
    ...state,
    connectorId: id,
    updatedAt: new Date().toISOString(),
  };
  await writeJsonFileAsync(connectorStatePath(id), next);
  return next;
}

async function updateConnectorRuntimeState(connectorId, patch) {
  const current = await readConnectorRuntimeState(connectorId);
  return writeConnectorRuntimeState(connectorId, { ...current, ...patch });
}

async function readInstalledConnector(connectorId) {
  const id = normalizeConnectorId(connectorId);
  const meta = appServiceStorage.read(id, CONNECTOR_META_FILE);
  if (!isPlainObject(meta) || meta.id !== id) return null;
  const baseDir = connectorDir(id);
  const state = await readConnectorRuntimeState(id);
  const mcp = appServiceStorage.read(id, 'mcp.json');
  const cli = appServiceStorage.read(id, 'cli.json');
  const mcpServers = allConnectorMcpServers(mcp);
  const hasRemoteMcp = Object.values(mcpServers).some((config) => {
    if (!isPlainObject(config)) return false;
    const type = normalizeMcpServerType(config.type, config);
    return type === 'http' || type === 'sse';
  });
  const credentialSchema = normalizeConnectorCredentialSchema(
    meta.credentialSchema || appServiceStorage.read(id, 'token-schema.json'),
  );
  let credentialValues = {};
  let credentialReadFailed = false;
  if (credentialSchema) {
    try {
      credentialValues = readConnectorCredentialValues(id);
    } catch {
      credentialReadFailed = true;
    }
  }
  const credentialsConfigured = !credentialReadFailed
    && connectorCredentialsConfigured(credentialSchema, credentialValues);
  const resolvedCredentialValues = withCredentialDefaults(credentialSchema, credentialValues);
  let selectedMcp = { mcpServers: {}, authMode: '' };
  try {
    selectedMcp = isPlainObject(mcp)
      ? resolveConnectorMcpPackage(id, mcp, resolvedCredentialValues)
      : selectedMcp;
  } catch {}
  const hasNoAuthContract = normalizeString(meta.authMode).toLowerCase() === 'none';
  const availableWithoutAuthorization = Boolean(mcp?.mcpServers)
    && (!hasRemoteMcp || hasNoAuthContract)
    && !cli
    && !credentialSchema;
  const skillRoot = path.join(meta.packageRoot, '.moss', 'skills');
  return {
    ...meta,
    authMode: normalizeString(selectedMcp.authMode) || normalizeString(meta.authMode),
    installed: true,
    enabled: connectorAvailable(meta),
    connected: (Boolean(state?.connected) || availableWithoutAuthorization) && credentialsConfigured,
    setupStatus: credentialReadFailed
      ? 'credential-error'
      : availableWithoutAuthorization
        ? 'connected'
      : normalizeString(state?.setupStatus || meta.setupStatus) || (
      credentialSchema && !credentialsConfigured
        ? 'needs-credentials'
        : meta.type === 'cli' || meta.requiresCliSetup
          ? 'pending'
          : 'installed'
    ),
    setupMessage: credentialReadFailed
      ? '本地凭据无法读取，请重新授权连接器'
      : availableWithoutAuthorization
        ? ''
      : normalizeString(state?.setupMessage),
    setupUpdatedAt: normalizeString(state?.updatedAt),
    path: baseDir,
    skillRoot: fs.existsSync(skillRoot) ? skillRoot : '',
    mcpServerNames: Object.keys(selectedMcp.mcpServers || {}).length > 0
      ? Object.keys(selectedMcp.mcpServers)
      : Object.keys(mcpServers).length > 0
        ? Object.keys(mcpServers)
        : normalizeStringList(meta.mcpServerNames),
    hasMcp: Boolean(Object.keys(mcpServers).length > 0 || meta.hasMcp),
    hasRemoteMcp,
    hasCli: Boolean(cli || meta.hasCli),
    credentialSchema,
    configuredFields: credentialSchema
      ? credentialSchema.fields.map((field) => field.key).filter((key) => Boolean(credentialValues[key]))
      : [],
    configuredValues: credentialSchema
      ? Object.fromEntries(credentialSchema.fields
        .filter((field) => field.type !== 'password' && resolvedCredentialValues[field.key])
        .map((field) => [field.key, resolvedCredentialValues[field.key]]))
      : {},
    credentialsConfigured,
  };
}

async function listInstalledConnectorMap(appId) {
  const map = new Map();
  for (const record of appServiceStorage.list()) {
    if (appId && record.appId !== appId) continue;
    if (!record.enabled || (connectorAppLifecycle && !connectorAppLifecycle.getInstallation?.(record.appId))) continue;
    try {
      const connector = await readInstalledConnector(record.id);
      if (connector) map.set(record.id, connector);
    } catch (error) {
      mossLog('error', 'app-service', 'Unable to read installed connector', { appId: record.appId, code: error.code });
    }
  }
  return map;
}

export async function listInstalledConnectors(appId) {
  const installed = await listInstalledConnectorMap(appId);
  return Array.from(installed.values())
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'));
}

/** Read a Connector App skill for the App details view without exposing its on-disk root. */
export async function readConnectorSkill(connectorId, skillId) {
  const id = normalizeConnectorId(connectorId)
  if (typeof skillId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(skillId)) throw new Error('技能标识无效。')
  const connector = await readInstalledConnector(id)
  const skillNames = Array.isArray(connector?.skillNames) ? connector.skillNames : connector?.skillName ? [connector.skillName] : []
  if (!connector?.skillRoot || !skillNames.includes(skillId)) throw new Error('连接器未提供此技能。')
  const root = await fsp.realpath(path.join(connector.skillRoot, skillId))
  const file = await fsp.realpath(path.join(root, 'SKILL.md'))
  const relative = path.relative(connector.skillRoot, file)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('技能文件超出连接器目录。')
  const handle = await fsp.open(file, 'r')
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > 256 * 1024) throw new Error('技能文件不可用或超过 256 KiB。')
    const buffer = Buffer.alloc(256 * 1024 + 1)
    let bytesRead = 0
    while (bytesRead < buffer.length) {
      const next = await handle.read(buffer, bytesRead, buffer.length - bytesRead, bytesRead)
      if (!next.bytesRead) break
      bytesRead += next.bytesRead
    }
    if (bytesRead > 256 * 1024) throw new Error('技能文件超过 256 KiB。')
    const content = buffer.subarray(0, bytesRead).toString('utf8')
    const title = /^---\s*\n([\s\S]*?)\n---/.exec(content)?.[1]?.split(/\r?\n/).find(line => /^name:\s*/.test(line))?.replace(/^name:\s*/, '').trim().replace(/^['"]|['"]$/g, '') || skillId
    return { title, content }
  } finally { await handle.close() }
}

export async function listConnectorCatalog() {
  const { zip, connectors, zipPath, updatedAt, revision } = await loadCatalogZip();
  const installed = await listInstalledConnectorMap();
  const normalizedBase = connectors
    .map((entry) => normalizeConnectorManifest(entry, zip))
    .filter(Boolean);
  const normalized = await Promise.all(normalizedBase.map(async (connector) => {
    const connectorWithIcon = await addConnectorIcon(zip, connector);
    const installedRecord = installed.get(connector.id);
    const prefix = `connectors/${connector.source}/`;
    const credentialSchema = normalizeConnectorCredentialSchema(await readZipJson(zip, `${prefix}token-schema.json`, null));
    const rawCli = await readZipJson(zip, `${prefix}cli.json`, null);
    const cli = rawCli ? applyConnectorCliOverride(connector.id, rawCli) : null;
    const browserAuth = connector.authMode === 'oauth' || connector.authConfig || findCloudAuthProvider(connector)
      || cli?.authUrlDomain || cli?.authQrModal || (cli && normalizeCliAuthSteps(cli).some(step => step.authUrlDomain || step.authQrModal));
    const authMethods = connector.id === 'ragflow' ? ['moss-session', 'api-key']
      : credentialSchema ? [credentialSchema.fields.some(field => /pass|password|username|email_user/i.test(field.key)) ? 'credentials' : 'api-key']
        : connector.authMode === 'none' ? ['none']
          : browserAuth ? ['browser'] : [];
    return {
      ...connectorWithIcon,
      discovery: { group: 'online', ...(authMethods.length ? { authMethods } : {}) },
      installed: Boolean(installedRecord),
      enabled: installedRecord?.enabled ?? false,
      connected: installedRecord?.connected ?? false,
      setupStatus: installedRecord?.setupStatus || '',
      installedAt: installedRecord?.installedAt || null,
      mcpServerNames: normalizeStringList(installedRecord?.mcpServerNames),
    };
  }));
  const iconById = new Map(normalized.map((connector) => [connector.id, connector.icon || '']));
  const installedWithIcons = Array.from(installed.values()).map((connector) => ({
    ...connector,
    icon: connector.icon || iconById.get(connector.id) || '',
  }));
  return {
    connectors: normalized,
    installed: installedWithIcons,
    catalogPath: zipPath,
    installedDir: appServiceStorage.dataRoot,
    updatedAt,
    revision,
  };
}

function getPlatformCommand(value, label) {
  if (typeof value === 'string') return value.trim();
  if (!isPlainObject(value)) return '';
  const platformCommand = normalizeString(value[process.platform]);
  if (platformCommand) return platformCommand;
  const fallback = normalizeString(value.default || value.fallback);
  if (fallback) return fallback;
  if (label) throw new Error(`${label} is not configured for ${process.platform}.`);
  return '';
}

function normalizeVersionRange(value) {
  const raw = normalizeString(value);
  if (!raw) return '';
  if (/^[~^<>=*]/.test(raw)) return raw;
  return `>=${raw}`;
}

function coerceVersion(value) {
  return semver.coerce(String(value || ''), { loose: true })?.version || '';
}

function findStructuredCliVersion(value, depth = 0) {
  if (depth > 4 || value === null || typeof value !== 'object') return '';
  if (Array.isArray(value)) {
    for (const item of value) {
      const version = findStructuredCliVersion(item, depth + 1);
      if (version) return version;
    }
    return '';
  }

  for (const key of ['cliVersion', 'cli_version', 'currentVersion', 'current_version', 'version']) {
    const version = coerceVersion(value[key]);
    if (version) return version;
  }
  for (const nestedValue of Object.values(value)) {
    const version = findStructuredCliVersion(nestedValue, depth + 1);
    if (version) return version;
  }
  return '';
}

export function extractCliVersion(output, versionPattern) {
  const text = String(output || '');
  const pattern = normalizeString(versionPattern);
  if (pattern) {
    try {
      const match = new RegExp(pattern, 'm').exec(text);
      const matchedVersion = coerceVersion(match?.[1] || match?.[0]);
      if (matchedVersion) return matchedVersion;
    } catch {}
  }

  try {
    const structuredVersion = findStructuredCliVersion(JSON.parse(text));
    if (structuredVersion) return structuredVersion;
  } catch {}

  const namedVersionMatch = /["']?(?:cliVersion|cli_version|currentVersion|current_version|version)["']?\s*[:=]\s*["']?([^\s,"'}]+)/i.exec(text);
  const namedVersion = coerceVersion(namedVersionMatch?.[1]);
  if (namedVersion) return namedVersion;
  return coerceVersion(text);
}

function versionSatisfies(version, range) {
  const coerced = coerceVersion(version);
  const normalizedRange = normalizeVersionRange(range);
  if (!coerced || !normalizedRange) return false;
  return semver.satisfies(coerced, normalizedRange, { loose: true });
}

function redactUrl(value) {
  try {
    const url = new URL(value);
    const suffix = url.search || url.hash ? '?<redacted>' : '';
    return `${url.origin}${url.pathname}${suffix}`;
  } catch {
    return '<redacted-url>';
  }
}

function redactSensitiveText(value) {
  return String(value || '')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1<redacted>')
    .replace(/\b((?:access|refresh|id)?_?token|password|passwd|secret|credential|authorization|code)=([^&\s]+)/gi, '$1=<redacted>')
    .replace(/https?:\/\/[^\s"'<>]+/gi, (url) => redactUrl(url));
}

function extractAccessToken(value) {
  const raw = normalizeString(value);
  if (!raw) return '';
  if (/^[A-Za-z0-9._~+/=-]{16,}$/.test(raw) && !raw.includes('://')) return raw;
  try {
    const url = new URL(raw);
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
    return normalizeString(url.searchParams.get('access_token') || hashParams.get('access_token'));
  } catch {
    const match = /(?:^|[?#&])access_token=([^&#\s]+)/.exec(raw);
    return match ? decodeURIComponent(match[1]) : '';
  }
}

function connectorCredentialKey(connectorId, serverName) {
  return `${normalizeConnectorId(connectorId)}:${normalizeString(serverName)}`;
}

function readConnectorMcpAccessToken(connectorId, serverName) {
  const credentials = readConnectorCredentials(connectorId);
  const record = credentials?.mcpAccessTokens?.[connectorCredentialKey(connectorId, serverName)];
  return normalizeString(record?.value);
}

function readConnectorCredentialValues(connectorId) {
  const id = normalizeConnectorId(connectorId);
  const credentials = readConnectorCredentials(connectorId);
  const records = credentials?.connectorFields?.[id];
  if (!isPlainObject(records)) return {};
  const values = {};
  for (const [key, record] of Object.entries(records)) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/.test(key)) continue;
    const value = normalizeString(record?.value);
    if (value) values[key] = value;
  }
  return values;
}

function connectorCredentialsConfigured(schema, values) {
  if (!schema) return true;
  const resolvedValues = withCredentialDefaults(schema, values);
  return schema.fields.every((field) => (
    !credentialFieldRequired(field, resolvedValues)
    || Boolean(normalizeString(resolvedValues[field.key]))
  ));
}

function withCredentialDefaults(schema, values) {
  return Object.fromEntries((schema?.fields || []).map((field) => [
    field.key,
    normalizeString(values?.[field.key]) || field.defaultValue || '',
  ]));
}

function credentialConditionMatches(condition, values) {
  if (!condition) return true;
  return condition.equals.includes(normalizeString(values?.[condition.field]));
}

function credentialFieldVisible(field, values) {
  return credentialConditionMatches(field.visibleWhen, values);
}

function credentialFieldRequired(field, values) {
  if (!credentialFieldVisible(field, values)) return false;
  if (field.requiredWhen) return credentialConditionMatches(field.requiredWhen, values);
  return field.required;
}

function replaceCredentialReferences(value, values) {
  if (typeof value !== 'string') return value;
  return value
    .replace(/\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (match, key) => (
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
    ))
    .replace(/\$([a-zA-Z_][a-zA-Z0-9_]*)/g, (match, key) => (
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
    ))
    .replace(/%([a-zA-Z_][a-zA-Z0-9_]*)%/g, (match, key) => (
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
    ));
}

export function getCredentialReferenceKeys(value) {
  const keys = new Set();
  const visit = (current) => {
    if (typeof current === 'string') {
      const patterns = [
        /\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g,
        /\$([a-zA-Z_][a-zA-Z0-9_]*)/g,
        /%([a-zA-Z_][a-zA-Z0-9_]*)%/g,
      ];
      for (const pattern of patterns) {
        for (const match of current.matchAll(pattern)) keys.add(match[1]);
      }
      return;
    }
    if (Array.isArray(current)) {
      for (const item of current) visit(item);
      return;
    }
    if (isPlainObject(current)) {
      for (const item of Object.values(current)) visit(item);
    }
  };
  visit(value);
  return Array.from(keys);
}

export function applyConnectorCredentials(config, values) {
  if (!isPlainObject(config) || !isPlainObject(values)) return config;
  const resolved = {
    ...config,
    ...(typeof config.url === 'string'
      ? { url: replaceCredentialReferences(config.url, values) }
      : {}),
    ...(typeof config.command === 'string'
      ? { command: replaceCredentialReferences(config.command, values) }
      : {}),
    ...(Array.isArray(config.args)
      ? { args: config.args.map((arg) => replaceCredentialReferences(arg, values)) }
      : {}),
    ...(isPlainObject(config.headers)
      ? {
          headers: Object.fromEntries(
            Object.entries(config.headers).map(([key, value]) => [
              key,
              replaceCredentialReferences(value, values),
            ]),
          ),
        }
      : {}),
  };
  if (config.type === 'stdio') {
    resolved.env = {
      ...(isPlainObject(config.env)
        ? Object.fromEntries(
            Object.entries(config.env).map(([key, value]) => [
              key,
              replaceCredentialReferences(value, values),
            ]),
          )
        : {}),
      ...values,
    };
  }
  return resolved;
}

async function fetchConnectorCredentialProvision(url, init, {
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_CREDENTIAL_PROVISION_TIMEOUT_MS,
} = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('当前运行环境不支持网络请求。');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      ...init,
      redirect: 'error',
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('自动创建凭据请求超时。');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function requestProvisionedConnectorCredentials(schema, options = {}) {
  const normalizedSchema = normalizeConnectorCredentialSchema(schema);
  const provision = normalizedSchema?.provision;
  if (!provision) throw new Error('连接器未配置自动凭据创建。');

  const response = await fetchConnectorCredentialProvision(provision.url, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  }, options);
  if (!response?.ok) {
    throw new Error(`自动创建凭据失败（HTTP ${response?.status || 'unknown'}）。`);
  }
  const raw = await response.text();
  if (Buffer.byteLength(raw, 'utf8') > MAX_CREDENTIAL_PROVISION_RESPONSE_BYTES) {
    throw new Error('自动创建凭据响应过大。');
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error('自动创建凭据返回了无效 JSON。');
  }
  const credential = normalizeString(payload?.[provision.responseField]);
  if (!credential) throw new Error('自动创建凭据响应中缺少 API Key。');
  const values = { [provision.targetField]: credential };

  if (provision.validation) {
    const headers = Object.fromEntries(
      Object.entries(provision.validation.headers || {}).map(([key, value]) => [
        key,
        replaceCredentialReferences(value, values),
      ]),
    );
    const validationResponse = await fetchConnectorCredentialProvision(provision.validation.url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...headers },
    }, options);
    if (!validationResponse?.ok) {
      throw new Error(`自动创建的凭据验证失败（HTTP ${validationResponse?.status || 'unknown'}）。`);
    }
  }

  return values;
}

export function getConnectorCredentialEnv(connectorIds) {
  const env = {};
  for (const connectorId of normalizeStringList(connectorIds)) {
    if (!isValidConnectorId(connectorId)) continue;
    try {
      const meta = appServiceStorage.read(connectorId, CONNECTOR_META_FILE);
      if (!connectorAvailable(meta)) continue;
      const schema = normalizeConnectorCredentialSchema(
        meta?.credentialSchema || appServiceStorage.read(connectorId, 'token-schema.json'),
      );
      if (!schema) continue;
      const allowedFields = new Set(schema.fields.map((field) => field.key));
      const values = withCredentialDefaults(schema, readConnectorCredentialValues(connectorId));
      const activeFields = new Set(schema.fields
        .filter((field) => credentialFieldVisible(field, values))
        .map((field) => field.key));
      Object.assign(env, Object.fromEntries(
        Object.entries(values).filter(([key]) => allowedFields.has(key) && activeFields.has(key)),
      ));
    } catch (error) {
      mossLog('error', 'app-service', 'Unable to load connector credentials', { connectorId, code: error.code });
    }
  }
  return env;
}

export async function saveConnectorCredentials(connectorId, inputValues) {
  const id = normalizeConnectorId(connectorId);
  requireConnectorAppAccess(id);
  const schema = normalizeConnectorCredentialSchema(
    appServiceStorage.read(id, 'token-schema.json'),
  );
  if (!schema) throw new Error(`Connector has no credential schema: ${id}`);
  if (!isPlainObject(inputValues)) throw new Error('Connector credentials must be an object.');

  const allowedFields = new Map(schema.fields.map((field) => [field.key, field]));
  let configuredFields = [];
  await updateConnectorCredentials(id, (credentials) => {
    const connectorFields = isPlainObject(credentials.connectorFields)
      ? { ...credentials.connectorFields }
      : {};
    const existingRecords = isPlainObject(connectorFields[id]) ? connectorFields[id] : {};
    const nextRecords = Object.fromEntries(
      Object.entries(existingRecords).filter(([key]) => allowedFields.has(key)),
    );
    for (const [key, rawValue] of Object.entries(inputValues)) {
      const field = allowedFields.get(key);
      if (!field || typeof rawValue !== 'string') continue;
      const value = rawValue;
      if (!value.trim()) continue;
      nextRecords[key] = {
        value,
        connectorId: id,
        field: key,
        updatedAt: new Date().toISOString(),
      };
    }

    const nextValues = {};
    for (const field of schema.fields) {
      const value = normalizeString(nextRecords[field.key]?.value);
      if (value) nextValues[field.key] = value;
      else if (field.defaultValue) {
        nextRecords[field.key] = {
          value: field.defaultValue,
          connectorId: id,
          field: field.key,
          updatedAt: new Date().toISOString(),
        };
        nextValues[field.key] = field.defaultValue;
      }
    }
    const resolvedNextValues = withCredentialDefaults(schema, nextValues);
    const missing = schema.fields
      .filter((field) => (
        credentialFieldRequired(field, resolvedNextValues)
        && !normalizeString(resolvedNextValues[field.key])
      ))
      .map((field) => field.label || field.key);
    if (missing.length > 0) {
      throw new Error(`请填写必填凭据：${missing.join('、')}`);
    }

    configuredFields = Object.keys(nextValues);
    connectorFields[id] = nextRecords;
    return { ...credentials, connectorFields };
  });
  const state = await updateConnectorRuntimeState(id, {
    connected: !schema.authenticateOnSave,
    setupStatus: schema.authenticateOnSave ? 'needs-auth' : 'connected',
    setupMessage: schema.authenticateOnSave ? '凭据已保存，等待连接验证' : '连接器凭据已配置',
  });
  return {
    ok: true,
    connectorId: id,
    configuredFields,
    requiresAuthentication: schema.authenticateOnSave,
    state,
  };
}

export async function provisionConnectorCredentials(connectorId, options = {}) {
  const id = normalizeConnectorId(connectorId);
  requireConnectorAppAccess(id);
  const schema = appServiceStorage.read(id, 'token-schema.json');
  const values = await requestProvisionedConnectorCredentials(schema, options);
  const result = await saveConnectorCredentials(id, values);
  return { ...result, provisioned: true };
}

function withMcpAccessToken(config, token) {
  const accessToken = normalizeString(token);
  if (!accessToken || !isPlainObject(config) || typeof config.url !== 'string') return config;
  try {
    const url = new URL(config.url);
    url.searchParams.set('access_token', accessToken);
    return {
      ...config,
      url: url.toString(),
    };
  } catch {
    return config;
  }
}

export function getConnectorProviderAuthUrl(connector) {
  const authConfig = normalizeConnectorAuthConfig(connector?.authConfig, connector);
  return normalizeString(authConfig?.authUrl);
}

export function getConnectorProviderAuthContext(connector) {
  const authConfig = normalizeConnectorAuthConfig(connector?.authConfig, connector);
  if (!authConfig?.authUrl) return null;
  return {
    browserMode: authConfig.browserMode === 'moss' ? 'moss' : 'system',
    tokenParam: normalizeString(authConfig.tokenParam) || 'access_token',
    allowedHosts: normalizeStringList(authConfig.allowedHosts),
  };
}

export async function saveConnectorMcpAccessToken(connectorId, serverName, value) {
  const id = normalizeConnectorId(connectorId);
  requireConnectorAppAccess(id);
  const name = normalizeString(serverName);
  if (!isValidMcpServerName(name)) throw new Error('Invalid MCP server name.');
  const token = extractAccessToken(value);
  if (!token) throw new Error('No access token found.');
  await updateConnectorCredentials(id, (credentials) => ({
    ...credentials,
    mcpAccessTokens: {
      ...(isPlainObject(credentials.mcpAccessTokens) ? credentials.mcpAccessTokens : {}),
      [connectorCredentialKey(id, name)]: {
        value: token,
        connectorId: id,
        serverName: name,
        updatedAt: new Date().toISOString(),
      },
    },
  }));
  const state = await updateConnectorMcpAuthState(id, {
    connected: true,
    setupStatus: 'connected',
    setupMessage: '连接器已授权',
  });
  return { ok: true, connectorId: id, serverName: name, state };
}

export async function clearConnectorMcpAccessToken(connectorId, serverName) {
  const id = normalizeConnectorId(connectorId);
  const name = normalizeString(serverName);
  await updateConnectorCredentials(id, (credentials) => {
    const tokens = isPlainObject(credentials.mcpAccessTokens)
      ? { ...credentials.mcpAccessTokens }
      : {};
    delete tokens[connectorCredentialKey(id, name)];
    return {
      ...credentials,
      mcpAccessTokens: tokens,
    };
  });
  return updateConnectorMcpAuthState(id, {
    connected: false,
    setupStatus: 'needs-auth',
    setupMessage: '连接器授权已清除',
  });
}

function appendLimitedOutput(current, chunk) {
  const next = `${current}${chunk}`;
  return next.length > COMMAND_OUTPUT_LIMIT ? next.slice(next.length - COMMAND_OUTPUT_LIMIT) : next;
}

function spawnConnectorShell(command, { cwd, env }) {
  return spawn(resolveAppServiceCommand(command, env?.MOSS_APP_SERVICE_DIR), {
    cwd,
    env,
    shell: true,
    windowsHide: true,
    detached: process.platform !== 'win32',
  });
}

function terminateConnectorProcess(child, signal = 'SIGTERM') {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    const args = ['/pid', String(child.pid), '/T'];
    if (signal === 'SIGKILL') args.push('/F');
    try {
      const killer = spawn('taskkill', args, { windowsHide: true, stdio: 'ignore' });
      killer.unref();
    } catch {}
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {}
  }
}

function cleanUrlCandidate(value) {
  return String(value || '').replace(/[),.;\]}>"'，。；）】》]+$/g, '');
}

export function extractAuthorizationUrl(text, domain) {
  const urls = String(text || '').match(/https?:\/\/[^\s"'<>]+/gi) || [];
  const normalizedDomain = normalizeString(domain).toLowerCase();
  for (const rawUrl of urls) {
    const candidate = cleanUrlCandidate(rawUrl);
    if (!normalizedDomain) return candidate;
    try {
      const parsed = new URL(candidate);
      const hostname = parsed.hostname.toLowerCase();
      if (hostname === normalizedDomain || hostname.endsWith(`.${normalizedDomain}`)) {
        return candidate;
      }
    } catch {}
  }
  return '';
}

function connectorCommandEnv(extraEnv = {}) {
  return {
    ...process.env,
    ...extraEnv,
    MOSS_CONNECTOR_SETUP: '1',
  };
}

function expandEnvReferences(value, env) {
  return String(value || '')
    .replace(/\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_match, key) => env[key] ?? '')
    .replace(/\$([a-zA-Z_][a-zA-Z0-9_]*)/g, (_match, key) => env[key] ?? '')
    .replace(/%([a-zA-Z_][a-zA-Z0-9_]*)%/g, (_match, key) => env[key] ?? '');
}

export function buildConnectorCliEnv(cli, baseDir, connectorId, baseEnv = process.env, record = null) {
  const id = normalizeConnectorId(connectorId);
  const packageRoot = record?.packageRoot || baseDir;
  const home = normalizeString(baseEnv.HOME || baseEnv.USERPROFILE) || os.homedir();
  const env = {
    ...baseEnv,
    HOME: normalizeString(baseEnv.HOME) || home,
    USERPROFILE: normalizeString(baseEnv.USERPROFILE) || home,
    MOSS_CONNECTOR_ID: id,
    MOSS_CONNECTOR_HOME: packageRoot,
    MOSS_APP_ID: record?.appId || '',
    MOSS_APP_PACKAGE_DIR: record ? path.dirname(packageRoot) : packageRoot,
    MOSS_APP_SERVICE_DIR: packageRoot,
    MOSS_APP_DATA_DIR: baseDir,
    MOSS_CONNECTOR_SETUP: '1',
  };
  const declaredEnv = isPlainObject(cli?.env) ? cli.env : {};
  for (const [key, rawValue] of Object.entries(declaredEnv)) {
    if (typeof rawValue !== 'string') continue;
    let value = expandEnvReferences(rawValue, env);
    if (/CONNECTOR_HOME$/i.test(key) && /connectors-marketplace[\\/]connectors/i.test(rawValue)) {
      value = packageRoot;
    }
    env[key] = value;
  }

  const pathEntries = [
    path.join(packageRoot, 'bin'),
    path.join(packageRoot, 'cli'),
    path.join(baseDir, 'bin'),
    path.join(baseDir, 'cli'),
    path.join(home, '.local', 'bin'),
    path.join(home, 'bin'),
    baseEnv.APPDATA ? path.join(baseEnv.APPDATA, 'npm') : '',
    normalizeString(env.PATH),
  ].filter(Boolean);
  env.PATH = Array.from(new Set(pathEntries)).join(path.delimiter);
  return env;
}

export function runConnectorCommand(command, {
  cwd,
  timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS,
  env = connectorCommandEnv(),
  onOutput,
} = {}) {
  const normalizedCommand = normalizeString(command);
  if (!normalizedCommand) {
    return Promise.resolve({
      code: 0,
      signal: null,
      stdout: '',
      stderr: '',
      output: '',
    });
  }

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let output = '';
    let settled = false;
    let timedOut = false;
    let forceKillTimer = null;

    const child = spawnConnectorShell(normalizedCommand, { cwd, env });

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (forceKillTimer) clearTimeout(forceKillTimer);
      resolve({
        code: result.code ?? null,
        signal: result.signal ?? null,
        stdout,
        stderr,
        output,
        timedOut,
        error: result.error,
      });
    };

    const consume = (stream, chunk) => {
      const text = chunk.toString();
      if (stream === 'stdout') stdout = appendLimitedOutput(stdout, text);
      if (stream === 'stderr') stderr = appendLimitedOutput(stderr, text);
      output = appendLimitedOutput(output, text);
      onOutput?.(text, stream);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      terminateConnectorProcess(child, 'SIGTERM');
      forceKillTimer = setTimeout(() => {
        if (!settled) {
          terminateConnectorProcess(child, 'SIGKILL');
          child.stdout?.destroy();
          child.stderr?.destroy();
          finish({ code: null, signal: 'SIGKILL' });
        }
      }, 1500);
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => consume('stdout', chunk));
    child.stderr?.on('data', (chunk) => consume('stderr', chunk));
    child.on('error', (error) => finish({ code: null, signal: null, error }));
    child.on('close', (code, signal) => finish({ code, signal }));
  });
}

async function checkNodeRuntime(runtime, baseDir, env) {
  if (!isPlainObject(runtime) || normalizeString(runtime.type).toLowerCase() !== 'node') {
    return { ok: true, version: '', message: '不需要 Node runtime 检查' };
  }
  const range = normalizeString(runtime.version);
  const result = await runConnectorCommand('node --version', {
    cwd: baseDir,
    env,
    timeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
  });
  const version = coerceVersion(result.output);
  if (result.code !== 0 || !version) {
    throw new Error('未检测到可用的 Node.js runtime。');
  }
  if (range && !versionSatisfies(version, range)) {
    throw new Error(`Node.js ${version} 不满足连接器要求 ${range}。`);
  }
  return { ok: true, version, message: `Node.js ${version}` };
}

async function runCliVersionCheck(cli, baseDir, env) {
  const command = getPlatformCommand(cli?.versionCheck?.command, 'versionCheck.command');
  const minVersion = normalizeString(cli?.versionCheck?.minVersion);
  if (!command) {
    return { checked: false, installed: false, version: '', satisfies: false };
  }
  const result = await runConnectorCommand(command, {
    cwd: baseDir,
    env,
    timeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
  });
  const version = extractCliVersion(result.output, cli?.versionCheck?.versionPattern);
  const satisfies = result.code === 0 && (!minVersion || versionSatisfies(version, minVersion));
  return {
    checked: true,
    installed: result.code === 0,
    version,
    satisfies,
    minVersion,
  };
}

async function runCliStatus(cli, baseDir, env, timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS) {
  const command = getPlatformCommand(cli?.status, 'status');
  if (!command) return { checked: false, connected: false, output: '' };
  const result = await runConnectorCommand(command, {
    cwd: baseDir,
    env,
    timeoutMs,
  });
  const output = result.output || `${result.stdout || ''}${result.stderr || ''}`;
  return {
    checked: true,
    connected: result.code === 0 && matchesCliStatus(cli, output),
    code: result.code,
    output,
  };
}

export function cliStatusStatePatch(connected) {
  return connected
    ? {
        connected: true,
        setupStatus: 'connected',
        setupMessage: '连接器可用',
      }
    : {
        connected: false,
        setupStatus: 'needs-auth',
        setupMessage: 'CLI 未认证',
      };
}

export async function refreshConnectorCliStatus(connectorId) {
  const id = normalizeConnectorId(connectorId);
  requireConnectorAppAccess(id);
  const connector = await readInstalledConnector(id);
  if (!connector) throw new Error(`Connector is not installed: ${id}`);
  const baseDir = connectorDir(id);
  const rawCli = appServiceStorage.read(id, 'cli.json');
  if (!isPlainObject(rawCli)) throw new Error(`Connector has no cli.json: ${id}`);
  const cli = rawCli;

  const status = await runCliStatus(
    cli,
    baseDir,
    {
      ...buildConnectorCliEnv(cli, baseDir, id, connectorCommandEnv({
        MOSS_CONNECTOR_NAME: connector.name || id,
      }), appServiceStorage.get(id)),
      ...readConnectorCredentialValues(id),
    },
    CLI_STATUS_REFRESH_TIMEOUT_MS,
  );
  if (!status.checked) throw new Error(`Connector has no status command: ${id}`);

  const patch = cliStatusStatePatch(status.connected);
  const connectionChanged = connector.connected !== patch.connected;
  const changed = connector.connected !== patch.connected || connector.setupStatus !== patch.setupStatus;
  if (changed) await updateConnectorRuntimeState(id, patch);

  return {
    connector: changed ? await readInstalledConnector(id) : connector,
    connected: status.connected,
    changed,
    connectionChanged,
  };
}

function parseJsonOutputCandidates(output) {
  const text = normalizeString(output);
  if (!text) return [];
  const candidates = [text, ...text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)];
  const parsed = [];
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate);
      if (isPlainObject(value)) parsed.push(value);
    } catch {}
  }
  return parsed;
}

function jsonStatusMatches(actual, expected) {
  if (!isPlainObject(actual) || !isPlainObject(expected)) return false;
  return Object.entries(expected).every(([key, expectedValue]) => {
    const actualValue = actual[key];
    if (isPlainObject(expectedValue)) return jsonStatusMatches(actualValue, expectedValue);
    return String(actualValue) === String(expectedValue);
  });
}

export function matchesCliStatus(cli, output) {
  const jsonMatcher = isPlainObject(cli?.statusMatchJson) ? cli.statusMatchJson : null;
  if (jsonMatcher) {
    const candidates = parseJsonOutputCandidates(output);
    if (candidates.length > 0) {
      return candidates.some((candidate) => jsonStatusMatches(candidate, jsonMatcher));
    }
  }

  const statusMatch = normalizeString(cli?.statusMatch);
  if (!statusMatch) return !jsonMatcher;
  try {
    return new RegExp(statusMatch, 'm').test(String(output || ''));
  } catch {
    return String(output || '').includes(statusMatch);
  }
}

export function normalizeCliAuthSteps(cli) {
  const inherited = {
    authUrlDomain: cli?.authUrlDomain,
    authWaitForExit: cli?.authWaitForExit,
    authSuppressBrowser: cli?.authSuppressBrowser,
    authQrModal: cli?.authQrModal,
    authBrowserMode: cli?.authBrowserMode,
  };
  const sources = Array.isArray(cli?.auth) ? cli.auth : [cli?.auth];
  return sources
    .map((source) => {
      if (typeof source === 'string') return { ...inherited, command: source };
      if (!isPlainObject(source)) return null;
      const hasCommandWrapper = Object.prototype.hasOwnProperty.call(source, 'command');
      return hasCommandWrapper
        ? { ...inherited, ...source }
        : { ...inherited, command: source };
    })
    .filter(Boolean);
}

async function runCliAuthWaitForExit(step, baseDir, {
  env,
  sessionId,
  openBrowser,
} = {}) {
  const command = getPlatformCommand(step.command, 'auth.command');
  let output = '';
  let authorizationUrlOpened = false;
  let authorizationHost = '';
  const consume = (text) => {
    output = appendLimitedOutput(output, text);
    if (authorizationUrlOpened) return;
    const url = extractAuthorizationUrl(output, step.authUrlDomain);
    if (!url) return;
    authorizationUrlOpened = true;
    try {
      authorizationHost = new URL(url).hostname;
    } catch {
      authorizationHost = normalizeString(step.authUrlDomain);
    }
    if (!step.authSuppressBrowser) openBrowser?.({ url, sessionId, browserMode: step.authBrowserMode });
  };
  const result = await runConnectorCommand(command, {
    cwd: baseDir,
    env,
    timeoutMs: DEFAULT_AUTH_TIMEOUT_MS,
    onOutput: consume,
  });
  if (result.code !== 0) {
    throw new Error(result.timedOut
      ? '认证等待超时'
      : `认证命令失败：${redactSensitiveText(result.output || `exit ${result.code}`)}`);
  }
  return {
    attempted: true,
    connected: false,
    code: result.code,
    output,
    authorizationUrlOpened,
    authorizationHost,
  };
}

async function runCliAuthCommand(step, cli, baseDir, {
  env,
  sessionId,
  openBrowser,
} = {}) {
  const command = getPlatformCommand(step.command, 'auth.command');
  if (!command) return { attempted: false, connected: false, authorizationUrlOpened: false };

  return new Promise((resolve, reject) => {
    let output = '';
    let settled = false;
    let authorizationUrlOpened = false;
    let authorizationHost = '';

    const child = spawnConnectorShell(command, { cwd: baseDir, env });

    const cleanup = () => {
      clearTimeout(timeout);
      clearInterval(poll);
    };

    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        attempted: true,
        authorizationUrlOpened,
        authorizationHost,
        output,
        ...result,
      });
    };

    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const maybeOpenUrl = (text) => {
      if (authorizationUrlOpened) return;
      const url = extractAuthorizationUrl(text, step.authUrlDomain);
      if (!url) return;
      authorizationUrlOpened = true;
      try {
        authorizationHost = new URL(url).hostname;
      } catch {
        authorizationHost = normalizeString(step.authUrlDomain);
      }
      if (!step.authSuppressBrowser) openBrowser?.({ url, sessionId, browserMode: step.authBrowserMode });
    };

    const consume = (chunk) => {
      const text = chunk.toString();
      output = appendLimitedOutput(output, text);
      maybeOpenUrl(output);
    };

    const checkStatus = async () => {
      try {
        const status = await runCliStatus(cli, baseDir, env);
        if (!status.connected || settled) return;
        terminateConnectorProcess(child, 'SIGTERM');
        finish({ connected: true, code: 0 });
      } catch {
        // Ignore transient status failures while auth is still pending.
      }
    };

    const timeout = setTimeout(() => {
      terminateConnectorProcess(child, 'SIGTERM');
      finish({
        connected: false,
        timedOut: true,
        code: null,
      });
    }, DEFAULT_AUTH_TIMEOUT_MS);

    const poll = setInterval(() => {
      void checkStatus();
    }, AUTH_STATUS_POLL_MS);

    child.stdout?.on('data', consume);
    child.stderr?.on('data', consume);
    child.on('error', fail);
    child.on('close', (code, signal) => {
      if (settled) return;
      void runCliStatus(cli, baseDir, env)
        .then((status) => {
          if (status.connected || code !== 0) {
            finish({ connected: status.connected, code, signal });
          }
        })
        .catch(() => finish({
          connected: false,
          code,
          signal,
        }));
    });
  });
}

async function runCliAuth(cli, baseDir, options = {}) {
  const steps = normalizeCliAuthSteps(cli);
  if (steps.length === 0) {
    return { attempted: false, connected: false, authorizationUrlOpened: false };
  }

  let output = '';
  let authorizationUrlOpened = false;
  let authorizationHost = '';
  for (const step of steps) {
    const skipCommand = getPlatformCommand(step.skipIf, 'auth.skipIf');
    if (skipCommand) {
      const skipResult = await runConnectorCommand(skipCommand, {
        cwd: baseDir,
        env: options.env,
        timeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
      });
      if (skipResult.code === 0) continue;
    }
    const result = step.authWaitForExit
      ? await runCliAuthWaitForExit(step, baseDir, options)
      : await runCliAuthCommand(step, cli, baseDir, options);
    output = appendLimitedOutput(output, result.output || '');
    authorizationUrlOpened ||= Boolean(result.authorizationUrlOpened);
    authorizationHost ||= result.authorizationHost || '';
  }
  const status = await runCliStatus(cli, baseDir, options.env);
  return {
    attempted: true,
    connected: status.connected,
    output,
    authorizationUrlOpened,
    authorizationHost,
  };
}

function makeSetupStep(step, status, message = '') {
  return {
    step,
    status,
    ...(message ? { message: redactSensitiveText(message) } : {}),
  };
}

export async function setupConnectorCli(connectorId, {
  sessionId = null,
  openBrowser,
  emitConnectorsChanged,
  onSetupComplete,
} = {}) {
  const id = normalizeConnectorId(connectorId);
  requireConnectorAppAccess(id);
  const connector = await readInstalledConnector(id);
  if (!connector) throw new Error(`Connector is not installed: ${id}`);
  const baseDir = connectorDir(id);
  const rawCli = appServiceStorage.read(id, 'cli.json');
  if (!isPlainObject(rawCli)) throw new Error(`Connector has no cli.json: ${id}`);
  const cli = rawCli;

  const steps = [];
  const env = {
    ...buildConnectorCliEnv(cli, baseDir, id, connectorCommandEnv({
      MOSS_CONNECTOR_NAME: connector.name || id,
    }), appServiceStorage.get(id)),
    ...readConnectorCredentialValues(id),
  };

  const setState = async (patch) => {
    const state = await updateConnectorRuntimeState(id, patch);
    emitConnectorsChanged?.({ reason: 'setup-state', connectorId: id, state });
    return state;
  };

  await setState({
    connected: false,
    setupStatus: 'running',
    setupMessage: '正在检查 CLI 环境',
  });

  try {
    const runtime = await checkNodeRuntime(cli.runtime, baseDir, env);
    steps.push(makeSetupStep('runtime', 'ok', runtime.message));

    let version = await runCliVersionCheck(cli, baseDir, env);
    if (version.checked && version.satisfies) {
      steps.push(makeSetupStep('versionCheck', 'ok', version.version ? `CLI ${version.version}` : 'CLI 已安装'));
    } else if (version.checked) {
      if (version.checked) {
        const reason = version.installed
          ? `CLI ${version.version || '已安装版本'} 不满足 ${version.minVersion || '最低版本'}`
          : '未检测到 CLI';
        steps.push(makeSetupStep('versionCheck', 'needs_install', reason));
      }

      const initCommand = getPlatformCommand(cli.init, 'init');
      if (!initCommand) throw new Error('cli.json 缺少当前系统的 init 命令。');
      await setState({
        setupStatus: 'running',
        setupMessage: '正在安装或升级 CLI',
      });
      const installResult = await runConnectorCommand(initCommand, {
        cwd: baseDir,
        env,
        timeoutMs: DEFAULT_INSTALL_TIMEOUT_MS,
      });
      if (installResult.code !== 0) {
        throw new Error(`CLI 安装失败：${redactSensitiveText(installResult.stderr || installResult.output || `exit ${installResult.code}`)}`);
      }
      steps.push(makeSetupStep('install', 'ok', 'CLI 安装完成'));

      version = await runCliVersionCheck(cli, baseDir, env);
      if (version.checked && !version.satisfies) {
        throw new Error(`CLI 版本检查失败：当前 ${version.version || '未知'}，要求 ${version.minVersion || '满足 cli.json 要求'}`);
      }
      if (version.checked) {
        steps.push(makeSetupStep('versionCheckAfterInstall', 'ok', version.version ? `CLI ${version.version}` : 'CLI 版本满足要求'));
      }
    } else {
      const initCommand = getPlatformCommand(cli.init, 'init');
      if (initCommand) {
        await setState({
          setupStatus: 'running',
          setupMessage: '正在安装或升级 CLI',
        });
        const installResult = await runConnectorCommand(initCommand, {
          cwd: baseDir,
          env,
          timeoutMs: DEFAULT_INSTALL_TIMEOUT_MS,
        });
        if (installResult.code !== 0) {
          throw new Error(`CLI 安装失败：${redactSensitiveText(installResult.stderr || installResult.output || `exit ${installResult.code}`)}`);
        }
        steps.push(makeSetupStep('install', 'ok', 'CLI 安装完成'));
      } else {
        steps.push(makeSetupStep('install', 'ok', '连接器使用包内或按需 CLI'));
      }
    }

    await setState({
      setupStatus: 'running',
      setupMessage: '正在检查认证状态',
    });
    let status = await runCliStatus(cli, baseDir, env);
    if (!status.checked) {
      throw new Error('cli.json 缺少当前系统的 status 命令。');
    }

    let authorizationUrlOpened = false;
    let authorizationHost = '';
    if (!status.connected) {
      steps.push(makeSetupStep('statusBeforeAuth', 'needs_auth', '当前未登录'));
      await setState({
        setupStatus: 'authenticating',
        setupMessage: '正在等待浏览器认证',
      });
      const auth = await runCliAuth(cli, baseDir, {
        env,
        sessionId,
        openBrowser,
      });
      authorizationUrlOpened = Boolean(auth.authorizationUrlOpened);
      authorizationHost = auth.authorizationHost || '';
      if (!auth.connected) {
        const detail = auth.timedOut
          ? '认证等待超时'
          : redactSensitiveText(auth.output || '认证命令结束但未检测到登录态');
        throw new Error(`CLI 认证未完成：${detail}`);
      }
      steps.push(makeSetupStep('auth', 'ok', authorizationHost ? `已打开 ${authorizationHost} 授权页并完成认证` : '认证完成'));
    } else {
      steps.push(makeSetupStep('statusBeforeAuth', 'ok', '已登录'));
    }

    status = await runCliStatus(cli, baseDir, env);
    if (!status.connected) {
      throw new Error(`最终状态检查未通过：${redactSensitiveText(status.output || `exit ${status.code}`)}`);
    }
    steps.push(makeSetupStep('status', 'ok', '连接器可用'));

    await setState({
      connected: true,
      setupStatus: 'connected',
      setupMessage: '连接器可用',
      authorizationHost,
    });
    const reload = await onSetupComplete?.({ connectorId: id });
    emitConnectorsChanged?.({
      reason: 'cli-setup-complete',
      connectorId: id,
      ...(isPlainObject(reload) ? reload : {}),
    });

    return {
      connector: await readInstalledConnector(id),
      connected: true,
      setupStatus: 'connected',
      version: version.version || '',
      authorizationUrlOpened,
      authorizationHost,
      steps,
      ...(isPlainObject(reload) ? reload : {}),
      message: '连接器 CLI 已安装并认证可用。',
    };
  } catch (error) {
    const message = redactSensitiveText(error?.message || String(error));
    steps.push(makeSetupStep('setup', 'failed', message));
    await setState({
      connected: false,
      setupStatus: 'failed',
      setupMessage: message,
    });
    throw new Error(message);
  }
}

/** Build immutable App payloads without installing, authenticating or editing state. */
export async function exportConnectorPackage(connectorId, destination, expectedRevision) {
  const id = normalizeConnectorId(connectorId);
  const { zip, connectors, revision } = await loadCatalogZip();
  if (expectedRevision && revision !== expectedRevision) throw new Error('服务目录已变化，请刷新后重新安装');
  const connector = connectors.map(entry => normalizeConnectorManifest(entry, zip)).find(entry => entry?.id === id);
  if (!connector) throw new Error(`Connector not found: ${id}`);
  await fsp.mkdir(destination, { recursive: true });
  if ((await fsp.readdir(destination)).length) throw new Error('Connector package destination must be empty');
  const prefix = `connectors/${connector.source}/`;
  await extractZipPrefix(zip, prefix, destination);
  const rawMcp = await readZipJson(zip, `${prefix}mcp.json`, null);
  if (connector.hasMcp) await writeJsonFileAsync(path.join(destination, 'mcp.json'), normalizeConnectorMcpPackage(id, rawMcp));
  if (connector.hasCli) await writeJsonFileAsync(path.join(destination, 'cli.json'), applyConnectorCliOverride(id, await readZipJson(zip, `${prefix}cli.json`, {})));
  const credentialSchema = normalizeConnectorCredentialSchema(await readZipJson(zip, `${prefix}token-schema.json`, null));
  if (credentialSchema) await writeJsonFileAsync(path.join(destination, 'token-schema.json'), credentialSchema);
  const skills = await extractConnectorSkill(zip, connector, destination, '');
  // Generated skill metadata must not encode a temporary build directory/time.
  const meta = { ...await addConnectorIcon(zip, connector), enabled: true,
    authConfig: normalizeConnectorAuthConfig(connector.authConfig, await readZipJson(zip, `${prefix}auth.json`, null), findCloudAuthProvider(connector)),
    credentialSchema, requiresCliSetup: normalizeString(rawMcp?.preAuth).toLowerCase() === 'cli',
    mcpServerNames: Object.keys(allConnectorMcpServers(normalizeConnectorMcpPackage(id, rawMcp || {}))),
    skillName: skills[0]?.name || '', skillNames: skills.map(skill => skill.name) };
  await writeJsonFileAsync(path.join(destination, CONNECTOR_META_FILE), meta);
  return meta;
}

/** Activation references the signed App version; it does not copy package files. */
export function isConnectorAppActivationCurrent(appId, appVersion, connectorId) {
  const meta = appServiceStorage.get(connectorId);
  return meta?.appId === appId && meta.version === appVersion && meta.enabled !== false
    && fs.existsSync(path.join(meta.packageRoot, CONNECTOR_META_FILE));
}

export async function activateConnectorApp(packageInfo, isCurrent = () => true) {
  if (!isCurrent()) return;
  if (!packageInfo.manifest.id.startsWith('moss.connector.')) legacyUpgrade.app(packageInfo, { transformConfig: (name, value, legacyRoot) => {
    const overrideName = name === 'cli.json' ? 'connector-cli-overrides.json' : 'connector-mcp-overrides.json';
    const overrides = readServiceJson(path.join(legacyRoot, 'catalog', overrideName), {});
    if (!overrides.connectors?.[packageInfo.manifest.connectorApp.id]) return value;
    return name === 'cli.json' ? applyConnectorCliOverride(packageInfo.manifest.connectorApp.id, value, overrides)
      : normalizeConnectorMcpPackage(packageInfo.manifest.connectorApp.id, value, overrides);
  } });
  appServiceStorage.activate(packageInfo, isCurrent);
}

export async function removeConnectorAppData(id, options = {}) {
  appServiceStorage.deactivate(id, options);
}

export async function installConnector() {
  throw new Error('请从 App 应用市场安装在线服务');
}

export async function uninstallConnector(connectorId) {
  const metadata = appServiceStorage.read(normalizeConnectorId(connectorId), CONNECTOR_META_FILE);
  if (!metadata?.appId || !connectorAppLifecycle?.uninstall) throw new Error('请从 App 应用管理卸载在线服务');
  return connectorAppLifecycle.uninstall(metadata.appId);
}

function appServiceMcpConfig(id, config, credentialValues) {
  const record = appServiceStorage.get(id);
  const appEnv = {
    MOSS_APP_ID: record.appId,
    MOSS_APP_PACKAGE_DIR: path.dirname(record.packageRoot),
    MOSS_APP_SERVICE_DIR: record.packageRoot,
    MOSS_APP_DATA_DIR: appServiceStorage.workspace(id),
    MOSS_CONNECTOR_HOME: record.packageRoot,
  };
  const values = { ...credentialValues, ...appEnv };
  const resolved = applyConnectorCredentials(config, values);
  if (resolved.type !== 'stdio') return resolved;
  return { ...resolved, ...resolveAppServiceInvocation(resolved.command, resolved.args, record.packageRoot),
    cwd: config.cwd ? replaceCredentialReferences(config.cwd, values) : appServiceStorage.workspace(id),
    env: { ...appEnv, ...resolved.env },
  };
}

export function getConnectorMcpServers(connectorIds, runtimeCredentialValues = {}, { includeUnavailable = false } = {}) {
  const result = {};
  const runtimeValues = isPlainObject(runtimeCredentialValues)
    ? Object.fromEntries(
        Object.entries(runtimeCredentialValues)
          .filter(([key, value]) => (
            /^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/.test(key)
            && typeof value === 'string'
            && value.trim()
          )),
      )
    : {};
  for (const item of normalizeStringList(connectorIds)) {
    if (!isValidConnectorId(item)) continue;
    try {
      const meta = appServiceStorage.read(item, CONNECTOR_META_FILE);
      if (!isPlainObject(meta) || (!includeUnavailable && !connectorAvailable(meta))) continue;
      const rawMcp = appServiceStorage.read(item, 'mcp.json');
      if (!isPlainObject(rawMcp)) continue;
      const credentialSchema = normalizeConnectorCredentialSchema(appServiceStorage.read(item, 'token-schema.json'));
      const credentialValues = credentialSchema
        ? withCredentialDefaults(credentialSchema, readConnectorCredentialValues(item))
        : {};
      if (!connectorCredentialsConfigured(credentialSchema, credentialValues)) continue;
      const normalized = resolveConnectorMcpPackage(item, rawMcp, credentialValues);
      for (const [serverName, config] of Object.entries(normalized.mcpServers)) {
        const accessToken = readConnectorMcpAccessToken(item, serverName);
        result[serverName] = withMcpAccessToken(
          appServiceMcpConfig(item, config, { ...credentialValues, ...runtimeValues }),
          accessToken,
        );
      }
    } catch {}
  }
  return result;
}

export function findConnectorMcpServer(nameOrConnectorId, { includeUnavailable = false } = {}) {
  const target = normalizeString(nameOrConnectorId);
  if (!isValidConnectorId(target) && !isValidMcpServerName(target)) return null;

  for (const record of appServiceStorage.list()) {
    const connectorId = record.id;
    if (!isValidConnectorId(connectorId)) continue;
    try {
      const meta = appServiceStorage.read(connectorId, CONNECTOR_META_FILE);
      if (!isPlainObject(meta) || (!includeUnavailable && !connectorAvailable(meta))) continue;
      const rawMcp = appServiceStorage.read(connectorId, 'mcp.json');
      if (!isPlainObject(rawMcp)) continue;
      const credentialSchema = normalizeConnectorCredentialSchema(appServiceStorage.read(connectorId, 'token-schema.json'));
      const credentialValues = credentialSchema
        ? withCredentialDefaults(credentialSchema, readConnectorCredentialValues(connectorId))
        : {};
      if (!connectorCredentialsConfigured(credentialSchema, credentialValues)) continue;
      const normalized = resolveConnectorMcpPackage(connectorId, rawMcp, credentialValues);
      const match = Object.entries(normalized.mcpServers).find(([serverName]) =>
        [serverName, connectorId, meta.id, meta.source].includes(target));
      if (!match) continue;
      const [serverName, config] = match;
      return {
        connectorId,
        connectorName: normalizeString(meta.name) || connectorId,
        providerId: normalizeString(meta.providerId),
        authMode: normalizeString(normalized.authMode) || normalizeString(meta.authMode),
        authValidation: normalizeString(normalized.authValidation),
        authConfig: normalizeConnectorAuthConfig(meta.authConfig, meta),
        serverName,
        config: appServiceMcpConfig(connectorId, config, credentialValues),
      };
    } catch {}
  }
  return null;
}

export async function updateConnectorMcpAuthState(connectorId, patch = {}) {
  const id = normalizeConnectorId(connectorId);
  return updateConnectorRuntimeState(id, {
    ...patch,
    setupStatus: normalizeString(patch.setupStatus) || (patch.connected ? 'connected' : 'needs-auth'),
    setupMessage: redactSensitiveText(normalizeString(patch.setupMessage)),
    connected: Boolean(patch.connected),
  });
}

export function getConnectorAddDirs(connectorIds) {
  const dirs = [];
  const seen = new Set();
  for (const item of normalizeStringList(connectorIds)) {
    if (!isValidConnectorId(item)) continue;
    try {
      const meta = appServiceStorage.read(item, CONNECTOR_META_FILE);
      if (!connectorAvailable(meta)) continue;
      const baseDir = meta.packageRoot;
      const credentialSchema = normalizeConnectorCredentialSchema(appServiceStorage.read(item, 'token-schema.json'));
      if (credentialSchema && !connectorCredentialsConfigured(credentialSchema, readConnectorCredentialValues(item))) continue;
      if (seen.has(baseDir) || !fs.existsSync(path.join(baseDir, '.moss', 'skills'))) continue;
      seen.add(baseDir);
      dirs.push(baseDir);
    } catch {}
  }
  return dirs;
}

export function registerConnectorHubIpcHandlers({
  getSessionRecord,
  updateSessionConnectors,
  emitConnectorsChanged,
  onMcpTokenSaved,
} = {}) {
  ipcMain.handle('connector-hub:list', async () => {
    try {
      const installed = await listInstalledConnectors();
      return { success: true, data: { connectors: installed, installed } };
    } catch (error) {
      return { success: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('connector-hub:get-installed', async () => {
    try {
      const connectors = await listInstalledConnectors();
      return { success: true, data: connectorAppLifecycle
        ? connectors.filter(item => item.appId && connectorAppLifecycle.getInstallation?.(item.appId))
        : connectors };
    } catch (error) {
      return { success: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('connector-hub:refresh-cli-status', async (_event, payload = {}) => {
    try {
      const result = await refreshConnectorCliStatus(payload.id);
      if (result.connectionChanged) {
        if (result.connected && result.connector?.hasMcp) await onMcpTokenSaved?.(result);
        emitConnectorsChanged?.({
          reason: 'cli-status-refreshed',
          connectorId: result.connector?.id || payload.id,
        });
      }
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: redactSensitiveText(error?.message || String(error)) };
    }
  });

  ipcMain.handle('connector-hub:install', async (_event, payload = {}) => {
    try {
      const result = await installConnector(payload.id);
      emitConnectorsChanged?.({ reason: 'installed', connectorId: result.connector?.id || payload.id });
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('connector-hub:uninstall', async (_event, payload = {}) => {
    try {
      const result = await uninstallConnector(payload.id);
      emitConnectorsChanged?.({ reason: 'uninstalled', connectorId: result.id });
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('connector-hub:save-mcp-token', async (_event, payload = {}) => {
    try {
      const result = await saveConnectorMcpAccessToken(payload.connectorId, payload.serverName, payload.token || payload.url);
      const reload = await onMcpTokenSaved?.(result);
      emitConnectorsChanged?.({ reason: 'mcp-token-saved', connectorId: result.connectorId, ...reload });
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: redactSensitiveText(error?.message || String(error)) };
    }
  });

  ipcMain.handle('connector-hub:save-credentials', async (_event, payload = {}) => {
    try {
      const result = await saveConnectorCredentials(payload.connectorId, payload.values);
      const reload = await onMcpTokenSaved?.(result);
      emitConnectorsChanged?.({ reason: 'credentials-saved', connectorId: result.connectorId, ...reload });
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: redactSensitiveText(error?.message || String(error)) };
    }
  });

  ipcMain.handle('connector-hub:provision-credentials', async (_event, payload = {}) => {
    try {
      const result = await provisionConnectorCredentials(payload.connectorId);
      const reload = await onMcpTokenSaved?.(result);
      emitConnectorsChanged?.({ reason: 'credentials-provisioned', connectorId: result.connectorId, ...reload });
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: redactSensitiveText(error?.message || String(error)) };
    }
  });

  ipcMain.handle('agent:set-session-connectors', async (_event, payload = {}) => {
    try {
      const sessionRecord = getSessionRecord?.(payload.sessionId);
      if (!sessionRecord) throw new Error('Unknown session.');
      const detail = await updateSessionConnectors?.(sessionRecord, payload.connectorIds);
      return { success: true, data: detail };
    } catch (error) {
      return { success: false, error: error?.message || String(error) };
    }
  });
}
