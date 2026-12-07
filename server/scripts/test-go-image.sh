#!/bin/sh
# Rehearse the service switch against disposable MySQL and the shared Go image for App Host/Gateway.
set -eu
stage=$(cd "$1" && pwd)
candidate=${2:?expected the candidate image}
legacy=${MOSS_PARITY_RUNNER_IMAGE:-ghcr.io/baiguidong/moss-server:0.1.60}
work=$(mktemp -d)
project=moss-go-image-$(openssl rand -hex 8)
store="$work/store"
mkdir -p "$store" "$work/apps" "$work/tls"
umask 077
cleanup() {
  docker rm -fv "$project-host" "$project-gateway" "$project-server" "$project-db" "$project-nginx" >/dev/null 2>&1 || true
  docker ps -aq --filter "label=com.moss.server-app.owner=$project" | xargs -r docker rm -fv >/dev/null
  docker network ls -q --filter "label=com.moss.server-app.owner=$project" | xargs -r docker network rm >/dev/null
  docker network rm "$project" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
docker network create --internal "$project" >/dev/null
export MOSS_SERVER_APP_GATEWAY_SECRET=$(openssl rand -hex 32)
export MOSS_DB_USER=parity
export MOSS_DB_PASSWORD=$(openssl rand -hex 24)
export MYSQL_PASSWORD="$MOSS_DB_PASSWORD"
export MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
admin_pass=$(openssl rand -hex 24)
jq -n --arg password "$admin_pass" '{database:{driver:"mysql",host:"test-db",database:"parity"},bootstrapAdmin:{username:"admin",password:$password}}' >"$store/server.json"
docker run -d --name "$project-db" --network "$project" --network-alias test-db --memory=750m -e MYSQL_ROOT_PASSWORD -e MYSQL_PASSWORD -e MYSQL_DATABASE=parity -e MYSQL_USER=parity mysql:8.4.8 --innodb-buffer-pool-size=64M >/dev/null
for i in $(seq 1 90);do
  if docker exec "$project-db" sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uparity -e "SELECT 1" parity' >/dev/null 2>&1;then break;fi
  sleep 1
done
start() {
  image=$1
  shift
  docker run -d --name "$project-server" --network "$project" --network-alias server     -v "$store:/state" -e MOSS_SERVER_HOME=/state -e MOSS_SERVER_CONFIG=/state/server.json     -e MOSS_SERVER_ASSET_ROOT=/state/container-app -e MOSS_DB_USER -e MOSS_DB_PASSWORD     -e MOSS_SERVER_APP_GATEWAY_SECRET -e MOSS_SERVER_APP_HOST_URL=http://app-host:43243     -e MOSS_SERVER_APP_GATEWAY_URL=http://app-gateway:43242 "$@" "$image" >/dev/null
  for i in $(seq 1 100);do
    if docker exec "$project-server" curl -fsS http://localhost:43127/readyz >/dev/null 2>&1;then return;fi
    sleep .15
  done
  echo "Control plane failed readiness" >&2;return 1
}
switch_to() {
  start_time=$(date +%s%3N)
  docker stop "$project-server" >/dev/null
  docker rm -v "$project-server" >/dev/null
  start "$@"
  docker exec "$project-nginx" nginx -s reload 2>/dev/null
  wait_https
  end_time=$(date +%s%3N)
  echo "Control plane switch to $1 (stop to HTTPS readiness): $((end_time-start_time)) ms"
}
start "$legacy" -v "$stage/moss-server.mjs:/opt/moss/app/bin/moss-server.mjs:ro"
docker run -d --name "$project-gateway" --network "$project" --network-alias app-gateway --network-alias new-api --network-alias web-gateway -e 'MOSS_SERVER_APP_UPSTREAMS={}'   -e MOSS_SERVER_APP_CONTROL_URL=http://server:43127 -e MOSS_SERVER_APP_GATEWAY_SECRET   --entrypoint /opt/moss/app/bin/server-app-gateway "$candidate" >/dev/null
docker run -d --name "$project-host" --network "$project" --network-alias app-host   -v /var/run/docker.sock:/var/run/docker.sock -v "$work/apps:$work/apps" -e MOSS_APP_STATE="$work/apps"   -e MOSS_APP_PROJECT="$project" -e MOSS_APP_GATEWAY_CONTAINER="$project-gateway" -e MOSS_APP_NODE_IMAGE=node:22-bookworm-slim   -e MOSS_SERVER_APP_CONTROL_URL=http://server:43127 -e MOSS_SERVER_APP_GATEWAY_SECRET   --entrypoint /opt/moss/app/bin/server-app-host "$candidate" >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -subj /CN=localhost -keyout "$work/tls/server.key" -out "$work/tls/server.crt" -days 1 >/dev/null 2>&1
# Resolve the two unrelated proxy locations while exercising the shipped control-plane TLS routes.
docker run -d --name "$project-nginx" --network "$project" -p 127.0.0.1::443 -v "$work/tls:/etc/nginx/tls:ro"   -v "$stage/nginx.conf:/etc/nginx/nginx.conf:ro" docker.m.daocloud.io/library/nginx:alpine >/dev/null
# An internal-only network may suppress published ports. Run curl in nginx's namespace.
http() { docker run --rm -i --network "container:$project-nginx" --entrypoint curl "$legacy" -kfsS "$@"; }
base=https://localhost/api/v1
wait_https() { for i in $(seq 1 20);do if http https://localhost/readyz >/dev/null 2>&1;then return;fi;sleep .2;done;return 1; }
wait_https
echo 'Node reference and TLS ingress ready'
auth=$(jq -nc --arg password "$admin_pass" '{username:"admin",password:$password}' | http -H 'Content-Type: application/json' -d @- "$base/auth/login" | jq -er .access_token)
api(){ http -H "Authorization: Bearer $auth" "$@"; }
http https://localhost/admin > "$work/admin.html"
grep -qi '<!doctype html' "$work/admin.html"
python3 - "$work" <<'PY'
import json,os,sys,zipfile
for version in ['1','2']:
 with zipfile.ZipFile(os.path.join(sys.argv[1],version+'.zip'),'w') as z:
  z.writestr('release.json',json.dumps(dict(id='parity-runtime',version=version,executionTarget='server',displayName='App Host fixture',adapter='node/mcp-no-credentials',credentialFields=[])))
  z.writestr('server.mjs',"import {createServer} from 'node:http';createServer((req,res)=>res.end('ok')).listen(8080)")
PY
install() { api -H 'Content-Type: application/zip' --data-binary @- "$base/admin/server-apps/import" <"$work/$1.zip"; }
id=$(install 1 | jq -er .instanceId)
instance="$base/admin/server-apps/$id"
act(){ api -H 'Content-Type: application/json' -d "${2:-{}}" "$instance/$1"; }
act publish >/dev/null
app_container=$(docker inspect -f '{{.Id}}' "moss-app-$id")
switch_to "$candidate"
test "$(docker inspect -f '{{.Id}}' "moss-app-$id")" = "$app_container"
api "$instance/runtime" | jq -e '.state=="healthy"' >/dev/null
act repair >/dev/null
install 2 | jq -e '.staged==true' >/dev/null
revision=$(api "$base/admin/server-apps" | jq -er --arg id "$id" '.apps[]|select(.instanceId==$id)|.revision')
api -H 'Content-Type: application/json' -d "{\"expectedRevision\":$revision}" "$instance/publish" >/dev/null
api "$instance/runtime" | jq -e '.state=="healthy"' >/dev/null
api "$base/admin/server-apps/audit?format=csv" | grep -q 'publish'
api "$base/admin/server-apps/audit" | jq -e '.total>=4' >/dev/null
updated=$(docker inspect -f '{{.Id}}' "moss-app-$id")
test "$updated" != "$app_container"
switch_to "$legacy" -v "$stage/moss-server.mjs:/opt/moss/app/bin/moss-server.mjs:ro"
test "$(docker inspect -f '{{.Id}}' "moss-app-$id")" = "$updated"
api "$base/admin/server-apps" | jq -e --arg id "$id" '.apps[]|select(.instanceId==$id)|.version=="2"' >/dev/null
act uninstall >/dev/null
echo 'PASS HTTPS admin, old token, ZIP import, real Docker App Host prepare/repair, MySQL audit JSON/CSV, App container identity and write-preserving rollback'
