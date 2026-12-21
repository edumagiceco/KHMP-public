const fields = [
  '추진 배경과 목적',
  '직전 검토 이력',
  '적용 기준과 예외',
  '협의 부서와 의견',
  '제출 서류·문의 창구',
  '검토 일정과 후속 조치',
  '붙임 목록',
];
export const examples = [
  '분기 수요계획의 조건을 대조하고 구매 검토에 필요한 공통 문안을 준비합니다.',
  '직전 연습 문서는 보존하고 이번 정정 내용만 별도 기록합니다.',
  '구매계획의 공통 조건을 우선 적용합니다. 예외는 근거와 변경 사유를 추가합니다.',
  '계약 담당과 사용 부서가 제출 조건과 인도일을 확인합니다.',
  '제안서와 증빙 목록 · 가상 계약지원팀',
  '제출 마감 전 원문을 대조하고 마감 후 접수 이력을 정리합니다.',
  '조건대조표, 변경 이력, 시장 검토 요약',
];
export const sections = (s, pilot) => s.sections || fields.map((_, i) => (pilot ? '' : examples[i]));
export function purchaseForm(s, e, edit, pilot) {
  return `<details class="f-columns" ${pilot ? 'open' : ''}><summary>추진안 필수 문안 · 7개 항목</summary>${edit?`<label>검토 양식 · 2조 발표 기준, 합성용<select id="buyPreset"><option value="">선택</option><option>일반 구매</option><option>정정 공고</option>${s.buy.at(-1)?.sections?'<option>직전 문안 재사용</option>':''}</select></label><button type="button" id="fillPreset">빈 문안만 채우기</button><small>입력한 값과 조건표는 유지됩니다. 예시 문구는 제출 전 확인하세요.</small>`:''}<p>합성 양식입니다. 각 항목은 4자 이상 작성하세요. 실증 시 담당자가 직접 입력합니다.</p>${fields.map((k, i) => `<label>${k}<textarea data-section="${i}" maxlength="220" rows="2" ${edit ? '' : 'readonly'}>${e(sections(s, pilot)[i])}</textarea></label>`).join('')}</details>`;
}
export function purchaseDocs(v) {
  const [id, condition, reason, source, basis, ...diff] = v.lines;
  const items = v.sections || examples;
  const head = [id, condition],
    part = (i) => fields[i] + '　' + items[i];
  const changes = diff.length ? diff : ['비교 대상 간 변경 없음'];
  return [
    [
      '구매 검토의 근거 및 계획',
      ...head,
      part(0),
      part(1),
      source,
      basis,
      part(2),
      part(3),
      part(4),
      '담당자 검토 의견　' + reason,
      part(5),
      part(6),
      ...changes,
    ],
    [
      '제안서 제출 안내',
      ...head,
      ...(v.source?.startsWith('QD-')?['내부 대조용 판본 · '+v.source]:[]),
      '제출 범위　' + items[4],
      part(2),
      '제출 전 확인　조건표와 안내서의 수량·기한·통화·인도일을 확인하세요. 문서 간 조건이 다르면 문의 창구로 확인 후 제출하세요.',
      part(5),
      part(6),
    ],
    [
      '조건 변경과 적용 근거',
      ...head,
      part(1),
      '대상 / 항목 / 이전 / 변경',
      ...changes,
      '수정 사유　' + reason,
      part(2),
      source,
      part(3),
    ],
    [
      '승인 요청 사항',
      ...head,
      part(0),
      source,
      basis,
      '변경 이력　' + changes.join(' · '),
      '검토 의견　' + reason,
      part(3),
      part(5),
      part(6),
    ],
  ];
}
export const columnsInfo = (s) =>
  s.marketInfo || {
    base: 5,
    month: 12,
    year: 2029,
    first: 31,
    spot: 31,
    last: 33,
    values: { 5: s.prices[0], 12: s.prices[2] },
  };
export function trends(s) {
  const a = columnsInfo(s),
    prev = s.market.findLast((x) => x.series?.year === a.year);
  const comparisons = [
    ['전월', a.values[a.month - 1]],
    ['전분기 같은 순번 월', a.values[a.month - 3]],
    ['최근 확정 ' + (prev?.id || ''), prev?.series?.value],
  ];
  return comparisons.map(
    ([label, x]) =>
      label +
      ' · ' +
      (x == null
        ? '비교 자료 없음'
        : x + ' → ' + s.prices[2] + ' (' + (s.prices[2] - x > 0 ? '+' : '') + (s.prices[2] - x).toFixed(2) + '포인트)'),
  );
}
