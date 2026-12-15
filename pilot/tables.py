"""Bulletin tables from the stored PDF layout text: rows and columns as numbers, with page and source line.

1단계 범위는 가격 전망표와 거래 통계표다(수급표는 2단계). No model is used. A row is `aligned` only when its
values could be placed in header columns without guessing: either the value count equals the column count,
or every value sits under a distinct header column by character position. Unaligned rows keep their raw
values and source line so a reader (or the writer's number check) can still use them, never a guessed cell.
"""

from __future__ import annotations

import json
import re
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from .store import PilotError, Store, digest, write_json

TABLES_VERSION = 'bulletin-tables-8'
TITLE = re.compile(r'^\s*Table\s+((?:[A-Z]-)?\d+)\.\s+(\S.*?)\s*$')
VALUE = re.compile(r'^(?:\(?[-−]?\$?[-−]?\d[\d,]*(?:\.\d+)?%?\)?|[Ww]|n/?a|N/?A|[-–—])$')
YEAR = re.compile(r'^(?:19|20)\d{2}$')
PERIOD = re.compile(r'^(?:[1-4]Q|Q[1-4]|Total|Year|Yr\.?|H[12]|[1-4]H)$')
REGION = re.compile(r'^(?:U\.S\.|Non-U\.S\.|NA|EU|Total)$')
KINDS = [
    ('price_projection', re.compile(r'Price Projections?|Price Projection Scenarios', re.I)),
    ('spot_stats', re.compile(r'Spot (?:Conversion )?Market (?:Summary )?Statistics|Spot Market Transactions', re.I)),
    ('lt_contracts', re.compile(r'Long-Term .*Contract(?:s|ing)|Contracts Summary', re.I)),
    ('indicators', re.compile(r'Indicators', re.I)),
    # 2단계: 수급표
    (
        'requirements',
        re.compile(r'Requirements (?:Volume )?Estimate|Unfilled .*Requirements|Requirements Forecast', re.I),
    ),
    ('demand', re.compile(r'Demand Forecasts?', re.I)),
    ('supply', re.compile(r'Supply|Production|Capacit', re.I)),
]


def tokens(line: str) -> list[tuple[str, int, int]]:
    return [(m.group(), m.start(), m.end()) for m in re.finditer(r'\S+', line)]


def number(raw: str) -> Decimal | None:
    text = raw.strip('()').replace('$', '').replace(',', '').replace('−', '-').lstrip('+').rstrip('%')
    if not re.fullmatch(r'-?\d+(?:\.\d+)?', text):
        return None
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


def round_half_up(value: Decimal, places: int) -> Decimal:
    return value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def split_row(line: str):
    """Label and the trailing run of value tokens. Labels may contain digits ('High 90% Band')."""
    parts = tokens(line)
    end = len(parts)
    while end and VALUE.match(parts[end - 1][0]):
        end -= 1
    values = parts[end:]
    label = ' '.join(t for t, _, _ in parts[:end]).strip()
    return label, values


def header_columns(lines: list[str], index: int):
    """Column names and centres for a header line, combining a year group line above quarter headers."""
    parts = tokens(lines[index])
    years = [p for p in parts if YEAR.match(p[0])]
    periods = [p for p in parts if PERIOD.match(p[0])]
    if len(years) >= 3 and len(years) >= len(parts) - 2:
        names = [t for t, _, _ in years]
        first = int(names[0])
        expected = [str(first + i) for i in range(len(names))]
        wrong = [i for i, (a, b) in enumerate(zip(names, expected)) if a != b]
        if len(wrong) == 1 and names[-1] == expected[-1]:
            # A single typo in a running year header (CMO 2020-12 Table 7 prints 2021 for 2031). Keep the
            # sequence; otherwise the duplicate name would silently overwrite the real 2021 cell.
            names = expected
        return [(n, (s + e) / 2) for n, (_, s, e) in zip(names, years)]
    if len(periods) >= 3:
        groups = []
        for back in range(index - 1, max(index - 4, -1), -1):
            found = [p for p in tokens(lines[back]) if YEAR.match(p[0])]
            if found and len(found) == len(tokens(lines[back])):
                groups = found
                break
        columns = []
        for t, s, e in periods:
            centre = (s + e) / 2
            if groups:
                # A quarter belongs to the nearest year group starting at or before it (groups are wide).
                owner = min(groups, key=lambda g: abs((g[1] + g[2]) / 2 - centre))
                left = [g for g in groups if g[1] <= e + 2]
                owner = left[-1] if left and abs((left[-1][1] + left[-1][2]) / 2 - centre) > 0 else owner
                columns.append((f'{owner[0]} {t}', centre))
            else:
                columns.append((t, centre))
        return columns
    return None


def place(values, columns):
    """Assign value tokens to header columns. Returns (cells, aligned)."""
    if len(values) == len(columns):
        return {c[0]: v[0] for c, v in zip(columns, values)}, True
    cells, used = {}, set()
    for raw, s, e in values:
        centre = (s + e) / 2
        name, _ = min(columns, key=lambda c: abs(c[1] - centre))
        if name in used:
            return {}, False
        used.add(name)
        cells[name] = raw
    return cells, bool(cells)


def kind_of(title: str) -> str:
    for kind, pattern in KINDS:
        if pattern.search(title):
            return kind
    return 'other'


def page_tables(page_number: int, text: str) -> list[dict]:
    lines = text.splitlines()
    titles = [i for i, line in enumerate(lines) if TITLE.match(line) and '....' not in line]
    found = []
    for n, start in enumerate(titles):
        stop = titles[n + 1] if n + 1 < len(titles) else min(len(lines), start + 80)
        match = TITLE.match(lines[start])
        number_label, title = match.group(1), match.group(2)
        units = None
        header = None
        rows = []
        blank_run = 0
        for i in range(start + 1, stop):
            line = lines[i]
            if not line.strip():
                blank_run += 1
                if rows and blank_run >= 2:
                    break
                continue
            blank_run = 0
            if units is None and header is None and re.fullmatch(r'\s*\(.+\)\s*', line):
                units = line.strip()[1:-1]
                continue
            if header is None:
                columns = header_columns(lines, i)
                if columns:
                    header = {'line_no': i + 1, 'columns': [c for c, _ in columns], 'centres': columns, 'sub': False}
                continue
            if not header['sub']:
                header['sub'] = True
                regions = tokens(line)
                years = header['centres']
                if regions and all(REGION.match(t) for t, _, _ in regions) and len(regions) % len(years) == 0:
                    # Year groups split by region (EMO Table B-2: 2019 U.S. | 2019 Non-U.S. ...).
                    per = len(regions) // len(years)
                    columns = [(f'{years[k // per][0]} {t}', (a + b) / 2) for k, (t, a, b) in enumerate(regions)]
                    header.update({'columns': [c for c, _ in columns], 'centres': columns})
                    continue
            label, values = split_row(line)
            if not values or not label or len(values) < 2:
                if rows and not values and label and len(label) > 60:
                    break  # running text resumed
                continue
            cells, aligned = place(values, header['centres'])
            rows.append(
                {
                    'label': label,
                    'values': [v[0] for v in values],
                    'cells': cells if aligned else {},
                    'aligned': aligned,
                    'line_no': i + 1,
                    'line': line.rstrip(),
                }
            )
        if header and rows:
            found.append(
                {
                    'id': f'p{page_number}-t{number_label}',
                    'page': page_number,
                    'table': number_label,
                    'title': title,
                    'kind': kind_of(title),
                    'units': units,
                    'columns': header['columns'],
                    'rows': rows,
                }
            )
    return found


TOTAL_LINE = re.compile(r'^\s*((?:19|20)\d{2})\s+Total\s+([A-Za-z ]*?)(?:Equivalent)?\s*:\s*([\d,]+(?:\.\d+)?)\s*$')


def total_lines(page_number: int, text: str) -> list[dict]:
    """'2020 Total SWU Equivalent: 712,000' lines under spot transaction tables (no year header to parse)."""
    out = []
    if not re.search(r'Spot (?:Market )?Transactions', text):
        return out
    for i, line in enumerate(text.splitlines()):
        m = TOTAL_LINE.match(line)
        if m:
            out.append({'page': page_number, 'year': m.group(1), 'what': (m.group(2) or '').strip(), 'raw': m.group(3),
                        'line_no': i + 1, 'line': line.strip()})  # fmt: skip
    return out


def extract(store: Store, source_id: str) -> dict:
    """Parse every titled table of one extracted PDF. Cached by the snapshot's text hash."""
    doc = store.document(source_id)
    if doc['format'] != 'pdf' or doc['status'] != 'ready':
        raise PilotError('정제된 PDF만 표를 추출합니다.', 'not_ingested', 409)
    snapshot_path = store.state / 'extracted' / f'{source_id}.json'
    cache = store.state / 'tables' / f'{source_id}.json'
    if cache.exists():
        cached = json.loads(cache.read_text(encoding='utf-8'))
        if cached.get('text_hash') == doc['text_hash'] and cached.get('version') == TABLES_VERSION:
            return cached
    snapshot = json.loads(snapshot_path.read_text(encoding='utf-8'))
    tables, totals = [], []
    for page in snapshot['pages']:
        tables.extend(page_tables(page['page'], page['text']))
        totals.extend(total_lines(page['page'], page['text']))
    result = {
        'source_id': source_id,
        'title': doc['title'],
        'version': TABLES_VERSION,
        'text_hash': doc['text_hash'],
        'tables': tables,
        'totals': totals,
        'counts': {k: sum(t['kind'] == k for t in tables) for k in {t['kind'] for t in tables}},
    }
    result['hash'] = digest(json.dumps(tables, ensure_ascii=False, sort_keys=True))
    write_json(cache, result)
    return result


# Scenario rows the human reports copy into "UxC High/Mid/Low". 2026-11-15 진단(학습 보고서 전망표 ↔ 정보지 표 행,
# 반올림 일치 칸 수): 농축 9건 모두 'High/Mid/Low Price Midpoint'. 정광은 19Q1·19Q2가 'Constant $ Midpoint',
# 19Q3·19Q4가 Mid=Composite·Low=Low Price Midpoint로 시기마다 달랐고 20Q1 이후 전망표는 그림이라 확인 불가.
# 변환은 20Q2가 시나리오별 EU Midpoint, 20Q4(최근 학습분)가 Composite EU High/Midpoint/Low.
# 아래는 가장 최근 학습분 기준의 1단계 기본값이며, 2단계 출처 대응표에서 확정한다.
# 3단계(2026-11-15): 검증 입력 정보지 EMO 2022-Q3의 'HighPrice Midpoint'(PDF 추출 띄어쓰기 누락)와 2026 CMO의
# 'Midpt' 약어를 허용하도록 행 이름 패턴만 넓혔다(사람 보고서와 무관한 입력 표기 차이).
PROJECTION_ROWS = {
    '농축': {
        'UxC High': r'^High\s*Price\s*Midpoint$',
        'UxC Mid': r'^Mid\s*Price\s*Midpoint$',
        'UxC Low': r'^Low\s*Price\s*Midpoint$',
    },
    # 정광(2026-11-15 기준 재고정): 명목 시나리오별 Price Midpoint. 첫 기준 고정(frz-330641a1a1e5)은 조정용 URA-20Q3·21Q1에
    # 맞춘 불변 달러(Constant $ Midpoint)였으나 검증 기간 사람 보고서 7건 중 6건이 명목 Mid Price Midpoint였다.
    # 지침용 URA-20Q1의 High·Low도 명목 Price Midpoint였다. 검증 결과를 보고 고친 것이라 재검증은 블라인드가 아니다.
    '정광': {
        'UxC High': ('High Price Scenario', r'^High\s*Price\s*Midpoint$'),
        'UxC Mid': ('Mid Price Scenario', r'^Mid\s*Price\s*Midpoint$'),
        'UxC Low': ('Low Price Scenario', r'^Low\s*Price\s*Midpoint$'),
    },
    '변환': {
        'UxC High': r'^Composite EU High$',
        'UxC Mid': r'^Composite EU Mid(?:point|pt\.?)$',
        'UxC Low': r'^Composite EU Low$',
    },
}
DECIMALS = {'농축': 0, '정광': 0, '변환': 2}


def projection_rows(result: dict, market: str) -> dict:
    """UxC scenario rows as {label: {year: {'raw','value','rounded','page','table','line'}}}."""
    wanted = PROJECTION_ROWS.get(market, {})
    places = DECIMALS.get(market, 0)
    out = {}
    # Prefer the scenario tables in the forecast chapter; the appendix repeats the same numbers.
    tables = sorted(
        (t for t in result['tables'] if t['kind'] == 'price_projection'),
        key=lambda t: (t['table'].count('-'), t['page']),
    )
    for label, pattern in wanted.items():
        title_pattern = None
        if isinstance(pattern, tuple):  # (table title, row label): the same row name appears in each scenario table
            title_pattern, pattern = pattern
        for table in tables:
            if title_pattern and not re.search(title_pattern, table['title']):
                continue
            row = next((r for r in table['rows'] if re.match(pattern, r['label']) and r['aligned']), None)
            if not row:
                continue
            cells = {}
            for year, raw in row['cells'].items():
                value = number(raw)
                if value is None or not YEAR.match(year):
                    continue
                cells[year] = {
                    'raw': raw,
                    'value': str(value),
                    'rounded': str(round_half_up(value, places)),
                    'page': table['page'],
                    'table': table['title'],
                    'table_id': table['id'],
                    'line': row['line'],
                }
            if cells:
                out[label] = cells
                break
    return out


def find_row_sources(result: dict, values: dict[str, str], places: int) -> list[dict]:
    """Diagnostic: projection rows whose rounded values equal a report row (year -> value text)."""
    matches = []
    targets = {y: number(v) for y, v in values.items() if number(v) is not None}
    if not targets:
        return matches
    for table in result['tables']:
        if table['kind'] != 'price_projection':
            continue
        for row in table['rows']:
            if not row['aligned']:
                continue
            hit = 0
            for year, target in targets.items():
                value = number(row['cells'].get(year, ''))
                if value is not None and round_half_up(value, places) == round_half_up(target, places):
                    hit += 1
            if hit:
                matches.append(
                    {
                        'table': table['title'],
                        'page': table['page'],
                        'label': row['label'],
                        'hits': hit,
                        'of': len(targets),
                    }
                )
    return sorted(matches, key=lambda m: -m['hits'])[:5]
