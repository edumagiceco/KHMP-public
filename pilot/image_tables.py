"""정광 전망표 그림 자동 입력 (2026-11-15 사용자 결정: 자동 입력).

학습 쪽 사람 보고서 안의 비트맵 표를 모델이 판독하고, 코드가 점검한 뒤 정답 구조화에 넣는다.
- 판독 결과는 그림 해시와 함께 `.pilot/image_tables/`에 저장하고 비용은 원장에 남긴다.
- 코드 점검: 표인지, 연도 머리칸이 1씩 늘어나는지, 행마다 값 개수 = 연도 수, 값이 숫자인지.
- 구조화에는 origin='image_auto'로 표시한다. 사람이 원문과 대조하기 전까지는 '자동 입력(검수 전)'이다.
검증 쪽 보고서는 열지 않는다(Store.scoring_reference가 거절).
"""

from __future__ import annotations

import json
import re

from . import hwp_images
from .modelcall import request_json
from .store import PilotError, Store, digest, json_text, now, write_json

READER_VERSION = 'image-table-read-1'
MAX_IMAGE_BYTES = 250_000
SYSTEM = """당신은 한국어 보고서에 그림으로 붙은 표를 그대로 옮겨 적는 판독기다.
보이는 글자와 숫자만 옮긴다. 추측·계산·반올림·보정을 하지 않는다. 읽을 수 없는 칸은 빈 문자열로 둔다.
표가 아니라 그래프·사진이면 is_table을 false로 한다."""
SCHEMA = {
    'type': 'object',
    'properties': {
        'is_table': {'type': 'boolean'},
        'header': {'type': 'array', 'items': {'type': 'string'}},
        'rows': {'type': 'array', 'items': {'type': 'array', 'items': {'type': 'string'}}},
        'note': {'type': 'string'},
    },
    'required': ['is_table', 'header', 'rows', 'note'],
    'additionalProperties': False,
}
NUMERIC = re.compile(r'^[+\-−]?\$?\d[\d,]*(?:\.\d+)?%?$')


def check(result: dict) -> list[str]:
    """Code checks on a transcription. Empty list = accepted."""
    if not result['is_table']:
        return []
    problems = []
    header = [h.strip() for h in result['header']]
    years = [h for h in header if re.fullmatch(r"[’']?(\d{2}|(?:19|20)\d{2})", h)]
    if len(years) < 4:
        problems.append('연도 머리칸이 4개 미만')
    else:
        nums = [int(y.strip("’'")[-2:]) for y in years]
        if any(b - a != 1 for a, b in zip(nums, nums[1:])):
            problems.append('연도 머리칸이 1씩 늘지 않음')
    for row in result['rows']:
        if len(row) != len(header):
            problems.append(f'칸 수 불일치: {row[:1]} {len(row)}≠{len(header)}')
            continue
        for h, cell in zip(header, row):
            if h in years and cell and not NUMERIC.match(cell.strip()):
                problems.append(f'숫자가 아닌 값: {row[0]} {h}={cell}')
    return problems


def read_case(store: Store, case_id: str, provider: str = 'anthropic', transport=None) -> list[dict]:
    """Read every bitmap of one training report. Cached by image hash and reader version."""
    case = store.report_case(case_id)
    doc = store.scoring_reference(case_id)  # refuses validation cases
    path = store.source_path(doc)
    out = []
    for name, png in hwp_images.images_as_png(path):
        image_hash = digest(png)
        target = store.state / 'image_tables' / f"{case_id}-{name.split('/')[-1]}.json"
        if target.exists():
            cached = json.loads(target.read_text(encoding='utf-8'))
            if cached['image_sha256'] == image_hash and cached['reader_version'] == READER_VERSION:
                out.append(cached)
                continue
        if len(png) > MAX_IMAGE_BYTES:
            # 3단계: 23년 보고서의 큰 그림(사진·도표)이 요청 크기 제한을 넘었다. 판독하지 않고 기록만 남긴다.
            record = {'case_id': case_id, 'source_id': doc['id'], 'image': name, 'image_sha256': image_hash,
                      'reader_version': READER_VERSION, 'read_at': now(), 'result': {'is_table': False, 'header': [], 'rows': [], 'note': ''},
                      'problems': [f'too_large: {len(png)} bytes, not read'], 'accepted': False, 'human_checked': False,
                      'cost_usd': 0, 'request_id': None}  # fmt: skip
            write_json(target, record)
            out.append(record)
            continue
        result, meta, _ = request_json(
            store, f'img-{case_id}', 'gold_image_read', SYSTEM,
            [{'image_png': png}, {'text': f'{case["market"]} {case["period"]} 시장분석 보고서의 그림 {name}. 표면 머리칸(header)과 행(rows)을 그대로 옮긴다. 각 행의 첫 칸은 행 이름이다.'}],
            SCHEMA, provider=provider, transport=transport, max_tokens=3000,
        )  # fmt: skip
        problems = check(result)
        record = {
            'case_id': case_id, 'source_id': doc['id'], 'image': name, 'image_sha256': image_hash,
            'reader_version': READER_VERSION, 'read_at': now(), 'result': result, 'problems': problems,
            'accepted': result['is_table'] and not problems, 'human_checked': False,
            'cost_usd': meta.get('cost_usd'), 'request_id': meta.get('request_id'),
        }  # fmt: skip
        write_json(target, record)
        store.event(
            'image_table_read',
            f'{case_id}:{name}',
            {k: record[k] for k in ['image_sha256', 'accepted', 'problems', 'cost_usd']},
        )
        out.append(record)
    return out


def tables_for(store: Store, case_id: str) -> dict[str, dict]:
    """Accepted transcriptions of a case, by image name (BinData/BIN0001.bmp -> record)."""
    folder = store.state / 'image_tables'
    records = {}
    for path in folder.glob(f'{case_id}-*.json') if folder.exists() else []:
        record = json.loads(path.read_text(encoding='utf-8'))
        if record.get('accepted'):
            records[record['image'].split('/')[-1]] = record
    return records


def summary(store: Store) -> list[dict]:
    folder = store.state / 'image_tables'
    return (
        [
            {k: r[k] for k in ['case_id', 'image', 'accepted', 'problems', 'human_checked', 'cost_usd']}
            | {'rows': len(r['result']['rows'])}
            for r in (json.loads(p.read_text(encoding='utf-8')) for p in sorted(folder.glob('*.json')))
        ]
        if folder.exists()
        else []
    )


def dumps(value) -> str:
    return json_text(value)


__all__ = ['read_case', 'tables_for', 'check', 'summary', 'PilotError']
