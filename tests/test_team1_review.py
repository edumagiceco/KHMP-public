import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from pilot import team1
from pilot.store import PilotError


class Team1ReviewTest(unittest.TestCase):
    def setUp(self):
        self.report = {
            "market": "정광",
            "period": "2022-Q3",
            "title": "분기 검토",
            "sections": [{"key": "judgment", "heading": "판단", "sentences": []}],
        }

    def test_only_events_in_quarter(self):
        rows, counts = team1.records_for(self.report)
        self.assertEqual([r["id"] for r in rows], ["RNG-20220908"])
        self.assertEqual(counts, {"before": 3, "after": 1})
        self.assertFalse(team1.available(dict(self.report, market="농축")))
        self.assertFalse(team1.available(dict(self.report, period="2023-H1")))

    def test_comparison_is_paired_and_stale_base_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            store = SimpleNamespace(state=Path(folder))
            row = {"report": self.report, "path": "."}
            with (
                patch("pilot.cases.draft", return_value=row),
                patch.object(team1, "synthesize", side_effect=["간접 정황", "간접 정황"]),
            ):
                result = team1.generate(store, "URA-22Q3", "sample", "apple")
            self.assertEqual(result["variants"]["control"]["classification"], "기사 없음")
            for variant, count in [("team1", 1), ("control", 0)]:
                derived, md = team1.materialize(store, row, variant)
                self.assertEqual(len(derived["team1_review"]["records"]), count)
                self.assertEqual("RNG-20220908" in md, bool(count))
            self.assertFalse(self.report["sections"][0]["sentences"])
            self.report["title"] = "새 버전"
            with self.assertRaises(PilotError):
                team1.materialize(store, row, "team1")
