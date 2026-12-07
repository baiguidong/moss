#!/bin/sh
# Stage Linux binaries, reference bundle, go-storage-parity.mjs and silo-init.sh together.
set -eu
stage=$(cd "$1" && pwd)
name=moss-go-silo-$(openssl rand -hex 8)
docker network create --internal "$name" >/dev/null
cleanup() {
  docker rm -fv "$name" "$name-db" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT
export MINIO_ROOT_USER=test-admin
export MINIO_ROOT_PASSWORD=$(openssl rand -hex 24)
docker run -d --name "$name" --network "$name" --network-alias silo --memory=512m \
  -e MINIO_ROOT_USER -e MINIO_ROOT_PASSWORD -v "$stage/silo-init.sh:/scripts/init.sh:ro" \
  docker.1ms.run/pgsty/silo:RELEASE.2026-08-06T00-00-00Z server /data >/dev/null
for i in $(seq 1 60); do
  if docker exec "$name" silo healthcheck ready >/dev/null 2>&1; then break; fi
  sleep 1
done
printf '%s\n' test-moss-service test-moss-service-secret-only | docker exec -i -e CLOUD_BUCKET=moss-cloud-storage "$name" sh /scripts/init.sh
docker exec "$name" sh -c 'printf hello | mc pipe --attr "X-Amz-Meta-Revision=v1" moss/moss-cloud-storage/data/test >/dev/null'
docker run --rm --network "$name" --memory=512m -v "$stage:/test:ro" --entrypoint /opt/moss/node/bin/node \
  "${MOSS_PARITY_RUNNER_IMAGE:-ghcr.io/baiguidong/moss-server:0.1.60}" /test/go-storage-parity.mjs /test/moss-server.mjs /test/moss-server-linux-amd64

export MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
export MYSQL_PASSWORD=$(openssl rand -hex 24)
export MOSS_DB_PASSWORD="$MYSQL_PASSWORD"
docker run -d --name "$name-db" --network "$name" --network-alias parity-db --memory=750m \
  -e MYSQL_ROOT_PASSWORD -e MYSQL_DATABASE=parity -e MYSQL_USER=parity -e MYSQL_PASSWORD \
  mysql:8.4.8 --innodb-buffer-pool-size=64M >/dev/null
for i in $(seq 1 90); do
  if docker exec "$name-db" sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uparity -e "SELECT 1" parity' >/dev/null 2>&1; then break; fi
  sleep 1
done
docker run --rm --network "$name" --memory=512m -v "$stage:/test:ro" -e MOSS_PARITY_MYSQL_HOST=parity-db -e MOSS_DB_PASSWORD \
  --entrypoint /opt/moss/node/bin/node "${MOSS_PARITY_RUNNER_IMAGE:-ghcr.io/baiguidong/moss-server:0.1.60}" \
  /test/go-storage-parity.mjs /test/moss-server.mjs /test/moss-server-linux-amd64
