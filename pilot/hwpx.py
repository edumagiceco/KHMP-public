"""AI 작성 초안(report.json)을 사람 보고서와 같은 서식의 한글 문서로 내보낸다.

- 서식 틀(pilot/hwpx_template): 학습용 사람 보고서(SRC-046, 23년 4분기 농축)를 rhwp로 HWPX로 바꾼 뒤
  글꼴·글자 모양·문단 모양·테두리(header.xml)와 쪽 설정(secpr.xml)만 가져왔다. 본문 글은 가져오지 않았다.
  회색·빨강 글자 모양 3개(111~113)는 검토용 표시를 위해 덧붙였다. 바탕쪽은 빈 문단뿐이라 뺐다.
- 본문 배치: 파란 선 제목 띠 → 1. 시장 동향(왼쪽 글·오른쪽 표 2단) → 수요 전망 → 공급 전망(글·그림 자리 상자)
  → 가격 전망 표(직전/금번/담당자 전망)와 종합전망 → 시사점 상자 → 주요 업무계획 표 → 끝.
- 문장은 작성기 출력을 고치지 않고, "(라벨)" 표시와 한글 문장 끝(…함. …됨.)에서만 나눠 ◦/- 항목으로 놓는다.
- mode: 'review'(검토용, 출처·근거 미확인 표시 포함, 기본) / 'submit'(제출용, 표시 없음).
- HWP: 같은 HWPX를 rhwp(https://github.com/edwardkim/rhwp, MIT) CLI `convert --verify`로 HWP 5.0으로 바꾼다.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from .store import PilotError

TEMPLATE = Path(__file__).with_name('hwpx_template')
BODY_WIDTH = 48190  # A4 본문 폭(210mm - 좌우 여백 20mm×2), HWPUNIT
MODES = ('review', 'submit')

# header.xml 모양 번호(참조 보고서 그대로). 시험이 header에 모두 있는지 확인한다.
CH = {
    'title': 8,  # 21pt 한수원 한돋움
    'byline': 10,  # 11pt 휴먼명조
    'section': 9,  # 16pt HY헤드라인M
    'body': 7,  # 12pt 휴먼명조
    'box': 14,  # 12pt 휴먼명조 굵게(□ 기호, ◦ 라벨)
    'head': 32,  # 12pt 굵게 자간 -3(□ 소제목)
    'cell': 1,  # 11pt 맑은 고딕(단위)
    'cell_head': 6,  # 11pt 맑은 고딕 굵게(표 머리)
    'cell_label': 12,  # 10pt 맑은 고딕(표 왼쪽 이름)
    'cell_small': 17,  # 9pt 맑은 고딕
    'cell_sub': 19,  # 11pt 맑은 고딕 자간 -5(High/Mid/Low)
    'value': 51,  # 10pt 맑은 고딕 자간 -5
    'value_bold': 56,
    'label_bold': 44,  # 10pt 맑은 고딕 굵게
    'caption': 45,  # 9pt 맑은 고딕 굵게([표 제목])
    'source': 111,  # 9pt 회색(검토용 출처)
    'warn': 112,  # 12pt 빨강(검토용 경고)
    'note': 113,  # 8pt 회색(그림 자리 안내)
}
PA = {
    'first': 20,
    'title': 16,
    'byline': 15,
    'section_first': 35,
    'section_next': 21,  # 앞 간격 있음, 줄 간격 180%
    'cell_box': 30,  # 2단 왼쪽 □(내어쓰기 -3000)
    'cell_dot': 26,  # 2단 왼쪽 ◦(내어쓰기)
    'cell_dash': 46,  # 2단 왼쪽 -(내어쓰기)
    'full': 24,  # 전체 폭 □/◦/-(내어쓰기)
    'box_dot': 55,  # 시사점 상자 ◦
    'center': 3,
    'right': 13,
    'cell_center': 14,
    'value': 54,
    'caption': 29,
    'plan': 37,  # 업무계획 칸
    'end': 20,
}
BF = {
    'title_tbl': 4,
    'title': 18,  # 위 파란 굵은 선
    'byline': 43,  # 아래 파란 선
    'grid': 6,
    'none': 5,  # 2단 칸(선 없음)
    'supply_left': 42,
    'supply_right': 20,
    'unit': 27,
    'head_first': 28,
    'head': 30,
    'head_last': 32,
    'label': 29,
    'label_rows': 38,
    'row': 8,
    'row_last': 9,
    'row_top': 31,
    'row_top_last': 33,
    'row_mid': 15,
    'row_mid_last': 39,
    'row_bottom': 40,
    'row_bottom_last': 41,
    'box_tbl': 15,
    'box': 17,  # 회색 상자
    'plan_head_l': 14,
    'plan_head_r': 16,
    'plan_l': 11,
    'plan_r': 12,
}
TWO_COL = (31170, 16740)
YEARS_PER_TABLE = 12
LONG_BLOCK = 900  # 2단 왼쪽 칸 한 묶음의 글자 수 상한(대략 한 쪽)

_CONTROL = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f]')
# 문장 나누기: 문장 머리의 "(라벨) ", 그리고 한글 뒤 마침표+공백에서만. "U.S.", "$1.67"은 나누지 않는다.
_LABEL = re.compile(r'\(([^()\s][^()]{0,14})\)\s')
_SENTENCE_END = re.compile(r'(?<=[가-힣]\.)\s+(?=\S)')


def _text(value) -> str:
    return escape(_CONTROL.sub('', str(value)).replace('\r', ' ').replace('\n', ' ').replace('\t', ' '))


def split_points(text: str) -> list[dict]:
    """문장 묶음을 [{'label': '현물'|None, 'sentences': [...]}]로 나눈다. 글자는 바꾸지 않는다(공백만 정리)."""
    text = ' '.join(str(text).split())
    starts = [0]
    for m in _LABEL.finditer(text):
        if m.start() and re.search(r'[가-힣]\.$', text[: m.start()].rstrip()):
            starts.append(m.start())
    starts.append(len(text))
    groups = []
    for a, b in zip(starts, starts[1:]):
        seg = text[a:b].strip()
        if not seg:
            continue
        label = None
        m = _LABEL.match(seg)
        if m:
            label, seg = m.group(1), seg[m.end() :]
        groups.append({'label': label, 'sentences': [s for s in _SENTENCE_END.split(seg) if s]})
    return groups


def _num(value) -> Decimal | None:
    try:
        return Decimal(str(value).replace('$', '').replace(',', '').replace('+', '').strip())
    except (InvalidOperation, ValueError):
        return None


def _fmt(value: Decimal, like: str) -> str:
    places = len(like.split('.')[1]) if '.' in like else 0
    return f'{value:.{places}f}'


def period_title(period: str) -> str:
    year, part = period.split('-')
    if part.startswith('Q'):
        return f'{year}년 {part[1]}분기'
    return f"{year}년 {'상반기' if part == 'H1' else '하반기'}"


def next_period(period: str) -> str:
    year, part = period.split('-')
    y = int(year)
    if part.startswith('Q'):
        q = int(part[1]) + 1
        return f'{y + (q > 4)}-Q{1 if q > 4 else q}'
    return f'{y}-H2' if part == 'H1' else f'{y + 1}-H1'


def short_period(period: str) -> str:
    year, part = period.split('-')
    if part.startswith('Q'):
        return f'’{year[2:]}년 {part[1]}분기'
    return f"’{year[2:]}년 {'상반기' if part == 'H1' else '하반기'}"


def report_title(report: dict) -> str:
    if report.get('period'):
        return f"{period_title(report['period'])} 원전연료시장 분석({report.get('market', '')})"
    return report['title']


class _Writer:
    def __init__(self, mode: str):
        self.mode = mode
        self.parts: list[str] = []
        self.next_id = 1000000001
        self.next_table = 2000000001

    @property
    def review(self) -> bool:
        return self.mode == 'review'

    def pid(self) -> int:
        self.next_id += 1
        return self.next_id

    @staticmethod
    def run(text, char='body') -> str:
        return f'<hp:run charPrIDRef="{CH[char]}"><hp:t>{_text(text)}</hp:t></hp:run>' if text else ''

    def para(self, runs: str, para='full') -> str:
        runs = runs or f'<hp:run charPrIDRef="{CH["body"]}"><hp:t/></hp:run>'
        return (
            f'<hp:p id="{self.pid()}" paraPrIDRef="{PA[para]}" styleIDRef="0" pageBreak="0" columnBreak="0" '
            f'merged="0">{runs}</hp:p>'
        )

    def add(self, runs: str, para='full'):
        self.parts.append(self.para(runs, para))

    @staticmethod
    def cell(paras: list[str], fill: str, margin=(141, 141, 141, 141), span=(1, 1), valign='CENTER') -> dict:
        return {'paras': paras, 'fill': fill, 'margin': margin, 'span': span, 'valign': valign}

    def table(self, widths: list[int], rows: list[list[dict]], fill='grid', heights=None) -> str:
        """rows: 행마다 칸 목록(위 행에서 합쳐 내려온 자리는 건너뛴다). 표 XML을 돌려준다."""
        taken: set[tuple[int, int]] = set()
        body = []
        for r, cells in enumerate(rows):
            c, tcs = 0, []
            for cell in cells:
                while (r, c) in taken:
                    c += 1
                cs, rs = cell['span']
                for dr in range(rs):
                    for dc in range(cs):
                        taken.add((r + dr, c + dc))
                width = sum(widths[c : c + cs])
                height = (heights[r] if heights else 1000) * rs
                left, right, top, bottom = cell['margin']
                inner = ''.join(cell['paras']) or self.para('', 'center')
                tcs.append(
                    f'<hp:tc name="" header="0" hasMargin="1" protect="0" editable="0" dirty="1" '
                    f'borderFillIDRef="{BF[cell["fill"]]}">'
                    f'<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="{cell["valign"]}" '
                    'linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" '
                    f'hasNumRef="0">{inner}</hp:subList>'
                    f'<hp:cellAddr colAddr="{c}" rowAddr="{r}"/><hp:cellSpan colSpan="{cs}" rowSpan="{rs}"/>'
                    f'<hp:cellSz width="{width}" height="{height}"/>'
                    f'<hp:cellMargin left="{left}" right="{right}" top="{top}" bottom="{bottom}"/></hp:tc>'
                )
                c += cs
            body.append('<hp:tr>' + ''.join(tcs) + '</hp:tr>')
        self.next_table += 1
        return (
            f'<hp:tbl id="{self.next_table}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" '
            'textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" '
            f'rowCnt="{len(rows)}" colCnt="{len(widths)}" cellSpacing="0" borderFillIDRef="{BF[fill]}" noAdjust="0">'
            f'<hp:sz width="{sum(widths)}" widthRelTo="ABSOLUTE" height="{sum(heights or [1000] * len(rows))}" '
            'heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" '
            'allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" '
            'horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="141" right="141" top="141" '
            'bottom="141"/><hp:inMargin left="141" right="141" top="141" bottom="141"/>' + ''.join(body) + '</hp:tbl>'
        )

    def table_para(self, tbl: str, para='full') -> str:
        return self.para(f'<hp:run charPrIDRef="{CH["body"]}">{tbl}<hp:t/></hp:run>', para)

    def points(self, sentence: dict, dot='full', dash='full') -> list[str]:
        """문장 묶음 → ◦ 요점(라벨 굵게) / - 세부 문단. 검토용이면 마지막 줄에 경고·출처를 붙인다."""
        out = []
        groups = split_points(sentence['text'])
        for gi, g in enumerate(groups):
            for si, s in enumerate(g['sentences']):
                if si == 0:
                    runs = self.run('  ◦ ')
                    if g['label']:
                        runs += self.run(f"({g['label']}) ", 'box')
                    runs += self.run(s)
                    para = dot
                else:
                    runs, para = self.run('    - ') + self.run(s), dash
                if self.review and gi == len(groups) - 1 and si == len(g['sentences']) - 1:
                    runs += self.marks(sentence)
                out.append(self.para(runs, para))
        return out

    def marks(self, sentence: dict) -> str:
        runs = ''
        if not all(x.get('supported', True) for x in sentence.get('numbers', []) if x.get('kind') == 'quantity'):
            runs += self.run(' ⚠근거 미확인 수치', 'warn')
        refs = ', '.join(sentence.get('fact_ids', []) + sentence.get('block_ids', []))
        if refs:
            runs += self.run(f' [출처: {refs}]', 'source')
        return runs

    def box_line(self, label: str | None, para='full', mark='□', headline: str | None = None) -> str:
        """□ (소제목) 요약 줄. 요약은 Agent가 문장 묶음에서 줄인 한 줄(report['headlines'])."""
        runs = self.run(f'{mark} ', 'box')
        if label:
            runs += self.run(f'({label})', 'head')
        if headline:
            runs += self.run((' ' if label else '') + headline, 'head')
        return self.para(runs, para)

    def grid(self, title: str | None, unit: str | None, years: list[str], rows: list[dict]) -> list[str]:
        """가격 전망·수요 비교 표. rows: {'group': 묶음 이름|None, 'label', 'values', 'bold'}. 연도가 많으면 나눈다."""
        out = []
        grouped = any(r.get('group') for r in rows)
        pad = (283, 283, 170, 170)
        p = self.para
        parts = -(-len(years) // YEARS_PER_TABLE)  # 고르게 나눈다(16년 → 8+8)
        size = -(-len(years) // parts) if parts else 1
        for start in range(0, len(years), size):
            chunk = years[start : start + size]
            first, second = (5276, 5600) if grouped else (8288, 0)
            each = (48020 - first - second) // len(chunk)
            widths = [first] + ([second] if grouped else []) + [each] * len(chunk)
            widths[-1] += 48020 - sum(widths)
            table_rows = []
            if unit:
                table_rows.append([self.cell([p(self.run(f'단위 : {unit} ', 'cell'), 'right')], 'unit', pad,
                                             (len(widths), 1))])  # fmt: skip
            head = [self.cell([p(self.run('' if grouped else '구 분', 'cell_head'), 'center')], 'head_first', pad)]
            if grouped:
                head.append(self.cell([p(self.run('구분', 'cell_head'), 'center')], 'head', pad))
            for i, y in enumerate(chunk):
                fill = 'head_last' if i == len(chunk) - 1 else 'head'
                head.append(self.cell([p(self.run(f'’{y[2:]}', 'cell_head'), 'center')], fill, pad))
            table_rows.append(head)
            blocks: list[list[dict]] = []
            for r in rows:
                if blocks and r.get('group') and blocks[-1][0].get('group') == r.get('group'):
                    blocks[-1].append(r)
                else:
                    blocks.append([r])
            for block in blocks:
                for k, r in enumerate(block):
                    style = 'row'
                    if len(block) > 1:
                        style = 'row_top' if k == 0 else ('row_bottom' if k == len(block) - 1 else 'row_mid')
                    cells = []
                    if grouped and r.get('group'):
                        if k == 0:
                            label = [p(self.run(r['group'], 'cell_label'), 'cell_center')]
                            if r.get('group_note'):
                                label.append(p(self.run(r['group_note'], 'cell_small'), 'cell_center'))
                            fill = 'label_rows' if len(block) > 1 else 'label'
                            cells.append(self.cell(label, fill, pad, (1, len(block))))
                        cells.append(self.cell([p(self.run(r['label'], 'cell_label'), 'cell_center')], style, pad))
                    else:
                        char = 'label_bold' if r.get('bold') else 'cell_label'
                        cells.append(self.cell([p(self.run(r['label'], char), 'cell_center')], 'label', pad,
                                               (2 if grouped else 1, 1)))  # fmt: skip
                    for i, y in enumerate(chunk):
                        fill = style + '_last' if i == len(chunk) - 1 else style
                        char = 'value_bold' if r.get('bold') else 'value'
                        cells.append(
                            self.cell([p(self.run(r['values'].get(y, ''), char), 'value')], fill, (0, 0, 0, 0))
                        )
                    table_rows.append(cells)
            if title and start == 0:
                out.append(p(self.run(f'[{title}]', 'caption'), 'caption'))
            heights = ([1440] if unit else []) + [1700] * (len(table_rows) - (1 if unit else 0))
            out.append(self.table_para(self.table(widths, table_rows, heights=heights)))
        return out


# ── 오른쪽 칸(2단 배치): 코드가 정보지 수치로 만든 작은 표와 그림 자리
_UNIT = [('SWU', '천SWU'), ('kgU', '천kgU'), ('lbs', '천lb')]


def blocks(sentences: list[dict]) -> list[tuple[str | None, list[dict]]]:
    """이어지는 같은 소제목 문장을 한 □ 묶음으로 모은다."""
    out: list[tuple[str | None, list[dict]]] = []
    for s in sentences:
        label = s.get('subheading') or None
        if out and out[-1][0] == label:
            out[-1][1].append(s)
        else:
            out.append((label, [s]))
    return out


def figure_slot(w: _Writer, name: str) -> list[str]:
    return [
        w.para(w.run(f'[{name}]', 'caption'), 'caption'),
        w.para(w.run('(정보지 그림을 붙여 넣는 자리)', 'note'), 'caption'),
    ]


def side_items(w: _Writer, facts: list[dict]) -> list[list[str]]:
    items = []
    p = w.para
    lt = next((f for f in facts if f.get('kind') == 'lt_contracts_total' and f.get('values')), None)
    if lt:
        unit = next((u for k, u in _UNIT if k in (lt.get('label') or '')), '')
        years = sorted(lt['values'])[-5:]
        rows = [[w.cell([p(w.run('연도', 'caption'), 'center')], 'head'),
                 w.cell([p(w.run(f'물량({unit})' if unit else '물량', 'caption'), 'center')], 'head_last')]]  # fmt: skip
        for y in years:
            rows.append([w.cell([p(w.run(y, 'cell_small'), 'center')], 'row'),
                         w.cell([p(w.run(lt['values'][y], 'cell_small'), 'center')], 'row_last')])  # fmt: skip
        caption = '장기계약 체결 물량' + (f' · {lt["id"]}' if w.review else '')
        tbl = w.table([6000, 9600], rows, heights=[1100] * len(rows))
        items.append([p(w.run(f'[{caption}]', 'caption'), 'caption'), w.table_para(tbl, 'caption')])
    mid = next((f for f in facts if f.get('issue') == 'input' and f.get('kind') == 'projection'
                and 'Mid' in (f.get('label') or '')), None)  # fmt: skip
    change = next((f for f in facts if f.get('kind') == 'projection_change' and 'Mid' in (f.get('label') or '')), None)
    if mid and change:
        years = [y for y in sorted(mid.get('values', {})) if y in change.get('values', {})][:5]
        rows = [[w.cell([p(w.run(t, 'caption'), 'center')], f)
                 for t, f in [('연도', 'head'), ('금번', 'head'), ('직전 대비', 'head_last')]]]  # fmt: skip
        for y in years:
            rows.append([w.cell([p(w.run(y, 'cell_small'), 'center')], 'row'),
                         w.cell([p(w.run(str(mid['values'][y]).replace('$', ''), 'cell_small'), 'center')], 'row'),
                         w.cell([p(w.run(change['values'][y], 'cell_small'), 'center')], 'row_last')])  # fmt: skip
        caption = 'UxC Mid 전망 변화' + (f' · {mid["id"]}, {change["id"]}' if w.review else '')
        tbl = w.table([4400, 5600, 5600], rows, heights=[1100] * len(rows))
        items.append([p(w.run(f'[{caption}]', 'caption'), 'caption'), w.table_para(tbl, 'caption')])
    items.append(figure_slot(w, '현물가격·거래량 추이'))
    return items


def price_rows(report: dict, facts: list[dict], context: dict) -> list[dict]:
    """가격 전망 표 행: 직전 분석(Mid, 금번 - 직전 대비 증감으로 되살림) / 금번 분석(UxC) / 담당자 전망."""
    fc = report.get('forecast') or {}
    years = fc.get('years', [])
    changes = {}
    for f in facts:
        if f.get('kind') == 'projection_change':
            changes.setdefault(f.get('label', '').split(' (')[0], f)
    current = [r for r in fc.get('rows', []) if r.get('label', '').startswith('UxC') and r.get('values')]
    rows = []
    for r in current:
        # 직전 대비 증감은 현물(또는 묶음 없는) 전망에만 있다.
        if 'Mid' not in r['label'] or r.get('group') not in (None, '현물'):
            continue
        change = changes.get(r['label'])
        if not change:
            continue
        values = {}
        for y in years:
            now, delta = _num(r['values'].get(y)), _num(change['values'].get(y))
            if now is not None and delta is not None:
                values[y] = _fmt(now - delta, str(r['values'][y]))
        if values:
            label = 'Mid' + (f"({r['group']})" if r.get('group') else '')
            rows.append({'group': '직전 분석', 'group_note': context.get('previous_label'), 'label': label,
                         'values': values})  # fmt: skip
    for r in current:
        label = r['label'].replace('UxC ', '') + (f"({r['group']})" if r.get('group') else '')
        rows.append({'group': '금번 분석', 'group_note': context.get('current_label'), 'label': label,
                     'values': r['values']})  # fmt: skip
    # 담당자 전망은 UxC 값과 같은 소수 자릿수로 보인다(63 → 63.00). 값 자체는 바꾸지 않는다.
    like = next((v for r in current for v in r['values'].values() if v), '0')
    for r in fc.get('rows', []):
        if r.get('label') == '담당자 전망':
            values = {y: (_fmt(_num(v), str(like)) if _num(v) is not None else v) for y, v in r['values'].items()}
            rows.append({'label': '담당자 전망', 'values': values, 'bold': True})
    return rows


def section_xml(report: dict, mode='review', facts: list[dict] | None = None, context: dict | None = None) -> str:
    if mode not in MODES:
        raise PilotError('내보내기 방식은 review(검토용) 또는 submit(제출용)입니다.', 'invalid_mode')
    facts, context = facts or [], context or {}
    w = _Writer(mode)
    p = w.para
    secpr = (TEMPLATE / 'Contents' / 'secpr.xml').read_text(encoding='utf-8').strip()
    sections = {s['key']: s for s in report['sections']}
    headlines = report.get('headlines') or {}

    def hl(items):
        return headlines.get(items[0].get('id')) if items else None

    market, period = report.get('market', ''), report.get('period', '')

    # 제목 띠(첫 문단에 쪽 설정과 함께)
    today = context.get('today') or datetime.now(timezone(timedelta(hours=9))).date()
    byline = (
        f"'{today:%y}. {today.month}. {today.day}.({'월화수목금토일'[today.weekday()]}) 연료수급부 (작성자) (사선 )"
    )
    if w.review:
        byline = f"검토용 AI 초안 · {report.get('case_id', '')} · {report.get('run_id', '')}"
    if report.get('synthetic'):
        byline = '합성 자료 · ' + byline
    band = w.table(
        [BODY_WIDTH],
        [[w.cell([p(w.run(report_title(report), 'title'), 'title')], 'title', (0, 0, 0, 0))],
         [w.cell([p(w.run(byline, 'byline'), 'byline')], 'byline', (0, 0, 0, 0))]],
        fill='title_tbl', heights=[3054, 1666],
    )  # fmt: skip
    w.parts.append(
        f'<hp:p id="{w.pid()}" paraPrIDRef="{PA["first"]}" styleIDRef="0" pageBreak="0" columnBreak="0" '
        f'merged="0"><hp:run charPrIDRef="{CH["body"]}">{secpr}{band}<hp:t/></hp:run></hp:p>'
    )
    number = 0

    def heading(name):
        nonlocal number
        number += 1
        w.add(w.run(f'{number}. {name}', 'section'), 'section_first' if number == 1 else 'section_next')

    # 1. 시장 동향: □ 묶음마다 한 행(한 칸이 한 쪽을 넘지 않게), 오른쪽에 코드 작성 표·그림 자리
    if "field" in sections:
        for line in sections["field"]["sentences"]:
            if line.get("section"):
                heading(line["text"])
                continue
            for part in line["text"].splitlines():
                w.add(w.run(part, "body"), "full")
    market_sec = sections.get('market')
    if market_sec and market_sec['sentences']:
        heading('시장 동향')
        side = side_items(w, facts) if facts else [figure_slot(w, '현물가격·거래량 추이')]
        groups = blocks(market_sec['sentences'])
        if max(sum(len(s['text']) for s in items) for _, items in groups) > LONG_BLOCK:
            # 한 묶음이 한 쪽을 넘으면 2단 칸이 통째로 다음 쪽으로 밀린다. 전체 폭으로 쓰고 표는 아래에 둔다.
            for label, items in groups:
                w.parts.append(w.box_line(label, headline=hl(items)))
                w.parts.extend(x for s in items for x in w.points(s))
            w.parts.extend(x for item in side for x in item)
            groups = []
        n = len(groups)
        rows = []
        for i, (label, items) in enumerate(groups):
            left = [w.box_line(label, 'cell_box', headline=hl(items))] + [
                x for s in items for x in w.points(s, 'cell_dot', 'cell_dash')
            ]
            right = [x for item in side[i:] for x in item] if i == n - 1 else (side[i] if i < len(side) else [])
            rows.append([w.cell(left, 'none', (510, 1417, 141, 141), valign='TOP'),
                         w.cell(right, 'none', (0, 0, 0, 0), valign='TOP')])  # fmt: skip
        if rows:
            w.parts.append(w.table_para(w.table(list(TWO_COL), rows, heights=[1000] * n)))

    # 수요 전망 / 공급 전망
    sd = sections.get('supply_demand')
    if sd:
        demand = [s for s in sd['sentences'] if '공급' not in (s.get('subheading') or '')]
        supply = [s for s in sd['sentences'] if '공급' in (s.get('subheading') or '')]
        if demand or sd.get('data_tables'):
            heading('수요 전망')
            for label, items in blocks(demand):
                w.parts.append(w.box_line(label, headline=hl(items)))
                w.parts.extend(x for s in items for x in w.points(s))
            for t in sd.get('data_tables', []):
                rows = [{'label': r['label'], 'values': r['values']} for r in t['rows']]
                caption = re.sub(r',?\s*코드 작성', '', t['title']).replace('()', '').strip()
                w.parts.extend(w.grid(caption, t.get('unit'), t['years'], rows))
        if supply:
            heading('공급 전망')
            if sum(len(s['text']) for s in supply) > LONG_BLOCK:
                for label, items in blocks(supply):
                    w.parts.append(w.box_line(label, headline=hl(items)))
                    w.parts.extend(x for s in items for x in w.points(s))
                w.parts.extend(figure_slot(w, '수요·공급 전망 그래프'))
                supply = []
            left = []
            for label, items in blocks(supply):
                left.append(w.box_line(label, 'cell_box', headline=hl(items)))
                left += [x for s in items for x in w.points(s, 'cell_dot', 'cell_dash')]
            box = supply and w.table(
                [23541, 24390],
                [[w.cell(left, 'supply_left', (283, 283, 283, 283), valign='TOP'),
                  w.cell(figure_slot(w, '수요·공급 전망 그래프'), 'supply_right', (0, 0, 0, 0))]],
                heights=[1000],
            )  # fmt: skip
            if box:
                w.parts.append(w.table_para(box))

    # 가격 전망: 표 + 종합전망(담당자 전망 판단근거)
    fc = report.get('forecast')
    if fc and fc.get('years'):
        heading('가격 전망')
        w.parts.extend(w.grid(None, fc.get('unit'), fc['years'], price_rows(report, facts, context)))
        if w.review:
            basis = next((r.get('basis') for r in fc['rows'] if r.get('basis')), None)
            if basis:
                w.add(w.run(f'담당자 전망 근거: {basis}', 'source'))
            for r in fc['rows']:
                if r.get('placeholder'):
                    w.add(w.run(f"{r['label']}: {r['placeholder']}", 'source'))
    judgment = sections.get('judgment')
    if judgment and judgment['sentences']:
        if not (fc and fc.get('years')):
            heading('가격 전망')
        w.add('')
        w.parts.append(w.box_line('종합전망', headline=headlines.get('judgment')))
        for s in judgment['sentences']:
            label = s.get('subheading')
            w.parts.extend(w.points({**s, 'text': f'({label}) {s["text"]}' if label else s['text']}))

    # 시사점: 회색 상자
    imp = sections.get('implications')
    if imp and imp['sentences']:
        heading('시사점')
        inner = []
        for label, items in blocks(imp['sentences']):
            if (label and label != '시사점') or hl(items):
                inner.append(w.box_line(label if label != '시사점' else None, 'full', '▪', hl(items)))
            inner += [x for s in items for x in w.points(s, 'box_dot', 'box_dot')]
        box = w.table([47913], [[w.cell(inner, 'box', (510, 510, 141, 141), valign='TOP')]], fill='box_tbl',
                      heights=[16000])  # fmt: skip
        w.parts.append(w.table_para(box))

    # 주요 업무계획: 실적 / 계획 빈 표(담당자 입력)
    if period:
        heading(f'주요 업무계획 ({market})' if market else '주요 업무계획')

        def empty():
            out = [
                x
                for _ in range(2)
                for x in (p(w.run('⚪ ', 'cell_head'), 'plan'), p(w.run('  - ', 'cell'), 'plan'), p('', 'plan'))
            ]
            if w.review:
                out.insert(0, p(w.run('담당자 입력(내부 정보: 정보지로 작성하지 않음)', 'source'), 'plan'))
            return out

        pad = (510, 510, 141, 141)
        plan = w.table(
            [23671, 23671],
            [[w.cell([p(w.run(f'{short_period(period)} 업무실적', 'cell_head'), 'center')], 'plan_head_l', pad),
              w.cell([p(w.run(f'{short_period(next_period(period))} 업무계획', 'cell_head'), 'center')], 'plan_head_r', pad)],
             [w.cell(empty(), 'plan_l', (283, 510, 141, 141), valign='TOP'),
              w.cell(empty(), 'plan_r', (510, 283, 141, 141), valign='TOP')]],
            heights=[2231, 9000],
        )  # fmt: skip
        w.parts.append(w.table_para(plan))
    w.add(w.run('끝.'), 'end')
    opening = (TEMPLATE / 'Contents' / 'sec-open.xml').read_text(encoding='utf-8').strip()
    return "<?xml version='1.0' encoding='UTF-8'?>\n" + opening + ''.join(w.parts) + '</hs:sec>'


def plain_text(report: dict) -> str:
    """미리보기 글(Preview/PrvText.txt)."""
    lines = [report_title(report)]
    for s in report['sections']:
        lines.append(s['heading'])
        lines += [x['text'] for x in s['sentences']]
    return '\n'.join(lines)[:1024]


def build_hwpx(report: dict, mode='review', facts: list[dict] | None = None, context: dict | None = None) -> bytes:
    stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    content = (TEMPLATE / 'Contents' / 'content.hpf').read_text(encoding='utf-8')
    content = content.replace('<opf:title/>', f'<opf:title>{_text(report_title(report))}</opf:title>')
    for name, value in [('creator', 'KHMP 작성 Agent'), ('CreatedDate', stamp), ('ModifiedDate', stamp)]:
        content = content.replace(f'<opf:meta name="{name}" content="text"/>',
                                  f'<opf:meta name="{name}" content="text">{_text(value)}</opf:meta>')  # fmt: skip
    files = {
        'version.xml': (TEMPLATE / 'version.xml').read_bytes(),
        'META-INF/container.xml': (TEMPLATE / 'META-INF' / 'container.xml').read_bytes(),
        'META-INF/container.rdf': (TEMPLATE / 'META-INF' / 'container.rdf').read_bytes(),
        'META-INF/manifest.xml': (TEMPLATE / 'META-INF' / 'manifest.xml').read_bytes(),
        'Contents/content.hpf': content.encode('utf-8'),
        'Contents/header.xml': (TEMPLATE / 'Contents' / 'header.xml').read_bytes(),
        'Contents/section0.xml': section_xml(report, mode, facts, context).encode('utf-8'),
        'settings.xml': (TEMPLATE / 'settings.xml').read_bytes(),
        'Preview/PrvText.txt': plain_text(report).encode('utf-8'),
    }
    with tempfile.SpooledTemporaryFile() as buf:
        with ZipFile(buf, 'w', ZIP_DEFLATED) as zf:
            # 한글은 mimetype이 첫 항목이고 압축하지 않은 상태여야 연다.
            zf.writestr('mimetype', (TEMPLATE / 'mimetype').read_bytes(), compress_type=ZIP_STORED)
            for name, data in files.items():
                zf.writestr(name, data)
        buf.seek(0)
        return buf.read()


def rhwp_path() -> str | None:
    return os.environ.get('RHWP_BIN') or shutil.which('rhwp')


def build_hwp(report: dict, mode='review', facts: list[dict] | None = None, context: dict | None = None) -> bytes:
    """HWPX를 만든 뒤 rhwp `convert --verify`로 HWP 5.0으로 바꾼다."""
    tool = rhwp_path()
    if not tool:
        raise PilotError(
            'HWP 변환 도구(rhwp)가 설치되지 않았습니다. HWPX로 내려받아 한글에서 HWP로 저장하세요.', 'rhwp_missing', 501
        )
    with tempfile.TemporaryDirectory() as tmp:
        src, out = Path(tmp) / 'draft.hwpx', Path(tmp) / 'draft.hwp'
        src.write_bytes(build_hwpx(report, mode, facts, context))
        try:
            done = subprocess.run(
                [tool, 'convert', str(src), str(out), '--verify'], capture_output=True, text=True, timeout=120
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise PilotError(f'HWP 변환을 실행하지 못했습니다: {exc}', 'rhwp_failed', 500) from exc
        if done.returncode != 0 or not out.is_file():
            detail = (done.stderr or done.stdout).strip()[-400:]
            raise PilotError(f'HWP 변환에 실패했습니다(종료 코드 {done.returncode}). {detail}', 'rhwp_failed', 500)
        return out.read_bytes()
