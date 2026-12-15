"""Reproducible synthetic bulletins and Poppler-backed source locations.

The HTTP layer authorizes the exact PDF digest before extraction and rendering.
Only the emitter knows the exercise variants. The reader gets the PDF bytes.
"""

from __future__ import annotations

import re
import subprocess
import tempfile
from datetime import date
from decimal import Decimal
from io import BytesIO
from pathlib import Path

from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas

from pilot.ingest import pdf_chunks
from pilot.store import PilotError, digest
from pilot.tables import page_tables

WIDTH, HEIGHT = 560, 720
INK, TEAL, PAPER, MUTED, CORAL = '#123243', '#006B64', '#F6F7F1', '#496171', '#F2AD70'
MAX_BYTES = 3_000_000
MAX_PAGES = 12
CUTOFF = date(2026, 12, 12)

_MAY = (
    'The supplier completed planned maintenance on schedule. Carriers collected the booked loads '
    'and the operator reported normal dispatches.',
    'Buyers kept their annual conversion requirements steady. The survey found little change in the timing of orders.',
    'Regional distributors held inventories for near-term delivery. Longer commitments depended on fresh allocations.',
)
_DECEMBER = (
    'The supplier extended maintenance at its conversion facility. The restart date has not been set, '
    'and no replacement shipments have been confirmed.',
    'Buyers left annual conversion requirements unchanged. The timing of orders also remained stable.',
    'Distributors reported enough stock to cover deliveries in the near term. '
    'Inventory beyond the current delivery window remains uncommitted.',
)
_CORRECTION = (
    'Correction Notice. The supplier withdrew the maintenance extension and confirmed normal shipments. '
    'This update supersedes the previous dispatch notice.'
)
_EDITS = (
    'The operator postponed the end of its maintenance shutdown. No alternative volume has been secured '
    'and a new shipping date has yet to be agreed.',
    'The outage will last longer than planned. Substitute suppliers have not confirmed '
    'replacement volumes or delivery dates.',
    'Maintenance is taking more time than expected. The supplier cannot yet confirm '
    'the shipping date or the availability of replacement shipments.',
)


def make_pdf(kind, value='30.70', number=41) -> bytes:
    """Issue a deterministic two-page study PDF with no scenario code in its metadata."""
    if kind not in ('MAY', 'A', 'B', 'C', 'D'):
        raise ValueError('정보지 종류를 확인하세요.')
    may = kind == 'MAY'
    when = '2026-05-15' if may else '2026-12-08'
    paragraphs = _MAY if may else _DECEMBER
    if kind == 'B':
        paragraphs = (_CORRECTION, *_DECEMBER[1:])
    if kind == 'D':
        if not re.fullmatch(r'[0-9]{1,3}(?:\.[0-9]{1,2})?', str(value)) or Decimal(str(value)) <= 0:
            raise ValueError('지수는 0.01~999.99 사이로 입력하세요.')
        if not re.fullmatch(r'[1-9][0-9]?', str(number)) or int(number) == 31:
            raise ValueError('표 번호는 31을 제외한 1~99 사이로 입력하세요.')
        number = int(number)
        value = f'{Decimal(str(value)):.2f}'
        paragraphs = (_EDITS[number % len(_EDITS)], *_DECEMBER[1:])

    tables = [(31, 'Long-term', ['30.80', '31.20', '31.60'])] if may else [(31, 'Spot', ['27.90', '28.50', '28.80'])]
    if kind in ('A', 'B'):
        tables.append((33, 'Long-term', ['32.00', '33.10', '34.30']))
    if kind == 'D':
        tables.insert(0, (number, 'Long-term', ['32.00', value, '34.30']))

    stream = BytesIO()
    c = Canvas(stream, pagesize=(WIDTH, HEIGHT), invariant=1, pageCompression=0)
    c.setTitle('European conversion | ' + when)
    c.setAuthor('Channel Research / Synthetic training series')

    def rect(x, y, w, h, color):
        c.setFillColor(color)
        c.rect(x, HEIGHT - y - h, w, h, fill=1, stroke=0)

    def write(x, y, text, size=11, color=INK, font='Helvetica', right=False):
        c.setFillColor(color)
        c.setFont(font, size)
        (c.drawRightString if right else c.drawString)(x, HEIGHT - y, text)

    narratives = [
        ('Supplier dispatch', paragraphs[0]),
        ('Demand survey', paragraphs[1]),
        ('Inventory cover', paragraphs[2]),
    ]
    for page in (1, 2):
        editorial = page == (2 if kind == 'D' else 1)
        rect(0, 0, WIDTH, HEIGHT, PAPER)
        rect(0, 0, WIDTH, 177, INK)
        for i, h in enumerate((9, 15, 21)):
            rect(34 + i * 6, 46 - h, 4, h, CORAL if i == 2 else '#B3E0D7')
        write(62, 43, 'CHANNEL    /    MARKET REVIEW', 10, 'white', 'Helvetica-Bold')
        write(526, 43, 'Issued ' + when, 10, 'white', right=True)
        rect(34, 63, 492, 0.7, '#527285')
        write(34, 96, 'EUROPE     /     CONVERSION', 10, '#B3E0D7', 'Helvetica-Bold')
        write(34, 143, 'Market commentary' if editorial else 'Indicator tables', 37, 'white', 'Times-Roman')
        if editorial:
            for n, (title, body) in enumerate(narratives):
                y = 220 + n * 144
                write(34, y, f'0{n + 1}', 12, TEAL, 'Helvetica-Bold')
                write(76, y, title, 19, INK, 'Helvetica-Bold')
                for row, line in enumerate(simpleSplit(body, 'Helvetica', 13, 440)):
                    write(76, y + 27 + 18 * row, line, 13)
                if n < 2:
                    rect(34, y + 101, 492, 0.6, '#B8CBC8')
        else:
            for i, (num, term, cells) in enumerate(tables):
                y = 218 + 175 * i
                write(34, y, f'Table {num}. European Conversion / {term}', 15, INK, 'Helvetica-Bold')
                write(34, y + 19, '(Index)', 10, MUTED)
                rect(34, y + 32, 492, 31, TEAL)
                rect(34, y + 63, 492, 42, '#E0EEE8')
                write(47, y + 52, 'Scenario', 11, 'white', 'Helvetica-Bold')
                write(47, y + 89, 'Base', 13, INK, 'Helvetica-Bold')
                for col, cell in enumerate(cells):
                    x = 287 + 111 * col
                    write(x, y + 52, str(2028 + col), 11, 'white', 'Helvetica-Bold', True)
                    write(x, y + 89, cell, 13, INK, 'Helvetica-Bold', True)
            y = 213 + 175 * len(tables)
            rect(34, y, 3, 60, TEAL)
            write(49, y + 12, 'COVERAGE', 10, TEAL, 'Helvetica-Bold')
            write(49, y + 34, 'The series covers European conversion indicators by calendar year.', 11, MUTED)
            write(49, y + 51, 'Index points are survey estimates, not quoted transaction prices.', 11, MUTED)
        rect(34, 661, 492, 0.65, '#B8CBC8')
        write(34, 684, 'SYNTHETIC DATA    /    TRAINING USE ONLY', 9, MUTED, 'Helvetica-Bold')
        write(526, 684, f'{page:02}    /    02', 10, MUTED, 'Helvetica-Bold', True)
        c.showPage()
    c.save()
    return stream.getvalue()


def _check_bytes(raw):
    if not isinstance(raw, bytes) or not raw.startswith(b'%PDF-') or len(raw) > MAX_BYTES:
        raise ValueError('파일별 3MB 이내의 PDF 정보지가 필요합니다.')


def _box(chunk):
    return chunk['bbox']['box']


def _location(chunks):
    """Enclose the evidence with enough padding for a visible highlight."""
    width, height = chunks[0]['bbox']['page_size']
    left, top, right, bottom = zip(*map(_box, chunks))
    return [
        max(0, (min(left) - 4) / width),
        max(0, (min(top) - 4) / height),
        min(1, (max(right) + 4) / width),
        min(1, (max(bottom) + 4) / height),
    ]


def _candidate(table, chunks):
    title = re.fullmatch(r'European Conversion / (Long-term|Spot)', table['title'])
    if not title or table['units'] != 'Index' or table['columns'] != ['2028', '2029', '2030']:
        raise ValueError('표의 시장·지역·유형·단위 또는 대상 연도를 확인하세요.')
    rows = [r for r in table['rows'] if r['label'] == 'Base']
    if len(rows) != 1 or not rows[0]['aligned'] or len(rows[0]['values']) != len(table['columns']):
        raise ValueError('기본 시나리오 행의 숫자와 연도 위치를 확인하세요.')
    value = rows[0]['cells'].get('2029', '')
    if not re.fullmatch(r'[0-9]{1,3}\.[0-9]{2}', value) or Decimal(value) <= 0:
        raise ValueError('비교 대상 지수가 비어 있거나 유효하지 않습니다.')
    heading = f"Table {table['table']}. {table['title']}"
    starts = [i for i, c in enumerate(chunks) if c['text'] == heading]
    if len(starts) != 1:
        raise ValueError('표 제목 위치가 불명확합니다.')
    start = starts[0]
    end = next(
        (
            i
            for i in range(start + 1, len(chunks))
            if chunks[i]['text'].startswith('Table ') or chunks[i]['text'] == 'COVERAGE'
        ),
        len(chunks),
    )
    area = chunks[start:end]
    year = [c for c in area if c['text'] == '2029']
    if len(year) != 1:
        raise ValueError('원문 연도 위치를 확인할 수 없습니다.')
    right = _box(year[0])[2]
    cells = [c for c in area if c['text'] == value and abs(_box(c)[2] - right) < 1 and _box(c)[1] > _box(year[0])[3]]
    if len(cells) != 1:
        raise ValueError('원문 표와 추출한 지수의 위치가 일치하지 않습니다.')
    return {
        'kind': 'table',
        'page': table['page'],
        'box': _location(area),
        'cellBox': _location(cells),
        'text': f'{heading} (Index) | Base | 2029 | {value}',
        'number': int(table['table']),
        'term': 'long' if title[1] == 'Long-term' else 'spot',
        'value': value,
        'unit': 'index',
        'year': 2029,
        'region': 'EU',
        'market': 'conversion',
        'scenario': 'base',
    }


def extract(raw: bytes, doc: str) -> dict:
    """Read every page anew from authorized bytes, independent of filenames and expected results."""
    _check_bytes(raw)
    with tempfile.TemporaryDirectory(prefix='market-pdf-') as folder:
        path = Path(folder) / 'input.pdf'
        path.write_bytes(raw)
        try:
            chunks, pages, _ = pdf_chunks(path)
        except (OSError, PilotError) as exc:
            raise ValueError('PDF의 본문과 쪽 위치를 읽지 못했습니다. 텍스트 정보지를 확인하세요.') from exc
    if not 1 <= len(pages) <= MAX_PAGES:
        raise ValueError('정보지 한 권당 1~12쪽까지 처리할 수 있습니다.')
    issued = set()
    evidence = []
    for page in pages:
        text = page['text']
        dates = re.findall(r'\bIssued\s+(\d{4}-\d{2}-\d{2})\b', text)
        if len(dates) != 1 or not re.search(r'EUROPE\s*/\s*CONVERSION', text):
            raise ValueError('각 쪽의 발행일과 시장을 확인하세요. 스캔 이미지는 지원하지 않습니다.')
        issued.add(date.fromisoformat(dates[0]))
        parts = [c for c in chunks if c['page'] == page['page'] and c['kind'] == 'paragraph']
        if 'Market commentary' in text:
            # Retain the full Correction Notice, including blocks marked non_analysis by pdf_chunks.
            topics = {'Supplier dispatch': 'supply', 'Demand survey': 'demand', 'Inventory cover': 'stock'}
            headings = [i for i, c in enumerate(parts) if c['text'] in topics]
            if len(headings) != len(topics) or {parts[i]['text'] for i in headings} != set(topics):
                raise ValueError('시장 본문의 공급·수요·재고 문단을 모두 확인할 수 없습니다.')
            for start, stop in zip(headings, headings[1:] + [len(parts)]):
                body = [
                    c for c in parts[start + 1 : stop] if _box(c)[1] < page['height'] * 0.90 and not c['text'].isdigit()
                ]
                if not body or not body[-1]['text'].endswith('.'):
                    raise ValueError('본문 일부가 누락됐습니다. 정보지를 확인하세요.')
                evidence.append(
                    {
                        'kind': 'text',
                        'page': page['page'],
                        'box': _location(body),
                        'text': ' '.join(c['text'] for c in body),
                        'topic': topics[parts[start]['text']],
                    }
                )
        elif 'Indicator tables' in text:
            tables = page_tables(page['page'], text)
            if not tables or len(tables) != len(re.findall(r'(?m)^\s*Table\s+\d+\.', text)):
                raise ValueError('원문에서 지수표 제목 또는 행을 확인할 수 없습니다.')
            evidence.extend(_candidate(table, parts) for table in tables)
        else:
            raise ValueError('정보지의 본문 또는 표 형식을 확인하세요.')
    if len(issued) != 1 or max(issued) > CUTOFF:
        raise ValueError('발행일이 서로 다르거나 분석 기준일 이후입니다.')
    when = issued.pop()
    if {e['kind'] for e in evidence} != {'text', 'table'}:
        raise ValueError('지수표와 해설 원문이 모두 필요합니다.')
    for n, entry in enumerate(evidence, 1):
        entry['id'] = f'{doc}{n}'
        entry['doc'] = doc
    edition = ' 정정호' if any('Correction Notice' in e['text'] for e in evidence) else '호'
    return {
        'doc': doc,
        'date': when.isoformat(),
        'title': f'유럽 변환시장 {when.month}월{edition}',
        'pages': len(pages),
        'evidence': evidence,
        'sha256': digest(raw),
    }


def render_page(raw: bytes, page: int) -> bytes:
    """Render the same source used for extraction without retaining a filesystem copy."""
    _check_bytes(raw)
    if type(page) is not int or not 1 <= page <= MAX_PAGES:
        raise ValueError('올바른 쪽 번호를 선택하세요.')
    try:
        result = subprocess.run(
            ['pdftoppm', '-f', str(page), '-l', str(page), '-scale-to', '1440', '-singlefile', '-png', '-'],
            input=raw,
            capture_output=True,
            check=True,
            timeout=12,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError('해당 쪽을 표시할 수 없습니다.') from exc
    if not result.stdout.startswith(b'\x89PNG'):
        raise ValueError('해당 쪽을 표시할 수 없습니다.')
    return result.stdout
