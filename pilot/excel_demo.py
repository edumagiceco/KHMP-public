"""Read-only spreadsheet rehearsal. This module has no model, ledger or database client."""

from __future__ import annotations

import base64
import io
from decimal import Decimal

from openpyxl import Workbook

from . import mvp, mvp_excel
from .store import PilotError

QUESTIONS = {
    "물량": "수정 요청서와 최종 승인본 중 어느 문서의 물량을 조건표에 옮겼나요?",
    "인도연도": "두 문서가 같은 인도연도를 기준으로 작성됐는지 확인했나요?",
    "단위": "추진안과 조건표의 원본 단위를 먼저 확인했나요? 단위가 다르면 물량 차이를 계산할 수 없습니다.",
    "조건": "조건 문구가 달라진 근거와 적용 시점을 변경 이력에서 확인했나요?",
    "품목": "두 표에서 같은 품목을 선택했는지 원본 행을 확인했나요?",
}
ARTICLE_EXAMPLES = {
    "NEWS-01": (
        "점검은 검토 중이며 인도량 변경은 확인되지 않았습니다.",
        "점검 일정이 확정됐나요? 실제 인도량에 미치는 영향에 대한 후속 발표가 있나요?",
    ),
    "NEWS-02": (
        "기존 공급 일정을 유지한다는 발표입니다. 실제 이행 결과는 아직 알 수 없습니다.",
        "발표 이후 일정이 바뀌었거나 이행 실적이 공개됐나요?",
    ),
}


def sample_book():
    wb = Workbook()
    wb.remove(wb.active)
    rows = []
    for year, amount, other, terms in [
        (2029, 1200, 1210, "분기별 확인"),
        (2030, 250, 250, "월별 확인"),
        (2031, 300, 300, "분기별 확인"),
    ]:
        plan = ["변환역무", year, amount, "tU", "분기별 확인"]
        rows.append(plan + ["변환역무", year, other, "tU", terms])
    mvp_excel.new_sheet(wb, "구매대조", mvp_excel.HEADERS["purchase"], rows)
    mvp_excel.new_sheet(
        wb, "기사참조", ["인도연도", "기사 ID"], [[2029, "NEWS-01"], [2030, "NEWS-02"], [2031, "NEWS-01"]]
    )
    mvp_excel.new_sheet(
        wb,
        "시연안내",
        ["항목", "내용"],
        [
            ["자료 구분", "12월 23일 실습용 합성 자료 · 실제 업무 반영 없음"],
            ["물량 대조", "구매대조 시트 C2와 H2의 물량을 대조하세요."],
            ["조건 대조", "E3와 J3의 문구를 비교하세요. 마지막 행은 일치 사례입니다."],
            ["기사 출처", "기사참조 시트의 ID로 등록된 합성 기사를 찾습니다. 엑셀은 외부로 전송하지 않습니다."],
        ],
    )
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def row_result(pair, copied):
    plan, sheet = pair["plan"], pair["sheet"]
    fields = [issue.split(" 불일치", 1)[0] for issue in pair["issues"]]
    # Only generic mismatch categories are used for the internal question examples.
    questions = [QUESTIONS[name] for name in fields]
    if copied:
        questions.append("추진안에서 복사한 항목은 별도 조건표 원본과 다시 대조했나요?")
    if not questions:
        questions.append("값이 같은 두 문서가 모두 최신 승인본인지 확인했나요?")
    diff = None
    if plan["unit"] == sheet["unit"] and "물량" not in copied:
        diff = str(Decimal(sheet["amount"]) - Decimal(plan["amount"]))
    if fields:
        memo = "·".join(fields) + " 차이는 기사만으로 설명할 수 없습니다. 변경 근거는 내부 원본에서 확인하세요."
    elif copied:
        memo = "복사한 항목은 기사로 검증할 수 없습니다. 별도 원본이 필요합니다."
    else:
        memo = "두 표의 일치와 실제 공급 이행 여부는 별도로 확인하세요."
    return {**pair, "fields": fields, "delta": diff, "questions": questions, "local_note": memo}


def article_links(wb, links):
    """Optional, strictly allowlisted references. Spreadsheet cells never supply article text."""
    if "기사참조" not in wb.sheetnames:
        return
    ws = wb["기사참조"]
    if ws.sheet_state != "visible":
        raise PilotError("숨겨진 기사참조 시트를 확인하세요.")
    ws.reset_dimensions()
    rows = ws.iter_rows()
    if [c.value for c in next(rows, ())] != ["인도연도", "기사 ID"]:
        raise PilotError("기사참조 시트는 인도연도와 기사 ID 두 열을 사용하세요.")
    for i, row in enumerate(rows, 2):
        if i > mvp_excel.MAX_ROWS + 1:
            raise PilotError("기사참조는 30행까지 가능합니다.")
        if not any(c.value is not None for c in row):
            continue
        if len(row) != 2 or any(c.data_type in ("e", "f") for c in row):
            raise PilotError(f"기사참조 {i}행의 입력을 확인하세요.")
        year, ref = (mvp_excel.as_text(c.value) for c in row)
        if len(year) != 4 or not year.isdigit() or year in links or ref not in ARTICLE_EXAMPLES:
            raise PilotError(f"기사참조 {i}행 · 연도별로 NEWS-01 또는 NEWS-02 하나만 지정하세요.")
        links[year] = ref


def compare(data):
    mvp.access("purchase")
    if data == {"sample": True} and data["sample"] is True:
        data = {"xlsx": base64.b64encode(sample_book()).decode()}
    if set(data) == {"xlsx"} and isinstance(data["xlsx"], str):
        links = {}
        preview = mvp.spreadsheet_preview(
            {"kind": "purchase", **data}, include_rows=True, on_workbook=lambda wb: article_links(wb, links)
        )
        preview["links"] = links
    elif set(data) == {"lines", "copied", "source_rows"}:
        lines = mvp.purchase_lines(data["lines"])
        copied = data["copied"]
        indices = data["source_rows"]
        if (
            not isinstance(copied, list)
            or len(copied) > len(mvp.FIELDS)
            or any(c not in mvp.FIELDS.values() for c in copied)
            or not isinstance(indices, list)
            or len(indices) != len(lines)
            or any(type(x) != int or not 2 <= x <= mvp_excel.MAX_ROWS + 1 for x in indices)
            or indices != sorted(set(indices))
        ):
            raise PilotError("원본 열과 행을 다시 확인하세요.")
        for line in lines:
            for key, label in mvp.FIELDS.items():
                if label in copied and line["sheet"][key] != line["plan"][key]:
                    raise PilotError("복사한 열은 직접 변경할 수 없습니다.")
        preview = dict(lines=lines, copied=copied, source_rows=indices, summary=mvp.line_summary(lines))
    else:
        raise PilotError("합성 구매대조 엑셀 파일을 선택하세요.")
    articles = [
        dict(
            id=n["id"],
            text=n["text"],
            date=n["published"],
            facility=n["facility"],
            summary=ARTICLE_EXAMPLES[n["id"]][0],
            question=ARTICLE_EXAMPLES[n["id"]][1],
        )
        for n in mvp.NEWS
        if n["id"] in ARTICLE_EXAMPLES and n["published"] <= mvp.CUTOFF
    ]
    return {
        **preview,
        "lines": [row_result(line, preview["copied"]) for line in preview["lines"]],
        "articles": articles,
        "simulation": True,
    }
