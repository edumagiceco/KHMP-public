"""Human report structuring (정답 구조화): sections, sentences, numbers and the price forecast table.

Rule-based on purpose: no model call, so the structurer is free, deterministic and can be frozen as code for
stage 3. It reads the stored extraction snapshot: the pyhwp HTML (container path) in document order, or the
ieumoffice text with pipe tables (host path). Section classification uses the report's numbered headings.
Every forecast table is checked by code (numeric cell count, value count per row = year columns).
"""

from __future__ import annotations

import json
import re
from decimal import Decimal, InvalidOperation

from .hwp_linux import ordered_lines
from .store import PilotError, Store, digest, json_text, now, write_json

STRUCTURER_VERSION = 'gold-rules-7'

# 항목 구분: A 정보지 도출 / B 담당자 판단 / C 내부 정보 (design 3절)
SECTIONS = {
    'market': ('시장 동향', 'A'),
    'supply_demand': ('수요·공급 전망', 'A'),
    'price_outlook': ('가격 전망', 'B'),
    'judgment': ('담당자 전망 판단근거', 'B'),
    'implications': ('시사점', 'B'),
    'risk': ('리스크 분석', 'B'),
    'work_plan': ('업무 실적·계획', 'C'),
    'other': ('기타', 'B'),
}
SCORED_SECTIONS = ['market', 'supply_demand', 'price_outlook', 'judgment', 'implications']
HEADING = re.compile(r'^\s*([1-9])\s*\.\s*(\S.*)$')
MARKERS = '□○◦⚪▪☐•‣∙ㅇ○◦⚪□■▪•'
JUDGMENT_HINT = re.compile(
    r'^\((?:공통|단기|중기|장기|중단기|상승안|하락안)|^(?:단기|중기|장기)\s*전망|판단근거|전망\s*사유'
)
YEAR_CELL = re.compile(r"^[’'‘]?(\d{2}|(?:19|20)\d{2})(?:년)?$")
NUMERIC_CELL = re.compile(r'^[+\-−]?\$?\d[\d,]*(?:\.\d+)?%?$|^[-–—]$')

UNIT_PATTERN = (
    r'US\$/kgU|\$/kgU|US\$/lb|\$/lb|US\$/SWU|\$/SWU|US\$|\$|천\s?SWU|백만\s?SWU|million SWU|SWU|'
    r'천\s?톤\s?U3O8|천\s?톤U|천\s?톤|톤\s?U3O8|톤U|톤|M\s?파운드|백만\s?파운드|M\s?lb|Mlb|mil|M|'
    r'건|%|w/o|kgU|lb|년|월|분기|개월|개社|개사|개|일|차|배'
)
NUMBER = re.compile(
    r"(?<![\w’'‘.])(?P<pre>US\$|\$)?\s?(?P<num>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?:\s(?!\$\s?\d|US\$\s?\d))?(?P<unit>"
    + UNIT_PATTERN
    + r")?(?![\w.])?"
)
DATE_UNITS = {'년', '월', '분기', '개월', '일', '차'}
SUBJECTS = [
    '현물가격', '현물가', '장기가격', '장기가', '현물거래량', '장기거래량', '거래량', '현물', '장기', '확보 필요량',
    '미확보량', '확보량', '수요', '공급', '생산', '재고', '설비', '용량', '가격', '계약', '폐기농축도',
]  # fmt: skip


def canonical_unit(unit: str | None, market: str) -> tuple[str | None, Decimal]:
    """(canonical unit, factor) so 712천SWU and 0.712 million SWU compare equal."""
    if not unit:
        return None, Decimal(1)
    u = unit.replace(' ', '')
    per = {'농축': 'SWU', '정광': 'lb', '변환': 'kgU'}.get(market, '')
    table = {
        '천SWU': ('SWU', 1000), '백만SWU': ('SWU', 10**6), 'millionSWU': ('SWU', 10**6), 'SWU': ('SWU', 1),
        '천톤U3O8': ('tU3O8', 1000), '톤U3O8': ('tU3O8', 1), '천톤U': ('tU', 1000), '톤U': ('tU', 1),
        '천톤': ('t', 1000), '톤': ('t', 1), 'M파운드': ('lb', 10**6), '백만파운드': ('lb', 10**6),
        'Mlb': ('lb', 10**6), 'mil': ('lb', 10**6), 'M': ('lb', 10**6), 'lb': ('lb', 1), 'kgU': ('tU', Decimal('0.001')),
        '건': ('count', 1), '%': ('%', 1), 'w/o': ('w/o', 1), '개': ('count', 1), '개社': ('count', 1), '개사': ('count', 1),
        '배': ('times', 1),
    }  # fmt: skip
    if u in {'US$', '$'}:
        return f'USD/{per}' if per else 'USD', Decimal(1)
    if u.startswith(('US$/', '$/')):
        return 'USD/' + u.split('/', 1)[1], Decimal(1)
    name, factor = table.get(u, (u, 1))
    return name, Decimal(factor)


def to_decimal(text: str) -> Decimal | None:
    try:
        return Decimal(text.replace(',', '').replace('−', '-'))
    except InvalidOperation:
        return None


def extract_numbers(text: str, market: str) -> list[dict]:
    found = []
    for m in NUMBER.finditer(text):
        raw_num = m.group('num')
        value = to_decimal(raw_num)
        if value is None:
            continue
        start = m.start('num')
        before = text[max(0, start - 2) : start]
        if re.search(r'[A-Za-z]-$', before) or re.search(r'[A-Za-z]$', before):
            continue  # COVID-19, U3O8: part of a name, not a quantity
        unit = m.group('unit')
        currency = m.group('pre')
        if unit in {'$', 'US$'} and currency:
            unit = None
        if unit in {'M'} and not re.match(r'\s?(?:lb|파운드)', text[m.end() : m.end() + 4]) and market != '정광':
            unit = None
        kind = 'quantity'
        if unit in DATE_UNITS or re.search(r"[’'‘]$", before) or re.search(r'\dQ$|Q$', text[max(0, start - 1) : start]):
            kind = 'date'
        elif re.match(r'Q\d{2}', text[m.end('num') : m.end('num') + 3]) or re.fullmatch(r'(?:19|20)\d{2}', raw_num):
            kind = 'date'
        elif not unit and not currency:
            kind = 'bare'
        shown_unit = currency if currency and not unit else unit
        if currency and unit and unit not in {'$', 'US$'}:
            shown_unit = currency + unit if unit.startswith('/') else unit
        canon, factor = canonical_unit(currency if currency and not unit else unit, market)
        if currency and unit and unit.startswith(('US$', '$')) is False and unit in {'%'}:
            canon, factor = canonical_unit(unit, market)
        head = text[: m.start()]
        subject = next((s for s in sorted(SUBJECTS, key=len, reverse=True) if s in head[-30:]), None)
        found.append(
            {
                'raw': m.group().strip(),
                'value': str(value),
                'unit': shown_unit,
                'canonical_unit': canon,
                'canonical_value': str(value * factor),
                'kind': kind,
                'subject': subject,
                'approx': '약' in head[-12:],
            }
        )
    return found


def items_from_snapshot(snapshot: dict) -> list[dict]:
    page = snapshot['pages'][0]
    if page.get('conversion_html'):
        return ordered_lines(page['conversion_html'])
    items, table = [], None
    for line in page['text'].splitlines():
        if ' | ' in line or line.strip().startswith('|'):
            row = [c.strip() for c in line.split('|')]
            if table is None:
                table = {'kind': 'table', 'rows': []}
                items.append(table)
            table['rows'].append(row)
            continue
        table = None
        if line.strip():
            items.append({'kind': 'line', 'text': ' '.join(line.split())})
    return items


def section_key(title: str) -> str:
    t = title.replace(' ', '')
    if '시장동향' in t and '전망' in t:
        return 'market'
    if '시장동향' in t:
        return 'market'
    if '가격' in t and '전망' in t:
        return 'price_outlook'
    if '가격동향' in t:
        return 'market'
    if '수요' in t or '공급' in t or '시장전망' in t or '향후전망' in t or '시장이슈' in t:
        return 'supply_demand'
    if '시사점' in t or '결론' in t:
        return 'implications'
    if '리스크' in t:
        return 'risk'
    if '업무' in t:
        return 'work_plan'
    return 'other'


def strip_marker(text: str) -> tuple[str, str]:
    text = text.strip()
    marker = ''
    while text and (text[0] in MARKERS or text[0] in '-*☞※⇒' or '\uf000' <= text[0] <= '\uf8ff'):
        marker += text[0]
        text = text[1:].strip()
    return marker, text


def year_of(cell: str) -> str | None:
    m = YEAR_CELL.match(cell.strip())
    if not m:
        return None
    y = m.group(1)
    return y if len(y) == 4 else str(2000 + int(y))


def source_of(label: str) -> tuple[str, str]:
    """(normalised source, category)."""
    flat = label.replace(' ', '')
    if 'UxC' in label or 'UXC' in label.upper():
        scenario = next((s for s in ['High', 'Mid', 'Low', 'Composite', 'Base'] if s.lower() in label.lower()), '')
        region = next((r for r in ['EU', 'NA'] if re.search(rf'(?<![A-Za-z]){r}(?![A-Za-z])', label)), '')
        return ' '.join(x for x in ['UxC', region, scenario] if x), 'A'
    for name in ['ERI', 'NAC', 'Tradetech', 'TradeTech', 'CRU', 'BMO', 'BOA']:
        if name.lower() in label.lower():
            return name.replace('TradeTech', 'Tradetech'), 'C'
    if '담당자' in flat or '최종전망' in flat and '차이' not in flat:
        return '담당자 전망', 'B'
    if '차이' in flat:
        return '차이', 'B'
    if '가중평균' in flat or '종합' in flat or '평균' in flat:
        return '가중평균', 'B'
    if '사유' in flat or '근거' in flat:
        return '전망 사유', 'B'
    return label.strip(), 'B'


def parse_year_table(rows: list[list[str]], context: str | None = None) -> dict | None:
    """A table whose header has ≥4 year cells: rows of (group, label, source, values by year, extras)."""
    header_index = next((i for i, r in enumerate(rows[:3]) if sum(bool(year_of(c)) for c in r) >= 4), None)
    if header_index is None:
        return None
    header = rows[header_index]
    year_positions = [i for i, c in enumerate(header) if year_of(c)]
    years = [year_of(header[i]) for i in year_positions]
    before = [c for c in header[: year_positions[0]]]
    after = [c for c in header[year_positions[-1] + 1 :]]
    pre_extra = [c for c in before if c.strip() and not re.search(r'구\s*분|연도|보고서|시나리오|^$', c)]
    parsed, group, problems = [], None, []
    for row in rows[header_index + 1 :]:
        cells = [c.strip() for c in row]
        if not any(cells):
            continue
        label_cells = []
        k = 0
        # Leading non-numeric cells are the label (and a merged group such as 현물/장기). A row missing a
        # value cell keeps its label; the shortfall is reported as a value_count problem, never dropped.
        while k < len(cells) - 1 and not NUMERIC_CELL.match(cells[k]):
            label_cells.append(cells[k])
            k += 1
        rest = cells[k:]
        named = [c for c in label_cells if c]
        if not named:
            if any(len(c) > 30 for c in cells):
                problems.append({'type': 'note_row', 'text': ' '.join(c for c in cells if c)[:300]})
            continue
        if len(named) >= 2:
            group, label = named[0], named[-1]
        else:
            label = named[0]
            inner = re.search(r'\((현물|장기)\)', label)
            if inner:
                group = inner.group(1)
            elif label in {'현물', '장기'}:
                group = label
                if context and '담당자' in context:
                    label = '담당자 전망'
        extras = {}
        # A header cell before the years is an extra column only when the row has a cell for it. When the row holds
        # exactly one value per year, that header cell is the merged group name (CNV-22H1: '변환 수요 | 보고서 | ’22…'
        # over '직전(12월) | 60.6 | …'); reading it as a column shifted every value one year (gold-rules-6).
        row_extra = pre_extra if len([v for v in rest if v]) > len(years) else []
        if pre_extra and not row_extra and group is None and len(pre_extra) == 1:
            group = pre_extra[0]
        for name, raw in zip(row_extra, rest[: len(row_extra)]):
            extras[name] = raw
        rest = rest[len(row_extra) :]
        values = rest[: len(years)]
        for name, raw in zip(after, rest[len(years) :]):
            if raw:
                extras[name or 'extra'] = raw
        text_values = [v for v in values if v and not NUMERIC_CELL.match(v)]
        source, category = source_of(label)
        if text_values:
            parsed.append({'label': label, 'group': group, 'source': source, 'category': category,
                           'text': ' '.join(v for v in rest if v), 'values': {}, 'extras': extras})  # fmt: skip
            continue
        if len(values) != len(years):
            problems.append({'type': 'value_count', 'label': label, 'expected': len(years), 'found': len(values)})
        parsed.append(
            {
                'label': label,
                'group': group,
                'source': source,
                'category': category,
                'values': {y: v for y, v in zip(years, values) if v not in {'', '-', '–', '—'}},
                'extras': extras,
            }
        )
    numeric_cells = sum(
        1 for r in rows[header_index + 1 :] for c in r if NUMERIC_CELL.match(c.strip()) and c.strip() not in '-–—'
    )
    counted = sum(len(r['values']) for r in parsed) + sum(
        1 for r in parsed for v in r['extras'].values() if NUMERIC_CELL.match(v) and v not in '-–—'
    )
    return {
        'years': years,
        'rows': parsed,
        'problems': problems,
        'numeric_cells': numeric_cells,
        'parsed_cells': counted,
    }


def structure(snapshot: dict, case: dict, doc: dict, image_tables: dict | None = None) -> dict:
    market = case['market']
    items = items_from_snapshot(snapshot)
    sections: list[dict] = []
    current = None
    subheading = None
    tables, forecast_tables, images, checks = [], [], 0, []
    title = None
    unit_hint = None
    sentence_no = 0
    last_line = None

    last = {'sentence': None, 'target': None}

    def open_section(key, heading):
        nonlocal current, subheading
        name, category = SECTIONS[key]
        current = {'key': key, 'heading': heading, 'name': name, 'category': category, 'sentences': [], 'tables': []}
        sections.append(current)
        subheading = None
        last['sentence'] = last['target'] = None

    def judgment_section():
        nonlocal current
        target = next((s for s in sections if s['key'] == 'judgment'), None)
        if target is None:
            saved = current
            open_section('judgment', '(가격 전망 안의 판단근거)')
            target, current = current, saved
        return target

    def handle(text):
        nonlocal subheading, sentence_no
        marker, body = strip_marker(text)
        if not body:
            return
        boxed = '□' in marker or '\u25a1' in marker
        if boxed:
            head, sep, tail = body.partition(':')
            if sep and len(head) <= 22:
                subheading, body = head.strip(), tail.strip()
            elif len(body) <= 25 and not re.search(r'\d', body):
                subheading, body = body, ''
            else:
                m = re.match(r'^\(([^)]{1,12})\)\s*', body)
                subheading = m.group(1) if m else subheading
            last['sentence'] = None
        if not body:
            if current['key'] == 'price_outlook' and subheading and '판단근거' in subheading:
                open_section('judgment', subheading)
            return
        hinted = JUDGMENT_HINT.search(body) or (boxed and subheading and JUDGMENT_HINT.search(subheading))
        # gold-rules-2: an unmarked line continues the previous sentence (manual line break in HWP);
        # a ☞/※/* note belongs where the previous sentence went.
        if not marker and last['sentence'] is not None and not hinted:
            prev = last['sentence']
            prev['text'] = (prev['text'] + ' ' + body).strip()
            prev['numbers'] = extract_numbers(prev['text'], market)
            return
        if marker and set(marker) <= set('☞※*-⇒') and last['target'] is not None and not hinted:
            target = last['target']
        elif current['key'] == 'price_outlook' and (hinted or (subheading and JUDGMENT_HINT.search(subheading))):
            target = judgment_section()
        else:
            target = current
        sentence_no += 1
        sentence = {
            'id': f'S{sentence_no}',
            'text': body,
            'subheading': subheading,
            'numbers': extract_numbers(body, market),
        }
        target['sentences'].append(sentence)
        last['sentence'], last['target'] = sentence, target

    image_tables = image_tables or {}
    auto_tables = 0
    for item in items:
        if item['kind'] == 'image':
            record = image_tables.get(item['text'].split('/')[-1])
            if record and record['result']['is_table'] and current is not None:
                # gold-rules-4: 그림 표를 자동 판독한 결과(코드 점검 통과분)를 그림 자리의 표로 읽는다.
                auto_tables += 1
                item = {'kind': 'table', 'rows': [record['result']['header']] + record['result']['rows'],
                        'origin': 'image_auto', 'image': record['image'], 'image_sha256': record['image_sha256']}  # fmt: skip
            else:
                images += 1
                checks.append({'type': 'image', 'section': current['key'] if current else None, 'src': item['text']})
                continue
        if item['kind'] == 'table':
            rows = item['rows']
            if title is None and len(rows) <= 2 and '분석' in ''.join(rows[0]):
                title = ' '.join(c for c in rows[0] if c)
                continue
            if current is None:
                continue
            parsed = parse_year_table(rows, ' '.join(x for x in [subheading, last_line] if x))
            table_id = f'T{len(tables) + 1}'
            table = {'id': table_id, 'section': current['key'], 'rows': rows, 'unit': unit_hint}
            if item.get('origin'):
                table.update({k: item[k] for k in ['origin', 'image', 'image_sha256']})
            tables.append(table)
            current['tables'].append(table_id)
            is_forecast = (
                parsed
                and (
                    current['key'] in {'price_outlook', 'judgment'}
                    or any(r['source'].startswith('UxC') or r['source'] == '담당자 전망' for r in parsed['rows'])
                )
                and current['key'] not in {'supply_demand'}
            )
            if parsed and is_forecast:
                parsed['table_id'] = table_id
                if item.get('origin'):
                    for row in parsed['rows']:
                        row['origin'] = item['origin']
                parsed['unit'] = unit_hint
                forecast_tables.append(parsed)
                table['kind'] = 'forecast'
                for row in parsed['rows']:
                    if row.get('text'):
                        sentence_no += 1
                        sections_for = 'judgment'
                        target = next((s for s in sections if s['key'] == sections_for), None)
                        if target is None:
                            open_section('judgment', '(전망표 안의 판단근거)')
                            target = current
                        target['sentences'].append(
                            {'id': f'S{sentence_no}', 'text': row['text'], 'subheading': row['label'],
                             'numbers': extract_numbers(row['text'], market), 'from_table': table_id}
                        )  # fmt: skip
            else:
                table['kind'] = 'data' if parsed else 'text'
                if parsed:
                    table['parsed'] = parsed
                # Text-only tables (요약 박스, 업무계획 두 칸 표) become sentences of the current section.
                if not parsed:
                    # gold-rules-2: a short header row is not content; a row of plain cells is one sentence;
                    # cells holding ⚪/□ items (업무계획, 요약 박스) are split into their items.
                    pieces = []
                    for ri, row in enumerate(rows):
                        cells = [c for c in row if c.strip()]
                        if ri == 0 and len(rows) > 1 and cells and all(len(c) <= 14 for c in cells):
                            continue
                        if any(len(re.findall(r'[⚪□\uf077]', c)) >= 2 or '⚪' in c for c in cells):
                            for cell in cells:
                                pieces.extend(re.split(r'(?=⚪)|(?=\uf077)|(?=□)', cell))
                        elif cells:
                            pieces.append(' / '.join(strip_marker(c)[1] for c in cells))
                    for piece in pieces:
                        marker, text = strip_marker(piece)
                        if len(text) >= 4:
                            sentence_no += 1
                            current['sentences'].append(
                                {'id': f'S{sentence_no}', 'text': text, 'subheading': subheading,
                                 'numbers': extract_numbers(text, market), 'from_table': table_id}
                            )  # fmt: skip
                else:
                    for row in parsed['rows']:
                        for year, raw in row['values'].items():
                            value = to_decimal(raw.replace('$', '').rstrip('%'))
                            if value is None:
                                continue
                            canon, factor = canonical_unit(unit_hint, market) if unit_hint else (None, Decimal(1))
                            current.setdefault('table_numbers', []).append(
                                {'raw': raw, 'value': str(value), 'unit': unit_hint, 'canonical_unit': canon,
                                 'canonical_value': str(value * factor), 'kind': 'quantity',
                                 'subject': f"{row['label']} {year}", 'approx': False, 'table': table_id}
                            )  # fmt: skip
            unit_hint = None
            continue
        text = item['text']
        last_line = text
        heading = HEADING.match(text)
        if heading and (len(text) <= 45 or (':' in text and len(text) <= 90)) and not NUMBER.match(heading.group(2)):
            open_section(section_key(heading.group(2)), heading.group(2).strip())
            continue
        if current is None:
            if title is None and '분석' in text:
                title = text
            continue
        if text.startswith('단위') and len(text) < 30:
            unit_hint = text.split(':', 1)[-1].strip()
            continue
        for piece in re.split(r'\s(?=□\s?\S)', text):
            handle(piece)
    forecast = merge_forecast(forecast_tables, market)
    for t in forecast_tables:
        if t['problems']:
            checks.append({'type': 'forecast_table_problem', 'table': t['table_id'], 'problems': t['problems']})
        if t['numeric_cells'] != t['parsed_cells']:
            checks.append(
                {'type': 'forecast_cell_count', 'table': t['table_id'], 'numeric_cells': t['numeric_cells'],
                 'parsed_cells': t['parsed_cells']}
            )  # fmt: skip
    if not forecast['rows']:
        checks.append(
            {'type': 'forecast_missing',
             'detail': '가격 전망표를 찾지 못했습니다.' + (' 보고서에 그림(비트맵) 표가 있어 추출 불가, 수기 보정 필요' if images else '')}
        )  # fmt: skip
    if images:
        checks.append(
            {'type': 'images_present', 'count': images, 'detail': '그림으로 된 표·도표는 숫자로 추출하지 못합니다.'}
        )
    if auto_tables:
        checks.append(
            {
                'type': 'image_table_auto',
                'count': auto_tables,
                'detail': '그림 표를 모델이 판독해 자동 입력함(코드 점검 통과, 사람 대조 전)',
            }
        )
    for s in sections:
        s['present'] = bool(s['sentences'] or s['tables'])
    return {
        'case_id': case['id'],
        'source_id': doc['id'],
        'source_title': doc['title'],
        'source_text_hash': doc['text_hash'],
        'structurer_version': STRUCTURER_VERSION,
        'extractor': snapshot['extractor'],
        'market': market,
        'period': case['period'],
        'title': title,
        'kind': 'human',
        'sections': sections,
        'forecast': forecast,
        'tables': tables,
        'checks': checks,
    }


SCENARIOS = {'High', 'Mid', 'Low', 'Composite'}


def normalize_row(row: dict, market: str = '') -> dict:
    """gold-rules-5 (3단계, 검증 보고서 표 중심 양식): 행 이름과 묶음을 학습기와 같은 꼴로 맞춘다.

    - '직전 분석' 묶음 행은 지난 호 값이라 채점하지 않는다(category 'prev').
    - 묶음에 UxC나 '금번 분석'이 있는 High/Mid/Low/Composite 행은 UxC 시나리오 행(A)이다.
    - 묶음 이름은 '현물'·'장기'만 남긴다('현물 (EU)', '현물 UxC (EU)' → '현물').
    뜻이 모호한 행(변환 23년 '현물가/장기가', '기준/(공급충격시)')은 바꾸지 않고 B로 둔다.
    """
    group = row.get('group') or ''
    label = row['label'].strip()
    if '직전' in group or '직전' in label:
        return {**row, 'source': f"{row['source']} (직전 호)", 'category': 'prev', 'group': None}
    if label in SCENARIOS and ('UxC' in group or '금번' in group or (label == 'Composite' and '장기' in group)):
        # Composite는 High·Low 사이의 가운데 시나리오로, 학습기와 Agent의 'UxC Mid'(Composite EU Midpoint)와 같은 자리다.
        name = 'Mid' if label == 'Composite' else label
        row = {**row, 'source': f'UxC {name}', 'category': 'A'}
    if '현물' in group:
        row['group'] = '현물'
    elif '장기' in group:
        row['group'] = '장기'
    elif '금번' in group or 'UxC' in group:
        row['group'] = None
    if market and market != '변환' and row.get('category') == 'A':
        row['group'] = None  # 농축·정광은 현물/장기 묶음 없이 쓴다
    return row


def merge_forecast(tables: list[dict], market: str) -> dict:
    years, rows = [], []
    for t in tables:
        for y in t['years']:
            if y not in years:
                years.append(y)
        for r in t['rows']:
            if r.get('text'):
                continue
            rows.append(normalize_row({**r, 'table_id': t['table_id']}, market))
    unit = next((t['unit'] for t in tables if t.get('unit')), None) or {
        '농축': 'US$/SWU', '정광': 'US$/lb', '변환': 'US$/kgU'
    }.get(market)  # fmt: skip
    return {'years': sorted(years), 'rows': rows, 'unit': unit}


def summary_of(gold: dict) -> dict:
    return {
        'sections': {s['key']: len(s['sentences']) for s in gold['sections']},
        'numbers': sum(
            1 for s in gold['sections'] for x in s['sentences'] for n in x['numbers'] if n['kind'] == 'quantity'
        ),
        'forecast_rows': [
            r['source'] + (f" ({r['group']})" if r.get('group') else '') for r in gold['forecast']['rows']
        ],
        'forecast_years': gold['forecast']['years'],
        'checks': len(gold['checks']),
    }


def build(store: Store, case_id: str) -> dict:
    """Structure one training report and save it (DB row + JSON file). Validation reports are refused."""
    case = store.report_case(case_id)
    doc = store.scoring_reference(case_id)  # refuses VALID cases
    if doc['status'] != 'ready':
        raise PilotError(
            '사람 보고서 정제가 필요합니다. ingest-cases --scope train을 먼저 실행하세요.', 'not_ingested', 409
        )
    store.source_path(doc)
    snapshot = json.loads((store.state / 'extracted' / f"{doc['id']}.json").read_text(encoding='utf-8'))
    if snapshot['text_hash'] != doc['text_hash']:
        raise PilotError('정제 기록과 추출 파일이 다릅니다. 다시 정제하세요.', 'evidence_changed', 409)
    from . import image_tables

    gold = structure(snapshot, case, doc, image_tables.tables_for(store, case_id))
    gold['created_at'] = now()
    path = store.state / 'gold' / f'{case_id}.json'
    write_json(path, gold)
    with store.connect() as conn:
        conn.execute(
            'INSERT OR REPLACE INTO gold_reports VALUES(?,?,?,?,?,?,?,?)',
            (
                case_id,
                doc['id'],
                STRUCTURER_VERSION,
                doc['text_hash'],
                gold['created_at'],
                str(path.relative_to(store.state)),
                json_text(summary_of(gold)),
                json_text(gold['checks']),
            ),
        )
        store.event('gold_structured', case_id, {'version': STRUCTURER_VERSION, 'hash': digest(json_text(gold))}, conn)
    return gold


def load(store: Store, case_id: str) -> dict:
    """A stored training gold report. Validation cases are refused before any file is read."""
    store.scoring_reference(case_id)
    rows = store.rows('SELECT * FROM gold_reports WHERE case_id=?', (case_id,))
    if not rows:
        raise PilotError('이 사례의 사람 보고서 구조화가 아직 없습니다.', 'gold_missing', 404)
    return json.loads((store.state / rows[0]['path']).read_text(encoding='utf-8'))


def build_all(store: Store, progress=None) -> dict:
    results = []
    for case in store.report_cases():
        if case['split'] != 'TRAIN':
            continue
        try:
            gold = build(store, case['id'])
            results.append({'case_id': case['id'], 'status': 'ok', **summary_of(gold)})
        except PilotError as exc:
            results.append({'case_id': case['id'], 'status': 'failed', 'code': exc.code, 'error': str(exc)})
        if progress:
            progress(results[-1])
    return {'structurer_version': STRUCTURER_VERSION, 'results': results}
