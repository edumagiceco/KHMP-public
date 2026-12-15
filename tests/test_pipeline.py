"""Shared fixture, extraction helpers, number guards, read boundaries and HTTP guards (synthetic data only).

The extractive report, its review screen and their tests were removed in stage 2 (plan 2-4). Fixture and
HTTPTests stay because the ledger and backup tests build on them.
"""

from __future__ import annotations

import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from pilot.ingest import hwp_chunks, layout_flags, prose
from pilot.numbers import currencies, numbers, units
from pilot.retrieval import search
from pilot.server import PilotHTTPServer, make_handler
from pilot.store import PilotError, Store, digest


class Fixture(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / 'data').mkdir()
        self.store = Store(self.root, self.root / '.pilot')
        self.text = 'Spot price is 47 US$/SWU. Long-term price is 49 US$/SWU. Demand and supply risks remain uncertain.'
        with self.store.connect() as conn:
            for i, role in [(1, 'train_input'), (2, 'train_reference'), (3, 'valid_reference'), (4, 'out_of_scope')]:
                sid = f'SRC-{i:03}'
                path = self.root / 'data' / f'{sid}.txt'
                path.write_text(f'synthetic original {sid}')
                conn.execute(
                    """INSERT INTO documents(id,path,title,format,sha256,bytes,page_count,market,period,role,status,extractor,block_count)
                    VALUES(?,?,?,?,?,?,?,?,?,?,'ready','synthetic-fixture',4)""",
                    (sid, str(path.relative_to(self.root)), sid, 'pdf' if i == 1 else 'hwp', digest(path.read_bytes()),
                     path.stat().st_size, 3 if i == 1 else None, '농축', '2020-Q2', role),
                )  # fmt: skip
                for j, section in enumerate(['시장동향', '수요·공급', '가격 전망', '시사점'], 1):
                    bid = f'{sid}-test{j}'
                    body = self.text + f' Evidence segment {j}.'
                    conn.execute(
                        "INSERT INTO blocks(id,source_id,page,ordinal,line_start,line_end,kind,section,text,raw_text,text_hash,bbox,quality_flags) VALUES(?,?,?,?,?,?,'paragraph',?,?,?,?,?,?)",
                        (bid, sid, 3 if i == 1 else None, j, j, j, section, body, body, digest(body), '{}', '[]'),
                    )
                    conn.execute('INSERT INTO block_search VALUES(?,?,?)', (bid, sid, body))
            conn.execute(
                "INSERT INTO report_cases VALUES('ENR-20Q2',1,'농축','2020-Q2','TRAIN','guide','report','SRC-002','SRC-001',NULL,'full','')"
            )
            conn.execute(
                "INSERT INTO report_cases VALUES('ENR-21Q2',2,'농축','2021-Q2','VALID','main','report','SRC-003','SRC-001',NULL,'full','')"
            )

    def tearDown(self):
        self.tmp.cleanup()

    def assertCode(self, code, fn, *args, **kwargs):
        with self.assertRaises(PilotError) as cm:
            fn(*args, **kwargs)
        self.assertEqual(cm.exception.code, code)


class IngestionTests(unittest.TestCase):
    def test_hwp_tables_preserve_empty_cells_and_lines(self):
        chunks = hwp_chunks(
            '1. 가격 전망\n표 설명\n구분 | 2020 | 2021\n중립 | | 49\n2. 시사점\n□ 검토가 필요합니다.\n### Comments\n- 작성 중 메모'
        )
        table = next(b for b in chunks if b['kind'] == 'table_candidate')
        self.assertEqual(table['table_json']['rows'][1], ['중립', '', '49'])
        self.assertEqual((table['line_start'], table['line_end']), (3, 4))
        self.assertFalse(table['table_json']['verified'])
        self.assertEqual(chunks[-1]['kind'], 'comment')

    def test_prose_dehyphenation_does_not_change_numbers(self):
        self.assertEqual(prose('mar-\nket 47.00\nUS$/SWU'), 'market 47.00 US$/SWU')
        self.assertIn('2020-2021', prose('2020-2021'))

    def test_chart_axis_interleaving_is_flagged(self):
        raw = 'The market has been LT-SNIV upgraded Spot Price and Term Price 91 93 95 97 99 01 03 05 reading.'
        self.assertIn('layout_review', layout_flags(raw))
        self.assertEqual(layout_flags('Spot price is 47.00 and long-term price is 49.00 per SWU.'), [])


class NumberGuardTests(unittest.TestCase):
    def test_numbers_handle_korean_adjacent_digits_and_plain_output(self):
        self.assertEqual(numbers('가격999달러'), numbers('999'))
        self.assertEqual(numbers('1,600'), numbers('1600.0'))
        self.assertNotEqual(numbers('47%'), numbers('47'))
        # Violation messages show these values; 20% must not read as "2E+1%".
        self.assertEqual(numbers('20%, 30%, 1,600톤, 2.50달러, 0.0300'), {'20%', '30%', '1600', '2.5', '0.03'})

    def test_other_currencies_and_denominators_are_visible(self):
        for text, expected in [
            ('현재 현물가격은 47 EUR/kgU입니다.', {'EUR'}),
            ('현재 현물가격은 47원/kgU입니다.', {'KRW'}),
            ('현재 현물가격은 €47/kgU입니다.', {'EUR'}),
            ('The spot price is 47 dollars per SWU.', {'USD'}),
            ('현재 현물가격은 SWU당 47달러입니다.', {'USD'}),
        ]:
            with self.subTest(text=text):
                self.assertEqual(currencies(text), expected)
        self.assertEqual(units('현재 현물가격은 47 USD/tonU입니다.'), {'USD/tonu'})
        self.assertEqual(units('현재 현물가격은 47 XYZ/SWU입니다.'), {'XYZ/swu'})


class BoundaryTests(Fixture):
    def test_validation_reference_and_out_of_scope_not_searchable_or_readable(self):
        result = search(self.store, 'price', include_reference=True)
        self.assertEqual({b['source_id'] for b in result}, {'SRC-001', 'SRC-002'})
        self.assertCode('valid_reference_locked', self.store.block, 'SRC-003-test1')
        self.assertCode('source_excluded', self.store.document, 'SRC-004')
        self.assertCode(
            'valid_reference_locked', search, self.store, 'price', case_id='ENR-21Q2', include_reference=True
        )
        self.assertEqual(
            {b['source_id'] for b in search(self.store, 'price', case_id='ENR-20Q2', include_reference=True)},
            {'SRC-001', 'SRC-002'},
        )

    def test_cutoff_needs_verified_dates(self):
        self.assertEqual(search(self.store, 'price', cutoff='2020-06-30'), [])
        self.store.verify_date(
            'SRC-001', '2020-07-01', 'test reviewer', 'Synthetic availability evidence, not real approval.'
        )
        self.assertEqual(search(self.store, 'price', cutoff='2020-06-30'), [])
        self.assertEqual({b['source_id'] for b in search(self.store, 'price', cutoff='2020-07-01')}, {'SRC-001'})

    def test_source_mutation_blocks_search_and_evidence(self):
        (self.root / 'data' / 'SRC-001.txt').write_text('mutated')
        self.assertCode('source_changed', search, self.store, 'price', case_id='ENR-20Q2')
        self.assertCode('source_changed', self.store.block, 'SRC-001-test1')

    def test_negative_review_is_recorded(self):
        block = self.store.review_block('SRC-001-test1', 'issue', 'test reviewer', 'Synthetic test found an error.')
        self.assertEqual(block['review_status'], 'issue')


class HTTPTests(Fixture):
    def setUp(self):
        super().setUp()
        self.server = PilotHTTPServer(('127.0.0.1', 0), make_handler(self.store))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f'http://127.0.0.1:{self.server.server_port}'

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        super().tearDown()

    def request(self, path, body=None, headers=None):
        base = {'Content-Type': 'application/json', 'X-KHMP-Request': '1'}
        base.update(headers or {})
        req = urllib.request.Request(
            self.url + path, data=None if body is None else json.dumps(body).encode(), headers=base
        )
        try:
            with urllib.request.urlopen(req) as response:
                return response.status, response.read(), response.headers
        except urllib.error.HTTPError as exc:
            result = exc.code, exc.read(), exc.headers
            exc.close()
            return result

    def test_http_evidence_and_guards(self):
        self.assertEqual(self.request('/api/evidence/SRC-001-test1')[0], 200)
        self.assertEqual(self.request('/api/documents/SRC-003/file')[0], 403)
        body = {'markdown': 'x' * 60, 'editor': 'e', 'note': 'n'}
        self.assertEqual(self.request('/api/playbooks/ENR', body, {'Origin': 'https://evil.test'})[0], 403)
        self.assertEqual(self.request('/api/playbooks/ENR', body, {'X-KHMP-Request': '0'})[0], 403)
        self.assertEqual(self.request('/../../pyproject.toml')[0], 404)
        self.assertEqual(self.request('/api/status', headers={'Host': 'evil.test'})[0], 403)
        self.assertEqual(self.request('/api/reports')[0], 404)  # the extractive report API is gone


if __name__ == '__main__':
    unittest.main()
