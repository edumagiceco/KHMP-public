"""Bulletin block search for the 자료 탐색 screen. The extractive evidence selector was removed in stage 2."""

from __future__ import annotations

import re

from .store import PilotError, Store, valid_date

SEARCHABLE = "role IN ('train_input','valid_input')"
SEARCHABLE_WITH_REFERENCE = "role IN ('train_input','train_reference','valid_input')"


def case_documents(store: Store, case_id: str, include_reference: bool) -> list[dict]:
    """A case's input and previous-issue bulletins, plus its training report when asked (never a validation one)."""
    case = store.report_case(case_id)
    ids = [case['pdf_id'], case['prev_pdf_id']]
    if include_reference:
        if case['split'] != 'TRAIN':
            raise PilotError('검증 쪽 사람 보고서는 기준 고정 후 채점기만 엽니다.', 'valid_reference_locked', 403)
        ids.append(case['hwp_id'])
    return [store.document(i) for i in ids if i]


def search(
    store: Store,
    query: str,
    case_id: str | None = None,
    source_id: str | None = None,
    include_reference=False,
    cutoff=None,
    limit=30,
) -> list[dict]:
    if not isinstance(query, str) or len(query) > 200:
        raise PilotError("검색어는 200자 이하로 입력하세요.")
    limit = max(1, min(int(limit), 100))
    if cutoff:
        cutoff = valid_date(cutoff)
    if case_id:
        docs = case_documents(store, case_id, include_reference)
    elif source_id:
        docs = [store.document(source_id)]
    else:
        docs = store.rows(
            "SELECT * FROM documents WHERE status='ready' AND "
            + (SEARCHABLE_WITH_REFERENCE if include_reference else SEARCHABLE)
        )
    docs = [d for d in docs if d['status'] == 'ready']
    if cutoff:
        docs = [d for d in docs if d['date_status'] == 'verified' and d['available_at'] and d['available_at'] <= cutoff]
    ids = [d['id'] for d in docs]
    if not ids:
        return []
    for doc in docs:
        store.source_path(doc)
    terms = re.findall(r"[\w가-힣]+", query)[:8]
    # Parameterised literal substring search handles Korean compounds as well as English.
    clause = "source_id IN (" + ",".join("?" for _ in ids) + ")"
    args = list(ids)
    if terms:
        clause += " AND (" + " OR ".join("instr(lower(text),lower(?))>0" for _ in terms) + ")"
        args += terms
    rows = store.rows(
        "SELECT * FROM blocks WHERE " + clause + " ORDER BY source_id,page,ordinal LIMIT ?", args + [limit * 4]
    )
    rows.sort(key=lambda b: sum(b["text"].lower().count(t.lower()) for t in terms), reverse=True)
    return [store.block(row["id"]) for row in rows[:limit]]
