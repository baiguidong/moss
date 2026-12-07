#!/bin/sh
# Run the static Linux Go test binary against a disposable MySQL database.
set -eu
binary=${1:?expected Linux schema test binary}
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
docker cp "$binary" "$db:/tmp/schema.test"
docker exec -e MOSS_PARITY_MYSQL_HOST=127.0.0.1 -e MOSS_PARITY_MYSQL_USER=parity \
  -e MOSS_PARITY_MYSQL_PASSWORD="$MYSQL_PASSWORD" "$db" /tmp/schema.test -test.run '^TestMySQLSchemaUpgrades$' -test.v
