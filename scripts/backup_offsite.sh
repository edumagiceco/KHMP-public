#!/usr/bin/env bash
# Docker 상태를 새로 백업하고 검증한 뒤, 다른 디스크(외장 디스크 등)의 폴더로 복사해 다시 검증한다.
# 모델을 호출하지 않으며 운영 상태는 읽기만 한다.
#
#     scripts/backup_offsite.sh /Volumes/외장디스크/KHMP-backups
#     KHMP_BACKUP_COPY_DIR=/Volumes/외장디스크/KHMP-backups scripts/backup_offsite.sh
#     scripts/backup_offsite.sh <대상> --all      # backups/의 기존 백업도 함께 복사(이미 있는 같은 파일은 건너뜀)
#
# 백업에는 정제된 원문과 업무 기록이 들어 있다. 대상은 본인이 관리하는 암호화된 저장 장치로 하고
# 공유 폴더·클라우드 동기화 폴더는 쓰지 않는다. 원본과 같은 디스크면 거부한다.
set -euo pipefail
cd "$(dirname "$0")/.."

dest=${KHMP_BACKUP_COPY_DIR:-}
all=0
extra=()
for arg in "$@"; do
  case "$arg" in
    --all) all=1 ;;
    --allow-same-disk) extra+=("$arg") ;; # 시험용
    -*) echo "알 수 없는 옵션: $arg" >&2; exit 2 ;;
    *) dest=$arg ;;
  esac
done
if [ -z "$dest" ]; then
  echo '복사 대상 폴더를 인자나 KHMP_BACKUP_COPY_DIR로 지정하세요.' >&2
  exit 2
fi

PY=.venv/bin/python
[ -x "$PY" ] || PY=python3
mkdir -p backups && chmod 700 backups
new="backups/docker-state-$(date +%Y%m%d-%H%M%S).tar.gz"
echo "== 새 백업: $new"
docker compose exec -T app python -m pilot backup - > "$new"
chmod 600 "$new"
echo "== 원본 검증"
"$PY" -m pilot verify-backup "$new" > /dev/null
if [ "$all" = 1 ]; then
  files=(backups/*.tar.gz)
else
  files=("$new")
fi
echo "== 복사: ${#files[@]}개 → $dest"
"$PY" -m pilot copy-backup "${files[@]}" --to "$dest" ${extra[@]+"${extra[@]}"}
