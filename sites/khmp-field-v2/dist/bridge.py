"""Browser entry points for the packaged KHMP independent edition."""
import base64
import json
import re
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl

from pilot import excel_demo, field, mvp, mvp_excel, report_demo
from pilot.offline import OfflineWorkspace
from pilot.store import PilotError

store = OfflineWorkspace(Path("/work"))

def attachment(filename, content, mime):
    return {"name": filename, "content": base64.b64encode(content).decode(), "mime": mime}

def dispatch(url, data):
    address = urlsplit(url)
    path = address.path
    query = dict(parse_qsl(address.query))
    if data is None:
        if path == "/api/mvp/field":
            return field.dashboard(store,query)
        if path == "/api/mvp/field/download":
            return attachment(*field.download(store,query))
        if path == "/api/mvp":
            return mvp.view(store,query.get("case",""),allow_subscription=False)
        if path == "/api/report-demo":
            return report_demo.comparison(store,False)
        if path == "/api/mvp/excel-demo.xlsx":
            return attachment("KHMP-1223.xlsx",excel_demo.sample_book(),mvp_excel.MIME)
        match = re.fullmatch(r"/api/mvp/template/(purchase|schedule)",path)
        if match:
            return attachment("SYN-"+match[1]+".xlsx",mvp_excel.workbook(match[1]),mvp_excel.MIME)
        match = re.fullmatch(r"/api/mvp/(SYN-[A-F0-9]{10})/([0-9]+)/([a-z]+)",path)
        if match:
            return attachment(*mvp.export(store,match[1],int(match[2]),match[3]))
    else:
        if path == "/api/mvp/field":
            return field.change(store,data)
        if path == "/api/mvp":
            return mvp.update(store,data,allow_subscription=False)
        if path == "/api/mvp/preview":
            return mvp.spreadsheet_preview(data)
        if path == "/api/mvp/reconcile":
            preview=mvp.spreadsheet_preview(data)
            return attachment("python-review.xlsx",mvp_excel.comparison_book(preview),mvp_excel.MIME)
        if path == "/api/mvp/excel-demo":
            return excel_demo.compare(data)
        if path == "/api/mvp/assist" and data.get("provider")=="sample":
            return mvp.mvp_methods.assist(store,data)
    raise PilotError("웹 체험판에서 사용할 수 없는 작업입니다.", "offline_only", 403)

def handle(url, raw):
    try:
        result = dispatch(url,json.loads(raw) if raw else None)
        return json.dumps({"status":200, "result":result},ensure_ascii=False)
    except PilotError as exc:
        return json.dumps({"status":exc.status, "result":{"error":exc.code, "message":str(exc)}},ensure_ascii=False)
