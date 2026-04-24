#!/usr/bin/env bash
# Build Linux AppImage + tar.gz for x64 and arm64 inside per-arch Docker
# containers. Running each arch natively (via Docker Desktop's QEMU for x64
# on Apple Silicon) avoids node-gyp's cross-compile limitations with
# native modules such as node-pty.
#
# Each arch gets its own named volume for node_modules so the macOS host's
# node_modules on the bind-mounted /project is shadowed — the Linux npm ci
# installs a clean Linux tree without touching the host dir.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# node:20-bookworm is multi-arch (amd64 + arm64), so the same image works
# for both x64 and arm64 builds. We layer in build-essential + python3 at
# container start so node-gyp can compile node-pty natively for the matching
# arch. (electronuserland/builder would be nice but is amd64-only.)
IMAGE="node:20-bookworm"
APT_PKGS="build-essential python3 python3-distutils ca-certificates"
ELECTRON_CACHE="${HOME}/.cache/electron"
BUILDER_CACHE="${HOME}/.cache/electron-builder"

mkdir -p "$ELECTRON_CACHE" "$BUILDER_CACHE"

build_arch() {
  local platform="$1"       # linux/amd64 | linux/arm64
  local arch_flag="$2"      # --x64 | --arm64
  local volume_name="$3"    # aiterm-linux-amd64-node-modules | ...

  echo "=========================================="
  echo "Building linux ${arch_flag#--} ($platform)"
  echo "=========================================="

  docker run --rm \
    --platform "$platform" \
    -v "$ROOT_DIR:/project" \
    -v "$volume_name:/project/node_modules" \
    -v "$ELECTRON_CACHE:/root/.cache/electron" \
    -v "$BUILDER_CACHE:/root/.cache/electron-builder" \
    -w /project \
    -e npm_config_cache=/tmp/.npm \
    -e DEBIAN_FRONTEND=noninteractive \
    "$IMAGE" \
    bash -c "set -e; \
      apt-get update -qq && apt-get install -y --no-install-recommends $APT_PKGS >/dev/null; \
      node -v; npm -v; \
      npm ci --no-audit --no-fund --prefer-offline; \
      npm run build; \
      node scripts/run-electron-builder.cjs --linux AppImage tar.gz $arch_flag"
}

build_arch linux/arm64 --arm64 aiterm-linux-arm64-node-modules
build_arch linux/amd64 --x64 aiterm-linux-amd64-node-modules

echo "=========================================="
echo "All Linux builds done."
ls -la "$ROOT_DIR/release" | grep -v blockmap
