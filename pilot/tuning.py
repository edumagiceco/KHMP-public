"""조정 반복 기록 (2-3): 조정용 5건을 작성·채점하고 반복마다 지침서·프롬프트 버전과 점수를 남긴다."""

from __future__ import annotations

import json
import os
from decimal import Decimal

from . import agent, gold, playbook, scoring
from .store import PilotError, Store, json_text, now, write_json

SCHEMA = """
CREATE TABLE IF NOT EXISTS tuning_iterations (
 id TEXT PRIMARY KEY, number INTEGER NOT NULL, created_at TEXT NOT NULL, finished_at TEXT,
 note TEXT NOT NULL, agent_version TEXT NOT NULL, prompt_version TEXT NOT NULL,
 playbooks TEXT NOT NULL, results TEXT NOT NULL DEFAULT '[]', cost_usd REAL NOT NULL DEFAULT 0
);
"""
TUNE_CASES = ['ENR-20Q4', 'ENR-21Q1', 'URA-20Q3', 'URA-21Q1', 'CNV-20Q4']


def ensure(store: Store) -> None:
    with store.connect() as conn:
        conn.executescript(SCHEMA)


def summary(result: dict) -> dict:
    manager = result['manager'][0] if result['manager'] else None
    return {
        'coverage': result['coverage']['rate'],
        'numbers': result['numbers']['rate'],
        'numbers_matched': result['numbers']['matched'],
        'numbers_expected': result['numbers']['expected'],
        'sentence_numbers': f"{result['numbers']['sentences']['matched']}/{result['numbers']['sentences']['expected']}",
        'table_numbers': f"{result['numbers']['tables']['matched']}/{result['numbers']['tables']['expected']}",
        'forecast_uxc': result['forecast_uxc']['rate'],
        'forecast_uxc_own': result['forecast_uxc'].get('own_rows', {}).get('rate'),
        'forecast_missing_rows': result['forecast_uxc'].get('missing_rows', []),
        'manager_mae': manager['mean_abs_error'] if manager else None,
        'manager_direction': f"{manager['direction_agree']}/{manager['direction_total']}" if manager else None,
        'unsupported': result['unsupported_numbers']['count'] if result['unsupported_numbers'] else None,
    }


def run_iteration(
    store: Store, note: str, cases: list[str] | None = None, provider: str | None = None, progress=None
) -> dict:
    ensure(store)
    cases = cases or TUNE_CASES
    for case_id in cases:
        case = store.report_case(case_id)
        if case['split'] != 'TRAIN':
            raise PilotError('조정은 학습 사례로만 합니다.', 'tuning_needs_train_case', 403)
    markets = sorted({store.report_case(c)['market'] for c in cases})
    books = {m: playbook.latest(store, m)['record']['id'] for m in markets}
    number = (store.rows('SELECT max(number) AS n FROM tuning_iterations')[0]['n'] or 0) + 1
    iteration_id = 'tune-' + os.urandom(6).hex()
    with store.connect() as conn:
        conn.execute(
            'INSERT INTO tuning_iterations(id,number,created_at,note,agent_version,prompt_version,playbooks) VALUES(?,?,?,?,?,?,?)',
            (iteration_id, number, now(), note, agent.AGENT_VERSION, agent.PROMPT_VERSION, json_text(books)),
        )
    results, cost = [], Decimal(0)
    for case_id in cases:
        entry = {'case_id': case_id, 'purpose': store.report_case(case_id)['purpose']}
        try:
            started = agent.start(store, case_id, provider)
            report = agent.run(store, started['run_id'])
            row = store.rows('SELECT metadata,path FROM writer_runs WHERE id=?', (started['run_id'],))[0]
            meta = json.loads(row['metadata'])
            result = scoring.score(gold.load(store, case_id), report)
            write_json(store.state / row['path'] / 'score.json', result)
            entry.update({'run_id': started['run_id'], 'status': 'done', 'cost_usd': meta.get('cost_usd'),
                          'seconds': meta.get('seconds'), **summary(result),
                          'first_pass_unsupported': meta.get('first_pass_unsupported')})  # fmt: skip
            cost += Decimal(str(meta.get('cost_usd') or 0))
        except PilotError as exc:
            entry.update({'status': 'failed', 'code': exc.code, 'error': str(exc)})
        results.append(entry)
        if progress:
            progress(entry)
        with store.connect() as conn:
            conn.execute(
                'UPDATE tuning_iterations SET results=?,cost_usd=? WHERE id=?',
                (json_text(results), float(cost), iteration_id),
            )
    with store.connect() as conn:
        conn.execute('UPDATE tuning_iterations SET finished_at=? WHERE id=?', (now(), iteration_id))
        store.event('tuning_iteration', iteration_id, {'number': number, 'cost_usd': float(cost)}, conn)
    return iterations(store, iteration_id)[0]


def iterations(store: Store, iteration_id: str | None = None) -> list[dict]:
    ensure(store)
    rows = store.rows(
        'SELECT * FROM tuning_iterations' + (' WHERE id=?' if iteration_id else '') + ' ORDER BY number',
        (iteration_id,) if iteration_id else (),
    )
    for row in rows:
        row['playbooks'] = json.loads(row['playbooks'])
        row['results'] = json.loads(row['results'])
    return rows
