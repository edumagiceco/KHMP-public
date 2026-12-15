"""HWPX review and approval copies built from the same verified report revision."""

from __future__ import annotations

from io import BytesIO
from zipfile import ZipFile

from hwpx import BODY_WIDTH, CH, TEMPLATE, _Writer, build_hwpx

TITLE = '유럽 변환시장 장기 전망 보고서'


def _banner(w: _Writer, title: str, label: str, *, appendix=False) -> None:
    """Use the fuel office's two-rule heading on the front sheet and the appendix."""
    band = w.table(
        [BODY_WIDTH],
        [
            [w.cell([w.para(w.run(title, 'title'), 'title')], 'title', (0, 0, 0, 0))],
            [w.cell([w.para(w.run(label, 'byline'), 'byline')], 'byline', (0, 0, 0, 0))],
        ],
        fill='title_tbl',
        heights=[3054, 1666],
    )
    settings = '' if appendix else (TEMPLATE / 'Contents/secpr.xml').read_text(encoding='utf-8')
    para = w.para(f'<hp:run charPrIDRef="{CH["body"]}">{settings}{band}<hp:t/></hp:run>', 'first')
    if appendix:
        # Only the outer paragraph starts a new page, not the cells in the table.
        para = para.replace('pageBreak="0"', 'pageBreak="1"', 1)
    w.parts.append(para)


def _comparison(w: _Writer, comparison: dict, sources: dict) -> None:
    headers = []
    for ref in comparison['refs']:
        doc, cell = sources[ref]
        headers.append(f"{doc['date']}  표 {cell['number']}  [{ref}]")
    headers.append('두 발행호 간 차이')
    values = [comparison[k] for k in ('before', 'after', 'delta')]
    w.add(
        w.run('2029년 장기 전망지수', 'cell_head') + w.run('   기본 시나리오 · 단위는 지수 포인트', 'source'),
        'section_next',
    )
    rows = [
        [
            w.cell([w.para(w.run(t, 'label_bold'), 'center')], style)
            for t, style in zip(headers, ['head_first', 'head', 'head_last'], strict=True)
        ],
        [
            w.cell([w.para(w.run(t, 'head' if i == 2 else 'body'), 'center')], 'row_last' if i == 2 else 'row')
            for i, t in enumerate(values)
        ],
    ]
    w.parts.append(w.table_para(w.table([17500, 17500, 12800], rows, heights=[2200, 2800]), 'first'))
    w.add(w.run(f"검산식    {values[1]} − {values[0]} = {values[2]}", 'source'), 'right')


def _appendix(w: _Writer, run: dict, cited: set[str], label: str) -> None:
    _banner(w, '판단 근거 및 검토 기록', label, appendix=True)
    for doc in run['docs']:
        w.add(
            w.run(doc['title'], 'head') + w.run(f"    {doc['date']}  ·  PDF {doc['pages']}쪽", 'source'), 'section_next'
        )
        for item in doc['evidence']:
            ref = item['id']
            if ref not in cited:
                continue
            loc = f"[{ref}]  {item['page']}쪽"
            if item['kind'] == 'table':
                series = '장기' if item['term'] == 'long' else '현물'
                text = f"표 {item['number']}  ·  {series}  ·  2029년 기본 시나리오  ·  지수 {item['value']}"
            else:
                text = item['text']
            w.add(w.run(loc + '    ', 'label_bold') + w.run(text, 'cell_label'), 'section_first')
    report = run['report']
    w.add(w.run('검토 기록', 'head'), 'section_next')
    if report.get('reason'):
        w.add(
            w.run('승인 사유    ' if not w.review else '수정 사유    ', 'label_bold')
            + w.run(report['reason'], 'cell_label'),
            'section_first',
        )
    w.add(
        w.run(f"모델    {run['model']}    ·    {run['calls']}회 호출    ·    {run['seconds']:.1f}초", 'cell_label'),
        'section_first',
    )
    w.add(w.run(f"실행 번호    {run['id']}    ·    문서 지문    {report['revision'][:12]}", 'source'), 'section_first')
    w.add(w.run('담당자 기입', 'head'), 'section_next')
    w.add(
        w.run('업무 실적    _________________________________________________________________', 'cell_label'), 'first'
    )
    w.add(
        w.run('향후 계획    _________________________________________________________________', 'cell_label'), 'first'
    )


def export(run: dict) -> bytes:
    """Only called with a server-owned snapshot. A failed or uncited run cannot be printed."""
    if run['state'] not in ('ready', 'approved'):
        raise ValueError('검토할 수 있는 보고서가 없습니다.')
    report = run['report']
    approved = run['state'] == 'approved'
    status = f"승인본 {report['version']}" if approved else '검토용 AI 초안'
    if run.get('mode') == 'examples':
        status = '예시 문안 · ' + (status if approved else '검토본')
    label = f'연료실  ·  합성 자료  ·  {status}'
    sources = {item['id']: (doc, item) for doc in run['docs'] for item in doc['evidence']}
    comparison = report['comparison']
    entries = [comparison, *report['sections']]
    if any(not entry['refs'] or not set(entry['refs']).issubset(sources) for entry in entries):
        raise ValueError('문서의 근거 번호를 확인하세요.')
    cited = {ref for entry in entries for ref in entry['refs']}
    w = _Writer('submit' if approved else 'review')
    _banner(w, TITLE, label)
    _comparison(w, comparison, sources)
    preview = [TITLE, label, f"{comparison['before']} → {comparison['after']}  ({comparison['delta']})"]
    # Reserve space for titles and the index table if a reviewer expands the draft.
    lines = sum((len(section['text']) + 35) // 36 for section in report['sections'])
    heading, body = ('head', 'cell_label') if lines > 16 else ('section', 'body')
    for idx, section in enumerate(report['sections'], 1):
        title = f"{idx}. {section['title']}"
        refs = '  '.join(f'[{ref}]' for ref in section['refs'])
        w.add(w.run(title, heading) + w.run('   ' + refs, 'source'), 'section_next')
        w.add(w.run(section['text'], body), 'section_first')
        preview.extend([title, section['text']])
    _appendix(w, run, cited, label)
    opening = (TEMPLATE / 'Contents/sec-open.xml').read_text(encoding='utf-8')
    xml = "<?xml version='1.0' encoding='UTF-8'?>\n" + opening + ''.join(w.parts) + '</hs:sec>'

    # Reuse package metadata, styles, and mimetype order from the legacy writer,
    # replacing only its single section and text preview for this document layout.
    template = build_hwpx({'title': f'{TITLE} · {status}', 'sections': []}, w.mode)
    content = {'Contents/section0.xml': xml.encode(), 'Preview/PrvText.txt': '\n'.join(preview)[:1024].encode()}
    output = BytesIO()
    with ZipFile(BytesIO(template)) as src, ZipFile(output, 'w') as dst:
        for member in src.infolist():
            name = member.filename
            dst.writestr(member, content[name] if name in content else src.read(name))
    return output.getvalue()
