"""기준 고정 기록 (plan 3-1, 2026-11-15 사용자 결정: 기준 고정).

지침서 버전, 프롬프트·Agent·작성기 버전, 채점기·구조화기·표 추출기 버전, 모델·출력 상한, 작성 코드 해시를 하나로 묶는다.
검증 실행은 이 묶음과 지금 코드·지침서가 같을 때만 열 수 있다(verify). 지침서를 고치거나 코드를 바꾸면 묶음이 깨지고,
그 뒤의 결과는 이 기준 고정 기록의 검증 결과로 보고하지 않는다.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from . import agent, gold, playbook, scoring, sourcemap, tables, writer
from .llm import Config
from .store import PilotError, Store, digest, file_digest, json_text, now  # noqa: F401

SCHEMA = """
CREATE TABLE IF NOT EXISTS freeze_records (
 id TEXT PRIMARY KEY, created_at TEXT NOT NULL, created_by TEXT NOT NULL, note TEXT NOT NULL,
 bundle TEXT NOT NULL, bundle_hash TEXT NOT NULL, backup_path TEXT, active INTEGER NOT NULL DEFAULT 1
);
"""
CODE = Path(__file__).resolve().parent


def ensure(store: Store) -> None:
    with store.connect() as conn:
        conn.executescript(SCHEMA)


# 검증 실행 때 반드시 같아야 하는 작성 경로 코드.
WRITER_CODE = ['agent.py', 'writer.py', 'modelcall.py', 'llm.py', 'tables.py', 'numbers.py', 'playbook.py',
               'sourcemap.py', 'ingest.py', 'hwp_linux.py', 'local_llm.py', 'terra.py']  # fmt: skip
# 기록만 하는 채점·구조화 코드: plan 3-3에 따라 검증 쪽 구조화가 깨지면 구조화기만 고칠 수 있다(수정 기록).
SCORER_CODE = ['gold.py', 'scoring.py', 'image_tables.py', 'hwp_images.py']


def code_hash(names: list[str]) -> dict:
    files = {name: file_digest(CODE / name) for name in names}
    return {'files': files, 'sha256': digest(json_text(files))}


def local_config() -> dict:
    from . import local_llm

    return local_llm.LocalConfig.environment().public()


def bundle(store: Store) -> dict:
    books = {}
    for market in ['농축', '정광', '변환']:
        book = playbook.latest(store, market)
        books[market] = {
            'id': book['record']['id'],
            'markdown_hash': book['record']['markdown_hash'],
            'materials': book['materials'],
        }
    config = Config.environment()
    with store.connect() as conn:
        from . import usage

        policy = usage.policy(conn, config)
    code = code_hash(WRITER_CODE)
    scorer_code = code_hash(SCORER_CODE)
    return {
        'playbooks': books,
        'agent_version': agent.AGENT_VERSION,
        'prompt_version': agent.PROMPT_VERSION,
        'writer_version': writer.WRITER_VERSION,
        'scorer_version': scoring.SCORER_VERSION,
        'structurer_version': gold.STRUCTURER_VERSION,
        'tables_version': tables.TABLES_VERSION,
        'sourcemap_version': sourcemap.MAP_VERSION,
        'model': config.model,
        'local_llm': {k: v for k, v in local_config().items() if k in {'model', 'host', 'reasoning_effort'}},
        'max_output_tokens': policy['effective_max_output_tokens'],
        'prompt_cache': config.prompt_cache,
        'code_sha256': code['sha256'],
        'code_files': code['files'],
        'scorer_code_sha256': scorer_code['sha256'],
        'scorer_code_files': scorer_code['files'],
    }


def create(store: Store, created_by: str, note: str, backup_path: str | None = None) -> dict:
    ensure(store)
    created_by, note = (created_by or '').strip(), (note or '').strip()
    if not created_by or len(note) < 5:
        raise PilotError('기준 고정자와 기준 고정 사유(5자 이상)를 입력하세요.', 'invalid_freeze')
    if store.rows("SELECT 1 FROM writer_runs WHERE status='running'"):
        raise PilotError('진행 중인 작성이 있어 기준을 고정하지 않았습니다.', 'writer_running', 409)
    value = bundle(store)
    record_id = 'frz-' + os.urandom(6).hex()
    with store.connect() as conn:
        conn.execute('UPDATE freeze_records SET active=0 WHERE active=1')
        conn.execute(
            'INSERT INTO freeze_records VALUES(?,?,?,?,?,?,?,1)',
            (record_id, now(), created_by, note, json_text(value), digest(json_text(value)), backup_path),
        )
        store.event(
            'frozen',
            record_id,
            {'bundle_hash': digest(json_text(value)), 'backup': backup_path, 'by': created_by},
            conn,
        )
    return active(store)


def active(store: Store) -> dict | None:
    ensure(store)
    rows = store.rows('SELECT * FROM freeze_records WHERE active=1 ORDER BY created_at DESC LIMIT 1')
    if not rows:
        return None
    row = rows[0]
    row['bundle'] = json.loads(row['bundle'])
    return row


def verify(store: Store) -> dict:
    """Differences between the active freeze and the current code/playbooks. Empty 'differences' = intact."""
    record = active(store)
    if not record:
        return {'frozen': False, 'differences': ['기준 고정 기록 없음']}
    now_bundle = bundle(store)
    frozen = record['bundle']
    diffs = []
    scorer_changes = []
    for key in [k for k in frozen if k not in {'code_files', 'scorer_code_files', 'playbooks', 'scorer_code_sha256'}]:
        if frozen[key] != now_bundle.get(key):
            target = scorer_changes if key in {'scorer_version', 'structurer_version'} else diffs
            target.append(f'{key}: {frozen[key]} → {now_bundle.get(key)}')
    scorer_changes += [
        f'채점·구조화 코드 변경: {f}'
        for f, h in frozen['scorer_code_files'].items()
        if now_bundle['scorer_code_files'].get(f) != h
    ]
    for market, book in frozen['playbooks'].items():
        if (
            now_bundle['playbooks'][market]['id'] != book['id']
            or now_bundle['playbooks'][market]['markdown_hash'] != book['markdown_hash']
        ):
            diffs.append(f"지침서 {market}: {book['id']} → {now_bundle['playbooks'][market]['id']}")
    changed = [f for f, h in frozen['code_files'].items() if now_bundle['code_files'].get(f) != h]
    if changed:
        diffs.append(f'작성 경로 코드 변경: {", ".join(changed)}')
    return {'frozen': True, 'id': record['id'], 'created_at': record['created_at'], 'created_by': record['created_by'],
            'note': record['note'], 'bundle_hash': record['bundle_hash'], 'differences': diffs,
            'scorer_changes': scorer_changes,
            'playbooks': {m: b['id'] for m, b in frozen['playbooks'].items()},
            'versions': {k: frozen[k] for k in ['agent_version', 'prompt_version', 'scorer_version', 'structurer_version', 'model']}}  # fmt: skip
