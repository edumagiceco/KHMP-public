#!/bin/sh
set -eu
cd "$(dirname "$0")"
arch=$(docker version --format '{{.Server.Arch}}')
case "$arch" in
  arm64) export AI4PM_WEB_IMAGE=khmp-ai4pm-web:20261212 ;;
  amd64) export AI4PM_WEB_IMAGE=khmp-ai4pm-web:20261212-amd64 ;;
  *) echo "Unsupported architecture: $arch"; exit 1 ;;
esac
docker load -i "web-$arch.tar.gz"
docker compose -f compose.web.yaml up --no-build --pull never -d --wait
address="http://127.0.0.1:${AI4PM_WEB_PORT:-18822}/"
echo "$address"
if [ "$(uname -s)" = Darwin ] && [ "${NO_BROWSER:-0}" != 1 ]; then open "$address"; fi
