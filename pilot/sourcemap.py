"""출처 대응표와 전망 조정 분석 (2-1). 모델을 쓰지 않는다.

For every number in a training report's A sections, find where it is in the paired bulletin: a table cell
(title, row, column, page) or a paragraph (block, page, section). A number found nowhere is "정보지 밖".
This decides A/B/C per case. The forecast analysis compares the 담당자 전망 row with the UxC rows.
"""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from decimal import Decimal

from . import gold as gold_mod
from . import tables
from .scoring import dec, factor_of, step
from .store import Store

MAP_VERSION = 'sourcemap-1'
YEAR_RANGE = re.compile(r',? ?(?:19|20)\d{2}-(?:19|20)\d{2}\d?$')
SUMMARY_PAGES = 8  # executive summary sits before the table of contents


def bulletin_index(store: Store, source_id: str, market: str) -> list[dict]:
    """Every number in a bulletin with its location: table cells first, then paragraphs."""
    result = tables.extract(store, source_id)
    index = []
    for table in result['tables']:
        scale = tables_scale(table)
        for row in table['rows']:
            pairs = row['cells'].items() if row['aligned'] else enumerate(row['values'])
            for column, raw in pairs:
                value = tables.number(raw)
                if value is None:
                    continue
                index.append(
                    {'raw': value, 'base': value * scale, 'kind': 'table', 'table': table['title'], 'table_kind': table['kind'],
                     'label': row['label'], 'column': str(column), 'page': table['page']}
                )  # fmt: skip
    for total in result.get('totals', []):
        value = tables.number(total['raw'])
        index.append({'raw': value, 'base': value, 'kind': 'table', 'table': 'Spot Market Transactions', 'table_kind': 'spot_total',
                      'label': f"{total['year']} Total", 'column': total['year'], 'page': total['page']})  # fmt: skip
    for block in store.rows(
        "SELECT id,page,section,text FROM blocks WHERE source_id=? AND kind='paragraph' ORDER BY ordinal", (source_id,)
    ):
        for n in gold_mod.extract_numbers(block['text'], market):
            value, base = dec(n['value']), dec(n['canonical_value'])
            if value is None:
                continue
            index.append(
                {'raw': value, 'base': base if base is not None else value, 'kind': 'paragraph', 'block_id': block['id'],
                 'page': block['page'], 'section': block['section'][:80], 'summary': (block['page'] or 99) <= SUMMARY_PAGES}
            )  # fmt: skip
    return index


def tables_scale(table: dict) -> Decimal:
    text = ' '.join([table.get('units') or '', table['title']]).lower()
    if 'thousand' in text or re.search(r"[‘'’]000", text):
        return Decimal(1000)
    if 'million' in text:
        return Decimal(10**6)
    return Decimal(1)


def locate(n: dict, index: list[dict], market: str) -> dict | None:
    value, canon = dec(n['value']), dec(n['canonical_value'])
    if value is None:
        return None
    tol_raw = step(n['value'], Decimal(1), n.get('approx', False)) / 2
    tol_canon = step(n['value'], factor_of(n, market), n.get('approx', False)) / 2
    exact, near = [], []
    for loc in index:
        if loc['raw'] == value or (canon is not None and loc['base'] == canon):
            exact.append(loc)
        elif abs(loc['raw'] - value) <= tol_raw or (canon is not None and abs(loc['base'] - canon) <= tol_canon):
            near.append(loc)
    pool = exact or near
    if not pool:
        return None
    from .scoring import subject_group

    preferred = PREFERRED.get(subject_group(n.get('subject')), set())

    def score(loc):
        points = 0
        if loc['kind'] == 'table':
            points += 3 if loc['table_kind'] in preferred else 1 if loc['table_kind'] in RELEVANT else -3
        else:
            points += 2 if loc.get('summary') else 0
        return points

    pool.sort(key=lambda loc: (-score(loc), loc['page'] or 999))
    best = dict(pool[0])
    small = value == value.to_integral_value() and abs(value) < 100
    if score(pool[0]) <= 0 and small:
        return None  # a small integer that only appears in an unrelated table or deep in the text is not a source
    best['match'] = 'exact' if exact else 'rounded'
    best['candidates'] = len(pool)
    return {k: (str(v) if isinstance(v, Decimal) else v) for k, v in best.items()}


PREFERRED = {
    'price': {'spot_stats', 'indicators', 'price_projection'},
    'volume': {'spot_stats', 'spot_total', 'lt_contracts'},
    'requirement': {'requirements', 'demand'},
    'supply': {'supply'},
}
RELEVANT = set().union(*PREFERRED.values())


def case_map(store: Store, case: dict) -> dict:
    report = gold_mod.load(store, case['id'])
    index = bulletin_index(store, case['pdf_id'], case['market']) if case['pdf_id'] else []
    rows = []
    for section in report['sections']:
        if section['key'] not in {'market', 'supply_demand', 'price_outlook', 'judgment', 'implications'}:
            continue
        for sentence in section['sentences']:
            for n in sentence['numbers']:
                if n['kind'] != 'quantity':
                    continue
                where = locate(n, index, case['market'])
                rows.append(
                    {'section': section['key'], 'sentence_id': sentence['id'], 'raw': n['raw'], 'subject': n.get('subject'),
                     'subheading': sentence.get('subheading'), 'found': bool(where), 'where': where,
                     'class': 'A' if where else ('B' if section['key'] in {'judgment', 'price_outlook', 'implications'} else '정보지 밖')}
                )  # fmt: skip
    projection = []
    if index:
        result = tables.extract(store, case['pdf_id'])
        for row in report['forecast']['rows']:
            if row['category'] != 'A' or not row['values']:
                continue
            places = max((len(v.split('.')[1]) if '.' in v else 0) for v in row['values'].values())
            matches = tables.find_row_sources(result, row['values'], places)
            projection.append(
                {'source': row['source'], 'group': row.get('group'), 'best': matches[0] if matches else None}
            )
    return {
        'case_id': case['id'],
        'period': case['period'],
        'input': case['pdf_id'],
        'numbers': rows,
        'projection': projection,
    }


def forecast_analysis(report: dict) -> dict | None:
    rows = report['forecast']['rows']
    by = {(r['source'], r.get('group') or ''): r for r in rows}
    manager = next((r for r in rows if r['source'] == '담당자 전망'), None)
    mid = next(
        (
            r
            for r in rows
            if r['source'].startswith('UxC') and 'Mid' in r['source'] and r.get('group') in (None, '', '현물')
        ),
        None,
    )
    if not manager or not mid:
        return None
    years = sorted(set(manager['values']) & set(mid['values']))
    if not years:
        return None
    start = int(report['period'][:4])
    points = []
    for y in years:
        m, u = dec(manager['values'][y]), dec(mid['values'][y])
        if m is None or u is None or u == 0:
            continue
        points.append({'year': y, 'offset': int(y) - start, 'manager': str(m), 'mid': str(u), 'diff': str(m - u),
                       'ratio': str((m / u).quantize(Decimal('0.001')))})  # fmt: skip
    low = next((r for r in rows if r['source'].endswith('Low') and r.get('group') == mid.get('group')), None)
    high = next((r for r in rows if r['source'].endswith('High') and r.get('group') == mid.get('group')), None)
    inside = sum(
        1
        for p in points
        if low and high and p['year'] in low['values'] and p['year'] in high['values']
        and dec(low['values'][p['year']]) <= Decimal(p['manager']) <= dec(high['values'][p['year']])
    )  # fmt: skip
    weighted = by.get(('가중평균', ''))
    weights = {r['source']: r['extras'] for r in rows if r.get('extras')}
    return {
        'period': report['period'],
        'points': points,
        'inside_low_high': inside,
        'weighted_row': bool(weighted),
        'weights': {
            k: v for k, v in weights.items() if any('가중' in key or '%' in str(val) for key, val in v.items())
        },
    }


def horizon(offset: int) -> str:
    return '단기' if offset <= 1 else '중기' if offset <= 5 else '장기'


def summarize(maps: list[dict], analyses: list[dict]) -> dict:
    """Field-level 출처 대응표 and adjustment pattern from the per-case results."""
    by_source = defaultdict(Counter)
    found = total = 0
    for m in maps:
        for r in m['numbers']:
            if r['section'] not in {'market', 'supply_demand'}:
                continue
            total += 1
            found += r['found']
            key = f"{r['section']}:{r['subject'] or r['subheading'] or '기타'}"
            where = r['where']
            if where and where['kind'] == 'table':
                label = '표: ' + YEAR_RANGE.sub('', where['table'])  # 'Spot Market Statistics, 2018-2019' → one table
            elif where:
                label = '문단: ' + where['section']
            else:
                label = '정보지 밖'
            by_source[key][label] += 1
    projection = defaultdict(Counter)
    for m in maps:
        for p in m['projection']:
            if p['best']:
                projection[f"{p['source']} {p['group'] or ''}".strip()][
                    f"{p['best']['label']} ← {p['best']['table'][:70]}"
                ] += 1
    by_horizon = defaultdict(list)
    for a in analyses:
        for p in a['points']:
            by_horizon[horizon(p['offset'])].append(Decimal(p['ratio']))
    pattern = {}
    for h, ratios in by_horizon.items():
        ratios.sort()
        pattern[h] = {'n': len(ratios), 'median_ratio_to_mid': str(ratios[len(ratios) // 2]),
                      'min': str(ratios[0]), 'max': str(ratios[-1])}  # fmt: skip
    return {
        'version': MAP_VERSION,
        'a_numbers_found': found,
        'a_numbers_total': total,
        'by_subject': {k: v.most_common(3) for k, v in sorted(by_source.items())},
        'projection_rows': {k: v.most_common(3) for k, v in projection.items()},
        'manager_vs_mid': pattern,
    }


def build(store: Store, market: str, case_ids: list[str]) -> dict:
    maps, analyses = [], []
    for case_id in case_ids:
        case = store.report_case(case_id)
        maps.append(case_map(store, case))
        a = forecast_analysis(gold_mod.load(store, case_id))
        if a:
            analyses.append({'case_id': case_id, **a})
    return {'market': market, 'cases': maps, 'forecast': analyses, 'summary': summarize(maps, analyses)}


def dumps(value) -> str:
    return json.dumps(value, ensure_ascii=False, default=str)
