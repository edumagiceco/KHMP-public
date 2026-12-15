const sets = [
  null,
  ['MONTH TABLE TYPE YEAR INDEX', '발행월 표번호 유형 연도 지수'],
  ['DOCUMENT VOLUME DEADLINE CURRENCY DELIVERY', '문서 수량 제출기한 통화 인도일'],
  ['UNIT PERIOD COUNT DAYS', '부서코드 분기 건수 일수'],
];
const key = (p) => 'field.columns.' + p;
const load = (p) => JSON.parse(localStorage.getItem(key(p)) || '[]');
export function selectedColumns(p) {
  const id = document.querySelector('#colProfile')?.value;
  return id ? load(p).find((x) => x.id === id)?.map : null;
}
export function columnPicker(p, file, e, toast) {
  if (!file) return;
  const [keys, labels] = sets[p].map((x) => x.split(' '));
  const block = document.createElement('div');
  block.className = 'f-columns';
  file.closest('label')?.before(block);
  if (!block.isConnected) file.before(block);
  function render(id = '') {
    const rows = load(p);
    block.innerHTML = `<label>엑셀 열 연결 <select id="colProfile"><option value="">기본 양식</option>${rows.map((x) => `<option value="${e(x.id)}">${e(x.name)}</option>`).join('')}</select></label>
 <details><summary>내 양식 등록·관리</summary><p>첫 시트 1행의 제목을 입력하세요. 열 순서는 자유이며 추가 열은 제외하세요. 데이터 ${p === 3 ? '1~26행 · 선택 부서와 분기' : p === 1 ? '장기 LONG 2~12행과 마지막 달 현물 SPOT 1행 · 전망 연도 동일' : '3행'} 기준입니다. 이 기기에 열 이름만 남습니다.</p>
 <label>양식명<input maxlength="26" id="colName"></label>${keys.map((k, i) => `<label>${labels[i]}<input data-col="${k}" maxlength="36" placeholder="${e(k)}"></label>`).join('')}
 <button class="btn" type="button" id="colSave">저장 후 적용</button> <button class="btn" type="button" id="colDelete">선택 양식 삭제</button></details>`;
    const $ = (q) => block.querySelector(q),
      sel = $('#colProfile');
    sel.value = id;
    sel.onchange = () => {
      const r = rows.find((x) => x.id === sel.value);
      $('#colName').value = r?.name || '';
      keys.forEach((k) => ($('[data-col=' + k + ']').value = r?.map[k] || ''));
    };
    sel.onchange();
    $('#colSave').onclick = () => {
      const name = $('#colName').value.trim(),
        map = Object.fromEntries(keys.map((k) => [k, $('[data-col=' + k + ']').value.trim()]));
      if (!name || Object.values(map).includes('') || new Set(Object.values(map)).size !== keys.length)
        return toast('양식명과 서로 다른 열 이름을 모두 입력하세요.');
      const id = crypto.randomUUID(),
        next = rows.filter((x) => x.name !== name);
      if (next.length >= 12) return toast('업무별 12개까지 등록 가능합니다.');
      if (next.length !== rows.length && !confirm('같은 이름의 양식을 교체할까요?')) return;
      localStorage.setItem(key(p), JSON.stringify([...next, { id, name, map }]));
      render(id);
      toast('양식 등록 완료 · 엑셀 파일을 선택하세요.');
    };
    $('#colDelete').onclick = () => {
      if (sel.value && confirm('이 기기에서 선택한 양식을 삭제할까요?')) {
        localStorage.setItem(key(p), JSON.stringify(rows.filter((x) => x.id !== sel.value)));
        render();
      }
    };
  }
  render();
}
