"""Bounded, ephemeral jobs. HTTP never accepts a model endpoint or a report as authoritative."""

from __future__ import annotations

import json
import re
import secrets
import threading
import time
from collections import deque
from copy import deepcopy
from email import policy
from email.parser import BytesParser
from http.cookies import SimpleCookie
from urllib.parse import parse_qs, urlsplit

from . import analysis, documents, exporter
from .analysis import Hold, digest

LOCK = threading.RLock()
SLOT = threading.Lock()
JOBS = {}
ISSUED = deque(maxlen=256)
DEFAULTS = {digest(documents.make_pdf(k)) for k in ['MAY', 'A', 'B', 'C', 'D']}
EXPIRY = 1800
ROLES = {'통합 시연', '작성자', '검토자'}


def session(handler):
    if analysis.web:
        return handler.web_session()
    cookies = SimpleCookie(handler.headers.get('Cookie', ''))
    key = cookies.get('market_session')
    if key and re.fullmatch('[a-f0-9]{48}', key.value):
        return key.value
    sid = secrets.token_hex(24)
    handler.market_cookie = f'market_session={sid}; Path=/; HttpOnly; SameSite=Strict'
    return sid


def collect():
    with LOCK:
        for key, job in list(JOBS.items()):
            if time.monotonic() - job['access'] > EXPIRY:
                del JOBS[key]


def cleanup():
    while True:
        time.sleep(15)
        collect()


threading.Thread(target=cleanup, daemon=True).start()


def sample(args):
    kind = args.get('kind', '')
    number = int(args.get('number', '41'))
    if kind == 'D' and not 34 <= number <= 99:
        raise Hold('새 표 번호는 34~99 사이로 입력하세요.')
    raw = documents.make_pdf(kind, args.get('value', '30.70'), number)
    if kind == 'D':
        with LOCK:
            ISSUED.append(digest(raw))
    return raw


def unpack(content_type, raw):
    if not content_type.startswith('multipart/form-data;') or len(content_type) > 240:
        raise Hold('두 정보지 PDF를 선택하세요.')
    message = BytesParser(policy=policy.default).parsebytes(
        b'Content-Type: ' + content_type.encode('ascii') + b'\r\n\r\n' + raw
    )
    fields = {}
    for part in message.iter_parts():
        key = part.get_param('name', header='content-disposition')
        if key not in ('first', 'second') or key in fields or part.is_multipart():
            raise Hold('이전 호와 최신 호를 한 권씩 입력하세요.')
        fields[key] = part.get_payload(decode=True)
    if len(fields) != 2:
        raise Hold('비교할 두 권의 정보지가 필요합니다.')
    return fields['first'], fields['second']


def view(job):
    snapshot = deepcopy(job['run'])
    if snapshot['state'] == 'running':
        snapshot['seconds'] = round(time.monotonic() - job['start'], 1)
    if time.monotonic() > job['until']:
        snapshot.pop('token', None)
    return snapshot


def preview(sid, files):
    start = time.monotonic()
    docs = []
    for label, raw in zip('XY', files, strict=True):
        sha = digest(raw)
        with LOCK:
            if len(raw) > 3_000_000 or (sha not in DEFAULTS and sha not in ISSUED):
                raise Hold('이 시연에서 발행한 합성 PDF만 허용합니다. 예제 파일을 다시 선택하세요.')
        try:
            data = documents.extract(raw, label)
        except ValueError as exc:
            raise Hold(str(exc)) from None
        docs.append(dict(data, doc=label, hash=sha))
    if docs[0]['date'] >= docs[1]['date']:
        raise Hold('이전 호와 최신 호의 순서를 확인하세요.')
    now = time.monotonic()
    c = analysis.config()
    run = dict(
        id=secrets.token_hex(12),
        token=secrets.token_urlsafe(24),
        model=c.model,
        mode=analysis.web.MODE if analysis.web else 'subscription',
        docs=docs,
        state='preview',
        stage='자료 확인',
        calls=0,
        seconds=0,
        extractSeconds=round(now - start, 3),
        prompt=analysis.PROMPT_VERSION,
        trace=[],
    )
    with LOCK:
        collect()
        mine = [i for i, j in JOBS.items() if j['sid'] == sid]
        if len(mine) >= 32:
            evict = next((i for i in mine if JOBS[i]['run']['state'] not in ('running', 'approved')), None)
            if not evict:
                raise Hold('실습 기록을 내려받은 뒤 초기화하세요.')
            del JOBS[evict]
        if len(JOBS) >= 128:
            raise Hold('이전 실습을 초기화한 뒤 다시 시작하세요.')
        job = JOBS[run['id']] = dict(sid=sid, until=now + 180, access=now, files=files, run=run, config=c)
        return view(job)


def lookup(sid, rid):
    job = JOBS.get(rid)
    if not job or job['sid'] != sid or time.monotonic() - job['access'] > EXPIRY:
        raise Hold('실습이 만료되었거나 해당 보고서를 찾을 수 없습니다. 두 자료를 다시 선택하세요.')
    job['access'] = time.monotonic()
    return job


def process(job, previous):
    run = job['run']

    def progress(stage):
        with LOCK:
            if JOBS.get(run['id']) is not job:
                raise Hold('저장 공간이 초기화되어 작성을 중단했습니다.')
            run['stage'] = stage

    def record(item, replace=False):
        with LOCK:
            if replace:
                run['trace'][-1] = item
            else:
                run['trace'].append(item)
            run['calls'] = len(run['trace'])

    try:
        progress('자료 확인')
        analysis.read_tables(run['docs'])
        report = analysis.generate(run['docs'], previous, job['config'], progress, record)
        result = dict(state='ready', stage='검토 대기', report=report)
    except Hold as exc:
        result = dict(state='held', stage='작성 보류', error=str(exc))
    except Exception as exc:
        print('Report failed', type(exc).__name__, flush=True)
        result = dict(state='failed', stage='작성 중단', error='보고서 처리 오류입니다. 파일과 모델 상태를 확인하세요.')
    finally:
        with LOCK:
            if JOBS.get(run['id']) is job:
                run.update(**result, seconds=round(time.monotonic() - job['start'], 2))
            SLOT.release()


def start(sid, job, data):
    run = job['run']
    if (
        run['state'] != 'preview'
        or job['until'] < time.monotonic()
        or data.get('token') != run.get('token')
        or job['config'] != analysis.config()
    ):
        raise Hold('확인이 만료되었거나 이미 사용됐습니다. 자료를 다시 선택하세요.')
    analysis.check_config(job['config'])
    previous = None
    prior = JOBS.get(data.get('previous'))
    if (
        prior
        and prior['sid'] == sid
        and prior['run']['state'] == 'approved'
        and time.monotonic() - prior['access'] < EXPIRY
    ):
        previous = prior['run']['report']['status']
        run['previous'] = prior['run']['id']
    if not SLOT.acquire(False):
        raise Hold('다른 보고서를 작성 중입니다. 잠시 후 다시 시도하세요.')
    if analysis.web and analysis.web.MODE == 'api':
        try:
            analysis.web.reserve('session-' + digest(sid), analysis.web.SESSION_LIMIT)
        except Exception as exc:
            SLOT.release()
            if isinstance(exc, analysis.PilotError):
                raise Hold(str(exc)) from None
            raise Hold('요청 한도를 확인할 수 없어 보류했습니다.') from None
    run.pop('token')
    run.update(state='running', stage='원문 분석')
    job['start'] = time.monotonic()
    threading.Thread(target=process, args=(job, previous), daemon=True).start()
    return view(job)


def change(job, action, data):
    run = job['run']
    if run['state'] not in ('ready', 'approved') or data.get('revision') != run['report']['revision']:
        raise Hold('최신 검토본을 다시 열어 주세요.')
    report = deepcopy(analysis.verify(run['docs'], run['report']))
    if action == 'export':
        return exporter.export(run)
    role = data.get('role')
    reason = data.get('reason', '').strip()
    if role not in ROLES or not 1 <= len(reason) <= 240 or re.search(r'[\x00-\x1f\ud800-\udfff\ufffe\uffff]', reason):
        raise Hold('역할과 검토 사유를 확인하세요. 사유는 한 줄로 입력하세요.')
    if action == 'review':
        if role == '검토자':
            raise Hold('작성자로 전환해 수정하세요.')
        texts = data['texts']
        if not isinstance(texts, list) or len(texts) != len(report['sections']):
            raise Hold('수정 항목이 일치하지 않습니다.')
        for item, text in zip(report['sections'], texts, strict=True):
            item['text'] = analysis.check_text(text)
        analysis.verify(run['docs'], report)
        if report['sections'] == run['report']['sections']:
            raise Hold('수정한 문장이 없습니다.')
        if run['state'] == 'approved':
            # Preserve the approved snapshot and fork a new draft.
            if len(JOBS) >= 128:
                raise Hold('이전 실습을 초기화하세요.')
            clone = {**job, 'run': deepcopy(run)}
            run = clone['run']
            run['previous'] = run['id']
            run['id'] = secrets.token_hex(12)
            JOBS[run["id"]] = job = clone
            report.pop('version', None)
        run.update(state='ready', stage='수정본 검토 대기')
    elif action == 'approve':
        if role == '작성자' or run['state'] != 'ready':
            raise Hold('검토 가능한 초안과 승인 역할을 확인하세요.')
        version = data['version']
        if not re.fullmatch('M[0-9]{2,6}', version) or int(version[1:]) < 1:
            raise Hold('승인 번호가 올바르지 않습니다.')
        if any(j['sid'] == job['sid'] and j['run'].get('report', {}).get('version') == version for j in JOBS.values()):
            raise Hold('이미 사용한 승인 번호입니다. 이전 승인 이력을 확인하세요.')
        report.update(version=version)
        run.update(state='approved', stage='승인 완료')
    else:
        raise Hold('처리할 수 없는 요청입니다.')
    run.setdefault('history', []).append(dict(previous=run['report'], role=role, action=action, reason=reason))
    report['reason'] = reason
    report['revision'] = digest(report)
    run['report'] = report
    return view(job)


def handle(handler):
    try:
        # Restrict paid-account operations to the browser on this PC.
        host = handler.headers.get('Host', '')
        expected = f'127.0.0.1:{handler.server.server_port}'
        if analysis.web and not getattr(handler, 'web_authorized', False):
            return handler.obj({'error': '접속이 허용되지 않았습니다.'}, 403)
        if not analysis.web and (
            host != expected
            or handler.client_address[0] != '127.0.0.1'
            or handler.headers.get('Origin', 'http://' + expected) != 'http://' + expected
            or handler.headers.get('Sec-Fetch-Site', 'none') not in ('none', 'same-origin')
        ):
            return handler.obj({'error': '이 컴퓨터의 시연 주소에서 열어 주세요.'}, 403)
        url = urlsplit(handler.path)
        args = {k: v[0] for k, v in parse_qs(url.query).items()}
        action = url.path.removeprefix('/report/')
        sid = session(handler)
        if handler.command == 'GET':
            if action == 'sample':
                return handler.send(sample(args), 'application/pdf')
            with LOCK:
                job = lookup(sid, args['id'])
                if action == 'status':
                    return handler.obj(view(job))
                if action != 'page' or args['doc'] not in ('X', 'Y'):
                    raise Hold('해당 쪽이 없습니다.')
                idx = 'XY'.index(args['doc'])
                page = int(args['page'])
                if not 1 <= page <= job['run']['docs'][idx]['pages']:
                    raise Hold('해당 쪽이 없습니다.')
                pdf = job['files'][idx]
            return handler.send(documents.render_page(pdf, page), 'image/png')
        n = int(handler.headers.get('Content-Length', '0'))
        limit = 6_010_000 if action == 'preview' else 20_000
        if handler.headers.get('X-Demo') != '1' or not 0 < n <= limit:
            raise Hold('요청 크기와 자료 형식을 확인하세요.')
        raw = handler.rfile.read(n)
        if action == 'preview':
            return handler.obj(preview(sid, unpack(handler.headers.get('Content-Type', ''), raw)))
        data = json.loads(raw)
        with LOCK:
            if action == 'clear':
                for key in [i for i, j in JOBS.items() if j['sid'] == sid]:
                    del JOBS[key]
                return handler.obj({'ok': True})
            job = lookup(sid, data['id'])
            if action == 'run':
                return handler.obj(start(sid, job, data), 202)
            result = change(job, action, data)
        if action == 'export':
            return handler.send(result, 'application/hwp+zip')
        return handler.obj(result)
    except Hold as exc:
        return handler.obj({'error': str(exc)}, 422)
    except (BrokenPipeError, ConnectionResetError):
        return
    except Exception as exc:
        print('Report request failed', type(exc).__name__, flush=True)
        return handler.obj({'error': '입력 형식 또는 자료 상태를 확인하세요.'}, 422)
