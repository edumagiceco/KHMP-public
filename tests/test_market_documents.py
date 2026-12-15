"""Synthetic PDF extraction checks. Run with the demo dependencies and Poppler."""

import importlib.util
import io
import shutil
import sys
import unittest
from pathlib import Path
from unittest.mock import patch


@unittest.skipUnless(
    importlib.util.find_spec('reportlab') and shutil.which('pdftotext') and shutil.which('pdftoppm'),
    'fuel-demo image dependencies required',
)
class MarketDocuments(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src = str(Path(__file__).resolve().parents[1] / 'fuel-demo')
        with patch.object(sys, 'path', [src, *sys.path]):
            from market_report import documents
        cls.docs = documents

    def read(self, kind, *args):
        raw = self.docs.make_pdf(kind, *args)
        self.assertEqual(raw, self.docs.make_pdf(kind, *args))
        doc = self.docs.extract(raw, 'X' if kind == 'MAY' else 'Y')
        self.assertEqual(doc['pages'], 2)
        self.assertEqual(doc['date'], '2026-05-15' if kind == 'MAY' else '2026-12-08')
        self.assertEqual(set(e['page'] for e in doc['evidence']), {1, 2})
        self.assertEqual([e['topic'] for e in doc['evidence'] if e['kind'] == 'text'], ['supply', 'demand', 'stock'])
        self.assertEqual(len(set(e['id'] for e in doc['evidence'])), len(doc['evidence']))
        for e in doc['evidence']:
            left, top, right, bottom = e['box']
            self.assertTrue(0 <= left < right <= 1 and 0 <= top < bottom <= 1)
            if e['kind'] == 'table':
                a, b, c, d = e['cellBox']
                self.assertTrue(left <= a < c <= right and top <= b < d <= bottom)
                self.assertEqual((e['region'], e['year'], e['scenario'], e['unit']), ('EU', 2029, 'base', 'index'))
        return doc

    @staticmethod
    def table_cells(doc):
        return [(e['number'], e['term'], e['value']) for e in doc['evidence'] if e['kind'] == 'table']

    def test_reference_issues_and_correction(self):
        may, first, update, partial = [self.read(k) for k in ('MAY', 'A', 'B', 'C')]
        self.assertEqual(self.table_cells(may), [(31, 'long', '31.20')])
        self.assertEqual(self.table_cells(first), [(31, 'spot', '28.50'), (33, 'long', '33.10')])
        self.assertEqual(self.table_cells(update), self.table_cells(first))
        self.assertEqual(self.table_cells(partial), [(31, 'spot', '28.50')])
        self.assertNotEqual(first['sha256'], update['sha256'])
        self.assertIn('maintenance on schedule', may['evidence'][0]['text'])
        self.assertIn('no replacement shipments', first['evidence'][0]['text'])
        self.assertIn('Correction Notice', update['evidence'][0]['text'])
        self.assertIn('confirmed normal shipments', update['evidence'][0]['text'])
        self.assertIn('unchanged', update['evidence'][1]['text'])
        self.assertIn('enough stock', update['evidence'][2]['text'])

    def test_page_table_and_value_variants(self):
        for n, value in [(41, '30.70'), (1, '32.00'), (7, '34.30'), (88, '0.01'), (99, '999.99')]:
            doc = self.read('D', value, n)
            self.assertEqual(self.table_cells(doc), [(n, 'long', value), (31, 'spot', '28.50')])
            self.assertEqual(doc['evidence'][0]['page'], 1)
            self.assertEqual(doc['evidence'][-1]['page'], 2)

    def test_reject_invalid_issues(self):
        for value, number in [('0.00', 45), ('24.000', 45), ('NaN', 45), ('23.0', 31), (11, -3), (11, 100)]:
            with self.assertRaises(ValueError):
                self.docs.make_pdf('D', value, number)
        raw = self.docs.make_pdf('A')
        for before, after in [
            (b'2026-12-08', b'2027-12-08'),
            (b'Index', b'Price'),
            (b'2029', b'2035'),
            (b'European Conversion', b'American Conversion'),
        ]:
            with self.subTest(field=before), self.assertRaises(ValueError):
                self.docs.extract(raw.replace(before, after), 'Y')

    def test_unreadable_and_limits(self):
        for page_count in (1, 13):
            stream = io.BytesIO()
            c = self.docs.Canvas(stream, invariant=1)
            for _ in range(page_count):
                c.rect(20, 20, 10, 10)
                c.showPage()
            c.save()
            with self.assertRaises(ValueError):
                self.docs.extract(stream.getvalue(), 'X')
        for raw in (b'not a bulletin', b'%PDF-1.4 ' + bytes(3_000_000)):
            with self.assertRaises(ValueError):
                self.docs.extract(raw, 'X')

    def test_page_rendering(self):
        raw = self.docs.make_pdf('B')
        a, b = [self.docs.render_page(raw, p) for p in [1, 2]]
        self.assertTrue(a.startswith(b'\x89PNG') and b.startswith(b'\x89PNG'))
        self.assertNotEqual(a, b)
        for page in [0, 3, 13, -1, True]:
            with self.assertRaises(ValueError):
                self.docs.render_page(raw, page)
