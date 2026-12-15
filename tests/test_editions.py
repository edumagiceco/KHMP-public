"""Synthetic-only Python edition, model boundary, and ledger regression tests."""

import base64
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

from openpyxl import load_workbook

from pilot import llm, mvp, mvp_excel, mvp_methods, offline, server
from pilot.store import Store, PilotError


class Editions(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {}, clear=True))
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = Store(self.root)
        self.off = offline.OfflineWorkspace(self.store.state)
        self.market = dict(mode="rules", scenario="ok", news="NEWS-01", comment="내부 의견 비공개")
        self.data = dict(kind="case", action="create")
        self.env = dict(
            KHMP_MVP_EXTERNAL_PROVIDER="anthropic",
            KHMP_MVP_ALLOW_CLOUD="1",
            KHMP_LLM_BUDGET_USD="1",
            ANTHROPIC_API_KEY="synthetic",
        )
        self.local = dict(KHMP_LOCAL_LLM_MODEL="test", KHMP_LOCAL_LLM_ENDPOINT="http://127.0.0.1:9/v1")

    def api(self):
        handler = server.make_handler(self.off, "")
        handler.log_message = lambda *_: None
        app = self.enterContext(server.PilotHTTPServer(("127.0.0.1", 0), handler))
        threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(app.shutdown)

        def request(path, payload=None, status=200):
            c = HTTPConnection("127.0.0.1", app.server_port, timeout=5)
            try:
                c.request(
                    "GET" if payload is None else "POST",
                    path,
                    None if payload is None else json.dumps(payload),
                    {"Content-Type": "application/json", "X-KHMP-Request": "1"},
                )
                r = c.getresponse()
                body = r.read()
                self.assertEqual(r.status, status, body[:150])
                return json.loads(body) if "application/json" in r.getheader("Content-Type") else body
            finally:
                c.close()

        return request

    def draft(self):
        state = mvp.update(self.store, self.data)
        self.advance(state, "market", "draft", self.market)
        return state

    def advance(self, state, kind, action, data=None):
        state.update(
            mvp.update(
                self.store,
                dict(
                    case_id=state["case_id"],
                    kind=kind,
                    action=action,
                    revision=state["revision"],
                    reason="내부 사유 비공개",
                    target=state["events"][0]["id"],
                    data=data,
                ),
            )
        )

    def ask(self, state, provider):
        event = state["events"][0]
        return dict(case_id=state["case_id"], kind=event["kind"], target=event["id"], provider=provider)

    def test_no_model_imports(self):
        subprocess.run(
            [
                sys.executable,
                "-c",
                """
import sys,tempfile
from pathlib import Path
from pilot import mvp, offline, server
with tempfile.TemporaryDirectory() as d:
    w=offline.OfflineWorkspace(Path(d))
    server.make_handler(w)
    assert mvp.view(w)["methods"]["independent"]
    assert not set(sys.modules).intersection({"pilot.environment","pilot.llm","pilot.local_llm","pilot.modelcall","dotenv"})
""",
            ],
            check=True,
        )

    def test_offline_http_denies_model_and_other_routes_even_with_keys(self):
        os.environ.update(self.env, **self.local)
        call = self.api()
        self.assertIn(b"data-independent", call("/"))
        call("/api/status", status=403)
        call("/api/llm/provider", {"provider": "local"}, 403)
        call("/app.js", status=403)
        state = call("/api/mvp", self.data)
        self.assertEqual(list(state["modes"]), ["rules"])
        self.assertEqual(mvp.view(self.store)["cases"], [])
        body = dict(case_id=state["case_id"], kind="market", action="draft", revision=1, reason="합성 검토")
        with patch("pilot.mvp.local_review") as local, patch("pilot.modelcall.request_json") as model:
            for mode in ("local", "sample"):
                call("/api/mvp", dict(body, data=dict(self.market, mode=mode)), 403)
            state = call("/api/mvp", dict(body, data=self.market))
            for provider in ("local", "anthropic"):
                call("/api/mvp/assist", self.ask(state, provider), 403)
            self.assertFalse(call("/api/mvp/assist", self.ask(state, "sample"))["called"])
            model.assert_not_called()
            local.assert_not_called()

    def test_excel_cli_and_http_equal_no_history_no_overwrite(self):
        book = load_workbook(io.BytesIO(mvp_excel.workbook("purchase")))
        book["구매대조"]["H2"] = 1210
        source = self.root / "source.xlsx"
        dest = self.root / "review.xlsx"
        book.save(source)
        cmd = [sys.executable, "-m", "pilot.offline", "check", str(source), str(dest)]
        summary = json.loads(subprocess.check_output(cmd))
        self.assertEqual((summary["total_tu"], summary["differences"], summary["mismatched_rows"]), ("1750", 1, 1))
        before = dest.read_bytes()
        self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
        self.assertEqual(before, dest.read_bytes())
        call = self.api()
        payload = dict(kind="purchase", xlsx=base64.b64encode(source.read_bytes()).decode())
        result = call("/api/mvp/reconcile", payload)

        def inspect(buf):
            wb = load_workbook(io.BytesIO(buf))
            return {s.title: list(s.values) for s in wb}

        self.assertEqual(inspect(before), inspect(result))
        self.assertIn("차이 10 tU", inspect(result)["차이목록"][1][1])
        self.assertEqual(call("/api/mvp")["cases"], [])
        os.environ["KHMP_MVP_ROLE"] = "viewer"
        call("/api/mvp/reconcile", payload, 403)

    def test_policies_and_stale_target_fail_closed(self):
        state = self.draft()
        ask = self.ask(state, "anthropic")
        with patch("pilot.modelcall.request_json") as model:
            for flag, budget in (("0", "1"), ("1", "0")):
                os.environ.update({**self.env, "KHMP_MVP_ALLOW_CLOUD": flag, "KHMP_LLM_BUDGET_USD": budget})
                with self.assertRaises(PilotError):
                    mvp_methods.assist(self.store, ask)
            os.environ.update(self.env, **self.local)
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, dict(ask, text="임의 원문"))
            with patch.dict(os.environ, KHMP_MVP_ROLE="viewer"):
                with self.assertRaises(PilotError):
                    mvp_methods.assist(self.store, ask)
            self.advance(state, "market", "approve")
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, ask)
            with self.store.connect() as db:
                db.execute("UPDATE llm_budget_settings SET paused=1 WHERE id=1")
            for provider in ("local", "anthropic"):
                with self.assertRaises(PilotError):
                    mvp_methods.assist(self.store, self.ask(state, provider))
            model.assert_not_called()

    def test_classifier_obeys_pause_even_with_whitespace(self):
        os.environ.update(self.local)
        state = self.draft()
        with self.store.connect() as db:
            db.execute("UPDATE llm_budget_settings SET paused=1 WHERE id=1")
        with patch("pilot.mvp.local_review") as local:
            for mode in ("local", " local ", "\tlocal\n"):
                with self.assertRaises(PilotError) as err:
                    self.advance(state, "market", "draft", dict(self.market, mode=mode))
                self.assertEqual(err.exception.code, "local_paused")
            local.assert_not_called()

    def test_cloud_synthetic_only_settlement(self):
        os.environ.update(self.env)
        state = self.draft()
        response = {
            "model": llm.MODEL,
            "stop_reason": "end_turn",
            "usage": {"input_tokens": 10, "output_tokens": 12},
            "content": [
                {"type": "text", "text": json.dumps({"source": "기사", "suggestion": "일정 변경은 확인했나요?"})}
            ],
        }
        with (
            patch("pilot.llm.count_tokens", return_value=500),
            patch("pilot.llm.post", return_value=(response, "fixture")) as post,
        ):
            ask = self.ask(state, "anthropic")
            info = mvp_methods.assist(self.store, ask, preview=True)
            post.assert_not_called()
            result = mvp_methods.assist(self.store, dict(ask, confirmation=info["confirmation"]))
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, dict(ask, confirmation=info["confirmation"]))
            self.assertEqual(post.call_count, 1)
            payload = post.call_args.args[1]
            self.assertEqual(json.loads(payload["messages"][0]["content"][0]["text"]), {"기사": mvp.NEWS[0]["text"]})
            self.assertNotIn("비공개", json.dumps(payload, ensure_ascii=False))
        self.assertGreater(float(result["cost_usd"]), 0)
        self.assertEqual(self.store.rows("select state from api_calls"), [{"state": "completed"}])
        self.assertEqual(mvp.view(self.store)["events"], state["events"])

    def test_local_minimum_disclosure_and_wrong_response(self):
        os.environ.update(self.env, **self.local)
        state = self.draft()
        self.advance(state, "market", "approve")
        row = dict(product="변환역무", year="2029", amount="1200", unit="tU", terms="비공개 조건")
        self.advance(
            state,
            "purchase",
            "draft",
            dict(market_id=state["events"][0]["id"], plan=row, sheet=dict(row, amount="1250")),
        )
        with patch("pilot.modelcall.request_json") as model:
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, self.ask(state, "anthropic"))
            model.assert_not_called()
            for source, suggestion in (
                ("기사", "확인할까요?"),
                ("불일치 항목", "수량 123으로 확정"),
                ("불일치 항목", ""),
            ):
                model.return_value = ({"source": source, "suggestion": suggestion}, {}, {})
                with self.assertRaises(PilotError):
                    mvp_methods.assist(self.store, self.ask(state, "local"))
            self.assertEqual(json.loads(model.call_args.args[4][0]["text"]), {"불일치 항목": "물량"})
            self.assertEqual(mvp.view(self.store)["events"], state["events"])
            self.advance(
                state,
                "schedule",
                "draft",
                dict(
                    change_id="DEMO-S01",
                    base_version="SYN-1",
                    date="2027-06-17",
                    confirmed=True,
                    evidence="비공개 요청",
                ),
            )
            self.assertNotIn("비공개", str(mvp_methods.assist(self.store, self.ask(state, "sample"))))
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, self.ask(state, "anthropic"))

    def test_mvp_local_timeout_and_no_automatic_fallback(self):
        os.environ.update(self.env, **self.local, KHMP_LOCAL_LLM_TIMEOUT="900")
        state = self.draft()
        with patch("pilot.local_llm.post", side_effect=TimeoutError) as local, patch("pilot.llm.post") as cloud:
            with self.assertRaises(PilotError) as failed:
                mvp_methods.assist(self.store, self.ask(state, "local"))
            self.assertEqual(failed.exception.code, "assist_failed")
            self.assertEqual(local.call_args.args[0].timeout, 45)
            cloud.assert_not_called()
        self.assertEqual(mvp.view(self.store)["events"], state["events"])

    def test_reconcile_and_preview_have_same_upload_limit(self):
        from zipfile import ZipFile

        buf = io.BytesIO(mvp_excel.workbook("purchase"))
        with ZipFile(buf, "a") as archive:
            archive.comment = b"X" * 60000
        payload = dict(kind="purchase", xlsx=base64.b64encode(buf.getvalue()).decode())
        self.assertGreater(len(payload["xlsx"]), 80000)
        call = self.api()
        self.assertEqual(call("/api/mvp/preview", payload)["summary"]["rows"], 3)
        self.assertTrue(call("/api/mvp/reconcile", payload).startswith(b"PK"))

    def test_dashboard_priorities_latest_and_visibility(self):
        state = self.draft()
        self.assertEqual(len(state["tasks"]), 3)
        self.assertEqual(
            {t["kind"]: t["status"] for t in state["tasks"]},
            {"market": "pending", "purchase": "blocked", "schedule": "ready"},
        )
        self.advance(state, "market", "approve")
        plan = dict(product="변환역무", year="2029", amount="100", unit="tU", terms="합성 조건")
        self.advance(state, "purchase", "draft", dict(market_id=state["events"][0]["id"], plan=plan, sheet=plan))
        self.advance(state, "purchase", "approve")
        self.advance(state, "market", "draft", self.market)
        top = state["tasks"][0]
        self.assertEqual((top["kind"], top["status"], top["needs_market"]), ("purchase", "stale", True))
        self.advance(state, "market", "approve")
        self.assertFalse(state["tasks"][0]["needs_market"])
        second = mvp.update(self.store, self.data)
        self.assertEqual(len(second["tasks"]), 6)
        self.assertEqual(second["tasks"][0]["case_id"], state["case_id"])
        for role in ("market", "purchase", "schedule"):
            with patch.dict(os.environ, KHMP_MVP_ROLE=role):
                filtered = mvp.view(self.store)["tasks"]
                self.assertEqual(len(filtered), 2)
                self.assertEqual({t["kind"] for t in filtered}, {role})

    def test_notes_verified_and_separate_from_approval(self):
        from pilot import mvp_dashboard

        state = self.draft()
        request = self.ask(state, "sample")
        reply = mvp_methods.assist(self.store, request)
        note = dict(
            request, proof=reply["proof"], suggestion=reply["suggestion"], decision="추가 확인", note="담당자 확인 예정"
        )
        for bad in [dict(note, provider="local"), dict(note, suggestion="변경된 문구"), dict(note, note="")]:
            with self.assertRaises(PilotError):
                mvp_dashboard.review(self.store, bad)
        with patch.dict(os.environ, KHMP_MVP_ROLE="viewer"):
            with self.assertRaises(PilotError):
                mvp_dashboard.review(self.store, note)
        item = mvp_dashboard.review(self.store, note)
        self.assertEqual(mvp.view(self.store)["events"], state["events"])
        self.assertEqual(mvp.view(self.store)["question_notes"], [item])
        with patch.dict(os.environ, KHMP_MVP_ROLE="purchase"):
            self.assertEqual(mvp.view(self.store)["question_notes"], [])
        self.advance(state, "market", "approve")
        self.assertEqual(state["question_notes"][0]["target"], request["target"])
        with self.assertRaises(PilotError):
            mvp_dashboard.review(self.store, note)

    def test_external_preview_expires_and_is_bound_to_one_revision(self):
        os.environ.update(self.env)
        state = self.draft()
        request = self.ask(state, "anthropic")
        with patch("pilot.modelcall.request_json") as send:
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, request)
            with patch("pilot.mvp_dashboard.time.time", return_value=1000):
                preview = mvp_methods.assist(self.store, request, preview=True)
                self.assertFalse(preview["called"])
                self.assertEqual(float(preview["remaining_usd"]), 1.0)
            with patch("pilot.mvp_dashboard.time.time", return_value=1180):
                with self.assertRaises(PilotError):
                    mvp_methods.assist(self.store, dict(request, confirmation=preview["confirmation"]))
            key = mvp_methods.assist(self.store, request, preview=True)["confirmation"]
            self.advance(state, "market", "approve")
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, dict(self.ask(state, "anthropic"), confirmation=key))
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, dict(request, confirmation=key))
            with patch.dict(os.environ, KHMP_MVP_ALLOW_CLOUD="0"):
                with self.assertRaises(PilotError):
                    mvp_methods.assist(self.store, self.ask(state, "anthropic"), preview=True)
            send.assert_not_called()
