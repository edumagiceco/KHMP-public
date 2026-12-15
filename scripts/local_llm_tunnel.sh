#!/usr/bin/env bash
# 컨테이너가 내부망 LLM 서버에 직접 닿지 않을 때(예: 서버가 VPN 경로 뒤에 있음) 호스트에 SSH 터널을 연다.
# 컨테이너는 http://host.docker.internal:<로컬 포트>/v1 로 호출한다(.env의 KHMP_LOCAL_LLM_ENDPOINT).
#
#     scripts/local_llm_tunnel.sh                    # 기본: model.example.org:8095 → 127.0.0.1:18097
#     KHMP_LOCAL_LLM_SSH=user@host KHMP_LOCAL_LLM_TARGET=model.example.org:8000 KHMP_LOCAL_LLM_PORT=18000 scripts/local_llm_tunnel.sh
#
# 호스트의 127.0.0.1에만 열며 키는 다루지 않는다(키는 .env의 KHMP_LOCAL_LLM_API_KEY). 끝내려면 Ctrl+C.
set -euo pipefail
ssh_host=${KHMP_LOCAL_LLM_SSH:-model.example.org}
target=${KHMP_LOCAL_LLM_TARGET:-model.example.org:8095}
port=${KHMP_LOCAL_LLM_PORT:-18097}
echo "터널: 127.0.0.1:${port} → ${target} (SSH ${ssh_host})"
exec /usr/bin/ssh -N -o BatchMode=yes -o ConnectTimeout=15 -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -L "127.0.0.1:${port}:${target}" "$ssh_host"
