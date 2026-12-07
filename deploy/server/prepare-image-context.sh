#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
VERSION="${1:?usage: prepare-image-context.sh VERSION ARCH OUTPUT_DIR}"
ARCH="${2:?usage: prepare-image-context.sh VERSION ARCH OUTPUT_DIR}"
OUTPUT_DIR="${3:?usage: prepare-image-context.sh VERSION ARCH OUTPUT_DIR}"

SEMVER_PATTERN='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-((0|[1-9][0-9]*)|([0-9]*[A-Za-z-][0-9A-Za-z-]*))(\.((0|[1-9][0-9]*)|([0-9]*[A-Za-z-][0-9A-Za-z-]*)))*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$'
[[ "$VERSION" =~ $SEMVER_PATTERN ]] || {
  echo "Invalid version: $VERSION" >&2
  exit 1
}

case "$ARCH" in
  amd64|arm64) ;;
  *)
    echo "Unsupported architecture: $ARCH (expected amd64 or arm64)" >&2
    exit 1
    ;;
esac

for command_name in bun go; do
  command -v "$command_name" >/dev/null 2>&1 || {
    echo "$command_name is required" >&2
    exit 1
  }
done

OUTPUT_NAME="$(basename "$OUTPUT_DIR")"
[[ -n "$OUTPUT_NAME" && "$OUTPUT_NAME" != . && "$OUTPUT_NAME" != .. && "$OUTPUT_NAME" != / ]] || {
  echo "Invalid output directory: $OUTPUT_DIR" >&2
  exit 1
}
mkdir -p "$(dirname "$OUTPUT_DIR")"
OUTPUT_DIR="$(cd "$(dirname "$OUTPUT_DIR")" && pwd)/$OUTPUT_NAME"
STAGE_ROOT="$(mktemp -d)"
trap 'rm -rf "$STAGE_ROOT"' EXIT

PACKAGE_ROOT="$STAGE_ROOT/moss-server"
APP_ROOT="$PACKAGE_ROOT/app"

echo "Building Moss Server for linux/$ARCH"
install -d "$APP_ROOT/bin" "$APP_ROOT/admin" "$APP_ROOT/resources"
(cd "$ROOT_DIR" && GOOS=linux GOARCH="$ARCH" bun run build:server:go "$APP_ROOT/bin/moss-server")
(cd "$ROOT_DIR" && bun run --cwd admin build)
for service in server-app-gateway server-app-host; do
  (cd "$ROOT_DIR/services/$service" && CGO_ENABLED=0 GOOS=linux GOARCH="$ARCH" go build -trimpath -o "$APP_ROOT/bin/$service" .)
done
(
  cd "$ROOT_DIR/services/cloud-worker"
  export CGO_ENABLED=0 GOOS=linux GOARCH="$ARCH"
  go build -trimpath -ldflags="-s -w" -o "$APP_ROOT/bin/moss-cloud-worker" .
  go build -trimpath -ldflags="-s -w" -o "$APP_ROOT/bin/moss-web-gateway" ./cmd/web-gateway
)
cp -a "$ROOT_DIR/admin/dist" "$APP_ROOT/admin/dist"

for resource in skills assistants; do
  if [ -d "$ROOT_DIR/$resource" ]; then
    cp -a "$ROOT_DIR/$resource" "$APP_ROOT/resources/$resource"
  fi
done

printf '%s\n' "$VERSION" > "$PACKAGE_ROOT/VERSION"
test ! -e "$APP_ROOT/apps"
test -x "$APP_ROOT/bin/moss-server"
test -f "$APP_ROOT/admin/dist/index.html"

if find "$PACKAGE_ROOT" -type l -print -quit | grep -q .; then
  echo "Server image context must not contain symbolic links" >&2
  exit 1
fi

rm -rf "$OUTPUT_DIR"
mkdir -p "$OUTPUT_DIR"
mv "$PACKAGE_ROOT" "$OUTPUT_DIR/moss-server"
echo "$OUTPUT_DIR/moss-server"
