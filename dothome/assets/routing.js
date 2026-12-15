import { request, endpoint } from './client.js?v=recover1';

const labels = { 'gpt-6.1-terra': 'Terra', 'gpt-6-luna': 'Luna' };
const models = Object.keys(labels);
const sum = (rows, k) => rows.reduce((n, x) => n + Number(x[k] || 0), 0);
const fmt = (n) => Number(n).toLocaleString('ko-KR');
const stamp = (v) =>
  v
    ? new Date(v.replace(' ', 'T') + 'Z').toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })
    : '초기 설정';
const tally = (map) =>
  models.map((id) => labels[id] + ' ' + Object.values(map).filter((v) => v === id).length + '개').join(' · ');

export function routePanel(root, esc, health, filterRuns) {
  let mode = '',
    draft = null,
    version = null,
    notice = '',
    busy = false;
  const $ = (s) => root.querySelector(s);
  const reset = () => {
    draft = null;
    version = null;
    notice = '';
    mode = '';
  };
  function mount(data, money) {
    const policy = data.routes;
    if (!draft || version !== policy.revision) {
      if (draft) notice = '다른 창에서 변경한 최신 설정을 불러왔습니다. 다시 선택하세요.';
      version = policy.revision;
      draft = { ...policy.models };
    }
    const tasks = Object.keys(data.names);
    const changed = () => tasks.filter((t) => draft[t] !== policy.models[t]);
    function summary() {
      $('#rtSave').disabled = busy || !changed().length;
      $('#rtCancel').disabled = busy || !changed().length;
      $('#rtNotice').textContent = changed().length
        ? changed().length + '개 업무 변경 예정 · ' + tally(draft)
        : notice || '현재 적용 중 · ' + tally(policy.models);
      for (const task of tasks) {
        const row = $('[data-route-row="' + task + '"]');
        row.classList.toggle('rt-dirty', draft[task] !== policy.models[task]);
        row.querySelector('small').textContent = '사용 중 · ' + labels[policy.models[task]];
        for (const el of row.querySelectorAll('input')) el.checked = el.value === draft[task];
      }
    }
    function compare() {
      const records = data.comparison.filter((row) => !mode || row.task === mode);
      const totals = models.map((family) => {
        const list = records.filter((r) => r.family === family);
        return {
          family,
          ...Object.fromEntries(
            ['lo', 'hi', 'priced', 'calls', 'runs', 'input', 'output', 'cached', 'measured', 'estimated'].map((k) => [
              k,
              sum(list, k),
            ]),
          ),
        };
      });
      const max = Math.max(1, ...totals.map((x) => x.hi));
      $('#rtCards').innerHTML = totals
        .map(
          (x) => `<div class="rt-card">
      <div class="rt-title"><b>${labels[x.family]}</b><span>${fmt(x.calls)}회 · 실행 ${fmt(x.runs)}건</span></div>
      <strong>${x.priced ? money(x) : '—'}</strong>
      <div class="rt-bar"><i style="width:${(100 * x.hi) / max}%"></i></div>
      <dl>${[
        ['요청당 평균', x.priced ? money(x, 1 / x.priced) : '—'],
        ['총 토큰', x.measured ? fmt(x.input + x.output) : '—'],
        ['입력', x.measured ? fmt(x.input) : '—'],
        ['캐시 읽기', x.measured ? fmt(x.cached) : '—'],
        ['출력', x.measured ? fmt(x.output) : '—'],
        ['비용 미확인', fmt(x.calls - x.priced) + '회'],
      ]
        .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
        .join('')}</dl>
      <button type="button" data-family="${x.family}" ${x.calls ? '' : 'disabled'}>${x.calls ? '요청 상세 보기 ↓' : '사용 내역 없음'}</button></div>`,
        )
        .join('');
      const other = sum(
        records.filter((r) => r.family === 'other'),
        'calls',
      );
      $('#rtInfo').textContent =
        '막대는 비용 상한 기준입니다. 평균은 가격을 계산할 수 있는 요청만 포함합니다. 업무 구성과 입력 길이에 따라 달라집니다.' +
        (other ? ' 기타 모델 ' + other + '회는 아래 상세에서 확인하세요.' : '');
      root.querySelectorAll('[data-family]').forEach((b) => (b.onclick = () => filterRuns(b.dataset.family, mode)));
    }
    const history = policy.history
      .map(
        (
          x,
          i,
        ) => `<div><b>${esc(stamp(x.applied))}</b>　${tally(x.models)} <button type="button" data-restore="${i}">선택에 반영</button>
   <small>${tasks.map((k) => esc(data.names[k]) + ' ' + labels[x.models[k]]).join(' / ')}</small></div>`,
      )
      .join('');
    $('#rtPanel').innerHTML =
      `<section class="rt-config"><div class="bc-heading"><h2>업무별 모델 설정</h2><small id="rtStamp">${esc(stamp(policy.applied))} · v${policy.revision}</small></div>
     <p>새 작업에만 적용됩니다. 진행 중인 보고서는 시작 모델로 계속 작성합니다.</p>
     <form id="rtForm"><fieldset ${busy ? 'disabled' : ''}>
      ${tasks
        .map(
          (k) => `<div class="rt-row" data-route-row="${k}"><div><b>${esc(data.names[k])}</b><small></small></div>
      <div class="rt-switch" role="radiogroup" aria-label="${esc(data.names[k])} 모델">${models.map((id) => `<label><input type="radio" name="route-${k}" data-route="${k}" value="${id}"><span>${labels[id]}</span></label>`).join('')}</div></div>`,
        )
        .join('')}
      <p id="rtNotice" role="status"></p><div class="bc-actions"><button type="button" id="rtCancel">선택 취소</button><button class="primary" id="rtSave">변경 적용</button></div>
      </fieldset></form>
      ${history ? `<details id="rtHistory"><summary>이전 설정 불러오기</summary>${history}<p>선택 내용을 확인한 뒤 변경 적용을 누르세요.</p></details>` : ''}
      </section>
      <section class="rt-comparison"><div class="bc-heading"><h2>모델별 사용량과 비용</h2><select id="rtTask" aria-label="모델 비교 업무"><option value="">전체 업무</option>${tasks.map((k) => `<option value="${k}">${esc(data.names[k])}</option>`).join('')}</select></div>
      <p>${data.month} · 실제 요청 기준 · 설정을 바꿔도 과거 비용은 유지됩니다.</p>
      <div id="rtCards"></div><p id="rtInfo"></p><small>Terra · GPT-6.1 Terra　/　Luna · GPT-6 Luna</small></section>`;
    $('#rtTask').value = mode;
    $('#rtTask').onchange = (ev) => {
      mode = ev.target.value;
      compare();
    };
    $('#rtForm').onchange = (ev) => {
      if (ev.target.dataset.route) {
        draft[ev.target.dataset.route] = ev.target.value;
        notice = '';
        summary();
      }
    };
    $('#rtCancel').onclick = () => {
      draft = { ...policy.models };
      notice = '';
      summary();
    };
    root.querySelectorAll('[data-restore]').forEach(
      (b) =>
        (b.onclick = () => {
          if (busy) return;
          draft = { ...policy.history[+b.dataset.restore].models };
          notice = '';
          summary();
        }),
    );
    $('#rtForm').onsubmit = async (ev) => {
      ev.preventDefault();
      if (busy || !changed().length) return;
      const lines = changed().map((t) => data.names[t] + '　' + labels[policy.models[t]] + ' → ' + labels[draft[t]]);
      if (
        !confirm(
          '전체 방문자의 새 작업에 다음 설정을 적용할까요?\n\n' +
            lines.join('\n') +
            '\n\n기존 보고서와 한도는 유지됩니다.',
        )
      )
        return;
      busy = true;
      $('#rtForm fieldset').disabled = true;
      const expected = version + 1;
      try {
        const reply = await request(endpoint('cost/routes'), { revision: version, models: draft });
        if (!root.isConnected || !$('#rtPanel')) return;
        data.routes = reply;
        version = reply.revision;
        draft = { ...reply.models };
        if (health.reportMode === 'api') {
          health.models = reply.models;
          health.reportModel = reply.models.pdf;
        }
        notice =
          version === expected ? '적용 완료 · ' + tally(reply.models) : '다른 관리자가 변경한 최종 설정을 표시합니다.';
      } catch (error) {
        notice = error.message;
        if (error.message.includes('409') || error.message.includes('다른 창'))
          notice = '다른 창에서 설정이 바뀌었습니다. 새로고침 후 다시 선택하세요.';
        if (root.isConnected && $('#rtNotice')) $('#rtNotice').textContent = notice;
        return;
      } finally {
        busy = false;
        if (root.isConnected && $('#rtForm fieldset')) $('#rtForm fieldset').disabled = false;
      }
      mount(data, money);
    };
    compare();
    summary();
  }
  return { mount, reset, isSaving: () => busy };
}
