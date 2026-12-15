"""Local-only, one-use confirmation and isolated five-stage Terra rehearsal."""

from __future__ import annotations

import json
import secrets
import tempfile
import threading
import time
from pathlib import Path

from . import agent, gold, mvp, playbook, report_demo as demo, terra
from .store import PilotError, Store, digest, json_text

_gate = threading.Lock()
_running = threading.Lock()
_tokens = {}


def prepare(root, data):
    """Reconstruct only the four approved synthetic source snapshots, never the application store."""
    store = Store(root, root / ".pilot")
    (root / "data").mkdir()
    snapshots = store.state / "extracted"
    snapshots.mkdir()
    with store.connect() as db:
        for sid, snapshot in data["snapshots"].items():
            prior = sid in ("SRC-900", "SRC-901")
            fmt = "hwp" if prior else "pdf"
            path = root / "data" / f"{sid}.{fmt}"
            path.write_text("synthetic " + sid)
            (snapshots / (sid + ".json")).write_text(json_text(snapshot))
            period = {"SRC-900": "2019-Q4", "SRC-901": "2020-Q1"}.get(sid, "2020-Q2")
            db.execute(
                """INSERT INTO documents(id,path,title,format,sha256,bytes,market,period,role,status,extractor,text_hash)
             VALUES(?,?,?,?,?,?,'농축',?,?,'ready','synthetic',?)""",
                (
                    sid,
                    str(path.relative_to(root)),
                    "합성 자료 " + path.name,
                    fmt,
                    digest(path.read_bytes()),
                    path.stat().st_size,
                    period,
                    "train_reference" if prior else "train_input",
                    snapshot["text_hash"],
                ),
            )
        for case in data["case_data"]:
            db.execute(
                """INSERT INTO report_cases VALUES(:id,:ordinal,:market,:period,:split,:purpose,:kind,
                     :hwp_id,:pdf_id,:prev_pdf_id,:input_quality,:note)""",
                case,
            )
        for i, b in enumerate(data["blocks"], 1):
            db.execute(
                """INSERT INTO blocks(id,source_id,page,ordinal,kind,section,text,raw_text,text_hash,quality_flags)
                        VALUES(?,'SRC-911',?,?,'paragraph',?,?,?,?,'[]')""",
                (b["block_id"], b["page"], i, b["section"], b["text"], b["text"], digest(b["text"])),
            )
    for case in ("ENR-19Q4", "ENR-20Q1"):
        gold.build(store, case)
    playbook.generate(store, "농축")
    return store


def check(store):
    mvp.access("market")
    if getattr(store, "independent", False) or terra.writer_status(store) != "ChatGPT 인증됨":
        raise PilotError("구독 인증과 모델 일시중지 상태를 확인하세요.", "terra_disabled", 403)


def run(store, data):
    with tempfile.TemporaryDirectory(prefix="khmp-report-demo-") as directory:
        isolated = prepare(Path(directory), data)
        job = agent.start(isolated, demo.CASE, "terra")

        def validate(shared):
            if [b["text"] for b in shared] != data["materials"]:
                raise PilotError("저장된 비교 입력과 달라 모델 전송을 중지했습니다.", "input_changed", 409)
            check(store)

        report = agent.run(isolated, job["run_id"], before_model=validate)
        row = isolated.rows("SELECT metadata,finished_at FROM writer_runs WHERE id=?", (job["run_id"],))[0]
        meta = json.loads(row["metadata"])
        if report["self_check"].get("headline_error"):
            raise PilotError("소제목 생성이 끝나지 않아 기존 결과를 유지합니다.", "incomplete_run", 502)
        return dict(
            report=report,
            source=demo.SOURCE,
            model=meta["model"],
            calls=meta["subscription_calls"],
            seconds=meta["seconds"],
            at=row["finished_at"],
        )


def request(store, action, body):
    if (
        action not in ("preview", "run")
        or set(body) != ({"source"} if action == "preview" else {"source", "confirmation"})
        or body.get("source") != demo.SOURCE
    ):
        raise PilotError("시연용 고정 자료만 사용할 수 있습니다.", "demo_input", 400)
    check(store)
    data = demo.source()
    with _gate:
        current = time.monotonic()
        for k in list(_tokens):
            if _tokens[k][0] <= current:
                del _tokens[k]
        if action == "preview":
            key = secrets.token_hex(24)
            _tokens[key] = (current + 180, id(store), mvp.access())
            return dict(confirmation=key, materials=data["materials"], model=terra.MODEL, source=demo.SOURCE)
        token = body["confirmation"]
        allowed = _tokens.pop(token, None) if isinstance(token, str) else None
        if not allowed or allowed[1:] != (id(store), mvp.access()):
            raise PilotError(
                "확인이 만료되었거나 이미 사용됐습니다. 전송 자료를 다시 확인하세요.", "preview_required", 409
            )
    if not _running.acquire(blocking=False):
        raise PilotError("다른 비교 보고서를 생성하고 있습니다.", "demo_busy", 409)
    try:
        return demo.terra_report(data, run(store, data), "live")
    finally:
        _running.release()
