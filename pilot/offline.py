"""Run the isolated, loopback-only Python edition or reconcile a workbook without a server."""

from __future__ import annotations

import argparse
import base64
from dataclasses import dataclass
from pathlib import Path

from . import mvp, mvp_excel
from .store import ROOT, PilotError, json_text


@dataclass(frozen=True)
class OfflineWorkspace:
    state: Path
    independent = True

    def __post_init__(self):
        if self.state.resolve().is_relative_to(ROOT / "data"):
            raise PilotError("원본 자료 폴더 밖에 작업 경로를 지정하세요.")
        self.state.mkdir(mode=0o700, parents=True, exist_ok=True)


def reconcile(content: bytes) -> tuple[dict, bytes]:
    """Read one purchase sheet, compare it locally and return a summary plus an XLSX."""
    if len(content) > 1024 * 1024:
        raise PilotError("1 MB 이하의 엑셀 파일을 선택하세요.")
    preview = mvp.spreadsheet_preview({"kind": "purchase", "xlsx": base64.b64encode(content).decode()})
    return preview["summary"], mvp_excel.comparison_book(preview)


def main():
    parser = argparse.ArgumentParser(description="연료실 Python 독립판 · LLM 호출 없음")
    sub = parser.add_subparsers(dest="command", required=True)
    serve = sub.add_parser("serve", help="로컬 업무 화면 실행")
    serve.add_argument("--port", type=int, default=8787)
    serve.add_argument("--open", action="store_true", help="시작하면 업무 현황을 브라우저에 표시합니다.")
    serve.add_argument("--state", type=Path, default=ROOT / ".pilot" / "offline")
    sample = sub.add_parser("template", help="합성 구매대조 양식 생성")
    sample.add_argument("output", type=Path)
    check = sub.add_parser("check", help="구매 엑셀 대조표와 차이 목록 작성")
    check.add_argument("input", type=Path)
    check.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "serve":
            from .server import PilotHTTPServer, make_handler

            store = OfflineWorkspace(args.state)
            with PilotHTTPServer(("127.0.0.1", args.port), make_handler(store, public_origins="")) as server:
                print(f"Python 독립판 http://127.0.0.1:{server.server_port}/", flush=True)
                if args.open:
                    import webbrowser

                    webbrowser.open(f"http://127.0.0.1:{server.server_port}/field")
                server.serve_forever()
            return
        mvp.access("purchase", export=True)
        if args.command == "check":
            with args.input.open("rb") as src:
                summary, content = reconcile(src.read(1024 * 1024 + 1))
        else:
            summary = {}
            content = mvp_excel.workbook("purchase")
        with args.output.open("xb") as f:
            f.write(content)
        print(json_text({"output": str(args.output), **summary}))
    except KeyboardInterrupt:
        return
    except (PilotError, OSError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
