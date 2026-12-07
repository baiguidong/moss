#!/bin/sh
set -eu
bin=/opt/moss/app/bin
case "${1:-}" in
  server)
    shift
    case "${1:-}" in
      app-host|app-gateway)
        service="server-$1"
        shift
        exec "$bin/$service" "$@"
        ;;
    esac
    ;;
  worker)
    shift
    exec "$bin/moss-cloud-worker" "$@"
    ;;
  web-gateway)
    shift
    exec "$bin/moss-web-gateway" "$@"
    ;;
esac

umask 077

server_home="${MOSS_SERVER_HOME:-/var/lib/moss-server}"
asset_root="${MOSS_SERVER_ASSET_ROOT:-$server_home/container-app}"

install -d -m 0700 \
  "$server_home" \
  "$server_home/var/lib" \
  "$server_home/var/run" \
  "$server_home/var/log"

# Keep image-owned control-plane assets separate from persistent configuration
# and any legacy host installation.
staging="${asset_root}.container-new"
install -d -m 0700 "$(dirname -- "$asset_root")"
rm -rf "$staging"
cp -a /opt/moss/app "$staging"
rm -rf "$asset_root"
mv "$staging" "$asset_root"

for resource in skills assistants; do
  if [ -d "/opt/moss/app/resources/$resource" ]; then
    install -d -m 0700 "$server_home/$resource"
    cp -an "/opt/moss/app/resources/$resource/." "$server_home/$resource/"
  fi
done

exec /sbin/tini -- "$bin/moss-server" "$@"
