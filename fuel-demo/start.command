#!/bin/sh
set -eu
cd "$(dirname "$0")"
arch=$(docker version --format '{{.Server.Arch}}')
case "$arch" in
  arm64) export FUEL_IMAGE=khmp-ai4pm:20261212 ;;
  amd64) export FUEL_IMAGE=khmp-ai4pm:20261212-amd64 ;;
  *) echo "Unsupported architecture $arch"; exit 1 ;;
esac
docker load -i "demo-$arch.tar.gz"
docker compose up -d --no-build --pull never --wait
echo "http://127.0.0.1:${FUEL_PORT:-8812}/"
if [ "$(uname -s)" = Darwin ]; then open "http://127.0.0.1:${FUEL_PORT:-8812}/"; fi
