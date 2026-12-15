"""Check the Dec 23 rehearsal using disposable workspaces and generated spreadsheets."""

import base64
import io
import json
import os
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

from openpyxl import load_workbook

from pilot import excel_demo, mvp, mvp_excel, offline, server
from pilot.store import PilotError, Store


class Comparison(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"KHMP_MVP_ROLE": "demo"}, clear=True))
        self.wb = load_workbook(io.BytesIO(excel_demo.sample_book()))
        self.sheet = self.wb["구매대조"]

    def run_book(self):
        buf = io.BytesIO()
        self.wb.save(buf)
        return excel_demo.compare({"xlsx": base64.b64encode(buf.getvalue()).decode()})

    def test_one_book_three_results(self):
        data = self.run_book()
        self.assertEqual(data, excel_demo.compare({"sample": True}))
        self.assertEqual(data["summary"], dict(rows=3, total_tu="1750", mismatched_rows=2, differences=2))
        self.assertEqual([row["delta"] for row in data["lines"]], ["10", "0", "0"])
        self.assertEqual([row["fields"] for row in data["lines"]], [["물량"], ["조건"], []])
        self.assertEqual(data["links"]["2030"], "NEWS-02")
        self.assertEqual([a["id"] for a in data["articles"]], ["NEWS-01", "NEWS-02"])
        self.assertTrue(data["simulation"])
        self.assertEqual(len({l["questions"][0] for l in data["lines"]}), 3)

    def test_no_business_input_in_questions_or_articles(self):
        self.sheet["H2"] = 1199.999
        self.sheet["J2"] = "사내 전용 검토 메모"
        data = self.run_book()
        self.assertEqual(data["lines"][0]["delta"], "-0.001")
        model_examples = json.dumps([data["lines"][0]["questions"], data["articles"]], ensure_ascii=False)
        for marker in ("1199.999", "사내 전용 검토 메모", "1200"):
            self.assertNotIn(marker, model_examples)
        self.sheet["I2"] = "kgU"
        row = self.run_book()["lines"][0]
        self.assertIsNone(row["delta"])
        self.assertIn("단위", row["fields"])

    def test_mapping_missing_rejected_and_blank_rows(self):
        self.wb["기사참조"]["B2"] = "NEWS-03"
        with self.assertRaisesRegex(PilotError, "기사참조"):
            self.run_book()
        del self.wb["기사참조"]
        self.sheet.insert_rows(3)
        self.sheet.delete_cols(6, 5)
        data = self.run_book()
        self.assertEqual(data["links"], {})
        self.assertEqual(data["source_rows"], [2, 4, 5])
        self.assertEqual(len(data["copied"]), 5)
        self.assertIsNone(data["lines"][0]["delta"])
        self.sheet["C2"] = "=1+2"
        with self.assertRaisesRegex(PilotError, "2행"):
            self.run_book()

    def test_recalculation_validates_and_recomputes(self):
        data = self.run_book()
        body = {k: data[k] for k in ("lines", "source_rows", "copied")}
        body["lines"][0]["sheet"]["amount"] = "1,200"
        body["lines"][0]["questions"] = ["임의 질문"]
        result = excel_demo.compare(body)
        self.assertEqual(result["summary"]["mismatched_rows"], 1)
        self.assertEqual(result["lines"][0]["fields"], [])
        self.assertNotIn("임의 질문", str(result))
        for invalid in [dict(body, source_rows=[2, 2, 3]), dict(body, provider="local"), dict(body, copied=["조건"])]:
            with self.assertRaises(PilotError):
                excel_demo.compare(invalid)
        body["lines"][0]["sheet"]["amount"] = "1,20"
        with self.assertRaises(PilotError):
            excel_demo.compare(body)

    def test_offline_and_integrated_http_no_model_or_state_changes(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        connected = Store(root)
        offline_store = offline.OfflineWorkspace(root / "offline")
        os.environ.update(
            KHMP_MVP_ALLOW_CLOUD="1",
            KHMP_LLM_BUDGET_USD="1",
            ANTHROPIC_API_KEY="fake",
            KHMP_LOCAL_LLM_ENDPOINT="http://127.0.0.1:9/v1",
            KHMP_LOCAL_LLM_MODEL="test",
        )
        with (
            patch("pilot.modelcall.request_json") as call,
            patch("pilot.local_llm.post") as local,
            patch("pilot.llm.post") as cloud,
        ):
            for workspace in [offline_store, connected]:
                handler = server.make_handler(workspace, "")
                handler.log_message = lambda *_: None
                app = self.enterContext(server.PilotHTTPServer(("127.0.0.1", 0), handler))
                threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
                self.addCleanup(app.shutdown)

                def send(path, payload=None, status=200):
                    conn = HTTPConnection("127.0.0.1", app.server_port, timeout=4)
                    try:
                        conn.request(
                            "GET" if payload is None else "POST",
                            path,
                            json.dumps(payload) if payload else None,
                            {"X-KHMP-Request": "1", "Content-Type": "application/json"},
                        )
                        reply = conn.getresponse()
                        self.assertEqual(status, reply.status)
                        return reply.read()
                    finally:
                        conn.close()

                self.assertIn(b'excel-demo.js', send('/excel-demo'))
                self.assertTrue(send('/excel-demo.css'))
                self.assertTrue(send('/excel-demo.js'))
                book = send('/api/mvp/excel-demo.xlsx')
                url = '/api/mvp/excel-demo'
                self.assertEqual(
                    json.loads(send(url, {"sample": True})),
                    json.loads(send(url, {"xlsx": base64.b64encode(book).decode()})),
                )
                for role in ["schedule", "market", "viewer"]:
                    with patch.dict(os.environ, KHMP_MVP_ROLE=role):
                        send('/excel-demo', status=403)
                        send('/api/mvp/excel-demo.xlsx', status=403)
                        send(url, {"sample": True}, 403)
                with patch.dict(os.environ, KHMP_MVP_ROLE="purchase"):
                    send(url, {"sample": True})
                self.assertFalse(any(workspace.state.glob("*mvp.sqlite3")))
                self.assertFalse((workspace.state / "python-only.sqlite3").exists())
            call.assert_not_called()
            local.assert_not_called()
            cloud.assert_not_called()
            self.assertEqual(connected.rows("SELECT * FROM api_calls"), [])
            self.assertEqual(mvp.view(connected)["events"], [])

    def test_existing_template_remains_valid(self):
        book = mvp_excel.workbook("purchase")
        data = excel_demo.compare({"xlsx": base64.b64encode(book).decode()})
        self.assertEqual(data["summary"]["differences"], 0)
        self.assertEqual(data["links"], {})
