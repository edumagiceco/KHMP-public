from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .ingest import ingest_cases, ingest_development
from .retrieval import search
from .server import serve
from .store import PilotError, Store, json_text
from .environment import load_project_env


def main():
    load_project_env()
    parser = argparse.ArgumentParser(description="KHMP 시장분석 보고서 작성 Agent")
    parser.add_argument("--state", type=Path, help="별도 로컬 작업 저장소")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("inventory", help="원본 해시 확인·목록 등록")
    setup = sub.add_parser("setup", help="목록 등록 및 학습 쪽 문서(사람 보고서·입력 정보지) 정제")
    setup.add_argument("--force", action="store_true")
    ingest = sub.add_parser("ingest-dev", help="학습 쪽 자료 정제(ingest-cases --scope train과 같음)")
    ingest.add_argument("--force", action="store_true")
    ingest_c = sub.add_parser("ingest-cases", help="사례 기준 정제. valid는 검증 입력 정보지만(사람 보고서 제외)")
    ingest_c.add_argument("--scope", choices=["train", "valid", "new"], required=True)
    ingest_c.add_argument("--force", action="store_true")
    gold_p = sub.add_parser("gold", help="학습 쪽 사람 보고서 구조화(검증 쪽은 거절)")
    gold_p.add_argument("--case", dest="case_id")
    write_p = sub.add_parser("write", help="작성기 최소판으로 한 사례 작성(유료 호출 가능) 후 채점")
    write_p.add_argument("--case", dest="case_id", required=True)
    write_p.add_argument("--provider", choices=["terra", "anthropic", "local"])
    pb_p = sub.add_parser("playbook", help="분야별 작성 지침서 새 버전 생성(지침용 학습 보고서 분석, 모델 없음)")
    pb_p.add_argument("--market", choices=["농축", "정광", "변환"], required=True)
    agent_p = sub.add_parser("agent", help="5단계 작성 Agent로 학습 사례 1건 작성(유료 호출) 후 채점")
    agent_p.add_argument("--case", dest="case_id", required=True)
    agent_p.add_argument("--provider", choices=["terra", "anthropic", "local"])
    tune_p = sub.add_parser("tune", help="조정용 5건 작성·채점 1회 반복(유료 호출)")
    tune_p.add_argument("--note", required=True, help="이번 반복에서 바꾼 것")
    tune_p.add_argument("--case", dest="cases", action="append", help="사례 지정(여러 번 가능). 기본: 조정용 5건")
    tune_p.add_argument("--provider", choices=["terra", "anthropic", "local"])
    freeze_p = sub.add_parser("freeze", help="지침서·프롬프트·Agent·채점기 묶음을 기준 고정(검증 실행 전제)")
    freeze_p.add_argument("--by", dest="created_by", required=True)
    freeze_p.add_argument("--note", required=True)
    freeze_p.add_argument("--backup", help="기준 고정 직전에 만든 상태 백업 파일 경로")
    sub.add_parser("freeze-status", help="기준 고정 기록과 지금 코드·지침서의 차이")
    image_p = sub.add_parser("read-images", help="학습 쪽 사람 보고서의 그림 표 자동 판독(유료, 소액)")
    image_p.add_argument("--case", dest="case_id", required=True)
    val_p = sub.add_parser("validate", help="고정 기준으로 한 분야 검증 사례를 시간순 1회 작성(유료)")
    val_p.add_argument("--market", choices=["농축", "정광", "변환"], required=True)
    val_p.add_argument("--condition", choices=["main", "human_prev", "main_local"], default="main")
    sub.add_parser("validate-status", help="검증 실행 현황")
    vopen = sub.add_parser("validate-open", help="주 조건 검증 사례 완료 뒤 검증 보고서 열람 기록")
    vopen.add_argument("--by", dest="opened_by", required=True)
    sub.add_parser("validate-prepare", help="열람 뒤 검증 보고서 정제·그림 판독·구조화(고정된 구조화기)")
    vs = sub.add_parser("validate-score", help="검증 작성본 채점과 집계")
    vs.add_argument("--freeze", dest="freeze_id", help="지난 고정 기준의 결과를 현재 채점기로 다시 채점")
    sub.add_parser("validate-compare", help="공급자 비교(Anthropic vs 로컬 LLM)와 고정 기준 간 비교")
    score_p = sub.add_parser("score", help="사례의 작성본을 사람 보고서 구조화와 채점")
    score_p.add_argument("--case", dest="case_id", required=True)
    score_p.add_argument("--run", dest="run_id")
    export_p = sub.add_parser("export", help="작성 초안을 한글(hwpx/hwp)·Markdown·HTML·JSON 파일로 저장")
    export_p.add_argument("--case", dest="case_id", required=True)
    export_p.add_argument("--run", dest="run_id", required=True)
    export_p.add_argument("--format", dest="fmt", choices=["hwpx", "hwp", "md", "html", "json"], default="hwpx")
    export_p.add_argument(
        "--mode", choices=["review", "submit"], default="review", help="한글: 검토용(출처 표시) / 제출용"
    )
    export_p.add_argument("--variant", choices=["control", "team1"], default="")
    review = sub.add_parser("team1-review", help="같은 정광 초안에서 기사 미사용·사용 검토 의견을 각각 생성")
    review.add_argument("--case", dest="case_id", required=True)
    review.add_argument("--run", dest="run_id", required=True)
    review.add_argument("--backend", choices=["local", "apple"], default="local")
    export_p.add_argument("-o", "--output", type=Path, help="저장할 파일(생략하면 현재 폴더에 기본 이름으로)")
    sub.add_parser("status")
    usage_parser = sub.add_parser('usage', help='LLM 토큰·비용·예약·한도 조회')
    usage_parser.add_argument('--run', dest='run_id')
    usage_parser.add_argument('--limit', type=int, default=50)
    resolve = sub.add_parser(
        'resolve-unknown', help='응답 미확정 호출의 청구액을 공급자 기록으로 확인해 정산(관리자, 원 예약 보존)'
    )
    resolve.add_argument('call_id')
    resolve.add_argument('--actual-usd', required=True, help='공급자 청구 기록으로 확인한 금액(0 포함)')
    resolve.add_argument('--evidence', required=True, help='콘솔·청구서의 위치와 확인 내용')
    resolve.add_argument('--operator', required=True)
    resolve.add_argument('--reason', required=True)
    sub.add_parser("cases", help="46건 사례·분할 목록")
    find = sub.add_parser("search")
    find.add_argument("query")
    find.add_argument("--case", dest="case_id")
    find.add_argument("--include-reference", action="store_true")
    find.add_argument("--cutoff")
    date = sub.add_parser("verify-date")
    date.add_argument("source_id")
    date.add_argument("--available-at", required=True)
    date.add_argument("--reviewer", required=True)
    date.add_argument("--note", required=True)
    for name, help_text in [
        ('backup', '상태 백업 파일 생성(읽기 전용). - 는 표준출력'),
        ('verify-backup', '백업 파일의 해시·DB·v2 산출물 검증'),
        ('restore', '빈 폴더에 백업 복원 후 검증'),
    ]:
        cmd = sub.add_parser(name, help=help_text)
        cmd.add_argument('path', help="백업 파일 경로. '-'는 표준 입출력")
        if name == 'restore':
            cmd.add_argument('--target', type=Path, required=True, help='없거나 빈 폴더')
    copy = sub.add_parser('copy-backup', help='검증된 백업 파일을 다른 디스크의 폴더로 복사하고 복사본을 다시 검증')
    copy.add_argument('files', nargs='+', type=Path, help='복사할 백업 파일(.tar.gz)')
    copy.add_argument('--to', dest='dest', type=Path, required=True, help='복사 대상 폴더(외장 디스크 등)')
    copy.add_argument('--allow-same-disk', action='store_true', help='시험용: 같은 디스크 복사 허용')
    web = sub.add_parser("serve")
    web.add_argument("--port", type=int, default=8765)
    web.add_argument("--host", choices=['127.0.0.1', '0.0.0.0'], default='127.0.0.1')
    args = parser.parse_args()
    if args.command in {'backup', 'verify-backup', 'restore'}:
        return backup_command(args)
    if args.command == 'copy-backup':
        return copy_backup_command(args)
    try:
        store = Store(state=args.state)
        if args.command == "inventory":
            result = store.inventory()
        elif args.command in {"setup", "ingest-dev"}:
            if args.command == "setup":
                print(json_text(store.inventory()), flush=True)
            result = ingest_development(
                store, args.force, lambda r: print(f"{r['source_id']}: {r['status']}", flush=True)
            )
            print(json_text(result))
            if result["failed"]:
                sys.exit(1)
            return
        elif args.command == "ingest-cases":
            result = ingest_cases(
                store, args.scope, args.force, lambda r: print(f"{r['source_id']}: {r['status']}", flush=True)
            )
            print(json_text({k: v for k, v in result.items() if k != "results"}))
            if result["failed"]:
                sys.exit(1)
            return
        elif args.command == "gold":
            from . import gold

            result = gold.build_all(store) if not args.case_id else gold.summary_of(gold.build(store, args.case_id))
        elif args.command == "write":
            from . import cases as case_api, writer

            started = writer.start(store, args.case_id, args.provider)
            writer.run(store, started["run_id"])
            row = writer.load(store, started["run_id"])
            score = case_api.score_run(store, args.case_id, started["run_id"])
            result = {
                "run_id": started["run_id"],
                "metadata": row["metadata"],
                "score": {k: score[k]["rate"] for k in ["coverage", "numbers", "forecast_uxc"]},
                "manager": score["manager"],
                "report": str(store.state / row["path"] / "report.md"),
            }
        elif args.command == "playbook":
            from . import playbook

            book = playbook.generate(store, args.market)
            result = {"id": book["record"]["id"], "reproducible": book["adjustment"]["reproducible"]}
        elif args.command == "agent":
            from . import agent, cases as case_api

            started = agent.start(store, args.case_id, args.provider)
            agent.run(store, started["run_id"])
            score = case_api.score_run(store, args.case_id, started["run_id"])
            from .tuning import summary

            result = {"run_id": started["run_id"], "score": summary(score)}
        elif args.command == "tune":
            from . import tuning

            result = tuning.run_iteration(
                store, args.note, args.cases, args.provider, lambda e: print(json_text(e), flush=True)
            )
        elif args.command in {"validate", "validate-status", "validate-open", "validate-prepare", "validate-score"}:  # noqa: E501
            from . import validation

            if args.command == "validate":
                result = validation.run_market(
                    store, args.market, args.condition, progress=lambda e: print(json_text(e), flush=True)
                )
            elif args.command == "validate-status":
                result = validation.status(store)
            elif args.command == "validate-open":
                result = validation.open_references(store, args.opened_by)
            elif args.command == "validate-prepare":
                result = validation.prepare_references(store, progress=lambda e: print(json_text(e), flush=True))
            else:
                validation.score_all(store, args.freeze_id)
                result = {k: v for k, v in validation.aggregate(store).items() if k != "rows"}
        elif args.command == "validate-compare":
            from . import validation

            result = {k: v for k, v in validation.comparison(store).items() if k != "cases"}
        elif args.command == "freeze":
            from . import freeze

            record = freeze.create(store, args.created_by, args.note, args.backup)
            result = {k: record[k] for k in ["id", "created_at", "bundle_hash", "backup_path"]}
        elif args.command == "freeze-status":
            from . import freeze

            result = freeze.verify(store)
        elif args.command == "read-images":
            from . import image_tables

            result = [
                {k: r[k] for k in ["image", "accepted", "problems", "cost_usd"]}
                for r in image_tables.read_case(store, args.case_id)
            ]
        elif args.command == "score":
            from . import cases as case_api

            score = case_api.get(store, args.case_id, "score", {"run": args.run_id} if args.run_id else {})
            result = {k: score[k] for k in ["candidate", "coverage", "forecast_uxc", "manager", "unsupported_numbers"]}
            result["numbers"] = {k: score["numbers"][k] for k in ["expected", "matched", "rate"]}
        elif args.command == "status":
            result = store.stats()
        elif args.command == 'usage':
            from .usage import summary
            from .llm import Config

            result = summary(store, Config.environment(), run_id=args.run_id, limit=args.limit)
        elif args.command == 'resolve-unknown':
            from .usage import resolve_unknown

            result = resolve_unknown(
                store,
                args.call_id,
                {
                    'actual_usd': args.actual_usd,
                    'evidence': args.evidence,
                    'operator': args.operator,
                    'reason': args.reason,
                },
            )
        elif args.command == "team1-review":
            from . import team1

            result = team1.generate(store, args.case_id, args.run_id, args.backend)
        elif args.command == "export":
            from . import cases as case_api

            name, data, _ = case_api.export(store, args.case_id, args.run_id, args.fmt, args.mode, args.variant)
            out = args.output or Path(name)
            out.write_bytes(data.encode("utf-8") if isinstance(data, str) else data)
            result = {"path": str(out), "bytes": out.stat().st_size, "format": args.fmt}
        elif args.command == "cases":
            result = store.report_cases()
        elif args.command == "search":
            result = search(
                store, args.query, args.case_id, include_reference=args.include_reference, cutoff=args.cutoff
            )
        elif args.command == "verify-date":
            result = store.verify_date(args.source_id, args.available_at, args.reviewer, args.note)
        elif args.command == "serve":
            return serve(store, args.port, args.host)
        print(json_text(result))
    except PilotError as exc:
        print(
            json_text({"error": exc.code, "message": str(exc), "run_id": getattr(exc, "run_id", None)}), file=sys.stderr
        )
        sys.exit(1)


def backup_command(args):
    # Runs before Store(): restore needs an untouched target and backup must not write to state.
    import os
    from .backup import BackupError, run
    from .store import ROOT

    state = args.state or Path(os.environ.get("KHMP_STATE_DIR", ROOT / ".pilot"))
    try:
        result, code = run(args.command, state, args.path, getattr(args, 'target', None))
    except BackupError as exc:
        print(json_text({"error": exc.code, "message": str(exc)}), file=sys.stderr)
        sys.exit(1)
    print(json_text(result), file=sys.stderr if args.command == 'backup' and args.path == '-' else sys.stdout)
    if code:
        sys.exit(code)


def copy_backup_command(args):
    from .backup import BackupError, copy_out

    results, failed = [], False
    for path in args.files:
        try:
            results.append(copy_out(path, args.dest, args.allow_same_disk))
        except (BackupError, OSError) as exc:
            failed = True
            results.append({'source': str(path), 'error': getattr(exc, 'code', 'copy_failed'), 'message': str(exc)})
    print(json_text(results))
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
