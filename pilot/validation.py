"""검증 실행·열람·채점·집계 (plan 3-2, 3-3).

규칙
- 검증 작성은 활성 고정 기준이 지금 코드·지침서와 같을 때만 연다(freeze.verify에 작성 경로 차이가 없을 것).
- 사례·조건·기준 고정마다 한 번만 완료된다. 기술적 실패(연결·시간 초과·응답 잘림·5xx)는 같은 입력으로 최대 2회 다시 시도하고
  사유를 남긴다. 그 밖의 실패는 그 분야 순서를 멈춘다(다음 분기가 이전 분기 Agent 출력을 받기 때문).
- 분야 안에서는 시간순, 분야끼리는 독립이다.
- 검증 보고서는 주 조건 검증 사례가 모두 끝난 뒤 열람 기록(validation_open)을 남기고서야 정제·구조화·채점한다.
  열람 시각이 마지막 검증 작성 완료 시각보다 뒤임을 기록으로 남긴다.
- 보조 조건(human_prev: 사람이 쓴 전분기 보고서)은 열람 뒤에만 실행한다.
"""

from __future__ import annotations

import json
import os
from collections import defaultdict

from . import agent, freeze, gold, scoring, tuning, writer
from datetime import datetime, timezone

from .store import SCORING_ACCESS, PilotError, Store, json_text, now, write_json


def precise_now() -> str:
    # 열람 시각이 마지막 작성 완료보다 뒤임을 초 단위가 아니라 마이크로초로 가린다.
    return datetime.now(timezone.utc).isoformat(timespec='microseconds')


SCHEMA = """
CREATE TABLE IF NOT EXISTS validation_runs (
 id TEXT PRIMARY KEY, case_id TEXT NOT NULL, condition TEXT NOT NULL, freeze_id TEXT NOT NULL,
 run_id TEXT, status TEXT NOT NULL, attempts TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, finished_at TEXT,
 UNIQUE(case_id, condition, freeze_id)
);
"""
TECHNICAL = {'api_connection', 'incomplete_response', 'api_http_500', 'api_http_502', 'api_http_503', 'api_http_529',
             'api_http_429', 'invalid_model_output'}  # fmt: skip
CONDITIONS = {
    'main': '주 조건(Agent 전분기 출력)',
    'human_prev': '보조 조건(사람 전분기 보고서)',
    'main_local': '주 조건 · 로컬 LLM',
}
# 조건별 공급자: 같은 고정 기준(지침서·프롬프트·코드)으로 모델만 바꿔 성능을 비교한다.
PROVIDER = {'main': 'anthropic', 'human_prev': 'anthropic', 'main_local': 'local'}


def ensure(store: Store) -> None:
    with store.connect() as conn:
        conn.executescript(SCHEMA)


def valid_cases(store: Store, market: str | None = None) -> list[dict]:
    rows = [c for c in store.report_cases() if c['split'] == 'VALID' and c['kind'] == 'report']
    if market:
        rows = [c for c in rows if c['market'] == market]
    return sorted(rows, key=lambda c: (c['market'], writer.period_key(c['period'])))


def active_freeze(store: Store) -> dict:
    state = freeze.verify(store)
    if not state['frozen']:
        raise PilotError('기준 고정 기록이 없습니다. freeze 명령으로 먼저 기준을 고정하세요.', 'not_frozen', 409)
    if state['differences']:
        raise PilotError(
            '고정 기준과 지금 코드·지침서가 다릅니다: ' + '; '.join(state['differences']), 'freeze_broken', 409
        )
    return state


def run_market(
    store: Store, market: str, condition: str = 'main', provider: str = 'anthropic', progress=None
) -> list[dict]:
    ensure(store)
    if condition not in CONDITIONS:
        raise PilotError('조건은 main, human_prev, main_local입니다.', 'invalid_condition')
    provider = PROVIDER[condition]
    if provider == 'local':
        from . import local_llm

        health = local_llm.health(local_llm.LocalConfig.environment())
        if not (health.get('reachable') and health.get('model_available')):
            raise PilotError(
                '로컬 LLM 서버에 연결되지 않습니다: ' + str(health.get('message') or health),
                'local_llm_unreachable',
                503,
            )
    if condition == 'human_prev' and not store.validation_opened():
        raise PilotError(
            '보조 조건은 검증 보고서 열람(주 조건 검증 완료) 뒤에만 실행합니다.', 'validation_not_opened', 409
        )
    state = active_freeze(store)
    results = []
    for case in valid_cases(store, market):
        done = store.rows(
            "SELECT * FROM validation_runs WHERE case_id=? AND condition=? AND freeze_id=? AND status='done'",
            (case['id'], condition, state['id']),
        )
        if done:
            results.append({'case_id': case['id'], 'status': 'done_before', 'run_id': done[0]['run_id']})
            continue
        if condition == 'human_prev':
            prev = agent.previous_report(store, case, {'freeze_id': state['id'], 'condition': 'main'})
            if prev and store.report_case(prev['case_id'])['split'] == 'TRAIN':
                # 첫 검증 분기는 주 조건도 학습 쪽 사람 보고서를 받으므로 같은 입력이다. 다시 돌리지 않는다.
                results.append({'case_id': case['id'], 'status': 'same_as_main'})
                continue
        record_id = 'val-' + os.urandom(6).hex()
        with store.connect() as conn:
            conn.execute(
                'INSERT OR IGNORE INTO validation_runs(id,case_id,condition,freeze_id,status,created_at) VALUES(?,?,?,?,?,?)',
                (record_id, case['id'], condition, state['id'], 'running', now()),
            )
            row = conn.execute(
                'SELECT id,attempts FROM validation_runs WHERE case_id=? AND condition=? AND freeze_id=?',
                (case['id'], condition, state['id']),
            ).fetchone()
            record_id, attempts = row['id'], json.loads(row['attempts'])
            conn.execute("UPDATE validation_runs SET status='running' WHERE id=?", (record_id,))
        outcome = None
        for _ in range(3):
            active_freeze(store)  # the bundle must still hold before every attempt
            started = {'run_id': None}
            try:
                # 시작이 거절돼도(예: 같은 사례 작성 진행 중) 기록이 'running'으로 남지 않게 try 안에서 시작한다.
                started = agent.start(store, case['id'], provider, {'freeze_id': state['id'], 'condition': condition})
                agent.run(store, started['run_id'])
                outcome = ('done', started['run_id'], None)
                attempts.append({'run_id': started['run_id'], 'at': now(), 'result': 'done'})
                break
            except PilotError as exc:
                attempts.append(
                    {
                        'run_id': started['run_id'],
                        'at': now(),
                        'result': 'failed',
                        'code': exc.code,
                        'reason': str(exc)[:300],
                    }
                )
                outcome = ('failed', started['run_id'], exc.code)
                if exc.code not in TECHNICAL:
                    break
        status, run_id, code = outcome
        with store.connect() as conn:
            conn.execute(
                'UPDATE validation_runs SET status=?,run_id=?,attempts=?,finished_at=? WHERE id=?',
                (status, run_id, json_text(attempts), precise_now(), record_id),
            )
            store.event(
                'validation_run',
                case['id'],
                {'condition': condition, 'status': status, 'run_id': run_id, 'attempts': len(attempts)},
                conn,
            )
        entry = {'case_id': case['id'], 'status': status, 'run_id': run_id, 'attempts': len(attempts), 'code': code}
        results.append(entry)
        if progress:
            progress(entry)
        if status != 'done':
            break  # later quarters need this quarter's output
    return results


def status(store: Store, freeze_id: str | None = None) -> dict:
    ensure(store)
    state = freeze.verify(store)
    if freeze_id and freeze_id != state.get('id'):
        state = {'frozen': True, 'id': freeze_id, 'differences': [], 'historical': True}
    rows = store.rows('SELECT * FROM validation_runs ORDER BY created_at')
    by_case = defaultdict(dict)
    for r in rows:
        if state.get('id') and r['freeze_id'] != state['id']:
            continue
        r['attempts'] = json.loads(r['attempts'])
        by_case[r['case_id']][r['condition']] = r
    cases = []
    for c in valid_cases(store):
        runs = by_case.get(c['id'], {})
        cases.append({'case_id': c['id'], 'market': c['market'], 'period': c['period'], 'purpose': c['purpose'],
                      'input_quality': c['input_quality'],
                      **{cond: ({k: r[k] for k in ['status', 'run_id', 'finished_at']} | {'attempts': len(r['attempts'])}) if (r := runs.get(cond)) else None
                         for cond in CONDITIONS}})  # fmt: skip
    main_done = sum(1 for c in cases if c['main'] and c['main']['status'] == 'done')
    return {
        'freeze': state,
        'cases': cases,
        'main_done': main_done,
        'total': len(cases),
        'opened': store.validation_opened(),
    }


def open_references(store: Store, opened_by: str) -> dict:
    """Record the opening of the validation reports. Only after all 23 main-condition writes have finished."""
    ensure(store)
    if store.validation_opened():
        return store.validation_opened()
    state = active_freeze(store)
    current = status(store)
    if current['main_done'] != current['total']:
        raise PilotError(
            f"주 조건 검증 작성이 {current['main_done']}/{current['total']}건만 끝났습니다. 모두 끝난 뒤에 엽니다.",
            'validation_incomplete',
            409,
        )
    last = max(c['main']['finished_at'] for c in current['cases'])
    opened = {'id': 'vopen-' + os.urandom(4).hex(), 'opened_at': precise_now(), 'opened_by': opened_by, 'freeze_id': state['id'],
              'main_runs_done': current['main_done'], 'last_run_finished_at': last}  # fmt: skip
    if opened['opened_at'] <= last:
        raise PilotError('열람 시각이 마지막 검증 작성보다 앞설 수 없습니다.', 'clock_order', 409)
    with store.connect() as conn:
        conn.execute('INSERT INTO validation_open VALUES(?,?,?,?,?,?)', tuple(opened.values()))
        store.event('validation_opened', 'all', opened, conn)
    return opened


def prepare_references(store: Store, read_images: bool = True, progress=None) -> list[dict]:
    """After opening: extract, (auto-read bitmap tables,) and structure the 23 validation reports with the frozen structurer."""
    from .ingest import ingest_document

    if not store.validation_opened():
        raise PilotError('검증 보고서를 아직 열지 않았습니다.', 'validation_not_opened', 409)
    out = []
    for case in valid_cases(store):
        entry = {'case_id': case['id']}
        try:
            entry['ingest'] = ingest_document(store, case['hwp_id'], eval_case=SCORING_ACCESS)['status']
            if read_images:
                from . import image_tables

                reads = image_tables.read_case(store, case['id'])
                entry['images'] = [
                    {'image': r['image'], 'accepted': r['accepted'], 'is_table': r['result']['is_table']} for r in reads
                ]
            entry.update(gold.summary_of(gold.build(store, case['id'])))
            entry['status'] = 'ok'
        except PilotError as exc:
            entry.update({'status': 'failed', 'code': exc.code, 'error': str(exc)})
        out.append(entry)
        if progress:
            progress(entry)
    return out


def score_all(store: Store, freeze_id: str | None = None) -> list[dict]:
    if not store.validation_opened():
        raise PilotError('검증 보고서를 아직 열지 않았습니다.', 'validation_not_opened', 409)
    current = status(store, freeze_id)
    out = []
    for c in current['cases']:
        for cond in CONDITIONS:
            run = c.get(cond)
            if not run or run['status'] != 'done':
                continue
            row = writer.load(store, run['run_id'])
            result = scoring.score(gold.load(store, c['case_id']), row['report'])
            write_json(store.state / row['path'] / 'score.json', result)
            out.append({'case_id': c['case_id'], 'market': c['market'], 'period': c['period'], 'purpose': c['purpose'],
                        'condition': cond, 'run_id': run['run_id'], **tuning.summary(result),
                        'cost_usd': row['metadata'].get('cost_usd'), 'seconds': row['metadata'].get('seconds'),
                        'provider': row['provider'], 'model': row['metadata'].get('model'), 'computed_only': row['report']['self_check'].get('computed_only')})  # fmt: skip
    fid = current['freeze'].get('id')
    payload = {'scored_at': now(), 'scorer': scoring.SCORER_VERSION, 'freeze_id': fid, 'rows': out}
    write_json(store.state / 'validation' / f'scores-{fid}.json', payload)
    if not freeze_id or freeze_id == freeze.verify(store).get('id'):
        write_json(store.state / 'validation' / 'scores.json', payload)
    return out


def comparison(store: Store) -> dict:
    """공급자 비교(같은 기준 고정: Anthropic 주 조건 vs 로컬 LLM 주 조건)와 고정 기준 간 비교(같은 채점기)."""
    ensure(store)
    folder = store.state / 'validation'
    current = (
        json.loads((folder / 'scores.json').read_text(encoding='utf-8'))
        if (folder / 'scores.json').exists()
        else {'rows': []}
    )
    by = defaultdict(dict)
    for r in current['rows']:
        by[r['case_id']][r['condition']] = r
    attempts = defaultdict(dict)
    for c in status(store)['cases']:
        for cond in CONDITIONS:
            if c.get(cond):
                attempts[c['case_id']][cond] = c[cond]
    metrics = ['coverage', 'sentence_numbers', 'table_numbers', 'forecast_uxc_own', 'manager_mae', 'manager_direction',
               'unsupported', 'cost_usd', 'seconds']  # fmt: skip
    cases = []
    for c in valid_cases(store):
        row = {'case_id': c['id'], 'market': c['market'], 'period': c['period'], 'purpose': c['purpose']}
        for cond in ['main', 'main_local']:
            r = by[c['id']].get(cond)
            row[cond] = {m: r.get(m) for m in metrics} if r else None
            run = attempts[c['id']].get(cond)
            row[cond + '_status'] = run['status'] if run else None
        cases.append(row)

    def headline(rows, cond):
        sel = [r for r in rows if r['condition'] == cond and r['purpose'] == 'main']
        if not sel:
            return None
        sa = sum(int(str(r['sentence_numbers']).split('/')[0]) for r in sel)
        sb = sum(int(str(r['sentence_numbers']).split('/')[1]) for r in sel)
        ta = sum(int(str(r['table_numbers']).split('/')[0]) for r in sel)
        tb = sum(int(str(r['table_numbers']).split('/')[1]) for r in sel)
        own = [r['forecast_uxc_own'] for r in sel if r.get('forecast_uxc_own') is not None]
        mae = [float(r['manager_mae']) for r in sel if r.get('manager_mae') is not None]
        cost = sum(float(r.get('cost_usd') or 0) for r in sel)
        secs = [float(r['seconds']) for r in sel if r.get('seconds')]
        return {
            'n': len(sel), 'sentence_rate': round(sa / sb, 4) if sb else None, 'table_rate': round(ta / tb, 4) if tb else None,
            'uxc_own_mean': round(sum(own) / len(own), 4) if own else None,
            'manager_mae_mean': round(sum(mae) / len(mae), 2) if mae else None,
            'unsupported': sum(r.get('unsupported') or 0 for r in sel), 'cost_usd': round(cost, 4),
            'seconds_mean': round(sum(secs) / len(secs), 1) if secs else None,
            'by_market_uxc': {m: (round(sum(x['forecast_uxc_own'] for x in sel if x['market'] == m and x.get('forecast_uxc_own') is not None)
                                       / max(1, sum(1 for x in sel if x['market'] == m and x.get('forecast_uxc_own') is not None)), 4))
                              for m in ['농축', '정광', '변환']},
        }  # fmt: skip

    providers = {cond: headline(current['rows'], cond) for cond in ['main', 'main_local']}
    freezes = []
    for record in store.rows('SELECT id,created_at,note,active FROM freeze_records ORDER BY created_at'):
        path = folder / f"scores-{record['id']}.json"
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding='utf-8'))
        freezes.append({'freeze_id': record['id'], 'created_at': record['created_at'], 'active': bool(record['active']),
                        'note': record['note'], 'scorer': data['scorer'], 'main': headline(data['rows'], 'main')})  # fmt: skip
    return {'cases': cases, 'providers': providers, 'freezes': freezes, 'labels': CONDITIONS}


def _frac(text):
    if not text or '/' not in str(text):
        return 0, 0
    a, b = str(text).split('/')
    return int(a), int(b)


def aggregate(store: Store) -> dict:
    path = store.state / 'validation' / 'scores.json'
    if not path.exists():
        return {'rows': [], 'groups': {}, 'replaceable': []}
    data = json.loads(path.read_text(encoding='utf-8'))
    rows = data['rows']

    def group(key):
        out = defaultdict(
            lambda: {
                'n': 0,
                'sent': [0, 0],
                'table': [0, 0],
                'uxc': [],
                'uxc_own': [],
                'missing': 0,
                'mae': [],
                'dir': [0, 0],
                'unsupported': 0,
                'coverage': [],
            }
        )
        for r in rows:
            g = out[key(r)]
            g['n'] += 1
            for name, field in [('sent', 'sentence_numbers'), ('table', 'table_numbers'), ('dir', 'manager_direction')]:
                a, b = _frac(r.get(field))
                g[name][0] += a
                g[name][1] += b
            if r.get('forecast_uxc') is not None:
                g['uxc'].append(r['forecast_uxc'])
            if r.get('forecast_uxc_own') is not None:
                g['uxc_own'].append(r['forecast_uxc_own'])
            g['missing'] += len(r.get('forecast_missing_rows') or [])
            if r.get('manager_mae') is not None:
                g['mae'].append(float(r['manager_mae']))
            g['unsupported'] += r.get('unsupported') or 0
            g['coverage'].append(r.get('coverage') or 0)
        result = {}
        for k, g in out.items():
            result[k] = {
                'n': g['n'],
                'sentence_numbers': f"{g['sent'][0]}/{g['sent'][1]}", 'sentence_rate': round(g['sent'][0] / g['sent'][1], 4) if g['sent'][1] else None,
                'table_numbers': f"{g['table'][0]}/{g['table'][1]}", 'table_rate': round(g['table'][0] / g['table'][1], 4) if g['table'][1] else None,
                'uxc_mean': round(sum(g['uxc']) / len(g['uxc']), 4) if g['uxc'] else None,
                'uxc_own_mean': round(sum(g['uxc_own']) / len(g['uxc_own']), 4) if g['uxc_own'] else None,
                'uxc_missing_rows': g['missing'],
                'manager_mae_mean': round(sum(g['mae']) / len(g['mae']), 2) if g['mae'] else None,
                'direction': f"{g['dir'][0]}/{g['dir'][1]}", 'direction_rate': round(g['dir'][0] / g['dir'][1], 4) if g['dir'][1] else None,
                'unsupported': g['unsupported'], 'coverage_mean': round(sum(g['coverage']) / len(g['coverage']), 4),
            }  # fmt: skip
        return result

    main = [r for r in rows if r['condition'] == 'main']
    groups = {
        'condition': group(lambda r: CONDITIONS[r['condition']]),
        'market': group(lambda r: f"{r['market']} · {CONDITIONS[r['condition']]}"),
        'year': group(lambda r: f"{r['period'][:4]} · {CONDITIONS[r['condition']]}"),
        'purpose': group(
            lambda r: (
                f"{'주 검증' if r['purpose'] == 'main' else '보조 검증(발췌본 입력)'} · {CONDITIONS[r['condition']]}"
            )
        ),
    }
    # 대표 수치는 주 조건 · 주 검증(전체판 입력) 사례 기준.
    main_group = groups['purpose'].get(f"주 검증 · {CONDITIONS['main']}", {})
    replaceable = [
        {'item': '기관별 가격 전망표(UxC High/Mid/Low)', 'area': 'A',
         'measure': f"Agent가 만든 행 칸 일치 평균 {main_group.get('uxc_own_mean')}, 사람 표 전체 {main_group.get('uxc_mean')}, Agent에 없는 행 {main_group.get('uxc_missing_rows')}개",
         'verdict': '대체 가능' if (main_group.get('uxc_own_mean') or 0) >= 0.95 else '보조 사용(검토 필요)',
         'basis': '코드가 정보지 표에서 반올림해 채움. 분야별 행 대응(정광)이 틀리면 크게 어긋남'},
        {'item': '수요 전망 비교표 등 코드 작성 표', 'area': 'A', 'measure': f"칸 일치 {main_group.get('table_numbers')}",
         'verdict': '대체 가능' if (main_group.get('table_rate') or 0) >= 0.95 else '보조 사용(검토 필요)', 'basis': '정보지 표 행을 코드가 옮김'},
        {'item': '시장 동향·수요·공급 문장 수치', 'area': 'A', 'measure': f"문장 수치 일치 {main_group.get('sentence_numbers')}",
         'verdict': '대체 가능' if (main_group.get('sentence_rate') or 0) >= 0.8 else '초안 활용, 사람 수정 필요', 'basis': '모델이 고른 수치가 사람과 다른 경우가 많음'},
        {'item': '담당자 전망 수치', 'area': 'B', 'measure': f"평균 오차 {main_group.get('manager_mae_mean')}, 방향 {main_group.get('direction')}",
         'verdict': '사람이 정해야 함(기준선 참고용)', 'basis': '담당자 판단 영역. 학습기 규칙이 검증기(급등기)에 맞지 않을 수 있음'},
        {'item': '판단근거·시사점', 'area': 'B', 'measure': '전문가 평가 필요', 'verdict': '전문가 평가 결과로 판정', 'basis': '자동 채점이 어려움(design 4.4)'},
        {'item': '업무 실적·계획, ERI 등 타 기관 전망', 'area': 'C', 'measure': '—', 'verdict': '사람이 써야 함', 'basis': '정보지 밖 내부 정보'},
    ]  # fmt: skip
    return {
        'scored_at': data['scored_at'],
        'scorer': data['scorer'],
        'rows': rows,
        'main_rows': len(main),
        'groups': groups,
        'replaceable': replaceable,
        'headline_basis': f"주 조건 · 주 검증 {main_group.get('n', 0)}건",
        'headline': main_group,
    }
