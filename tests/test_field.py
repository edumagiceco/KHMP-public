"""End-to-end field workspace contracts, with temporary records and synthetic data."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from zipfile import ZipFile
from itertools import product
from uuid import uuid4
import base64
import io
import json
import os
import unittest
import xml.etree.ElementTree as ET
from openpyxl import load_workbook
from pilot import field, supply, mvp, writer, cases, llm, terra, rfp
from pilot.offline import OfflineWorkspace
from pilot.store import PilotError, Store


def body(raw):
    with ZipFile(io.BytesIO(raw)) as z:
        return "".join(ET.fromstring(z.read("Contents/section0.xml")).itertext())


class FieldTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"KHMP_MVP_ROLE": "demo"}, clear=True))
        self.tmp = Path(self.enterContext(TemporaryDirectory()))
        self.store = OfflineWorkspace(self.tmp)

    def state(self, k):
        return field.dashboard(self.store, {"kind": k})

    def post(self, k, a, **data):
        version = self.state(k)["rev"]
        req = dict(kind=k, action=a, reason="검토", data=data, expected_revision=version, request_id=uuid4().hex)
        result = field.change(self.store, req)
        self.assertEqual(result, field.change(self.store, req))
        with self.assertRaises(PilotError):
            field.change(self.store, dict(req, request_id=uuid4().hex))
        return self.state(k)

    def download(self, k, fmt):
        return field.download(self.store, dict(kind=k, format=fmt, rev=str(self.state(k)["rev"])))[1]

    def test_brief_and_roles(self):
        d = supply.directory()
        self.assertEqual((len(d['partners']), len(d['sites'])), (12, 24))
        self.assertGreaterEqual(len(d['issues']), 48)
        self.assertEqual(len({p["region"] for p in d["partners"]}), 6)
        self.assertTrue(all(i["available"] <= "2026-11-30" for i in supply.directory("2026-11-30")["issues"]))
        data = dict(
            partner="P01",
            as_of=supply.AS_OF,
            issues=["S01-1"],
            question="정정?",
            owner="시장",
            due="2026-12-10",
            memo="내부 메모",
        )
        self.post("brief", "save", **data)
        with self.assertRaises(PilotError):
            self.post("brief", "save", **{**data, "partner": "P04"})
        for role in ["market", "purchase", "schedule", "viewer"]:
            with patch.dict(os.environ, KHMP_MVP_ROLE=role):
                view = field.dashboard(self.store, {})
                if role in ("purchase", "schedule"):
                    self.assertNotIn("directory", view)
                if role != "market":
                    self.assertNotIn("내부 메모", str(view))
                    with self.assertRaises(PilotError):
                        self.post("brief", "save", **data)

    def test_rfp_review_replacement_and_export(self):
        files = []
        for key in ("plan", "sheet", "past"):
            data = self.download("rfp", key)
            files.append(dict(name=key + ".xlsx", content=base64.b64encode(data).decode()))
        with self.assertRaises(PilotError):
            self.post("rfp", "collect", files=[files[0], dict(files[0], name="sheet.xlsx")])
        state = self.post("rfp", "collect", files=files)
        review = dict(
            title="합성 추진안",
            ref="SYN-REF-003",
            deadline="2026-12-18",
            edits={},
            legal="검토 완료",
            decisions={"3": "채택", "15": "채택", "17": "채택"},
        )
        with self.assertRaises(PilotError):
            self.post("rfp", "review", **{**review, "edits": {"3": "기한 2025-01-01"}})
        with self.assertRaises(PilotError):
            self.post("rfp", "review", **{**review, "decisions": {}})
        with self.assertRaises(PilotError):
            self.download("rfp", "zip")
        self.post("rfp", "review", **review)
        self.post("rfp", "approve")
        with ZipFile(io.BytesIO(self.download("rfp", "zip"))) as z:
            self.assertEqual(len(z.namelist()), 6)
            for title in state["documents"]:
                text = body(z.read(title + ".hwpx"))
                self.assertIn("2026-12-18", text)
                self.assertIn("1,750", text)
            doc = body(z.read("입찰안내서.hwpx"))
            self.assertLess(doc.index("제2조"), doc.index("제10조"))
            self.assertEqual(len(json.loads(z.read("manifest.json"))["hashes"]), 5)
        v = self.post("rfp", "save", **{**review, "deadline": "2026-12-20"})["value"]
        self.assertEqual(v["clauses"]["3"]["decision"], "검토 대기")
        self.assertEqual(v["clauses"]["15"]["decision"], "채택")
        with self.assertRaises(PilotError):
            self.download("rfp", "zip")

    def test_quarter_roundtrip(self):
        posted = lambda *names: self.post("quarter", "receive", examples=list(names))
        first = posted("A", "B", "C0")
        self.assertEqual(first["summary"], dict(total=50, valid=2, received=3, missing=["D"], ready=False))
        self.assertTrue(posted("A")["value"]["duplicates"])
        self.assertEqual(posted("C", "D")["summary"]["total"], 100)
        old = self.post("quarter", "approve", note="확인")
        self.assertEqual(posted("B2")["summary"]["total"], 100)
        with self.assertRaises(PilotError):
            self.download("quarter", "hwpx")
        self.post("quarter", "replace", unit="B")
        self.post("quarter", "approve", note="최종")
        self.assertIn("102건", body(self.download("quarter", "hwpx")))
        wb = load_workbook(io.BytesIO(self.download("quarter", "xlsx")))
        self.assertEqual(wb["취합현황"]["B6"].value, 102)
        self.assertEqual(
            field.dashboard(OfflineWorkspace(self.tmp), {"kind": "quarter", "rev": old["rev"]})["summary"]["total"], 100
        )

    def test_copied_and_unsigned_lines(self):
        p = mvp.spreadsheet_preview(
            {"kind": "purchase", "tsv": "품목\t인도연도\t물량\t단위\t조건\n변환역무\t2029\t500\ttU\t검토"}
        )
        ref = {"status": "approved", "id": "A"}
        for data in [dict(p, copied=[]), {"lines": p["lines"]}]:
            with self.assertRaises(PilotError):
                mvp.purchase(dict(data, market_id="A"), ref)

    def test_measurements_have_distinct_retry_keys(self):
        for method in ("기존 방식", "MVP"):
            self.post(
                "measurement",
                "save",
                task="해외 면담",
                method=method,
                outcome="성공",
                seconds=12,
                wait=0,
                errors=0,
                reentry=0,
            )
        sheet = load_workbook(io.BytesIO(self.download("measurement", "xlsx"))).active
        self.assertEqual([row[2].value for row in list(sheet.rows)[1:]], ["기존 방식", "MVP"])

    def test_renamed_reordered_condition_and_one_file_correction(self):
        files = []
        for key in ("plan", "sheet", "past"):
            raw = self.download("rfp", key)
            files.append(dict(name=key + ".xlsx", content=base64.b64encode(raw).decode()))
        book = load_workbook(io.BytesIO(self.download("rfp", "sheet")))
        sheet = book.active
        sheet.move_range("A4:E4", rows=1)
        sheet.move_range("A2:E2", rows=2)
        sheet.move_range("A5:E5", rows=-3)

        def renamed():
            out = io.BytesIO()
            book.save(out)
            return dict(name="거래처최종.xlsx", content=base64.b64encode(out.getvalue()).decode())

        sheet["C4"] = 1210
        state = self.post("rfp", "collect", files=[files[0], renamed(), files[2]])["value"]
        self.assertIn("계획 C2 ↔ 조건표 C4", state["findings"][0])
        sheet["C4"] = 1200
        v = self.post("rfp", "collect", files=[renamed()])["value"]
        self.assertFalse(v["findings"])
        self.assertEqual(len(v["history"]), 11)
        self.assertEqual([r["sheet_row"] for r in v["lines"]], [4, 3, 2])

    def test_corrected_reports_share_the_same_revision_detail(self):
        self.post("quarter", "receive", examples=["A", "B", "C", "D"])
        waiting = self.post("quarter", "receive", examples=["C0"])
        self.assertIn("C0-분기현황.xlsx · G2", " ".join(waiting["report"]))
        self.assertEqual(waiting["summary"]["total"], 100)
        self.post("quarter", "receive", examples=["C", "B2"])
        self.post("quarter", "replace", unit="B")
        s = self.post("quarter", "approve", note="확인")
        text = body(self.download("quarter", "hwpx"))
        for line in s["report"]:
            self.assertIn(line, text)
        self.assertIn("30 → 32건 (+2건)", text)
        wb = load_workbook(io.BytesIO(self.download("quarter", "xlsx")))
        self.assertEqual(wb["정정내역"]["D2"].value, 2)
        self.assertEqual(wb["취합현황"]["D7"].value, 12)

    def test_legacy_source_replacement(self):
        v = rfp.collect(rfp.base(), {"example": True})
        v["files"] = [{k: f[k] for k in ("name", "hash", "rows")} for f in v["files"]]
        replacement = {"name": "정정본.xlsx", "content": base64.b64encode(self.download("rfp", "sheet")).decode()}
        ambiguous = {**v, "files": [dict(f, name="자료.xlsx") for f in v["files"]]}
        with self.assertRaisesRegex(PilotError, "함께 다시"):
            rfp.collect(ambiguous, {"files": [replacement]})
        updated = rfp.collect(v, {"files": [replacement]})
        self.assertEqual(len(updated["history"]), 11)
        self.assertEqual([r["role"] for r in updated["files"]], ["plan", "past", "sheet"])

    def test_context_and_source_sign(self):
        for y, t, v in product((2029, 2030), ("현물", "장기"), (41, 99)):
            text = f"{y}년 {t} 가격은 {v}US$/SWU임."
            n = writer.gold_mod.extract_numbers(text, "농축")[-1]
            self.assertEqual(
                writer.contextual_match(text, n, [{"text": "2029년 현물 가격은 41US$/SWU임."}], [], "농축"),
                (y, t, v) == (2029, "현물", 41),
            )
        text = "2029년 현물 가격은 41US$/SWU임."
        n = writer.gold_mod.extract_numbers(text, "농축")[-1]
        for s in ["2029년 현물 -41US$/SWU", "2029년 현물 15US$/SWU, 2030년 장기 41US$/SWU", "2029년 현물 41US$/lb"]:
            self.assertFalse(writer.contextual_match(text, n, [{"text": s}], [], "농축"))

    def test_reject_before_external_dispatch(self):
        for mode in ("internal", "offline", "unknown"):
            with (
                patch.dict(os.environ, KHMP_EXECUTION_MODE=mode),
                patch("subprocess.run") as cli,
                patch("urllib.request.build_opener") as network,
            ):
                with self.assertRaises(PilotError):
                    terra._run(["login", "status"], 1)
                with self.assertRaises(PilotError):
                    llm.post(llm.Config.environment(), {})
                cli.assert_not_called()
                network.assert_not_called()

    def test_writer_decision(self):
        store = Store(self.tmp)
        report = {"self_check": {"context_version": 1}, "title": "합성 시험", "sections": []}
        from pilot import team1

        with (
            patch.object(writer, "load", side_effect=lambda *args: dict(case_id="C", report=report, path="fake")),
            patch.object(team1, "available", return_value=False),
            patch.object(team1, "location", return_value=self.tmp / "fake"),
        ):
            approval = cases.draft(store, "C", "R")["approval"]
            with self.assertRaises(PilotError):
                cases.export(store, "C", "R", "hwpx", "submit")
            cases.decide(store, "C", "R", dict(approval, action="approve", reason="확인"))
            self.assertIn("합성 시험", body(cases.export(store, "C", "R", "hwpx", "submit")[1]))
            approval = cases.draft(store, "C", "R")["approval"]
            cases.decide(store, "C", "R", dict(approval, action="withdraw", reason="재검토"))
            with self.assertRaises(PilotError):
                cases.export(store, "C", "R", "hwpx", "submit")
            report["self_check"]["unsupported"] = ["오류"]
            with self.assertRaises(PilotError):
                cases.decide(
                    store, "C", "R", dict(cases.draft(store, "C", "R")["approval"], action="approve", reason="확인")
                )
