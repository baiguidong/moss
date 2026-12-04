#!/usr/bin/env bash

set -Eeuo pipefail
umask 077

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
docker_config=''
cleanup() {
  [[ -z "$docker_config" ]] || rm -rf "$docker_config"
}
trap cleanup EXIT

for command_name in curl docker jq openssl; do
  command -v "$command_name" >/dev/null 2>&1 \
    || { echo "ERROR: $command_name is required" >&2; exit 1; }
done
docker compose version >/dev/null 2>&1 \
  || { echo 'ERROR: Docker Compose v2 is required' >&2; exit 1; }

if command -v systemctl >/dev/null 2>&1 \
  && systemctl is-active --quiet moss-server.service; then
  echo 'ERROR: legacy moss-server.service is active; stop and disable it before starting Compose' >&2
  exit 1
fi

"$SCRIPT_DIR/configure.sh" "$SCRIPT_DIR/.env"

# shellcheck disable=SC1091
source "$SCRIPT_DIR/scripts/common.sh"
ensure_integration_network

if [[ "${PULL_IMAGES:-1}" == 1 ]]; then
  registry_token="${MOSS_REGISTRY_TOKEN:-}"
  registry_username="${MOSS_REGISTRY_USERNAME:-$(env_value MOSS_REGISTRY_USERNAME)}"
  if [[ -n "$registry_token" ]]; then
    [[ -n "$registry_username" ]] \
      || die 'MOSS_REGISTRY_USERNAME is required with MOSS_REGISTRY_TOKEN'
    docker_config="$(mktemp -d)"
    export DOCKER_CONFIG="$docker_config"
    printf '%s' "$registry_token" | docker login "$(env_value MOSS_REGISTRY)" \
      --username "$registry_username" --password-stdin
  fi
  log 'Pulling Moss Server, WebUI, MySQL, and Nginx images'
  compose pull
  docker pull "$(env_value MOSS_WEB_IMAGE)"
elif [[ "${MOSS_OFFLINE_INSTALL:-0}" == 1 ]]; then
  images="$(compose --profile '*' config --images)"
  while IFS= read -r image; do
    docker image inspect "$image" >/dev/null || die "required local image is missing: $image"
  done <<< "$images"
fi

web_image_id="$(docker image inspect -f '{{.Id}}' "$(env_value MOSS_WEB_IMAGE)")"
[[ "$web_image_id" =~ ^sha256:[a-f0-9]{64}$ ]] || die 'Cannot resolve WebUI release image'
prepare_gateway_renderer "$web_image_id" "$SCRIPT_DIR/gateway-renderer"
set_env_value MOSS_WEB_IMAGE_ID "$web_image_id"
set_env_value MOSS_GATEWAY_RENDERER_VERSION "${web_image_id#sha256:}"

"$SCRIPT_DIR/scripts/cleanup-legacy.sh"
log 'Starting New API'
if ! compose_up -d mysql new-api; then
  show_failure_logs
  die 'failed to start New API'
fi
if ! ensure_new_api_admin_key; then
  show_failure_logs
  die 'failed to configure New API gateway'
fi
log 'Starting Moss Server and cloud WebUI with HTTPS'
if ! compose_up -d server server-app-gateway server-app-host web-gateway cloud-worker new-api-oidc-init new-api-user-sync; then
  show_failure_logs
  die 'failed to start Moss Server'
fi
wait_for_new_api_oidc_init
# Nginx resolves Docker service names when it starts. Recreate it after a
# server replacement so it cannot retain the previous container IP address.
if ! compose_up -d --force-recreate nginx; then
  show_failure_logs
  die 'failed to start Moss Server reverse proxy'
fi
wait_for_server
if [[ "$(env_value MOSS_LOCAL_WORKER_ENABLED)" == 1 ]]; then
  for attempt in $(seq 1 60); do
    if compose exec -T web-gateway moss-web-gateway workers \
        | jq -e 'any(.[]; .id == "local" and .online)' >/dev/null; then break; fi
    [[ "$attempt" != 60 ]] || die 'Local cloud Worker did not become ready'
    sleep 2
  done
fi
if ! "$SCRIPT_DIR/scripts/cloud-storage-init.sh"; then
  echo 'Cloud storage initialization failed. Moss Server remains available; rerun scripts/cloud-storage-init.sh to retry.' >&2
fi

server_home="$(env_value MOSS_SERVER_HOME)"
config_path="$server_home/server.json"
show_bootstrap_credentials=0
jq -e '.bootstrapAdmin.password | type == "string" and length > 0' \
  "$config_path" >/dev/null 2>&1 && show_bootstrap_credentials=1
jq 'del(.bootstrapAdmin.password)' "$config_path" > "$config_path.new"
mv "$config_path.new" "$config_path"
chmod 0600 "$config_path"

compose ps
printf '\nMoss WebUI is ready at %s/\n' "$(env_value MOSS_WEB_ORIGIN)"
printf '\nMoss Server is ready at https://%s' "$(env_value MOSS_PUBLIC_HOST)"
[[ "$(env_value MOSS_HTTPS_PORT)" == 443 ]] || printf ':%s' "$(env_value MOSS_HTTPS_PORT)"
printf '/admin/\n'
if [[ "$show_bootstrap_credentials" == 1 ]]; then
  printf 'Administrator: %s\n' "$(env_value MOSS_ADMIN_USERNAME)"
fi
