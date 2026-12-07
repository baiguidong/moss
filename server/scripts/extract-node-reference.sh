#!/bin/sh
# Extract the archived Linux/amd64 v0.1.60 bundle for upgrade and rollback tests.
set -eu
output=${1:?expected an output file}
image=ghcr.io/baiguidong/moss-server@sha256:24a01ed684836d87c04df7ade09c9788442ded9025f70d2969483898899d0851
digest=d43605446766781700455343bbd76acb467b45fd1b9a5b307444b19d3e59361c
stage=$(mktemp -d)
container=
cleanup() {
  if [ -n "$container" ]; then docker rm -v "$container" >/dev/null; fi
  rm -rf "$stage"
}
trap cleanup EXIT
container=$(docker create --platform linux/amd64 "$image")
docker cp "$container:/opt/moss/app/bin/moss-server.mjs" "$stage/reference.mjs"
(cd "$stage" && printf '%s  reference.mjs\n' "$digest" | sha256sum -c -)
mv "$stage/reference.mjs" "$output"
