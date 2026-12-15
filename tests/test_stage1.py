"""1단계(분할·정답 구조화·표 추출·채점기·작성기·화면 API) 시험. 합성 자료만 쓴다(실제 보고서 수치 없음)."""

from __future__ import annotations

import collections
import csv
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

from pilot import gold, scoring, tables, writer
from pilot.hwp_linux import ordered_lines
from pilot.ingest import ingest_cases
from pilot.server import PilotHTTPServer, make_handler
from pilot.store import CASES_FILE, ROOT, PilotError, Store, digest, json_text

HUMAN_TEXT = """’20년 2분기 원전연료시장 분석(농축)
1. 시장동향
  □ 가격동향: 현물가는 41US$ 유지, 장기가는 43US$로 변동 없음
  □ 거래동향
    현물거래량은 약 512천SWU/4건 ('19년 전체 1,400천SWU/11건)
2. 수요·공급 전망
  □ 수요전망
    COVID-19 영향은 제한적이며 '35년까지 총 확보 필요량은 210,300천SWU
3. 가격전망
  □ 시장정보지 및 담당자 전망
구 분 | ’20 | ’21 | ’22 | ’23 | Inflation
UxC High | 51 | 55 | 58 | 62 | 2.0%
UxC Mid | 44 | 46 | 48
UxC Low | 40 | 41 | 41 | 42
ERI | 39 | 40 | 42 | 44 | 2.3%
담당자 전망 | 45 | 45 | 46 | 47 | -
  □ 담당자 전망 판단근거
    (공통) 생산원가는 약 55US$ 수준으로 판단
    (단기 ’20) 거래 제한 전망
4. 시사점
    공급 초과가 이어질 전망
5. 주요 업무계획
’20년 2분기 업무실적 | ’20년 3분기 업무계획
⚪계약 협상 ⚪규제 대응 | ⚪계약 체결
"""

PDF_PAGE = """Enrichment Market Outlook - Q2 2020

         Table 24. UxC Annual LT SWU Contract Price Projections – Mid Price Scenario, 2020-2035
                                                                (Then-Current US$/SWU)
Scenario               2020 2021 2022 2023
High 90% Band           $60.10   $61.20   $62.30   $63.40
Mid Price Midpoint      $44.40   $45.50   $47.60   $48.49
Low 70% Band            $30.10   $31.20   $32.30   $33.40


         Table 26. UxC Annual LT SWU Contract Price Projections – High Price Scenario, 2020-2035
                                                                (Then-Current US$/SWU)
Scenario               2020 2021 2022 2023
High Price Midpoint     $50.50   $55.49   $58.01   $61.50


         Table 28. UxC Annual LT SWU Contract Price Projections – Low Price Scenario, 2020-2035
                                                                (Then-Current US$/SWU)
Scenario               2020 2021 2022 2023
Low Price Midpoint      $40.20   $40.70   $41.30   $41.90
"""

STATS_PAGE = """                                               Table 3. Spot Market Transactions, 2019-2020
                                      Utility             Enricher         SWU                100,000       2/20
                                                       2019 Total SWU Equivalent:           1,401,000
                                                       2020 Total SWU Equivalent:             512,000

                                                        Table 4. Spot Market Summary Statistics, 2019-2020
                                                                                      (Thousand SWU)

                                                                                       2019                                         2020
                                                                          1Q    2Q         3Q     4Q       Year        1Q    2Q         3Q    4Q        Year
                                    Total Volume              201               302        303    594 1,400 210              302                        512
                                    Number of Contracts       2                 3          2      4   11    2                2                          4
"""


def synthetic_snapshot(source_id, text, pages=None):
    pages = pages or [{'page': None, 'text': text}]
    return {
        'source_id': source_id,
        'extractor': 'synthetic',
        'text_hash': digest(text),
        'pages': pages,
        'blocks': [],
    }


class Fixture(unittest.TestCase):
    """Two training cases (ENR-20Q1 example, ENR-20Q2 target) and one validation case (ENR-21Q2)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / 'data').mkdir()
        self.store = Store(self.root, self.root / '.pilot')
        docs = [
            ('SRC-901', 'hwp', 'train_reference', HUMAN_TEXT.replace('2분기', '1분기')),
            ('SRC-902', 'hwp', 'train_reference', HUMAN_TEXT.replace('이어질 전망', '이어질 전망 (동분기표식7Q)')),
            ('SRC-903', 'hwp', 'valid_reference', '검증 보고서 본문(합성)'),
            ('SRC-911', 'pdf', 'train_input', PDF_PAGE + STATS_PAGE),
            ('SRC-912', 'pdf', 'train_input', PDF_PAGE),
            ('SRC-913', 'pdf', 'valid_input', PDF_PAGE),
        ]
        with self.store.connect() as conn:
            for sid, fmt, role, text in docs:
                path = self.root / 'data' / f'{sid}.{fmt}'
                path.write_text(f'synthetic {sid}')
                pages = None
                if fmt == 'pdf':
                    pages = [
                        {'page': 1, 'text': 'cover'},
                        {'page': 3, 'text': 'summary'},
                        {'page': 104, 'text': PDF_PAGE},
                        {'page': 25, 'text': STATS_PAGE if sid == 'SRC-911' else ''},
                    ]
                    text = '\n'.join(p['text'] for p in pages)
                snapshot = synthetic_snapshot(sid, text, pages)
                (self.store.state / 'extracted').mkdir(exist_ok=True)
                (self.store.state / 'extracted' / f'{sid}.json').write_text(json.dumps(snapshot, ensure_ascii=False))
                status = 'registered' if role == 'valid_reference' else 'ready'
                conn.execute(
                    """INSERT INTO documents(id,path,title,format,sha256,bytes,market,period,role,status,text_hash)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
                    (sid, str(path.relative_to(self.root)), f'{sid}.{fmt}', fmt, digest(path.read_bytes()),
                     path.stat().st_size, '농축', '2020-Q2', role, status, snapshot['text_hash']),
                )  # fmt: skip
            body = 'The term SWU price has stayed flat this quarter while utilities waited for policy news and contract offers.'
            conn.execute(
                "INSERT INTO blocks(id,source_id,page,ordinal,kind,section,text,raw_text,text_hash,quality_flags) VALUES('SRC-911-b1','SRC-911',3,1,'paragraph','Market Trends and Latest Developments',?,?,?,'[]')",
                (body, body, digest(body)),
            )
            for row in [
                ('ENR-20Q1', 1, '2020-Q1', 'TRAIN', 'guide', 'SRC-901', 'SRC-912', None),
                ('ENR-20Q2', 2, '2020-Q2', 'TRAIN', 'guide', 'SRC-902', 'SRC-911', 'SRC-912'),
                ('ENR-21Q2', 3, '2021-Q2', 'VALID', 'main', 'SRC-903', 'SRC-913', 'SRC-911'),
            ]:
                conn.execute(
                    "INSERT INTO report_cases VALUES(?,?,'농축',?,?,?,'report',?,?,?,'full','')",
                    (row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7]),
                )

    def tearDown(self):
        self.tmp.cleanup()

    def assertCode(self, code, fn, *args, **kwargs):
        with self.assertRaises(PilotError) as cm:
            fn(*args, **kwargs)
        self.assertEqual(cm.exception.code, code)


class CasesFileTests(unittest.TestCase):
    @unittest.skipUnless((ROOT / CASES_FILE).exists(), 'Private case manifest not distributed')
    def test_split_is_80_20_by_time(self):
        with (ROOT / CASES_FILE).open(encoding='utf-8') as f:
            rows = list(csv.DictReader(f))
        reports = [r for r in rows if r['kind'] == 'report']
        self.assertEqual(len(reports), 46)
        count = collections.Counter((r['split'], r['market']) for r in reports)
        # 2026-11-16: 학습 37(80%) / 검증 9(20%). 검증은 분야별로 전체판 입력이 있는 가장 최근 3건.
        self.assertEqual(count[('TRAIN', '농축')], 15)
        self.assertEqual(count[('TRAIN', '정광')], 13)
        self.assertEqual(count[('TRAIN', '변환')], 9)
        self.assertEqual([count[('VALID', m)] for m in ['농축', '정광', '변환']], [3, 3, 3])
        purposes = collections.Counter((r['split'], r['purpose']) for r in reports)
        self.assertEqual(purposes[('VALID', 'main')], 9)
        self.assertEqual(purposes[('TRAIN', 'guide')], 28)
        # 검증 사례는 같은 분야의 지침·조정용 학습 사례보다 모두 뒤다(발췌본 입력 2023년 3건은 학습-참고).
        for market in ['농축', '정광', '변환']:
            learn = max(r['period'] for r in reports if r['market'] == market and r['purpose'] in {'guide', 'tune'})
            first = min(r['period'] for r in reports if r['market'] == market and r['split'] == 'VALID')
            self.assertLess(learn, first)
        self.assertEqual(
            sorted(r['case_id'] for r in reports if r['purpose'] == 'tune'),
            ['CNV-20Q4', 'ENR-20Q4', 'ENR-21Q1', 'URA-20Q3', 'URA-21Q1'],
        )
        self.assertTrue(all(r['input_quality'] == 'full' for r in reports if r['split'] == 'VALID'))


class LockTests(Fixture):
    def test_validation_reference_refused_on_every_path(self):
        self.assertCode('valid_reference_locked', self.store.document, 'SRC-903')
        self.assertCode('valid_reference_locked', self.store.scoring_reference, 'ENR-21Q2')
        self.assertCode('valid_reference_locked', gold.build, self.store, 'ENR-21Q2')
        self.assertCode('valid_reference_locked', gold.load, self.store, 'ENR-21Q2')
        self.assertCode('valid_write_locked', writer.prepare, self.store, 'ENR-21Q2')

    def test_valid_scope_ingest_never_touches_reports(self):
        touched = []
        with patch(
            'pilot.ingest.ingest_document',
            side_effect=lambda s, sid, force: touched.append(sid) or {'status': 'cached', 'source_id': sid},
        ):
            ingest_cases(self.store, 'valid')
        self.assertEqual(touched, ['SRC-913', 'SRC-911'])

    def test_http_never_returns_validation_report(self):
        server = PilotHTTPServer(('127.0.0.1', 0), make_handler(self.store, public_origins=''))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f'http://127.0.0.1:{server.server_port}'
        try:
            for path in ['/api/cases/ENR-21Q2/gold', '/api/documents/SRC-903', '/api/documents/SRC-903/file']:
                with self.assertRaises(urllib.error.HTTPError) as cm:
                    urllib.request.urlopen(base + path)
                self.assertEqual(cm.exception.code, 403, path)
                self.assertEqual(json.loads(cm.exception.read())['error'], 'valid_reference_locked')
            request = urllib.request.Request(
                base + '/api/cases/ENR-21Q2/write', data=b'{}', method='POST',
                headers={'Content-Type': 'application/json', 'X-KHMP-Request': '1'},
            )  # fmt: skip
            with self.assertRaises(urllib.error.HTTPError) as cm:
                urllib.request.urlopen(request)
            self.assertEqual(cm.exception.code, 403)
            listing = json.loads(urllib.request.urlopen(base + '/api/cases').read())
            valid = next(c for c in listing['cases'] if c['id'] == 'ENR-21Q2')
            self.assertEqual(valid['reference_status'], 'locked')
            self.assertIsNone(valid['reference_title'])
            self.assertIsNone(valid['gold'])
        finally:
            server.shutdown()
            server.server_close()


class TableTests(unittest.TestCase):
    def test_projection_rows_and_half_up_rounding(self):
        found = tables.page_tables(104, PDF_PAGE)
        self.assertEqual([t['table'] for t in found], ['24', '26', '28'])
        self.assertTrue(all(r['aligned'] for t in found for r in t['rows']))
        result = {'tables': found}
        rows = tables.projection_rows(result, '농축')
        self.assertEqual([c['rounded'] for c in rows['UxC High'].values()], ['51', '55', '58', '62'])  # 50.50 → 51
        self.assertEqual([c['rounded'] for c in rows['UxC Mid'].values()], ['44', '46', '48', '48'])  # 45.50 → 46
        self.assertEqual(rows['UxC Low']['2020']['page'], 104)

    def test_blank_cells_are_not_guessed_and_totals_are_kept(self):
        found = tables.page_tables(25, STATS_PAGE)
        stats = next(t for t in found if t['kind'] == 'spot_stats')
        self.assertEqual(stats['columns'][:2], ['2019 1Q', '2019 2Q'])
        row = stats['rows'][0]
        self.assertEqual(row['label'], 'Total Volume')
        self.assertIn('512', row['values'])
        totals = tables.total_lines(25, STATS_PAGE)
        self.assertEqual([(t['year'], t['raw']) for t in totals], [('2019', '1,401,000'), ('2020', '512,000')])


class GoldTests(Fixture):
    def test_structure_from_pipe_text(self):
        g = gold.build(self.store, 'ENR-20Q2')
        keys = [s['key'] for s in g['sections']]
        self.assertEqual(keys[:2], ['market', 'supply_demand'])
        self.assertIn('judgment', keys)
        rows = {r['source']: r for r in g['forecast']['rows']}
        self.assertEqual(rows['UxC High']['values'], {'2020': '51', '2021': '55', '2022': '58', '2023': '62'})
        self.assertEqual(rows['UxC Mid']['values']['2022'], '48')
        self.assertEqual(rows['ERI']['category'], 'C')
        self.assertEqual(rows['담당자 전망']['category'], 'B')
        market = next(s for s in g['sections'] if s['key'] == 'market')
        numbers = [n for x in market['sentences'] for n in x['numbers'] if n['kind'] == 'quantity']
        swu = next(n for n in numbers if n['raw'] == '512천SWU')
        self.assertEqual((swu['canonical_unit'], swu['canonical_value']), ('SWU', '512000'))
        demand = next(s for s in g['sections'] if s['key'] == 'supply_demand')
        self.assertFalse(any(n['raw'] == '19' for x in demand['sentences'] for n in x['numbers']))  # COVID-19
        self.assertEqual(
            self.store.rows('SELECT structurer_version FROM gold_reports')[0]['structurer_version'],
            gold.STRUCTURER_VERSION,
        )

    def test_pyhwp_order_and_image_check(self):
        html = """<html xmlns="http://www.w3.org/1999/xhtml"><body>
        <p>1. 시장동향</p><p>□ 가격동향: 현물가 41US$</p>
        <p>3. 가격전망</p><p><img src="bindata/BIN0001.bmp"/></p>
        <p><table><tr><td>구 분</td><td>’20</td><td>’21</td><td>’22</td><td>’23</td></tr>
        <tr><td>UxC Mid</td><td>44</td><td>46</td><td>48</td><td>49</td></tr></table></p>
        <p><table><tr><td>박스 안 문장 하나</td></tr></table></p>
        </body></html>"""
        items = ordered_lines(html)
        self.assertEqual([i['kind'] for i in items], ['line', 'line', 'line', 'image', 'table', 'line'])
        snapshot = {'pages': [{'page': None, 'text': '', 'conversion_html': html}], 'extractor': 'x', 'text_hash': 'h'}
        g = gold.structure(
            snapshot, {'id': 'X', 'market': '농축', 'period': '2020-Q2'}, {'id': 'S', 'title': 't', 'text_hash': 'h'}
        )
        self.assertEqual(g['forecast']['rows'][0]['values']['2023'], '49')
        self.assertIn('images_present', [c['type'] for c in g['checks']])


class ScoringTests(Fixture):
    def test_self_score_is_full(self):
        g = gold.build(self.store, 'ENR-20Q2')
        result = scoring.score(g, g)
        self.assertEqual(
            (result['coverage']['rate'], result['numbers']['rate'], result['forecast_uxc']['rate']), (1.0, 1.0, 1.0)
        )
        self.assertEqual(result['manager'][0]['mean_abs_error'], '0.00')

    def test_rounding_rules(self):
        def n(raw, market='농축'):
            return next(x for x in gold.extract_numbers(raw, market) if x['kind'] == 'quantity')

        self.assertTrue(scoring.same(n('약 1,400천SWU'), n('1,412천SWU'), '농축'))
        self.assertTrue(scoring.same(n('512천SWU'), n('512,000SWU'), '농축'))
        self.assertTrue(scoring.same(n('41US$'), n('41.00$'), '농축'))
        self.assertFalse(scoring.same(n('20%'), n('24%'), '농축'))
        self.assertFalse(scoring.same(n('41US$'), n('42US$'), '농축'))
        self.assertFalse(scoring.same(n('11건'), n('11천SWU'), '농축'))
        self.assertFalse(scoring.same(n('확보 필요량은 3,500천SWU'), n('장기거래량은 3,500천SWU'), '농축'))
        self.assertTrue(scoring.same(n('장기거래량은 3,500천SWU'), n('거래량 3,500천SWU'), '농축'))
        self.assertEqual(scoring.round_to(Decimal('53.5'), '53'), Decimal('54'))


class WriterTests(Fixture):
    def fake(self, payload_holder):
        result = {
            'sections': {
                'market': [
                    {'subheading': '거래동향', 'text': '현물거래량은 512천SWU', 'fact_ids': ['P4'], 'block_ids': []},
                    {'subheading': '거래동향', 'text': '장기거래량은 9,876천SWU', 'fact_ids': [], 'block_ids': []},
                ],
                'supply_demand': [
                    {'subheading': '수요전망', 'text': '수요 정체', 'fact_ids': [], 'block_ids': ['SRC-911-b1']}
                ],
                'implications': [],
            },
            'judgment': [{'label': '공통', 'period': '', 'text': '공급 초과', 'fact_ids': [], 'block_ids': []}],
            'manager_forecast': {
                'values': [{'year': y, 'value': 46} for y in ['2020', '2021', '2022', '2023']],
                'basis': 'Mid',
            },
        }

        def transport(config, payload):
            payload_holder.append(payload)
            text = json.dumps({'result_json': json.dumps(result, ensure_ascii=False)})
            return {'model': config.model, 'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': text}],
                    'usage': {'input_tokens': 900, 'output_tokens': 300}}, 'req-synthetic'  # fmt: skip

        return transport

    def test_writer_inputs_code_filled_table_and_number_check(self):
        gold.build(self.store, 'ENR-20Q1')
        gold.build(self.store, 'ENR-20Q2')
        inputs = writer.prepare(self.store, 'ENR-20Q2')
        self.assertEqual([d['id'] for d in inputs['documents']], ['SRC-911', 'SRC-912'])
        self.assertEqual([e['case_id'] for e in inputs['examples']], ['ENR-20Q1'])  # never the same quarter
        env = {'ANTHROPIC_API_KEY': 'test-key', 'KHMP_LLM_BUDGET_USD': '1', 'KHMP_LLM_PROMPT_CACHE': '0'}
        sent = []
        with patch.dict('os.environ', env):
            started = writer.start(self.store, 'ENR-20Q2', 'anthropic')
            report = writer.run(self.store, started['run_id'], transport=self.fake(sent))
        uxc = {r['source']: r['values'] for r in report['forecast']['rows'] if r['category'] == 'A'}
        self.assertEqual(uxc['UxC High']['2021'], '55')  # 55.49 rounded by code, not by the model
        self.assertEqual([v['raw'] for v in report['self_check']['unsupported']], ['9,876천SWU'])
        request = json.dumps(sent[0], ensure_ascii=False)
        self.assertIn('[2020-Q1 농축 사람 보고서]', request)  # the earlier example is sent
        self.assertNotIn('동분기표식7Q', request)  # the case's own human report never goes in
        self.assertEqual(report['self_check']['packet_only'] + report['self_check']['cited'], 1)
        calls = self.store.rows('SELECT stage FROM llm_call_usage')
        self.assertEqual([c['stage'] for c in calls], ['writer_report'])
        result = scoring.score(gold.load(self.store, 'ENR-20Q2'), report)
        self.assertEqual(result['forecast_uxc']['rate'], 1.0)
        self.assertEqual(result['unsupported_numbers']['count'], 1)
        self.assertEqual(json.loads(json_text(result))['candidate']['kind'], 'agent')

    def test_region_totals_and_value_support(self):
        facts = [
            {'id': 'P1', 'issue': 'input', 'source_id': 'S', 'kind': 'lt_contracts', 'aligned': True,
             'label': 'Total Quantity thousand SWU', 'table': 'T', 'page': 9, 'units': None,
             'columns': ['2019 U.S.', '2019 Non-U.S.'], 'values': {'2019 U.S.': '1,200', '2019 Non-U.S.': '2,305'}},
        ]  # fmt: skip
        totals = writer.region_totals(facts, 'P', {'id': 'S'})
        self.assertEqual(totals[0]['values'], {'2019': '3,505'})
        pool = writer.number_pool([], facts + totals, '농축')

        def n(raw):
            return next(x for x in gold.extract_numbers(raw, '농축') if x['kind'] == 'quantity')

        self.assertEqual(writer.support(n('약 3,500천SWU'), pool, '농축'), 'rounded')
        self.assertEqual(writer.support(n('1,200천SWU'), pool, '농축'), 'exact')
        self.assertIsNone(writer.support(n('5,000천SWU'), pool, '농축'))
        self.assertIsNone(writer.support(n('1.2천SWU'), pool, '농축'))  # no free ×1000 rescaling

    def test_interrupted_runs_do_not_lock_the_case(self):
        with self.store.connect() as conn:
            conn.execute(
                "INSERT INTO writer_runs(id,case_id,created_at,status,provider,writer_version,path) VALUES('wr-0000000000000001','ENR-20Q2','t','running','anthropic','x','writer/x')"
            )
        self.assertEqual(writer.recover(self.store), 1)
        self.assertEqual(self.store.rows('SELECT status FROM writer_runs')[0]['status'], 'failed')


if __name__ == '__main__':
    unittest.main()
