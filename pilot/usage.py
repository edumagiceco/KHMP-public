"""Persistent, atomic application budget ledger. Money is integer nano-USD."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_CEILING, ROUND_FLOOR

from .store import PilotError, json_text, now

NANO = 1_000_000_000
TOKEN_FIELDS = (
    'input_tokens',
    'output_tokens',
    'cache_read_tokens',
    'cache_write_5m_tokens',
    'cache_write_1h_tokens',
    'cache_write_unknown_tokens',
)


def money(value, *, limit=False):
    try:
        if isinstance(value, bool):
            raise ValueError()
        d = Decimal(str(value))
        if not d.is_finite() or not 0 <= d <= 1_000_000:
            raise ValueError()
        return int((d * NANO).to_integral_value(rounding=ROUND_FLOOR if limit else ROUND_CEILING))
    except (InvalidOperation, ValueError, TypeError):
        raise PilotError('금액은 0~1,000,000 USD의 유효한 숫자여야 합니다.', 'invalid_budget')


def usd(nano):
    return round(nano / NANO, 9)


def rate_snapshot(config):
    values = {
        'input': config.input_rate,
        'output': config.output_rate,
        'cache_read': config.cache_read_rate,
        'cache_write_5m': config.cache_write_5m_rate,
        'cache_write_1h': config.cache_write_1h_rate,
    }
    for value in values.values():
        if money(value) <= 0:
            raise PilotError('토큰 단가는 양수여야 합니다.', 'invalid_llm_config', 503)
    return {key: str(Decimal(str(value))) for key, value in values.items()}


def token_cost(counts, rates):
    rates = {k: Decimal(v) for k, v in rates.items()}
    cost = (
        counts['input_tokens'] * rates['input']
        + counts['output_tokens'] * rates['output']
        + counts['cache_read_tokens'] * rates['cache_read']
        + counts['cache_write_5m_tokens'] * rates['cache_write_5m']
        + counts['cache_write_1h_tokens'] * rates['cache_write_1h']
        + counts['cache_write_unknown_tokens'] * max(rates['cache_write_5m'], rates['cache_write_1h'])
    )
    return int((cost * 1000).to_integral_value(rounding=ROUND_CEILING))


def parse_usage(value):
    if not isinstance(value, dict):
        raise PilotError('응답 사용량을 확인할 수 없습니다. 예약을 유지합니다.', 'usage_missing', 502)

    def count(container, key, required=False):
        result = container.get(key, None if required else 0)
        if isinstance(result, bool) or not isinstance(result, int) or not 0 <= result <= 10_000_000:
            raise PilotError('응답 토큰 사용량의 형식을 확인할 수 없습니다.', 'invalid_usage', 502)
        return result

    n = {
        'input_tokens': count(value, 'input_tokens', True),
        'output_tokens': count(value, 'output_tokens', True),
        'cache_read_tokens': count(value, 'cache_read_input_tokens'),
        'cache_write_5m_tokens': 0,
        'cache_write_1h_tokens': 0,
        'cache_write_unknown_tokens': 0,
    }
    creation = count(value, 'cache_creation_input_tokens')
    breakdown = value.get('cache_creation')
    if breakdown is not None:
        if not isinstance(breakdown, dict):
            raise PilotError('캐시 사용량 형식 오류입니다.', 'invalid_usage', 502)
        if any(
            v not in (0, None)
            for k, v in breakdown.items()
            if k not in {'ephemeral_5m_input_tokens', 'ephemeral_1h_input_tokens'}
        ):
            raise PilotError('지원하지 않는 캐시 요금 항목입니다.', 'unpriced_usage', 502)
        n['cache_write_5m_tokens'] = count(breakdown, 'ephemeral_5m_input_tokens')
        n['cache_write_1h_tokens'] = count(breakdown, 'ephemeral_1h_input_tokens')
        if creation != n['cache_write_5m_tokens'] + n['cache_write_1h_tokens']:
            raise PilotError('캐시 합계와 세부 사용량이 일치하지 않습니다.', 'invalid_usage', 502)
    else:
        n['cache_write_unknown_tokens'] = creation
    # No paid server tools/fast/priority features are requested by this application.
    tool_usage = value.get('server_tool_use')
    if tool_usage is not None and (
        not isinstance(tool_usage, dict)
        or any(isinstance(v, bool) or not isinstance(v, int) or v != 0 for v in tool_usage.values())
    ):
        raise PilotError('예상하지 않은 유료 도구 사용량입니다. 신규 호출을 중지합니다.', 'unpriced_usage', 502)
    if (value.get('service_tier') is not None and value.get('service_tier') != 'standard') or (
        value.get('speed') is not None and value.get('speed') != 'standard'
    ):
        raise PilotError('예상하지 않은 요금 등급입니다. 신규 호출을 중지합니다.', 'unpriced_usage', 502)
    return n


def rows(conn, run_id=None):
    sql = '''SELECT a.*,u.model,u.stage,u.attempt,u.count_basis,u.input_estimate,u.input_ceiling,u.output_ceiling,
        u.input_tokens,u.output_tokens,u.cache_read_tokens,u.cache_write_5m_tokens,u.cache_write_1h_tokens,u.cache_write_unknown_tokens,
        u.reserved_nano,u.actual_nano,u.rates,u.settings_revision,u.limit_nano,u.dispatched_at,u.settled_at,u.accounting_issue,
        r.case_id,res.resolved_at,res.resolved_by,res.evidence AS resolution_evidence,res.reason AS resolution_reason,
        res.previous_reserved_nano FROM api_calls a LEFT JOIN llm_call_usage u ON a.id=u.call_id
        LEFT JOIN runs r ON r.id=a.run_id LEFT JOIN llm_call_resolutions res ON res.call_id=a.id'''
    return [
        dict(r)
        for r in conn.execute(
            sql + (' WHERE a.run_id=?' if run_id else '') + ' ORDER BY a.created_at DESC,a.rowid DESC',
            (run_id,) if run_id else (),
        )
    ]


def amounts(row):
    reserved = row['reserved_nano'] if row['reserved_nano'] is not None else money(row['reserved_usd'])
    actual = (
        row['actual_nano']
        if row['actual_nano'] is not None
        else money(row['actual_usd'])
        if row['actual_usd'] is not None
        else None
    )
    return reserved, actual


def observed_tokens(row):
    if row['input_tokens'] is not None:
        return {k: row[k] or 0 for k in TOKEN_FIELDS}
    if row['usage']:
        try:
            return parse_usage(json.loads(row['usage']))
        except (PilotError, ValueError, TypeError):
            pass
    return None


def tally(records):
    result = {
        'observed_nano': 0,
        'pending_nano': 0,
        'uncertain_nano': 0,
        'resolved_nano': 0,
        'resolved_calls': 0,
        'committed_nano': 0,
        'calls': len(records),
        'usage_known_calls': 0,
        'usage_unknown_calls': 0,
        'cancelled_calls': 0,
        'tokens': {key: 0 for key in TOKEN_FIELDS},
        'legacy_accounting_issue': False,
    }
    for row in records:
        reserved, actual = amounts(row)
        if actual is not None:
            result['observed_nano'] += actual
            if row['state'] == 'resolved_by_admin':
                result['resolved_nano'] += actual
                result['resolved_calls'] += 1
        elif row['state'] == 'unknown_cost':
            result['uncertain_nano'] += reserved
        else:
            result['pending_nano'] += reserved
        if row['state'] == 'cancelled_before_send':
            result['cancelled_calls'] += 1
            continue
        n = observed_tokens(row)
        if n and row['rates'] is None and sum(n[k] for k in TOKEN_FIELDS if k.startswith('cache_')):
            result['legacy_accounting_issue'] = True
        if n is None:
            result['usage_unknown_calls'] += 1
        else:
            result['usage_known_calls'] += 1
            for k in TOKEN_FIELDS:
                result['tokens'][k] += n[k]
    result['committed_nano'] = result['observed_nano'] + result['pending_nano'] + result['uncertain_nano']
    result['tokens']['total_input_tokens'] = result['tokens']['input_tokens'] + sum(
        result['tokens'][k] for k in TOKEN_FIELDS if k.startswith('cache_')
    )
    result['tokens']['total_tokens'] = result['tokens']['total_input_tokens'] + result['tokens']['output_tokens']
    return result


def policy(conn, config, totals=None):
    settings = dict(conn.execute('SELECT * FROM llm_budget_settings WHERE id=1').fetchone())
    ceiling = money(config.budget, limit=True)
    effective = ceiling if settings['limit_nano'] is None else min(ceiling, settings['limit_nano'])
    max_output = (
        config.max_tokens
        if settings['max_output_tokens'] is None
        else min(config.max_tokens, settings['max_output_tokens'])
    )
    totals = totals or tally(rows(conn))
    remaining = max(0, effective - totals['committed_nano'])
    hold = bool(settings['safety_hold'] or totals['legacy_accounting_issue'])
    reason = (
        'safety_hold'
        if hold
        else 'paused'
        if settings['paused']
        else 'budget_disabled'
        if effective == 0
        else 'per_call_disabled'
        if settings['per_call_nano'] == 0
        else 'budget_exhausted'
        if remaining == 0
        else 'available'
    )
    return {
        **settings,
        'admin_ceiling_nano': ceiling,
        'effective_limit_nano': effective,
        'remaining_nano': remaining,
        'effective_max_output_tokens': max_output,
        'max_output_ceiling': config.max_tokens,
        'blocked_reason': None if reason == 'available' else reason,
        'can_request': reason == 'available',
        'warning_80_percent': effective > 0 and totals['committed_nano'] * 5 >= effective * 4,
        'hold_reason': settings['hold_reason']
        or ('legacy_cache_accounting_unverified' if totals['legacy_accounting_issue'] else None),
    }


def settings_update(store, config, payload):
    allowed = {
        'limit_usd',
        'per_call_limit_usd',
        'max_output_tokens',
        'paused',
        'expected_revision',
        'operator',
        'reason',
    }
    if not isinstance(payload, dict) or set(payload) != allowed:
        raise PilotError('한도 설정 항목을 확인하세요.', 'invalid_budget_settings')
    if (
        not isinstance(payload['paused'], bool)
        or isinstance(payload['expected_revision'], bool)
        or not isinstance(payload['expected_revision'], int)
    ):
        raise PilotError('설정 버전·일시중지 값을 확인하세요.', 'invalid_budget_settings')
    operator = payload['operator']
    reason = payload['reason']
    if (
        not isinstance(operator, str)
        or not 1 <= len(operator.strip()) <= 100
        or not isinstance(reason, str)
        or not 3 <= len(reason.strip()) <= 1000
    ):
        raise PilotError('변경자와 변경 이유(3자 이상)를 입력하세요.', 'invalid_budget_settings')
    cap = money(payload['limit_usd'], limit=True) if payload['limit_usd'] is not None else None
    per_call = money(payload['per_call_limit_usd'], limit=True) if payload['per_call_limit_usd'] is not None else None
    max_tokens = payload['max_output_tokens']
    if max_tokens is not None and (
        isinstance(max_tokens, bool) or not isinstance(max_tokens, int) or not 128 <= max_tokens <= config.max_tokens
    ):
        raise PilotError('최대 출력 토큰은 128 이상이며 관리자 출력 상한 이하여야 합니다.', 'invalid_output_limit')
    with store.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        totals = tally(rows(conn))
        old = policy(conn, config, totals)
        if payload['expected_revision'] != old['revision']:
            raise PilotError(
                '다른 화면에서 설정이 변경됐습니다. 새로고침 후 다시 저장하세요.', 'settings_conflict', 409
            )
        if cap is not None and cap > old['admin_ceiling_nano']:
            raise PilotError('운영 한도는 .env 관리자 누적 상한을 넘을 수 없습니다.', 'above_admin_budget', 409)
        new_effective = old['admin_ceiling_nano'] if cap is None else cap
        if cap is not None and new_effective < totals['committed_nano']:
            raise PilotError(
                '이미 사용·예약된 비용보다 낮게 설정할 수 없습니다. 즉시 중지는 일시중지를 사용하세요.',
                'below_committed_budget',
                409,
            )
        conn.execute(
            '''UPDATE llm_budget_settings SET limit_nano=?,per_call_nano=?,max_output_tokens=?,paused=?,
            revision=revision+1,updated_at=?,updated_by=?,change_reason=? WHERE id=1''',
            (cap, per_call, max_tokens, int(payload['paused']), now(), operator.strip(), reason.strip()),
        )
        store.event('llm_budget_settings_changed', 'llm', {'before': old, 'requested': payload}, conn)
    return summary(store, config)


def require_available(policy_value):
    reason = policy_value['blocked_reason']
    messages = {
        'safety_hold': '비용/사용량 이상이 기록되어 신규 LLM 호출이 안전 중지됐습니다. 관리자 점검이 필요합니다.',
        'paused': 'LLM 호출이 일시중지되어 있습니다.',
        'budget_disabled': '유료 호출 한도가 0입니다. .env 관리자 상한과 운영 한도를 확인하세요.',
        'budget_exhausted': '누적 사용·예약 비용이 한도에 도달했습니다.',
        'per_call_disabled': '회당 비용 한도가 0이어서 유료 호출이 비활성화되어 있습니다.',
    }
    if reason:
        raise PilotError(messages[reason], reason, 409)


def reserve_call(
    store,
    config,
    run_id,
    reserved_nano,
    *,
    estimate=None,
    input_ceiling=None,
    output_ceiling=None,
    rates=None,
    attempt=1,
    basis='legacy_reservation',
    stage='report_analysis',
    run_limit_nano=None,
    workflow_attempt=None,
):
    if not isinstance(reserved_nano, int) or isinstance(reserved_nano, bool) or reserved_nano <= 0:
        raise PilotError('요청 예약 비용이 유효하지 않습니다.', 'invalid_reservation')
    if not isinstance(stage, str) or not 1 <= len(stage) <= 100:
        raise PilotError('사용량 단계 식별자를 확인하세요.', 'invalid_stage')
    call_id = 'call-' + uuid.uuid4().hex[:16]
    with store.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        if workflow_attempt is not None:
            active = conn.execute('SELECT active_attempt,status FROM v2_runs WHERE id=?', (run_id,)).fetchone()
            if not active or active['active_attempt'] != workflow_attempt or active['status'] != 'running':
                raise PilotError('실행 시도가 교체되어 호출하지 않았습니다.', 'v2_attempt_superseded', 409)
        if run_limit_nano is not None and tally(rows(conn, run_id))['committed_nano'] + reserved_nano > run_limit_nano:
            raise PilotError('실행별 비용 상한을 초과하여 호출하지 않았습니다.', 'v2_run_budget_exceeded', 409)
        p = policy(conn, config)
        require_available(p)
        if output_ceiling is not None and output_ceiling > p['effective_max_output_tokens']:
            raise PilotError('요청 준비 중 출력 한도가 변경됐습니다. 다시 실행하세요.', 'settings_changed', 409)
        if p['per_call_nano'] is not None and reserved_nano > p['per_call_nano']:
            raise PilotError('요청의 최대 예약 비용이 회당 한도를 초과하여 호출하지 않았습니다.', 'per_call_limit', 409)
        if reserved_nano > p['remaining_nano']:
            raise PilotError('남은 예산보다 요청 최대 비용이 커서 호출하지 않았습니다.', 'budget_exceeded', 409)
        conn.execute(
            "INSERT INTO api_calls(id,run_id,created_at,state,reserved_usd) VALUES(?,?,?,'reserved',?)",
            (call_id, run_id, now(), usd(reserved_nano)),
        )
        conn.execute(
            '''INSERT INTO llm_call_usage(call_id,model,stage,attempt,count_basis,input_estimate,input_ceiling,output_ceiling,
            reserved_nano,rates,settings_revision,limit_nano) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''',
            (
                call_id,
                config.model,
                stage,
                attempt,
                basis,
                estimate,
                input_ceiling,
                output_ceiling,
                reserved_nano,
                json_text(rates or {}),
                p['revision'],
                p['effective_limit_nano'],
            ),
        )
        store.event(
            'api_reserved',
            call_id,
            {
                'run_id': run_id,
                'reserved_nano': reserved_nano,
                'limit_nano': p['effective_limit_nano'],
                'revision': p['revision'],
            },
            conn,
        )
    return call_id


def dispatch(store, config, call_id, *, workflow_attempt=None):
    error = None
    with store.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row = conn.execute('SELECT state,run_id FROM api_calls WHERE id=?', (call_id,)).fetchone()
        if not row or row['state'] != 'reserved':
            raise PilotError('이미 전송됐거나 유효하지 않은 요청입니다.', 'invalid_dispatch', 409)
        superseded = False
        if workflow_attempt is not None:
            active = conn.execute('SELECT active_attempt,status FROM v2_runs WHERE id=?', (row['run_id'],)).fetchone()
            superseded = not active or active['active_attempt'] != workflow_attempt or active['status'] != 'running'
        p = policy(conn, config)
        # A fully reserved request may consume all remaining funds, so no remaining>0 test here.
        totals = tally(rows(conn))
        if (
            superseded
            or p['paused']
            or p['safety_hold']
            or totals['legacy_accounting_issue']
            or totals['committed_nano'] > p['effective_limit_nano']
        ):
            conn.execute(
                "UPDATE api_calls SET state='cancelled_before_send',actual_usd=0,error_code='policy_changed' WHERE id=?",
                (call_id,),
            )
            conn.execute('UPDATE llm_call_usage SET actual_nano=0,settled_at=? WHERE call_id=?', (now(), call_id))
            error = PilotError('전송 전 정책 변경으로 유료 호출을 취소했습니다.', 'policy_changed', 409)
        else:
            conn.execute("UPDATE api_calls SET state='dispatched' WHERE id=?", (call_id,))
            conn.execute('UPDATE llm_call_usage SET dispatched_at=? WHERE call_id=?', (now(), call_id))
    if error:
        raise error


def fail(store, call_id, code, request_id=None, safety=False):
    with store.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row = conn.execute('SELECT * FROM api_calls WHERE id=?', (call_id,)).fetchone()
        if not row:
            return
        if row['state'] != 'cancelled_before_send':
            state = 'completed_invalid' if row['actual_usd'] is not None else 'unknown_cost'
            conn.execute(
                'UPDATE api_calls SET state=?,error_code=?,request_id=coalesce(?,request_id) WHERE id=?',
                (state, code, request_id, call_id),
            )
            conn.execute(
                'UPDATE llm_call_usage SET accounting_issue=coalesce(accounting_issue,?) WHERE call_id=?',
                (code, call_id),
            )
        if safety:
            conn.execute(
                'UPDATE llm_budget_settings SET safety_hold=1,hold_reason=?,revision=revision+1,updated_at=? WHERE id=1',
                (code, now()),
            )
        store.event(
            'api_attempt_failed',
            call_id,
            {'code': code, 'reservation_retained': row['actual_usd'] is None, 'safety_hold': safety},
            conn,
        )


def settle(store, call_id, raw_usage, request_id=None):
    try:
        n = parse_usage(raw_usage)
    except PilotError as exc:
        fail(store, call_id, exc.code, request_id, safety=True)
        raise
    anomaly = False
    with store.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row = conn.execute('SELECT * FROM llm_call_usage WHERE call_id=?', (call_id,)).fetchone()
        if not row:
            raise PilotError('정산 요청을 찾을 수 없습니다.', 'unknown_call')
        if row['actual_nano'] is not None:
            existing = json.loads(
                conn.execute('SELECT usage FROM api_calls WHERE id=?', (call_id,)).fetchone()[0] or '{}'
            )
            if existing != n:
                raise PilotError('다른 사용량으로 중복 정산할 수 없습니다.', 'settlement_conflict', 409)
            return row['actual_nano']
        cost = token_cost(n, json.loads(row['rates']))
        total_input = n['input_tokens'] + sum(n[k] for k in TOKEN_FIELDS if k.startswith('cache_'))
        anomaly = (
            cost > row['reserved_nano']
            or (row['input_ceiling'] is not None and total_input > row['input_ceiling'])
            or (row['output_ceiling'] is not None and n['output_tokens'] > row['output_ceiling'])
        )
        conn.execute(
            '''UPDATE llm_call_usage SET input_tokens=?,output_tokens=?,cache_read_tokens=?,cache_write_5m_tokens=?,
            cache_write_1h_tokens=?,cache_write_unknown_tokens=?,actual_nano=?,settled_at=?,accounting_issue=? WHERE call_id=?''',
            tuple(n[k] for k in TOKEN_FIELDS)
            + (
                cost,
                now(),
                'reservation_exceeded'
                if anomaly
                else 'cache_ttl_unknown_max_rate'
                if n['cache_write_unknown_tokens']
                else None,
                call_id,
            ),
        )
        conn.execute(
            "UPDATE api_calls SET state=?,actual_usd=?,usage=?,request_id=? WHERE id=?",
            ('completed_invalid' if anomaly else 'completed', usd(cost), json_text(n), request_id, call_id),
        )
        if anomaly:
            conn.execute(
                "UPDATE llm_budget_settings SET safety_hold=1,hold_reason='reservation_exceeded',revision=revision+1,updated_at=? WHERE id=1",
                (now(),),
            )
        store.event('api_usage_recorded', call_id, {'tokens': n, 'cost_nano': cost, 'safety_hold': anomaly}, conn)
    if anomaly:
        raise PilotError('응답 사용량이 예약 범위를 넘어 신규 호출을 안전 중지했습니다.', 'reservation_exceeded', 409)
    return cost


def resolve_unknown(store, call_id, payload):
    """Record the billed amount of a call whose usage never arrived (state unknown_cost).

    Policy (A-4, approved 2026-11-14): unknown reservations are never expired automatically. Only an
    administrator who has checked the provider's billing record (console, invoice) may record the
    confirmed amount, 0 included. The original reservation, evidence, operator and reason are kept,
    and the call becomes 'resolved_by_admin'. Amounts above the reservation are refused: that would
    mean the reservation logic was wrong and needs investigation, not a ledger edit.
    """
    if not isinstance(payload, dict) or set(payload) != {'actual_usd', 'evidence', 'operator', 'reason'}:
        raise PilotError('정산 항목(actual_usd, evidence, operator, reason)을 확인하세요.', 'invalid_resolution')
    texts = {k: payload[k].strip() if isinstance(payload[k], str) else '' for k in ('evidence', 'operator', 'reason')}
    if not 10 <= len(texts['evidence']) <= 2000:
        raise PilotError(
            '공급자 청구 확인 근거(콘솔 화면·청구서의 위치와 확인 내용)를 10자 이상 입력하세요.',
            'resolution_evidence_required',
        )
    if not 1 <= len(texts['operator']) <= 100 or not 3 <= len(texts['reason']) <= 1000:
        raise PilotError('정산한 관리자와 이유(3자 이상)를 입력하세요.', 'invalid_resolution')
    resolved = money(payload['actual_usd'])
    with store.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row = conn.execute(
            'SELECT a.*,u.reserved_nano,u.actual_nano FROM api_calls a JOIN llm_call_usage u ON u.call_id=a.id WHERE a.id=?',
            (call_id,),
        ).fetchone()
        if not row:
            raise PilotError('정산할 호출을 찾을 수 없습니다.', 'unknown_call', 404)
        if conn.execute('SELECT 1 FROM llm_call_resolutions WHERE call_id=?', (call_id,)).fetchone():
            raise PilotError('이미 관리자 정산이 기록된 호출입니다.', 'resolution_exists', 409)
        if row['state'] != 'unknown_cost' or row['actual_usd'] is not None or row['actual_nano'] is not None:
            raise PilotError('응답 미확정(unknown_cost) 호출만 정산할 수 있습니다.', 'not_unknown_cost', 409)
        if resolved > row['reserved_nano']:
            raise PilotError(
                '확인 금액이 예약액보다 큽니다. 예약 계산을 점검해야 하므로 원장을 고치지 않습니다.',
                'resolution_exceeds_reservation',
                409,
            )
        stamp = now()
        conn.execute(
            'INSERT INTO llm_call_resolutions VALUES(?,?,?,?,?,?,?,?)',
            (
                call_id,
                stamp,
                texts['operator'],
                texts['evidence'],
                texts['reason'],
                row['state'],
                row['reserved_nano'],
                resolved,
            ),
        )
        conn.execute("UPDATE api_calls SET state='resolved_by_admin',actual_usd=? WHERE id=?", (usd(resolved), call_id))
        conn.execute('UPDATE llm_call_usage SET actual_nano=?,settled_at=? WHERE call_id=?', (resolved, stamp, call_id))
        store.event(
            'api_unknown_cost_resolved',
            call_id,
            {
                'previous_state': row['state'],
                'reserved_nano': row['reserved_nano'],
                'resolved_nano': resolved,
                'released_nano': row['reserved_nano'] - resolved,
                'operator': texts['operator'],
                'reason': texts['reason'],
                'evidence': texts['evidence'],
                'request_id': row['request_id'],
            },
            conn,
        )
    return {
        'call_id': call_id,
        'state': 'resolved_by_admin',
        'reserved_usd': usd(row['reserved_nano']),
        'resolved_usd': usd(resolved),
        'released_usd': usd(row['reserved_nano'] - resolved),
    }


def public_totals(totals):
    return {
        **totals,
        **{
            key.replace('_nano', '_usd'): usd(totals[key])
            for key in ['observed_nano', 'pending_nano', 'uncertain_nano', 'committed_nano', 'resolved_nano']
        },
    }


def run_summary(store, run_id):
    with store.connect() as conn:
        return public_totals(tally(rows(conn, run_id)))


def summary(store, config, *, offset=0, limit=50, run_id=None):
    if not isinstance(offset, int) or offset < 0 or not isinstance(limit, int) or not 1 <= limit <= 100:
        raise PilotError('사용량 페이지 범위를 확인하세요.')
    with store.connect() as conn:
        records = rows(conn)
        totals = tally(records)
        p = policy(conn, config, totals)
        history = [
            dict(r)
            for r in conn.execute(
                "SELECT created_at,payload FROM audit_events WHERE event='llm_budget_settings_changed' ORDER BY seq DESC LIMIT 10"
            )
        ]
    daily = {}
    for row in records:
        try:
            stamp = datetime.fromisoformat(row['created_at'])
            if stamp.tzinfo is None:
                stamp = stamp.replace(tzinfo=timezone.utc)
            day = stamp.astimezone(timezone(timedelta(hours=9))).date().isoformat()
        except ValueError:
            day = 'unknown'
        daily.setdefault(day, []).append(row)
    selected = [r for r in records if not run_id or r['run_id'] == run_id]
    calls = []
    for r in selected[offset : offset + limit]:
        reserved, actual = amounts(r)
        calls.append(
            {
                'call_id': r['id'],
                'run_id': r['run_id'],
                'case_id': r['case_id'],
                'created_at': r['created_at'],
                'state': r['state'],
                'model': r['model'] or 'legacy',
                'stage': r['stage'] or 'legacy',
                'attempt': r['attempt'],
                'input_estimate': r['input_estimate'],
                'input_ceiling': r['input_ceiling'],
                'output_ceiling': r['output_ceiling'],
                'tokens': observed_tokens(r) or {k: None for k in TOKEN_FIELDS},
                'reserved_usd': usd(reserved),
                'observed_cost_usd': usd(actual) if actual is not None else None,
                'accounting_issue': r['accounting_issue'],
                'error_code': r['error_code'],
                'rates': json.loads(r['rates']) if r['rates'] else None,
            }
        )
        calls[-1]['settings_revision'] = r['settings_revision']
        calls[-1]['limit_at_reservation_usd'] = usd(r['limit_nano']) if r['limit_nano'] is not None else None
        calls[-1]['count_basis'] = r['count_basis']
        calls[-1]['resolution'] = (
            {
                'resolved_at': r['resolved_at'],
                'resolved_by': r['resolved_by'],
                'evidence': r['resolution_evidence'],
                'reason': r['resolution_reason'],
                'previous_reserved_usd': usd(r['previous_reserved_nano']),
            }
            if r['resolved_at']
            else None
        )
    return {
        'currency': 'USD',
        'scope': 'this_store_lifetime',
        'configuration': config.public(),
        'settings': {
            **p,
            'admin_ceiling_usd': usd(p['admin_ceiling_nano']),
            'limit_usd': usd(p['limit_nano']) if p['limit_nano'] is not None else None,
            'effective_limit_usd': usd(p['effective_limit_nano']),
            'remaining_usd': usd(p['remaining_nano']),
            'per_call_limit_usd': usd(p['per_call_nano']) if p['per_call_nano'] is not None else None,
        },
        'totals': public_totals(totals),
        'calls': calls,
        'filtered_calls': len(selected),
        'offset': offset,
        'limit': limit,
        'run_totals': public_totals(tally(selected)) if run_id else None,
        'daily': [{'date': d, **public_totals(tally(group))} for d, group in sorted(daily.items(), reverse=True)[:14]],
        'settings_history': history,
        'note': 'API에서 확인된 토큰과 호출 당시 설정 단가의 앱 계산입니다. 미확정 예약은 청구 확정액이 아니며 다른 앱·세금·환율은 포함하지 않습니다.',
    }
