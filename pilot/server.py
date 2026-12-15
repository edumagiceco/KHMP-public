from __future__ import annotations

import json
import os
import re
import subprocess
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import mvp, mvp_excel
from .store import PilotError, Store, json_text

UI = Path(__file__).parent / "ui"


def make_handler(
    store: Store,
    public_origins: str | None = None,
):
    independent = getattr(store, "independent", False)
    if not independent:
        from . import cases as case_api, local_llm
        from .llm import Config
        from .retrieval import search
        from .usage import summary as usage_summary, settings_update

    origins = set()
    for raw in (public_origins if public_origins is not None else os.environ.get('KHMP_PUBLIC_ORIGINS', '')).split(','):
        if not raw.strip():
            continue
        url = urllib.parse.urlsplit(raw.strip())
        if (
            url.scheme != 'http'
            or url.hostname not in {'localhost', '127.0.0.1'}
            or not url.port
            or url.path
            or url.query
            or url.fragment
            or url.username
            or url.password
        ):
            raise PilotError(
                'KHMP_PUBLIC_ORIGINS에는 http://localhost:포트 또는 http://127.0.0.1:포트만 지정하세요.',
                'invalid_public_origin',
            )
        origins.add(raw.strip())

    class Handler(BaseHTTPRequestHandler):
        server_version = "KHMPPilot/0.1"

        def log_message(self, fmt, *args):
            # Standard HTTP log: no request bodies, prompts, headers or credentials.
            print(fmt % args, flush=True)

        def guard(self, write=False):
            port = self.server.server_port
            allowed_origins = origins | {f'http://127.0.0.1:{port}', f'http://localhost:{port}'}
            allowed_hosts = {urllib.parse.urlsplit(o).netloc for o in allowed_origins}
            if self.headers.get("Host") not in allowed_hosts:
                raise PilotError("로컬 주소로 접속하세요.", "invalid_host", 403)
            if write:
                if self.headers.get("X-KHMP-Request") != "1":
                    raise PilotError("요청 출처를 확인할 수 없습니다.", "request_guard", 403)
                origin = self.headers.get("Origin")
                if origin and origin not in allowed_origins:
                    raise PilotError("다른 웹사이트의 변경 요청은 허용하지 않습니다.", "invalid_origin", 403)

        def send(self, data, content_type="application/json; charset=utf-8", status=200, extra=None):
            if isinstance(data, str):
                data = data.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
            )
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(data)

        def send_json(self, value, status=200):
            self.send(json_text(value), status=status)

        def error(self, exc):
            if isinstance(exc, PilotError):
                self.send_json(
                    {"error": exc.code, "message": str(exc), "run_id": getattr(exc, "run_id", None)}, exc.status
                )
            else:
                self.send_json(
                    {
                        "error": "internal_error",
                        "message": "요청 처리 중 오류가 발생했습니다. 로컬 실행 기록을 확인하세요.",
                    },
                    500,
                )

        def local_subscription(self):
            return (
                not independent
                and self.server.server_address[0] == "127.0.0.1"
                and self.client_address[0] == "127.0.0.1"
                and not origins
                and not any(self.headers.get(k) for k in ("Forwarded", "X-Forwarded-For", "X-Real-IP"))
            )

        def do_GET(self):
            try:
                self.guard()
                parsed = urllib.parse.urlsplit(self.path)
                path = parsed.path
                q = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
                if path in ("/field", "/field.js", "/field.css", "/earth.json"):
                    mvp.access()
                    filename, mime = {
                        "/field": ("field.html", "text/html"),
                        "/field.js": ("field.js", "text/javascript"),
                        "/field.css": ("field.css", "text/css"),
                        "/earth.json": ("earth.json", "application/json"),
                    }[path]
                    return self.send((UI / filename).read_bytes(), mime + "; charset=utf-8")
                if path in ("/api/mvp/field", "/api/mvp/field/download"):
                    from . import field

                    if path.endswith("/download"):
                        filename, content, mime = field.download(store, q)
                        return self.send(
                            content, mime, extra={"Content-Disposition": f'attachment; filename="{filename}"'}
                        )
                    return self.send_json(field.dashboard(store, q))
                if path in {"/report-demo", "/api/report-demo"}:
                    mvp.access("market")
                    if path == "/report-demo":
                        return self.send((UI / "report-demo.html").read_bytes(), "text/html; charset=utf-8")
                    from .report_demo import comparison

                    return self.send_json(comparison(store, self.local_subscription()))
                if path in {"/excel-demo", "/api/mvp/excel-demo.xlsx"}:
                    mvp.access("purchase", export=True)
                    if path.endswith(".xlsx"):
                        from .excel_demo import sample_book

                        return self.send(
                            sample_book(),
                            mvp_excel.MIME,
                            extra={"Content-Disposition": 'attachment; filename="KHMP-1223.xlsx"'},
                        )
                    return self.send((UI / "excel-demo.html").read_bytes(), "text/html; charset=utf-8")
                static = {
                    "/report-demo.js": ("report-demo.js", "text/javascript; charset=utf-8"),
                    "/report-demo.css": ("report-demo.css", "text/css; charset=utf-8"),
                    "/excel-demo.js": ("excel-demo.js", "text/javascript; charset=utf-8"),
                    "/excel-demo.css": ("excel-demo.css", "text/css; charset=utf-8"),
                    "/": ("index.html", "text/html; charset=utf-8"),
                    "/mvp.js": ("mvp.js", "text/javascript; charset=utf-8"),
                    "/mvp.css": ("mvp.css", "text/css; charset=utf-8"),
                    "/shared.js": ("shared.js", "text/javascript; charset=utf-8"),
                    "/dashboard.js": ("dashboard.js", "text/javascript; charset=utf-8"),
                    "/methods.js": ("methods.js", "text/javascript; charset=utf-8"),
                    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
                    "/style.css": ("style.css", "text/css; charset=utf-8"),
                    "/cases.js": ("cases.js", "text/javascript; charset=utf-8"),
                    "/stage2.js": ("stage2.js", "text/javascript; charset=utf-8"),
                    "/stage3.js": ("stage3.js", "text/javascript; charset=utf-8"),
                }
                if independent:
                    static["/"] = ("offline.html", "text/html; charset=utf-8")
                    if path not in {
                        "/",
                        "/shared.js",
                        "/report-demo.js",
                        "/report-demo.css",
                        "/excel-demo.js",
                        "/excel-demo.css",
                        "/dashboard.js",
                        "/methods.js",
                        "/mvp.js",
                        "/style.css",
                        "/mvp.css",
                    } and not (path == "/api/mvp" or path.startswith("/api/mvp/")):
                        raise PilotError("독립판에서 지원하지 않는 경로입니다.", "offline_only", 403)
                if path in static:
                    filename, mime = static[path]
                    return self.send((UI / filename).read_bytes(), mime)
                if match := re.fullmatch(r"/api/mvp/template/(purchase|schedule)", path):
                    mvp.access(match[1], export=True)
                    return self.send(
                        mvp_excel.workbook(match[1]),
                        mvp_excel.MIME,
                        extra={"Content-Disposition": f'attachment; filename="SYN-{match[1]}.xlsx"'},
                    )
                if path == "/api/mvp":
                    return self.send_json(
                        mvp.view(store, q.get("case", ""), allow_subscription=self.local_subscription())
                    )
                if match := re.fullmatch(r"/api/mvp/(SYN-[A-F0-9]{10})/([0-9]+)/([a-z]+)", path):
                    name, data, mime = mvp.export(store, match[1], int(match[2]), match[3])
                    return self.send(data, mime, extra={"Content-Disposition": f'attachment; filename="{name}"'})
                if independent:
                    raise PilotError("독립판 전용 기능을 선택하세요.", "offline_only", 403)
                if path == "/api/status":
                    try:
                        config = Config.environment()
                        llm = config.public()
                        budget = usage_summary(store, config, limit=1)['settings']
                        llm['budget'] = budget
                        llm['ready'] = llm['key_configured'] and budget['can_request']
                        llm['provider'] = local_llm.status(store, allow_subscription=self.local_subscription())
                    except PilotError as exc:
                        llm = {"ready": False, "message": str(exc)}
                    return self.send_json(
                        {"stats": store.stats(), "llm": llm, "scope": "train_23_valid_23", "approval": "draft_only"}
                    )
                if path == '/api/llm/provider':
                    settings = local_llm.status(
                        store, probe=q.get("probe") != "0", allow_subscription=self.local_subscription()
                    )
                    settings["report_demo"] = os.environ.get("KHMP_MVP_ROLE", "demo") in ("demo", "market")
                    return self.send_json(settings)
                if path == '/api/llm/usage':
                    return self.send_json(
                        usage_summary(
                            store,
                            Config.environment(),
                            offset=int(q.get('offset', 0)),
                            limit=int(q.get('limit', 50)),
                            run_id=q.get('run_id'),
                        )
                    )
                if path == "/api/cases":
                    return self.send_json(case_api.listing(store))
                if match := re.fullmatch(
                    r"/api/cases/([A-Z]{3}(?:-[A-Z]{3})?-[0-9A-Z]{4}(?:-DUP)?)(?:/(gold|drafts|score|inputs))?", path
                ):
                    return self.send_json(case_api.get(store, match[1], match[2], q))
                if match := re.fullmatch(
                    r"/api/cases/([A-Z]{3}(?:-[A-Z]{3})?-[0-9A-Z]{4}(?:-DUP)?)/drafts/(wr-[a-f0-9]{16})(?:/(export))?",
                    path,
                ):
                    if match[3]:
                        fmt = q.get("format", "md")
                        name, data, mime = case_api.export(
                            store, match[1], match[2], fmt, q.get("mode", "review"), q.get("variant", "")
                        )
                        return self.send(data, mime, extra={"Content-Disposition": f'attachment; filename="{name}"'})
                    return self.send_json(case_api.draft(store, match[1], match[2]))
                if match := re.fullmatch(r"/api/playbooks/(ENR|URA|CNV)", path):
                    return self.send_json(case_api.playbook_view(store, match[1], q.get("version")))
                if path == "/api/playbooks-diff":
                    from . import playbook

                    return self.send_json({"diff": playbook.diff(store, q.get("a", ""), q.get("b", ""))})
                if match := re.fullmatch(r"/api/runs/(wr-[a-f0-9]{16})/stages", path):
                    return self.send_json(case_api.stages(store, match[1]))
                if path == "/api/validation":
                    from . import evaluation, validation

                    validation.ensure(store)
                    return self.send_json(
                        {
                            "status": validation.status(store),
                            "aggregate": validation.aggregate(store),
                            "experts": evaluation.summary(store),
                        }
                    )
                if path == "/api/validation/compare":
                    from . import validation

                    return self.send_json(validation.comparison(store))
                if path == "/api/eval/cases":
                    from . import evaluation

                    return self.send_json(evaluation.cases(store))
                if match := re.fullmatch(r"/api/eval/([A-Z]{3}(?:-[A-Z]{3})?-[0-9A-Z]{4}(?:-DUP)?)", path):
                    from . import evaluation

                    return self.send_json(evaluation.open_session(store, match[1], q.get("reviewer", "")))
                if path == "/api/freeze":
                    from . import freeze

                    return self.send_json(freeze.verify(store))
                if path == "/api/tuning":
                    from . import tuning

                    return self.send_json(tuning.iterations(store))
                if path == "/api/documents":
                    return self.send_json(
                        store.rows(
                            "SELECT id,title,format,market,period,role,status,page_count,block_count,table_count,available_at,date_status FROM documents ORDER BY CASE WHEN status='ready' THEN 0 ELSE 1 END,market,period,id"
                        )
                    )
                if path == "/api/search":
                    return self.send_json(
                        search(
                            store,
                            q.get("q", ""),
                            case_id=q.get("case_id"),
                            source_id=q.get("source_id"),
                            include_reference=q.get("include_reference") == "true",
                            cutoff=q.get("cutoff"),
                            limit=int(q.get("limit", 30)),
                        )
                    )
                if match := re.fullmatch(r"/api/evidence/([A-Za-z0-9-]+)", path):
                    block = store.block(match[1])
                    block["reviews"] = store.rows(
                        "SELECT created_at,payload FROM audit_events WHERE target=? AND event='evidence_review' ORDER BY seq DESC",
                        (block["id"],),
                    )
                    return self.send_json(block)
                if match := re.fullmatch(r"/api/documents/(SRC-\d+)(?:/(file|page))?", path):
                    doc = store.document(match[1])
                    source = store.source_path(doc)
                    if match[2] == "file":
                        mime = "application/pdf" if doc["format"] == "pdf" else "application/octet-stream"
                        disposition = "inline" if doc["format"] == "pdf" else "attachment"
                        header = {
                            "Content-Disposition": disposition
                            + "; filename*=UTF-8''"
                            + urllib.parse.quote(doc["title"])
                        }
                        return self.send(source.read_bytes(), mime, extra=header)
                    if match[2] == "page":
                        number = int(q.get("number", 1))
                        if doc["format"] != "pdf" or not 1 <= number <= doc["page_count"]:
                            raise PilotError("PDF 페이지 번호를 확인하세요.", "invalid_page")
                        preview = store.state / "previews" / f"{doc['id']}-{doc['sha256'][:12]}-{number}"
                        image = preview.with_suffix(".png")
                        if not image.exists():
                            preview.parent.mkdir(parents=True, exist_ok=True)
                            try:
                                subprocess.run(
                                    [
                                        "pdftoppm",
                                        "-f",
                                        str(number),
                                        "-l",
                                        str(number),
                                        "-scale-to",
                                        "1400",
                                        "-singlefile",
                                        "-png",
                                        str(source),
                                        str(preview),
                                    ],
                                    capture_output=True,
                                    check=True,
                                    timeout=30,
                                )
                            except (OSError, subprocess.SubprocessError):
                                raise PilotError(
                                    "페이지 미리보기를 만들 수 없습니다. 원문 PDF를 열어 확인하세요.",
                                    "preview_failed",
                                    503,
                                )
                        return self.send(image.read_bytes(), "image/png")
                    kind = q.get("kind")
                    offset = max(0, int(q.get("offset", 0)))
                    condition = "source_id=?"
                    args = [doc["id"]]
                    if kind in {"paragraph", "table_candidate", "comment"}:
                        condition += " AND kind=?"
                        args.append(kind)
                    if q.get("page"):
                        condition += " AND page=?"
                        args.append(int(q["page"]))
                    blocks = store.rows(
                        "SELECT id,page,ordinal,kind,section,text,quality_flags,review_status,line_start,line_end FROM blocks WHERE "
                        + condition
                        + " ORDER BY ordinal LIMIT 50 OFFSET ?",
                        args + [offset],
                    )
                    total = store.rows("SELECT count(*) AS n FROM blocks WHERE " + condition, args)[0]["n"]
                    return self.send_json({"document": doc, "blocks": blocks, "total": total, "offset": offset})
                raise PilotError("요청한 경로가 없습니다.", "not_found", 404)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except (ValueError, TypeError):
                self.error(PilotError("입력 형식을 확인하세요."))
            except Exception as exc:
                self.error(exc)

        def do_POST(self):
            try:
                self.guard(write=True)
                if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                    raise PilotError("JSON 요청만 지원합니다.", "content_type", 415)
                length = int(self.headers.get("Content-Length", "0"))
                max_body = (
                    1_400_000
                    if self.path in {"/api/mvp/preview", "/api/mvp/reconcile", "/api/mvp/excel-demo"}
                    else 80_000
                )
                if self.path == "/api/mvp/field":
                    max_body = 28_100_000
                if not 1 <= length <= max_body:
                    raise PilotError("요청 크기를 확인하세요.", "request_size", 413)
                payload = json.loads(self.rfile.read(length))
                if not isinstance(payload, dict):
                    raise PilotError("JSON 객체가 필요합니다.")
                if self.path == "/api/mvp/field":
                    from . import field

                    return self.send_json(field.change(store, payload))
                if self.path in {"/api/report-demo/preview", "/api/report-demo/run"}:
                    if not self.local_subscription():
                        raise PilotError("구독 실행은 이 PC의 연계판에서만 사용할 수 있습니다.", "local_only", 403)
                    from .report_demo_live import request

                    return self.send_json(request(store, self.path.rsplit("/", 1)[1], payload))
                if self.path.startswith("/api/mvp/terra/") or str(payload.get("provider", "")).strip() == "terra":
                    if not self.local_subscription():
                        raise PilotError("구독 연결은 이 PC의 연계판에서만 사용할 수 있습니다.", "local_only", 403)
                    if self.path.startswith("/api/mvp/terra/"):
                        from .mvp_methods import subscription

                        return self.send_json(subscription(store, self.path.removeprefix("/api/mvp/terra/"), payload))
                if self.path in ("/api/llm/terra/status", "/api/llm/terra/login"):
                    if payload or not self.local_subscription():
                        raise PilotError("작성기 구독 인증은 이 PC에서만 사용할 수 있습니다.", "local_only", 403)
                    from . import terra

                    state = terra.writer_status(store)
                    if self.path.endswith("/login") and state == "ChatGPT 로그인 필요":
                        return self.send_json(terra.start_login())
                    return self.send_json({"status": state})
                if self.path == "/api/mvp/excel-demo":
                    from .excel_demo import compare

                    result = compare(payload)
                    if self.local_subscription() and mvp.access() == "demo":
                        caps = mvp.mvp_methods.capabilities(store, "demo")
                        if caps["external"] == "terra":
                            result["terra"] = caps["terra"]
                    return self.send_json(result)
                if self.path == "/api/mvp/reconcile":
                    mvp.access("purchase", export=True)
                    if payload.get("kind") != "purchase":
                        raise PilotError("구매대조 자료를 지정하세요.")
                    preview = mvp.spreadsheet_preview(payload)
                    return self.send(
                        mvp_excel.comparison_book(preview),
                        mvp_excel.MIME,
                        extra={"Content-Disposition": 'attachment; filename="python-review.xlsx"'},
                    )
                if self.path == "/api/mvp/question-review":
                    from .mvp_dashboard import review

                    return self.send_json(review(store, payload))
                if self.path in {"/api/mvp/assist", "/api/mvp/external-preview"}:
                    from .mvp_methods import assist

                    return self.send_json(assist(store, payload, preview=self.path.endswith("/external-preview")))
                if independent and self.path not in {"/api/mvp/preview", "/api/mvp"}:
                    raise PilotError("독립판에서 지원하지 않는 요청입니다.", "offline_only", 403)
                if match := re.fullmatch(
                    r"/api/cases/([A-Z]{3}(?:-[A-Z]{3})?-[0-9A-Z]{4}(?:-DUP)?)/drafts/(wr-[a-f0-9]{16})/decision",
                    self.path,
                ):
                    return self.send_json(case_api.decide(store, match[1], match[2], payload))
                if self.path == "/api/mvp/preview":
                    return self.send_json(mvp.spreadsheet_preview(payload))
                if self.path == "/api/mvp":
                    return self.send_json(mvp.update(store, payload, allow_subscription=self.local_subscription()))
                if match := re.fullmatch(r"/api/cases/(URA-[0-9]{2}Q[1-4])/drafts/(wr-[a-f0-9]{16})/group1", self.path):
                    import sys
                    from . import team1

                    if payload:
                        raise PilotError("추가 옵션을 받지 않습니다.")
                    backend = "apple" if sys.platform == "darwin" else "local"
                    review = team1.generate(store, match[1], match[2], backend)
                    return self.send_json({"case_id": review["case_id"], "records": len(review["records"])})
                if match := re.fullmatch(r"/api/cases/([A-Z]{3}(?:-[A-Z]{3})?-[0-9A-Z]{4}(?:-DUP)?)/write", self.path):
                    if not set(payload) <= {"provider"}:
                        raise PilotError("허용되지 않은 작성 옵션입니다.")
                    if store.report_case(match[1])["split"] == "VALID":
                        raise PilotError("검증 사례는 고정 기준으로만 작성할 수 있습니다.", "valid_write_locked", 403)
                    provider = payload.get("provider")
                    if provider is None:
                        provider = local_llm.active(store)
                    if provider == "terra":
                        if not self.local_subscription():
                            raise PilotError("구독 작성은 이 PC에서만 실행할 수 있습니다.", "local_only", 403)
                        from . import terra

                        state = terra.writer_status(store)
                        if state != "ChatGPT 인증됨":
                            raise PilotError("보고서 작성 중지 · " + state, "terra_unavailable", 409)
                    return self.send_json(case_api.write(store, match[1], provider), 202)
                if match := re.fullmatch(r"/api/playbooks/(ENR|URA|CNV)", self.path):
                    from . import playbook

                    if not set(payload) <= {"markdown", "editor", "note"}:
                        raise PilotError("허용되지 않은 지침서 항목입니다.")
                    book = playbook.edit(
                        store,
                        playbook.MARKETS[match[1]],
                        payload.get("markdown"),
                        payload.get("editor"),
                        payload.get("note"),
                    )
                    return self.send_json({"id": book["record"]["id"], "version": book["version"]}, 201)
                if match := re.fullmatch(r"/api/eval/([A-Z]{3}(?:-[A-Z]{3})?-[0-9A-Z]{4}(?:-DUP)?)", self.path):
                    from . import evaluation

                    if not set(payload) <= {"session_id", "ratings", "comment"}:
                        raise PilotError("허용되지 않은 평가 항목입니다.")
                    return self.send_json(evaluation.save(store, match[1], payload), 201)
                if self.path == '/api/llm/provider':
                    return self.send_json(local_llm.select(store, payload))
                if self.path == '/api/llm/settings':
                    return self.send_json(settings_update(store, Config.environment(), payload))
                if match := re.fullmatch(r"/api/evidence/([A-Za-z0-9-]+)/review", self.path):
                    return self.send_json(
                        store.review_block(
                            match[1], payload.get("verdict", ""), payload.get("reviewer", ""), payload.get("note", "")
                        )
                    )
                if match := re.fullmatch(r"/api/documents/(SRC-\d+)/availability", self.path):
                    return self.send_json(
                        store.verify_date(
                            match[1],
                            payload.get("available_at", ""),
                            payload.get("reviewer", ""),
                            payload.get("note", ""),
                        )
                    )
                raise PilotError("요청한 경로가 없습니다.", "not_found", 404)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except (ValueError, TypeError):
                self.error(PilotError("입력 형식을 확인하세요."))
            except Exception as exc:
                self.error(exc)

    return Handler


class PilotHTTPServer(ThreadingHTTPServer):
    """ThreadingHTTPServer with a listen backlog that fits a browser page load.

    The stdlib default backlog is 5. A page load opens many connections at once (index, six
    scripts, several API calls); when the accept loop falls behind, the kernel queue overflows and
    the browser sees "Failed to fetch" / ERR_CONNECTION_RESET. Found as intermittent UI test
    failures under load (2026-11-14): 40 simultaneous connections lost 35 with 5, none with 128.
    """

    request_queue_size = 128


def serve(store: Store, port=8765, host='127.0.0.1'):
    from .writer import recover

    recover(store)  # a run left 'running' by a previous process would lock its case forever
    server = PilotHTTPServer((host, port), make_handler(store))
    print(f"KHMP listener: {host}:{server.server_port}", flush=True)
    print("학습 37 / 검증 9 · 모든 보고서는 검토 전 초안 / Ctrl+C로 종료", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
