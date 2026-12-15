"""Server-only OpenAI API path and explicit offline examples. No subscription credentials."""

from __future__ import annotations

import http.client
import json
import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from pilot.store import PilotError

MODE = os.getenv('SITE_MODE', 'examples')
MODEL = os.getenv('SITE_MODEL', 'gpt-4.1-mini') if MODE == 'api' else '합성 보고서 예시'
KEY = Path('/run/secrets/openai_key')
DB = Path('/state/usage.sqlite3')
DAY_LIMIT = int(os.getenv('SITE_CALLS_DAY', '30'))
SESSION_LIMIT = int(os.getenv('SITE_RUNS_SESSION', '3'))


def validate():
    if MODE not in ('examples', 'api'):
        raise RuntimeError('SITE_MODE must be examples or api.')
    if MODE == 'api':
        if not re.fullmatch(r'gpt-[A-Za-z0-9._-]{1,80}', MODEL):
            raise RuntimeError('Check SITE_MODEL.')
        if not KEY.is_file() or len(KEY.read_text().strip()) < 16:
            raise RuntimeError('A separate server API key file is required.')
        if not (1 <= DAY_LIMIT <= 10000 and 1 <= SESSION_LIMIT <= 100):
            raise RuntimeError('Set positive daily and session limits.')
        with sqlite3.connect(DB) as db:
            db.execute('CREATE TABLE IF NOT EXISTS usage (day TEXT, bucket TEXT, n INTEGER, PRIMARY KEY(day,bucket))')


def reserve(bucket, limit):
    day = datetime.now(timezone.utc).date().isoformat()
    with sqlite3.connect(DB) as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('DELETE FROM usage WHERE day < ?', (day,))
        row = db.execute('SELECT n FROM usage WHERE day=? AND bucket=?', (day, bucket)).fetchone()
        if row and row[0] >= limit:
            raise PilotError('오늘의 체험 한도에 도달했습니다. 관리자에게 문의하세요.')
        db.execute('INSERT INTO usage VALUES (?,?,1) ON CONFLICT(day,bucket) DO UPDATE SET n=n+1', (day, bucket))


def request(payload):
    if MODE != 'api' or payload['model'] != MODEL:
        raise PilotError('실시간 API가 비활성화되어 있습니다.')
    body = json.dumps(
        dict(
            model=MODEL,
            messages=payload['messages'],
            store=False,
            max_completion_tokens=1800,
            response_format={
                'type': 'json_schema',
                'json_schema': {'name': 'market_report', 'strict': True, 'schema': payload['schema']},
            },
        ),
        ensure_ascii=False,
    ).encode()
    if len(body) > 48000:
        raise PilotError('입력 분량이 너무 큽니다.')
    key = KEY.read_text().strip()
    conn = http.client.HTTPSConnection('api.openai.com', timeout=45)
    reserve('requests', DAY_LIMIT)
    try:
        conn.request(
            'POST', '/v1/chat/completions', body, {'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'}
        )
        response = conn.getresponse()
        if response.status != 200:
            msg = {
                401: 'API 인증을 확인하세요.',
                403: 'API 접근 권한을 확인하세요.',
                429: 'API 사용 한도 또는 요청 빈도를 확인하세요.',
            }
            raise PilotError(msg.get(response.status, '모델 서비스 요청에 실패했습니다.'))
        raw = response.read(256001)
        if len(raw) > 256000:
            raise PilotError('모델 응답이 너무 큽니다.')
        choice = json.loads(raw)['choices'][0]
        if choice.get('finish_reason') != 'stop' or choice['message'].get('refusal'):
            raise PilotError('응답이 불완전해 작성을 보류했습니다.')
        return json.loads(choice['message']['content'])
    except (OSError, http.client.HTTPException, ValueError, TypeError, KeyError, IndexError):
        raise PilotError('API 연결이나 응답 형식을 확인하세요.') from None
    finally:
        conn.close()


def example(docs, previous):
    from market_report import analysis

    comparison = analysis.read_tables(docs)
    source = {e['topic']: e for e in docs[1]['evidence'] if e['kind'] == 'text'}
    original = next(e for e in docs[0]['evidence'] if e.get('topic') == 'supply')
    spot = next(e for e in docs[1]['evidence'] if e.get('term') == 'spot')
    excerpts = json.loads(Path(__file__).with_name('excerpts.json').read_text())
    match = excerpts.get(source['supply']['text'])
    if not match:
        raise analysis.Hold('해당 원문에 맞는 예시가 없습니다.')
    supply, demand, stock = [source[t]['id'] for t in ('supply', 'demand', 'stock')]
    refs = dict(
        summary=[supply, stock],
        supply=[original['id'], supply],
        demand=[demand],
        selection=comparison['refs'] + [spot['id']],
        limits=[stock],
        question=[supply, stock],
    )
    sections = [dict(id=k, title=t, text=match['body'][k], refs=refs[k]) for k, t in analysis.HEADINGS.items()]
    if previous:
        sections[0]['title'] += ' · ' + ('공급 판단 변경' if previous != match['status'] else '공급 판단 유지')
    return analysis.verify(
        docs, dict(sections=sections, comparison=comparison, status=match['status'], revision=analysis.digest(sections))
    )
