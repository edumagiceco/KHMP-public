"""1단계 실자료 점검. 모델을 호출하지 않으며 검증 쪽 사람 보고서는 열지 않는다.

    .venv/bin/python scripts/smoke_real_data.py

선행: python -m pilot setup (또는 inventory + ingest-cases --scope train/valid). Docker 밖에서는
KHMP_HWP_BACKEND=pyhwp로 정제해야 컨테이너와 같은 추출 경로가 된다.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pilot import gold, scoring, tables  # noqa: E402
from pilot.store import Store, write_json  # noqa: E402

store = Store()
inventory = store.inventory()
cases = store.report_cases()
reports = [c for c in cases if c['kind'] == 'report']
split = {s: sum(c['split'] == s for c in reports) for s in ['TRAIN', 'VALID']}
# 검증 보고서는 열람 기록(주 조건 검증 작성 완료 뒤) 이후에만 정제될 수 있다.
opened = store.validation_opened()
early = store.rows(
    "SELECT count(*) AS n FROM documents WHERE role='valid_reference' AND extracted_at IS NOT NULL"
    + (" AND extracted_at < ?" if opened else ""),
    (opened['opened_at'][:19] + '+00:00',) if opened else (),
)[0]['n']
leaked = early
extractors = store.rows("SELECT id,extractor FROM documents WHERE role='train_reference'")
not_pyhwp = [r['id'] for r in extractors if not (r['extractor'] or '').startswith('pyhwp')]
assert not not_pyhwp, f'학습 HWP가 컨테이너와 다른 추출기로 정제됨(KHMP_HWP_BACKEND=pyhwp로 다시 정제): {not_pyhwp}'
built = gold.build_all(store)
self_scores = {}
for case in cases:
    if case['split'] != 'TRAIN' or case['kind'] in {'summary', 'combined'}:
        continue
    g = gold.load(store, case['id'])
    s = scoring.score(g, g)
    self_scores[case['id']] = [s['coverage']['rate'], s['numbers']['rate'], s['forecast_uxc']['rate']]
dup = scoring.score(gold.load(store, 'CNV-20Q2'), gold.load(store, 'CNV-20Q2-DUP'))
target = store.report_case('ENR-20Q2')
projection = tables.projection_rows(tables.extract(store, target['pdf_id']), '농축')
human = {r['source']: r['values'] for r in gold.load(store, 'ENR-20Q2')['forecast']['rows']}
cells = [(label, y) for label in ['UxC High', 'UxC Mid', 'UxC Low'] for y in human.get(label, {})]
matched = sum(projection.get(label, {}).get(y, {}).get('rounded') == human[label][y] for label, y in cells)
summary = {
    'scope': '1단계 실자료 점검(모델 호출 없음)',
    'inventory': inventory,
    'split_reports': split,
    'valid_reference_blocks': leaked,
    'gold_failed': [r for r in built['results'] if r['status'] != 'ok'],
    'self_scores_all_full': all(v == 1.0 or v is None for row in self_scores.values() for v in row),
    'duplicate_vs_original': [dup['coverage']['rate'], dup['numbers']['rate'], dup['forecast_uxc']['rate']],
    'enr_20q2_uxc_cells': {'matched': matched, 'of': len(cells)},
}
assert split == {'TRAIN': 23, 'VALID': 23} and leaked == 0 and not summary['gold_failed']
assert summary['self_scores_all_full'] and summary['duplicate_vs_original'] == [1.0, 1.0, 1.0]
assert matched == len(cells) == 33
write_json(store.state / 'stage1-smoke.json', summary)
print(summary)
