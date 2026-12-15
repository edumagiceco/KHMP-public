"""Subscription tests use fake CLI output only. No user login or network call."""

import json
import os
import subprocess
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

from pilot import mvp, mvp_methods, offline, server, terra
from pilot.store import PilotError, Store


def output(value):
    return "\n".join(
        json.dumps(o)
        for o in [
            {"type": "thread.started"},
            {"type": "turn.started"},
            {"type": "item.completed", "item": {"type": "agent_message", "text": json.dumps(value)}},
            {"type": "turn.completed"},
        ]
    )


ANSWER = {"summary": "합성 기사에서 점검을 검토하고 있습니다.", "suggestion": "일정이 확정됐나요?"}


class Subscription(unittest.TestCase):
    def setUp(self):
        self.enterContext(
            patch.dict(
                os.environ,
                {
                    "KHMP_MVP_ALLOW_CLOUD": "1",
                    "KHMP_LLM_BUDGET_USD": "0",
                    "OPENAI_API_KEY": "forbidden",
                    "ANTHROPIC_API_KEY": "forbidden",
                    "CODEX_API_KEY": "forbidden",
                },
                clear=True,
            )
        )
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = Store(self.root)
        self.off = offline.OfflineWorkspace(self.root / "offline")
        self.enterContext(patch("pilot.terra.binary", return_value="/mock/codex"))
        self.invoke = self.enterContext(patch("pilot.terra._run", side_effect=self.fake))
        self.fallback = self.enterContext(patch("pilot.modelcall.request_json", side_effect=AssertionError("fallback")))
        self.addCleanup(self.fallback.assert_not_called)

    def fake(self, argv, seconds, *, prompt=None):
        if argv == ["login", "status"]:
            return subprocess.CompletedProcess(argv, 0, "", "Logged in using ChatGPT\n")
        if argv[0] == "debug":
            return subprocess.CompletedProcess(argv, 0, json.dumps({"models": [{"slug": "gpt-6.1-terra"}]}), "")
        self.assertEqual(argv[0], "exec")
        return subprocess.CompletedProcess(argv, 0, output(ANSWER), "")

    def sub(self, action, data):
        return mvp_methods.subscription(self.store, action, data)

    def test_fixed_model_no_api_key_no_business_fields(self):
        caps = mvp_methods.capabilities(self.store, "demo")
        self.assertEqual((caps["external"], caps["terra"]), ("terra", "ChatGPT 인증됨"))
        self.assertNotIn("forbidden", str(terra.environment()))
        self.assertNotIn("OPENAI_API_KEY", terra.environment())
        preview = self.sub("preview", {"article": "NEWS-01"})
        self.assertFalse(preview["called"])
        self.assertFalse(any(c.args[0][0] == "exec" for c in self.invoke.call_args_list))
        body = {"article": "NEWS-01", "confirmation": preview["confirmation"]}
        answer = self.sub("ask", body)
        self.assertEqual(answer["model"], "gpt-6.1-terra")
        cmd = self.invoke.call_args.args[0]
        self.assertIn('forced_login_method="chatgpt"', cmd)
        self.assertEqual(cmd[cmd.index("--model") + 1], "gpt-6.1-terra")
        for arg in ("--ephemeral", "--ignore-user-config", "read-only", "shell_tool", "hooks", "apps", "memories"):
            self.assertIn(arg, cmd)
        self.assertEqual(self.invoke.call_args.kwargs["prompt"], terra._INSTRUCTION + mvp.NEWS[0]["text"])
        with self.assertRaises(PilotError):
            self.sub("ask", body)
        self.assertEqual(self.store.rows("select * from api_calls"), [])
        self.assertEqual(mvp.view(self.store)["events"], [])

    def test_preview_wrong_article_no_token_and_role_pause(self):
        key = self.sub("preview", {"article": "NEWS-01"})["confirmation"]
        for action, data in [
            ("preview", {"article": "NEWS-03"}),
            ("preview", {"article": "NEWS-01", "text": "내부 원문"}),
            ("ask", {"article": "NEWS-01", "confirmation": None}),
            ("ask", {"article": "NEWS-02", "confirmation": key}),
        ]:
            with self.assertRaises(PilotError):
                self.sub(action, data)
        for role in ("viewer", "purchase", "schedule", "market"):
            with patch.dict(os.environ, KHMP_MVP_ROLE=role):
                with self.assertRaises(PilotError):
                    self.sub("ask", {"article": "NEWS-01", "confirmation": key})
        with self.store.connect() as db:
            db.execute("UPDATE llm_budget_settings SET paused=1")
        with self.assertRaises(PilotError):
            self.sub("ask", {"article": "NEWS-01", "confirmation": key})
        self.assertFalse(any(c.args[0][0] == "exec" for c in self.invoke.call_args_list))

    def test_market_and_excel_confirmations_are_distinct(self):
        state = mvp.update(self.store, {"kind": "case", "action": "create"})
        case = state["case_id"]
        state = mvp.update(
            self.store,
            dict(
                kind="market",
                action="draft",
                revision=1,
                case_id=case,
                reason="내부 사유",
                data=dict(mode="rules", news="NEWS-01", scenario="ok", comment="내부 의견"),
            ),
        )
        body = dict(kind="market", provider="terra", target=state["events"][0]["id"], case_id=case)
        preview = mvp_methods.assist(self.store, body, preview=True)
        with self.assertRaises(PilotError):
            self.sub("ask", dict(article="NEWS-01", confirmation=preview["confirmation"]))
        result = mvp_methods.assist(self.store, dict(body, confirmation=preview["confirmation"]))
        self.assertIn("proof", result)
        self.assertNotIn("내부", self.invoke.call_args.kwargs["prompt"])
        self.assertEqual(mvp.view(self.store)["events"], state["events"])
        for kind in ("schedule", "purchase"):
            with self.assertRaises(PilotError):
                mvp_methods.assist(self.store, dict(body, kind=kind), preview=True)

    def test_fail_closed_auth_and_unavailable(self):
        with patch('pilot.terra.binary', return_value=None):
            self.assertEqual(terra.status(), "Codex 설치 필요")
        for result in [
            subprocess.CompletedProcess([], 0, "", "Logged in using an API key"),
            subprocess.CompletedProcess([], 1, "", "Not logged in"),
            subprocess.CompletedProcess([], 0, "", "unexpected"),
        ]:
            with patch("pilot.terra._run", return_value=result) as call:
                with self.assertRaises(PilotError):
                    self.sub("preview", dict(article="NEWS-01"))
                self.assertEqual(call.call_args.args[0], ["login", "status"])
        with patch(
            'pilot.terra._run',
            side_effect=[self.fake(["login", "status"], 1), subprocess.CompletedProcess([], 0, '{"models":[]}', "")],
        ):
            self.assertEqual(terra.status(), "Terra 지원 CLI 필요")
        with patch.dict(os.environ, KHMP_MVP_ALLOW_CLOUD="0"):
            with self.assertRaises(PilotError):
                self.sub("login", {})
        with patch.dict(os.environ, KHMP_MVP_EXTERNAL_PROVIDER="anthropic"):
            with self.assertRaises(PilotError):
                self.sub("preview", dict(article="NEWS-01"))

    def test_errors_and_untrusted_tool_events_are_not_presented_as_success(self):
        for stream in [
            "",
            output({**ANSWER, "suggestion": "1200 확정?"}),
            output({**ANSWER, "summary": "123"}),
            json.dumps({"type": "item.completed", "item": {"type": "command_execution"}}) + "\n" + output(ANSWER),
            output(ANSWER) + '\n{"type":"model.rerouted"}',
        ]:
            with self.assertRaises(ValueError):
                terra._result(stream)
        with (
            patch('pilot.terra.status', return_value="ChatGPT 인증됨"),
            patch("pilot.terra._run", return_value=subprocess.CompletedProcess([], 1, "", "SECRET")),
        ):
            with self.assertRaises(PilotError) as err:
                terra.ask(mvp.NEWS[0])
            self.assertNotIn("SECRET", str(err.exception))
        with self.assertRaises(PilotError):
            terra.ask({**mvp.NEWS[0], "text": "override"})

    def test_http_loopback_and_offline_guards(self):
        for store, origins, extra, code in [
            (self.store, "", {}, 200),
            (self.off, "", {}, 403),
            (self.store, "http://localhost:9000", {}, 403),
            (self.store, "", {"X-Forwarded-For": "127.0.0.1"}, 403),
        ]:
            h = server.make_handler(store, origins)
            h.log_message = lambda *_: None
            app = self.enterContext(server.PilotHTTPServer(("127.0.0.1", 0), h))
            threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
            self.addCleanup(app.shutdown)
            c = HTTPConnection("127.0.0.1", app.server_port, timeout=5)
            try:
                c.request(
                    "POST",
                    "/api/mvp/terra/status",
                    "{}",
                    {"Content-Type": "application/json", "X-KHMP-Request": "1", **extra},
                )
                response = c.getresponse()
                self.assertEqual(response.status, code)
                self.assertNotIn("forbidden", response.read().decode())
            finally:
                c.close()

    def test_proxy_cannot_probe_local_session_on_read_or_create(self):
        for origins, extra in [("http://localhost:9000", {}), ("", {"X-Forwarded-For": "127.0.0.1"})]:
            h = server.make_handler(self.store, origins)
            h.log_message = lambda *_: None
            app = self.enterContext(server.PilotHTTPServer(("127.0.0.1", 0), h))
            threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
            self.addCleanup(app.shutdown)
            for verb in ("GET", "POST"):
                c = HTTPConnection("127.0.0.1", app.server_port, timeout=4)
                try:
                    body = None if verb == "GET" else json.dumps({"kind": "case", "action": "create"})
                    c.request(
                        verb, "/api/mvp", body, {"Content-Type": "application/json", "X-KHMP-Request": "1", **extra}
                    )
                    response = c.getresponse()
                    self.assertEqual(response.status, 200)
                    self.assertEqual(json.load(response)["methods"]["terra"], "로컬 접속 전용")
                finally:
                    c.close()
        self.invoke.assert_not_called()
