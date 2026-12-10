#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
src="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dir="${MOSS_WORKER_HOME:-/data/moss-cloud-worker}"
[[ "$dir" == /* && "$dir" != / ]] || { echo 'Invalid worker directory' >&2; exit 1; }
install -d -m 0700 "$dir/identity"
cd "$dir"
existing() { if [[ -f .env ]]; then sed -n "s/^$1=//p" .env | head -1; fi; }
address="${MOSS_WORKER_ADDRESS:-$(existing MOSS_WORKER_ADDRESS)}"
address="${address:-$(hostname -I | awk '{print $1}')}"
id="${MOSS_WORKER_ID:-$(existing MOSS_WORKER_ID)}"
id="${id:-worker-${address//./-}}"
[[ "$address" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ && "$id" =~ ^[a-z0-9][a-z0-9-]{0,62}$ ]] || { echo 'Expected an IPv4 bind address and a valid Worker ID' >&2; exit 1; }
if [[ -s identity/server.crt ]]; then
  openssl x509 -in identity/server.crt -checkip "$address" -noout | grep -q 'does match' || { echo 'Worker address differs from persisted identity' >&2; exit 1; }
else
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 730 -subj "/CN=$id" -addext "subjectAltName=IP:$address" -keyout identity/server.key -out identity/server.crt
fi
if [[ -n "${MOSS_WORKER_CONTROL_CA:-}" ]]; then
  install -m 0644 "$MOSS_WORKER_CONTROL_CA" identity/control-ca.pem
elif [[ ! -f identity/control-ca.pem ]]; then
  cp /etc/ssl/certs/ca-certificates.crt identity/control-ca.pem
fi
printf 'MOSS_SERVER_IMAGE=%s\nMOSS_WEB_IMAGE=%s\nMOSS_WORKER_ADDRESS=%s\nMOSS_WORKER_ID=%s\nMOSS_CLOUD_MAX_USERS=%s\n' "${MOSS_SERVER_IMAGE:?}" "${MOSS_WEB_IMAGE:?}" "$address" "$id" "${MOSS_CLOUD_MAX_USERS:-$(existing MOSS_CLOUD_MAX_USERS)}" > .env.tmp
printf 'MOSS_OFFLINE_INSTALL=%s\nMOSS_CLOUD_UPGRADE_IDLE_SECONDS=%s\n' "${MOSS_OFFLINE_INSTALL:-$(existing MOSS_OFFLINE_INSTALL)}" "${MOSS_CLOUD_UPGRADE_IDLE_SECONDS:-$(existing MOSS_CLOUD_UPGRADE_IDLE_SECONDS)}" >> .env.tmp
mv .env.tmp .env
install -m 0644 "$src/compose.yaml" compose.yaml
if [[ ! -s identity/binding.json ]]; then
  openssl rand -hex 32 >identity/pair-code
  jq -n --arg id "$id" --arg endpoint "https://$address:9443" --rawfile ca identity/server.crt --rawfile code identity/pair-code \
    '{id:$id,endpoint:$endpoint,ca:$ca,code:($code|rtrimstr("\n"))}' >pair.json
else
  rm -f pair.json
fi
if [[ "$(existing MOSS_OFFLINE_INSTALL)" == 1 ]]; then
  docker image inspect "$MOSS_WEB_IMAGE" >/dev/null
  docker compose up -d --pull never --wait
else
  docker pull "$MOSS_WEB_IMAGE"
  docker compose up -d --wait
fi
if [[ -f pair.json ]]; then
  printf "Worker 已就绪。请从控制端取得一次性凭据后执行：\n  docker compose -f %q exec worker moss-cloud-worker join --ticket '<凭据>'\n" "$dir/compose.yaml"
else
  echo 'Paired Worker ready.'
fi
