import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pilot.environment import load_project_env
from pilot.hwp_linux import extract_html
from pilot.ingest import hwp_chunks
from pilot.llm import Config
from pilot.server import make_handler
from pilot.store import PilotError, Store
import test_pipeline as pipeline_tests


class EnvironmentTests(unittest.TestCase):
    def test_project_env_loaded_without_overriding_process_or_expanding_values(self):
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {}, clear=True):
            root = Path(temp)
            (root / '.env').write_text('ANTHROPIC_API_KEY="synthetic-${UNCHANGED}-key"\nKHMP_LLM_BUDGET_USD=1\n')
            self.assertTrue(load_project_env(root))
            config = Config.environment()
            self.assertEqual(config.key, 'synthetic-${UNCHANGED}-key')
            self.assertTrue(config.public()['ready'])
            self.assertNotIn(config.key, str(config.public()))
            os.environ['ANTHROPIC_API_KEY'] = 'process-key'
            load_project_env(root)
            self.assertEqual(os.environ['ANTHROPIC_API_KEY'], 'process-key')

    def test_missing_env_does_not_walk_up_directories(self):
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {}, clear=True):
            root = Path(temp)
            (root / '.env').write_text('ANTHROPIC_API_KEY=parent-key\n')
            child = root / 'project'
            child.mkdir()
            self.assertFalse(load_project_env(child))
            self.assertNotIn('ANTHROPIC_API_KEY', os.environ)

    def test_linux_html_keeps_paragraphs_and_table_cells(self):
        markup = '''<html xmlns="http://www.w3.org/1999/xhtml"><body><p>1. 시장동향</p><p>장기가는 <span>49 US$/SWU</span>입니다.</p><table><tr><td><p>구분</p></td><td><p>2020</p></td></tr><tr><td rowspan="2"><p>Mid</p></td><td><p>49</p></td></tr><tr><td><p>50</p></td></tr></table></body></html>'''
        text, tables = extract_html(markup)
        self.assertIn('49 US$/SWU', text)
        self.assertEqual(tables[0]['rows'][1], ['Mid', '49'])
        self.assertTrue(tables[0]['merged_cells'])
        self.assertFalse(tables[0]['verified'])
        wrapped = (
            markup.replace('<table><tr>', '<table><thead><tr>', 1)
            .replace('</tr><tr>', '</tr></thead><tbody><tr>', 1)
            .replace('</table>', '</tbody></table>')
        )
        self.assertEqual(extract_html(wrapped)[1][0]['rows'][0], ['구분', '2020'])

    def test_nonlocal_origins_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / 'data').mkdir()
            store = Store(root, root / 'state')
            for origin in [
                'http://evil.test:8767',
                'http://localhost:8767/path',
                'http://user:password@localhost:8767',
            ]:
                with self.subTest(origin=origin), self.assertRaises(PilotError):
                    make_handler(store, origin)

    def test_nested_hwp_control_is_not_a_concatenated_numeric_paragraph(self):
        markup = '''<html xmlns="http://www.w3.org/1999/xhtml"><body><p><table><tr><td><p>구분</p></td><td><p>2020</p></td></tr><tr><td><p>UxC Mid</p></td><td><p>49</p></td></tr></table></p><p>본문 <span>추가 설명 <p>별도 각주</p></span> 끝</p></body></html>'''
        text, tables = extract_html(markup)
        self.assertNotIn('구분2020UxC Mid49', text)
        self.assertIn('UxC Mid\n\n49', text)
        self.assertNotIn('본문 추가 설명 별도 각주', text)
        self.assertEqual(tables[0]['rows'][1], ['UxC Mid', '49'])

    def test_decimal_table_value_does_not_change_document_section(self):
        chunks = hwp_chunks('3. 가격전망\n\n2.0%\n\n□ 담당자 전망 판단근거\n\n공급과 수요의 균형에 따라 판단합니다.')
        self.assertTrue(all(b['section'] == '3. 가격전망' for b in chunks))


class MappedPortTests(pipeline_tests.HTTPTests):
    def setUp(self):
        # Configure the handler before the fixture starts its ephemeral internal port.
        with patch.dict(os.environ, {'KHMP_PUBLIC_ORIGINS': 'http://localhost:18767,http://127.0.0.1:18767'}):
            super().setUp()

    def test_external_mapped_port_keeps_origin_checks(self):
        headers = {'Host': 'localhost:18767', 'Origin': 'http://localhost:18767'}
        review = {'verdict': 'matched', 'reviewer': 'tester', 'note': 'synthetic check'}
        self.assertEqual(self.request('/api/evidence/SRC-001-test1/review', review, headers)[0], 200)
        headers['Origin'] = 'http://localhost:9999'
        self.assertEqual(self.request('/api/evidence/SRC-001-test1/review', review, headers)[0], 403)
        self.assertEqual(self.request('/api/status', headers={'Host': 'localhost:9999'})[0], 403)
