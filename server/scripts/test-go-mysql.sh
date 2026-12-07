#!/bin/sh
# Run with the directory containing the Linux binaries, reference bundle and JS parity scripts.
set -eu
stage=$(cd "$1" && pwd)
prefix=moss-go-test-$(openssl rand -hex 8)
db=$prefix-db
cleanup() {
  docker rm -fv "$db" >/dev/null 2>&1 || true
  docker network rm "$prefix" >/dev/null 2>&1 || true
}
docker network create --internal "$prefix" >/dev/null
trap cleanup EXIT
export MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
export MYSQL_PASSWORD=$(openssl rand -hex 24)
export MOSS_PARITY_MYSQL_PASSWORD="$MYSQL_PASSWORD"
docker run -d --name "$db" --network "$prefix" --network-alias parity-db --memory=750m \
  -e MYSQL_ROOT_PASSWORD -e MYSQL_DATABASE=parity -e MYSQL_USER=parity -e MYSQL_PASSWORD \
  mysql:8.4.8 --innodb-buffer-pool-size=64M >/dev/null
for i in $(seq 1 90); do
  if docker exec "$db" sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uparity -e "SELECT 1" parity' >/dev/null 2>&1; then break; fi
  sleep 1
done
for version in $(seq 1 13); do
  echo "CREATE DATABASE moss_upgrade_v$version; GRANT ALL ON moss_upgrade_v$version.* TO 'parity'@'%';"
done | docker exec -i "$db" sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'
image=${MOSS_PARITY_RUNNER_IMAGE:-ghcr.io/baiguidong/moss-server@sha256:24a01ed684836d87c04df7ade09c9788442ded9025f70d2969483898899d0851}
run() {
  docker run --rm --network "$prefix" --memory=512m -v "$stage:/test:ro" \
    -e MOSS_PARITY_FRESH_GO=1 -e MOSS_PARITY_MYSQL_HOST=parity-db -e MOSS_PARITY_MYSQL_USER=parity \
    -e MOSS_PARITY_MYSQL_MODULE=/test/mysql2-fixture.cjs -e MOSS_PARITY_MYSQL_PASSWORD --entrypoint "$1" "$image" "$2" "$3" "$4"
}
run /test/schema.test -test.run '^TestMySQLSchemaUpgrades$' -test.v
run /opt/moss/node/bin/node /test/test-go-control-plane.mjs /test/moss-server.mjs /test/moss-server-linux-amd64
