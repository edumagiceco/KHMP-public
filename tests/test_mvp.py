"""12/23 rehearsal using only generated inputs and an isolated HTTP server."""

import io
import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from pilot.server import PilotHTTPServer, make_handler
from pilot.store import Store, PilotError
from pilot import mvp


class IntegratedMVP(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name))
        env = patch.dict(os.environ, KHMP_MVP_ROLE="demo")
        env.start()
        self.addCleanup(env.stop)
        handler = make_handler(self.store, "")
        handler.log_message = lambda *args: None
        self.server = PilotHTTPServer(("127.0.0.1", 0), handler)
        thread = threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.url = f"http://127.0.0.1:{self.server.server_port}/api/mvp"
        self.state = self.request({"kind": "case", "action": "create"})
        self.market = {"scenario": "ok", "mode": "rules", "news": "NEWS-01", "comment": "공급사 확인 필요"}
        self.plan = {"product": "변환역무", "year": "2029", "amount": "100", "unit": "tU", "terms": "검토용 <script>"}
        self.schedule = {
            "change_id": "DEMO-S01",
            "base_version": "SYN-1",
            "date": "2027-06-17",
            "evidence": "합성 요청서",
            "opinion": "관련 문서 재검토",
            "confirmed": True,
            "checks": {item: {"decision": "확인"} for item in mvp.ITEMS},
        }

    def request(self, body=None, path="", status=200):
        req = urllib.request.Request(
            self.url + path,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Content-Type": "application/json", "X-KHMP-Request": "1"},
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as res:
                self.assertEqual(status, res.status)
                return json.load(res) if res.headers.get_content_type() == "application/json" else res.read()
        except urllib.error.HTTPError as exc:
            with exc:
                err = json.load(exc)
                self.assertEqual(status, exc.code, err)
                return err

    def operate(self, kind, action="draft", data=None, status=200, **opts):
        req = dict(
            kind=kind,
            action=action,
            data=data,
            case_id=self.state["case_id"],
            revision=self.state["revision"],
            reason="합성 시험 확인",
            target=self.state["events"][0]["id"],
        )
        result = self.request({**req, **opts}, status=status)
        if status != 200:
            return result["error"]
        self.state = result
        return result["events"][0]

    def out(self, record, part, status=200):
        return self.request(path=f"/{self.state['case_id']}/{record['revision']}/{part}", status=status)

    def approve_market(self):
        self.operate("market", data=self.market)
        return self.operate("market", "approve")

    def test_rehearsal_roundtrip(self):
        m = self.approve_market()
        self.assertEqual(
            [("31.20", "33.10", "+1.90"), ("32.50", "33.80", "+1.30")],
            [(p['before']['value'], p['after']['value'], p['diff']) for p in m["pairs"]],
        )
        with ZipFile(io.BytesIO(self.out(m, 'market'))) as z:
            root = ET.fromstring(z.read("Contents/section0.xml"))
            text = "".join(root.itertext())
            for part in ("31.20", "33.10", "32.50", "33.80", "NEWS-01", "2030년 행", "공급사 확인 필요"):
                self.assertIn(part, text)
        values = {"market_id": m["id"], "plan": self.plan, "sheet": self.plan}
        for key, value, delta in [('amount', '110', '10 tU'), ('year', '2030', '인도연도'), ('unit', 'kgU', '단위')]:
            difference = self.operate("purchase", data={**values, "sheet": {**self.plan, key: value}})
            self.assertEqual("held", difference["status"])
            self.assertIn(delta, difference["issues"][0])
            self.operate("purchase", "approve", status=409)
        ok = self.operate("purchase", data=values)
        self.assertEqual(ok["paragraph"], m["paragraph"])
        p = self.operate("purchase", "approve")
        for part in ('plan', 'sheet'):
            output = self.out(p, part).decode()
            self.assertIn(m["id"], output)
            self.assertIn("2029", output)
            self.assertNotIn("<script>", output)
        impact = self.operate("schedule", data=self.schedule)
        self.assertEqual(7, impact["days"])
        self.assertEqual(["관련 일정표 확인", "담당자 확인"], impact["items"])
        self.assertEqual(["DEMO-S01"], [k for k, v in impact["before"].items() if v != impact["after"][k]])
        s = self.operate("schedule", "approve")
        self.assertIn("2027-06-17", self.out(s, "schedule").decode())
        self.assertEqual(self.state, self.request(path="?case=" + self.state["case_id"]))
        self.assertEqual(self.state, mvp.view(Store(self.store.root), self.state["case_id"]))
        self.assertEqual(
            {"market", "purchase", "schedule"}, {v["kind"] for v in self.state["events"] if v["status"] == "approved"}
        )
        self.assertFalse(self.store.rows("SELECT * FROM audit_events"))
        self.assertFalse(self.store.rows("SELECT * FROM writer_runs"))

    def test_missing_late_incompatible_or_invented(self):
        for scenario in ["unit", "missing"]:
            m = self.operate("market", data={**self.market, "scenario": scenario})
            self.assertIsNone(m["pairs"][1]["diff"])
            self.assertEqual(m["status"], "held")
            self.operate("market", "approve", status=409)
            self.out(m, "market", status=400)
        self.operate("market", data={**self.market, "news": "NEWS-03"}, status=400)
        self.operate("market", data={**self.market, "scenario": "denied"}, status=403)
        m = self.operate("market", data={**self.market, "comment": "가격은 9000달러임"})
        self.assertEqual("held", m["status"])

    def test_stale_approvals_and_independent_schedule(self):
        draft = self.operate("market", data=self.market)
        form = dict(plan=self.plan, sheet=self.plan, market_id=draft["id"])
        self.operate("purchase", data=form, status=409)
        approved = self.operate("market", "approve")
        self.operate("market", "approve", target=draft["id"], revision=draft["revision"], status=409)
        purchase = self.operate("purchase", data={**form, "market_id": approved["id"]})
        pending = self.operate("schedule", data={**self.schedule, "evidence": ""})
        self.assertEqual(pending["before"], pending["after"])
        self.assertEqual(pending["items"], [])
        self.operate("schedule", data=self.schedule)
        result = self.operate("schedule", "approve")
        self.operate("market", "withdraw", target=approved["id"])
        self.operate("purchase", "approve", target=purchase["id"], status=409)
        self.approve_market()
        self.operate("purchase", data={**form, "market_id": approved["id"]}, status=409)
        self.operate(
            "purchase",
            data={**form, "market_id": self.state["events"][0]["id"], "sheet": {**self.plan, "year": "2030"}},
        )
        self.assertEqual(mvp.latest(self.state["events"], "schedule"), result)
        self.assertIn(approved["id"], self.out(purchase, 'plan').decode())
        self.operate("schedule", data={**self.schedule, "base_version": "older"}, status=409)
        self.operate("schedule", data={**self.schedule, "date": "2027-02-30"}, status=400)
        s = self.operate("schedule", data={**self.schedule, "confirmed": False})
        self.assertEqual(s["status"], "held")
        self.assertIn(result, self.state["events"])

    def test_roles_and_local_failure(self):
        with patch('pilot.mvp.local_review', side_effect=PilotError("test")):
            m = self.operate("market", data={**self.market, "mode": "local"})
            self.assertEqual(m["status"], "held")
            self.assertFalse(m['paragraph'])
        m = self.operate("market", data={**self.market, "mode": "sample"})
        self.assertEqual(m["mode"], "sample")
        with patch.dict(os.environ, KHMP_MVP_ROLE='viewer'):
            self.operate('market', 'approve', role="demo", status=403)
            self.out(m, 'market', 403)
        with patch.dict(os.environ, KHMP_MVP_ROLE='schedule'):
            self.operate('market', 'approve', status=403)
        with patch.dict(os.environ, KHMP_MVP_ROLE='disabled'):
            self.request(status=403)
        with (
            patch(
                'pilot.local_llm.post',
                return_value={"choices": [{"message": {"content": '{"id":"NEWS-02","assessment":"확인 필요"}'}}]},
            ),
            patch.dict(os.environ, KHMP_LOCAL_LLM_ENDPOINT="http://127.0.0.1:8989/v1", KHMP_LOCAL_LLM_MODEL="fake"),
        ):
            result = self.operate("market", data={**self.market, "mode": "local"})
            self.assertEqual("held", result["status"])

    def test_review_scope_and_item_hold(self):
        source = self.operate("market", data={**self.market, "bundle": "prior", "news": "NEWS-02"})
        self.assertEqual("SYN-CMO-25-11", source["pairs"][0]["before"]["issue"])
        approved = self.operate("market", "approve")
        with patch.dict(os.environ, KHMP_MVP_ROLE="purchase"):
            items = self.request()
            self.assertEqual({"id": approved["id"], "paragraph": approved["paragraph"]}, items["market_ref"])
            self.assertNotIn(approved["news"]["text"], str(items))
            self.assertNotIn("DEMO-S01", str(items))
            self.assertFalse(items["news"])
            self.out(approved, "market", 403)
            p = self.operate("purchase", data=dict(market_id=approved["id"], plan=self.plan, sheet=self.plan))
        with patch.dict(os.environ, KHMP_MVP_ROLE="schedule"):
            restricted = self.request()
            self.assertFalse(restricted["sources"])
            self.assertNotIn(p["id"], str(restricted["events"]))
            self.out(p, "plan", 403)
            s = self.operate(
                "schedule", data={**self.schedule, "checks": {"담당자 확인": {"decision": "보류", "note": "회신 대기"}}}
            )
            self.assertEqual(s["status"], "held")
            self.assertIn("회신 대기", self.out(s, "schedule").decode())
            self.operate("schedule", "approve", status=409)

    def test_concurrent_approval_is_recorded_once(self):
        from concurrent.futures import ThreadPoolExecutor

        m = self.operate("market", data=self.market)
        payload = dict(
            kind="market",
            action="approve",
            case_id=self.state["case_id"],
            revision=m["revision"],
            target=m["id"],
            reason="승인 확인",
        )

        def run(_):
            try:
                return mvp.update(self.store, payload)["revision"]
            except PilotError as exc:
                return exc.code

        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertCountEqual(list(pool.map(run, range(2))), [3, "stale"])
        self.assertEqual(self.request()["revision"], 3)

    def test_excel_preview_roundtrip_preserves_rows_and_approval(self):
        from base64 import b64encode
        from openpyxl import load_workbook

        market = self.approve_market()
        original = self.request()
        template = self.request(path="/template/purchase")
        preview = self.request({"kind": "purchase", "xlsx": b64encode(template).decode()}, path="/preview")
        self.assertEqual(self.request(), original)
        self.assertEqual([l['plan']['amount'] for l in preview['lines']], ["1200", "250", "300"])
        preview['lines'][2]['sheet']['amount'] = "310"
        values = {"market_id": market["id"], **preview}
        record = self.operate("purchase", data=values)
        self.assertEqual(record['status'], 'held')
        self.assertIn('3행', record['issues'][0])
        self.assertIn("10 tU", record['issues'][0])
        preview['lines'][2]['sheet']['amount'] = "300"
        self.operate("purchase", data=values)
        result = self.operate("purchase", "approve")
        output = self.out(result, 'xlsx')
        wb = load_workbook(io.BytesIO(output))
        self.assertEqual(wb['구매대조']['C4'].value, 300)
        self.assertEqual(wb['구매대조']['H4'].value, 300)
        self.assertIn(market["id"], [c.value for c in wb['검토기록']['B']])
        self.assertIn('2031', self.out(result, 'plan').decode())
        imported = self.request({"kind": "purchase", "xlsx": b64encode(output).decode()}, path="/preview")
        self.assertEqual(imported["lines"], result["lines"])
        with patch.dict(os.environ, KHMP_MVP_ROLE="schedule"):
            self.out(result, 'xlsx', 403)
            self.request(path='/template/purchase', status=403)
            self.request({"kind": "purchase", "tsv": "x"}, path='/preview', status=403)

    def test_excel_paste_reorder_errors_and_literal_cells(self):
        from openpyxl import load_workbook

        tsv = "단위\t조건\t품목\t인도 연도\t물량\n" + "tU\t검토\t변환역무\t2029\t1,200.500"

        def preview(raw, status=200):
            return self.request({"kind": "purchase", "tsv": raw}, path="/preview", status=status)

        ready = preview(tsv)
        self.assertEqual(ready['lines'][0]['sheet']['amount'], "1200.500")
        self.assertIn("물량", ready["copied"])
        for bad in [
            tsv + '\n' + tsv.splitlines()[1],
            tsv.replace('1,200.500', '1,20'),
            tsv.replace('검토', '=1+2'),
            tsv.replace('단위', '물량'),
            tsv.replace('검토', ''),
            tsv.replace('tU', 'kgU'),
            tsv + '\textra',
        ]:
            self.assertTrue(preview(bad, 400)['message'])
        legacy = {**self.plan, "amount": "1,200", "terms": '=1+2'}
        record = self.operate('purchase', data=dict(plan=legacy, sheet=legacy, market_id=self.approve_market()['id']))
        workbook = load_workbook(io.BytesIO(self.out(record, 'xlsx')))
        self.assertEqual(workbook['구매대조']['E2'].data_type, 's')
        self.assertEqual(workbook['구매대조']['C2'].value, 1200)
        from base64 import b64encode

        workbook['구매대조']['E2'] = '- 합성 조건\n확인'
        output = io.BytesIO()
        workbook.save(output)
        restored = self.request({'kind': 'purchase', 'xlsx': b64encode(output.getvalue()).decode()}, path='/preview')
        self.assertEqual(restored['lines'][0]['plan']['terms'], '- 합성 조건\n확인')
        self.assertEqual(restored['lines'][0]['sheet']['terms'], '=1+2')

    def test_xlsx_invalid_and_schedule(self):
        from base64 import b64encode
        from openpyxl import load_workbook

        def preview(blob, status=200):
            return self.request({"kind": "schedule", "xlsx": b64encode(blob).decode()}, path="/preview", status=status)

        raw = self.request(path='/template/schedule')
        self.assertEqual(preview(raw), {"date": "2027-06-17", "evidence": "합성 변경 요청서 DEMO-S01"})
        self.assertIn(".xlsx", preview(b'invalid', 400)["message"])
        wb = load_workbook(io.BytesIO(raw))
        for bad, field in [("잘못된 ID", "A2"), ("2027-06-09", "B2"), ("=TODAY()", "C2")]:
            wb = load_workbook(io.BytesIO(raw))
            wb['일정변경'][field] = bad
            buf = io.BytesIO()
            wb.save(buf)
            self.assertIn('행', preview(buf.getvalue(), 400)['message'])
        self.assertEqual(self.request()['revision'], 1)
