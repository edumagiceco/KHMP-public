"""Local spreadsheet interchange for the synthetic review workbench."""

from __future__ import annotations

import base64
import csv
import io
from datetime import date, datetime
from decimal import Decimal
from zipfile import ZipFile

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

from .store import PilotError

MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
COLUMNS = {"product": "품목", "year": "인도연도", "amount": "물량", "unit": "단위", "terms": "조건"}
HEADERS = {
    "purchase": ["품목", "인도연도", "물량", "단위", "조건", *["조건표 " + name for name in COLUMNS.values()]],
    "schedule": ["요청 ID", "기준일", "변경일", "확인 근거"],
    "market": ["발행호", "발행일", "대상연도", "권역", "지표", "구분", "단위", "가격", "원문 위치"],
}
TITLES = {"purchase": "구매대조", "schedule": "일정변경", "market": "시장근거"}
MAX_ROWS = 30


def as_text(value):
    if isinstance(value, datetime):
        if value.time().isoformat() != "00:00:00":
            raise PilotError("시간이 포함된 날짜입니다. 날짜만 입력하세요.")
        return value.date().isoformat()
    return "" if value is None else str(value).strip()


def read_xlsx(encoded, title, *, on_workbook=None, max_rows=MAX_ROWS):
    try:
        content = base64.b64decode(encoded, validate=True)
        if len(content) > 1024 * 1024:
            raise PilotError("1 MB 이하의 엑셀 파일을 선택하세요.")
        with ZipFile(io.BytesIO(content)) as archive:
            members = archive.infolist()
            if len(members) > 128 or sum(x.file_size for x in members) > 8_000_000:
                raise PilotError("파일이 너무 큽니다. 필요한 행만 복사해 주세요.")
            if any(x.filename.lower().endswith("vbaproject.bin") for x in members):
                raise PilotError("매크로 파일은 지원하지 않습니다.")
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=False, keep_links=False)
        try:
            if title not in wb.sheetnames and len(wb.sheetnames) != 1:
                raise PilotError(f"여러 시트 중 ‘{title}’ 시트를 찾지 못했습니다.")
            sheet = wb[title] if title in wb.sheetnames else wb.active
            if sheet.sheet_state != "visible":
                raise PilotError("숨김 시트는 가져올 수 없습니다.")
            # Read actual rows. Office generators sometimes emit incorrect dimension metadata.
            sheet.reset_dimensions()
            data = []
            for index, row in enumerate(sheet.iter_rows(), 1):
                if index > max_rows + 1 or len(row) > 30:
                    raise PilotError(f"입력 범위를 확인하세요. 헤더 외 최대 {max_rows}행, 30열입니다.")
                if any(cell.data_type in ("f", "e") for cell in row):
                    raise PilotError(f"{index}행에 수식 또는 셀 오류가 있습니다. 값으로 붙여넣으세요.")
                data.append([as_text(c.value) for c in row])
            if on_workbook:
                on_workbook(wb)
            return data
        finally:
            wb.close()
    except PilotError:
        raise
    except Exception as exc:
        raise PilotError("엑셀 문서를 읽지 못했습니다. 암호가 없는 .xlsx 파일을 사용하세요.") from exc


def read_rows(data, kind, *, on_workbook=None):
    if kind not in ("purchase", "schedule"):
        raise PilotError("가져오기 종류를 확인하세요.")
    if isinstance(data.get("xlsx"), str):
        rows = read_xlsx(data["xlsx"], TITLES[kind], on_workbook=on_workbook)
    elif isinstance(data.get("tsv"), str) and len(data["tsv"]) <= 40_000:
        try:
            rows = list(csv.reader(io.StringIO(data["tsv"]), delimiter="\t", strict=True))
        except csv.Error as exc:
            raise PilotError("붙여넣은 표의 따옴표와 탭을 확인하세요.") from exc
    else:
        raise PilotError("엑셀 표를 머리글과 함께 붙여넣으세요.")
    if not rows or len(rows) > MAX_ROWS + 1:
        raise PilotError("머리글과 최대 30개 데이터 행을 선택하세요.")
    keys = [k.strip().lstrip("\ufeff").replace(" ", "") for k in rows[0]]
    while keys and not keys[-1]:
        keys.pop()
    allowed = {name.replace(" ", ""): name for name in HEADERS[kind]}
    required = HEADERS[kind][:5]
    missing = [k for k in required if k.replace(" ", "") not in keys]
    if missing:
        raise PilotError("필수 열 누락 · " + ", ".join(missing))
    if len(keys) != len(set(keys)) or any(k not in allowed for k in keys):
        raise PilotError("중복되거나 알 수 없는 열이 있습니다. 양식의 머리글을 확인하세요.")
    result = []
    for index, row in enumerate(rows[1:], 2):
        if not any(s.strip() for s in row):
            continue
        if any(v.strip() for v in row[len(keys) :]):
            raise PilotError(f"{index}행에 머리글 없는 값이 있습니다.")
        values = {allowed[k]: row[i].strip() if i < len(row) else "" for i, k in enumerate(keys)}
        for key, val in values.items():
            # XLSX has explicit cell types. Plain text starting with punctuation is not a formula.
            if key not in ("조건", "조건표 조건", "확인 근거") and len(val.splitlines()) > 1:
                raise PilotError(f"{index}행 {key} · 한 줄로 입력하세요.")
            if not val or ("xlsx" not in data and val.startswith("=")):
                raise PilotError(f"{index}행 {key} · 빈칸이나 수식 대신 확정된 값을 넣으세요.")
        result.append((index, values))
    if not result:
        raise PilotError("머리글 아래에 데이터가 필요합니다.")
    return result


def new_sheet(wb, title, headers, rows):
    ws = wb.create_sheet(title)
    ws.freeze_panes = "A2"
    ws.append(headers)
    for row in rows:
        ws.append(row)
    for i, row in enumerate(ws.iter_rows(), 1):
        for cell in row:
            if isinstance(cell.value, str):
                cell.data_type = "s"  # keep user text literal, even if it starts with '='
            cell.alignment = Alignment(vertical="center", wrap_text=True)
            if i == 1:
                cell.fill = PatternFill("solid", fgColor="163D5D")
                cell.font = Font(bold=True, color="FFFFFF")
            elif i % 2 == 0:
                cell.fill = PatternFill("solid", fgColor="EDF5F6")
            if isinstance(cell.value, Decimal):
                cell.number_format = '#,##0.00#'
            if isinstance(cell.value, date):
                cell.number_format = 'yyyy-mm-dd'
        ws.row_dimensions[i].height = 28 if i == 1 else (70 if title == "검토기록" else 34)
    for j, name in enumerate(headers, 1):
        ws.column_dimensions[get_column_letter(j)].width = (
            58 if name == "내용" else 32 if name in ("조건", "조건표 조건", "확인 근거", "원문 위치") else 19
        )
    ws.auto_filter.ref = ws.dimensions


def purchase_rows(pairs):
    return [
        [
            int(f[k]) if k == "year" else Decimal(f[k]) if k == "amount" else f[k]
            for f in (pair["plan"], pair["sheet"])
            for k in COLUMNS
        ]
        for pair in pairs
    ]


def workbook(kind, item=None, stale=False):
    wb = Workbook()
    wb.remove(wb.active)
    if kind == "purchase":
        if item:
            pairs = item.get("lines") or [item]
            rows = purchase_rows(pairs)
        else:
            rows = [
                ["변환역무", year, Decimal(q), "tU", "합성 조건"] * 2
                for year, q in [(2029, "1200"), (2030, "250"), (2031, "300")]
            ]
    elif kind == "schedule":
        changed = item["date"] if item else "2027-06-17"
        rows = [
            [
                "DEMO-S01",
                date.fromisoformat(item["before"]["DEMO-S01"]) if item else date(2027, 6, 10),
                date.fromisoformat(changed) if changed else None,
                item["evidence"] if item else "합성 변경 요청서 DEMO-S01",
            ]
        ]
    elif kind == "market" and item:
        rows = [
            [
                v["issue"],
                v["published"],
                v["year"],
                v["region"],
                v["indicator"],
                v["scenario"],
                v["unit"],
                Decimal(v["value"]),
                v["location"],
            ]
            for pair in item["pairs"]
            for v in (pair["before"], pair["after"])
        ]
    else:
        raise PilotError("양식 종류를 확인하세요.")
    new_sheet(wb, TITLES[kind], HEADERS[kind], rows)
    details = [("자료 구분", "합성 자료 · 시연용")]
    if item:
        details.extend(
            [
                ("버전", item["id"]),
                (
                    "당시 상태",
                    {"pending": "검토 대기", "approved": "승인", "held": "보류", "withdrawn": "승인 철회"}[
                        item["status"]
                    ],
                ),
                ("시각", item["at"]),
                ("담당", item["actor"]),
                ("기록 사유", item["reason"]),
            ]
        )
        if item.get("current_note"):
            details.append(("현재 상태", item["current_note"]))
        if item.get("edition"):
            details.append(("실행 환경", "Python 독립판" if item["edition"] == "python" else "연계판"))
        if stale:
            details.append(("현재 인용 상태", "재검토 필요 · 승인 문단 변경 또는 철회"))
        if kind == "purchase":
            details.extend([("인용 버전", item["market_id"]), ("승인 문단", item["paragraph"])])
            details.extend(("근거", r) for r in item["refs"])
            if item.get("copied"):
                details.append(("초기 복사 항목", ", ".join(item["copied"])))
        elif kind == "schedule":
            details.extend(
                [
                    ("변경 요청 차이(일)", item["days"]),
                    ("검토 의견", item["opinion"]),
                    ("요청 확인", "확인" if item["confirmed"] else "미확인"),
                ]
            )
            details.extend((k, v['decision'] + " · " + v['note']) for k, v in item.get("checks", {}).items())
        else:
            details.extend(
                [("시장 문단", item["paragraph"]), ("기사", item["news"]["id"] + " · " + item["news"]["text"])]
            )
        details.extend(("확인 필요", i) for i in item["issues"])
    else:
        details.append(("사용법", "첫 시트의 머리글을 유지하고 합성 예시만 변경하세요. 수식은 값으로 바꿔 주세요."))
    new_sheet(wb, "검토기록", ["항목", "내용"], details)
    output = io.BytesIO()
    wb.save(output)
    return output.getvalue()


def comparison_book(preview):
    """A pure data report, without creating an approval or an execution record."""
    wb = Workbook()
    wb.remove(wb.active)
    s = preview["summary"]
    new_sheet(
        wb,
        "대조요약",
        ["항목", "내용"],
        [
            ["처리 방식", "Python 독립 대조 · 승인 전"],
            ["인도연도 수", s["rows"]],
            ["추진안 합계(tU)", Decimal(s["total_tu"])],
            ["불일치 행", s["mismatched_rows"]],
            ["차이 항목", s["differences"]],
            ["추진안에서 복사한 열", ", ".join(preview["copied"]) or "없음"],
        ],
    )
    new_sheet(
        wb,
        "차이목록",
        ["인도연도", "내용"],
        [[line["plan"]["year"], issue] for line in preview["lines"] for issue in line["issues"]],
    )
    new_sheet(wb, TITLES["purchase"], HEADERS["purchase"], purchase_rows(preview["lines"]))
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
