"""Validate field-demo spreadsheets and retain cell provenance."""

import base64
import csv
import hashlib
import io
import re
from datetime import date
from openpyxl import Workbook
from . import mvp_excel
from .store import PilotError

HEAD = ["제출처", "기준기간", "자료종류", "항목ID", "값", "단위", "기준일"]
QUARTER = "2026-Q3"
UNITS = "ABCD"
EXAMPLES = {"A": 20, "B": 30, "C": 25, "D": 25, "B2": 32, "C0": 25}


def file_rows(file, title, *, sheet_info=None):
    from .mvp import text

    if not isinstance(file, dict):
        raise PilotError("파일 목록을 확인하세요.")
    name = text(file, "name", 160)
    encoded = file.get("content")
    if not isinstance(encoded, str):
        raise PilotError("파일 내용이 없습니다.")
    try:
        raw = base64.b64decode(encoded, validate=True)
        if len(raw) > 1048576:
            raise PilotError("각 파일은 1MB 이내로 선택하세요.")
        if name.lower().endswith(".xlsx"):

            def capture(book):
                if sheet_info is not None:
                    sheet_info[digest] = title if title in book.sheetnames else book.active.title

            digest = hashlib.sha256(raw).hexdigest()
            rows = mvp_excel.read_xlsx(encoded, title, max_rows=500, on_workbook=capture)
        elif name.lower().endswith(".tsv"):
            rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig")), delimiter="\t", strict=True))
        else:
            raise PilotError("XLSX 또는 TSV를 선택하세요.")
    except (ValueError, csv.Error) as exc:
        raise PilotError("파일 인코딩을 확인하세요.") from exc
    if not rows or len(rows) > 501 or any(len(r) > 30 for r in rows):
        raise PilotError("머리글과 최대 500행·30열을 확인하세요.")
    if any(
        len(x) > 400 or x.startswith("=") or any(ord(c) < 32 and c not in "\t\n\r" for c in x) for r in rows for x in r
    ):
        raise PilotError("셀에는 수식 없이 400자 이내의 값을 입력하세요.")
    return name, hashlib.sha256(raw).hexdigest(), rows


def workbook(sheets):
    wb = Workbook()
    wb.remove(wb.active)
    for name, header, rows in sheets:
        mvp_excel.new_sheet(wb, name, header, rows)
    dst = io.BytesIO()
    wb.save(dst)
    return dst.getvalue()


def sample(key):
    if key not in EXAMPLES:
        raise PilotError("예제 종류를 선택하세요.")
    return [
        [key[0], QUARTER, "업무현황", "건수", str(EXAMPLES[key]), "건", "2026-09-31" if key == "C0" else "2026-09-30"]
    ]


def parse_quarter(name, digest, rows):
    if rows[0] != HEAD or len(rows) < 2:
        raise PilotError(f"{name} · 분기현황 양식의 머리글과 데이터를 확인하세요.")
    unit = rows[1][0] if rows[1] else ""
    if unit not in tuple(UNITS):
        raise PilotError(f"{name} · A2 제출처는 A~D입니다.")
    seen = set()
    errors = []
    total = 0
    for n, row in enumerate(rows[1:], 2):
        if len(row) != 7 or row[0] != unit or row[1] != QUARTER or row[2] != "업무현황":
            errors.append(f"A{n}:C{n} · 단일 제출처, {QUARTER}, 업무현황을 확인하세요.")
            continue
        if not row[3] or row[3] in seen:
            errors.append(f"D{n} · 항목 ID 누락 또는 중복")
        seen.add(row[3])
        if not re.fullmatch(r"[0-9]{1,8}", row[4]) or row[5] != "건":
            errors.append(f"E{n}:F{n} · 정수와 ‘건’ 단위 필요")
        else:
            total += int(row[4])
        try:
            day = date.fromisoformat(row[6])
        except ValueError:
            day = None
        if not day or not date(2026, 7, 1) <= day <= date(2026, 9, 30):
            errors.append(f"G{n} · 3분기 날짜 오류 ({row[6]})")
    return dict(unit=unit, name=name, sha=digest, rows=rows[1:], errors=errors, total=total)


def quarter_start():
    return dict(entries={}, pending={}, status="draft", note="", duplicates=[], changes=[], corrections=[])


def quarter_summary(state):
    valid = state["entries"]
    waiting = state["pending"]
    missing = [u for u in UNITS if u not in valid and u not in waiting]
    return dict(
        received=len(set(valid) | set(waiting)),
        valid=len(set(valid) - set(waiting)),
        missing=missing,
        total=sum(e["total"] for e in valid.values()),
        ready=not missing and not waiting,
    )


def receive(state, data):
    files = data.get("files", [])
    keys = data.get("examples", [])
    if not isinstance(files, list) or not isinstance(keys, list) or not 1 <= len(files) + len(keys) <= 20:
        raise PilotError("한 번에 1~20개 자료를 선택하세요.")
    uploads = [file_rows(f, "분기현황") for f in files]
    for key in keys:
        if not isinstance(key, str):
            raise PilotError("예제 이름을 확인하세요.")
        rows = [HEAD, *sample(key)]
        uploads.append((f"{key}-분기현황.xlsx", hashlib.sha256(str(rows).encode()).hexdigest(), rows))
    duplicates = []
    changed = []
    units = set()
    for args in uploads:
        item = parse_quarter(*args)
        u = item["unit"]
        old = state["entries"].get(u)
        pending = state["pending"].get(u)
        current = pending or old
        if current and current["rows"] == item["rows"]:
            duplicates.append(item["name"])
            continue
        if u in units:
            raise PilotError(f"{u} 제출처의 서로 다른 판본은 한 번에 하나만 올리세요.")
        units.add(u)
        if old and old["rows"] == item["rows"]:
            state["pending"].pop(u, None)
        elif item["errors"] or old:
            state["pending"][u] = item
        else:
            state["entries"][u] = item
            state["pending"].pop(u, None)
        changed.append(u)
    if changed:
        state.update(status="draft", changes=changed)
    state["duplicates"] = duplicates
    return state


def quarter_update(state, action, data):
    from .mvp import text

    if action == "receive":
        return receive(state, data)
    if action == "replace":
        u = text(data, "unit", 1)
        candidate = state["pending"].get(u)
        if not candidate or candidate["errors"]:
            raise PilotError("오류 없는 정정본을 선택하세요.")
        old = state["entries"][u]
        state.setdefault("corrections", []).append(
            dict(unit=u, before=old["total"], after=candidate["total"], previous=old["name"], current=candidate["name"])
        )
        state["entries"][u] = state["pending"].pop(u)
        state.update(status="draft", changes=[u])
    elif action == "approve":
        if not quarter_summary(state)["ready"]:
            raise PilotError("모든 제출처의 검증과 정정을 완료하세요.")
        state.update(status="approved", note=text(data, "note", 600))
    elif action == "withdraw" and state["status"] == "approved":
        state["status"] = "withdrawn"
    else:
        raise PilotError("분기 업무 상태를 확인하세요.")
    return state


def quarter_report(state):
    s = quarter_summary(state)
    lines = ["제출 현황", f"수신 {s['received']}/4곳 · 검증 완료 {s['valid']}/4곳"]
    if s["ready"]:
        lines.append(f"분기 합계 {s['total']:,}건 · 전기 90건 · 증감 {s['total'] - 90:+,}건")
    else:
        lines.append(f"잠정 합계 {s['total']:,}건 · 검증 중인 정정본은 이전 유효값 유지")
    lines.append("부서별 집계")
    for u in UNITS:
        entry = state["entries"].get(u)
        pending = state["pending"].get(u)
        if entry:
            lines.append(f"{u} 부서 · {entry['total']:,}건 · {entry['name']}")
        if pending:
            lines.append(f"{u} 부서 · {pending['name']} · " + (pending["errors"] or ["교체 확인 대기"])[0])
        elif not entry:
            lines.append(f"{u} 부서 · 미제출")
    if state.get("corrections"):
        lines.append("정정 내역")
        for c in state["corrections"]:
            lines.append(
                f"{c['unit']} 부서 · {c['before']} → {c['after']}건 ({c['after'] - c['before']:+}건) · {c['previous']} → {c['current']}"
            )
    return [*lines, "검토 의견", state["note"] or "작성 대기"]


def quarter_book(state):
    summary = quarter_summary(state)
    entries = state["entries"]
    data = [[u, entries[u]["total"], entries[u]["name"], entries[u]["sha"]] for u in UNITS if u in entries]
    data.append(["합계", summary["total"], state['status'], state["note"]])
    data.append(["전기", 90, "증감", summary["total"] - 90 if summary["ready"] else "집계 중"])
    corrections = [
        [c["unit"], c["before"], c["after"], c["after"] - c["before"], c["previous"], c["current"]]
        for c in state.get("corrections", [])
    ]
    errors = [[u, r["name"], err] for u, r in state["pending"].items() for err in r['errors'] or ["교체 승인 대기"]]
    errors.extend([u, "", "미제출"] for u in summary["missing"])
    return workbook(
        [
            ("취합현황", ["제출처", "건수", "자료", "판본"], data),
            ("오류목록", ["제출처", "파일명", "위치 및 사유"], errors),
            ("정정내역", ["제출처", "기존 건수", "정정 건수", "증감", "기존 파일", "정정 파일"], corrections),
            ("분기현황", HEAD, [row for r in entries.values() for row in r["rows"]]),
        ]
    )
