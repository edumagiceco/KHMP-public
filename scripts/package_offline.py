"""Build a source-only MVP plus pinned pure Python wheels. Never package state or credentials."""

from __future__ import annotations

import argparse
import hashlib
import tomllib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
PYTHON = (
    "field",
    "supply",
    "intake",
    "rfp",
    "__init__",
    "excel_demo",
    "report_demo",
    "offline",
    "server",
    "mvp",
    "mvp_methods",
    "mvp_dashboard",
    "mvp_excel",
    "store",
    "hwpx",
)
UI = (
    "field.html",
    "field.js",
    "field.css",
    "earth.json",
    "report-demo.html",
    "report-demo.js",
    "report-demo.css",
    "excel-demo.html",
    "excel-demo.js",
    "excel-demo.css",
    "offline.html",
    "shared.js",
    "dashboard.js",
    "methods.js",
    "mvp.js",
    "mvp.css",
    "style.css",
)
PACKAGES = {"defusedxml", "openpyxl", "et-xmlfile"}
START = """import sys
from pathlib import Path
root=Path(__file__).resolve().parent
sys.path[:0]=[str(root), *map(str, sorted((root/"wheels").glob("*.whl")))]
from pilot.offline import main
if __name__=="__main__":
    if len(sys.argv)==1:
        sys.argv.extend(["serve", "--open", "--port", "0"])
    main()
"""
GUIDE = """연료실 통합 MVP | Python 독립판
압축을 풀고 Python 3.11 이상이 설치된 PC의 터미널에서 이 폴더로 이동하세요.
Windows    py -3 -I -S start.py
macOS 등   python3 -I -S start.py
Windows에서 Python 실행기가 설치돼 있으면 start-windows.cmd를 더블클릭할 수 있습니다.
빈 포트에서 브라우저가 열립니다. 직접 접속하려면 터미널에 나온 주소를 여세요.
고정 주소는 start.py 뒤에 serve --port 8797 을 붙이고 http://127.0.0.1:8797/field 로 접속합니다.

1. 업무 현황에서 NLD를 검색해 회사를 선택합니다. 원문을 열고 질문을 수정해 한 장 브리핑으로 인쇄합니다.
2. 입찰 문서의 예제 자료 3개를 취합합니다. 마감일을 수정하고 제3·15·17조의 원문과 개정안을 검토합니다.
   조항별로 채택을 선택하고 검토 의견을 입력합니다. 조항 검토 완료 → 최종 승인 → 승인본 ZIP을 누릅니다.
   별도 엑셀을 사용할 때는 제공한 양식의 시트명을 유지하세요. 인도연도별로 대조하고 불일치 셀을 표시합니다.
3. 분기 취합의 예제 3개 취합 → C 정정본과 D 추가 → B 정정본 제출 → 교체 확인을 차례로 실행합니다.
   잠정 합계 50건이 100건과 102건으로 바뀝니다. 보고서 승인 후 HWPX와 취합표를 열어 확인하세요.
4. 업무 현황에서 진행 단계를 확인합니다. 기존 검토함은 시장·구매·일정 검토 및 과거 기록에 연결됩니다.
하단 보고서 비교에서 Terra 열은 합성 자료로 실제 생성했던 결과를 표시합니다.
엑셀 실습은 업무 현황 하단의 엑셀 3방식 비교에서 시작합니다.
‘추진안과 맞춰 보기’를 누르고 하이누리 질문이 바뀌는지 확인합니다. 합성 기사도 바꿔 보세요.
Ctrl+C로 종료합니다. 저장한 검토본은 이 폴더의 .pilot/offline/python-only.sqlite3에 있습니다.

서버 없이 합성 양식과 대조표 만들기
python3 -I -S start.py template example.xlsx
python3 -I -S start.py check example.xlsx review.xlsx
이미 존재하는 결과 파일에는 덮어쓰지 않습니다.

동봉한 wheels 3개를 직접 읽습니다. pip 설치와 모델 키가 필요 없습니다.
이 패키지는 합성 시연용입니다. 사내 반입 승인, 실제 사용자 인증, 운영 데이터 이용 승인은 별도입니다.
화면의 AI 설명 예시는 정해진 문구입니다. 실제 모델 전송은 차단됩니다.
"""


def build(wheels: Path, output: Path):
    locked = tomllib.loads((ROOT / "uv.lock").read_text(encoding="utf-8"))
    pinned = {}
    for package in locked["package"]:
        if package["name"] in PACKAGES:
            wheel = next(w for w in package["wheels"] if w["url"].endswith("-none-any.whl"))
            name = wheel["url"].split("/")[-1]
            data = (wheels / name).read_bytes()
            if wheel["hash"] != "sha256:" + hashlib.sha256(data).hexdigest():
                raise ValueError("의존성 해시 불일치 " + name)
            pinned[name] = data
    if len(pinned) != len(PACKAGES):
        raise ValueError("필수 의존성 누락")
    files = [ROOT / "pilot" / (n + ".py") for n in PYTHON] + [ROOT / "pilot/ui" / n for n in UI]
    files.extend(ROOT / "pilot" / "report_assets" / name for name in ("source.json", "record.json"))
    files.extend(
        p
        for p in sorted((ROOT / "pilot/hwpx_template").rglob("*"))
        if p.is_file() and (p.name == "mimetype" or p.suffix in {".xml", ".rdf", ".hpf"})
    )
    with ZipFile(output, "x", compression=ZIP_DEFLATED) as z:
        for p in files:
            z.write(p, p.relative_to(ROOT))
        for name, data in sorted(pinned.items()):
            z.writestr("wheels/" + name, data)
        z.writestr("start.py", START)
        z.writestr(
            "start-windows.cmd", '@echo off\r\ncd /d "%~dp0"\r\npy -3 -I -S start.py\r\nif errorlevel 1 pause\r\n'
        )
        z.writestr("README.txt", GUIDE)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("wheels", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.wheels, args.output)
