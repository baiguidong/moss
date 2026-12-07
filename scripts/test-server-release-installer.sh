#!/usr/bin/env bash
# Use --offline-apt to exercise the real host package bundle inside a disconnected Ubuntu container.
set -Eeuo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
cd "$work"
export FIXTURE="$work" REAL_DOCKER
REAL_DOCKER="$(command -v docker)"
export COPYFILE_DISABLE=1
mkdir -p bin v1.2.3 public moss-server
sed 's/@VERSION@/1.2.3/g' "$root/deploy/server/install-from-release.sh" > install-moss-server.sh
bash install-moss-server.sh --help | grep -q 'download'
if bash install-moss-server.sh --invalid; then exit 1; fi

cp "$root/deploy/server/compose.yaml" moss-server
sed -E '/^MOSS_(SERVER|WEB)_IMAGE=/s/:latest$/:1.2.3/' \
  "$root/deploy/server/.env.example" > moss-server/.env.example
cat > moss-server/install.sh <<'INSTALL'
set -eu
[[ "$PULL_IMAGES" == 0 && "$MOSS_SERVER_HOME" == /srv/moss && "$MOSS_PUBLIC_HOST" == moss.example ]]
[[ "$(<"$MOSS_ADMIN_PASSWORD_FILE")" == 'test $# "password" with spaces' ]]
[[ "$MOSS_BUNDLED_APP_NODE_IMAGE" == moss-offline/app-node:1.2.3 ]]
jq -n 'true' >/dev/null
curl --version >/dev/null
openssl version >/dev/null
echo 'Offline installation reached deployment'
INSTALL
tar -czf v1.2.3/moss-server-compose-1.2.3.tar.gz moss-server
(cd v1.2.3 && sha256sum moss-server-compose-1.2.3.tar.gz > moss-server-compose-1.2.3.tar.gz.sha256)
printf 'test Docker archive\n' > public/docker.tar.gz
(cd public && sha256sum docker.tar.gz > docker.tar.gz.sha256)
cat > bin/curl <<'CURL'
#!/usr/bin/env bash
set -eu
[[ "$1 $2 $3 $4" == '-fL --retry 3 -o' ]]
cp "$FIXTURE/${6#https://github.com/baiguidong/moss/releases/download/}" "$5"
CURL
cat > bin/docker <<'DOCKER'
#!/usr/bin/env bash
set -eu
case "$1" in
  compose) exec "$REAL_DOCKER" "$@" ;;
  info) exit 0 ;;
  pull)
    [[ "$2 $3" == '--platform linux/amd64' ]]
    echo "$4" >> "$FIXTURE/pulled"
    [[ "$4" != "${FAIL_IMAGE:-}" ]] ;;
  tag)
    [[ "$2" == node:*@sha256:* && "$3" == moss-offline/app-node:1.2.3 ]]
    grep -Fxq "$2" "$FIXTURE/pulled" ;;
  image)
    [[ "$2 $3 $4 $5" == 'save --platform linux/amd64 -o' ]]
    output="$6"; shift 6
    printf '%s\n' "$@" > "$output" ;;
  run)
    if [[ "${CHECK_OFFLINE_APT:-}" == 1 ]]; then exec "$REAL_DOCKER" "$@"; fi
    cat >/dev/null
    echo 'test host packages' ;;
  *) exit 1 ;;
esac
DOCKER
chmod +x bin/*
export PATH="$work/bin:$PATH"
if [[ "${1:-}" == --offline-apt ]]; then export CHECK_OFFLINE_APT=1; fi
bash install-moss-server.sh download --ubuntu-version 24.04 --bundle bundle
grep -Fxq 'node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb' pulled
grep -Fxq moss-offline/app-node:1.2.3 bundle/images.tar
diff <(grep -v '^node:' pulled) <(grep -v '^moss-offline/app-node:' bundle/images.tar)
for image in 'redis:latest' 'calciumion/new-api:latest' 'ghcr.io/baiguidong/moss-webui:1.2.3' \
  'ghcr.io/baiguidong/moss-server:1.2.3' 'mysql:8.4.8' 'docker.m.daocloud.io/library/nginx:alpine' \
  'docker.1ms.run/pgsty/silo:RELEASE.2026-08-06T00-00-00Z'; do
  grep -Fxq "$image" pulled
done
(cd bundle && sha256sum -c SHA256SUMS)
CHECK_OFFLINE_APT=0 bash install-moss-server.sh download --role worker --bundle worker-bundle
diff <(printf '%s\n' ghcr.io/baiguidong/moss-webui:1.2.3 ghcr.io/baiguidong/moss-server:1.2.3) worker-bundle/images.tar

if FAIL_IMAGE=redis:latest bash install-moss-server.sh download --bundle partial; then exit 1; fi
[[ ! -e partial ]]

if [[ "${CHECK_OFFLINE_APT:-}" == 1 ]]; then
  mkdir target-bin
  cat > target-bin/docker <<'DOCKER'
#!/usr/bin/env bash
case "$*" in
  'compose version'|info) exit 0 ;;
  'image load -i /bundle/images.tar') test -s /bundle/images.tar ;;
  *) echo "Unexpected offline docker call: $*" >&2; exit 1 ;;
esac
DOCKER
  chmod +x target-bin/docker
  "$REAL_DOCKER" run --rm --platform linux/amd64 --network none -v "$work/bundle:/bundle" \
    -v "$work/target-bin:/target-bin:ro" ubuntu:24.04 bash -ec '
      export PATH="/target-bin:$PATH" MOSS_PUBLIC_HOST=moss.example MOSS_SERVER_HOME=/srv/moss
      export MOSS_ADMIN_PASSWORD="test \$# \"password\" with spaces"
      bash /bundle/install-moss-server.sh > /tmp/log
      grep -q "Offline installation reached deployment" /tmp/log
      ! grep -Fq "$MOSS_ADMIN_PASSWORD" /tmp/log
      echo damage >> /bundle/images.tar
      if bash /bundle/install-moss-server.sh > /tmp/log 2>&1; then exit 1; fi
      grep -q "checksum failure" /tmp/log
    '
fi
echo 'Release installer tests passed'
