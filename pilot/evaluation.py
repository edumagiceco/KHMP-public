"""전문가 평가 (plan 3-4): 같은 분기의 사람 보고서와 Agent 보고서를 작성자 표시 없이 좌우 무작위로 보여 주고
항목별로 '그대로 사용 / 수정 후 사용 / 사용 불가', 예상 수정 시간, 의견을 받는다. 저장한 뒤에만 어느 쪽이 Agent였는지 공개한다.

작성자가 드러나지 않도록 두 보고서를 같은 형식으로 바꿔 보여 준다: 표준 항목 이름, 소제목, 문장, 그리고 전망표는
UxC 행과 담당자 전망 행만(사람 보고서에만 있는 ERI·가중평균·차이 행은 뺀다). 업무계획(C)은 둘 다 뺀다.
검증 사례는 검증 보고서가 열린 뒤에만, 학습 사례는 언제든(연습용) 평가할 수 있다.
"""

from __future__ import annotations

import json
import os
import random
from collections import defaultdict

from . import gold, writer
from .store import PilotError, Store, json_text, now

SCHEMA = """
CREATE TABLE IF NOT EXISTS expert_reviews (
 id TEXT PRIMARY KEY, case_id TEXT NOT NULL, run_id TEXT NOT NULL, reviewer TEXT NOT NULL, created_at TEXT NOT NULL,
 layout TEXT NOT NULL, ratings TEXT, comment TEXT, saved_at TEXT
);
"""
ITEMS = [('market', '시장 동향'), ('supply_demand', '수요·공급 전망'), ('price_outlook', '가격 전망표'),
         ('judgment', '담당자 전망 판단근거'), ('implications', '시사점')]  # fmt: skip
VERDICTS = {'use': '그대로 사용', 'edit': '수정 후 사용', 'reject': '사용 불가'}


def ensure(store: Store) -> None:
    with store.connect() as conn:
        conn.executescript(SCHEMA)


def neutral(report: dict) -> dict:
    sections = []
    for key, name in ITEMS:
        section = next((s for s in report['sections'] if s['key'] == key), None)
        lines = []
        if section:
            for x in section['sentences']:
                lines.append((f"({x['subheading']}) " if x.get('subheading') else '') + x['text'])
            # 데이터 표는 양쪽 모두 제목 없이 '[표] 행 이름: 연도 값' 꼴로 보여 준다(작성자 단서를 남기지 않게).
            for table in section.get('data_tables', []):
                for r in table['rows']:
                    values = ', '.join(f"’{y[2:]} {v}" for y, v in r['values'].items())
                    lines.append(f"[표] {r['label'].split('(')[0].strip()}: {values}")
            for table in report.get('tables', []):
                if table.get('section') == key and table.get('kind') == 'data' and table.get('parsed'):
                    for r in table['parsed']['rows']:
                        if r.get('values'):
                            values = ', '.join(f"’{y[2:]} {v}" for y, v in r['values'].items())
                            lines.append(f"[표] {r['label']}: {values}")
        sections.append({'key': key, 'name': name, 'lines': lines})
    forecast = report.get('forecast') or {'years': [], 'rows': []}
    rows = [
        {'label': r['source'] + (f" ({r['group']})" if r.get('group') else ''), 'values': r['values']}
        for r in forecast['rows'] if (r['source'].startswith('UxC') or r['source'] == '담당자 전망') and r['values']
    ]  # fmt: skip
    return {'sections': sections, 'forecast': {'years': forecast['years'], 'unit': forecast.get('unit'), 'rows': rows}}


def run_for(store: Store, case_id: str) -> str:
    case = store.report_case(case_id)
    if case['split'] == 'VALID':
        rows = store.rows(
            "SELECT run_id FROM validation_runs WHERE case_id=? AND condition='main' AND status='done' ORDER BY finished_at DESC LIMIT 1",
            (case_id,),
        )
    else:
        rows = store.rows(
            "SELECT id AS run_id FROM writer_runs WHERE case_id=? AND status='done' AND writer_version LIKE 'agent-%' ORDER BY created_at DESC LIMIT 1",
            (case_id,),
        )
    if not rows:
        raise PilotError('평가할 Agent 작성본이 없습니다.', 'no_agent_report', 404)
    return rows[0]['run_id']


def cases(store: Store) -> list[dict]:
    ensure(store)
    out = []
    opened = store.validation_opened() is not None
    for c in store.report_cases():
        if c['kind'] != 'report' or c['split'] == 'TRAIN' and c['purpose'] != 'tune':
            continue
        if c['split'] == 'VALID' and not opened:
            continue
        try:
            run_id = run_for(store, c['id'])
        except PilotError:
            continue
        saved = store.rows(
            'SELECT count(*) AS n FROM expert_reviews WHERE case_id=? AND saved_at IS NOT NULL', (c['id'],)
        )[0]['n']
        out.append(
            {
                'case_id': c['id'],
                'market': c['market'],
                'period': c['period'],
                'split': c['split'],
                'run_id': run_id,
                'reviews': saved,
            }
        )
    return out


def open_session(store: Store, case_id: str, reviewer: str) -> dict:
    ensure(store)
    reviewer = (reviewer or '').strip()
    if not reviewer or len(reviewer) > 100:
        raise PilotError('평가자 이름을 입력하세요.', 'reviewer_required')
    run_id = run_for(store, case_id)
    human = gold.load(store, case_id)  # validation cases open only after the recorded opening
    agent_report = writer.load(store, run_id)['report']
    pending = store.rows(
        'SELECT * FROM expert_reviews WHERE case_id=? AND reviewer=? AND run_id=? AND saved_at IS NULL',
        (case_id, reviewer, run_id),
    )
    if pending:
        session = pending[0]
    else:
        session = {'id': 'rev-' + os.urandom(6).hex(), 'case_id': case_id, 'run_id': run_id, 'reviewer': reviewer,
                   'created_at': now(), 'layout': random.SystemRandom().choice(['agent_left', 'human_left'])}  # fmt: skip
        with store.connect() as conn:
            conn.execute(
                'INSERT INTO expert_reviews(id,case_id,run_id,reviewer,created_at,layout) VALUES(?,?,?,?,?,?)',
                tuple(session[k] for k in ['id', 'case_id', 'run_id', 'reviewer', 'created_at', 'layout']),
            )
    left, right = (agent_report, human) if session['layout'] == 'agent_left' else (human, agent_report)
    case = store.report_case(case_id)
    return {'session_id': session['id'], 'case_id': case_id, 'market': case['market'], 'period': case['period'],
            'A': neutral(left), 'B': neutral(right), 'items': ITEMS, 'verdicts': VERDICTS}  # fmt: skip


def save(store: Store, case_id: str, payload: dict) -> dict:
    ensure(store)
    rows = store.rows('SELECT * FROM expert_reviews WHERE id=? AND case_id=?', (payload.get('session_id'), case_id))
    if not rows:
        raise PilotError('평가 세션을 찾을 수 없습니다.', 'not_found', 404)
    session = rows[0]
    if session['saved_at']:
        raise PilotError('이미 저장한 평가입니다. 새 평가는 다시 여세요.', 'review_saved', 409)
    ratings = payload.get('ratings')
    if not isinstance(ratings, dict):
        raise PilotError('항목별 평가가 필요합니다.', 'invalid_ratings')
    clean = {}
    for side in ['A', 'B']:
        clean[side] = {}
        for key, _ in ITEMS:
            r = (ratings.get(side) or {}).get(key) or {}
            if r.get('verdict') not in VERDICTS:
                raise PilotError(f'{side} 보고서의 모든 항목에 판정을 고르세요.', 'invalid_ratings')
            minutes = r.get('minutes')
            if minutes not in (None, '') and (not isinstance(minutes, (int, float)) or not 0 <= minutes <= 600):
                raise PilotError('예상 수정 시간은 0~600분입니다.', 'invalid_ratings')
            clean[side][key] = {
                'verdict': r['verdict'],
                'minutes': minutes,
                'comment': str(r.get('comment') or '')[:1000],
            }
    agent_side = 'A' if session['layout'] == 'agent_left' else 'B'
    stored = {'agent': clean[agent_side], 'human': clean['B' if agent_side == 'A' else 'A']}
    with store.connect() as conn:
        conn.execute(
            'UPDATE expert_reviews SET ratings=?,comment=?,saved_at=? WHERE id=?',
            (json_text(stored), str(payload.get('comment') or '')[:2000], now(), session['id']),
        )
        store.event('expert_review_saved', case_id, {'session': session['id'], 'reviewer': session['reviewer']}, conn)
    return {'saved': True, 'agent_was': agent_side, 'human_was': 'B' if agent_side == 'A' else 'A'}


def summary(store: Store) -> dict:
    ensure(store)
    rows = store.rows('SELECT * FROM expert_reviews WHERE saved_at IS NOT NULL')
    counts = {author: {key: defaultdict(int) for key, _ in ITEMS} for author in ['agent', 'human']}
    minutes = {author: defaultdict(list) for author in ['agent', 'human']}
    for r in rows:
        ratings = json.loads(r['ratings'])
        for author in ['agent', 'human']:
            for key, value in ratings[author].items():
                counts[author][key][value['verdict']] += 1
                if isinstance(value.get('minutes'), (int, float)):
                    minutes[author][key].append(value['minutes'])
    return {
        'reviews': len(rows),
        'reviewers': sorted({r['reviewer'] for r in rows}),
        'items': [
            {'key': key, 'name': name,
             **{author: {**{VERDICTS[v]: counts[author][key].get(v, 0) for v in VERDICTS},
                         '평균 수정 시간(분)': round(sum(minutes[author][key]) / len(minutes[author][key]), 1) if minutes[author][key] else None}
                for author in ['agent', 'human']}}
            for key, name in ITEMS
        ],
    }  # fmt: skip
