"""작성 지침서 (2-1): 분야별 지침용 학습 보고서와 짝 정보지에서 만든 버전 고정 문서.

내용(design 4.2): 양식, 출처 대응표, 표기 관례, 전망 조정 방식, 예시. 구조화 JSON은 작성 Agent의 코드가 쓰고
(전망 행 대응, 담당자 전망 기준선), Markdown은 사람이 읽고 고치며 모델 프롬프트에 들어간다. 사람이 Markdown을 고치면
새 버전이 되고 구조화 JSON은 부모 버전 것을 물려받는다. 재료는 지침용(guide) 학습 보고서뿐이다.
"""

from __future__ import annotations

import difflib
import json
import os
import re
from collections import Counter
from decimal import Decimal

from . import gold as gold_mod
from . import sourcemap
from .store import PilotError, Store, digest, json_text, now, write_json

PLAYBOOK_VERSION = 'playbook-gen-2'
MARKETS = {'ENR': '농축', 'URA': '정광', 'CNV': '변환'}
CODES = {v: k for k, v in MARKETS.items()}
SCHEMA = """
CREATE TABLE IF NOT EXISTS playbooks (
 id TEXT PRIMARY KEY, market TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL,
 created_by TEXT NOT NULL, origin TEXT NOT NULL, parent_id TEXT, note TEXT NOT NULL DEFAULT '',
 path TEXT NOT NULL, markdown_hash TEXT NOT NULL, materials TEXT NOT NULL, generator TEXT NOT NULL,
 UNIQUE(market, version)
);
"""


def ensure(store: Store) -> None:
    with store.connect() as conn:
        conn.executescript(SCHEMA)


def materials(store: Store, market: str) -> list[dict]:
    return [
        c for c in store.report_cases()
        if c['market'] == market and c['split'] == 'TRAIN' and c['kind'] == 'report' and c['purpose'] == 'guide'
    ]  # fmt: skip


def format_profile(reports: list[dict]) -> dict:
    """Section order and size from the latest guide reports (the format changes over time; latest wins)."""
    latest = reports[-3:]
    order = [s['key'] for s in latest[-1]['sections']]
    headings = {s['key']: s['heading'] for s in latest[-1]['sections']}
    counts, subheads = {}, {}
    for key in order:
        sizes = [
            len(next((s for s in r['sections'] if s['key'] == key), {'sentences': []})['sentences']) for r in latest
        ]
        counts[key] = round(sum(sizes) / len(sizes), 1)
        heads = Counter(
            x['subheading']
            for r in latest
            for s in r['sections']
            if s['key'] == key
            for x in s['sentences']
            if x.get('subheading')
        )
        subheads[key] = [h for h, _ in heads.most_common(6)]
    return {'order': order, 'headings': headings, 'sentences_per_section': counts, 'subheadings': subheads,
            'based_on': [r['case_id'] for r in latest]}  # fmt: skip


def conventions(reports: list[dict]) -> dict:
    units, dates = Counter(), Counter()
    for r in reports:
        for s in r['sections']:
            for x in s['sentences']:
                for n in x['numbers']:
                    if n['kind'] == 'quantity' and n.get('unit'):
                        units[n['unit']] += 1
                for m in re.findall(r"[’'‘]\d{2}(?:년|\.\d{1,2}월)?|\d Q\d{2}|[1-4]Q\d{2}", x['text']):
                    dates[re.sub(r'\d', '9', m)] += 1
    years = Counter(len(r['forecast']['years']) for r in reports if r['forecast']['years'])
    return {
        'units': units.most_common(12),
        'date_forms': dates.most_common(6),
        'forecast_years': years.most_common(1)[0][0] if years else None,
        'forecast_unit': next((r['forecast']['unit'] for r in reversed(reports) if r['forecast']['unit']), None),
    }


def adjustment(analysis: dict, reports: list[dict]) -> dict:
    pattern = analysis['summary']['manager_vs_mid']
    by_offset = {}
    for a in analysis['forecast']:
        for p in a['points']:
            by_offset.setdefault(p['offset'], []).append(Decimal(p['ratio']))
    curve = {str(k): str(sorted(v)[len(v) // 2]) for k, v in sorted(by_offset.items())}
    cases_with_points = sum(1 for a in analysis['forecast'] if a['points'])
    reproducible = cases_with_points >= 2 and len(curve) >= 5
    factors = Counter()
    for r in reports:
        for s in r['sections']:
            if s['key'] != 'judgment':
                continue
            for x in s['sentences']:
                for word in [
                    '생산원가',
                    '공급과잉',
                    '초과공급',
                    '수요',
                    '재고',
                    '정책',
                    'RSA',
                    '러시아',
                    '중국',
                    '일본',
                    '감산',
                    '이자율',
                    '달러',
                    'COVID',
                ]:
                    if word in x['text']:
                        factors[word] += 1
    return {
        'basis': 'UxC Mid 대비 비율(담당자 전망 ÷ UxC Mid)의 연차별 중앙값(곡선)',
        'pattern': pattern,
        'curve': curve,
        'cases_with_points': cases_with_points,
        'reproducible': reproducible,
        'method': (
            '기준선 = UxC Mid × 연차별 중앙 비율(작성 연도로부터 n년 뒤의 비율, 마지막 연차 뒤는 마지막 비율). '
            '담당자 전망은 기준선을 출발점으로, 전분기 담당자 전망과의 연속성과 판단근거를 함께 본다.'
            if reproducible
            else '재현 불가: 학습 재료가 적거나 전망표가 그림이라 비율을 정할 수 없다. 근거 서술과 전분기 전망 연속성만으로 작성한다.'
        ),
        'judgment_factors': factors.most_common(10),
        'weights_seen': [a['weights'] for a in analysis['forecast'] if a.get('weights')][-2:],
    }


def render(playbook: dict) -> str:
    market = playbook['market']
    f = playbook['format']
    lines = [
        f"# {market} 시장분석 보고서 작성 지침서 v{playbook['version']}",
        '',
        f"- 재료(지침용 학습 보고서): {', '.join(playbook['materials'])}",
        f"- 만든 방법: {playbook['generator']} (코드 분석. 사람이 이 문서를 고치면 새 버전이 된다)",
        '- 검증 쪽 보고서와 조정용 보고서는 재료가 아니다.',
        '',
        '## 1. 양식',
        f"최신 학습 보고서({', '.join(f['based_on'])}) 기준. 개조식 한국어, 문장 끝은 '~함/~전망/~예상'.",
        '',
        '| 순서 | 항목 | 구분 | 문장 수(평균) | 자주 쓴 소제목 |',
        '|---|---|---|---|---|',
    ]
    for i, key in enumerate(f['order'], 1):
        name, category = gold_mod.SECTIONS.get(key, (key, 'B'))
        lines.append(
            f"| {i} | {f['headings'].get(key, name)} | {category} | {f['sentences_per_section'].get(key, 0)} | {', '.join(f['subheadings'].get(key, []))} |"
        )
    lines += [
        '',
        '업무 실적·계획(C)은 내부 정보라 쓰지 않고 "담당자 입력"으로 비운다. ERI 등 data/에 없는 기관 전망 행도 비운다.',
        '',
    ]
    lines += [
        '## 2. 출처 대응표',
        '항목·대상별로 학습 보고서 수치가 정보지 어디에서 나왔는지(자동 대응, 많이 나온 순).',
        '',
    ]
    sm = playbook['source_map']
    lines.append(
        f"A영역 수치 {sm['a_numbers_total']}개 중 정보지에서 찾은 것 {sm['a_numbers_found']}개. 나머지는 정보지 밖(내부 정보·판단·추출 실패)."
    )
    lines += ['', '| 항목:대상 | 주 출처 |', '|---|---|']
    for key, sources in sm['by_subject'].items():
        lines.append(f"| {key} | {'; '.join(f'{s} ({n})' for s, n in sources)} |")
    lines += ['', '가격 전망표 UxC 행의 출처:', '']
    for key, sources in sm['projection_rows'].items():
        lines.append(f"- {key}: {'; '.join(f'{s} ({n}건)' for s, n in sources)}")
    c = playbook['conventions']
    lines += [
        '',
        '## 3. 표기 관례',
        f"- 자주 쓴 단위: {', '.join(f'{u}({n})' for u, n in c['units'])}",
        f"- 날짜 표기 형태(숫자는 9로 표시): {', '.join(f'{d}({n})' for d, n in c['date_forms'])}",
        f"- 가격 전망표: 단위 {c['forecast_unit']}, 연도 열 {c['forecast_years']}개. 정보지 값을 반올림해 쓴다(코드가 채움).",
        '- 정보지의 million SWU·thousand SWU는 천SWU로, 파운드는 M lb(천톤U3O8 병기)로 옮긴 사례가 많다. 환산은 코드 수치표의 값을 쓴다.',
        '',
        '## 4. 전망 조정 방식',
    ]
    a = playbook['adjustment']
    lines.append(f"- 분석 기준: {a['basis']}")
    for h in ['단기', '중기', '장기']:
        p = a['pattern'].get(h)
        if p:
            lines.append(f"- {h}: 중앙 비율 {p['median_ratio_to_mid']} (범위 {p['min']}~{p['max']}, {p['n']}개 연도)")
    if a.get('curve'):
        lines.append('- 연차별 중앙 비율: ' + ', '.join(f'{k}년 뒤 {v}' for k, v in a['curve'].items()))
    lines.append(f"- 방법: {a['method']}")
    if a['weights_seen']:
        lines.append(
            f"- 학습 보고서에 적힌 기관별 가중치(최근): {json.dumps(a['weights_seen'][-1], ensure_ascii=False)}"
        )
    lines.append(f"- 판단근거에 자주 쓴 요인: {', '.join(f'{w}({n})' for w, n in a['judgment_factors'])}")
    lines += [
        '',
        '## 5. 예시',
        f"작성 예시로 고정한 학습 보고서: {', '.join(playbook['examples'])} (작성 대상보다 앞선 분기만 실제 입력에 들어간다)",
        '',
    ]
    lines += [
        '## 6. 작성 요령 (사람이 보완하는 칸)',
        '- 이 칸은 비어 있다. 담당자가 덧붙인 요령은 다음 버전부터 프롬프트에 들어간다.',
        '',
    ]
    return '\n'.join(lines)


def generate(store: Store, market: str, created_by='코드 생성') -> dict:
    ensure(store)
    cases = materials(store, market)
    if not cases:
        raise PilotError('지침용 학습 보고서가 없습니다.', 'no_materials', 409)
    reports = [gold_mod.load(store, c['id']) for c in cases]
    analysis = sourcemap.build(store, market, [c['id'] for c in cases])
    playbook = {
        'market': market,
        'generator': PLAYBOOK_VERSION + ' / ' + sourcemap.MAP_VERSION + ' / ' + reports[0]['structurer_version'],
        'materials': [c['id'] for c in cases],
        'format': format_profile(reports),
        'source_map': analysis['summary'],
        'conventions': conventions(reports),
        'adjustment': adjustment(analysis, reports),
        'examples': [c['id'] for c in cases[-3:]],
        'cases': analysis['cases'],
        'forecast_points': analysis['forecast'],
    }
    return save(
        store, playbook, render_fn=render, created_by=created_by, origin='generated', note='학습 보고서 자동 분석'
    )


def save(store, playbook, *, render_fn=None, markdown=None, created_by, origin, note, parent_id=None) -> dict:
    ensure(store)
    market = playbook['market']
    with store.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        version = (conn.execute('SELECT max(version) FROM playbooks WHERE market=?', (market,)).fetchone()[0] or 0) + 1
        playbook = {**playbook, 'version': version}
        text = markdown if markdown is not None else render_fn(playbook)
        text = re.sub(r'(작성 지침서 v)\d+', lambda m: m.group(1) + str(version), text, count=1)
        pid = f'pb-{CODES[market]}-v{version}'
        folder = store.state / 'playbooks'
        write_json(folder / f'{pid}.json', playbook)
        (folder / f'{pid}.md').write_text(text, encoding='utf-8')
        conn.execute(
            'INSERT INTO playbooks VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
            (pid, market, version, now(), created_by, origin, parent_id, note, f'playbooks/{pid}', digest(text),
             json_text(playbook['materials']), playbook['generator']),
        )  # fmt: skip
        store.event('playbook_saved', pid, {'origin': origin, 'parent': parent_id, 'markdown_hash': digest(text)}, conn)
    return load(store, pid)


def edit(store: Store, market: str, markdown: str, editor: str, note: str) -> dict:
    editor, note = (editor or '').strip(), (note or '').strip()
    if not editor or len(note) < 3 or not isinstance(markdown, str) or not 50 <= len(markdown) <= 60_000:
        raise PilotError('편집자, 변경 이유(3자 이상), 본문(50자 이상)을 입력하세요.', 'invalid_playbook_edit')
    parent = latest(store, market)
    structured = {k: v for k, v in parent.items() if k not in {'markdown', 'record', 'version'}}
    return save(
        store,
        structured,
        markdown=markdown,
        created_by=editor,
        origin='edited',
        note=note,
        parent_id=parent['record']['id'],
    )


def load(store: Store, playbook_id: str) -> dict:
    ensure(store)
    rows = store.rows('SELECT * FROM playbooks WHERE id=?', (playbook_id,))
    if not rows:
        raise PilotError('지침서를 찾을 수 없습니다.', 'not_found', 404)
    row = rows[0]
    folder = store.state / row['path']
    data = json.loads(folder.with_suffix('.json').read_text(encoding='utf-8'))
    data['markdown'] = folder.with_suffix('.md').read_text(encoding='utf-8')
    if digest(data['markdown']) != row['markdown_hash']:
        raise PilotError('지침서 파일이 저장 후 바뀌었습니다.', 'playbook_changed', 409)
    data['record'] = row
    return data


def latest(store: Store, market: str) -> dict:
    ensure(store)
    rows = store.rows('SELECT id FROM playbooks WHERE market=? ORDER BY version DESC LIMIT 1', (market,))
    if not rows:
        raise PilotError(f'{market} 지침서가 없습니다. playbook 명령으로 먼저 만드세요.', 'playbook_missing', 409)
    return load(store, rows[0]['id'])


def history(store: Store, market: str) -> list[dict]:
    ensure(store)
    return store.rows(
        'SELECT id,market,version,created_at,created_by,origin,parent_id,note,generator FROM playbooks WHERE market=? ORDER BY version DESC',
        (market,),
    )


def diff(store: Store, a: str, b: str) -> str:
    left, right = load(store, a), load(store, b)
    return '\n'.join(
        difflib.unified_diff(left['markdown'].splitlines(), right['markdown'].splitlines(), a, b, lineterm='', n=1)
    )


def baseline(playbook: dict, uxc_mid: dict[str, str], start_year: int) -> dict[str, str]:
    """Code baseline for the 담당자 전망: UxC Mid × the field's median ratio for the horizon."""
    curve = playbook['adjustment'].get('curve') or {}
    pattern = playbook['adjustment']['pattern']
    out = {}
    last = str(max((int(k) for k in curve), default=0))
    for year, value in uxc_mid.items():
        offset = int(year) - start_year
        ratio = curve.get(str(offset)) or (curve.get(last) if curve and offset > int(last) else None)
        if ratio is None:
            ratio = pattern.get(sourcemap.horizon(offset), {}).get('median_ratio_to_mid')
        if ratio is None:
            continue
        v = Decimal(value) * Decimal(ratio)
        out[year] = str(
            v.quantize(Decimal('1') if Decimal(value) == Decimal(value).to_integral_value() else Decimal('0.01'))
        )
    return out


def new_id() -> str:
    return os.urandom(4).hex()
