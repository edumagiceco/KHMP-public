"""Case-centred API for the 사례 / 보고서 비교 screens. Validation human reports are never returned here."""

from __future__ import annotations

import json

from . import gold, scoring, team1, writer
from .store import PilotError, Store, digest, now, json_text, write_json

PURPOSE = {'guide': '학습-지침용', 'tune': '학습-조정용', 'ref': '학습-참고', 'main': '검증-주', 'aux': '검증-보조'}


def listing(store: Store) -> dict:
    docs = {d['id']: d for d in store.rows('SELECT id,title,status,role FROM documents')}
    golds = {g['case_id']: g for g in store.rows('SELECT case_id,structurer_version,summary,checks FROM gold_reports')}
    runs = {}
    for r in store.rows('SELECT id,case_id,status,created_at,metadata FROM writer_runs ORDER BY created_at'):
        runs.setdefault(r['case_id'], []).append(r)
    reviews = {r['case_id']: r for r in store.rows('SELECT case_id,method,human_confirmed FROM gold_reviews')}
    out = []
    opened = store.validation_opened() is not None
    new_cases = [store.report_case(r['id']) for r in store.rows('SELECT id FROM new_cases ORDER BY id')]
    for c in store.report_cases() + new_cases:
        locked = c['split'] == 'VALID' and not opened
        hwp = docs.get(c['hwp_id'], {})
        g = golds.get(c['id'])
        case_runs = runs.get(c['id'], [])
        done = [r for r in case_runs if r['status'] == 'done']
        latest = done[-1] if done else (case_runs[-1] if case_runs else None)
        if c['split'] == 'VALID':
            main = (
                store.rows(
                    "SELECT run_id FROM validation_runs WHERE case_id=? AND condition='main' AND status='done' ORDER BY finished_at DESC LIMIT 1",
                    (c['id'],),
                )
                if store.rows("SELECT name FROM sqlite_master WHERE name='validation_runs'")
                else []
            )
            latest = next((r for r in case_runs if main and r['id'] == main[0]['run_id']), latest)
        score = None
        if latest and latest['status'] == 'done' and not locked:
            path = store.state / 'writer' / latest['id'] / 'score.json'
            if path.exists():
                s = json.loads(path.read_text(encoding='utf-8'))
                score = {k: s[k]['rate'] for k in ['coverage', 'numbers', 'forecast_uxc']}
        out.append(
            {
                **c,
                'purpose_label': PURPOSE.get(c['purpose'], c['purpose']),
                'input_title': docs.get(c['pdf_id'], {}).get('title'),
                'input_status': docs.get(c['pdf_id'], {}).get('status'),
                'prev_title': docs.get(c['prev_pdf_id'], {}).get('title'),
                'prev_status': docs.get(c['prev_pdf_id'], {}).get('status'),
                # Validation: only the fact that it is locked. No title, status or structure of the report.
                'reference_title': None if locked else hwp.get('title'),
                'reference_status': 'locked' if locked else hwp.get('status'),
                'gold': None
                if locked or not g
                else {
                    'version': g['structurer_version'],
                    'summary': json.loads(g['summary']),
                    'checks': len(json.loads(g['checks'])),
                },
                'review': reviews.get(c['id']),
                'runs': len(case_runs),
                'latest_run': None
                if not latest
                else {
                    'id': latest['id'],
                    'status': latest['status'],
                    'created_at': latest['created_at'],
                    'metadata': json.loads(latest['metadata']),
                },
                'score': score,
            }
        )
    counts = {}
    for c in out:
        if c['kind'] == 'report':
            counts[c['split']] = counts.get(c['split'], 0) + 1
    return {'cases': out, 'counts': counts}


def score_run(store: Store, case_id: str, run_id: str) -> dict:
    row = writer.load(store, run_id)
    if row['case_id'] != case_id:
        raise PilotError('사례와 작성 기록이 맞지 않습니다.', 'run_case_mismatch')
    if 'report' not in row:
        raise PilotError('작성이 끝나지 않았습니다.', 'draft_not_ready', 409)
    reference = gold.load(store, case_id)  # refuses validation cases
    result = scoring.score(reference, row['report'])
    write_json(store.state / row['path'] / 'score.json', result)
    return result


def get(store: Store, case_id: str, part: str | None, q: dict) -> dict:
    case = store.report_case(case_id)
    if part is None:
        return {**case, 'purpose_label': PURPOSE.get(case['purpose'], case['purpose'])}
    if part == 'gold':
        return gold.load(store, case_id)
    if part == 'inputs':
        return writer.prepare(store, case_id)
    if part == 'drafts':
        rows = store.rows(
            'SELECT id,case_id,created_at,finished_at,status,provider,writer_version,metadata,error FROM writer_runs WHERE case_id=? ORDER BY created_at DESC',
            (case_id,),
        )
        if store.rows("SELECT name FROM sqlite_master WHERE name='validation_runs'"):
            cond = {
                r['run_id']: r['condition']
                for r in store.rows('SELECT run_id,condition FROM validation_runs WHERE case_id=?', (case_id,))
            }
            for r in rows:
                r['condition'] = cond.get(r['id'])
            # 주 조건 검증 실행을 맨 앞에(비교 화면 기본 선택)
            rows.sort(
                key=lambda r: (r.get('condition') != 'main', r['created_at'] if r.get('condition') else ''),
                reverse=False,
            )
        return rows
    if part == 'score':
        run_id = q.get('run')
        if not run_id:
            done = store.rows(
                "SELECT id FROM writer_runs WHERE case_id=? AND status='done' ORDER BY created_at DESC LIMIT 1",
                (case_id,),
            )
            if not done:
                raise PilotError('채점할 작성 결과가 없습니다.', 'draft_not_ready', 404)
            run_id = done[0]['id']
        return score_run(store, case_id, run_id)
    raise PilotError('요청한 경로가 없습니다.', 'not_found', 404)


def draft(store: Store, case_id: str, run_id: str) -> dict:
    row = writer.load(store, run_id)
    if row['case_id'] != case_id:
        raise PilotError('사례와 작성 기록이 맞지 않습니다.', 'run_case_mismatch')
    row['can_review_group1'] = 'report' in row and team1.available(row['report'])
    row['has_group1_review'] = team1.location(store, row).is_file()
    if "report" in row:
        row["approval"] = approval(store, case_id, run_id, row["report"])
    return row


def approval(store, case_id, run_id, report):
    check = report.get("self_check", {})
    blocked = []
    if not check.get("context_version"):
        blocked.append("수치 근거 재점검 필요")
    for key, label in (
        ("unsupported", "근거 미확인"),
        ("unknown_refs", "잘못된 인용"),
        ("missing_years", "전망 연도 누락"),
        ("packet_only", "인용 위치 불명"),
        ("unchecked_bare", "미검증 숫자"),
    ):
        if check.get(key):
            blocked.append(label)
    rows = []
    if store.rows("SELECT name FROM sqlite_master WHERE name='draft_decisions'"):
        rows = store.rows("SELECT * FROM draft_decisions WHERE case_id=? ORDER BY seq DESC LIMIT 1", (case_id,))
    latest = rows[0] if rows else {}
    fingerprint = digest(json_text(report))
    approved = bool(
        latest
        and latest['run_id'] == run_id
        and latest['fingerprint'] == fingerprint
        and latest['decision'] == 'approve'
        and not blocked
    )
    return dict(approved=approved, blocked=blocked, revision=latest['seq'] if latest else 0, fingerprint=fingerprint)


def decide(store, case_id, run_id, data):
    from . import mvp

    role = mvp.access("market")
    action = mvp.text(data, "action", 20)
    reason = mvp.text(data, "reason", 300)
    state = draft(store, case_id, run_id).get("approval")
    if not state or state["fingerprint"] != data.get("fingerprint") or action not in ("approve", "withdraw"):
        raise PilotError("저장된 보고서를 다시 확인하세요.", "stale", 409)
    if action == "approve" and state["blocked"]:
        raise PilotError(" · ".join(state["blocked"]), "unverified", 409)
    if action == "withdraw" and not state["approved"]:
        raise PilotError("승인된 판본을 확인하세요.", "stale", 409)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS draft_decisions(
            seq INTEGER PRIMARY KEY,case_id TEXT,run_id TEXT,fingerprint TEXT,decision TEXT,reason TEXT,actor TEXT,at TEXT)""")
        latest = db.execute("SELECT coalesce(max(seq),0) FROM draft_decisions WHERE case_id=?", (case_id,)).fetchone()[
            0
        ]
        if latest != data.get("revision"):
            raise PilotError("승인 기록이 변경되었습니다.", "stale", 409)
        db.execute(
            "INSERT INTO draft_decisions VALUES (NULL,?,?,?,?,?,?,?)",
            (case_id, run_id, state["fingerprint"], action, reason, role, now()),
        )
    return {"decision": action}


def export(store: Store, case_id: str, run_id: str, fmt: str, mode: str = 'review', variant: str = ''):
    row = draft(store, case_id, run_id)
    if 'report' not in row:
        raise PilotError('작성이 끝나지 않았습니다.', 'draft_not_ready', 409)
    if variant:
        row['report'], row['markdown'] = team1.materialize(store, row, variant)
        run_id = f'{run_id}-{variant}'
    if fmt == 'md':
        return f'{case_id}-{run_id}-DRAFT.md', row['markdown'], 'text/markdown; charset=utf-8'
    if fmt == 'html':
        return (
            f'{case_id}-{run_id}-DRAFT.html',
            markdown_html(row['markdown'], row['report']['title']),
            'text/html; charset=utf-8',
        )
    if fmt == 'json':
        return f'{case_id}-{run_id}-DRAFT.json', json_text(row['report']), 'application/json; charset=utf-8'
    if fmt in ('hwpx', 'hwp'):
        from . import hwpx

        if mode == "submit":
            from . import mvp

            mvp.access("market", export=True)
            if variant or not row.get("approval", {}).get("approved"):
                raise PilotError("보고서 비교에서 근거를 확인하고 최신 판본을 승인하세요.", "unapproved", 409)

        if mode not in hwpx.MODES:
            raise PilotError('내보내기 방식은 review(검토용) 또는 submit(제출용)입니다.', 'invalid_mode')
        facts, context = hwpx_inputs(store, row)
        suffix = 'DRAFT' if mode == 'review' else 'SUBMIT'
        if fmt == 'hwpx':
            data = hwpx.build_hwpx(row['report'], mode, facts, context)
            return f'{case_id}-{run_id}-{suffix}.hwpx', data, 'application/hwp+zip'
        data = hwpx.build_hwp(row['report'], mode, facts, context)
        return f'{case_id}-{run_id}-{suffix}.hwp', data, 'application/x-hwp'
    raise PilotError('지원하지 않는 내보내기 형식입니다.')


def hwpx_inputs(store: Store, row: dict) -> tuple[list[dict], dict]:
    """한글 내보내기 보조 자료: 작성 때 쓴 정보지 수치(2단계 산출물)와 금번·직전 정보지 시점. 없으면 비운다."""
    facts = []
    path = store.state / row['path'] / 'stages' / '2-facts.json'
    if path.is_file():
        facts = json.loads(path.read_text(encoding='utf-8')).get('facts', [])
    context = {}
    docs = (row['report'].get('inputs') or {}).get('documents') or []
    for key, source_id in zip(['current_label', 'previous_label'], docs):
        found = store.rows('SELECT available_at, period FROM documents WHERE id=?', (source_id,))
        if found and found[0]['available_at']:
            context[key] = '(' + found[0]['available_at'][:7].replace('-', '.') + ')'
    return facts, context


def markdown_html(text: str, title: str) -> str:
    """The draft Markdown as a standalone HTML page (escaped; headings, bullets, tables)."""
    import html as h

    out, table = [], False
    for line in text.splitlines():
        if line.startswith('|'):
            cells = [c.strip() for c in line.strip('|').split('|')]
            if all(set(c) <= {'-'} for c in cells):
                continue
            if not table:
                out.append('<table>')
                table = True
            out.append('<tr>' + ''.join(f'<td>{h.escape(c)}</td>' for c in cells) + '</tr>')
            continue
        if table:
            out.append('</table>')
            table = False
        if line.startswith('# '):
            out.append(f'<h1>{h.escape(line[2:])}</h1>')
        elif line.startswith('## '):
            out.append(f'<h2>{h.escape(line[3:])}</h2>')
        elif line.startswith('- '):
            item = line[2:]
            if item.startswith('**') and item.endswith('**'):
                out.append(f'<p class="summary"><strong>{h.escape(item[2:-2])}</strong></p>')
            else:
                out.append(f'<p>• {h.escape(item)}</p>')
        elif line.startswith('> '):
            out.append(f'<p><em>{h.escape(line[2:])}</em></p>')
        elif line.strip():
            out.append(f'<p>{h.escape(line)}</p>')
    if table:
        out.append('</table>')
    style = """body{font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:900px;margin:36px auto;
    padding:0 22px;line-height:1.7;color:#1d334a;word-break:keep-all;overflow-wrap:anywhere}
    h1{border-top:5px solid #173e5d;font-size:26px;padding-top:14px}h2{font-size:20px;margin-top:26px;border-bottom:1px solid #c9d7e2}
    p{margin:6px 0}em{color:#51677b;font-size:14px}.summary{color:#136560;margin-top:14px}
    table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;display:block;overflow:auto}
    td{border:1px solid #cbd9e3;padding:6px 14px;text-align:right;white-space:nowrap}td:first-child{text-align:left}
    tr:first-child{font-weight:bold;background:#e5eff7}h1,h2,.summary{break-after:avoid}tr{break-inside:avoid}"""
    return (
        f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>{h.escape(title)}</title><style>{style}</style></head><body>'
        + '\n'.join(out)
        + '</body></html>'
    )


def write(store: Store, case_id: str, provider: str | None) -> dict:
    """화면의 작성 실행은 2단계부터 5단계 작성 Agent를 쓴다(작성기 최소판은 CLI write로만 남김)."""
    import threading

    from . import agent

    if provider not in (None, 'terra', 'anthropic', 'local'):
        raise PilotError('공급자는 terra, anthropic 또는 local입니다.', 'unknown_llm_provider')
    started = agent.start(store, case_id, provider)

    def target():
        try:
            agent.run(store, started['run_id'])
            score_run(store, case_id, started['run_id'])
        except Exception:
            pass  # recorded in writer_runs

    threading.Thread(target=target, name=f"agent-{started['run_id']}", daemon=True).start()
    return {'run_id': started['run_id'], 'case_id': case_id, 'provider': started['provider'], 'status': 'running'}


def stages(store: Store, run_id: str) -> dict:
    row = writer.load(store, run_id)
    folder = store.state / row['path'] / 'stages'
    out = []
    for path in sorted(folder.glob('[0-9]-*.json')) if folder.exists() else []:
        out.append({'file': path.name, 'content': json.loads(path.read_text(encoding='utf-8'))})
    return {
        'run': {k: row[k] for k in ['id', 'case_id', 'status', 'provider', 'writer_version', 'metadata', 'error']},
        'stages': out,
    }


def playbook_view(store: Store, code: str, version_id: str | None = None) -> dict:
    from . import playbook

    market = playbook.MARKETS.get(code)
    if not market:
        raise PilotError('분야 코드는 ENR·URA·CNV입니다.', 'invalid_market')
    book = playbook.load(store, version_id) if version_id else playbook.latest(store, market)
    if book['market'] != market:
        raise PilotError('분야와 지침서 버전이 맞지 않습니다.', 'invalid_market')
    return {
        'book': {
            k: book[k]
            for k in [
                'market',
                'version',
                'markdown',
                'materials',
                'examples',
                'generator',
                'source_map',
                'adjustment',
                'format',
            ]
        },
        'record': book['record'],
        'cases': [
            {'case_id': c['case_id'], 'numbers': c['numbers'], 'projection': c['projection']}
            for c in book.get('cases', [])
        ],
        'history': playbook.history(store, market),
    }
