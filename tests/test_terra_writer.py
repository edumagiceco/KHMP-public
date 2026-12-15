"""Synthetic report fixtures and mocked transports only. No live model, user credentials or real data."""

import json
import os
import threading
from http.client import HTTPConnection
from unittest.mock import patch

from test_stage1 import Fixture

from pilot import agent, gold, local_llm, modelcall, playbook, server, terra, writer
from pilot.store import PilotError


class TerraWriter(Fixture):
    def setUp(self):
        super().setUp()
        self.enterContext(patch.dict(os.environ, {"KHMP_LLM_BUDGET_USD": "0"}, clear=True))
        self.exec = self.enterContext(
            patch("pilot.terra._execute", side_effect=AssertionError("No real calls in tests"))
        )
        self.enterContext(patch("pilot.llm.post", side_effect=AssertionError("no fallback")))
        self.enterContext(patch("pilot.local_llm.post", side_effect=AssertionError("no fallback")))
        self.auth = self.enterContext(patch("pilot.terra.status", return_value="ChatGPT 인증됨"))
        gold.build(self.store, "ENR-20Q1")
        gold.build(self.store, "ENR-20Q2")
        playbook.generate(self.store, "농축")

    def test_default_writer_and_explicit_selection(self):
        self.assertEqual(local_llm.active(self.store), "terra")
        self.assertEqual(local_llm.identity("terra")["model"], terra.MODEL)
        with patch.dict(os.environ, KHMP_LLM_PROVIDER="local"):
            self.assertEqual(local_llm.active(self.store), "local")
        started = writer.start(self.store, "ENR-20Q2")
        self.assertEqual(started["provider"], "terra")
        local_llm.select(
            self.store, dict(provider="anthropic", operator="테스트", reason="기존 선택 유지", expected_revision=0)
        )
        self.assertEqual(local_llm.active(self.store), "anthropic")
        self.assertEqual(agent.start(self.store, "ENR-20Q1")["provider"], "anthropic")
        self.assertEqual(writer.load(self.store, started["run_id"])["provider"], "terra")
        self.assertEqual(local_llm.active(self.store), "anthropic")

    def test_schema_on_each_stage_and_empty_forecast_reason(self):
        seen = []

        def fake(model, payload):
            self.assertEqual(model, terra.MODEL)
            self.assertNotIn("동분기표식7Q", json.dumps(payload, ensure_ascii=False))
            self.assertNotIn("검증 보고서 본문", json.dumps(payload, ensure_ascii=False))
            stage = payload["stage"]
            seen.append(stage)
            if stage == "agent_sections":
                sentence = dict(
                    text="거래 추세 확인 필요", subheading="거래동향", fact_ids=[], block_ids=["SRC-911-b1"]
                )
                return {"sections": {k: [sentence] for k in writer.SECTION_KEYS}}
            if stage == "agent_forecast":
                return {"judgment": [], "manager_forecast": {"values": [], "basis": "이전 기준선 부족"}}
            if stage == "agent_headline":
                return {"headlines": []}
            self.fail(stage)

        job = agent.start(self.store, "ENR-20Q2")
        self.assertEqual(job["provider"], "terra")
        report = agent.run(self.store, job["run_id"], transport=fake)
        self.assertEqual(seen, ["agent_sections", "agent_forecast", "agent_headline"])
        self.assertIn("이전 기준선 부족", writer.render_markdown(report))
        meta = writer.load(self.store, job["run_id"])["metadata"]
        self.assertEqual(meta["subscription_calls"], 3)
        self.assertIsNone(meta["cost_usd"])
        self.assertEqual(self.store.rows("select * from api_calls"), [])
        self.exec.assert_not_called()

    def test_invalid_model_output_and_pause_no_fallback(self):
        job = agent.start(self.store, "ENR-20Q2")
        with self.assertRaises(PilotError) as error:
            agent.run(self.store, job["run_id"], transport=lambda *_: {"sections": {}})
        self.assertEqual(error.exception.code, "terra_writer_schema")
        self.assertEqual(writer.load(self.store, job["run_id"])["status"], "failed")
        with self.store.connect() as db:
            db.execute("UPDATE llm_budget_settings SET paused=1")
        self.assertFalse(local_llm.ready("terra", self.store))
        second = writer.start(self.store, "ENR-20Q2")
        with self.assertRaises(PilotError) as error:
            writer.run(self.store, second["run_id"])
        self.assertEqual(error.exception.code, "terra_paused")
        self.exec.assert_not_called()

    def test_wrong_provider_wrong_stage_and_images_are_blocked(self):
        job = agent.start(self.store, "ENR-20Q2", "local")
        for stage, blocks in (
            ("agent_sections", [{"text": "abc"}]),
            ("mvp_market", [{"text": "abc"}]),
            ("writer_report", [{"image_png": b"img"}]),
        ):
            with self.assertRaises(PilotError):
                modelcall.request_json(self.store, job["run_id"], stage, "system", blocks, {}, provider="terra")
        self.exec.assert_not_called()

    def test_implicit_http_provider_cannot_bypass_proxy_or_sign_in(self):
        h = server.make_handler(self.store, "")
        h.log_message = lambda *_: None
        app = self.enterContext(server.PilotHTTPServer(("127.0.0.1", 0), h))
        threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(app.shutdown)

        def request(path, body=None, proxied=False):
            c = HTTPConnection("127.0.0.1", app.server_port, timeout=5)
            try:
                headers = {"X-KHMP-Request": "1", "Content-Type": "application/json"}
                if proxied:
                    headers["X-Forwarded-For"] = "127.0.0.1"
                c.request("GET" if body is None else "POST", path, None if body is None else json.dumps(body), headers)
                r = c.getresponse()
                return r.status, json.load(r)
            finally:
                c.close()

        path = "/api/cases/ENR-20Q2/write"
        self.assertEqual(request("/api/llm/provider?probe=0", proxied=True)[1]["terra"], "로컬 접속 전용")
        self.assertEqual(request(path, {}, True)[0], 403)
        self.assertEqual(request(path, {"provider": "terra"}, True)[0], 403)
        self.assertEqual(request("/api/llm/terra/login", {}, True)[0], 403)
        self.auth.assert_not_called()
        self.auth.return_value = "ChatGPT 로그인 필요"
        self.assertEqual(request(path, {})[0], 409)
        self.assertEqual(self.store.rows("SELECT id FROM writer_runs"), [])
        self.auth.return_value = "ChatGPT 인증됨"
        with patch("pilot.cases.write", return_value={"status": "running"}) as write:
            self.assertEqual(request(path, {})[0], 202)
            self.assertEqual(write.call_args.args[-1], "terra")
            self.assertEqual(request(path, {"provider": "anthropic"})[0], 202)
            self.assertEqual(write.call_args.args[-1], "anthropic")
        self.exec.assert_not_called()
