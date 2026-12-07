#!/usr/bin/env bash

set -Eeuo pipefail
umask 077

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$ROOT_DIR/.env"
ENV_EXAMPLE="$ROOT_DIR/.env.example"
SOURCE_ENV="${1:-$ENV_FILE}"

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[[ -f "$ENV_EXAMPLE" ]] || die "missing $ENV_EXAMPLE"
for command_name in jq openssl; do
  command -v "$command_name" >/dev/null 2>&1 || die "$command_name is required"
done

read_file_value() {
  local file="$1" key="$2"
  [[ -f "$file" ]] || return 0
  sed -n -E "s/^${key}=//p" "$file" | tail -n 1 \
    | sed -E 's/[[:space:]]+#.*$//; s/^"//; s/"$//'
}

read_value() {
  local key="$1" value="${!1-}"
  [[ -n "$value" ]] || value="$(read_file_value "$SOURCE_ENV" "$key")"
  [[ -n "$value" ]] || value="$(read_file_value "$ENV_EXAMPLE" "$key")"
  printf '%s' "$value"
}

set_env() {
  local key="$1" value="$2" escaped
  [[ "$value" != *$'\n'* && "$value" != *$'\r'* && "$value" != *[[:space:]]* ]] \
    || die "$key may not contain whitespace"
  escaped="$(printf '%s' "$value" | sed 's/[&|]/\\&/g')"
  if grep -qE "^${key}=" "$ENV_FILE" 2>/dev/null; then
    sed -i.bak "s|^${key}=.*|${key}=${escaped}|" "$ENV_FILE"
    rm -f "$ENV_FILE.bak"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

apply_setting() {
  local key="$1" fallback="$2" value
  value="$(read_value "$key")"
  [[ -n "$value" ]] || value="$fallback"
  set_env "$key" "$value"
}

if [[ ! -f "$ENV_FILE" ]]; then
  install -m 0600 "$ENV_EXAMPLE" "$ENV_FILE"
fi

apply_setting COMPOSE_PROJECT_NAME moss-server
apply_setting MOSS_SERVER_APP_GATEWAY_SECRET "$(openssl rand -hex 32)"
apply_setting MOSS_OFFLINE_INSTALL 0
if [[ -n "${MOSS_BUNDLED_APP_NODE_IMAGE+x}" ]]; then
  set_env MOSS_BUNDLED_APP_NODE_IMAGE "$MOSS_BUNDLED_APP_NODE_IMAGE"
fi
apply_setting MOSS_REGISTRY ghcr.io
apply_setting MOSS_REGISTRY_USERNAME ''
apply_setting MOSS_SERVER_IMAGE ''
apply_setting MOSS_CLOUD_UPGRADE_IDLE_SECONDS 600
apply_setting MOSS_LOCAL_WORKER_ENABLED 1
[[ "$(read_file_value "$ENV_FILE" MOSS_LOCAL_WORKER_ENABLED)" =~ ^[01]$ ]] || { echo 'MOSS_LOCAL_WORKER_ENABLED must be 0 or 1' >&2; exit 1; }
apply_setting MOSS_CLOUD_MAX_USERS 20
apply_setting MOSS_CLOUD_CPUS 1
apply_setting MOSS_CLOUD_MEMORY_MB 1024
apply_setting MOSS_CLOUD_PIDS 512
apply_setting MOSS_CLOUD_STARTUP_TIMEOUT_SECONDS 300
apply_setting MOSS_WEB_IMAGE ghcr.io/baiguidong/moss-webui:latest
apply_setting MOSS_WORKER_IMAGE ghcr.io/baiguidong/moss-cloud-worker:latest
apply_setting MOSS_WEB_HTTPS_PORT 8444
apply_setting NGINX_IMAGE docker.m.daocloud.io/library/nginx:alpine
apply_setting MINIO_IMAGE docker.1ms.run/pgsty/silo:RELEASE.2026-08-06T00-00-00Z
apply_setting SILO_ROOT_USER moss-admin
apply_setting SILO_ROOT_PASSWORD "$(openssl rand -hex 32)"
apply_setting MOSS_INTEGRATION_NETWORK moss-integrations
apply_setting MOSS_NEW_API_ENABLED 1
apply_setting MOSS_NEW_API_BASE_URL http://new-api:3000
apply_setting MOSS_NEW_API_API_KEY ''
apply_setting MOSS_NEW_API_CATALOG_API_KEY ''
apply_setting MOSS_NEW_API_INITIAL_QUOTA 0
apply_setting MOSS_NEW_API_NODE_NAME moss-router
apply_setting NEW_API_REDIS_PASSWORD "$(openssl rand -hex 32)"
apply_setting MOSS_OIDC_NEW_API_CLIENT_ID new-api
apply_setting MOSS_OIDC_NEW_API_CLIENT_SECRET "$(openssl rand -hex 32)"
apply_setting MOSS_OIDC_WEB_CLIENT_ID moss-web
apply_setting MOSS_OIDC_DESKTOP_CLIENT_ID moss-desktop
apply_setting NEW_API_ADMIN_USERNAME admin
apply_setting NEW_API_ADMIN_PASSWORD "$(openssl rand -hex 16)"
apply_setting MOSS_SERVER_HOME /data/moss-server
apply_setting MOSS_HTTPS_PORT 443
apply_setting MOSS_ADMIN_USERNAME admin
if [[ -n "${MOSS_ADMIN_PASSWORD_FILE:-}" ]]; then
  [[ -s "$MOSS_ADMIN_PASSWORD_FILE" ]] || die 'empty or unreadable bootstrap password file'
  set_env MOSS_ADMIN_PASSWORD ''
else
  apply_setting MOSS_ADMIN_PASSWORD password
fi
apply_setting TZ Asia/Shanghai
apply_setting MYSQL_IMAGE mysql:8.4.8
apply_setting MOSS_DB_NAME moss
apply_setting MOSS_DB_USER moss
apply_setting MOSS_DB_PASSWORD moss_internal_password
apply_setting MOSS_DB_ROOT_PASSWORD moss_root_internal_password

# Remove configuration from the retired standalone LiteLLM deployment.
for obsolete_key in MOSS_LITELLM_ENABLED MOSS_LITELLM_BASE_URL MOSS_LITELLM_PUBLIC_BASE_URL MOSS_LITELLM_KEY_TTL_SEC MOSS_LITELLM_MASTER_KEY MOSS_NEW_API_DEFAULT_MODEL MOSS_NEW_API_MODELS MOSS_NEW_API_FAST_MODEL; do
  sed -i.bak "/^${obsolete_key}=/d" "$ENV_FILE"
done
rm -f "$ENV_FILE.bak"

[[ "$(read_value MOSS_DB_NAME)" =~ ^[A-Za-z0-9_]+$ ]] || die 'MOSS_DB_NAME must contain only letters, numbers and underscores'
[[ "$(read_value MOSS_DB_USER)" =~ ^[A-Za-z0-9_]+$ && "$(read_value MOSS_DB_USER)" != root ]] || die 'MOSS_DB_USER must be a non-root application username'


for image_key in MOSS_SERVER_IMAGE MYSQL_IMAGE; do
  image_value="$(read_value "$image_key")"
  [[ -n "$image_value" && "$image_value" != *[[:space:]]* ]] \
    || die "$image_key must be a non-empty image reference without whitespace"
done

public_host="$(read_value MOSS_PUBLIC_HOST)"
if [[ -z "$public_host" || "$public_host" == auto ]]; then
  public_host="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  public_host="${public_host:-127.0.0.1}"
fi
[[ "$public_host" =~ ^([A-Za-z0-9._-]+|[0-9A-Fa-f:]+)$ ]] \
  || die 'MOSS_PUBLIC_HOST must be an IP address or hostname without a URL scheme'
set_env MOSS_PUBLIC_HOST "$public_host"

server_home="$(read_value MOSS_SERVER_HOME)"
[[ "$server_home" == /* ]] || die 'MOSS_SERVER_HOME must be an absolute path'
integration_network="$(read_value MOSS_INTEGRATION_NETWORK)"
[[ "$integration_network" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] \
  || die 'MOSS_INTEGRATION_NETWORK contains invalid characters'
new_api_node_name="$(read_value MOSS_NEW_API_NODE_NAME)"
[[ "$new_api_node_name" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] \
  || die 'MOSS_NEW_API_NODE_NAME contains invalid characters'
https_port="$(read_value MOSS_HTTPS_PORT)"
[[ "$https_port" =~ ^[0-9]+$ ]] && ((https_port >= 1 && https_port <= 65535)) \
  || die 'MOSS_HTTPS_PORT must be between 1 and 65535'

if [[ "$public_host" == *:* ]]; then
  public_authority="[$public_host]"
  certificate_san="IP:$public_host"
elif [[ "$public_host" =~ ^[0-9]+(\.[0-9]+){3}$ ]]; then
  public_authority="$public_host"
  certificate_san="IP:$public_host"
else
  public_authority="$public_host"
  certificate_san="DNS:$public_host"
fi
public_url="https://${public_authority}"
[[ "$https_port" == 443 ]] || public_url="${public_url}:${https_port}"

new_api_public_base_url="$(read_file_value "$SOURCE_ENV" MOSS_NEW_API_PUBLIC_BASE_URL)"
if [[ -z "$new_api_public_base_url" ]]; then
  new_api_public_base_url="http://${public_authority}:3000"
fi
set_env MOSS_NEW_API_PUBLIC_BASE_URL "$new_api_public_base_url"
# Desktop inference uses the TLS entry. Router's console/OIDC may have its own origin.
if [[ "$new_api_public_base_url" == https://* ]]; then
  set_env MOSS_NEW_API_MODEL_BASE_URL "$new_api_public_base_url"
else
  set_env MOSS_NEW_API_MODEL_BASE_URL "$public_url"
fi

web_port="$(read_value MOSS_WEB_HTTPS_PORT)"
[[ "$web_port" =~ ^[0-9]+$ ]] && ((web_port >= 1 && web_port <= 65535)) \
  || die 'MOSS_WEB_HTTPS_PORT must be between 1 and 65535'
if [[ "$web_port" == "$https_port" ]]; then
  die 'MOSS_WEB_HTTPS_PORT must differ from MOSS_HTTPS_PORT'
fi
# Server and personal computers share one public origin.
web_origin="$public_url"
set_env MOSS_WEB_ORIGIN "$web_origin"
if [[ -f "$ROOT_DIR/nginx.conf" ]]; then
  sed "s|return 308 https://[^;]*;|return 308 $public_url\\\$request_uri;|" "$ROOT_DIR/nginx.conf" > "$ROOT_DIR/nginx.conf.new"
  mv "$ROOT_DIR/nginx.conf.new" "$ROOT_DIR/nginx.conf"
fi

install -d -m 0700 "$server_home" "$server_home/var/lib" \
  "$server_home/var/run" "$server_home/var/log" "$ROOT_DIR/tls"

config_path="$server_home/server.json"
if [[ -f "$config_path" ]]; then
  jq -e 'type == "object"' "$config_path" >/dev/null \
    || die "existing server config is not a valid JSON object: $config_path"
  jq --arg publicUrl "$public_url" \
    '.server = ((.server // {}) + {host: "0.0.0.0", port: 43127, publicUrl: $publicUrl})' \
    "$config_path" > "$config_path.new"
else
  if [[ -n "${MOSS_ADMIN_PASSWORD_FILE:-}" ]]; then
    password_arg=(--rawfile password "$MOSS_ADMIN_PASSWORD_FILE")
  else
    password_arg=(--arg password "$(read_value MOSS_ADMIN_PASSWORD)")
  fi
  jq -n \
    --arg publicUrl "$public_url" \
    --arg username "$(read_value MOSS_ADMIN_USERNAME)" \
    "${password_arg[@]}" \
    --arg root "$server_home" \
    '{
      server: {host: "0.0.0.0", port: 43127, publicUrl: $publicUrl},
      auth: {mode: "local", tokenTtlSec: 3600},
      bootstrapAdmin: {username: $username, password: $password},
      storage: {
        rootDir: $root,
        dataDir: ($root + "/var/lib"),
        runDir: ($root + "/var/run"),
        logDir: ($root + "/var/log")
      },
      runtimeDefaults: {idleTimeoutMs: 600000, maxSessions: 32},
      docker: {stopTimeoutSec: 10, labels: {}},
      recovery: {
        startupPolicy: "reattach-or-resume",
        heartbeatTimeoutMs: 30000,
        reattachProbeTimeoutMs: 3000,
        resumeOnMissingRuntime: true
      },
      logging: {level: "info"},
      apps: {}
    }' > "$config_path.new"
fi
mv "$config_path.new" "$config_path"
jq --arg database "$(read_value MOSS_DB_NAME)" '
  .database = {
    driver: "mysql", host: "mysql", port: 3306, database: $database,
    userEnv: "MOSS_DB_USER", passwordEnv: "MOSS_DB_PASSWORD",
    connectionLimit: 10, connectTimeoutMs: 10000
  } | del(.storage.dbPath)
' "$config_path" > "$config_path.new"
mv "$config_path.new" "$config_path"
jq 'if has("cloudStorage") then . else .cloudStorage = {
  enabled: true, endpoint: "http://silo:9000", bucket: "moss-cloud-storage",
  region: "us-east-1", forcePathStyle: true, quotaBytes: 107374182400,
  uploadTtlMs: 604800000
} end' "$config_path" > "$config_path.new"
mv "$config_path.new" "$config_path"

settings_path="$server_home/settings.json"
if [[ -f "$settings_path" ]]; then
  jq -e 'type == "object"' "$settings_path" >/dev/null || die "invalid settings: $settings_path"
else
  printf '{}\n' > "$settings_path"
fi

cert_path="$ROOT_DIR/tls/server.crt"
key_path="$ROOT_DIR/tls/server.key"
cert_host_path="$ROOT_DIR/tls/public-host"
cert_host=''
[[ ! -f "$cert_host_path" ]] || cert_host="$(<"$cert_host_path")"
if [[ ! -f "$cert_path" || ! -f "$key_path" || "$cert_host" != "$public_host" ]]; then
  openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 825 \
    -subj "/CN=$public_host" -addext "subjectAltName=$certificate_san" \
    -keyout "$key_path" -out "$cert_path" >/dev/null 2>&1
  printf '%s\n' "$public_host" > "$cert_host_path"
fi

# Only the public Worker certificate is mounted by the router.
local_identity="$ROOT_DIR/local-worker"
install -d -m 0700 "$local_identity"
if [[ ! -s "$local_identity/server.crt" || ! -s "$local_identity/server.key" ]]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 825 \
    -subj /CN=cloud-worker -addext subjectAltName=DNS:cloud-worker \
    -keyout "$local_identity/server.key" -out "$local_identity/server.crt" >/dev/null 2>&1
fi

chmod 0600 "$ENV_FILE" "$config_path" "$settings_path" "$key_path" "$cert_host_path"
chmod 0644 "$cert_path"
sed -i.bak '/^\(MOSS_WEB_ENABLED\|MOSS_WEB_DEPLOY_MODE\|MOSS_WEB_OWNER_ID\|MOSS_WEB_OWNER_ORG_ID\|SILO_MC_IMAGE\)=/d' "$ENV_FILE"
rm -f "$ENV_FILE.bak"
printf 'Moss Server configuration: %s\n' "$config_path"
printf 'Moss Server URL: %s\n' "$public_url"
printf 'Self-signed certificate: %s\n' "$cert_path"
