#!/usr/bin/env bash
# 로컬 LLM 터널(scripts/local_llm_tunnel.sh)을 macOS 사용자 서비스(launchd)로 등록·해제한다.
# 로그인하면 시작되고, 끊기면(VPN 끊김·서버 재시작 등) 30초 뒤 다시 연결한다.
#
#     scripts/local_llm_tunnel_service.sh install     # 등록하고 시작
#     scripts/local_llm_tunnel_service.sh status      # 상태와 최근 로그
#     scripts/local_llm_tunnel_service.sh uninstall   # 멈추고 해제
#
# 대상·포트를 바꾸려면 등록할 때 KHMP_LOCAL_LLM_SSH / _TARGET / _PORT를 주면 서비스 설정에 기록된다.
# 키는 다루지 않는다. SSH는 비밀번호 없이(키 인증) 접속돼야 한다.
set -euo pipefail
label=com.khmp.local-llm-tunnel
plist="$HOME/Library/LaunchAgents/$label.plist"
log="$HOME/Library/Logs/khmp-local-llm-tunnel.log"
script="$(cd "$(dirname "$0")" && pwd)/local_llm_tunnel.sh"
domain="gui/$(id -u)"

case "${1:-}" in
install)
  mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
  launchctl bootout "$domain/$label" 2>/dev/null || true
  cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$script</string></array>
  <key>EnvironmentVariables</key><dict>
    <key>KHMP_LOCAL_LLM_SSH</key><string>${KHMP_LOCAL_LLM_SSH:-model.example.org}</string>
    <key>KHMP_LOCAL_LLM_TARGET</key><string>${KHMP_LOCAL_LLM_TARGET:-model.example.org:8095}</string>
    <key>KHMP_LOCAL_LLM_PORT</key><string>${KHMP_LOCAL_LLM_PORT:-18097}</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$log</string>
  <key>StandardErrorPath</key><string>$log</string>
</dict>
</plist>
EOF
  plutil -lint "$plist" >/dev/null
  launchctl bootstrap "$domain" "$plist"
  echo "등록함: $label (로그 $log)"
  ;;
status)
  launchctl print "$domain/$label" 2>/dev/null | grep -E '^\s*(state|pid|last exit code|runs) =' || echo "등록되지 않음"
  tail -n 5 "$log" 2>/dev/null || true
  ;;
uninstall)
  launchctl bootout "$domain/$label" 2>/dev/null || true
  rm -f "$plist"
  echo "해제함: $label"
  ;;
*) echo "사용법: $0 install|status|uninstall" >&2; exit 2 ;;
esac
