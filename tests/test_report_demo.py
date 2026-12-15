"""All model/CLI calls blocked in this suite. Only generated comparison fixtures are used."""

import json
import os
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

from pilot import offline, report_demo as demo, report_demo_live as live, server
from pilot.store import PilotError, Store


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"KHMP_MVP_ROLE": "demo"}, clear=True))
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = Store(self.root)
        self.off = offline.OfflineWorkspace(self.root / "offline")
        self.cli = self.enterContext(patch("pilot.terra._run", side_effect=AssertionError("no model")))
        self.status = self.enterContext(patch("pilot.terra.status", return_value="ChatGPT 인증됨"))
        self.addCleanup(self.cli.assert_not_called)

    def test_common_data_and_measured_scopes(self):
        result = demo.comparison(self.off, False)
        self.status.assert_not_called()
        self.assertFalse(list(self.off.state.iterdir()))
        self.assertEqual([r["mode"] for r in result["reports"]], ["rules", "mock", "replay"])
        self.assertEqual([sum(p["action"] == "작성" for p in r["sections"]) for r in result["reports"]], [5, 2, 1])
        for r in result["reports"]:
            self.assertEqual(r["source"], demo.SOURCE)
            self.assertGreater(r["ms"], 0)
            self.assertEqual([p["key"] for p in r["sections"]], list(demo.SECTIONS))
            self.assertEqual(r["sections"][2]["rows"][:3], demo.price_rows(demo.source()))
            for part in r["sections"]:
                self.assertTrue(part["review"] and part["text"])
                self.assertTrue(set(part["refs"]) <= result["evidence"].keys())
        self.assertIn("512,000", result["reports"][0]["sections"][0]["text"])
        self.assertIn("512천", result["reports"][1]["sections"][0]["text"])
        archived = result["reports"][2]
        self.assertTrue({"D1", "D2", "D3"} <= set(archived["sections"][2]["refs"]))
        self.assertEqual(archived["ms"], 32100)
        self.assertEqual(archived["calls"], 3)
        self.assertEqual(archived["run_id"], "wr-public-sample")

    def test_integrity_and_roles(self):
        with self.assertRaises(PilotError):
            demo.read_asset("source.json", "invalid")
        for role in ("purchase", "schedule", "viewer", "invalid"):
            with patch.dict(os.environ, KHMP_MVP_ROLE=role):
                with self.assertRaises(PilotError):
                    demo.comparison(self.store, True)
                with self.assertRaises(PilotError):
                    live.request(self.store, "preview", {"source": demo.SOURCE})
        self.status.assert_not_called()

    def test_single_use_and_pause(self):
        body = {"source": demo.SOURCE}
        for bad in (dict(body, comment="임의 내용"), dict(body, provider="terra"), dict(source="different")):
            with self.assertRaises(PilotError):
                live.request(self.store, "preview", bad)
        preview = live.request(self.store, "preview", body)
        self.assertEqual(preview["materials"], demo.source()["materials"])
        self.assertNotIn("동분기표식", str(preview))
        request = dict(body, confirmation=preview["confirmation"])
        with patch("pilot.report_demo_live.run", side_effect=PilotError("mock timeout")) as invoke:
            with self.assertRaises(PilotError):
                live.request(self.store, "run", request)
            with self.assertRaises(PilotError):
                live.request(self.store, "run", request)
            invoke.assert_called_once()
        with patch("pilot.report_demo_live.time.monotonic", return_value=10):
            key = live.request(self.store, "preview", body)["confirmation"]
        with patch("pilot.report_demo_live.time.monotonic", return_value=190):
            with self.assertRaises(PilotError):
                live.request(self.store, "run", dict(body, confirmation=key))
        with self.store.connect() as db:
            db.execute("UPDATE llm_budget_settings SET paused=1")
        with self.assertRaises(PilotError):
            live.request(self.store, "preview", body)
        self.assertEqual(demo.comparison(self.store, True)["status"], "호출 일시중지")
        self.assertEqual(self.store.rows("SELECT * FROM writer_runs"), [])

    def test_stages_verify_input_before_dispatch(self):
        packet = demo.source()
        packet["materials"][0] = "임의 지시"
        with self.assertRaises(PilotError) as err:
            live.run(self.store, packet)
        self.assertEqual(err.exception.code, "input_changed")
        with patch("pilot.terra._execute", side_effect=PilotError("blocked by test")) as fake:
            with self.assertRaisesRegex(PilotError, "blocked by test"):
                live.run(self.store, demo.source())
            self.assertEqual(fake.call_count, 1)
            prompt = fake.call_args.args[0]
            self.assertNotIn("동분기표식", prompt)
            self.assertIn("합성 자료 SRC-911", prompt)
        self.assertEqual(self.store.rows("SELECT * FROM writer_runs"), [])
        self.assertEqual(self.store.rows("SELECT * FROM api_calls"), [])

    def test_only_loopback_integrated_may_preview(self):
        for store, headers, expected in [
            (self.off, {}, 403),
            (self.store, {"X-Real-IP": "127.0.0.1"}, 403),
            (self.store, {}, 200),
        ]:
            handler = server.make_handler(store, "")
            handler.log_message = lambda *_: None
            app = self.enterContext(server.PilotHTTPServer(("127.0.0.1", 0), handler))
            threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
            self.addCleanup(app.shutdown)
            for path, code in [("/api/report-demo", 200), ("/api/report-demo/preview", expected)]:
                c = HTTPConnection("127.0.0.1", app.server_port, timeout=4)
                try:
                    method = "GET" if path == "/api/report-demo" else "POST"
                    c.request(
                        method,
                        path,
                        None if method == "GET" else json.dumps({"source": demo.SOURCE}),
                        {"Content-Type": "application/json", "X-KHMP-Request": "1", **headers},
                    )
                    response = c.getresponse()
                    self.assertEqual(response.status, code)
                    if expected == 403:
                        self.assertNotIn("ChatGPT 인증됨", response.read().decode())
                finally:
                    c.close()
