"""Check both editions of the live market demo's synthetic HWPX document."""

from __future__ import annotations

import sys
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZIP_STORED, ZipFile

with patch.object(sys, 'path', [str(Path(__file__).resolve().parents[1] / 'fuel-demo'), *sys.path]):
    from market_report.exporter import export


def snapshot(approved=False):
    docs = []
    for prefix, issue, number, value in [('X', '2026-05-15', 31, '31.20'), ('Y', '2026-12-08', 41, '30.70')]:
        evidence = [
            {
                'id': prefix + '1',
                'kind': 'text',
                'page': 1,
                'text': 'The supplier confirmed the scheduled deliveries & notified the buyer.',
            },
            {'id': prefix + '2', 'kind': 'table', 'page': 2, 'term': 'long', 'value': value, 'number': number},
            {'id': prefix + '3', 'kind': 'text', 'page': 1, 'text': 'Uncited material'},
        ]
        docs.append({'title': f'유럽 변환시장 {issue[5:7]}월호', 'date': issue, 'pages': 2, 'evidence': evidence})
    return {
        'id': 'demo-20261212',
        'docs': docs,
        'state': 'approved' if approved else 'ready',
        'model': 'demo-model',
        'seconds': 10.2,
        'calls': 2,
        'report': {
            'revision': 'abcdef6789012',
            'comparison': {'before': '31.20', 'after': '30.70', 'delta': '−0.50', 'refs': ['X2', 'Y2']},
            'sections': [
                {
                    'id': 'opinion',
                    'title': '종합 판단',
                    'text': '공급사가 예정된 출하를 확인했다.',
                    'refs': ['X1', 'Y1'],
                },
                {
                    'id': 'notes',
                    'title': '확인 사항',
                    'text': '<확인> 구매자 & 공급자의 일정을 대조한다.',
                    'refs': ['Y1'],
                },
            ],
            'reason': '공급사 공지 대조 완료',
            **({'version': 'M02'} if approved else {}),
        },
    }


class MarketReportExport(unittest.TestCase):
    def test_review_and_approved_copies(self):
        for approved in (True, False):
            with self.subTest(approved=approved):
                run = snapshot(approved)
                status = '승인본 M02' if approved else '검토용 AI 초안'
                with ZipFile(BytesIO(export(run))) as package:
                    self.assertIsNone(package.testzip())
                    self.assertEqual(package.namelist()[0], 'mimetype')
                    self.assertEqual(package.getinfo('mimetype').compress_type, ZIP_STORED)
                    for file in ('Contents/content.hpf', 'Preview/PrvText.txt'):
                        self.assertIn(status, package.read(file).decode())
                    root = ET.fromstring(package.read('Contents/section0.xml'))
                    content = ''.join(root.itertext())
                    for value in (
                        status,
                        run['id'],
                        run['model'],
                        run['report']['reason'],
                        '−0.50',
                        '31.20',
                        '30.70',
                        '표 41',
                        '표 31',
                        '2026-12-08',
                        '2026-05-15',
                        '[Y1]  1쪽',
                        '[X2]  2쪽',
                        '합성 자료',
                        run['docs'][0]['evidence'][0]['text'],
                    ):
                        self.assertIn(value, content)
                    self.assertNotIn('Uncited material', content)
                    for entry in run['report']['sections']:
                        self.assertIn(entry['text'], content)
                    self.assertEqual(len(root.findall('./{*}p[@pageBreak="1"]')), 1)
                    ids = [p.get('id') for p in root.findall('.//{*}p')]
                    self.assertEqual(len(ids), len(set(ids)))

    def test_cannot_export_uncited_or_incomplete_run(self):
        for bad in ([], ['Y9']):
            run = snapshot()
            run['report']['sections'][0]['refs'] = bad
            with self.assertRaises(ValueError):
                export(run)
        held = snapshot()
        held['state'] = 'held'
        with self.assertRaises(ValueError):
            export(held)
