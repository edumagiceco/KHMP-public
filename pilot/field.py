"""Transactional local workspace for the three customer exercises."""

import json
import hashlib
from contextlib import closing
from . import mvp, rfp, intake, supply, mvp_excel
from .store import PilotError, now, json_text

ROLES = {"brief": "market", "rfp": "purchase", "quarter": "schedule", "reports": "market", "measurement": "demo"}
MIME_HWPX = "application/hwp+zip"


def allowed(kind, write=False):
    role = mvp.access()
    if kind not in ROLES or role not in ("demo", ROLES[kind]) and (role != "viewer" or write):
        raise PilotError("해당 업무에 접근할 수 없습니다.", "forbidden", 403)
    return role


def connect(store):
    db = mvp.database(store)
    db.execute("""CREATE TABLE IF NOT EXISTS field_versions(
        kind TEXT, rev INTEGER, request_id TEXT UNIQUE, fingerprint TEXT,
        action TEXT, reason TEXT, actor TEXT, at TEXT, payload TEXT, PRIMARY KEY(kind,rev))""")
    return db


def read(db, kind, revision=None):
    row = db.execute(
        "SELECT rev,payload FROM field_versions WHERE kind=? AND (? IS NULL OR rev=?) ORDER BY rev DESC LIMIT 1",
        (kind, revision, revision),
    ).fetchone()
    if row:
        return row[0], json.loads(row[1])
    if revision is not None:
        raise PilotError("판본을 찾지 못했습니다.", "not_found", 404)
    if kind == "rfp":
        return 0, rfp.base()
    if kind == "quarter":
        return 0, intake.quarter_start()
    return 0, {}


def details(db, kind, revision=None):
    rev, value = read(db, kind, revision)
    history = [
        dict(zip(("rev", "action", "reason", "actor", "at"), row))
        for row in db.execute(
            "SELECT rev,action,reason,actor,at FROM field_versions WHERE kind=? ORDER BY rev DESC", (kind,)
        )
    ]
    out = dict(rev=rev, value=value, history=history)
    if kind == "rfp":
        refs = rfp.references(db)
        out.update(references=refs, issues=rfp.issues(value, refs), documents=rfp.documents(value))
    if kind == "quarter":
        out.update(summary=intake.quarter_summary(value), report=intake.quarter_report(value))
    if kind == "brief" and mvp.access() == "viewer":
        for saved in value.values():
            saved.pop("memo", None)
    return out


def dashboard(store, query):
    role = mvp.access()
    out = {
        "role": role,
        "role_name": mvp.ROLES[role],
        "as_of": supply.AS_OF,
        "offline": getattr(store, "independent", False),
    }
    with closing(connect(store)) as db:
        db.execute("BEGIN")
        if "kind" in query:
            kind = query["kind"]
            allowed(kind)
            return details(db, kind, query.get("rev"))
        if role == "demo":
            out["measurement"] = details(db, "measurement")
        for kind in ["brief", "rfp", "quarter"]:
            if role in ("demo", "viewer", ROLES[kind]):
                out[kind] = details(db, kind)
        if "brief" in out:
            out['directory'] = supply.directory(query.get("as_of", supply.AS_OF))
            out["brief"]["value"] = {
                pid: b for pid, b in out["brief"]["value"].items() if b["as_of"] <= out["directory"]["as_of"]
            }
    return out


def validate_reports(data):
    states = data.get("states")
    if not isinstance(states, list) or len(states) != 3:
        raise PilotError("세 보고서를 확인하세요.")
    cleaned = []
    for state in states:
        if not isinstance(state, dict):
            raise PilotError("검토 상태를 확인하세요.")
        edits = state.get('edits')
        done = state.get('done')
        elapsed = state.get('elapsed')
        if (
            not isinstance(edits, dict)
            or any(k not in "012345" or len(k) != 1 for k in edits)
            or not isinstance(done, list)
            or len(done) > 6
            or any(type(i) != int or i not in range(6) for i in done)
            or type(elapsed) != int
            or not 0 <= elapsed <= 10**12
        ):
            raise PilotError("검토 상태를 확인하세요.")
        cleaned.append(dict(edits={k: mvp.text(edits, k, 8000) for k in edits}, done=done, elapsed=elapsed))
    return dict(states=cleaned, source=mvp.text(data, "source", 100), run=mvp.text(data, "run", 100, False))


def change(store, payload):
    kind = mvp.text(payload, "kind", 20)
    role = allowed(kind, True)
    action = mvp.text(payload, "action", 20)
    key = mvp.text(payload, "request_id", 100)
    reason = mvp.text(payload, "reason", 300)
    data = payload.get("data")
    if not isinstance(data, dict):
        raise PilotError("입력 자료를 확인하세요.")
    fingerprint = hashlib.sha256(json_text([role, payload]).encode()).hexdigest()
    with closing(connect(store)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        prev = db.execute("SELECT rev,fingerprint FROM field_versions WHERE request_id=?", (key,)).fetchone()
        if prev:
            if prev[1] != fingerprint:
                raise PilotError("같은 요청 번호에 다른 내용이 있습니다.", "mismatch", 409)
            return dict(rev=prev[0])
        rev, state = read(db, kind)
        if type(payload.get("expected_revision")) != int or rev != payload["expected_revision"]:
            raise PilotError("다른 검토자가 먼저 저장했습니다. 수정한 내용을 복사한 뒤 다시 열어주세요.", "stale", 409)
        if kind == "brief":
            brief = supply.validate_brief(data)
            state[brief["partner"]] = brief
        elif kind == "measurement":
            task = mvp.text(data, "task", 30)
            method = mvp.text(data, "method", 20)
            if task not in ("해외 면담", "입찰 문서", "분기 보고", "관리·인계") or method not in ("기존 방식", "MVP"):
                raise PilotError("측정 과제를 선택하세요.")
            state = {"task": task, "method": method, "outcome": mvp.text(data, "outcome", 30)}
            for metric in ("seconds", "wait", "errors", "reentry"):
                if state["outcome"] == "미실행":
                    state[metric] = None
                    continue
                v = data.get(metric)
                if type(v) != int or not 0 <= v <= 1000000:
                    raise PilotError("시간과 오류 횟수를 확인하세요.")
                state[metric] = v
        elif kind == "quarter":
            state = intake.quarter_update(state, action, data)
        elif kind == "rfp":
            state = rfp.update(state, action, data, rfp.references(db))
            if action in ("review", "save"):
                state["reason"] = reason
        else:
            state = validate_reports(data)
        db.execute(
            "INSERT INTO field_versions VALUES(?,?,?,?,?,?,?,?,?)",
            (kind, rev + 1, key, fingerprint, action, reason, mvp.ROLES[role], now(), json_text(state)),
        )
        return dict(rev=rev + 1)


def download(store, query):
    kind = query.get("kind")
    allowed(kind, True)
    form = query.get("format")
    if kind == "measurement" and form == "xlsx":
        with closing(connect(store)) as db:
            records = db.execute(
                "SELECT at,reason,payload FROM field_versions WHERE kind='measurement' ORDER BY rev"
            ).fetchall()
        rows = []
        for at, reason, payload in records:
            item = json.loads(payload)
            rows.append(
                [at, *[item[k] for k in ("task", "method", "outcome", "seconds", "wait", "errors", "reentry")], reason]
            )
        return (
            "measurements.xlsx",
            intake.workbook(
                [
                    (
                        "업무측정",
                        ["시각", "과제", "방식", "결과", "직접 작업(초)", "대기(초)", "오류", "재입력", "메모"],
                        rows,
                    )
                ]
            ),
            mvp_excel.MIME,
        )
    if kind == "quarter" and form in intake.EXAMPLES:
        return form + ".xlsx", intake.workbook([("분기현황", intake.HEAD, intake.sample(form))]), mvp_excel.MIME
    if kind == "rfp" and form in ["plan", "sheet", "past"]:
        name, _, rows = rfp.sample_files()[["plan", "sheet", "past"].index(form)]
        return form + ".xlsx", intake.workbook([(name.split(".")[0], rows[0], rows[1:])]), mvp_excel.MIME
    with closing(connect(store)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        rev, state = read(db, kind)
        if not rev or str(rev) != query.get("rev"):
            raise PilotError("최신 판본을 열어주세요.", "stale", 409)
        version = f"FIELD-{kind}-{rev:03}"
        if kind == "quarter" and form == "xlsx":
            return version + ".xlsx", intake.quarter_book(state), mvp_excel.MIME
        if state.get("status") != "approved":
            raise PilotError("승인본을 선택하세요.", "unapproved", 409)
        stamp = f"{version} · 합성 자료 · 승인 · 출력 {now()}"
        if kind == "rfp" and form == "zip":
            if rfp.issues(state, rfp.references(db)):
                raise PilotError("시장 문단 변경으로 재검토가 필요합니다.", "stale", 409)
            return version + ".zip", rfp.bundle(state, stamp), "application/zip"
        if kind == "quarter" and form == "hwpx":
            summary = intake.quarter_summary(state)
            if not summary["ready"]:
                raise PilotError("정정본을 확인하세요.")
            lines = intake.quarter_report(state)
            return version + ".hwpx", rfp.document("2026년 3분기 업무 현황 보고서", lines, stamp), MIME_HWPX
        raise PilotError("지원하지 않는 출력 형식입니다.")
