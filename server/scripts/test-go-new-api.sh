#!/bin/sh
# Isolated New API with dedicated MySQL schemas and the deployment reconciliation service. No host port or production mount.
set -eu
stage=$(cd "$1" && pwd)
network=moss-new-api-test-$(openssl rand -hex 8)
cleanup() {
  docker rm -fv "$network" "$network-db" "$network-sync" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
docker network create --internal "$network" >/dev/null
trap cleanup EXIT
export MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
export MYSQL_PASSWORD=$(openssl rand -hex 24)
export MOSS_DB_PASSWORD="$MYSQL_PASSWORD"
docker run -d --name "$network-db" --network "$network" --network-alias parity-db --memory=750m \
  -e MYSQL_ROOT_PASSWORD -e MYSQL_DATABASE=parity -e MYSQL_USER=parity -e MYSQL_PASSWORD \
  mysql:8.4.8 --innodb-buffer-pool-size=64M >/dev/null
for i in $(seq 1 90); do
  if docker exec "$network-db" sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "SELECT 1"' >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$network-db" sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "CREATE DATABASE parity_model"'
export SQL_DSN="root:${MYSQL_ROOT_PASSWORD}@tcp(parity-db:3306)/parity_model"
docker run -d --name "$network-sync" --network "$network" -v "$stage/new-api-user-sync.sh:/sync.sh:ro" \
  -e MYSQL_HOST=parity-db -e MYSQL_ROOT_PASSWORD -e MOSS_DB_NAME=parity -e NEW_API_DB_NAME=parity_model -e SYNC_INTERVAL_SECONDS=5 \
  --entrypoint /bin/sh mysql:8.4.8 /sync.sh >/dev/null
docker run -d --name "$network" --network "$network" --network-alias parity-model --memory=512m \
  -e SQL_DSN "${MOSS_PARITY_NEW_API_IMAGE:-calciumion/new-api:latest}" >/dev/null
docker run --rm --network "$network" --memory=512m -v "$stage:/test:ro" \
  -e MOSS_DB_PASSWORD --entrypoint /opt/moss/node/bin/node "${MOSS_PARITY_RUNNER_IMAGE:-ghcr.io/baiguidong/moss-server:0.1.60}" \
  /test/go-real-model-parity.mjs /test/moss-server.mjs /test/moss-server-linux-amd64
