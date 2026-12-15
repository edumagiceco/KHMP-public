"""2단계(출처 대응표·지침서·5단계 Agent·조정 기록) 시험. 합성 자료만 쓴다."""

from __future__ import annotations

import json
from decimal import Decimal
from unittest.mock import patch

from test_stage1 import Fixture

from pilot import agent, gold, playbook, sourcemap, tables, tuning, writer


def fake_transport(sent):
    def transport(config, payload):
        sent.append(payload)
        last = payload['messages'][0]['content'][-1]['text']
        if '"headlines"' in last:
            whole = json.dumps(payload, ensure_ascii=False)
            whole = json.loads(whole)  # 메시지 모양(Anthropic/로컬)과 상관없이 groups JSON을 찾는다
            text_all = '\n'.join(
                c['text']
                for m in whole['messages']
                for c in (m['content'] if isinstance(m['content'], list) else [{'text': m['content']}])
            )
            start = text_all.index('groups:\n') + len('groups:\n')
            groups, _ = json.JSONDecoder().raw_decode(text_all[start:])
            # 첫 요약은 묶음 문장에 없는 수치(999)를 넣어 버려지는지 본다.
            result = {'headlines': [{'key': g['key'], 'text': '거래 999 증가' if i == 0 else '수요 정체 지속'}
                                    for i, g in enumerate(groups)]}  # fmt: skip
        elif 'manager_forecast' in last and '담당자 전망(연도별 수치)' in last:
            result = {
                'judgment': [
                    {'label': '공통', 'period': '', 'text': '공급 초과 지속 전망', 'fact_ids': [], 'block_ids': []}
                ],
                'manager_forecast': {
                    'values': [{'year': str(y), 'value': 46} for y in range(2020, 2024)],
                    'basis': '기준선',
                },
            }
        elif '"fixes"' in last:
            result = {
                'fixes': [
                    {'id': 'A2', 'text': '장기거래량은 정보지 범위에서 확인되지 않음', 'fact_ids': [], 'block_ids': []}
                ]
            }
        else:
            result = {
                'sections': {
                    'market': [
                        {'subheading': '거래동향', 'text': '현물거래량은 512천SWU', 'fact_ids': [], 'block_ids': []},
                        {'subheading': '거래동향', 'text': '장기거래량은 9,876천SWU', 'fact_ids': [], 'block_ids': []},
                    ],
                    'supply_demand': [{'subheading': '수요전망', 'text': '수요 정체', 'fact_ids': [], 'block_ids': []}],
                    'implications': [{'subheading': '', 'text': '가격 3 EUR 수준', 'fact_ids': [], 'block_ids': []}],
                }
            }
        text = json.dumps({'result_json': json.dumps(result, ensure_ascii=False)})
        return {'model': config.model, 'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': text}],
                'usage': {'input_tokens': 900, 'output_tokens': 300}}, 'req-synthetic'  # fmt: skip

    return transport


ENV = {'ANTHROPIC_API_KEY': 'test-key', 'KHMP_LLM_BUDGET_USD': '1', 'KHMP_LLM_PROMPT_CACHE': '1'}


class SourceMapTests(Fixture):
    def test_numbers_are_located_in_tables_or_marked_outside(self):
        gold.build(self.store, 'ENR-20Q1')
        result = sourcemap.case_map(self.store, self.store.report_case('ENR-20Q2') | {'id': 'ENR-20Q1'})
        found = {r['raw']: r for r in result['numbers']}
        self.assertTrue(found['512천SWU']['found'])  # 2020 Total SWU Equivalent: 512,000
        self.assertEqual(found['512천SWU']['where']['kind'], 'table')
        self.assertFalse(found['210,300천SWU']['found'])  # not in the synthetic bulletin
        self.assertEqual(found['210,300천SWU']['class'], '정보지 밖')

    def test_forecast_curve_and_baseline(self):
        report = {'period': '2020-Q2', 'forecast': {'rows': [
            {'source': 'UxC Mid', 'group': None, 'values': {'2020': '50', '2021': '60'}, 'category': 'A'},
            {'source': '담당자 전망', 'group': None, 'values': {'2020': '51', '2021': '48'}, 'category': 'B'},
        ]}}  # fmt: skip
        analysis = sourcemap.forecast_analysis(report)
        self.assertEqual([p['ratio'] for p in analysis['points']], ['1.020', '0.800'])
        book = {'adjustment': {'curve': {'0': '1.020', '1': '0.800'}, 'pattern': {}}}
        self.assertEqual(playbook.baseline(book, {'2022': '50', '2021': '60'}, 2020), {'2022': '40', '2021': '48'})


class PlaybookTests(Fixture):
    def test_generate_edit_versions_and_diff(self):
        gold.build(self.store, 'ENR-20Q1')
        gold.build(self.store, 'ENR-20Q2')
        v1 = playbook.generate(self.store, '농축')
        self.assertEqual(v1['record']['id'], 'pb-ENR-v1')
        self.assertEqual(v1['materials'], ['ENR-20Q1', 'ENR-20Q2'])  # guide only, never validation
        self.assertIn('## 2. 출처 대응표', v1['markdown'])
        self.assertCode('invalid_playbook_edit', playbook.edit, self.store, '농축', 'short', 'me', 'why')
        v2 = playbook.edit(self.store, '농축', v1['markdown'] + '\n- 사람이 덧붙인 요령', '담당자', '요령 추가')
        self.assertEqual((v2['version'], v2['record']['origin'], v2['record']['parent_id']), (2, 'edited', 'pb-ENR-v1'))
        self.assertEqual(v2['adjustment'], v1['adjustment'])  # structured part inherited
        self.assertIn('+- 사람이 덧붙인 요령', playbook.diff(self.store, 'pb-ENR-v1', 'pb-ENR-v2'))
        (self.store.state / 'playbooks' / 'pb-ENR-v2.md').write_text('tampered', encoding='utf-8')
        self.assertCode('playbook_changed', playbook.load, self.store, 'pb-ENR-v2')


class TableRepairTests(Fixture):
    def test_year_header_typo_plus_sign_and_region_header(self):
        page = """          Table 7. URM Conversion Market Demand Forecasts, 2018-2035
                         (Quantities in million kgU as UF6)
                 2018 2019 2020 2021 2022 2023 2021 2025
URM Base Demand  60.1 61.2 59.1 58.7 60.0 61.1 62.2 63.3
"""
        t = tables.page_tables(1, page)[0]
        self.assertEqual(t['columns'][-2], '2024')
        self.assertEqual(t['rows'][0]['cells']['2021'], '58.7')
        self.assertEqual(tables.number('+1.05'), Decimal('1.05'))
        self.assertEqual(writer.scale_of("Total Quantity (‘000 kgU)"), Decimal('1'))  # thousand kgU = tU
        self.assertEqual(writer.scale_of('million kgU as UF6'), Decimal('1000'))


class AgentTests(Fixture):
    def setUp(self):
        super().setUp()
        gold.build(self.store, 'ENR-20Q1')
        gold.build(self.store, 'ENR-20Q2')
        playbook.generate(self.store, '농축')

    def test_five_stages_input_control_and_rewrite(self):
        sent = []
        with patch.dict('os.environ', ENV):
            started = agent.start(self.store, 'ENR-20Q2', 'anthropic')
            report = agent.run(self.store, started['run_id'], transport=fake_transport(sent))
        row = self.store.rows('SELECT * FROM writer_runs WHERE id=?', (started['run_id'],))[0]
        meta = json.loads(row['metadata'])
        self.assertEqual([s['stage'] for s in meta['stages']], agent.STAGES)
        self.assertTrue(meta['memorization_check'])  # ENR-20Q2 is a playbook material here
        folder = self.store.state / row['path'] / 'stages'
        self.assertEqual(len(list(folder.glob('[0-9]-*.json'))), 5)
        collect = json.loads((folder / '1-collect.json').read_text())
        self.assertEqual(collect['previous_report'], {'case_id': 'ENR-20Q1', 'source': 'human'})
        self.assertEqual([d['id'] for d in collect['documents']], ['SRC-911', 'SRC-912'])
        # Stage 3 and 4 share the cached prefix; only the final stage block differs.
        self.assertEqual(sent[0]['system'], sent[1]['system'])
        self.assertEqual(sent[0]['messages'][0]['content'][:-1], sent[1]['messages'][0]['content'][:-1])
        self.assertIn('cache_control', sent[0]['messages'][0]['content'][4])
        request = json.dumps(sent, ensure_ascii=False)
        self.assertNotIn('동분기표식7Q', request)  # the case's own human report never goes in
        # Rewrite: the unsupported long-term volume is fixed, the euro sentence stays flagged.
        self.assertEqual(len(sent), 4)  # 항목별 작성·가격 전망·재작성·요약 줄
        # 요약 줄: 문장 묶음마다 하나. 묶음 문장에 없는 수치를 넣은 요약은 버린다. 문장은 그대로다.
        self.assertNotIn('"headlines"', json.dumps(sent[:3], ensure_ascii=False))
        self.assertIn('blocks (', json.dumps(sent[:3], ensure_ascii=False))
        self.assertNotIn(
            'blocks (', json.dumps(sent[3], ensure_ascii=False)
        )  # 요약 줄 단계에는 정보지를 다시 보내지 않는다
        dropped = report['self_check']['headlines_dropped']
        self.assertEqual([d['reason'] for d in dropped], ['number'])
        self.assertNotIn(dropped[0]['key'], report['headlines'])
        self.assertIn('수요 정체 지속', report['headlines'].values())
        self.assertIn('judgment', report['headlines'])
        first = {v['raw'] for v in report['self_check']['first_pass_unsupported']}
        self.assertEqual(first, {'9,876천SWU', 'EUR'})
        self.assertEqual({v['raw'] for v in report['self_check']['unsupported']}, {'EUR'})
        uxc = {r['source']: r['values'] for r in report['forecast']['rows'] if r['category'] == 'A'}
        self.assertEqual(uxc['UxC High']['2021'], '55')
        self.assertEqual(meta['stage'], 'done')

    def test_validation_and_future_inputs_are_blocked(self):
        self.assertCode('valid_write_locked', agent.prepare, self.store, 'ENR-21Q2')
        with self.store.connect() as conn:
            conn.execute("UPDATE report_cases SET period='2020-Q3' WHERE id='ENR-20Q1'")
        # ENR-20Q1 is now later than the target: it can be neither example nor previous report.
        ctx = agent.prepare(self.store, 'ENR-20Q2')
        self.assertEqual(ctx['examples'], [])
        self.assertIsNone(ctx['previous'])
        # ENR-20Q1's own run may use ENR-20Q2 (now earlier) but never itself.
        ctx = agent.prepare(self.store, 'ENR-20Q1')
        self.assertEqual([e['id'] for e in ctx['examples']], ['ENR-20Q2'])
        self.assertEqual(ctx['previous']['case_id'], 'ENR-20Q2')

    def test_tuning_iteration_records_scores(self):
        with patch.dict('os.environ', ENV), patch('pilot.agent.request_json') as call:
            sent = []
            transport = fake_transport(sent)

            def fake(store, run_id, stage, system, blocks, schema, **kw):
                from pilot.modelcall import request_json as real

                return real(store, run_id, stage, system, blocks, schema, **{**kw, 'transport': transport})

            call.side_effect = fake
            it = tuning.run_iteration(self.store, '시험', ['ENR-20Q2'], 'anthropic')
        self.assertEqual(it['number'], 1)
        self.assertEqual(it['playbooks'], {'농축': 'pb-ENR-v1'})
        self.assertEqual(it['results'][0]['status'], 'done')
        self.assertEqual(it['results'][0]['forecast_uxc'], 1.0)
        self.assertCode('tuning_needs_train_case', tuning.run_iteration, self.store, 'x', ['ENR-21Q2'])


class RecoverTests(Fixture):
    def test_runs_of_a_live_process_are_left_alone(self):
        import os
        import subprocess
        import sys

        child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)'])
        try:
            with self.store.connect() as conn:
                for run_id, pid in [('wr-00000000000000a1', child.pid), ('wr-00000000000000a2', 999999)]:
                    conn.execute(
                        "INSERT INTO writer_runs(id,case_id,created_at,status,provider,writer_version,path,metadata) VALUES(?,'ENR-20Q2','t','running','anthropic','x','writer/x',?)",
                        (run_id, json.dumps({'pid': pid})),
                    )
            self.assertEqual(writer.recover(self.store), 1)
            status = {r['id']: r['status'] for r in self.store.rows('SELECT id,status FROM writer_runs')}
            self.assertEqual(status, {'wr-00000000000000a1': 'running', 'wr-00000000000000a2': 'failed'})
            self.assertNotEqual(child.pid, os.getpid())
        finally:
            child.kill()
            child.wait()


class Stage2RuleTests(Fixture):
    def test_baseline_is_not_evidence_and_computed_values_are_counted(self):
        facts = [
            {'id': 'B1', 'kind': 'manager_baseline', 'values': {'2025': '61'}, 'units': None, 'label': '기준선'},
            {'id': 'D1', 'kind': 'projection_change', 'values': {'2025': '-4.88'}, 'units': 'US$', 'label': '증감'},
        ]
        pool = writer.number_pool([], facts, '농축')
        self.assertEqual(len(pool), 1)  # the baseline never counts as bulletin evidence

        def n(raw):
            return next(x for x in gold.extract_numbers(raw, '농축') if x['kind'] == 'quantity')

        self.assertIsNone(writer.support(n('61US$'), pool, '농축'))
        self.assertEqual(writer.support(n('4.88US$'), pool, '농축'), 'exact')  # stated as a decrease in words

    def test_sentence_and_table_numbers_are_split(self):
        g = gold.build(self.store, 'ENR-20Q2')
        g['sections'][1].setdefault('table_numbers', []).append(
            {'raw': '9.9', 'value': '9.9', 'unit': None, 'canonical_unit': None, 'canonical_value': '9.9',
             'kind': 'quantity', 'subject': '표', 'approx': False, 'table': 'T9'}
        )  # fmt: skip
        result = __import__('pilot.scoring', fromlist=['score']).score(g, g)
        tables = result['numbers']['tables']
        self.assertEqual((tables['expected'], tables['matched'], tables['rate']), (1, 1, 1.0))
        self.assertEqual(tables['value_only_cells'], 1)  # '표' has no column/year: compared by value
        self.assertEqual(result['numbers']['sentences']['rate'], 1.0)

    def _pair(self, ref_numbers, cand_numbers, ref_cells=(), cand_cells=()):
        from pilot import scoring

        def report(numbers, cells, kind):
            def q(raw):
                return next(x for x in gold.extract_numbers(raw, '농축') if x['kind'] == 'quantity')

            def cell(subject, value, table):
                return {'raw': value, 'value': value, 'unit': None, 'canonical_unit': None, 'canonical_value': value,
                        'kind': 'quantity', 'subject': subject, 'approx': False, 'table': table}  # fmt: skip

            table = 'T1' if kind == 'gold' else 'demand_compare'
            return {
                'case_id': 'X', 'market': '농축', 'kind': kind,
                'sections': [{
                    'key': 'market', 'present': True,
                    'sentences': [{'id': f'S{i}', 'text': raw, 'numbers': [q(raw)]} for i, raw in enumerate(numbers)],
                    'table_numbers': [cell(sub, v, table) for sub, v in cells],
                }],
                'forecast': {'rows': []},
            }  # fmt: skip

        return scoring.score(report(ref_numbers, ref_cells, 'gold'), report(cand_numbers, cand_cells, 'human'))

    def test_one_candidate_number_is_credited_once(self):
        # scorer-5 credited one "3건" in the candidate four times.
        result = self._pair(['3건', '3건', '3건', '3건'], ['3건'])
        self.assertEqual(result['numbers']['sentences']['matched'], 1)
        self.assertEqual(result['numbers']['sentences']['matched_shared'], 4)  # the old count stays visible
        # An exact value is paired before a rounded one, whatever the order.
        result = self._pair(['약 1,400천SWU', '1,412천SWU'], ['1,412천SWU'])
        details = result['numbers']['details']
        self.assertEqual([d['matched'] for d in details], [False, True])

    def test_large_integers_keep_two_significant_digits(self):
        from pilot import scoring

        def n(raw):
            return next(x for x in gold.extract_numbers(raw, '농축') if x['kind'] == 'quantity')

        self.assertFalse(scoring.same(n('10,000천SWU'), n('14,900천SWU'), '농축'))  # was a match (±5,000)
        self.assertTrue(scoring.same(n('10,000천SWU'), n('10,400천SWU'), '농축'))
        self.assertFalse(scoring.same(n('2,000천SWU'), n('2,499천SWU'), '농축'))  # was a match (±500)
        self.assertTrue(scoring.same(n('1,600천SWU'), n('1,623천SWU'), '농축'))
        self.assertTrue(scoring.same(n('약 2,000천SWU'), n('2,400천SWU'), '농축'))  # '약' keeps the wide step

    def test_table_cells_need_the_same_column_and_year(self):
        cells = [('직전(2021-Q2) 2021', '52.1'), ('금회(2021-Q3) 2021', '51.5')]
        result = self._pair(
            [], [], [('전전(1분기) 2022', '52.1'), ('직전(2분기) 2021', '52.1'), ('금회(3분기) 2022', '51.5')], cells
        )
        # 전전 has no candidate row; 금회 2022 is another year: the same value elsewhere no longer counts.
        self.assertEqual([d['matched'] for d in result['numbers']['details']], [False, True, False])
        self.assertEqual(result['numbers']['tables']['matched_shared'], 3)
        self.assertEqual(result['numbers']['tables']['value_only_cells'], 0)

    def test_header_group_cell_does_not_shift_the_years(self):
        header = ['변환 수요', '보고서', '’22', '’23', '’24', '’25']
        parsed = gold.parse_year_table(
            [header, ['직전(12월)', '60.6', '63.8', '65.7', '69.3'], ['금회(5월)', '65.0', '66.3', '67.0', '70.6']]
        )
        self.assertEqual(parsed['rows'][0]['values'], {'2022': '60.6', '2023': '63.8', '2024': '65.7', '2025': '69.3'})
        self.assertEqual(parsed['rows'][1]['values']['2022'], '65.0')
        self.assertEqual((parsed['rows'][0]['group'], parsed['problems']), ('변환 수요', []))
        # A real extra column (one more cell than years) is still read as an extra.
        parsed = gold.parse_year_table(
            [['구분', '현재가', '’22', '’23', '’24', '’25'], ['UxC Mid', '47', '48', '49', '50', '51']]
        )
        self.assertEqual((parsed['rows'][0]['extras'], parsed['rows'][0]['values']['2022']), ({'현재가': '47'}, '48'))

    def test_years_are_not_evidence_and_agency_names_are_not_currencies(self):
        from pilot.numbers import currencies

        def n(raw):
            return next(x for x in gold.extract_numbers(raw, '농축') if x['kind'] == 'quantity')

        pool = writer.number_pool([{'text': 'In 2019 the 3 enrichers held 20 contracts.'}], [], '농축')
        self.assertIsNone(writer.support(n('2,000천SWU'), pool, '농축'))  # 2019 used to support this
        self.assertEqual(writer.support(n('20건'), pool, '농축'), 'exact')
        for text in ['RSA 2020년 연장', 'DOE 2021 계획', 'EMO 2020 기준', 'LEU 100톤 공급']:
            self.assertEqual(currencies(text) - {'USD'}, set(), text)
        self.assertEqual(currencies('가격은 47 CAD로 상승'), {'CAD'})
        self.assertEqual(currencies('가격은 47 XYZ/SWU'), {'XYZ'})  # a "/unit" denominator still shows unknown codes

    def test_previous_report_of_a_training_case_is_the_human_report(self):
        gold.build(self.store, 'ENR-20Q1')
        gold.build(self.store, 'ENR-20Q2')
        with self.store.connect() as conn:
            conn.execute(
                "INSERT INTO writer_runs(id,case_id,created_at,status,provider,writer_version,path,metadata) VALUES('wr-00000000000000b1','ENR-20Q1','t','done','anthropic','agent-5stage-4','writer/none','{}')"
            )
        prev = agent.previous_report(self.store, self.store.report_case('ENR-20Q2'))
        self.assertEqual((prev['case_id'], prev['source']), ('ENR-20Q1', 'human'))


class PlaybookHTTPTests(Fixture):
    def test_edit_over_http_creates_a_version(self):
        import threading
        import urllib.request

        from pilot.server import PilotHTTPServer, make_handler

        gold.build(self.store, 'ENR-20Q1')
        gold.build(self.store, 'ENR-20Q2')
        book = playbook.generate(self.store, '농축')
        server = PilotHTTPServer(('127.0.0.1', 0), make_handler(self.store, public_origins=''))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            body = json.dumps(
                {'markdown': book['markdown'] + '\n- 요령', 'editor': '담당자', 'note': '요령 추가'}
            ).encode()
            req = urllib.request.Request(
                f'http://127.0.0.1:{server.server_port}/api/playbooks/ENR', data=body,
                headers={'Content-Type': 'application/json', 'X-KHMP-Request': '1'},
            )  # fmt: skip
            with urllib.request.urlopen(req) as response:
                self.assertEqual(response.status, 201)
                self.assertEqual(json.loads(response.read())['version'], 2)
            self.assertTrue(
                playbook.latest(self.store, '농축')['markdown'].startswith('# 농축 시장분석 보고서 작성 지침서 v2')
            )
        finally:
            server.shutdown()
            server.server_close()


class FreezeTests(Fixture):
    def test_freeze_records_bundle_and_detects_changes(self):
        from pilot import freeze

        gold.build(self.store, 'ENR-20Q1')
        gold.build(self.store, 'ENR-20Q2')
        playbook.generate(self.store, '농축')
        # The fixture has one field; let every field resolve to the 농축 playbook's latest version.
        original = playbook.latest
        with patch('pilot.freeze.playbook.latest', side_effect=lambda store, m: original(store, '농축')):
            record = freeze.create(self.store, '시험자', '기준 고정 시험 사유')
            self.assertEqual(record['bundle']['agent_version'], agent.AGENT_VERSION)
            self.assertEqual(freeze.verify(self.store)['differences'], [])
            with patch('pilot.agent.AGENT_VERSION', 'agent-changed'):
                self.assertTrue(any('agent_version' in d for d in freeze.verify(self.store)['differences']))
            book = original(self.store, '농축')
            playbook.edit(
                self.store, '농축', book['markdown'] + '\n- 기준 고정 뒤 편집', '담당자', '기준 고정 뒤 편집 시험'
            )
            self.assertTrue(any('지침서' in d for d in freeze.verify(self.store)['differences']))
        self.assertCode('invalid_freeze', freeze.create, self.store, '', 'x')


class ImageTableTests(Fixture):
    def test_transcription_checks_and_png_conversion(self):
        import struct

        from pilot import hwp_images, image_tables

        ok = {
            'is_table': True,
            'header': ['구분', '20', '21', '22', '23'],
            'rows': [['UxC Mid', '29', '32', '34', '38']],
            'note': '',
        }
        self.assertEqual(image_tables.check(ok), [])
        bad = {**ok, 'rows': [['UxC Mid', '29', '3x', '34']]}
        self.assertTrue(image_tables.check(bad))
        gap = {**ok, 'header': ['구분', '20', '21', '23', '24']}
        self.assertIn('연도 머리칸이 1씩 늘지 않음', image_tables.check(gap))
        self.assertEqual(image_tables.check({'is_table': False, 'header': [], 'rows': [], 'note': '그래프'}), [])
        # 2x1 24-bit BMP (red, blue) → PNG signature and size
        pixels = bytes([0, 0, 255, 255, 0, 0]) + b'\x00\x00'
        header = b'BM' + struct.pack('<IHHI', 54 + len(pixels), 0, 0, 54)
        info = struct.pack('<IiiHHIIiiII', 40, 2, 1, 1, 24, 0, len(pixels), 0, 0, 0, 0)
        png = hwp_images.bmp_to_png(header + info + pixels)
        self.assertTrue(png.startswith(b'\x89PNG'))
        self.assertEqual(struct.unpack('>II', png[16:24]), (2, 1))

    def test_auto_read_table_replaces_image_in_structure(self):
        html = """<html xmlns="http://www.w3.org/1999/xhtml"><body><p>3. 가격 전망</p><p><img src="bindata/BIN0001.bmp"/></p></body></html>"""
        record = {'image': 'BinData/BIN0001.bmp', 'image_sha256': 'h', 'accepted': True,
                  'result': {'is_table': True, 'header': ['구분', '20', '21', '22', '23'],
                             'rows': [['UxC Mid', '29', '32', '34', '38'], ['담당자 전망', '30', '33', '36', '39']]}}  # fmt: skip
        snapshot = {'pages': [{'page': None, 'text': '', 'conversion_html': html}], 'extractor': 'x', 'text_hash': 'h'}
        g = gold.structure(snapshot, {'id': 'X', 'market': '정광', 'period': '2020-Q2'}, {'id': 'S', 'title': 't', 'text_hash': 'h'},
                           {'BIN0001.bmp': record})  # fmt: skip
        rows = {r['source']: r for r in g['forecast']['rows']}
        self.assertEqual(rows['UxC Mid']['values']['2023'], '38')
        self.assertEqual(rows['UxC Mid']['origin'], 'image_auto')
        self.assertIn('image_table_auto', [c['type'] for c in g['checks']])


class ValidationTests(Fixture):
    def setUp(self):
        super().setUp()
        gold.build(self.store, 'ENR-20Q1')
        gold.build(self.store, 'ENR-20Q2')
        playbook.generate(self.store, '농축')
        self.original = playbook.latest
        self.patches = [
            patch('pilot.freeze.playbook.latest', side_effect=lambda store, m: self.original(store, '농축')),
            patch.dict('os.environ', ENV),
        ]
        for p in self.patches:
            p.start()
        from pilot.modelcall import request_json as real

        sent = []
        transport = fake_transport(sent)
        self.patches.append(
            patch('pilot.agent.request_json', side_effect=lambda *a, **kw: real(*a, **{**kw, 'transport': transport}))
        )
        self.patches[-1].start()

    def tearDown(self):
        for p in reversed(self.patches):
            p.stop()
        super().tearDown()

    def test_once_per_case_freeze_required_and_opening_order(self):
        from pilot import freeze, validation
        from pilot.store import SCORING_ACCESS

        self.assertCode('not_frozen', validation.run_market, self.store, '농축')
        freeze.create(self.store, '시험자', '검증 시험 기준 고정')
        self.assertCode(
            'valid_write_locked', agent.prepare, self.store, 'ENR-21Q2'
        )  # never without the validation entry
        self.assertCode('validation_not_opened', validation.run_market, self.store, '농축', 'human_prev')
        self.assertCode('valid_reference_locked', self.store.scoring_reference, 'ENR-21Q2')
        first = validation.run_market(self.store, '농축')
        self.assertEqual([r['status'] for r in first], ['done'])
        self.assertEqual(validation.run_market(self.store, '농축')[0]['status'], 'done_before')  # once only
        run = self.store.rows('SELECT metadata FROM writer_runs WHERE id=?', (first[0]['run_id'],))[0]
        self.assertEqual(json.loads(run['metadata'])['validation']['condition'], 'main')
        # The validation report is still closed until the opening is recorded.
        self.assertCode('valid_reference_locked', self.store.document, 'SRC-903', eval_case=SCORING_ACCESS)
        opened = validation.open_references(self.store, '시험자')
        self.assertGreater(opened['opened_at'], opened['last_run_finished_at'])
        self.assertEqual(self.store.scoring_reference('ENR-21Q2')['id'], 'SRC-903')
        self.assertCode('valid_reference_locked', self.store.document, 'SRC-903')  # ordinary paths stay closed
        # Editing the playbook after the freeze breaks the bundle: no further validation writes.
        book = self.original(self.store, '농축')
        playbook.edit(self.store, '농축', book['markdown'] + '\n- 편집', '담당자', '기준 고정 뒤 편집')
        with self.store.connect() as conn:
            conn.execute("DELETE FROM validation_runs")
        self.assertCode('freeze_broken', validation.run_market, self.store, '농축')


class EvaluationTests(ValidationTests):
    def test_blind_review_reveals_only_after_saving(self):
        from pilot import evaluation, freeze, validation

        freeze.create(self.store, '시험자', '평가 시험 기준 고정')
        validation.run_market(self.store, '농축')
        self.assertCode('valid_reference_locked', evaluation.open_session, self.store, 'ENR-21Q2', '평가자')
        validation.open_references(self.store, '시험자')
        # The validation report must be structured before review: give the synthetic one a snapshot.
        with self.store.connect() as conn:
            conn.execute("UPDATE documents SET status='ready' WHERE id='SRC-903'")
        snapshot = json.loads((self.store.state / 'extracted' / 'SRC-903.json').read_text())
        with self.store.connect() as conn:
            conn.execute("UPDATE documents SET text_hash=? WHERE id='SRC-903'", (snapshot['text_hash'],))
        gold.build(self.store, 'ENR-21Q2')
        session = evaluation.open_session(self.store, 'ENR-21Q2', '평가자')
        self.assertNotIn('layout', session)
        text = json.dumps(session, ensure_ascii=False)
        self.assertNotIn('Agent', text.replace('Agent 초안', ''))
        for side in ['A', 'B']:
            labels = [r['label'] for r in session[side]['forecast']['rows']]
            self.assertFalse(any(x.startswith(('ERI', '가중평균', '차이')) for x in labels))
        ratings = {
            s: {k: {'verdict': 'edit', 'minutes': 5, 'comment': ''} for k, _ in evaluation.ITEMS} for s in ['A', 'B']
        }
        self.assertCode(
            'invalid_ratings',
            evaluation.save,
            self.store,
            'ENR-21Q2',
            {'session_id': session['session_id'], 'ratings': {'A': {}, 'B': {}}},
        )
        saved = evaluation.save(
            self.store, 'ENR-21Q2', {'session_id': session['session_id'], 'ratings': ratings, 'comment': ''}
        )
        self.assertIn(saved['agent_was'], {'A', 'B'})
        self.assertCode(
            'review_saved',
            evaluation.save,
            self.store,
            'ENR-21Q2',
            {'session_id': session['session_id'], 'ratings': ratings},
        )
        summary = evaluation.summary(self.store)
        self.assertEqual(summary['reviews'], 1)
        self.assertEqual(summary['items'][0]['agent']['수정 후 사용'], 1)


def fake_local_transport(sent):
    """OpenAI-compatible responses from a synthetic local server (same content as the Anthropic fake)."""
    anthropic_like = fake_transport([])

    def transport(config, payload):
        sent.append(payload)
        messages = payload['messages']
        shaped = {'messages': [{'content': [{'text': messages[-1]['content']}]}], 'system': messages[0]['content']}

        class C:
            model = 'claude-sonnet-5-5'

        body, _ = anthropic_like(C, shaped)
        text = json.loads(body['content'][0]['text'])['result_json']
        return {'model': config.model, 'id': 'local-1', 'choices': [{'finish_reason': 'stop', 'message': {'content': text}}],
                'usage': {'prompt_tokens': 10, 'completion_tokens': 10}}  # fmt: skip

    return transport


LOCAL_ENV = {'KHMP_LOCAL_LLM_ENDPOINT': 'http://127.0.0.1:9/v1', 'KHMP_LOCAL_LLM_MODEL': 'synthetic-local'}


class LocalProviderTests(Fixture):
    def setUp(self):
        super().setUp()
        gold.build(self.store, 'ENR-20Q1')
        gold.build(self.store, 'ENR-20Q2')
        playbook.generate(self.store, '농축')

    def test_agent_runs_on_local_llm_without_cost(self):
        from pilot.modelcall import request_json as real

        sent = []
        transport = fake_local_transport(sent)
        with (
            patch.dict('os.environ', {**ENV, **LOCAL_ENV}),
            patch('pilot.agent.request_json', side_effect=lambda *a, **kw: real(*a, **{**kw, 'transport': transport})),
        ):
            started = agent.start(self.store, 'ENR-20Q2', 'local')
            report = agent.run(self.store, started['run_id'])
        self.assertEqual(sent[0]['model'], 'synthetic-local')
        self.assertEqual(sent[0]['response_format'], {'type': 'json_object'})
        self.assertIn('이번 단계 작업', sent[0]['messages'][-1]['content'])
        meta = json.loads(
            self.store.rows('SELECT metadata FROM writer_runs WHERE id=?', (started['run_id'],))[0]['metadata']
        )
        self.assertEqual(meta['cost_usd'], 0.0)
        self.assertEqual(self.store.rows('SELECT count(*) AS n FROM api_calls')[0]['n'], 0)  # never on the paid ledger
        self.assertEqual(report['forecast']['rows'][0]['values']['2021'], '55')

    def test_local_condition_refuses_when_server_is_down(self):
        from pilot import freeze, validation

        original = playbook.latest
        with (
            patch.dict('os.environ', {**ENV, **LOCAL_ENV}),
            patch('pilot.freeze.playbook.latest', side_effect=lambda store, m: original(store, '농축')),
        ):
            freeze.create(self.store, '시험자', '로컬 시험 기준 고정')
            self.assertCode('local_llm_unreachable', validation.run_market, self.store, '농축', 'main_local')

    def test_refused_start_does_not_leave_running_record(self):
        from pilot import freeze, validation
        from pilot.store import PilotError

        original = playbook.latest
        validation.ensure(self.store)
        with self.store.connect() as conn:
            conn.execute("UPDATE report_cases SET split='VALID', purpose='main' WHERE id='ENR-20Q2'")

        def refuse(*a, **kw):
            raise PilotError('이 사례의 작성이 이미 진행 중입니다.', 'writer_running', 409)

        with (
            patch.dict('os.environ', ENV),
            patch('pilot.freeze.playbook.latest', side_effect=lambda store, m: original(store, '농축')),
        ):
            freeze.create(self.store, '시험자', '시작 거절 시험 기준 고정')
            with patch('pilot.validation.agent.start', side_effect=refuse):
                out = validation.run_market(self.store, '농축', 'main')
        self.assertEqual(out[-1]['status'], 'failed')
        self.assertEqual(out[-1]['code'], 'writer_running')
        rows = self.store.rows("SELECT status FROM validation_runs WHERE condition='main'")
        self.assertTrue(rows)
        self.assertNotIn('running', [r['status'] for r in rows])

    def test_local_chain_uses_local_outputs(self):
        from pilot import validation

        validation.ensure(self.store)
        with self.store.connect() as conn:
            conn.execute("UPDATE report_cases SET split='VALID' WHERE id='ENR-20Q2'")
            conn.execute(
                "INSERT INTO report_cases VALUES('ENR-20Q3',9,'농축','2020-Q3','VALID','main','report','SRC-903','SRC-913','SRC-911','full','')"
            )
            for run_id, cond in [('wr-00000000000000c1', 'main'), ('wr-00000000000000c2', 'main_local')]:
                (self.store.state / 'writer' / run_id).mkdir(parents=True)
                (self.store.state / 'writer' / run_id / 'report.json').write_text(json.dumps({'cond': cond}))
                conn.execute(
                    "INSERT INTO writer_runs(id,case_id,created_at,status,provider,writer_version,path) VALUES(?,'ENR-20Q2','t','done','x','agent-5stage-5',?)",
                    (run_id, f'writer/{run_id}'),
                )
                conn.execute(
                    "INSERT INTO validation_runs(id,case_id,condition,freeze_id,run_id,status,created_at,finished_at) VALUES(?,?,?,?,?,'done','t','t')",
                    ('v-' + cond, 'ENR-20Q2', cond, 'frz-x', run_id),
                )
        case = self.store.report_case('ENR-20Q3')
        local = agent.previous_report(self.store, case, {'freeze_id': 'frz-x', 'condition': 'main_local'})
        main = agent.previous_report(self.store, case, {'freeze_id': 'frz-x', 'condition': 'main'})
        self.assertEqual((local['report']['cond'], main['report']['cond']), ('main_local', 'main'))
        self.assertEqual(validation.PROVIDER['main_local'], 'local')
