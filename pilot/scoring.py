"""Scorer: compare two structured reports of the same case (사람 정답 vs Agent, or 사람 vs 사람).

The allowance rules below are shown on the comparison screen (RULES).
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from .gold import SCORED_SECTIONS, canonical_unit

SCORER_VERSION = 'scorer-6'
RULES = """허용 규칙 (plan 1-5). 규칙 밖의 차이는 불일치로 센다.
- 단위를 먼저 환산한다: 712천SWU = 712,000 SWU = 0.712 million SWU.
- 반올림: 두 값의 차이가 덜 정밀한 쪽 자릿값의 절반 이하이면 일치. 자릿값은 마지막 소수 자리다(47.00 → 0.01, 53 → 1).
  '약'이 붙은 값은 끝의 0도 반올림으로 본다. 1,000 이상의 정수도 끝의 0을 반올림으로 보되 유효숫자 두 자리까지만이다
  (1,600 → 자릿값 100, 그래서 1,623과 일치. 2,000 → 자릿값 100, 10,000 → 자릿값 1,000). scorer-5까지는 끝의 0을 모두
  반올림으로 봐서 10,000이 ±5,000까지 일치했다.
- 1대1: Agent 수치 하나는 사람 수치 하나에만 짝짓는다. 정확히 같은 값을 먼저 짝짓고 남은 것을 반올림 규칙으로 짝짓는다.
  사람이 같은 수치를 두 번 썼고 Agent가 한 번 썼으면 하나만 일치다(옛 방식 값은 matched_shared에 남긴다).
- 표 칸: 열 구분(금회/직전/전전)과 연도가 같은 Agent 표 칸하고만 비교한다. 열 이름을 못 읽은 칸만 값으로 비교한다.
- 전망표 칸: Agent 값을 사람 보고서의 소수 자리로 HALF_UP 반올림한 뒤 정확히 비교한다.
- 항목 충족률의 분모는 사람 보고서에 있는 항목(시장 동향, 수요·공급, 가격 전망, 판단근거, 시사점, 전망표)이며 업무계획(C)은 제외한다.
- A영역 수치는 시장 동향·수요·공급 항목의 수치(문장과 표)다. 연도·월·분기 같은 날짜 표기는 세지 않는다.
- 한쪽에 단위가 없으면(단위 줄을 못 잡은 표) 적힌 값끼리 비교한다.
- 대상 구분: 수치 앞 낱말로 가격 / 거래량 / 확보 필요량·수요 / 공급·생산을 추정해, 양쪽 모두 구분이 잡혔는데 서로 다르면
  값이 같아도 불일치로 센다(예: 확보 필요량 3,500천SWU ≠ 장기거래량 3,500천SWU). 구분이 안 잡힌 쪽이 있으면 값만 본다."""
A_SECTIONS = ['market', 'supply_demand']


def dec(text) -> Decimal | None:
    try:
        return Decimal(str(text).replace(',', '').replace('$', '').replace('+', '').replace('−', '-').rstrip('%'))
    except (InvalidOperation, AttributeError):
        return None


def step(raw_value: str, factor: Decimal, approx: bool) -> Decimal:
    value = dec(raw_value)
    if value is None:
        return Decimal(0)
    exponent = value.as_tuple().exponent
    if exponent < 0:
        base = Decimal(1).scaleb(exponent)
    else:
        digits = str(int(value))
        zeros = len(digits) - len(digits.rstrip('0')) if value != 0 else 0
        if approx:
            base = Decimal(10) ** zeros
        elif abs(value) >= 1000:
            base = Decimal(10) ** min(zeros, len(digits) - 2)  # keep two significant digits: 10,000 → 1,000
        else:
            base = Decimal(1)
    return base * factor


def quantities(report: dict, keys: list[str]) -> list[dict]:
    out = []
    for section in report['sections']:
        if section['key'] not in keys:
            continue
        for sentence in section['sentences']:
            for n in sentence['numbers']:
                if n['kind'] == 'quantity':
                    out.append({**n, 'sentence_id': sentence['id'], 'section': section['key']})
        for n in section.get('table_numbers', []):
            out.append({**n, 'sentence_id': n.get('table'), 'section': section['key']})
    return out


def factor_of(n: dict, market: str) -> Decimal:
    _, factor = canonical_unit(n.get('unit'), market)
    return factor


SUBJECT_GROUPS = {
    'price': ['현물가격', '현물가', '장기가격', '장기가', '가격'],
    'volume': ['현물거래량', '장기거래량', '거래량', '계약'],
    'requirement': ['확보 필요량', '미확보량', '확보량', '수요'],
    'supply': ['공급', '생산', '재고', '설비', '용량'],
}


def subject_group(subject: str | None) -> str | None:
    for group, words in SUBJECT_GROUPS.items():
        if subject in words:
            return group
    return None


def same(a: dict, b: dict, market: str) -> bool:
    if a.get('canonical_unit') and b.get('canonical_unit') and a['canonical_unit'] != b['canonical_unit']:
        return False
    ga, gb = subject_group(a.get('subject')), subject_group(b.get('subject'))
    if ga and gb and ga != gb:
        return False
    if not (a.get('canonical_unit') and b.get('canonical_unit')):
        # One side has no unit (a table whose unit line was not captured): compare the values as written.
        va, vb = dec(a['value']), dec(b['value'])
        if va is None or vb is None:
            return False
        tolerance = (
            max(
                step(a['value'], Decimal(1), a.get('approx', False)),
                step(b['value'], Decimal(1), b.get('approx', False)),
            )
            / 2
        )
        return abs(va - vb) <= tolerance
    va, vb = dec(a['canonical_value']), dec(b['canonical_value'])
    if va is None or vb is None:
        return False
    tolerance = (
        max(
            step(a['value'], factor_of(a, market), a.get('approx', False)),
            step(b['value'], factor_of(b, market), b.get('approx', False)),
        )
        / 2
    )
    return abs(va - vb) <= tolerance


CELL_COLUMNS = {'금회': '금회', '금번': '금회', '직전': '직전', '전회': '직전', '전전': '전전'}


def cell_key(subject: str | None) -> tuple | None:
    """('직전', '2022') from a comparison-table cell subject like '직전(2분기) 2022'. None when it cannot be read."""
    text = (subject or '').strip()
    column = next((v for k, v in CELL_COLUMNS.items() if text.startswith(k)), None)
    year = text.rsplit(' ', 1)[-1] if ' ' in text else ''
    if not column or not (len(year) == 4 and year.isdigit()):
        return None
    return (column, year)


def row_key(row: dict) -> tuple:
    return (row['source'], row.get('group') or '')


def round_to(value: Decimal, like: str) -> Decimal:
    ref = dec(like)
    places = -ref.as_tuple().exponent if ref is not None and ref.as_tuple().exponent < 0 else 0
    return value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def score(reference: dict, candidate: dict) -> dict:
    market = reference['market']
    # 1. 항목 충족률: 사람 보고서에 있는 채점 대상 항목(C 업무계획 제외) 중 후보에도 있는 것.
    expected = [s['key'] for s in reference['sections'] if s['key'] in SCORED_SECTIONS and s.get('present')]
    if reference['forecast']['rows']:
        expected.append('forecast_table')
    have = {s['key'] for s in candidate['sections'] if s.get('present')}
    if candidate['forecast']['rows']:
        have.add('forecast_table')
    covered = [k for k in dict.fromkeys(expected) if k in have]
    expected = list(dict.fromkeys(expected))

    # 2. A영역 수치 일치율
    ref_numbers = quantities(reference, A_SECTIONS)
    pool = quantities(candidate, A_SECTIONS)

    def is_table(n):
        return str(n['sentence_id']).startswith('T') or n.get('table') is not None

    used: set[int] = set()
    assigned: dict[int, dict] = {}
    cell_fallback = 0

    def take(ref_index, n, candidates, exact):
        for ci, c in candidates:
            if ci in used:
                continue
            if exact and dec(c['canonical_value']) != dec(n['canonical_value']):
                continue
            if same(n, c, market):
                used.add(ci)
                assigned[ref_index] = c
                return True
        return False

    indexed = list(enumerate(pool))
    cand_cells = [(i, c) for i, c in indexed if is_table(c)]
    table_refs = [(i, n) for i, n in enumerate(ref_numbers) if is_table(n)]
    sentence_refs = [(i, n) for i, n in enumerate(ref_numbers) if not is_table(n)]
    # 표 칸: 같은 (열 구분, 연도)의 Agent 표 칸하고만. 열 이름을 못 읽은 칸은 값으로 비교한다(cell_fallback에 센다).
    for exact in (True, False):
        for i, n in table_refs:
            if i in assigned:
                continue
            key = cell_key(n.get('subject'))
            if key:
                take(i, n, [(ci, c) for ci, c in cand_cells if cell_key(c.get('subject')) == key], exact)
            else:
                if exact:
                    cell_fallback += 1
                take(i, n, cand_cells, exact)
    # 문장 수치: 정확히 같은 값을 전체에 먼저 배정한 뒤 반올림 규칙으로 남은 것을 배정한다(1대1).
    for exact in (True, False):
        for i, n in sentence_refs:
            if i not in assigned:
                take(i, n, indexed, exact)
    number_details = []
    for i, n in enumerate(ref_numbers):
        match = assigned.get(i)
        # scorer-5 방식(후보를 여러 번 인정, 표 칸은 값만): 비교용으로 남긴다.
        shared = bool(match) or any(same(n, c, market) for c in pool)
        number_details.append(
            {
                'sentence_id': n['sentence_id'],
                'section': n['section'],
                'raw': n['raw'],
                'subject': n.get('subject'),
                'matched': bool(match),
                'matched_shared': shared,
                'candidate_raw': match['raw'] if match else None,
                'candidate_sentence': match['sentence_id'] if match else None,
                'candidate_in_table': bool(match) and is_table(match),
            }
        )
    matched_numbers = sum(d['matched'] for d in number_details)
    # 문장 수치(모델이 쓴 것)와 표 칸 수치(T*: 사람 보고서의 표, Agent 쪽은 코드가 채운 표)를 나눠 본다.
    in_tables = [d for d in number_details if str(d['sentence_id']).startswith('T')]
    in_sentences = [d for d in number_details if not str(d['sentence_id']).startswith('T')]

    # 3. 전망표: UxC(정보지 도출) 셀 일치율, 담당자 전망 연도별 오차와 방향
    cand_rows = {row_key(r): r for r in candidate['forecast']['rows']}
    uxc_cells, uxc_hits, uxc_rows = 0, 0, []
    own_cells = own_hits = 0
    missing_rows = []
    manager = []
    for row in reference['forecast']['rows']:
        other = cand_rows.get(row_key(row))
        if row['category'] == 'A':
            hits, cells = 0, []
            for year, raw in row['values'].items():
                ref_value = dec(raw)
                if ref_value is None:
                    continue
                uxc_cells += 1
                got = dec(other['values'].get(year)) if other else None
                ok = got is not None and round_to(got, raw) == round_to(ref_value, raw)
                hits += ok
                cells.append(
                    {
                        'year': year,
                        'reference': raw,
                        'candidate': other['values'].get(year) if other else None,
                        'matched': ok,
                    }
                )
            uxc_hits += hits
            if other:
                own_cells += len(cells)
                own_hits += hits
            else:
                missing_rows.append(f"{row['source']}{' (' + row['group'] + ')' if row.get('group') else ''}")
            uxc_rows.append(
                {'source': row['source'], 'group': row.get('group'), 'cells': cells, 'matched': hits, 'of': len(cells)}
            )
        if row['source'] == '담당자 전망':
            years = sorted(y for y in row['values'] if dec(row['values'][y]) is not None)
            errors = {}
            for year in years:
                got = dec(other['values'].get(year)) if other else None
                if got is not None:
                    errors[year] = str(got - dec(row['values'][year]))
            agree = total = 0
            for a, b in zip(years, years[1:]):
                if not other or a not in errors or b not in errors:
                    continue
                ref_dir = (dec(row['values'][b]) - dec(row['values'][a])).compare(0)
                cand_dir = (dec(other['values'][b]) - dec(other['values'][a])).compare(0)
                total += 1
                agree += ref_dir == cand_dir
            mae = sum(abs(Decimal(e)) for e in errors.values()) / len(errors) if errors else None
            manager.append(
                {
                    'group': row.get('group'),
                    'years': years,
                    'errors': errors,
                    'mean_abs_error': str(mae.quantize(Decimal('0.01'))) if mae is not None else None,
                    'direction_agree': agree,
                    'direction_total': total,
                    'missing_in_candidate': other is None,
                }
            )

    # 4. 근거 없는 수치: Agent 보고서에서만 의미가 있다(작성기가 숫자마다 출처 확인 결과를 붙인다).
    unsupported = None
    if candidate.get('kind') == 'agent':
        unsupported = [
            {'sentence_id': x['id'], 'raw': n['raw']}
            for s in candidate['sections']
            for x in s['sentences']
            for n in x['numbers']
            if n['kind'] == 'quantity' and not n.get('supported')
        ]

    def rate(a, b):
        return round(a / b, 4) if b else None

    return {
        'scorer_version': SCORER_VERSION,
        'reference': {'case_id': reference['case_id'], 'kind': reference.get('kind')},
        'candidate': {
            'case_id': candidate['case_id'],
            'kind': candidate.get('kind'),
            'run_id': candidate.get('run_id'),
        },
        'coverage': {'expected': expected, 'covered': covered, 'rate': rate(len(covered), len(expected))},
        'numbers': {
            'expected': len(ref_numbers),
            'matched': matched_numbers,
            'rate': rate(matched_numbers, len(ref_numbers)),
            'sentences': {
                'expected': len(in_sentences),
                'matched': sum(d['matched'] for d in in_sentences),
                'matched_shared': sum(d['matched_shared'] for d in in_sentences),
                'matched_in_candidate_table': sum(d['candidate_in_table'] for d in in_sentences),
                'rate': rate(sum(d['matched'] for d in in_sentences), len(in_sentences)),
            },
            'tables': {
                'expected': len(in_tables),
                'matched': sum(d['matched'] for d in in_tables),
                'matched_shared': sum(d['matched_shared'] for d in in_tables),
                'value_only_cells': cell_fallback,
                'rate': rate(sum(d['matched'] for d in in_tables), len(in_tables)),
            },
            'details': number_details,
        },
        'forecast_uxc': {
            'cells': uxc_cells,
            'matched': uxc_hits,
            'rate': rate(uxc_hits, uxc_cells),
            'rows': uxc_rows,
            # Agent가 만든 행만의 칸 일치와, 사람 표에는 있으나 Agent가 만들지 않은 행(따로 본다)
            'own_rows': {'cells': own_cells, 'matched': own_hits, 'rate': rate(own_hits, own_cells)},
            'missing_rows': missing_rows,
        },  # fmt: skip
        'manager': manager,
        'unsupported_numbers': None if unsupported is None else {'count': len(unsupported), 'items': unsupported},
        'rules': RULES,
    }
