"""Versioned RFP rehearsal with shared fields, source cells and redlines."""

from decimal import Decimal
import json
import io
import hashlib
import re
from zipfile import ZipFile, ZIP_DEFLATED
from . import mvp, mvp_excel, intake, hwpx
from .store import PilotError, json_text

TITLES = ["구매계약 추진안", "입찰안내서", "수정 이력판", "핵심 요약본"]
ORIGINAL = [
    ("목적", "비교 가능한 제안서를 접수하고 검토 기준을 안내한다."),
    ("대상", "대상 품목과 연도별 수량은 첨부 조건표에 따른다."),
    ("제출 기간", "기존 안내문에 기재한 제안서 마감일을 적용한다."),
    ("제출 방식", "서명된 제안서와 첨부 자료를 함께 제출한다."),
    ("가격 표기", "가격의 통화와 단위를 각 표 상단에 표시한다."),
    ("증빙 자료", "유효한 자격 증빙과 발행일을 기재한다."),
    ("기술 명세", "요구사항별 충족 여부와 근거 문서를 제시한다."),
    ("검토 기준", "서류의 누락 및 기재 사항의 일관성을 확인한다."),
    ("보완 요청", "보완 요청에 대한 회신 일자를 기록한다."),
    ("문의 창구", "문의와 답변은 지정한 담당 부서를 통한다."),
    ("변경 통지", "안내서의 변경 사항은 별도 문서로 고지한다."),
    ("비밀 유지", "제공된 자료는 지정된 검토 범위에서만 사용한다."),
    ("유효 기간", "제안 유효 기간을 명시한다."),
    ("언어", "번역문과 원문의 버전을 일치시킨다."),
    ("별도 사본", "검토를 위한 사본을 중복 제출한다."),
    ("부속 문서", "조건표와 첨부 목록을 확인한다."),
]
SAMPLE = "SYN-REF-003"


def base():
    items = {}
    for i, (title, body) in enumerate(ORIGINAL, 1):
        items[str(i)] = {"title": title, "old": body, "new": body}
    items["3"]["new"] = "공통 조건의 마감일을 기준으로 제안서를 접수한다."
    items["15"]["new"] = ""
    items["17"] = dict(title="정정 기록", old="", new="정정본에는 변경 사유와 적용일을 기재한다.")
    return dict(
        lines=[],
        clauses=items,
        ref="",
        paragraph="",
        deadline="2026-12-18",
        title="분기 구매계약",
        notes="",
        files=[],
        status="draft",
        findings=[],
        history=[],
        legal="",
        reviewer="",
    )


def sample_files():
    header = list(mvp.FIELDS.values())
    rows = [
        ["변환역무", str(year), str(value), "tU", "검토용 기본 조건"]
        for year, value in [(2029, 1200), (2030, 250), (2031, 300)]
    ]
    past = [["사례", "검토 결과"]] + [
        [f"가상 입찰 {i + 1:02}", ["서명 확인", "단위 대조", "첨부 목록 확인"][i % 3]] for i in range(11)
    ]
    return [
        (name + ".xlsx", hashlib.sha256(json_text([name, table]).encode()).hexdigest(), table)
        for name, table in [("수급계획", [header, *rows]), ("조건표", [header, *rows]), ("과거입찰", past)]
    ]


def source_files(files):
    """Only recover unambiguous template names from older, untyped snapshots."""
    known = {
        "수급계획": "plan",
        "조건표": "sheet",
        "과거입찰": "past",
        "plan": "plan",
        "sheet": "sheet",
        "past": "past",
    }
    classified = []
    for item in files:
        stem = item["name"].rsplit(".", 1)[0].lower()
        role = item.get("role") or known.get(stem)
        if not role:
            raise PilotError(
                "이전 판본에서 원본 종류를 구별할 수 없습니다. 계획·조건표와 과거 입찰 자료를 함께 다시 올리세요."
            )
        classified.append({**item, "role": role})
    if sum(f["role"] == "plan" for f in classified) != 1 or sum(f["role"] == "sheet" for f in classified) != 1:
        raise PilotError("통합 양식은 한 장씩 교체할 수 없습니다. 구매대조 전체 또는 계획·조건표 원본을 함께 올리세요.")
    return classified


def collect(state, data):
    files = data.get("files")
    sheet_info = {}
    if data.get("example") is True:
        raw = sample_files()
    elif isinstance(files, list) and 1 <= len(files) <= 20:
        raw = [intake.file_rows(f, "구매대조", sheet_info=sheet_info) for f in files]
    else:
        raise PilotError("수급계획과 독립 조건표 파일을 함께 선택하세요.")
    parts = {}
    provenance = []
    past = []
    for name, sha, rows in raw:
        if any(f["hash"] == sha for f in provenance):
            raise PilotError("같은 파일을 두 번 올렸습니다. 별도 원본 조건표를 선택하세요.")
        header = rows[0]
        tab = sheet_info.get(sha, "")
        if len(rows) < 2 or len(rows) > 31:
            raise PilotError(f"{name} · 데이터 1~30행이 필요합니다.")
        if header == ["사례", "검토 결과"]:
            key = "past"
            if any(len(r) != 2 for r in rows[1:]):
                raise PilotError("과거 입찰 열을 확인하세요.")
            past.extend(rows[1:])
        elif header == mvp_excel.HEADERS["purchase"]:
            key = "combined"
            if parts or any(len(r) != 10 for r in rows[1:]):
                raise PilotError("구매대조의 원본 열 10개가 모두 필요합니다.")
            parts = {"plan": [r[:5] for r in rows[1:]], "sheet": [r[5:] for r in rows[1:]]}
        elif header == list(mvp.FIELDS.values()):
            key = {"조건표": "sheet", "수급계획": "plan"}.get(
                tab, "sheet" if "조건표" in name or name.lower().startswith("sheet") else "plan"
            )
            if key in parts or any(len(r) != 5 for r in rows[1:]):
                raise PilotError(
                    f"{name} · 수급계획과 조건표는 각 1개가 필요합니다. 시트 이름을 ‘수급계획’과 ‘조건표’로 지정하고 필수 5열을 확인하세요."
                )
            parts[key] = rows[1:]
        else:
            raise PilotError(f"{name} · 지정한 수급계획·조건표·과거입찰 양식을 사용하세요.")
        provenance.append(dict(name=name, hash=sha, rows=len(rows) - 1, role=key, tab=tab))
    if set(parts) == {"sheet"} and state["lines"]:
        retained = [
            f for f in source_files(state["files"]) if f["role"] == "plan" or (f["role"] == "past" and not past)
        ]
        if any(f["hash"] == g["hash"] for f in retained for g in provenance):
            raise PilotError("기존 자료와 동일한 원본입니다. 별도 조건표를 선택하세요.")
        parts["plan"] = [[row["plan"][k] for k in mvp.FIELDS] for row in state["lines"]]
        provenance = retained + provenance
        past = past or state["history"]
    if set(parts) != {"plan", "sheet"} or len(parts["plan"]) != len(parts["sheet"]):
        raise PilotError("같은 행 수의 수급계획과 별도 조건표가 필요합니다. 복사한 값은 대조할 수 없습니다.")
    indexed = {r[1]: (n, r) for n, r in enumerate(parts["sheet"], 2)}
    if len(indexed) != len(parts["sheet"]):
        raise PilotError("조건표의 인도연도가 중복됩니다. 연도별로 한 행씩 입력하세요.")
    plan_years = {r[1] for r in parts["plan"]}
    extra = iter(pair for year, pair in indexed.items() if year not in plan_years)
    rows = []
    sheet_rows = []
    for a in parts["plan"]:
        pair = indexed.get(a[1]) or next(extra, None)
        if not pair:
            raise PilotError("계획과 조건표의 대상 연도를 확인하세요.")
        n, b = pair
        sheet_rows.append(n)
        rows.append(dict(plan=dict(zip(mvp.FIELDS, a)), sheet=dict(zip(mvp.FIELDS, b))))
    lines = mvp.purchase_lines(rows)
    combined = any(f["role"] == "combined" for f in provenance)
    for i, (line, n) in enumerate(zip(lines, sheet_rows), 2):
        line["plan_row"] = i
        line["sheet_row"] = n
        line["locations"] = []
        for j, label in enumerate(mvp.FIELDS.values()):
            if any(msg.startswith(label + " ") for msg in line["issues"]):
                line["locations"].append(f"계획 {chr(65 + j)}{i} ↔ 조건표 {chr((70 if combined else 65) + j)}{n}")
    state.update(
        lines=lines,
        files=provenance,
        history=past,
        findings=[f"{loc} · {msg}" for r in lines for loc, msg in zip(r["locations"], r["issues"], strict=True)],
        legal="",
        reviewer="",
        status="draft",
    )
    return state


def references(db):
    refs = [
        dict(
            id=SAMPLE, paragraph="합성 시장 검토본 · 발행호별 수치와 인도 조건을 확인하고 변경 사항은 별도로 대조한다."
        )
    ]
    for (payload,) in db.execute("""SELECT payload FROM revisions WHERE json_extract(payload,'$.kind')='market'
       AND (case_id,revision) IN (SELECT case_id,max(revision) FROM revisions
       WHERE json_extract(payload,'$.kind')='market' GROUP BY case_id) ORDER BY rowid DESC"""):
        item = json.loads(payload)
        if item["status"] == "approved":
            refs.append(dict(id=item["id"], paragraph=item["paragraph"]))
    return refs


def issues(state, refs):
    needs = list(state["findings"])
    if not state["lines"]:
        needs.append("자료를 취합하세요.")
    if not any(r["id"] == state["ref"] and r["paragraph"] == state["paragraph"] for r in refs):
        needs.append("유효한 시장 승인 문단을 선택하세요.")
    if not state["legal"]:
        needs.append("변경 조항을 검토하고 확인 의견을 남기세요.")
    waiting = [k for k, c in changes(state) if c.get("decision") != "채택"]
    if waiting:
        needs.append("확인할 조항 · " + ", ".join(waiting) + "조")
    return needs


def changes(state):
    return [
        (key, item)
        for key, item in sorted(state["clauses"].items(), key=lambda pair: int(pair[0]))
        if item["old"] != item["new"]
    ]


def update(state, action, data, refs):
    if action == "collect":
        if not state["ref"] and (data.get("example") is True or len(refs) == 1):
            state.update(ref=refs[0]["id"], paragraph=refs[0]["paragraph"])
        return collect(state, data)
    if action == "withdraw" and state["status"] == "approved":
        state["status"] = "withdrawn"
        return state
    if action == "approve":
        if issues(state, refs) or state["status"] != "reviewed":
            raise PilotError("자료와 변경 조항의 검토를 완료하세요.")
        state["status"] = "approved"
        return state
    if action not in ("save", "review"):
        raise PilotError("문서 작업을 확인하세요.")
    ref = next((r for r in refs if r["id"] == data.get("ref")), None)
    if not ref:
        raise PilotError("시장 문단이 변경됐습니다. 다시 선택하세요.", "stale", 409)
    deadline = mvp.valid_date(mvp.text(data, "deadline", 10))
    edits = data.get("edits")
    if not isinstance(edits, dict) or set(edits) - set(state["clauses"]):
        raise PilotError("조항 번호를 확인하세요.")
    decisions = data.get("decisions", {})
    if not isinstance(decisions, dict) or set(decisions) - set(state["clauses"]):
        raise PilotError("검토할 조항을 다시 확인하세요.")
    for key, clause in state["clauses"].items():
        body = mvp.text(edits, key, 600, False) if key in edits else clause["new"]
        changed = body != clause["new"] or (key == "3" and deadline != state["deadline"])
        if changed:
            clause["decision"] = "검토 대기"
            clause["new"] = body
        if key in decisions and (not changed or action == "review"):
            if decisions[key] not in ("채택", "검토 대기", "법무 확인", "반려"):
                raise PilotError("조항 검토 상태를 확인하세요.")
            clause["decision"] = decisions[key]
    if action == "review" and any(
        d != deadline for d in re.findall(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}", state["clauses"]["3"]["new"])
    ):
        raise PilotError("제3조에 입력한 마감일과 공통 마감일이 다릅니다. 수기 문구를 확인하세요.")
    if not state["clauses"]["3"]["new"] or not state["clauses"]["2"]["new"]:
        raise PilotError("대상과 제출 기간은 필수 조항입니다.")
    state.update(
        title=mvp.text(data, "title", 80),
        deadline=deadline,
        notes=mvp.text(data, "notes", 600, False),
        ref=ref["id"],
        paragraph=ref["paragraph"],
        legal="",
        reviewer="",
        status="draft",
    )
    state["review_note"] = mvp.text(data, "legal", 300, False)
    if action == "review":
        if state["findings"] or not state["lines"]:
            raise PilotError("자료의 불일치를 먼저 해소하세요.")
        waiting = [k for k, c in changes(state) if c.get("decision") != "채택"]
        if waiting:
            raise PilotError("변경 조항을 확인하고 채택하세요. 미결 조항 " + ", ".join(waiting))
        state.update(legal=mvp.text(data, "legal", 300), reviewer=mvp.ROLES[mvp.access()], status="reviewed")
    return state


def documents(s):
    details = [
        f"{line['plan']['year']}년 · {line['plan']['product']} · {line['plan']['amount']} {line['plan']['unit']} · {line['plan']['terms']}"
        for line in s['lines']
    ]
    total = sum(Decimal(line['plan']['amount']) for line in s['lines'])
    shared = [s["title"], f"제안 마감 {s['deadline']} · 총 {total:,} tU", "연도별 구매 조건", *details]
    diffs = [
        f"제{k}조 {item['title']} · {item.get('decision', '검토 대기')}  |  {item['old'] or '신규'} → {item['new'] or '삭제'}"
        for k, item in changes(s)
    ]
    clauses = [
        f"제{k}조 {item['title']}  {item['new']}" + (f" ({s['deadline']})" if k == "3" else "")
        for k, item in sorted(s["clauses"].items(), key=lambda pair: int(pair[0]))
        if item['new']
    ]
    refs = [s["ref"] + " " + s["paragraph"], "취합 자료 · " + ", ".join(f["name"] for f in s["files"])]
    legal = [f"조항 검토 · {s['reviewer']} {s['legal'] or '확인 대기'}", "변경 사유 · " + s.get("reason", "기록 전")]
    prior = list(dict.fromkeys(row[1] for row in s["history"] if row[1]))
    return dict(
        zip(
            TITLES,
            [
                [
                    *shared,
                    "시장 근거",
                    *refs,
                    f"과거 입찰 {len(s['history'])}건 · " + " / ".join(prior[:5]),
                    "검토 의견",
                    s['notes'] or "추가 의견 없음",
                ],
                [*shared, "입찰 조건", *clauses],
                [*shared, "조항별 개정 전후", *diffs, *legal],
                [*shared, *refs, f"변경 조항 {len(diffs)}건", *legal, s['notes'] or "추가 의견 없음"],
            ],
        )
    )


def document(title, lines, version):
    headings = {
        "연도별 구매 조건",
        "시장 근거",
        "검토 의견",
        "입찰 조건",
        "조항별 개정 전후",
        "제출 현황",
        "부서별 집계",
        "정정 내역",
    }
    return hwpx.build_hwpx(
        dict(
            title=title,
            synthetic=True,
            case_id="FIELD",
            run_id=version,
            sections=[
                dict(
                    key="field",
                    heading="승인 기록",
                    sentences=[{"text": str(t), "section": t in headings} for t in [version, *lines]],
                )
            ],
        ),
        "submit",
    )


def bundle(state, version):
    buf = io.BytesIO()
    files = {title + ".hwpx": document(title, lines, version) for title, lines in documents(state).items()}
    files["조건대조.xlsx"] = intake.workbook(
        [("구매대조", mvp_excel.HEADERS["purchase"], mvp_excel.purchase_rows(state["lines"]))]
    )
    with ZipFile(buf, 'w', ZIP_DEFLATED) as z:
        for name, raw in files.items():
            z.writestr(name, raw)
        z.writestr(
            "manifest.json",
            json_text(
                dict(
                    version=version,
                    reference=state["ref"],
                    sources=state["files"],
                    hashes={n: hashlib.sha256(b).hexdigest() for n, b in files.items()},
                )
            ),
        )
    return buf.getvalue()
