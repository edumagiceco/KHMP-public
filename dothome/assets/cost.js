import { routePanel } from './routing.js?v=recover1';
import { request, endpoint } from './client.js?v=recover1';

const count = (n) => Number(n || 0).toLocaleString('ko-KR');
const decimal = (n, d = 2) => Number(n).toLocaleString('ko-KR', { maximumFractionDigits: d });
const total = (list, key) => list.reduce((n, r) => n + Number(r[key] || 0), 0);
const won = (nano, fx) => (nano * fx) / 1e9;
function price(r, fx, multiplier = 1) {
  if (r.lo == null || Number(r.priced) === 0) return '—';
  const fmt = (n) => {
    const x = won(+n, fx) * multiplier;
    return x > 0 && x < 0.01 ? '<0.01' : decimal(x);
  };
  const a = fmt(r.lo),
    b = fmt(r.hi);
  return (a === b ? a : a + '~' + b) + '원';
}
const digits = (n) => (n === null ? '—' : count(n));
const dateOf = (t) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false });
function csv(data, fx) {
  const cells = [
    [
      'UTC',
      '업무',
      '보고서 또는 실행 번호',
      '단계',
      '모델',
      '기록 구분',
      '입력',
      '출력',
      '캐시 읽기',
      '캐시 쓰기',
      '12시간 쓰기 포함',
      '원/달러',
      '원화 하한',
      '원화 상한',
      '집계 상태','요청 식별자',
    ],
  ];
  for (const r of data.reports) {
    for (const v of data.steps.filter((t) => t.ref === r.ref)) {
      cells.push([
        v.stamp,
        data.names[r.task],
        v.ref,
        v.stage,
        v.model,
        +v.restored ? '복원' : '실시간',
        v.input,
        v.output,
        v.cached,
        v.writes,
        v.longWrites,
        fx,
        ...[v.lo, v.hi].map((x) => (x == null ? '' : won(x, fx).toFixed(6))),
        v.state,v.trace,
      ]);
    }
  }
  const text = cells
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v ?? '')
              .replace(/[\t\r\n]/g, ' ')
              .replace(/^\s*[=+\-@]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n');
  const a = document.createElement('a');
  a.download = 'API-' + data.month + '-' + data.page + '.csv';
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function costDesk(root, esc, health) {
  const $ = (q) => root.querySelector(q);
  let data,
    query = { task: '', filter: '', page: 1 },
    seq = 0,
    expires,
    selectedDay,
    metric = 'cost';
  let fx = 1327.7;
  const money = (r, n) => esc(price(r, fx, n));
  const routes = routePanel(root, esc, health, async (family, task) => {
    query = { ...query, task, family, filter: '', page: 1 };
    await load();
    $('#bcReports')?.scrollIntoView({ block: 'start' });
  });
  function login(msg = '') {
    routes.reset();
    clearTimeout(expires);
    data = null;
    selectedDay = null;
    query = { task: '', filter: '', page: 1 };
    root.innerHTML = `<form id="costLogin" class="bc-login"><small>AI4PM　/　관리자 전용</small><h1>API 사용량과 비용</h1>
    <p>업무별 AI 모델을 설정하고 모델·보고서별 사용량과 원화 비용을 비교합니다.</p>
    <label>비용 관리자 키<input type="password" id="bcKey" autocomplete="off" maxlength="128" required></label>
    <button class="primary">관리 화면 열기</button><p role="alert">${esc(msg)}</p>
    <small>별도 관리 키가 필요합니다. 실증키나 OpenAI API 키를 입력하지 마세요.</small></form>`;
    $('#costLogin').onsubmit = (ev) => {
      ev.preventDefault();
      const key = $('#bcKey').value;
      $('#bcKey').value = '';
      load('open', { key });
    };
  }
  async function load(op = 'view', args = {}) {
    if (routes.isSaving() && op === 'view') return;
    const n = ++seq;
    root.setAttribute('aria-busy', 'true');
    try {
      const d = await request(endpoint('cost/' + op), { ...query, ...args });
      if (n !== seq || !root.isConnected) return;
      if (d.locked) return login(op === 'lock' ? '관리 화면을 잠갔습니다.' : '');
      data = d;
      if (health.reportMode === 'api') {
        health.models = d.routes.models;
        health.reportModel = d.routes.models.pdf;
      }
      query.month = d.month;
      query.page = d.page;
      clearTimeout(expires);
      const ms = d.expires * 1000 - Date.parse(d.now);
      expires = setTimeout(
        () => {
          if (root.isConnected) {
            ++seq;
            login('관리 시간이 만료됐습니다. 다시 접속하세요.');
          }
        },
        Math.max(0, ms),
      );
      render();
    } catch (err) {
      if (n !== seq || !root.isConnected) return;
      if (op === 'lock' || op === 'open' || !data)
        login(err.message + (op === 'lock' ? ' 로그아웃으로 세션을 종료하세요.' : ''));
      else $('#bcStatus').textContent = '갱신 실패 · 이전 조회값입니다. ' + err.message;
    } finally {
      if (n === seq) root.setAttribute('aria-busy', 'false');
    }
  }
  function fields(r) {
    return `<td>${count(r.calls)}</td><td>${digits(r.input)}</td><td>${+r.missingReads ? '일부 미확인' : digits(r.cached)}</td><td>${digits(r.output)}</td><td>${r.input == null ? '—' : count(Number(r.input) + Number(r.output))}</td><td><b>${money(r)}</b>${+r.priced < +r.calls ? '<small>일부 미확인</small>' : ''}</td>`;
  }
  function chart() {
    const rows = new Map(data.daily.map((r) => [r.dayKey, r]));
    const days = new Date(Date.UTC(+data.month.slice(0, 4), +data.month.slice(-2), 0)).getUTCDate();
    const keys = Array.from({ length: days }, (_, i) => data.month + '-' + String(i + 1).padStart(2, '0'));
    const value = (r) => (metric === 'cost' ? +r?.hi || 0 : Number(r?.input || 0) + Number(r?.output || 0));
    const max = Math.max(1, ...data.daily.map(value));
    const active = selectedDay || data.daily.at(-1)?.dayKey || data.today;
    const r = rows.get(active);
    return `<div class="bc-chart" style="--days:${days}">${keys
      .map((k, i) => {
        const day = rows.get(k),
          v = value(day);
        const lbl = k + ' · ' + (day ? (metric === 'cost' ? price(day, fx) : count(v) + ' 토큰') : '기록 없음');
        return `<button type="button" data-day="${k}" aria-pressed="${k === active}" aria-label="${esc(lbl)}" title="${esc(lbl)}" ${day ? '' : 'disabled'}><i style="height:${v ? Math.max(4, (v / max) * 100) : 1}%"></i><small>${i === 0 || i === days - 1 || ((i + 1) % 5 === 0 && i < days - 2) || k === active ? i + 1 : ''}</small></button>`;
      })
      .join(
        '',
      )}</div><p id="bcDaily">${r ? esc(active) + ' · 기록 ' + count(r.calls) + '회　' + count(+r.input + +r.output) + ' 토큰　' + money(r) : '이 달의 요청 기록이 없습니다.'}</p>`;
  }
  function detail(r) {
    const steps = data.steps.filter((s) => s.ref === r.ref);
    return `<details class="bc-run"><summary><span><b>${esc(r.ref)}</b>　${esc(data.names[r.task])}<small>${esc(r.stamp)} UTC · ${esc(r.model)}${+r.restored ? ' · 복원 자료' : ''}</small></span>
     <span>${count(r.calls)}회<small>입력 ${digits(r.input)} · 출력 ${digits(r.output)}</small></span>
     <span><b>${money(r)}</b><small>${+r.priced < +r.calls ? '비용 미확인 ' + (+r.calls - r.priced) + '회' : +r.estimated ? '캐시 범위 추정' : '단가 적용'}</small></span></summary>
     <div class="bc-scroll"><table><thead><tr><th>단계</th><th>입력</th><th>읽기 포함</th><th>쓰기 포함</th><th>출력</th><th>합계 토큰</th><th>예상 비용</th></tr></thead>
      <tbody>${steps
        .map(
          (
            t,
          ) => `<tr><td>${esc(t.stage)}<small>${esc(t.stamp.slice(11))} · ${esc(t.trace||'')} · ${{ interrupted:'응답 중단 · 과금 미확인', unknown: '사용량 미확인', unpriced: '단가 없음', pending: '응답 대기', range: '범위 추정', priced: '단가 적용' }[t.state]}</small></td>
      <td>${digits(t.input)}</td><td>${digits(t.cached)}</td><td>${digits(t.writes)}</td><td>${digits(t.output)}</td><td>${t.input == null ? '—' : count(+t.input + +t.output)}</td><td>${money(t)}</td></tr>`,
        )
        .join('')}</tbody></table></div>
      <small>${+r.restored ? '기존 시험 로그에서 복원한 값입니다. 실행 종료 시각을 표시합니다. ' : ''}단계별 금액은 표시할 때만 반올림합니다.</small></details>`;
  }
  function render() {
    const d = data,
      t = d.tasks,
      daily = d.daily,
      history = d.month !== d.months[0];
    const tokens = total(t, 'input') + total(t, 'output');
    const calls = total(t, 'calls'),
      priced = total(t, 'priced'),
      restored = total(t, 'restored');
    const unknown = total(d.quotas, 'amount') - calls;
    const sums = { lo: total(t, 'lo'), hi: total(t, 'hi'), priced };
    const days = new Date(Date.UTC(+d.month.slice(0, 4), +d.month.slice(-2), 0)).getUTCDate();
    const start = d.first.slice(0, 7) === d.month ? +d.first.slice(-2) : 1;
    const elapsed = history ? days : Math.max(1, +d.today.slice(-2) - start + 1);
    const pages = Math.max(1, Math.ceil(d.total / d.limit));
    const selected = (v, x) => (v === x ? 'selected' : '');
    const widths = t.map((x) => +x.hi || 0);
    const percent = Math.min(100, (100 * d.amount) / d.cap);
    root.innerHTML = `<div class="bc-heading"><div><small>관리자　/　서버 전체</small><h1>API 사용량과 비용</h1>
    <small id="bcStatus" role="status">한국시간 ${esc(dateOf(d.now))} 조회 · ${esc(new Date(d.expires * 1000).toLocaleTimeString('ko-KR', { hour12: false, timeZone: 'Asia/Seoul' }))} 잠금</small></div>
    <div class="bc-actions"><button id="bcRefresh">새로고침</button><button id="bcLock">잠금</button></div></div>
    <div class="bc-tools"><label>집계월 (UTC) <select id="bcMonth">${d.months.map((v) => `<option ${selected(v, d.month)}>${v}</option>`).join('')}</select></label>
    <form id="bcFX"><label>1달러 = <input id="bcRate" required type="number" min="1" max="100000" step="0.01" value="${fx}"> 원</label><button>환율 적용</button></form></div>
    <div class="bc-kpis"><section class="bc-quota"><small>오늘 남은 서버 요청 · ${d.today} UTC</small>
    <strong id="bcRemaining">${count(d.remaining)}<span> / ${count(d.cap)}회</span></strong>
    <div class="bc-track"><i style="width:${percent}%"></i></div><p>${count(d.amount)}회 사용 · 매일 한국시간 09시 초기화</p></section>
    <section><small>${d.month} · 확인된 사용량의 예상 비용</small><strong id="bcMonthCost">${money(sums)}</strong>
    <p>${total(t, 'measured') ? count(tokens) : '—'} 토큰 · 금액 산정 ${priced}회</p><small>입력 ${count(total(t, 'input'))} / 출력 ${count(total(t, 'output'))}</small></section>
    <section><small>${history ? '해당 월 집계 기간' : '현재 추세로 본 월간 예상 비용'}</small><strong id="bcForecast">${history ? count(daily.length) + '일 사용' : money(sums, days / elapsed)}</strong>
    <p>${history ? '기록이 있는 날짜 기준' : '집계 ' + elapsed + '일 평균 × ' + days + '일 · 오늘 포함'}</p><small>${history ? '조회 월의 기록만 표시합니다.' : elapsed < 7 ? '관측 7일 미만 · 참고용 추정' : '월 전체를 같은 속도로 사용한다고 가정'}</small></section></div>
    <div class="bc-note">${restored ? '이전 실측 ' + count(restored) + '회 복원 · ' : ''}한도 기록 중 상세 내역 없음 ${count(Math.max(0, unknown))}회 · 비용 미확인 ${count(calls - priced)}회 (응답 대기 ${count(total(t, 'pending'))}회 포함).
    누락분은 금액에서 제외됩니다. 실제 청구액은 다를 수 있습니다.</div>
    ${d.unconfirmed?.length?`<details id="bcMissing"><summary>중단·비용 미확인 내역　중단 ${count(total(t,'interrupted'))}회 · 비용 미확인 전체 ${count(calls-priced)}회</summary>
    <p>선택 월의 미확인 요청 중 최근 30건입니다. 5분 이상 응답이 없으면 중단으로 표시하며 과금 여부는 확정하지 않습니다. 서버 한도에는 포함하고 금액 합계에서는 제외합니다. 실행 번호를 선택해 상세 기록을 대조하세요.</p>
    <div class="bc-scroll"><table><thead><tr><th>실행 번호</th><th>시각 (UTC)</th><th>단계</th><th>요청 식별자</th><th>상태</th></tr></thead><tbody>
    ${d.unconfirmed.map(u=>`<tr><td><button data-unconfirmed="${esc(u.ref)}">${esc(u.ref)}</button></td><td>${esc(u.stamp)}</td><td>${esc(u.stage)}</td><td>${esc(u.trace)}</td><td>${esc(({pending:'대기 중',interrupted:'응답 중단',unpriced:'단가 없음'})[u.state]||'응답 미확인')}</td></tr>`).join('')}
    </tbody></table></div></details>`:''}
    <div id="rtPanel"></div>
    <section><div class="bc-heading"><h2>일별 추이</h2><div class="bc-actions"><button data-metric="cost" aria-pressed="${metric === 'cost'}">비용 상한</button><button data-metric="tokens" aria-pressed="${metric === 'tokens'}">토큰</button></div></div><div id="bcTrend">${chart()}</div></section>
    <section><div class="bc-heading"><h2>업무별 사용량</h2><small>캐시 읽기·쓰기는 입력에 포함됩니다.</small></div><div class="bc-scroll">
     <table id="bcTasks"><thead><tr><th>업무 / 실행 수</th><th>요청</th><th>입력</th><th>읽기 포함</th><th>출력</th><th>합계 토큰</th><th>원화 비용</th></tr></thead>
     <tbody>${t.map((r, i) => `<tr><td><button data-task="${esc(r.task)}">${esc(d.names[r.task])} · ${count(r.runs)}건 ↘</button><div class="bc-track"><i style="width:${(100 * widths[i]) / Math.max(...widths, 1)}%"></i></div></td>${fields(r)}</tr>`).join('') || '<tr><td colspan="7">이번 달 유료 요청 기록이 없습니다.</td></tr>'}</tbody></table></div></section>
    <section id="bcReports"><div class="bc-heading"><h2>보고서·실행별 상세 <small>${count(d.total)}건</small></h2><button id="bcCSV" ${d.total ? '' : 'disabled'}>현재 페이지 CSV ↓</button></div>
    <form id="bcSearch"><select aria-label="업무 필터" id="bcTask"><option value="">전체 업무</option>${Object.entries(
      d.names,
    )
      .map(([k, v]) => `<option value="${k}" ${selected(k, query.task)}>${esc(v)}</option>`)
      .join('')}</select>
    <select id="bcModel" aria-label="사용 모델 필터"><option value="">전체 모델</option>${[
      ['gpt-6.1-terra', 'Terra'],
      ['gpt-6-luna', 'Luna'],
      ['other', '기타'],
    ]
      .map(([k, l]) => `<option value="${k}" ${selected(k, query.family)}>${l}</option>`)
      .join('')}</select>
    <input aria-label="실행 번호 검색"  placeholder="보고서 또는 실행 번호" id="bcFilter" maxlength="40" value="${esc(query.filter)}"><button class="primary">검색</button><button type="button" id="bcReset">전체 보기</button></form>
    <small>기간 내 호출분만 집계합니다. 시장조사는 판본 번호, PDF는 실행 번호 앞 12자로 검색하세요. 항목을 열면 단계별 사용량이 표시됩니다.</small>
    ${d.reports.map(detail).join('') || '<p>일치하는 실행이 없습니다.</p>'}
    <div class="bc-actions bc-pages"><button data-page="-1" ${d.page === 1 ? 'disabled' : ''}>이전</button>${d.page} / ${pages}<button data-page="1" ${d.page === pages ? 'disabled' : ''}>다음</button></div></section>
    <section><details id="bcInfo"><summary>단가와 계산 방법 · 2026년 12월 13일 기준</summary>
    <p>OpenAI 표준 텍스트 요금 · 100만 토큰당 미국 달러</p><div class="bc-scroll"><table><thead><tr><th>모델</th><th>입력</th><th>읽기</th><th>쓰기 30분</th><th>쓰기 12시간</th><th>출력</th></tr></thead>
    <tbody>${Object.entries(d.rates)
      .map(([k, v]) => `<tr><td>${esc(k)}</td>${v.map((n) => '<td>$' + n / 1000 + '</td>').join('')}</tr>`)
      .join('')}</tbody></table></div>
    <p>일반 입력은 전체 입력에서 캐시 읽기와 쓰기를 뺀 값입니다. 각 토큰에는 단가를 한 번만 적용합니다. 쓰기 수량이 없으면 일반 입력과 기본 30분 쓰기 단가 사이의 범위를 표시합니다. 캐시 읽기도 미확인이면 읽기 단가를 하한으로 사용합니다. — 표시는 기록 없음 또는 가격 미확인입니다.</p>
    <p>기본 환율은 2026년 12월 11일 참고값 1,327.70원입니다. 변경값은 이 화면에만 적용되며 세금·수수료는 제외합니다. 월간 예상액은 확인된 사용량의 일평균 기준이며 기록 전 사용분과 실패 비용을 추측하지 않습니다. 최근 3개 달을 보관합니다.</p>
    <a href="https://developers.openai.com/api/docs/pricing" target="_blank" rel="noreferrer">OpenAI 공식 단가 보기 ↗</a></details></section>`;
    routes.mount(d, money);
    $('#bcFX').onsubmit = (ev) => {
      ev.preventDefault();
      fx = $('#bcRate').valueAsNumber;
      render();
    };
    $('#bcMonth').onchange = () => {
      query = { month: $('#bcMonth').value, task: '', filter: '', page: 1 };
      selectedDay = null;
      load();
    };
    $('#bcSearch').onsubmit = (ev) => {
      ev.preventDefault();
      query.family = $('#bcModel').value;
      query.task = $('#bcTask').value;
      query.filter = $('#bcFilter').value.trim().toUpperCase();
      query.page = 1;
      load();
    };
  }
  root.onclick = async (ev) => {
    const b = ev.target.closest('button');
    if (!b || !data) return;
    if (b.id === 'bcLock') {
      login('잠금 처리 중');
      const locking = load('lock');
      try {
        localStorage.setItem('ai4pm.costLock', crypto.randomUUID());
      } catch {
        // Cross-tab notification is optional. Server lock is already in flight.
      }
      return locking;
    }
    if(b.dataset.unconfirmed){
      query={...query,filter:b.dataset.unconfirmed,page:1,task:'',family:''};
      await load();
      const detail=root.querySelector('.bc-run');if(detail){detail.open=true;detail.scrollIntoView({block:'center'});}
      return;
    }
    if (b.id === 'bcRefresh') return load();
    if (b.id === 'bcCSV') return csv(data, fx);
    if (b.dataset.day) {
      selectedDay = b.dataset.day;
      $('#bcTrend').innerHTML = chart();
    }
    if (b.dataset.metric) {
      metric = b.dataset.metric;
      root.querySelectorAll('[data-metric]').forEach((el) => el.setAttribute('aria-pressed', String(el === b)));
      $('#bcTrend').innerHTML = chart();
    }
    if (b.dataset.task || b.id === 'bcReset' || b.dataset.page) {
      if (b.dataset.page) query.page += +b.dataset.page;
      else {
        query.family = '';
        query.task = b.dataset.task || '';
        query.filter = '';
        query.page = 1;
      }
      await load();
      $('#bcReports')?.scrollIntoView({ block: 'start' });
    }
  };
  const onReturn = () => {
    if (data && root.isConnected && document.visibilityState === 'visible') {
      request(endpoint('cost/status'), {})
        .then((res) => {
          if (res.locked && root.isConnected && data) {
            ++seq;
            login('관리 화면이 잠겼습니다.');
          }
        })
        .catch(() => {
          if (root.isConnected) {
            ++seq;
            login('접속 상태를 확인해 주세요.');
          }
        });
    }
  };
  document.addEventListener('visibilitychange', onReturn);
  const syncLock = (ev) => {
    if (ev.key === 'ai4pm.costLock' && root.isConnected) {
      ++seq;
      login('다른 탭에서 잠갔습니다.');
    }
  };
  window.addEventListener('storage', syncLock);
  window.addEventListener(
    'hashchange',
    () => {
      clearTimeout(expires);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('storage', syncLock);
    },
    { once: true },
  );
  root.innerHTML = '<p>사용량을 확인하고 있습니다…</p>';
  load();
}
