#!/usr/bin/env bash
# 커밋 전 검사 일괄 실행. 모델을 호출하지 않으며 비용이 들지 않는다.
#
#     scripts/check.sh            # 린트·포맷·Python 시험
#     scripts/check.sh --docker   # 위 항목 + 이미지 재빌드 후 컨테이너 시험
#
# 하나라도 실패하면 나머지는 계속 돌리고 마지막에 실패 항목을 모아 보여 준 뒤 1로 끝낸다.
set -u
cd "$(dirname "$0")/.."

PY=.venv/bin/python
[ -x "$PY" ] || PY=python3
RUFF=$(command -v ruff || echo "$PY -m ruff")
DOCKER=0
for arg in "$@"; do
  case "$arg" in
    --docker) DOCKER=1 ;;
    *) echo "알 수 없는 옵션: $arg" >&2; exit 2 ;;
  esac
done

failed=()
step() {
  local name=$1
  shift
  printf '\n== %s\n' "$name"
  if "$@"; then
    printf -- '-- 통과: %s\n' "$name"
  else
    printf -- '-- 실패: %s\n' "$name"
    failed+=("$name")
  fi
}

step 'Python 린트' $RUFF check pilot tests scripts
step 'Python 포맷' $RUFF format --check pilot tests scripts
step 'JS·CSS 포맷' npx --yes prettier@3.3.3 --check pilot/ui/*.js pilot/ui/style.css
step 'Python 시험' "$PY" -m unittest discover -s tests
if [ "$DOCKER" = 1 ]; then
  step '이미지 재빌드' docker compose build -q app
  step '컨테이너 재시작' docker compose up -d app
  step '컨테이너 시험' docker compose exec -T app python -m unittest discover -s tests
fi

printf '\n'
if [ ${#failed[@]} -eq 0 ]; then
  echo '모든 검사 통과'
else
  echo "실패: ${failed[*]}"
  exit 1
fi
