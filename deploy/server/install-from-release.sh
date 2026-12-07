#!/usr/bin/env bash
# The Release workflow replaces @VERSION@ before attaching this file.
set -Eeuo pipefail
umask 077

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
usage() {
  cat <<'HELP'
用法：bash install-moss-server.sh [install|download] [选项]

  install           安装（默认）。优先使用当前目录或脚本旁的同版本离线包。
                    新服务器需 Linux x86_64，自动安装 Docker 需 Ubuntu。
  download          在有网络和 Docker Compose 的机器上制作完整离线包。
  --role worker     仅在本机安装云电脑 Worker，安装后用控制端签发的一次性凭据加入。
  --bundle DIR      指定离线包目录。安装时严格使用该目录。
  --ubuntu-version VERSION  download 使用的目标 Ubuntu 版本，如 22.04 或 24.04。
                    默认使用本机 Ubuntu 版本，其他系统默认 24.04。
  --non-interactive 使用环境变量、已有配置和默认值，跳过终端输入。
  -h, --help        显示帮助。

首次安装可输入 MOSS_SERVER_HOME（/data/moss-server）、MOSS_PUBLIC_HOST（自动检测）、
MOSS_HTTPS_PORT（443）、MOSS_WEB_HTTPS_PORT（8444）、MOSS_ADMIN_USERNAME（admin）
和 MOSS_ADMIN_PASSWORD（password）。回车接受默认值，密码输入隐藏。

在线安装：sudo bash install-moss-server.sh
制作离线包：bash install-moss-server.sh download --ubuntu-version 24.04
离线安装：将生成的整个目录复制到服务器，在目录内运行 sudo bash install-moss-server.sh
HELP
}

role=server
action=install
case "${1:-}" in install|download) action="$1"; shift ;; esac
bundle=''
ubuntu_version=''
interactive=1
while (($#)); do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --role) [[ "${2:-}" == worker ]] || die "expected --role worker"; role=worker; shift 2 ;;
    --bundle|--ubuntu-version)
      [[ -n "${2:-}" && "$2" != --* ]] || die "$1 requires a value"
      if [[ "$1" == --bundle ]]; then bundle="$2"; else ubuntu_version="$2"; fi
      shift 2 ;;
    --non-interactive) interactive=0; shift ;;
    *) die "unknown argument: $1 (see --help)" ;;
  esac
done

VERSION="${MOSS_RELEASE_VERSION:-@VERSION@}"
REPOSITORY="${MOSS_RELEASE_REPOSITORY:-baiguidong/moss}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] || die 'download install-moss-server.sh from a Moss Release'
[[ -z "$ubuntu_version" || "$action" == download ]] || die '--ubuntu-version is a download option'
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
archive="moss-server-compose-$VERSION.tar.gz"
bundle_name="moss-server-offline-$VERSION-linux-amd64"
[[ "$role" != worker ]] || bundle_name="moss-worker-offline-$VERSION-linux-amd64"
release_url="${MOSS_RELEASE_BASE_URL:-https://github.com/$REPOSITORY/releases/download}"
stage_dir="$(mktemp -d)"
unfinished_bundle=''
cleanup() {
  rm -rf -- "$stage_dir"
  [[ -z "$unfinished_bundle" ]] || rm -rf -- "$unfinished_bundle"
}
trap cleanup EXIT
bundled_node_image="moss-offline/app-node:$VERSION"
members=(moss-offline.version ubuntu-version "$archive" docker.tar.gz host-packages.tar images.tar install-moss-server.sh)

fetch_asset() {
  local tag="$1" name="$2" dest="$3"
  curl -fL --retry 3 -o "$dest/$name" "$release_url/$tag/$name"
  curl -fL --retry 3 -o "$dest/$name.sha256" "$release_url/$tag/$name.sha256"
  (cd "$dest" && sha256sum "$name" | cmp - "$name.sha256") || die "SHA-256 mismatch for $name"
}

unpack_deployment() {
  local dir="$1"
  tar -tzf "$dir/$archive" | awk '
    /^moss-server\// && !/(^|\/)\.\.(\/|$)/ && /^[A-Za-z0-9._\/-]+$/ { next }
    { print "Unexpected deployment path: " $0 > "/dev/stderr"; exit 1 }'
  tar -xzf "$dir/$archive" -C "$stage_dir"
  local image_prefix="ghcr.io/${REPOSITORY%%/*}"
  export MOSS_SERVER_IMAGE="$image_prefix/moss-server:$VERSION" MOSS_WEB_IMAGE="$image_prefix/moss-webui:$VERSION" MOSS_WORKER_IMAGE="$image_prefix/moss-cloud-worker:$VERSION"
  local key
  for key in MOSS_SERVER_IMAGE MOSS_WEB_IMAGE MOSS_WORKER_IMAGE; do
    grep -Fxq "$key=${!key}" "$stage_dir/moss-server/.env.example" || die "release does not pin $key to $VERSION"
  done
}

ubuntu_host_version() (
  [[ -r /etc/os-release ]] || exit 0
  . /etc/os-release
  if [[ "$ID" == ubuntu ]]; then printf '%s' "$VERSION_ID"; fi
)

# Resolve packages against an empty dpkg status file so tools already installed
# in the builder cannot hide dependencies needed on a clean offline server.
download_host_packages() {
  docker run --rm -i --platform linux/amd64 "ubuntu:$ubuntu_version" bash -se <<'APT'
set -uo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update >&2
apt-get install -y --no-install-recommends dpkg-dev >&2
mkdir -p /repo/partial
apt-get -o Dir::State::status=/dev/null -o Dir::Cache::archives=/repo \
  install --download-only --no-install-recommends -y curl jq openssl iproute2 iptables procps passwd kmod ca-certificates >&2
cd /repo
dpkg-scanpackages . /dev/null > Packages
tar -cf - Packages ./*.deb
APT
}

if [[ "$action" == download ]]; then
  bundle="${bundle:-$PWD/$bundle_name}"
  ubuntu_version="${ubuntu_version:-$(ubuntu_host_version)}"
  ubuntu_version="${ubuntu_version:-24.04}"
  [[ "$ubuntu_version" =~ ^[0-9]{2}\.[0-9]{2}$ ]] || die 'expected Ubuntu version such as 24.04'
  docker compose version >/dev/null && docker info >/dev/null || die 'download requires a running Docker Engine and Compose'
  mkdir -p -- "$(dirname -- "$bundle")"
  mkdir -- "$bundle" || die "choose an unused bundle directory: $bundle"
  unfinished_bundle="$bundle"
  bundle="$(cd "$bundle" && pwd -P)"
  printf '%s\n' "$VERSION" > "$bundle/moss-offline.version"
  printf '%s\n' "$ubuntu_version" > "$bundle/ubuntu-version"
  # Also pin the installer when developing with MOSS_RELEASE_VERSION.
  sed "s/^VERSION=.*/VERSION=$VERSION/" "${BASH_SOURCE[0]}" > "$bundle/install-moss-server.sh"
  fetch_asset "v$VERSION" "$archive" "$bundle"
  fetch_asset public docker.tar.gz "$bundle"
  unpack_deployment "$bundle"
  # A bundle uses the release defaults, independently of the preparing machine.
  if [[ "$role" == worker ]]; then
    printf '%s\n' "$MOSS_WEB_IMAGE" "$MOSS_WORKER_IMAGE" > "$stage_dir/images"
  else
    release_compose=(env -u MYSQL_IMAGE -u NGINX_IMAGE -u MINIO_IMAGE -u MOSS_CONTROL_IMAGE
      -u MOSS_APP_NODE_IMAGE -u MOSS_BUNDLED_APP_NODE_IMAGE docker compose --project-directory "$stage_dir/moss-server"
      --env-file "$stage_dir/moss-server/.env.example" -f "$stage_dir/moss-server/compose.yaml" --profile '*')
    "${release_compose[@]}" config --images > "$stage_dir/images"
    # App Host creates containers through Docker, so its runtime is absent from config --images.
    node_source=$("${release_compose[@]}" config server-app-host | awk '$1 == "MOSS_APP_NODE_IMAGE:" {print $2}')
    [[ "$node_source" =~ @sha256:[0-9a-f]{64}$ ]] || die 'missing pinned App Host Node image'
    docker pull --platform linux/amd64 "$node_source"
    # save/load of a single platform may discard the original multi-platform registry digest.
    docker tag "$node_source" "$bundled_node_image"
    printf '%s\n' "$MOSS_WEB_IMAGE" >> "$stage_dir/images"
    sort -u -o "$stage_dir/images" "$stage_dir/images"
  fi
  images=()
  while IFS= read -r ref; do
    [[ -n "$ref" ]] || die 'empty Compose image reference'
    docker pull --platform linux/amd64 "$ref"
    images+=("$ref")
  done < "$stage_dir/images"
  (( ${#images[@]} )) || die 'no Compose images found'
  if [[ "$role" == server ]]; then images+=("$bundled_node_image"); fi
  docker image save --platform linux/amd64 -o "$bundle/images.tar" "${images[@]}"
  download_host_packages > "$bundle/host-packages.tar"
  (cd "$bundle" && sha256sum "${members[@]}" > SHA256SUMS.tmp && mv SHA256SUMS.tmp SHA256SUMS)
  unfinished_bundle=''
  if [[ "$role" == worker ]]; then
    printf 'Worker 离线包已生成：%s\n在目标机执行 sudo bash install-moss-server.sh --role worker\n' "$bundle"
    exit 0
  fi
  printf '离线包已生成：%s\n将整个目录复制到目标服务器，在目录内运行 sudo bash install-moss-server.sh\n' "$bundle"
  exit 0
fi

[[ "$(uname -s)/$(uname -m)" == Linux/x86_64 ]] || die 'installation requires Linux x86_64'
[[ "$EUID" == 0 ]] || die 'run install with sudo'
if [[ -z "$bundle" ]]; then
  for dir in "$PWD/$bundle_name" "$script_dir/$bundle_name" "$script_dir" "$PWD"; do
    if [[ -e "$dir/moss-offline.version" || -e "$dir/host-packages.tar" || ( "${dir##*/}" == "$bundle_name" && -e "$dir" ) ]]; then
      bundle="$dir"; break
    fi
  done
fi
if [[ -n "$bundle" ]]; then
  printf '使用本地离线包：%s\n' "$bundle"
  [[ -f "$bundle/SHA256SUMS" && -f "$bundle/moss-offline.version" ]] || die 'incomplete offline bundle'
  [[ "$(<"$bundle/moss-offline.version")" == "$VERSION" ]] || die 'offline bundle release version mismatch'
  (cd "$bundle" && sha256sum "${members[@]}" | cmp - SHA256SUMS) || die 'offline bundle checksum failure'
  unpack_deployment "$bundle"
else
  export MOSS_OFFLINE_INSTALL=0 MOSS_BUNDLED_APP_NODE_IMAGE=
  printf '在线安装 Moss Server %s\n' "$VERSION"
fi

prompt_setting() {
  local key="$1" label="$2" fallback="$3" value="${!1:-}" answer=''
  if [[ -z "$value" && -n "${config_env:-}" && -f "$config_env" ]]; then
    value="$(sed -n "s/^$key=//p" "$config_env" | tail -1)"
  fi
  value="${value:-$fallback}"
  if [[ -t 0 && "$interactive" == 1 ]]; then
    if [[ "$key" == MOSS_ADMIN_PASSWORD ]]; then
      printf '%s（回车使用%s）: ' "$label" "$password_hint" >&2
      IFS= read -rs answer || die 'input cancelled'
      printf '\n' >&2
    else
      printf '%s [%s]: ' "$label" "$value" >&2
      IFS= read -r answer || die 'input cancelled'
    fi
  fi
  export "$key=${answer:-$value}"
}

config_env=''
if [[ "$role" == server ]]; then
  prompt_setting MOSS_SERVER_HOME '安装目录' /data/moss-server
  [[ "$MOSS_SERVER_HOME" == /* && "$MOSS_SERVER_HOME" != / && "$MOSS_SERVER_HOME" != *[[:space:]]* ]] || die 'enter an absolute installation path without spaces'
  config_env="$MOSS_SERVER_HOME/.env"
  detected_host="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  prompt_setting MOSS_PUBLIC_HOST '服务器 IP 或域名' "${detected_host:-127.0.0.1}"
  prompt_setting MOSS_HTTPS_PORT 'HTTPS 端口' 443
  prompt_setting MOSS_WEB_HTTPS_PORT 'WebUI 兼容端口' 8444
  if [[ ! -f "$MOSS_SERVER_HOME/server.json" ]]; then
    prompt_setting MOSS_ADMIN_USERNAME '初始管理员账号' admin
    password_hint='默认密码 password'
    if [[ -n "${MOSS_ADMIN_PASSWORD:-}" || -f "$config_env" ]]; then password_hint='已有设置'; fi
    prompt_setting MOSS_ADMIN_PASSWORD '初始管理员密码' password
    # Pass literal bootstrap input separately from Compose dotenv interpolation.
    export MOSS_ADMIN_PASSWORD_FILE="$stage_dir/admin-password"
    printf '%s' "$MOSS_ADMIN_PASSWORD" > "$MOSS_ADMIN_PASSWORD_FILE"
    unset MOSS_ADMIN_PASSWORD
  fi

fi

commands=(curl jq openssl)
packages=(curl jq openssl)
if ! command -v docker >/dev/null; then
  commands+=(ip iptables ps groupadd modprobe)
  packages+=(iproute2 iptables procps passwd kmod)
fi
missing=()
for i in "${!commands[@]}"; do
  command -v "${commands[i]}" >/dev/null || missing+=("${packages[i]}")
done
if [[ -f /etc/debian_version && ! -s /etc/ssl/certs/ca-certificates.crt ]]; then
  missing+=(ca-certificates)
fi
if (( ${#missing[@]} )); then
  command -v apt-get >/dev/null || die "install required host packages: ${missing[*]}"
  apt_options=()
  if [[ -n "$bundle" ]]; then
    [[ "$(ubuntu_host_version)" == "$(<"$bundle/ubuntu-version")" ]] || die 'bundle Ubuntu version differs from host; prepare it with --ubuntu-version'
    # APT sees only the local file repository, even if the host has stale indexes.
    apt_stage="$(mktemp -d /tmp/moss-apt.XXXXXXXX)"
    trap 'rm -rf -- "$apt_stage"; cleanup' EXIT
    mkdir -p "$apt_stage/repo" "$apt_stage/lists/partial"
    tar -xf "$bundle/host-packages.tar" -C "$apt_stage/repo"
    printf 'deb [trusted=yes] file:%s/repo ./\n' "$apt_stage" > "$apt_stage/sources.list"
    apt_options=(-o "Dir::Etc::sourcelist=$apt_stage/sources.list" -o Dir::Etc::sourceparts=-
      -o "Dir::State::lists=$apt_stage/lists" -o Dir::Cache::pkgcache= -o Dir::Cache::srcpkgcache=
      -o APT::Sandbox::User=root)
  fi
  apt-get "${apt_options[@]}" update
  DEBIAN_FRONTEND=noninteractive apt-get "${apt_options[@]}" install --no-install-recommends -y "${missing[@]}"
fi

if ! docker compose version >/dev/null 2>&1; then
  docker_dir="${bundle:-$stage_dir}"
  [[ -n "$bundle" ]] || fetch_asset public docker.tar.gz "$docker_dir"
  tar -tzf "$docker_dir/docker.tar.gz" | awk '
    /^docker-offline\/$/ { next }
    /^docker-offline\/(docker-[0-9.]+\.tgz|docker-compose-linux-x86_64|install\.sh|README\.md)$/ { next }
    { print "Unexpected Docker archive path: " $0 > "/dev/stderr"; exit 1 }'
  tar -xzf "$docker_dir/docker.tar.gz" -C "$stage_dir"
  if command -v docker >/dev/null; then
    install -D -m 0755 "$stage_dir/docker-offline/docker-compose-linux-x86_64" /usr/local/lib/docker/cli-plugins/docker-compose
  else
    bash "$stage_dir/docker-offline/install.sh"
  fi
  export PATH="/usr/local/bin:$PATH"
fi
docker compose version >/dev/null || die 'Docker Compose is required'
if ! docker info >/dev/null 2>&1; then
  systemctl start docker.service && docker info >/dev/null || die 'Docker Engine is not running'
fi
if [[ -n "$bundle" ]]; then
  docker image load -i "$bundle/images.tar"
  export PULL_IMAGES=0 MOSS_OFFLINE_INSTALL=1
  if [[ "$role" == server ]]; then export MOSS_BUNDLED_APP_NODE_IMAGE="$bundled_node_image"; fi
else
  fetch_asset "v$VERSION" "$archive" "$stage_dir"
  unpack_deployment "$stage_dir"
fi
if [[ "$role" == worker ]]; then
  bash "$stage_dir/moss-server/worker/install.sh"
  exit 0
fi
bash "$stage_dir/moss-server/install.sh"
