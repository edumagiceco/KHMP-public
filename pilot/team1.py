"""Build a paired qualitative review from an existing KHMP forecast and Group 1's submitted evidence."""

from __future__ import annotations

import calendar
import csv
import hashlib
import json
import re
import subprocess
import tempfile
from copy import deepcopy
from datetime import date
from pathlib import Path

from . import local_llm, writer
from .store import PilotError, json_text

ASSETS = Path(__file__).with_name("team1_assets")
SOURCE = "1조 우라늄 공급망 아카이브 시연 v0.7, 00:54"
VIDEO_SHA256 = "adff9745a4715dc2c88c42f7a945c267c10f1ac76483823fc9966477025592d6"
VARIANTS = ("control", "team1")


def records_for(report):
    match = re.fullmatch(r"(\d{4})-Q([1-4])", report["period"])
    if report["market"] != "정광" or not match:
        raise PilotError("정광 분기 보고서를 선택하세요.")
    year, quarter = map(int, match.groups())
    start = date(year, quarter * 3 - 2, 1)
    end = date(year, quarter * 3, calendar.monthrange(year, quarter * 3)[1])
    with (ASSETS / "ranger.csv").open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    selected = []
    counts = {"before": 0, "after": 0}
    for row in rows:
        day = date.fromisoformat(row["date"])
        if day < start:
            counts["before"] += 1
        elif day > end:
            counts["after"] += 1
        else:
            selected.append(row)
    return selected, counts


def available(report):
    return (
        report.get("market") == "정광"
        and bool(re.fullmatch(r"\d{4}-Q[1-4]", report["period"]))
        and bool(records_for(report)[0])
    )


def prompt_for(report, records):
    judgment = next(s for s in report["sections"] if s["key"] == "judgment")
    lines = [s["text"] for s in judgment["sentences"]]
    evidence = [row["summary"] for row in records]
    return (
        "다음 과거 분기 전망과 추가 기사 목록을 읽고, 추가 기사가 기존 수급 전망에 제공하는 "
        "증거를 분류한다. 응답은 아래 분류명 하나만 출력한다. "
        "추가 기사 목록이 비면 '기사 없음', 기사에 당분기 생산·출하 물량 변화가 명시되면 '물량 변화', "
        "시설 동향만 확인되면 '간접 정황', 구분하기 어려우면 '판단 보류'. "
        "기존 분기 판단은 배경 자료이며 추가 기사가 아니다.\n"
        + json.dumps({"기존 분기 판단": lines, "추가 기사": evidence}, ensure_ascii=False)
    )


def synthesize(prompt, backend):
    if backend == "apple":
        try:
            result = subprocess.run(
                ["swift", str(ASSETS / "synthesize.swift")],
                input=prompt,
                text=True,
                capture_output=True,
                timeout=150,
                check=True,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            raise PilotError("Apple 온디바이스 모델 호출 실패. 모델 및 Swift 실행 환경을 확인하세요.") from exc
        answer = result.stdout.strip()
    else:
        config = local_llm.LocalConfig.environment()
        reply = local_llm.post(
            config,
            {
                "model": config.model,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0,
                "max_tokens": 450,
            },
        )
        answer = reply["choices"][0]["message"]["content"].strip()
    if not answer or not re.search("[가-힣]", answer) or len(answer) > 1200:
        raise PilotError("검토 문장 생성에 실패했습니다.")
    return answer


def fingerprint(report):
    return hashlib.sha256(json_text(report).encode()).hexdigest()


def location(store, row):
    return store.state / row["path"] / "group1-review.json"


def generate(store, case_id, run_id, backend):
    from .cases import draft

    row = draft(store, case_id, run_id)
    base = row.get("report")
    if not base:
        raise PilotError("작성 완료된 초안이 필요합니다.")
    selected, counts = records_for(base)
    if not selected:
        raise PilotError("이 분기에 해당하는 1조 기사 표본이 없습니다.")
    result = {
        "source": SOURCE,
        "video_sha256": VIDEO_SHA256,
        "base_sha256": fingerprint(base),
        "case_id": case_id,
        "run_id": run_id,
        "backend": backend,
        "records": selected,
        "excluded": counts,
        "variants": {},
    }
    result["model"] = (
        "Apple SystemLanguageModel.default" if backend == "apple" else local_llm.LocalConfig.environment().model
    )
    for variant in VARIANTS:
        prompt = prompt_for(base, selected if variant == "team1" else [])
        raw = synthesize(prompt, backend)
        label = raw.strip(" .'\"‘’“”\n")
        if variant == "control":
            label = "기사 없음"
        elif label not in {"물량 변화", "간접 정황", "판단 보류"}:
            label = "판단 보류"
        assessments = {
            "기사 없음": "시장정보지의 기존 가격 전망을 기준으로 한다. 시설별 기사 근거는 이 조건에 포함되지 않았다.",
            "간접 정황": "해당 시설의 동향은 확인되지만 기사만으로 당분기 생산·출하 물량의 변화를 산정하기 어렵다. 기존 가격 전망을 유지하고 후속 물량 공시를 확인한다.",
            "물량 변화": "기사에서 물량 변화 신호가 분류됐다. 대상 기간과 규모를 담당자가 원문과 대조한 뒤 가격 전망 조정 여부를 결정한다.",
            "판단 보류": "기사와 당분기 공급량 사이의 관계를 확정하기 어렵다. 원문 검토까지 가격 조정을 보류한다.",
        }
        result["variants"][variant] = {
            "prompt_sha256": hashlib.sha256(prompt.encode()).hexdigest(),
            "model_output": raw,
            "classification": label,
            "text": assessments[label],
        }
    target = location(store, row)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=target.parent, delete=False) as tmp:
        tmp.write(json_text(result))
    Path(tmp.name).replace(target)
    return result


def materialize(store, row, variant):
    if variant not in VARIANTS:
        raise PilotError("지원하지 않는 비교 조건입니다.")
    path = location(store, row)
    if not path.is_file():
        raise PilotError("이 작성 기록에는 1조 비교 초안이 없습니다.", "not_found", 404)
    result = json.loads(path.read_text(encoding="utf-8"))
    report = deepcopy(row["report"])
    if result["base_sha256"] != fingerprint(report):
        raise PilotError("기존 보고서가 변경됐습니다. 비교 초안을 다시 생성하세요.", "review_stale", 409)
    records = result["records"] if variant == "team1" else []
    judgment = next(s for s in report["sections"] if s["key"] == "judgment")
    texts = [
        ("1조 기사 근거", f"{r['summary']} [{r['id']} / {r['publisher']} / {r['date']} / {result['source']}]")
        for r in records
    ]
    texts.append(("통합 검토 의견" if records else "대조 검토 의견", result["variants"][variant]["text"]))
    for index, (label, text) in enumerate(texts):
        judgment["sentences"].append(
            {"id": f"review-{index}", "text": text, "subheading": label, "numbers": [], "fact_ids": [], "block_ids": []}
        )
    report["team1_review"] = {
        "condition": variant,
        "classification": result["variants"][variant]["classification"],
        "records": records,
        "backend": result["backend"],
        "base_sha256": result["base_sha256"],
    }
    md = writer.render_markdown(report)
    return report, md
