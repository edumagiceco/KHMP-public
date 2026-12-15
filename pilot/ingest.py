from __future__ import annotations

import json
import os
import importlib.metadata
import re
import shutil
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

from . import __version__
from .store import PilotError, Store, digest, json_text, normalize, now, write_json

NS = {"x": "http://www.w3.org/1999/xhtml"}
BULLET = re.compile(r"^\s*[•□○◦⚪▪☞⇒*-]\s*")
HEADING = re.compile(r"^\s*\d+[.)]\s*(?![\d\s])\S")
PDF_HEADING = re.compile(
    r"^(?:Market Trends and Latest Developments|Price and Contracting Review|Supply and Demand Overview|Market Outlook and Price Forecast|Price Indicator Technical Analysis|Essay:.*)$",
    re.I,
)


def layout_flags(raw: str) -> list[str]:
    text = prose(raw)
    lines = raw.splitlines()
    numeric_lines = sum(bool(re.fullmatch(r"[\s\d$%,.()−+/-]+", s)) for s in lines)
    chart_years = bool(re.search(r"(?:\b\d{2}\s+){5,}\d{2}\b", text))
    chart_legend = 'Spot Price' in text and 'Term Price' in text and 'LT-SNIV' in text
    return (
        ["layout_review"]
        if numeric_lines >= 2 or chart_years or chart_legend or re.search(r"Figure\s+[A-Z]?[-\d]", text)
        else []
    )


def prose(raw: str) -> str:
    value = normalize(raw)
    value = re.sub(r"([A-Za-z])-\s*\n\s*([a-z])", r"\1\2", value)
    return re.sub(r"\s+", " ", value).strip()


def call(argv: list[str], timeout=120) -> str:
    try:
        result = subprocess.run(argv, capture_output=True, text=True, timeout=timeout, check=True)
        return result.stdout
    except FileNotFoundError:
        raise PilotError(f"필요한 로컬 도구가 없습니다: {argv[0]}", "extractor_missing", 503)
    except subprocess.TimeoutExpired:
        raise PilotError("문서 추출 제한시간을 초과했습니다.", "extraction_timeout", 503)
    except subprocess.CalledProcessError as exc:
        # Do not expose arbitrary stderr (may contain document text).
        raise PilotError(f"문서 추출 실패 (exit {exc.returncode}).", "extraction_failed", 422)


def hwp_chunks(text: str) -> list[dict]:
    lines = normalize(text).splitlines()
    blocks, section, buffer, start, kind = [], "문서 개요", [], 1, "paragraph"

    def flush(end):
        nonlocal buffer
        if not buffer:
            return
        raw = "\n".join(buffer)
        blocks.append(
            {
                "page": None,
                "line_start": start,
                "line_end": end,
                "kind": kind,
                "section": section,
                "raw_text": raw,
                "text": prose(raw),
                "bbox": None,
                "quality_flags": ["table_unverified"] if kind == "table_candidate" else layout_flags(raw),
                "table_json": {
                    "rows": [[c.strip() for c in row.split("|")] for row in buffer],
                    "structure": "pipe_rows",
                    "verified": False,
                }
                if kind == "table_candidate"
                else None,
            }
        )
        buffer = []

    in_comments = False
    for index, line in enumerate(lines, 1):
        clean = line.strip()
        if clean.startswith("### Comments"):
            flush(index - 1)
            in_comments = True
            section = "검토 메모 (확정 판단 아님)"
            continue
        new_kind = "comment" if in_comments else "table_candidate" if "|" in line else "paragraph"
        is_heading = bool(HEADING.match(clean)) and len(clean) < 100
        if not clean:
            flush(index - 1)
            continue
        if is_heading:
            flush(index - 1)
            section = clean
            continue
        if buffer and (new_kind != kind or (new_kind != "table_candidate" and BULLET.match(line))):
            flush(index - 1)
        if not buffer:
            start, kind = index, new_kind
        buffer.append(line)
    flush(len(lines))
    return blocks


def pdf_chunks(path: Path) -> tuple[list[dict], list[dict], str]:
    executable = shutil.which("pdftotext")
    if not executable:
        raise PilotError("PDF 위치 추출에 pdftotext가 필요합니다. Poppler를 설치하세요.", "extractor_missing", 503)
    version = subprocess.run([executable, "-v"], capture_output=True, text=True).stderr.splitlines()[0]
    xml = call([executable, "-bbox-layout", "-enc", "UTF-8", str(path), "-"])
    layout = call([executable, "-layout", "-enc", "UTF-8", str(path), "-"]).split("\f")
    try:
        pages = ET.fromstring(xml).findall(".//x:page", NS)
    except ET.ParseError:
        raise PilotError("PDF 위치 정보를 읽을 수 없습니다.", "pdf_layout_invalid", 422)
    chunks, raw_pages = [], []
    for page_number, page in enumerate(pages, 1):
        width, height = float(page.attrib["width"]), float(page.attrib["height"])
        raw_page = layout[page_number - 1] if page_number <= len(layout) else ""
        raw_pages.append({"page": page_number, "width": width, "height": height, "text": raw_page})
        lines = [x.strip() for x in raw_page.splitlines() if x.strip()]
        printed_match = re.search(r"(?:^|\s)([ivxlcdm]+|\d+)\s*$", lines[-1]) if lines else None
        printed_page = printed_match.group(1) if printed_match else None
        section = "본문"
        page_blocks = sorted(
            page.findall(".//x:block", NS), key=lambda e: (float(e.attrib["yMin"]), float(e.attrib["xMin"]))
        )
        for block in page_blocks:
            raw_lines = [
                " ".join(w.text or "" for w in line.findall("x:word", NS)) for line in block.findall("x:line", NS)
            ]
            raw = "\n".join(raw_lines)
            text = prose(raw)
            if not text:
                continue
            box = [float(block.attrib[k]) for k in ["xMin", "yMin", "xMax", "yMax"]]
            flags = []
            if box[1] < 54 or box[3] > height - 30:
                flags.append("header_footer")
            flags.extend(layout_flags(raw))
            if len(text) < 65:
                flags.append("short_fragment")
                if len(text) > 15 and not flags[:1] == ["header_footer"]:
                    section = text
            if re.search(r"Table of Contents|\.{5,}|NOTICE|proprietary rights|copyright law", text, re.I):
                flags.append("non_analysis")
            # Poppler may put a heading and several bullets in one bounding box.
            # Keep that box as the locator, but split at real bullet starts, never at numeric values.
            pieces = []
            current = []
            for line in raw_lines:
                if (BULLET.match(line) or PDF_HEADING.match(line.strip())) and current:
                    pieces.append("\n".join(current))
                    current = []
                current.append(line)
            if current:
                pieces.append("\n".join(current))
            for piece in pieces:
                cleaned = prose(piece)
                if PDF_HEADING.match(cleaned):
                    section = cleaned
                piece_flags = list(flags)
                if cleaned[:1].islower():
                    piece_flags.append("sentence_fragment")
                if len(cleaned) < 65 and "short_fragment" not in piece_flags:
                    piece_flags.append("short_fragment")
                chunks.append(
                    {
                        "page": page_number,
                        "line_start": None,
                        "line_end": None,
                        "kind": "paragraph",
                        "section": section,
                        "raw_text": piece,
                        "text": cleaned,
                        "bbox": {"box": box, "page_size": [width, height], "printed_page": printed_page},
                        "quality_flags": piece_flags,
                        "table_json": None,
                    }
                )
        # Preserve table pages in layout form; do NOT infer verified cells from PDF whitespace.
        if re.search(r"\bTable\s+(?:[A-Z]-)?\d+[.:]", raw_page) and len(re.findall(r"\d", raw_page)) > 80:
            chunks.append(
                {
                    "page": page_number,
                    "line_start": None,
                    "line_end": None,
                    "kind": "table_candidate",
                    "section": "원문 표 포함 페이지",
                    "raw_text": raw_page,
                    "text": prose(raw_page),
                    "bbox": {"box": [0, 0, width, height], "page_size": [width, height], "printed_page": printed_page},
                    "quality_flags": ["table_unverified", "page_layout"],
                    "table_json": {"structure": "page_layout", "verified": False, "cells": None},
                }
            )
    return chunks, raw_pages, f"{version}; bbox-layout; pipeline={__version__}"


def ingest_document(store: Store, source_id: str, force=False, eval_case: str | None = None) -> dict:
    doc = store.document(source_id, eval_case=eval_case)
    path = store.source_path(doc)
    if doc["status"] == "ready" and not force:
        from .hwp_linux import HWP_HTML_VERSION

        hwp_backend = os.environ.get('KHMP_HWP_BACKEND', 'auto')
        use_pyhwp = hwp_backend == 'pyhwp' or (hwp_backend == 'auto' and not shutil.which('ieumoffice'))
        changed_hwp = doc['format'] == 'hwp' and (
            (use_pyhwp and HWP_HTML_VERSION not in (doc['extractor'] or ''))
            or (not use_pyhwp and not (doc['extractor'] or '').startswith('ieumoffice'))
        )
        if not changed_hwp:
            return {"source_id": source_id, "status": "cached", "blocks": doc["block_count"]}
    try:
        if doc["format"] == "pdf":
            chunks, raw_pages, extractor = pdf_chunks(path)
        elif doc["format"] == "hwp":
            backend = os.environ.get('KHMP_HWP_BACKEND', 'auto')
            if backend not in {'auto', 'ieumoffice', 'pyhwp'}:
                raise PilotError('지원하지 않는 HWP 추출기 설정입니다.', 'invalid_hwp_backend')
            if backend == 'ieumoffice' or (backend == 'auto' and shutil.which('ieumoffice')):
                tool = shutil.which('ieumoffice') or 'ieumoffice'
                version = call([tool, '--version']).strip()
                result = json.loads(call([tool, 'hwp', 'read', str(path), '--full', '--json']))
                if result.get('status') != 'ok' or not isinstance(result.get('detail', {}).get('text'), str):
                    raise PilotError('HWP 전체 본문 추출에 실패했습니다.', 'hwp_read_failed', 422)
                text = result['detail']['text']
                chunks, raw_pages = hwp_chunks(text), [{'page': None, 'text': text}]
                extractor = f'{version}; hwp read --full; pipeline={__version__}'
            else:
                from .hwp_linux import extract_html, HWP_HTML_VERSION

                markup = call(['hwp5html', '--html', str(path)])
                text, tables = extract_html(markup)
                chunks = hwp_chunks(text)
                for table in tables:
                    raw = '\n'.join(' | '.join(row) for row in table['rows'])
                    chunks.append(
                        {
                            'page': None,
                            'line_start': None,
                            'line_end': None,
                            'kind': 'table_candidate',
                            'section': f"HWP 표 {table['table_index']} (미검수)",
                            'raw_text': raw,
                            'text': prose(raw),
                            'bbox': None,
                            'quality_flags': ['table_unverified', 'html_conversion'],
                            'table_json': table,
                        }
                    )
                raw_pages = [{'page': None, 'text': text, 'conversion_html': markup}]
                extractor = f"pyhwp {importlib.metadata.version('pyhwp')}; {HWP_HTML_VERSION}; pipeline={__version__}"
        else:
            raise PilotError("지원하지 않는 파일 형식입니다.", "unsupported_format")
        if not chunks:
            raise PilotError("추출 가능한 본문이 없습니다. 스캔/OCR 검토가 필요합니다.", "no_text", 422)
        store.source_path(doc)  # detect concurrent source changes during extraction
        for index, block in enumerate(chunks, 1):
            block["ordinal"] = index
            block["text_hash"] = digest(block["text"])
            block["id"] = (
                source_id + "-" + digest(f"{doc['sha256']}|{extractor}|{block['page']}|{index}|{block['text']}")[:16]
            )
        text_hash = digest("\n".join(b["text"] for b in chunks))
        warnings = [
            "자동 추출문입니다. 표·단위·각주는 원문 검수가 필요합니다.",
            "이용가능일은 파일명으로 확정하지 않았습니다.",
        ]
        if extractor.startswith('pyhwp'):
            warnings.append('Linux pyhwp HTML 변환입니다. 표 병합·배치·메모의 보존 차이는 원문 검수가 필요합니다.')
        if doc["format"] == "pdf":
            blank_pages = [p["page"] for p in raw_pages if len(p["text"].strip()) < 30]
            if blank_pages:
                warnings.append(f"본문이 거의 없는 페이지: {blank_pages}")
        snapshot = {
            "source_id": source_id,
            "source_sha256": doc["sha256"],
            "extractor": extractor,
            "extracted_at": now(),
            "text_hash": text_hash,
            "pages": raw_pages,
            "blocks": chunks,
            "warnings": warnings,
        }
        write_json(store.state / "extracted" / f"{source_id}.json", snapshot)
        invalidated = []
        if doc["status"] == "ready" and (doc["extractor"] != extractor or doc["text_hash"] != text_hash):
            for run in store.rows("SELECT id FROM runs WHERE status='draft'"):
                inputs = store.state / "runs" / run["id"] / "inputs.json"
                if inputs.exists() and source_id in {
                    d["id"] for d in json.loads(inputs.read_text())["context"]["documents"]
                }:
                    invalidated.append(run["id"])
        with store.connect() as conn:
            previous_reviews = {
                row["id"]: row["review_status"]
                for row in conn.execute("SELECT id,review_status FROM blocks WHERE source_id=?", (source_id,))
            }
            conn.execute("DELETE FROM block_search WHERE source_id=?", (source_id,))
            conn.execute("DELETE FROM blocks WHERE source_id=?", (source_id,))
            for b in chunks:
                conn.execute(
                    """INSERT INTO blocks(id,source_id,page,ordinal,line_start,line_end,kind,section,text,raw_text,text_hash,bbox,quality_flags,table_json)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (
                        b["id"],
                        source_id,
                        b["page"],
                        b["ordinal"],
                        b["line_start"],
                        b["line_end"],
                        b["kind"],
                        b["section"],
                        b["text"],
                        b["raw_text"],
                        b["text_hash"],
                        json_text(b["bbox"]) if b["bbox"] else None,
                        json_text(b["quality_flags"]),
                        json_text(b["table_json"]) if b["table_json"] else None,
                    ),
                )
                conn.execute(
                    "INSERT INTO block_search(block_id,source_id,text) VALUES(?,?,?)", (b["id"], source_id, b["text"])
                )
                if b["id"] in previous_reviews:
                    conn.execute("UPDATE blocks SET review_status=? WHERE id=?", (previous_reviews[b["id"]], b["id"]))
            table_count = sum(b["kind"] == "table_candidate" for b in chunks)
            conn.execute(
                """UPDATE documents SET status='ready',extractor=?,extracted_at=?,text_hash=?,block_count=?,table_count=?,warnings=? WHERE id=?""",
                (
                    extractor,
                    snapshot["extracted_at"],
                    text_hash,
                    len(chunks),
                    table_count,
                    json_text(warnings),
                    source_id,
                ),
            )
            store.event(
                "document_extracted",
                source_id,
                {"blocks": len(chunks), "tables": table_count, "extractor": extractor, "source_sha256": doc["sha256"]},
                conn,
            )
            for run_id in invalidated:
                conn.execute("UPDATE runs SET status='stale' WHERE id=?", (run_id,))
                store.event(
                    "report_invalidated", run_id, {"reason": "extraction_version_changed", "source_id": source_id}, conn
                )
        return {"source_id": source_id, "status": "ready", "blocks": len(chunks), "tables": table_count}
    except Exception as exc:
        with store.connect() as conn:
            conn.execute("UPDATE documents SET status='failed' WHERE id=?", (source_id,))
            store.event("extraction_failed", source_id, {"code": getattr(exc, "code", "extraction_failed")}, conn)
        if isinstance(exc, PilotError):
            raise
        raise PilotError("추출 결과 형식 오류입니다. 로컬 추출 도구를 확인하세요.", "extraction_failed", 422) from exc


def ingest_cases(store: Store, scope="train", force=False, progress=None, case_ids=None) -> dict:
    """Extract what the 46-case split needs.

    train: every training report (including duplicate, summary and combined reference files) with its
    input and previous-issue bulletins. valid: only the input and previous-issue bulletins of validation
    cases. A validation report is never extracted here; store.document() refuses valid_reference anyway.
    """
    if scope not in {"train", "valid", "new"}:
        raise PilotError("정제 범위는 train, valid, new입니다.", "invalid_scope")
    if scope == "new":  # 신규 작성 시연(2025~2026 정보지): 해당 호·직전 호 PDF만
        cases = store.rows("SELECT * FROM new_cases ORDER BY id")
    else:
        cases = [c for c in store.report_cases() if c["split"] == scope.upper()]
    if case_ids:
        cases = [c for c in cases if c["id"] in set(case_ids)]
    wanted = []
    for case in cases:
        for key in (["hwp_id"] if scope == "train" else []) + ["pdf_id", "prev_pdf_id"]:
            if case[key] and case[key] not in wanted:
                wanted.append(case[key])
    results = []
    for source_id in wanted:
        try:
            result = ingest_document(store, source_id, force)
        except PilotError as exc:
            result = {"source_id": source_id, "status": "failed", "error": str(exc), "code": exc.code}
        results.append(result)
        if progress:
            progress(result)
    summary = {
        "scope": scope,
        "documents": len(results),
        "successful": sum(r["status"] in {"ready", "cached"} for r in results),
        "failed": sum(r["status"] == "failed" for r in results),
        "results": results,
    }
    write_json(store.state / f"ingest-{scope}-summary.json", summary)
    return summary


def ingest_development(store: Store, force=False, progress=None) -> dict:
    """Training-side extraction (the former development set is now the 23 training cases)."""
    summary = ingest_cases(store, "train", force, progress)
    write_json(store.state / "ingest-summary.json", summary)
    return summary
