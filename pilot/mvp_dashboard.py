"""Role-scoped work queue and review notes for the synthetic MVP."""

from __future__ import annotations

import hmac
import json
import secrets
import time
from contextlib import closing

from .store import PilotError, json_text, now

_SIGNING_KEY = secrets.token_bytes(32)
ORDER = ("stale", "held", "pending", "ready", "blocked", "approved")
LABELS = {"market": "시장분석", "purchase": "구매 검토", "schedule": "일정 검토"}


def schema(db):
    db.execute("""CREATE TABLE IF NOT EXISTS question_notes(
       case_id TEXT, target TEXT, kind TEXT, payload TEXT NOT NULL)""")


def queue(db, role):
    """One row per visible case and work type, calculated only from the latest revisions."""
    groups = {}
    for case, payload in db.execute("""
        SELECT r.case_id,r.payload FROM revisions r JOIN
          (SELECT case_id,json_extract(payload,'$.kind') AS kind,MAX(revision) AS ver FROM revisions
           GROUP BY case_id,kind) x ON x.case_id=r.case_id AND r.revision=x.ver
           ORDER BY r.rowid DESC"""):
        e = json.loads(payload)
        groups.setdefault(case, {})[e["kind"]] = e
    decisions = {}
    for target, raw in db.execute("SELECT target,payload FROM question_notes ORDER BY rowid"):
        decisions[target] = json.loads(raw)["decision"]
    tasks = []
    for case, events in groups.items():
        market = events.get("market")
        approved = market and market["status"] == "approved"
        for kind in LABELS:
            if role not in ("demo", "viewer", kind):
                continue
            e = events.get(kind)
            state = e["status"] if e else "ready"
            note = {
                "market": "원문과 기사를 선택하세요",
                "purchase": "추진안과 조건표를 대조하세요",
                "schedule": "변경 요청을 확인하세요",
            }[kind]
            if e:
                note = {
                    "approved": "승인본과 근거 확인",
                    "withdrawn": "철회 사유를 확인하세요",
                    "pending": "근거 확인 후 승인 또는 보류",
                    "held": "보류 사유를 검토하세요",
                }[state]
                if state == "withdrawn":
                    state = "held"
                elif e["issues"]:
                    note = e["issues"][0]
                elif kind == "schedule" and state == "pending" and not e.get("opinion"):
                    note = "검토 의견을 입력하고 다시 저장하세요"
                    state = "held"
                elif (
                    kind == "schedule"
                    and state == "pending"
                    and any(x["decision"] != "확인" for x in e.get("checks", {}).values())
                ):
                    state, note = "held", "항목별 확인을 완료하세요"
                elif kind == "purchase" and state == "pending" and e.get("copied"):
                    state, note = "held", "복사 항목이 없는 원본 조건표로 다시 대조하세요"
            if kind == "purchase":
                if e and (not approved or e["market_id"] != market["id"]):
                    state = "stale"
                    note = "최신 승인 문단으로 다시 작성하세요" if approved else "시장 재승인 후 구매안을 갱신하세요"
                elif not e and not approved:
                    state, note = "blocked", "시장 전망 승인 후 시작"
            summary = ""
            if e and not e["issues"]:
                if kind == "market":
                    summary = " · ".join(f"{p['after']['year']}년 {p['diff']}" for p in e["pairs"]) + " USD/kgU"
                elif kind == "purchase":
                    from .mvp import line_summary

                    values = e.get("summary") or line_summary(e.get("lines") or [e])
                    summary = f"{values['rows']}행 · {values['total_tu']} tU · 불일치 {values['mismatched_rows']}행"
                else:
                    summary = f"{e['before']['DEMO-S01']} → {e['date']} ({e['days']:+d}일)"
                if state == "approved":
                    note = summary
            if e and decisions.get(e["id"]) == "추가 확인":
                note = "질문 추가 확인 · " + note
            tasks.append(
                dict(
                    case_id=case,
                    kind=kind,
                    status=state,
                    note=note,
                    needs_market=kind == "purchase" and not approved,
                    can_compare=bool(
                        e
                        and role != "viewer"
                        and state != "stale"
                        and e["status"] != "withdrawn"
                        and (kind != "market" or not e["issues"])
                    ),
                    at=(e or events["case"])["at"],
                    target=e["id"] if e else None,
                )
            )
    tasks.sort(key=lambda t: t["at"], reverse=True)
    tasks.sort(key=lambda t: ORDER.index(t["status"]))
    return tasks


def notes(db, case, role):
    return [
        json.loads(raw)
        for kind, raw in db.execute(
            "SELECT kind,payload FROM question_notes WHERE case_id=? ORDER BY rowid DESC", (case,)
        )
        if role in ("demo", "viewer", kind)
    ]


def signature(case, target, provider, question):
    return hmac.digest(_SIGNING_KEY, json_text([case, target, provider, question]).encode(), "sha256").hex()


def review(store, data):
    from . import mvp

    kind = mvp.text(data, "kind", 20)
    role = mvp.access(kind)
    if getattr(store, "independent", False) or kind not in LABELS:
        raise PilotError("검토 업무를 선택하세요.")
    case = mvp.text(data, "case_id", 25)
    target = mvp.text(data, "target", 40)
    provider = mvp.text(data, "provider", 20)
    question = mvp.text(data, "suggestion", 300)
    decision = mvp.text(data, "decision", 20)
    note = mvp.text(data, "note", 200)
    proof = mvp.text(data, "proof", 64)
    if decision not in ("확인 완료", "추가 확인", "제외") or not hmac.compare_digest(
        proof.encode(), signature(case, target, provider, question).encode()
    ):
        raise PilotError("질문을 다시 불러와 검토하세요.", "invalid_question", 409)
    with closing(mvp.database(store)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        events = mvp.history(db, case)
        item = mvp.latest(events, kind)
        market = mvp.latest(events, "market")
        if (
            not item
            or item["id"] != target
            or (
                kind == "purchase"
                and (not market or market["status"] != "approved" or market["id"] != item["market_id"])
            )
        ):
            raise PilotError("검토본이 변경됐습니다. 다시 불러오세요.", "stale", 409)
        result = dict(
            target=target,
            provider=provider,
            question=question,
            decision=decision,
            note=note,
            actor=mvp.ROLES[role],
            at=now(),
            kind=kind,
        )
        db.execute("INSERT INTO question_notes VALUES(?,?,?,?)", (case, target, kind, json_text(result)))
    return result


def confirmation(store, target, article, token=None):
    """A confirmation is scoped to a saved market revision and consumed before provider dispatch."""
    from . import mvp

    digest = hmac.digest(_SIGNING_KEY, json_text([target, article]).encode(), "sha256").hex()
    current = int(time.time())
    with closing(mvp.database(store)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS external_previews(
                   token TEXT PRIMARY KEY, digest TEXT, expires INTEGER)""")
        db.execute("DELETE FROM external_previews WHERE expires<=?", (current,))
        if token is None:
            key = secrets.token_hex(24)
            db.execute("INSERT INTO external_previews VALUES(?,?,?)", (key, digest, current + 180))
            return key
        if (
            not isinstance(token, str)
            or db.execute(
                "DELETE FROM external_previews WHERE token=? AND digest=? AND expires>?", (token, digest, current)
            ).rowcount
            != 1
        ):
            raise PilotError(
                "전송 확인이 필요하거나 만료됐습니다. 전송 정보를 다시 확인하세요.", "preview_required", 409
            )
