from __future__ import annotations

import contextlib
import csv
import hashlib
import json
import os
import re
import sqlite3
import unicodedata
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLAN = "specs/ART-20261112-fuel-agent-pilot"
# 2026-11-15 재설계: 사례·분할은 report-writer-agent의 cases.csv가 정한다(2026-11-16부터 학습 37 / 검증 9).
CASES_FILE = "specs/ART-20261115-report-writer-agent/cases.csv"
# valid_reference(검증 쪽 사람 보고서)는 여기에 없다: 일반 읽기 경로는 모두 거절하고,
# 채점기만 Store.scoring_reference()로 연다(기준 고정 전에는 그것도 거절).
# dev_input/dev_reference는 옛 발췌형 보고서 코드(2단계에서 삭제)와 그 시험을 위해 남긴다.
ALLOWED_ROLES = {"train_input", "train_reference", "valid_input", "new_input", "dev_input", "dev_reference"}
# 검증 보고서는 주 조건 검증 작성이 모두 끝나 열람 기록(validation_open)이 생긴 뒤 이 표식으로만 읽는다.
SCORING_ACCESS = "__validation_scoring__"
# 3-4 신규 작성 시연: 짝 보고서가 없는 2025~2026 정보지 전체판(실증이 끝난 뒤 시연용, design 2.1).
NEW_CASES = [
    ("NEW-ENR-26Q3", "농축", "2026-Q3", "EMO 2026-Q3.pdf", "EMO 2026-Q2.pdf"),
    ("NEW-URA-26Q3", "정광", "2026-Q3", "UMO 2026-Q3.pdf", "UMO 2026-Q2.pdf"),
    ("NEW-CNV-26H1", "변환", "2026-H1", "CMO 2026-05.pdf", "CMO 2025-12.pdf"),
]
LOCKED_ROLES = {"valid_reference"}


class PilotError(Exception):
    def __init__(self, message: str, code: str = "invalid_request", status: int = 400):
        super().__init__(message)
        self.code, self.status = code, status


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def digest(value: str | bytes) -> str:
    return hashlib.sha256(value.encode() if isinstance(value, str) else value).hexdigest()


def file_digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for part in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(part)
    return h.hexdigest()


def json_text(value) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True)


def write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json_text(value) + "\n", encoding="utf-8")
    temp.replace(path)


def normalize(value: str) -> str:
    value = unicodedata.normalize("NFC", value).replace("\u00ad", "")
    value = value.replace("\u200b", "").replace("\ufeff", "").replace("\u00a0", " ")
    return "".join(c for c in value if c in "\n\t" or unicodedata.category(c) != "Cc")


def valid_date(value: str) -> str:
    try:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise ValueError()
        return date.fromisoformat(value).isoformat()
    except (ValueError, TypeError):
        raise PilotError("날짜는 YYYY-MM-DD 형식의 실제 날짜여야 합니다.", "invalid_date")


SCHEMA = """
CREATE TABLE IF NOT EXISTS documents (
 id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
 format TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
 page_count INTEGER, market TEXT, period TEXT, role TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'registered', extractor TEXT,
 extracted_at TEXT, text_hash TEXT, block_count INTEGER NOT NULL DEFAULT 0,
 table_count INTEGER NOT NULL DEFAULT 0, warnings TEXT NOT NULL DEFAULT '[]',
 available_at TEXT, date_status TEXT NOT NULL DEFAULT 'unverified',
 date_note TEXT, date_reviewer TEXT
);
CREATE TABLE IF NOT EXISTS cases (
 id TEXT PRIMARY KEY, split TEXT NOT NULL, market TEXT NOT NULL,
 period TEXT NOT NULL, pdf_id TEXT NOT NULL, hwp_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS blocks (
 id TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES documents(id),
 page INTEGER, ordinal INTEGER NOT NULL, line_start INTEGER, line_end INTEGER,
 kind TEXT NOT NULL, section TEXT NOT NULL, text TEXT NOT NULL,
 raw_text TEXT NOT NULL, text_hash TEXT NOT NULL, bbox TEXT,
 quality_flags TEXT NOT NULL, table_json TEXT, review_status TEXT NOT NULL DEFAULT 'unverified'
);
CREATE INDEX IF NOT EXISTS blocks_source ON blocks(source_id);
CREATE VIRTUAL TABLE IF NOT EXISTS block_search USING fts5(
 block_id UNINDEXED, source_id UNINDEXED, text, tokenize='unicode61'
);
CREATE TABLE IF NOT EXISTS runs (
 id TEXT PRIMARY KEY, case_id TEXT NOT NULL, created_at TEXT NOT NULL,
 mode TEXT NOT NULL, status TEXT NOT NULL, report_path TEXT NOT NULL,
 metadata TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS audit_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL,
 event TEXT NOT NULL, target TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS api_calls (
 id TEXT PRIMARY KEY, run_id TEXT NOT NULL, created_at TEXT NOT NULL,
 state TEXT NOT NULL, reserved_usd REAL NOT NULL,
 actual_usd REAL, usage TEXT, request_id TEXT, error_code TEXT
);
CREATE TABLE IF NOT EXISTS llm_budget_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), limit_nano INTEGER, per_call_nano INTEGER,
 max_output_tokens INTEGER, paused INTEGER NOT NULL DEFAULT 0,
 safety_hold INTEGER NOT NULL DEFAULT 0, hold_reason TEXT,
 revision INTEGER NOT NULL DEFAULT 0, updated_at TEXT, updated_by TEXT, change_reason TEXT
);
INSERT OR IGNORE INTO llm_budget_settings(id) VALUES(1);
CREATE TABLE IF NOT EXISTS llm_call_usage (
 call_id TEXT PRIMARY KEY REFERENCES api_calls(id), model TEXT NOT NULL,
 stage TEXT NOT NULL, attempt INTEGER NOT NULL, count_basis TEXT NOT NULL,
 input_estimate INTEGER, input_ceiling INTEGER, output_ceiling INTEGER,
 input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
 cache_write_5m_tokens INTEGER, cache_write_1h_tokens INTEGER,
 cache_write_unknown_tokens INTEGER,
 reserved_nano INTEGER NOT NULL, actual_nano INTEGER, rates TEXT NOT NULL,
 settings_revision INTEGER NOT NULL, limit_nano INTEGER NOT NULL,
 dispatched_at TEXT, settled_at TEXT, accounting_issue TEXT
);
CREATE INDEX IF NOT EXISTS api_calls_run ON api_calls(run_id);
CREATE TABLE IF NOT EXISTS llm_call_resolutions (
 call_id TEXT PRIMARY KEY REFERENCES api_calls(id), resolved_at TEXT NOT NULL,
 resolved_by TEXT NOT NULL, evidence TEXT NOT NULL, reason TEXT NOT NULL,
 previous_state TEXT NOT NULL, previous_reserved_nano INTEGER NOT NULL, resolved_nano INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS report_feedback (
 id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id), case_id TEXT NOT NULL,
 created_at TEXT NOT NULL, reviewer TEXT NOT NULL, claim_key TEXT,
 original_text TEXT NOT NULL, proposed_text TEXT NOT NULL,
 reason TEXT NOT NULL, assessment TEXT NOT NULL
);
-- B-3: an operator-confirmed allowance to open one evaluation case's input PDF to v2 runs only.
-- No foreign keys: inventory() rewrites cases with INSERT OR REPLACE.
CREATE TABLE IF NOT EXISTS eval_input_grants (
 id TEXT PRIMARY KEY, case_id TEXT NOT NULL, source_id TEXT NOT NULL, sha256 TEXT NOT NULL,
 available_at TEXT NOT NULL, granted_by TEXT NOT NULL, confirmation TEXT NOT NULL,
 created_at TEXT NOT NULL, revoked_at TEXT, revoked_by TEXT, revoke_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS eval_input_grants_active ON eval_input_grants(case_id) WHERE revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS llm_provider_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), provider TEXT, revision INTEGER NOT NULL DEFAULT 0,
 updated_at TEXT, updated_by TEXT, change_reason TEXT
);
INSERT OR IGNORE INTO llm_provider_settings(id) VALUES(1);
CREATE TABLE IF NOT EXISTS report_cases (
 id TEXT PRIMARY KEY, ordinal INTEGER NOT NULL, market TEXT NOT NULL, period TEXT NOT NULL,
 split TEXT NOT NULL CHECK(split IN ('TRAIN','VALID')), purpose TEXT NOT NULL, kind TEXT NOT NULL,
 hwp_id TEXT NOT NULL, pdf_id TEXT, prev_pdf_id TEXT, input_quality TEXT NOT NULL, note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS new_cases (
 id TEXT PRIMARY KEY, market TEXT NOT NULL, period TEXT NOT NULL, pdf_id TEXT NOT NULL, prev_pdf_id TEXT
);
CREATE TABLE IF NOT EXISTS validation_open (
 id TEXT PRIMARY KEY, opened_at TEXT NOT NULL, opened_by TEXT NOT NULL, freeze_id TEXT NOT NULL,
 main_runs_done INTEGER NOT NULL, last_run_finished_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gold_reports (
 case_id TEXT PRIMARY KEY, source_id TEXT NOT NULL, structurer_version TEXT NOT NULL,
 source_text_hash TEXT NOT NULL, created_at TEXT NOT NULL, path TEXT NOT NULL,
 summary TEXT NOT NULL, checks TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gold_reviews (
 id TEXT PRIMARY KEY, case_id TEXT NOT NULL, created_at TEXT NOT NULL, reviewer TEXT NOT NULL,
 method TEXT NOT NULL, structurer_version TEXT NOT NULL, findings TEXT NOT NULL, human_confirmed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS writer_runs (
 id TEXT PRIMARY KEY, case_id TEXT NOT NULL, created_at TEXT NOT NULL, finished_at TEXT,
 status TEXT NOT NULL, provider TEXT NOT NULL, writer_version TEXT NOT NULL,
 path TEXT NOT NULL, metadata TEXT NOT NULL DEFAULT '{}', error TEXT
);
CREATE INDEX IF NOT EXISTS writer_runs_case ON writer_runs(case_id);
CREATE TABLE IF NOT EXISTS task_timings (
 run_id TEXT NOT NULL REFERENCES runs(id), case_id TEXT NOT NULL, trial_id TEXT NOT NULL,
 method TEXT NOT NULL, stage TEXT NOT NULL, seconds REAL NOT NULL,
 reviewer TEXT NOT NULL, updated_at TEXT NOT NULL, additional_work TEXT NOT NULL,
 benefits TEXT NOT NULL, burden TEXT NOT NULL,
 PRIMARY KEY(run_id,trial_id,method,stage)
);
"""


class Store:
    def __init__(self, root: Path = ROOT, state: Path | None = None):
        self.root = root.resolve()
        self.state = (state or Path(os.environ.get("KHMP_STATE_DIR", self.root / ".pilot"))).resolve()
        if self.state == self.root or self.state.is_relative_to(self.root / "data"):
            raise PilotError("작업 저장소는 원본 data 폴더와 분리해야 합니다.", "unsafe_state_path")
        self.state.mkdir(parents=True, exist_ok=True)
        self.db_path = self.state / "pilot.sqlite3"
        with self.connect() as conn:
            conn.executescript(SCHEMA)

    @contextlib.contextmanager
    def connect(self):
        conn = sqlite3.connect(self.db_path, timeout=30)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA journal_mode=WAL")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def rows(self, sql: str, args=()) -> list[dict]:
        with self.connect() as conn:
            return [dict(row) for row in conn.execute(sql, args)]

    def event(self, event: str, target: str, payload: dict, conn=None):
        args = (now(), event, target, json_text(payload))
        if conn is not None:
            conn.execute("INSERT INTO audit_events(created_at,event,target,payload) VALUES (?,?,?,?)", args)
        else:
            with self.connect() as conn:
                conn.execute("INSERT INTO audit_events(created_at,event,target,payload) VALUES (?,?,?,?)", args)

    def source_path(self, doc: dict, check_hash: bool = True) -> Path:
        path = (self.root / doc["path"]).resolve()
        if not path.is_relative_to(self.root / "data") or not path.is_file():
            raise PilotError("등록된 원문 파일을 찾을 수 없습니다.", "source_missing", 409)
        if check_hash and file_digest(path) != doc["sha256"]:
            raise PilotError(
                "원본이 등록 후 변경되었습니다. 재등록·재추출 전에는 사용할 수 없습니다.", "source_changed", 409
            )
        return path

    def document(self, source_id: str, require_allowed=True, eval_case: str | None = None) -> dict:
        """eval_case opens only that case's granted input PDF; callers outside v2 runs never pass it."""
        rows = self.rows("SELECT * FROM documents WHERE id=?", (source_id,))
        if not rows:
            raise PilotError("자료를 찾을 수 없습니다.", "not_found", 404)
        doc = rows[0]
        if require_allowed and doc["role"] not in ALLOWED_ROLES and not self._granted(doc, eval_case):
            if doc["role"] in LOCKED_ROLES:
                raise PilotError(
                    "검증 쪽 사람 보고서는 기준 고정 후 채점기만 엽니다. 다른 경로에서는 제공하지 않습니다.",
                    "valid_reference_locked",
                    403,
                )
            raise PilotError("평가용·범위 밖 자료 본문은 개발 흐름에 제공하지 않습니다.", "source_excluded", 403)
        doc["warnings"] = json.loads(doc["warnings"])
        return doc

    def case(self, case_id: str, eval_access=False) -> dict:
        """eval_access lets a v2 run open an evaluation case only while its input grant is active."""
        rows = self.rows("SELECT * FROM cases WHERE id=?", (case_id,))
        if not rows:
            raise PilotError("사례를 찾을 수 없습니다.", "not_found", 404)
        if rows[0]["split"] != "DEV" and not (eval_access and self.eval_grant(case_id)):
            raise PilotError("이번 단계에서는 개발 사례만 실행합니다.", "evaluation_case_blocked", 403)
        return rows[0]

    def eval_grant(self, case_id: str | None = None, grant_id: str | None = None) -> dict | None:
        """The active evaluation-input grant for a case (or by id), or None."""
        column, value = ("id", grant_id) if grant_id else ("case_id", case_id)
        rows = self.rows(f"SELECT * FROM eval_input_grants WHERE {column}=? AND revoked_at IS NULL", (value,))
        return rows[0] if rows else None

    def validation_opened(self) -> dict | None:
        rows = self.rows("SELECT * FROM validation_open ORDER BY opened_at LIMIT 1")
        return rows[0] if rows else None

    def _granted(self, doc: dict, eval_case: str | None) -> bool:
        if eval_case == SCORING_ACCESS:
            # 검증 보고서: 주 조건 검증 작성이 끝나 열람 기록이 있을 때만(3-3).
            return doc["role"] == "valid_reference" and self.validation_opened() is not None
        # Only the evaluation input PDF. Evaluation HWP (eval_reference) stays evaluator-only.
        if not eval_case or doc["role"] != "eval_input" or doc["format"] != "pdf":
            return False
        grant = self.eval_grant(eval_case)
        return bool(grant and grant["source_id"] == doc["id"] and grant["sha256"] == doc["sha256"])

    def grant_eval_input(self, case_id: str, available_at: str, granted_by: str, confirmation: str) -> dict:
        """Record that an operator confirmed one evaluation case's input PDF and its availability date."""
        rows = self.rows("SELECT * FROM cases WHERE id=?", (case_id,))
        if not rows:
            raise PilotError("사례를 찾을 수 없습니다.", "not_found", 404)
        case = rows[0]
        if case["split"] == "DEV":
            raise PilotError("개발 사례는 허용 기록 없이 실행합니다.", "not_evaluation_case")
        doc = self.document(case["pdf_id"], require_allowed=False)
        if doc["role"] != "eval_input" or doc["format"] != "pdf":
            raise PilotError("평가 입력 PDF만 허용할 수 있습니다.", "eval_input_not_pdf", 403)
        self.source_path(doc)
        available_at = valid_date(available_at)
        granted_by, confirmation = (granted_by or "").strip(), (confirmation or "").strip()
        if not granted_by or len(confirmation) < 10 or len(granted_by) > 100 or len(confirmation) > 2000:
            raise PilotError("확인자와 확인 근거(10자 이상)를 입력하세요.", "review_required")
        grant = {
            "id": "egr-" + os.urandom(8).hex(),
            "case_id": case_id,
            "source_id": doc["id"],
            "sha256": doc["sha256"],
            "available_at": available_at,
            "granted_by": granted_by,
            "confirmation": confirmation,
            "created_at": now(),
        }
        with self.connect() as conn:
            if conn.execute(
                "SELECT 1 FROM eval_input_grants WHERE case_id=? AND revoked_at IS NULL", (case_id,)
            ).fetchone():
                raise PilotError(
                    "이미 유효한 허용 기록이 있습니다. 바꾸려면 먼저 취소하세요.", "eval_grant_exists", 409
                )
            conn.execute(
                "INSERT INTO eval_input_grants(id,case_id,source_id,sha256,available_at,granted_by,confirmation,created_at) VALUES(?,?,?,?,?,?,?,?)",
                tuple(grant.values()),
            )
            # The availability check is part of the grant; verify_date stays closed to evaluation sources.
            conn.execute(
                "UPDATE documents SET available_at=?,date_status='verified',date_note=?,date_reviewer=? WHERE id=?",
                (available_at, confirmation, granted_by, doc["id"]),
            )
            self.event("eval_input_granted", case_id, grant, conn)
        return grant

    def revoke_eval_input(self, case_id: str, revoked_by: str, reason: str) -> dict:
        revoked_by, reason = (revoked_by or "").strip(), (reason or "").strip()
        if not revoked_by or len(reason) < 5:
            raise PilotError("취소자와 사유(5자 이상)를 입력하세요.", "review_required")
        grant = self.eval_grant(case_id)
        if not grant:
            raise PilotError("유효한 허용 기록이 없습니다.", "eval_grant_missing", 404)
        with self.connect() as conn:
            conn.execute(
                "UPDATE eval_input_grants SET revoked_at=?,revoked_by=?,revoke_reason=? WHERE id=?",
                (now(), revoked_by, reason, grant["id"]),
            )
            self.event(
                "eval_input_revoked", case_id, {"grant_id": grant["id"], "by": revoked_by, "reason": reason}, conn
            )
        return {**grant, "revoked_by": revoked_by, "revoke_reason": reason}

    def block(self, block_id: str, eval_case: str | None = None) -> dict:
        rows = self.rows("SELECT * FROM blocks WHERE id=?", (block_id,))
        if not rows:
            raise PilotError("근거 블록을 찾을 수 없습니다.", "unknown_citation", 404)
        block = rows[0]
        doc = self.document(block["source_id"], eval_case=eval_case)
        self.source_path(doc)
        if digest(block["text"]) != block["text_hash"]:
            raise PilotError("추출 근거의 해시가 일치하지 않습니다.", "evidence_changed", 409)
        for key in ["quality_flags", "bbox", "table_json"]:
            block[key] = json.loads(block[key]) if block[key] else None
        block["document"] = doc
        return block

    def inventory(self) -> dict:
        """Register all originals (hash-checked) and the 46-case split from CASES_FILE.

        A PDF can serve several cases (CMO 2019-05 for 19Q2 and 19Q3; EMO 2021-Q1 is a training input and
        the previous issue of validation case 21Q2). The training role wins: a training input never
        becomes harder to read because a later case also uses it.
        """
        evidence = self.root / PLAN / "evidence"
        with (evidence / "source-manifest.csv").open(encoding="utf-8") as f:
            sources = list(csv.DictReader(f))
        with (self.root / CASES_FILE).open(encoding="utf-8") as f:
            cases = list(csv.DictReader(f))
        by_path = {unicodedata.normalize("NFC", row["relative_path"]): row["source_id"] for row in sources}

        def sid(path):
            if not path:
                return None
            key = unicodedata.normalize("NFC", path)
            if key not in by_path:
                raise PilotError(f"사례 파일이 원문 목록에 없습니다: {path}", "case_source_missing", 409)
            return by_path[key]

        roles, markets, periods = {}, {}, {}
        rank = {"train_input": 0, "train_reference": 0, "valid_input": 1, "valid_reference": 1}
        for case in cases:
            split = case["split"].lower()
            for key, kind in [("input_pdf_path", "input"), ("prev_pdf_path", "input"), ("hwp_path", "reference")]:
                source = sid(case[key])
                if not source:
                    continue
                role = f"{split}_{kind}"
                if source not in roles or rank[role] < rank[roles[source]]:
                    roles[source] = role
                if key != "prev_pdf_path" and case["kind"] == "report":
                    markets[source], periods[source] = case["market"], case["period"]
        by_title = {unicodedata.normalize("NFC", r["normalized_name"]): r["source_id"] for r in sources}
        new_rows = []
        for new_id, market, period, pdf, prev in NEW_CASES:
            if pdf in by_title:
                roles.setdefault(by_title[pdf], "new_input")
                if prev in by_title:
                    roles.setdefault(by_title[prev], "new_input")
                markets.setdefault(by_title[pdf], market)
                new_rows.append((new_id, market, period, by_title[pdf], by_title.get(prev)))
        # Verify all files before any mutation. Never silently accept changed originals.
        for row in sources:
            path = (self.root / row["relative_path"]).resolve()
            if not path.is_relative_to(self.root / "data") or file_digest(path) != row["sha256"]:
                raise PilotError(f"원본 해시 불일치: {row['source_id']}", "source_changed", 409)
        with self.connect() as conn:
            for row in sources:
                source, title = row["source_id"], unicodedata.normalize("NFC", row["normalized_name"])
                market = markets.get(source) or next(
                    (m for tag, m in [("UMO", "정광"), ("CMO", "변환"), ("EMO", "농축")] if title.startswith(tag)),
                    "미분류",
                )
                conn.execute(
                    """INSERT INTO documents(id,path,title,format,sha256,bytes,page_count,market,period,role)
                    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
                    role=excluded.role,market=excluded.market,period=excluded.period""",
                    (
                        source,
                        row["relative_path"],
                        title,
                        row["format"],
                        row["sha256"],
                        int(row["bytes"]),
                        int(row["pages"]) if row["pages"] else None,
                        market,
                        periods.get(source),
                        roles.get(source, "out_of_scope"),
                    ),
                )
            for new_id, market, period, pdf_id, prev_id in new_rows:
                conn.execute(
                    "INSERT OR REPLACE INTO new_cases VALUES(?,?,?,?,?)", (new_id, market, period, pdf_id, prev_id)
                )
            conn.execute("DELETE FROM report_cases")
            for ordinal, case in enumerate(cases, 1):
                conn.execute(
                    "INSERT INTO report_cases VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                    (
                        case["case_id"],
                        ordinal,
                        case["market"],
                        case["period"],
                        case["split"],
                        case["purpose"],
                        case["kind"],
                        sid(case["hwp_path"]),
                        sid(case["input_pdf_path"]),
                        sid(case["prev_pdf_path"]),
                        case["input_quality"],
                        case["note"],
                    ),
                )
            self.event("inventory_verified", "all", {"documents": len(sources), "cases": len(cases)}, conn)
        return {"documents": len(sources), "cases": len(cases), "hashes_verified": len(sources)}

    def report_case(self, case_id: str) -> dict:
        rows = self.rows("SELECT * FROM report_cases WHERE id=?", (case_id,))
        if not rows:
            new = self.rows("SELECT * FROM new_cases WHERE id=?", (case_id,))
            if new:
                return {**new[0], "ordinal": 999, "split": "NEW", "purpose": "new", "kind": "report",
                        "hwp_id": None, "input_quality": "full", "note": "신규 작성 시연(짝 보고서 없음)"}  # fmt: skip
            raise PilotError("사례를 찾을 수 없습니다.", "not_found", 404)
        return rows[0]

    def report_cases(self) -> list[dict]:
        return self.rows("SELECT * FROM report_cases ORDER BY ordinal")

    def scoring_reference(self, case_id: str) -> dict:
        """The human report a scorer may compare against. A validation report opens only after every main-condition
        validation write under the freeze has finished and the opening was recorded (validation_open)."""
        case = self.report_case(case_id)
        if case["split"] == "VALID" and self.validation_opened():
            return self.document(case["hwp_id"], eval_case=SCORING_ACCESS)
        if case["split"] != "TRAIN":
            self.event("valid_reference_refused", case_id, {"reason": "not_frozen"})
            raise PilotError(
                "검증 쪽 사람 보고서는 지침서 기준 고정과 검증 작성이 끝난 뒤에만 채점기가 엽니다.",
                "valid_reference_locked",
                403,
            )
        return self.document(case["hwp_id"])

    def verify_date(self, source_id: str, available_at: str, reviewer: str, note: str) -> dict:
        self.document(source_id)
        available_at = valid_date(available_at)
        if not reviewer.strip() or len(note.strip()) < 10:
            raise PilotError("검토자와 이용가능일 확인 근거(10자 이상)를 입력하세요.", "review_required")
        with self.connect() as conn:
            conn.execute(
                "UPDATE documents SET available_at=?,date_status='verified',date_note=?,date_reviewer=? WHERE id=?",
                (available_at, note.strip(), reviewer.strip(), source_id),
            )
            self.event(
                "availability_reviewed",
                source_id,
                {"available_at": available_at, "reviewer": reviewer, "note": note},
                conn,
            )
        return self.document(source_id)

    def review_block(self, block_id: str, verdict: str, reviewer: str, note: str) -> dict:
        self.block(block_id)
        if verdict not in {"matched", "issue", "unverified"} or not reviewer.strip() or not note.strip():
            raise PilotError("검토 결과·검토자·메모를 모두 입력하세요.", "review_required")
        with self.connect() as conn:
            conn.execute("UPDATE blocks SET review_status=? WHERE id=?", (verdict, block_id))
            self.event("evidence_review", block_id, {"verdict": verdict, "reviewer": reviewer, "note": note}, conn)
        return self.block(block_id)

    def stats(self) -> dict:
        return {
            "documents": self.rows("SELECT count(*) AS n FROM documents")[0]["n"],
            "extracted": self.rows("SELECT count(*) AS n FROM documents WHERE status='ready'")[0]["n"],
            "blocks": self.rows("SELECT count(*) AS n FROM blocks")[0]["n"],
            "tables": self.rows("SELECT count(*) AS n FROM blocks WHERE kind='table_candidate'")[0]["n"],
            "unverified_dates": self.rows(
                "SELECT count(*) AS n FROM documents WHERE status='ready' AND date_status!='verified'"
            )[0]["n"],
            "role_counts": self.rows("SELECT role,count(*) AS count FROM documents GROUP BY role"),
            "runs": self.rows("SELECT count(*) AS n FROM runs")[0]["n"],
            "duplicate_text_groups": self.rows(
                "SELECT text_hash,count(*) AS count,group_concat(id) AS source_ids FROM documents WHERE text_hash IS NOT NULL GROUP BY text_hash HAVING count(*)>1"
            ),
        }
