"""Self-contained comparison of reports made from the same immutable synthetic packet."""

from __future__ import annotations

import json
import re
import time
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

from . import mvp
from .store import PilotError, digest

ASSETS = Path(__file__).with_name("report_assets")
SOURCE = "fa62c25161a40ea6adc970559be5a65e7e9099434ade1dca459a3fad16c58661"
RECORD = "8395811a64d1eb107441c22c85065d2cea7a8c4282d555ccd9f7fb701a563b37"
CASE = "ENR-20Q2"
SECTIONS = {
    "market": "시장 동향",
    "supply_demand": "수요·공급 전망",
    "price_outlook": "가격 전망",
    "judgment": "전망 판단근거",
    "implications": "시사점",
    "work_plan": "업무 실적·계획",
}
TASKS = {
    "python": [
        ("검토", "가격 단위와 연간·분기 누계의 구분을 확인하세요."),
        ("작성", "수요·공급 조사 문단을 읽고 전망과 한계를 작성하세요."),
        ("작성", "과거 사례 기준선을 검토해 담당자 전망과 채택 이유를 작성하세요."),
        ("작성", "장단기 판단과 전제 조건을 작성하세요."),
        ("작성", "수치에서 도출할 수 있는 영향과 유보할 판단을 구분하세요."),
    ],
    "hainuri": [
        ("검토", "가격 단위와 누계 기간을 확인하고 거래 건수는 별도 검토하세요."),
        ("검토", "판매자의 응답을 확정된 공급 여력으로 해석하지 않았는지 살펴보세요."),
        ("검토", "모의 전망이 계산 기준선을 그대로 인용했다는 점을 확인하세요."),
        ("작성", "단기 근거를 검토하고 중장기 판단이나 판단 보류 사유를 보완하세요."),
        ("검토", "수급 안정 가능성에 붙인 전제와 확인 질문을 검토하세요."),
    ],
    "terra": [
        ("검토", "가격과 거래량의 출처, 단위와 대상 기간을 원문과 대조하세요."),
        ("검토", "설문 응답에서 시장 전체 상황으로 확대 해석한 문장이 없는지 확인하세요."),
        ("검토", "모델이 제안한 전망을 과거 기준선과 비교하고 차이를 확인하세요."),
        ("검토", "중장기 근거가 충분한지 확인하고 필요하면 판단을 보류하세요."),
        ("검토", "자료에 없는 인과관계나 회사 내부 판단이 섞이지 않았는지 확인하세요."),
    ],
}
WORK = ("작성", "이번 분기 실적과 다음 분기 계획은 담당자가 별도로 입력하세요. 실습에서는 가상 문구만 사용하세요.")


def read_asset(name, expected):
    raw = (ASSETS / name).read_bytes()
    if digest(raw) != expected:
        raise PilotError("합성 자료의 버전이 달라 비교를 중지했습니다.", "demo_integrity", 409)
    return json.loads(raw)


def source():
    return read_asset("source.json", SOURCE)


def evidence(data):
    result = {x["block_id"]: x["text"] for x in data["blocks"]}
    for fact in data["facts"]["facts"]:
        result[fact["id"]] = fact["label"] + " · " + ", ".join(f"{k} {v}" for k, v in fact["values"].items())
    return result


def section(key, body, refs, task):
    return dict(key=key, title=SECTIONS[key], text=body, refs=list(dict.fromkeys(refs)), action=task[0], review=task[1])


def price_rows(data):
    return [
        {
            "label": name,
            "values": [
                str(Decimal(cells[y]["value"]).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
                for y in data["facts"]["years"]
            ],
        }
        for name, cells in sorted(
            data["facts"]["projection"].items(), key=lambda x: ["UxC High", "UxC Mid", "UxC Low"].index(x[0])
        )
    ]


def local_report(data, method):
    start = time.perf_counter_ns()
    facts = {f["id"]: f["values"] for f in data["facts"]["facts"]}
    prices = re.findall(r"(\d+) US\$/SWU", evidence(data)["SRC-911-b2"])
    prior, current = (int(facts[key][year].replace(",", "")) for key, year in (("P4", "2019"), ("P5", "2020")))
    mock = method == "hainuri"
    rows = price_rows(data)
    if mock:
        rows.append({"label": "담당자 전망 예시", "values": [facts["B1"][y] for y in data["facts"]["years"]]})
        texts = [
            f"현물가 {prices[0]}달러, 장기 호가 {prices[1]}달러로 모두 보합입니다. 현물 거래는 이번 분기까지 {current // 1000:,}천 SWU입니다. 전년 전체 {prior // 1000:,}천 SWU와 비교할 때 기간 차이를 확인하세요.",
            "합성 조사에서 수요자는 연간 계획을 유지하고, 공급자는 공개 일정을 맞출 수 있다고 답했습니다. 실제 인도 실적은 별도로 확인해야 합니다.",
            "과거 두 분기의 중간 가격 대비 비율로 계산한 기준선을 임시 전망으로 사용했습니다.",
            "단기에는 가격 보합과 연간 수요 계획 유지가 근거입니다. 중장기 판단은 담당자 보완이 필요합니다.",
            "인도 일정이 유지된다면 단기 수급 부담이 커지지 않을 수 있습니다. 후속 발표에서 일정 변경이 있는지 확인하세요.",
        ]
    else:
        texts = [
            f"현물가 {prices[0]} US$/SWU · 장기 호가 {prices[1]} US$/SWU\n2020년 2분기까지 현물 거래량 {current:,} SWU\n2019년 전체 현물 거래량 {prior:,} SWU",
            "원문에 연간 수요 계획과 인도 일정에 관한 조사 응답이 있습니다. 수급 전망은 직접 작성하세요.",
            "시나리오별 가격을 반올림했습니다. 담당자 전망은 미작성입니다.",
            "과거 합성 보고서 2건에서 연차별 기준선을 계산했습니다. 기간별 판단근거는 미작성입니다.",
            "담당자 작성 필요",
        ]
    refs = [
        ["SRC-911-b2", "P4", "P5"],
        ["SRC-911-b3", "SRC-911-b4"],
        ["P1", "P2", "P3", "B1"],
        ["B1", "SRC-911-b2", "SRC-911-b3"],
        ["SRC-911-b3", "SRC-911-b4"],
    ]
    tasks = TASKS[method]
    sections = [section(k, text, ref, task) for k, text, ref, task in zip(SECTIONS, texts, refs, tasks)]
    sections.append(section("work_plan", "담당자 입력 필요", [], WORK))
    sections[2]["rows"] = rows
    duration = (time.perf_counter_ns() - start) / 1e6
    return dict(method=method, source=SOURCE, sections=sections, ms=duration, mode="mock" if mock else "rules", calls=0)


def add_forecast_refs(result, data):
    # The forecast rationale is separate from the numbered sentences in the writer's report.
    part = result["sections"][2]
    cited = re.findall(r"(?<![A-Za-z0-9])(?:[PQDB]\d+|SRC-\d+-b\d+)(?![A-Za-z0-9])", part["text"])
    available = evidence(data)
    part["refs"] = list(dict.fromkeys([*part["refs"], *(key for key in cited if key in available)]))
    return result


def terra_report(data, record, mode):
    report = record["report"]
    if (
        record["source"] != SOURCE
        or report["case_id"] != CASE
        or not report.get("synthetic")
        or record["model"] != "gpt-6.1-terra"
        or not record["calls"]
    ):
        raise PilotError("같은 합성 입력의 Terra 보고서인지 확인하세요.", "demo_mismatch", 409)
    source_sections = {s["key"]: s for s in report["sections"]}
    available = evidence(data)
    sections = []
    years = data["facts"]["years"]
    forecast = report["forecast"]["rows"]
    for key, task in zip(SECTIONS, [*TASKS["terra"], WORK]):
        original = source_sections[key]
        refs = []
        lines = []
        for sentence in original["sentences"]:
            refs.extend(sentence["fact_ids"] + sentence["block_ids"])
            title = sentence.get("subheading")
            lines.append((title + " · " if title else "") + sentence["text"])
        if key == "price_outlook":
            manager = next((r for r in forecast if r["label"] == "담당자 전망"), {})
            lines = [manager.get("basis") or "담당자 전망 근거를 확인하세요."]
            refs = ["P1", "P2", "P3", "B1"]
            if any(year not in manager.get("values", {}) for year in years):
                task = ("작성", "누락된 연도의 담당자 전망 또는 보류 사유를 보완하세요.")
        elif not lines and key != "work_plan":
            task = ("작성", "이 항목에 작성된 문장이 없습니다. 원문 확인 후 작성하세요.")
        part = section(
            key,
            "\n".join(lines) or original.get("placeholder") or "담당자 작성 필요",
            [r for r in refs if r in available],
            task,
        )
        if key == "price_outlook":
            part["rows"] = [
                dict(label=r["label"], values=[r["values"].get(y, "—") for y in years]) for r in forecast if r["values"]
            ]
            if part["rows"][:3] != price_rows(data):
                raise PilotError("공통 전망표가 다릅니다.", "demo_mismatch", 409)
        sections.append(part)
    check = report["self_check"]
    result = dict(
        method="terra",
        source=SOURCE,
        mode=mode,
        sections=sections,
        ms=record["seconds"] * 1000,
        calls=record["calls"],
        run_id=report["run_id"],
        at=record["at"],
        checked=check["numbers_checked"],
        unsupported=len(check["unsupported"]),
        unknown_refs=len(check["unknown_refs"]),
    )
    return add_forecast_refs(result, data)


def comparison(store, allow_live):
    mvp.access("market")
    data = source()
    reports = [local_report(data, method) for method in ("python", "hainuri")]
    saved = read_asset("record.json", RECORD)
    if (
        saved["source"] != SOURCE
        or saved["mode"] != "live"
        or saved["method"] != "terra"
        or saved["sections"][2]["rows"][:3] != price_rows(data)
    ):
        raise PilotError("비교 자료와 실제 실행 기록이 일치하지 않습니다.", "demo_mismatch", 409)
    reports.append(add_forecast_refs({**saved, "mode": "replay"}, data))
    status = "독립판 · 저장 결과" if getattr(store, "independent", False) else "로컬 접속 전용"
    if allow_live and not getattr(store, "independent", False):
        from .terra import writer_status

        status = writer_status(store)
    return dict(
        case=CASE,
        source=SOURCE,
        years=data["facts"]["years"],
        evidence=evidence(data),
        reports=reports,
        status=status,
        playbook="pb-ENR-v1",
        examples=["ENR-20Q1", "ENR-19Q4"],
        documents=["SRC-911", "SRC-912"],
    )
