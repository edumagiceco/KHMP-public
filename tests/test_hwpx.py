"""작성 초안 한글(HWPX/HWP) 내보내기 시험. 합성 보고서만 쓴다."""

from __future__ import annotations

import os
import re
import subprocess
import unittest
import xml.etree.ElementTree as ET
from datetime import date
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from zipfile import ZIP_STORED, ZipFile

from pilot import hwpx
from pilot.store import PilotError

HP = '{http://www.hancom.co.kr/hwpml/2011/paragraph}'
HH = '{http://www.hancom.co.kr/hwpml/2011/head}'


def sample_report(years=('2026', '2027', '2028')):
    years = list(years)
    return {
        'case_id': 'ENR-26Q1',
        'run_id': 'wr-0123456789abcdef',
        'market': '농축',
        'period': '2026-Q1',
        'title': '’26년 1분기 원전연료시장 분석(농축) — Agent 초안',
        'sections': [
            {
                'key': 'market',
                'heading': '시장 동향',
                'sentences': [
                    {
                        'text': '(현물) 현물가 $150 & 장기가 <안정> 유지함. U.S. 거래 1.5백만SWU 기록함. '
                        '(장기) 장기가 $1.67 상승함.',
                        'subheading': '시장가격',
                        'numbers': [{'kind': 'quantity', 'supported': True}],
                        'fact_ids': ['P1'],
                        'block_ids': [],
                    },
                    {
                        'text': '거래량 9.9백만SWU 기록함.',
                        'subheading': '거래동향',
                        'numbers': [{'kind': 'quantity', 'supported': False}],
                        'fact_ids': [],
                        'block_ids': [],
                    },
                ],
            },
            {
                'key': 'supply_demand',
                'heading': '수요·공급 전망',
                'sentences': [
                    {'text': '수요 증가 전망임.', 'subheading': '수요전망', 'fact_ids': ['S1'], 'block_ids': []},
                    {'text': '공급 부족 지속됨.', 'subheading': '공급전망', 'fact_ids': [], 'block_ids': []},
                ],
                'data_tables': [
                    {
                        'title': '수요 전망 비교(코드 작성)',
                        'unit': '백만SWU',
                        'years': years,
                        'rows': [{'label': '금회', 'values': {years[0]: '60.1'}}],
                    }
                ],
            },
            {'key': 'price_outlook', 'heading': '가격 전망', 'sentences': []},
            {
                'key': 'judgment',
                'heading': '담당자 전망 판단근거',
                'sentences': [{'text': '상승 예상.', 'subheading': '단기 2026~2027', 'fact_ids': [], 'block_ids': []}],
            },
            {
                'key': 'implications',
                'heading': '시사점',
                'sentences': [{'text': '계약 검토 필요.', 'subheading': '시사점', 'fact_ids': [], 'block_ids': []}],
            },
            {'key': 'work_plan', 'heading': '향후 계획', 'sentences': [], 'placeholder': '담당자 입력'},
        ],
        'forecast': {
            'years': years,
            'unit': 'US$/SWU',
            'rows': [
                {'label': 'UxC High', 'values': {y: '160.00' for y in years}},
                {'label': 'UxC Mid', 'values': {y: '150.00' for y in years}},
                {'label': 'UxC Low', 'values': {y: '140.00' for y in years}},
                {'label': '담당자 전망', 'values': {years[0]: '148'}, 'basis': '기준선 조정'},
                {'label': 'ERI', 'values': {}, 'placeholder': '담당자 입력'},
            ],
        },
    }


def sample_facts(years=('2026', '2027', '2028')):
    return [
        {'id': 'P2', 'issue': 'input', 'kind': 'projection', 'label': 'UxC Mid (중간값)',
         'values': {y: '$150.00' for y in years}},
        {'id': 'D2', 'issue': 'computed', 'kind': 'projection_change', 'label': 'UxC Mid (중간값) 직전 호 대비',
         'values': {y: '-2.50' for y in years}},
        {'id': 'P28', 'issue': 'input', 'kind': 'lt_contracts_total', 'label': 'Total Quantity thousand SWU',
         'values': {'2022': '23,176', '2023': '15,216'}},
    ]  # fmt: skip


CONTEXT = {'previous_label': '(2025.12)', 'current_label': '(2026.03)', 'today': date(2026, 4, 6)}


def texts(element) -> str:
    return ''.join(t.text or '' for t in element.iter(f'{HP}t'))


class HwpxExport(unittest.TestCase):
    def build(self, mode='review', report=None, facts=None):
        data = hwpx.build_hwpx(report or sample_report(), mode, sample_facts() if facts is None else facts, CONTEXT)
        z = ZipFile(BytesIO(data))
        return z, ET.fromstring(z.read('Contents/section0.xml'))

    def test_package_layout(self):
        z, _ = self.build()
        names = z.namelist()
        self.assertEqual(names[0], 'mimetype')
        self.assertEqual(z.getinfo('mimetype').compress_type, ZIP_STORED)
        self.assertEqual(z.read('mimetype'), b'application/hwp+zip')
        for name in names:
            if name.endswith(('.xml', '.hpf', '.rdf')):
                ET.fromstring(z.read(name))
        self.assertIn('2026년 1분기 원전연료시장 분석(농축)', z.read('Contents/content.hpf').decode('utf-8'))
        self.assertNotIn('masterpage', ' '.join(names).lower())

    def test_style_ids_exist(self):
        z, section = self.build()
        header = ET.fromstring(z.read('Contents/header.xml'))
        chars = header.find(f'.//{HH}charProperties')
        self.assertEqual(int(chars.get('itemCnt')), len(chars.findall(f'{HH}charPr')))
        char_ids = {int(c.get('id')) for c in chars.findall(f'{HH}charPr')}
        para_ids = {int(p.get('id')) for p in header.iter(f'{HH}paraPr')}
        fill_ids = {int(b.get('id')) for b in header.iter(f'{HH}borderFill')}
        self.assertLessEqual(set(hwpx.CH.values()), char_ids)
        self.assertLessEqual(set(hwpx.PA.values()), para_ids)
        self.assertLessEqual(set(hwpx.BF.values()), fill_ids)
        self.assertLessEqual({int(r.get('charPrIDRef')) for r in section.iter(f'{HP}run')}, char_ids)
        secpr = next(section.iter(f'{HP}secPr'))
        self.assertEqual(secpr.get('masterPageCnt'), '0')
        self.assertIsNone(secpr.find(f'{HP}masterPage'))

    def test_template_has_no_reference_text(self):
        header = (hwpx.TEMPLATE / 'Contents' / 'header.xml').read_text(encoding='utf-8')
        self.assertEqual(re.findall(r'<hp:t>|<hh:t>', header), [])
        for name in ['성락규', '연료수급부', '2411']:
            self.assertNotIn(name, header + (hwpx.TEMPLATE / 'Contents' / 'secpr.xml').read_text(encoding='utf-8'))

    def test_review_and_submit(self):
        _, review = self.build('review')
        _, submit = self.build('submit')
        r, s = texts(review), texts(submit)
        for t in (r, s):
            self.assertIn('2026년 1분기 원전연료시장 분석(농축)', t)
            self.assertIn('현물가 $150 & 장기가 <안정> 유지함.', t)
            self.assertIn('끝.', t)
            self.assertNotIn('Agent 초안', t)
        self.assertIn('[출처: P1]', r)
        self.assertIn('⚠근거 미확인 수치', r)
        self.assertIn('검토용 AI 초안', r)
        self.assertIn('담당자 전망 근거: 기준선 조정', r)
        self.assertNotIn('[출처', s)
        self.assertNotIn('⚠', s)
        self.assertIn("'26. 4. 6.(월) 연료수급부", s)
        with self.assertRaises(PilotError):
            hwpx.section_xml(sample_report(), 'final')

    def test_section_order(self):
        _, section = self.build('submit')
        joined = texts(section)
        order = [joined.find(h) for h in ['1. 시장 동향', '2. 수요 전망', '3. 공급 전망', '4. 가격 전망',
                                          '5. 시사점', '6. 주요 업무계획 (농축)']]  # fmt: skip
        self.assertEqual(order, sorted(order))
        self.assertNotIn(-1, order)
        self.assertIn('’26년 1분기 업무실적', joined)
        self.assertIn('’26년 2분기 업무계획', joined)

    def test_points_split(self):
        groups = hwpx.split_points('(현물) A가 오름. U.S. 물량 $1.67 증가함. (장기) B 유지됨.')
        self.assertEqual([g['label'] for g in groups], ['현물', '장기'])
        self.assertEqual(groups[0]['sentences'], ['A가 오름.', 'U.S. 물량 $1.67 증가함.'])
        self.assertEqual(groups[1]['sentences'], ['B 유지됨.'])
        # 글자는 그대로: 라벨과 문장을 다시 이으면 원문(공백 정리)과 같다.
        text = '(현물) 현물가 $150 & 장기가 <안정> 유지함. U.S. 거래 1.5백만SWU 기록함. (장기) 장기가 $1.67 상승함.'
        again = hwpx.split_points(text)
        rebuilt = ' '.join((f"({g['label']}) " if g['label'] else '') + ' '.join(g['sentences']) for g in again)
        self.assertEqual(rebuilt, text)
        self.assertEqual(hwpx.split_points('(주) 회사가 성장함.')[0]['label'], '주')

    def test_price_table(self):
        _, section = self.build('submit')
        tables = [t for t in section.iter(f'{HP}tbl') if '담당자 전망' in texts(t)]
        self.assertEqual(len(tables), 1)
        t = texts(tables[0])
        self.assertIn('직전 분석(2025.12)', t)
        self.assertIn('152.50', t)  # 직전 Mid = 금번 150.00 - (-2.50)
        self.assertIn('금번 분석(2026.03)', t)
        self.assertIn('148.00', t)  # 담당자 전망은 UxC와 같은 소수 자릿수로
        self.assertNotIn('ERI', t)
        # 직전 대비 증감이 없으면 직전 행을 만들지 않는다.
        _, plain = self.build('submit', facts=[])
        price = [t for t in plain.iter(f'{HP}tbl') if '담당자 전망' in texts(t)][0]
        self.assertNotIn('직전 분석', texts(price))

    def test_long_years_split_evenly(self):
        years = [str(y) for y in range(2026, 2042)]
        _, section = self.build('submit', sample_report(years), sample_facts(years))
        price = [t for t in section.iter(f'{HP}tbl') if '담당자 전망' in texts(t)]
        self.assertEqual(len(price), 2)
        self.assertEqual([int(t.get('colCnt')) for t in price], [10, 10])  # 묶음·구분 + 8년씩
        self.assertIn('’34', texts(price[1]))

    def test_side_tables_and_figure_slots(self):
        _, section = self.build('submit')
        t = texts(section)
        self.assertIn('[장기계약 체결 물량]', t)
        self.assertIn('물량(천SWU)', t)
        self.assertIn('[UxC Mid 전망 변화]', t)
        self.assertIn('[현물가격·거래량 추이]', t)
        self.assertIn('[수요·공급 전망 그래프]', t)
        _, review = self.build('review')
        self.assertIn('[장기계약 체결 물량 · P28]', texts(review))
        _, bare = self.build('submit', facts=[])
        self.assertNotIn('장기계약 체결 물량', texts(bare))
        self.assertIn('[현물가격·거래량 추이]', texts(bare))

    def test_tables_cover_grid_once(self):
        _, section = self.build('review')
        for tbl in section.iter(f'{HP}tbl'):
            rows, cols = int(tbl.get('rowCnt')), int(tbl.get('colCnt'))
            self.assertEqual(len(tbl.findall(f'{HP}tr')), rows)
            seen = []
            for tc in tbl.findall(f'{HP}tr/{HP}tc'):
                c, r = int(tc.find(f'{HP}cellAddr').get('colAddr')), int(tc.find(f'{HP}cellAddr').get('rowAddr'))
                cs, rs = int(tc.find(f'{HP}cellSpan').get('colSpan')), int(tc.find(f'{HP}cellSpan').get('rowSpan'))
                seen += [(r + dr, c + dc) for dr in range(rs) for dc in range(cs)]
            self.assertEqual(sorted(seen), [(r, c) for r in range(rows) for c in range(cols)])

    def test_ids_unique(self):
        _, section = self.build()
        ids = [p.get('id') for p in section.iter(f'{HP}p')] + [t.get('id') for t in section.iter(f'{HP}tbl')]
        self.assertEqual(len(ids), len(set(ids)))

    def test_same_subheading_merged(self):
        report = sample_report()
        report['sections'][0]['sentences'].insert(1, {'text': '추가 문장임.', 'subheading': '시장가격',
                                                      'fact_ids': [], 'block_ids': []})  # fmt: skip
        _, section = self.build('submit', report)
        self.assertEqual(texts(section).count('(시장가격)'), 1)
        self.assertIn('추가 문장임.', texts(section))

    def test_long_block_full_width(self):
        report = sample_report()
        long_text = ' '.join(f'문장 {i}은 길게 이어짐.' for i in range(120))
        report['sections'][0]['sentences'][0]['text'] = long_text
        _, section = self.build('submit', report)
        two_col = [t for t in section.iter(f'{HP}tbl') if t.get('colCnt') == '2' and '(시장가격)' in texts(t)]
        self.assertEqual(two_col, [])
        self.assertIn('문장 119은 길게 이어짐.', texts(section))
        self.assertIn('[장기계약 체결 물량]', texts(section))

    def test_headlines(self):
        report = sample_report()
        for i, section in enumerate(report['sections']):
            for j, s in enumerate(section['sentences']):
                s['id'] = f'A{i}{j}'
        report['headlines'] = {'A00': '현물가 강세 지속', 'judgment': '단기 상승 우세', 'A10': '수요 증가 전망'}
        _, section = self.build('submit', report)
        t = texts(section)
        self.assertIn('□ (시장가격) 현물가 강세 지속', t)
        self.assertIn('□ (수요전망) 수요 증가 전망', t)
        self.assertIn('□ (종합전망) 단기 상승 우세', t)
        self.assertIn('□ (거래동향)', t)  # 요약이 없는 묶음은 소제목만

    def test_periods(self):
        self.assertEqual(hwpx.period_title('2023-H2'), '2023년 하반기')
        self.assertEqual(hwpx.next_period('2023-Q4'), '2024-Q1')
        self.assertEqual(hwpx.next_period('2023-H2'), '2024-H1')
        self.assertEqual(hwpx.short_period('2026-H1'), '’26년 상반기')


class HwpConvert(unittest.TestCase):
    def test_missing_tool_refused(self):
        with patch.dict(os.environ, {'RHWP_BIN': ''}), patch('shutil.which', return_value=None):
            with self.assertRaises(PilotError) as ctx:
                hwpx.build_hwp(sample_report())
        self.assertEqual(ctx.exception.code, 'rhwp_missing')

    # 실행 파일을 만들지 않고 subprocess.run을 바꿔 끼운다(컨테이너 /tmp는 실행 금지).
    def test_convert_called_with_hwpx(self):
        seen = {}

        def fake_run(args, **kwargs):
            seen['args'] = args
            self.assertTrue(Path(args[2]).read_bytes().startswith(b'PK'))
            Path(args[3]).write_bytes(b'HWP-OK')
            return subprocess.CompletedProcess(args, 0, '', '')

        with patch.dict(os.environ, {'RHWP_BIN': '/opt/rhwp/rhwp'}), patch('subprocess.run', fake_run):
            self.assertEqual(hwpx.build_hwp(sample_report(), 'submit'), b'HWP-OK')
        self.assertEqual(seen['args'][:2], ['/opt/rhwp/rhwp', 'convert'])
        self.assertTrue(seen['args'][2].endswith('.hwpx') and seen['args'][3].endswith('.hwp'))
        self.assertIn('--verify', seen['args'])

    def test_convert_failure_reported(self):
        def fake_run(args, **kwargs):
            return subprocess.CompletedProcess(args, 3, '', 'verify mismatch')

        with patch.dict(os.environ, {'RHWP_BIN': '/opt/rhwp/rhwp'}), patch('subprocess.run', fake_run):
            with self.assertRaises(PilotError) as ctx:
                hwpx.build_hwp(sample_report())
        self.assertEqual(ctx.exception.code, 'rhwp_failed')
        self.assertIn('verify mismatch', str(ctx.exception))


if __name__ == '__main__':
    unittest.main()
