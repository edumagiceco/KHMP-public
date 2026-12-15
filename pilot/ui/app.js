'use strict';
const state = { cases: [], documents: [], report: null, evidence: null, view: 'cases', busy: false };
const roleNames = {
  train_input: '학습 입력 정보지',
  train_reference: '학습 사람 보고서',
  valid_input: '검증 입력 정보지',
  valid_reference: '검증 사람 보고서 · 잠금',
  dev_input: '개발 입력',
  dev_reference: '개발 참고',
  eval_input: '평가 입력 · 제외',
  eval_reference: '평가 정답 · 제외',
  out_of_scope: '이번 범위 밖',
};
const statusNames = {
  ready: '정제 완료',
  registered: '목록 등록',
  failed: '처리 실패',
  draft: '검토 전 초안',
  running: '생성 중',
  stale: '다시 생성 필요',
};
function notice(message, error = false) {
  $('notice').textContent = message;
  $('notice').className = 'notice' + (error ? ' error' : '');
  $('notice').hidden = false;
}
function locationText(b) {
  return b.page
    ? `PDF ${b.page}쪽`
    : b.line_start == null
      ? `HWP 블록 ${b.ordinal}`
      : `HWP 블록 ${b.ordinal} · 추출문 ${b.line_start}–${b.line_end}행`;
}
const VIEWS = ['cases', 'mvp', 'compare', 'playbook', 'write', 'tuning', 'validation', 'eval', 'documents', 'usage'];
function changeView(view, autoload = true) {
  if (state.view === 'mvp' && view !== 'mvp' && !window.khmpMvpCanLeave?.()) {
    window.history.replaceState(null, '', '#mvp');
    return;
  }
  const hash = view === 'mvp' ? '#mvp' : view === 'write' ? '#write' : '';
  if (location.hash !== hash) window.history.replaceState(null, '', location.pathname + location.search + hash);
  // R-05 (A-9 rehearsal): a tab kept showing the result of its last action after you left and came
  // back, e.g. "start it on the run screen" after the run had finished. Clear notices on leaving a tab.
  if (state.view && state.view !== view) {
    for (const notice of document.querySelectorAll('#' + state.view + '-view .v2-notice')) notice.hidden = true;
    const toast = document.getElementById('khmp-toast');
    if (toast) toast.hidden = true;
  }
  state.view = view;
  if (state.status?.llm) updateModelStatus(state.status.llm);
  for (const key of VIEWS) $(key + '-view').hidden = key !== view;
  for (const button of document.querySelectorAll('.nav-tab')) {
    button.classList.toggle('active', button.dataset.view === view);
    button.setAttribute('aria-selected', String(button.dataset.view === view));
  }
  document
    .querySelector('.workspace')
    .classList.toggle(
      'usage-layout',
      ['usage', 'mvp', 'cases', 'playbook', 'write', 'tuning', 'validation', 'eval'].includes(view),
    );
  document.querySelector('.workspace').classList.toggle('compare-layout', view === 'compare');
  if (view === 'cases' && window.khmpCases) window.khmpCases.loadCases().catch((e) => notice(e.message, true));
  if (view === 'compare' && window.khmpCases) window.khmpCases.showCompare().catch((e) => notice(e.message, true));
  if (view === 'mvp' && window.khmpMvp) window.khmpMvp();
  if (view === 'usage') loadUsage().catch((e) => notice(e.message, true));
  if (window.khmpStage2 && window.khmpStage2[view]) window.khmpStage2[view]().catch((e) => notice(e.message, true));
}
async function status() {
  const data = await api('/api/status');
  state.status = data;
  const s = data.stats;
  $('document-total').textContent = s.documents;
  $('ready-count').textContent = `정제 완료 ${s.extracted}개`;
  updateModelStatus(data.llm);
}
async function openEvidence(id) {
  try {
    const b = await api('/api/evidence/' + encodeURIComponent(id));
    state.evidence = b;
    for (const button of document.querySelectorAll('.citation-button'))
      button.classList.toggle('selected', button.dataset.evidence === id);
    const box = clear($('evidence-content'));
    box.append(el('h3', b.document.title, 'evidence-title'));
    const meta = el('div', null, 'evidence-meta');
    meta.append(
      el('div', locationText(b)),
      el('div', roleNames[b.document.role]),
      el('div', `이용가능일: ${b.document.available_at || '미확인'}`),
      el(
        'div',
        `검토 상태: ${{ unverified: '미검수', matched: '원문 일치 확인', issue: '오류 확인' }[b.review_status] || b.review_status}`,
      ),
    );
    box.append(meta);
    if (b.kind === 'table_candidate')
      box.append(
        el('p', '표 후보입니다. 행·열·단위는 아직 검수되지 않았으며 가격 계산에 사용하지 않습니다.', 'field-help'),
      );
    const quote = el('div', b.kind === 'table_candidate' ? b.raw_text : b.text, 'evidence-quote');
    box.append(quote);
    const actions = el('div', null, 'evidence-actions');
    const file = el('a', b.document.format === 'pdf' ? '원문 PDF 열기' : '원본 HWP 내려받기');
    file.href = `/api/documents/${b.source_id}/file` + (b.page ? `#page=${b.page}` : '');
    file.target = '_blank';
    file.rel = 'noopener';
    actions.append(file);
    if (b.page) {
      const preview = el('button', '쪽 이미지 보기');
      preview.addEventListener('click', () => {
        preview.disabled = true;
        const image = el('img', null, 'page-preview');
        image.alt = `${b.document.title} ${b.page}쪽`;
        image.src = `/api/documents/${b.source_id}/page?number=${b.page}`;
        image.addEventListener('error', () => {
          image.remove();
          preview.disabled = false;
          notice('쪽 이미지를 불러올 수 없습니다. 원문 PDF를 열어 확인하세요.', true);
        });
        actions.after(image);
      });
      actions.append(preview);
    }
    box.append(actions);
    const raw = el('details', null, 'provenance');
    raw.append(
      el('summary', '추출 원문과 추적 정보'),
      el('pre', b.raw_text),
      el('p', `근거 ID: ${b.id}`),
      el(
        'pre',
        `원문 SHA-256\n${b.document.sha256}\n\n추출문 SHA-256\n${b.text_hash}\n\n추출기\n${b.document.extractor}\n\n추출 주의사항\n${(b.quality_flags || []).join(', ') || '자동 검수 필요'}`,
      ),
    );
    box.append(raw);
    appendReview(box, b);
    appendDateReview(box, b.document);
    if (window.innerWidth < 1180) $('evidence-pane').scrollIntoView({ behavior: 'auto', block: 'start' });
  } catch (error) {
    notice(error.message, true);
  }
}
function appendReview(box, b) {
  const form = el('form', null, 'review-form');
  form.append(el('h3', '근거 검토 기록'));
  const select = el('select');
  select.setAttribute('aria-label', '근거 검토 결과');
  for (const [value, title] of [
    ['unverified', '검토 보류'],
    ['matched', '원문과 일치 확인'],
    ['issue', '추출 또는 인용 오류'],
  ]) {
    const option = el('option', title);
    option.value = value;
    select.append(option);
  }
  select.value = b.review_status;
  const name = el('input');
  name.placeholder = '검토자';
  name.required = true;
  name.setAttribute('aria-label', '근거 검토자');
  const note = el('textarea');
  note.placeholder = '원문과 비교한 내용, 보완할 점';
  note.required = true;
  note.setAttribute('aria-label', '근거 검토 메모');
  const save = el('button', '검토 기록 저장');
  save.type = 'submit';
  form.append(el('label', '검토 결과'), select, el('label', '검토자'), name, el('label', '검토 메모'), note, save);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    save.disabled = true;
    try {
      await api(`/api/evidence/${b.id}/review`, { verdict: select.value, reviewer: name.value, note: note.value });
      notice(
        select.value === 'issue'
          ? '오류가 기록됐습니다. 해당 근거가 포함된 초안 내보내기가 차단됩니다.'
          : '검토 기록을 저장했습니다. 공식 보고서 승인은 별도입니다.',
      );
      await openEvidence(b.id);
    } catch (e) {
      notice(e.message, true);
    } finally {
      save.disabled = false;
    }
  });
  box.append(form);
  if (b.reviews?.length) {
    const log = el('div', null, 'review-log');
    for (const entry of b.reviews.slice(0, 3)) {
      const p = JSON.parse(entry.payload);
      log.append(el('p', `${formatTime(entry.created_at)} ${p.reviewer}: ${p.note}`));
    }
    box.append(log);
  }
}
function appendDateReview(box, doc) {
  const detail = el('details', null, 'provenance');
  detail.append(el('summary', '이용가능일 확인 기록'));
  const form = el('form');
  const date = el('input');
  date.type = 'date';
  date.required = true;
  date.value = doc.available_at || '';
  date.setAttribute('aria-label', '확인한 이용가능일');
  const name = el('input');
  name.placeholder = '검토자';
  name.required = true;
  name.setAttribute('aria-label', '날짜 검토자');
  const note = el('textarea');
  note.placeholder = '발행일·수신 기록 등 날짜 확인 근거 (10자 이상)';
  note.minLength = 10;
  note.required = true;
  note.setAttribute('aria-label', '날짜 확인 근거');
  const button = el('button', '날짜 확인 기록 저장');
  button.type = 'submit';
  form.append(
    el('p', '파일명에서 추측한 날짜를 입력하지 마세요. 실제 발행·수신 근거를 확인한 뒤 기록합니다.', 'field-help'),
    date,
    el('label', '검토자'),
    name,
    el('label', '확인 근거'),
    note,
    button,
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true;
    try {
      await api(`/api/documents/${doc.id}/availability`, {
        available_at: date.value,
        reviewer: name.value,
        note: note.value,
      });
      notice('이용가능일 확인 기록을 저장했습니다.');
      await status();
      await openEvidence(state.evidence.id);
    } catch (err) {
      notice(err.message, true);
    } finally {
      button.disabled = false;
    }
  });
  detail.append(form);
  box.append(detail);
}
function documentTable() {
  const query = $('document-query').value.toLowerCase();
  const filter = $('document-filter').value;
  const docs = state.documents.filter(
    (d) =>
      (filter === 'all' ||
        (filter === 'ready' && d.status === 'ready') ||
        (filter === 'eval' && (d.role.startsWith('valid') || d.role.startsWith('eval')))) &&
      d.title.toLowerCase().includes(query),
  );
  const wrap = clear($('document-table'));
  const table = el('table');
  const head = el('thead');
  const tr = el('tr');
  for (const title of ['문서', '상태', '근거 / 표']) tr.append(el('th', title));
  head.append(tr);
  table.append(head);
  const body = el('tbody');
  for (const d of docs) {
    const row = el('tr');
    const cell = el('td');
    if (d.status === 'ready') {
      const button = el('button', d.title, 'doc-link');
      button.addEventListener('click', () => openDocument(d.id));
      cell.append(button);
    } else cell.append(el('span', d.title));
    cell.append(el('span', roleNames[d.role], 'doc-role'));
    row.append(
      cell,
      el('td', statusNames[d.status] || d.status, d.status === 'ready' ? 'status-ready' : ''),
      el('td', d.status === 'ready' ? `${d.block_count.toLocaleString()} / ${d.table_count}` : '—'),
    );
    body.append(row);
  }
  if (!docs.length) {
    const row = el('tr');
    const cell = el('td', '일치하는 문서가 없습니다.');
    cell.colSpan = 3;
    row.append(cell);
    body.append(row);
  }
  table.append(body);
  wrap.append(table);
}
async function openDocument(id, kind = 'paragraph', offset = 0) {
  try {
    changeView('documents');
    const data = await api(`/api/documents/${id}?kind=${kind}&offset=${offset}`);
    const doc = data.document;
    const box = clear($('document-detail'));
    box.hidden = false;
    box.append(
      el('h2', doc.title),
      el(
        'p',
        `${doc.format.toUpperCase()} · ${doc.page_count ? doc.page_count + '쪽 · ' : ''}${doc.block_count.toLocaleString()}개 추출 블록 · 이용가능일 ${doc.available_at || '미확인'}`,
        'muted',
      ),
    );
    const tools = el('div', null, 'block-tools');
    const select = el('select');
    select.setAttribute('aria-label', '추출 내용 종류');
    for (const [value, label] of [
      ['paragraph', '본문 문단'],
      ['table_candidate', '표 후보'],
      ['comment', '검토 메모'],
    ]) {
      const option = el('option', label);
      option.value = value;
      select.append(option);
    }
    select.value = kind;
    select.addEventListener('change', () => openDocument(id, select.value));
    const prev = el('button', '이전', 'quiet');
    prev.disabled = offset === 0;
    prev.addEventListener('click', () => openDocument(id, kind, Math.max(0, offset - 50)));
    const next = el('button', '다음', 'quiet');
    next.disabled = offset + 50 >= data.total;
    next.addEventListener('click', () => openDocument(id, kind, offset + 50));
    tools.append(select, prev, next);
    box.append(
      tools,
      el(
        'p',
        `총 ${data.total.toLocaleString()}개 중 ${data.total ? offset + 1 : 0}–${Math.min(offset + 50, data.total)}개 표시`,
        'field-help',
      ),
    );
    const find = el('form', null, 'document-filters');
    const input = el('input');
    input.type = 'search';
    input.placeholder = '이 문서에서 근거 검색';
    input.setAttribute('aria-label', '이 문서의 원문 검색어');
    const submit = el('button', '검색');
    find.append(input, submit);
    const list = el('div');
    const draw = (blocks) => {
      clear(list);
      for (const b of blocks) {
        const item = el('button', null, 'block-item');
        item.append(
          el('small', `${locationText(b)} · ${b.kind === 'table_candidate' ? '표 후보 · 미검수' : b.section}`),
          el('p', b.text.slice(0, 230) + (b.text.length > 230 ? '…' : '')),
        );
        item.addEventListener('click', () => openEvidence(b.id));
        list.append(item);
      }
      if (!blocks.length) list.append(el('p', '해당 내용이 없습니다.', 'muted'));
    };
    find.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const blocks = await api(`/api/search?source_id=${id}&q=${encodeURIComponent(input.value)}`);
        draw(blocks);
      } catch (err) {
        notice(err.message, true);
      }
    });
    box.append(find, list);
    draw(data.blocks);
    box.scrollIntoView({ behavior: 'auto', block: 'start' });
  } catch (error) {
    notice(error.message, true);
  }
}
async function init() {
  initUsage();
  for (const b of document.querySelectorAll('.nav-tab')) b.addEventListener('click', () => changeView(b.dataset.view));
  $('document-query').addEventListener('input', documentTable);
  $('document-filter').addEventListener('change', documentTable);
  try {
    await status();
    state.documents = await api('/api/documents');
    documentTable();
    changeView(location.hash === '#mvp' ? 'mvp' : location.hash === '#write' ? 'write' : 'cases');
  } catch (error) {
    notice(error.message, true);
  }
}
init();

const usdText = (n) =>
  '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 9 });
const tokensText = (n) => (n == null ? '미확인' : Number(n).toLocaleString('ko-KR'));
state.usageOffset = 0;
state.usageFormReady = false;
state.usageFilter = '';
function updateModelStatus(llm) {
  if (state.view === 'mvp') {
    $('model-status').textContent = '통합 MVP · 기본 처리 Python';
    return;
  }
  if (llm.provider?.active === 'terra') {
    $('model-status').textContent = 'GPT-6.1 Terra · ' + (llm.budget?.paused ? '호출 일시중지' : llm.provider.terra);
    return;
  }
  const labels = {
    paused: '호출 일시중지',
    safety_hold: '비용 안전중지',
    budget_disabled: '예산 설정 필요',
    budget_exhausted: '예산 소진',
    per_call_disabled: '회당 한도 0',
  };
  const sonnet = llm.ready
    ? 'Sonnet 5.5 연결 준비됨'
    : 'Sonnet 5.5 · ' +
      (llm.key_configured ? labels[llm.budget?.blocked_reason] || '설정 확인 필요' : '키·예산 설정 필요');
  $('model-status').textContent =
    llm.provider?.active === 'local' ? '로컬 LLM · ' + (llm.provider.local.model || '모델 미설정') : sonnet;
}
function metric(title, value, note) {
  const item = el('div', null, 'usage-metric');
  item.append(el('span', title), el('strong', value), el('small', note));
  return item;
}
function simpleTable(headers, rows) {
  const table = el('table');
  const head = el('thead');
  const h = el('tr');
  headers.forEach((t) => h.append(el('th', t)));
  head.append(h);
  table.append(head);
  const body = el('tbody');
  for (const values of rows) {
    const r = el('tr');
    for (const value of values) {
      const c = el('td');
      c.append(value instanceof Node ? value : document.createTextNode(String(value)));
      r.append(c);
    }
    body.append(r);
  }
  if (!rows.length) {
    const r = el('tr');
    const c = el('td', '아직 기록된 LLM 호출이 없습니다. 발췌 모드는 토큰을 사용하지 않습니다.');
    c.colSpan = headers.length;
    r.append(c);
    body.append(r);
  }
  table.append(body);
  return table;
}
async function loadUsage(forceSettings = false) {
  const q = new URLSearchParams({ offset: String(state.usageOffset), limit: '50' });
  if (state.usageFilter) q.set('run_id', state.usageFilter);
  const data = await api('/api/llm/usage?' + q);
  state.usage = data;
  if (forceSettings || !state.provider) loadProvider().catch((e) => notice(e.message, true));
  const t = data.totals,
    s = data.settings;
  const top = clear($('usage-overview'));
  const metrics = el('div', null, 'usage-metrics');
  metrics.append(
    metric(
      '확인된 총 토큰',
      tokensText(t.tokens.total_tokens),
      `입력 ${tokensText(t.tokens.total_input_tokens)} / 출력 ${tokensText(t.tokens.output_tokens)}`,
    ),
    metric('확인 사용량 기준 비용', usdText(t.observed_usd), `${t.usage_known_calls}회 사용량 확인`),
    metric(
      '진행·미확정 예약',
      usdText(t.pending_usd + t.uncertain_usd),
      `진행/미완료 ${usdText(t.pending_usd)} · 미확정 ${usdText(t.uncertain_usd)}`,
    ),
    metric('남은 예산', usdText(s.remaining_usd), `운영 상한 ${usdText(s.effective_limit_usd)}`),
  );
  top.append(metrics);
  const barBox = el('div', null, 'usage-budget-bar');
  const bar = el('progress');
  bar.max = 100;
  const percentage = s.effective_limit_usd > 0 ? (t.committed_usd / s.effective_limit_usd) * 100 : 0;
  bar.value = Math.min(100, percentage);
  bar.setAttribute('aria-label', '누적 비용과 예약의 예산 점유율');
  bar.classList.toggle('warning', s.warning_80_percent);
  barBox.append(
    el('span', `사용·예약 합계 ${usdText(t.committed_usd)} / ${usdText(s.effective_limit_usd)}`),
    bar,
    el('span', s.effective_limit_usd ? percentage.toFixed(1) + '%' : '유료 호출 비활성'),
  );
  top.append(barBox);
  const reasonLabels = {
    paused: '새 유료 호출이 일시중지되어 있습니다.',
    safety_hold: '사용량·비용 이상으로 신규 호출이 안전 중지됐습니다. 관리자 점검이 필요합니다.',
    budget_disabled: '.env 관리자 상한 또는 운영 한도가 0입니다.',
    budget_exhausted: '누적 사용·예약 비용이 한도에 도달했습니다.',
    per_call_disabled: '회당 한도가 0입니다.',
  };
  if (s.blocked_reason) top.append(el('div', reasonLabels[s.blocked_reason] || s.blocked_reason, 'usage-alert'));
  else if (s.warning_80_percent) top.append(el('div', '누적 사용·예약 비용이 한도의 80% 이상입니다.', 'usage-alert'));
  if (t.usage_unknown_calls)
    top.append(
      el(
        'div',
        `사용량 미확인 ${t.usage_unknown_calls}회는 0토큰으로 계산하지 않습니다. 예약을 유지하며 실제 소모량은 아직 알 수 없습니다.`,
        'usage-alert',
      ),
    );
  if (s.hold_reason) top.append(el('p', '점검 코드: ' + s.hold_reason, 'field-help'));
  const tokenRows = [
    ['일반 입력 (캐시 제외)', t.tokens.input_tokens],
    ['캐시 조회', t.tokens.cache_read_tokens],
    ['캐시 생성 · 5분', t.tokens.cache_write_5m_tokens],
    ['캐시 생성 · 1시간', t.tokens.cache_write_1h_tokens],
    ['캐시 생성 · 기간 미확인', t.tokens.cache_write_unknown_tokens],
    ['출력', t.tokens.output_tokens],
  ].map(([k, v]) => [k, tokensText(v)]);
  clear($('usage-token-breakdown')).append(simpleTable(['분류', '확인 토큰'], tokenRows));
  clear($('usage-daily')).append(
    simpleTable(
      ['날짜', '토큰', '확인 비용', '미정 예약'],
      data.daily.map((d) => [
        d.date,
        tokensText(d.tokens.total_tokens),
        usdText(d.observed_usd),
        usdText(d.pending_usd + d.uncertain_usd),
      ]),
    ),
  );
  const states = {
    reserved: '예약',
    dispatched: '응답 대기',
    completed: '응답 완료',
    completed_invalid: '결과 오류 · 비용 포함',
    unknown_cost: '응답 미확정',
    cancelled_before_send: '전송 전 취소',
    resolved_by_admin: '관리자 정산 · 공급자 기록 확인',
  };
  const calls = data.calls.map((c) => {
    const identity = el('div');
    identity.append(
      el('div', formatTime(c.created_at)),
      el('small', c.case_id || '독립 호출'),
      el('small', c.run_id, 'usage-run-id'),
    );
    const statusCell = el('div');
    statusCell.append(el('div', states[c.state] || c.state), el('small', c.model));
    if (c.stage === 'AG08') statusCell.append(el('small', 'AG08 · 인터뷰 규칙 추출'));
    if (c.attempt) statusCell.append(el('small', `시도 ${c.attempt}`));
    if (c.error_code) statusCell.append(el('small', c.error_code));
    const n = c.tokens;
    const cache =
      n.cache_read_tokens == null
        ? '미확인'
        : `조회 ${tokensText(n.cache_read_tokens)} / 생성 ${tokensText((n.cache_write_5m_tokens || 0) + (n.cache_write_1h_tokens || 0) + (n.cache_write_unknown_tokens || 0))}`;
    const cost = el('div');
    cost.append(el('div', c.observed_cost_usd == null ? '비용 미확정' : usdText(c.observed_cost_usd)));
    const detail = el('details');
    detail.append(
      el('summary', '예약·단가'),
      el(
        'p',
        `최대 예약 ${usdText(c.reserved_usd)} · 입력 추정 ${tokensText(c.input_estimate)} · 입력 예약 상한 ${tokensText(c.input_ceiling)} · 출력 상한 ${tokensText(c.output_ceiling)}`,
      ),
    );
    if (c.rates) detail.append(el('p', '단가: USD / 백만 토큰'), el('pre', JSON.stringify(c.rates, null, 2)));
    if (c.settings_revision != null)
      detail.append(
        el('p', `설정 버전 ${c.settings_revision} · 당시 누적 상한 ${usdText(c.limit_at_reservation_usd)}`),
      );
    if (c.accounting_issue) detail.append(el('p', c.accounting_issue));
    if (c.resolution)
      detail.append(
        el(
          'p',
          `관리자 정산 ${formatTime(c.resolution.resolved_at)} · ${c.resolution.resolved_by} · 원 예약 ${usdText(c.resolution.previous_reserved_usd)}`,
        ),
        el('p', '근거: ' + c.resolution.evidence),
        el('p', '이유: ' + c.resolution.reason),
      );
    cost.append(detail);
    return [
      identity,
      statusCell,
      c.state === 'cancelled_before_send' ? '미전송' : tokensText(n.input_tokens),
      c.state === 'cancelled_before_send' ? '미전송' : cache,
      c.state === 'cancelled_before_send' ? '미전송' : tokensText(n.output_tokens),
      cost,
    ];
  });
  clear($('usage-calls')).append(
    simpleTable(['시각·실행', '상태·모델', '일반 입력', '캐시 입력', '출력', '비용 (USD)'], calls),
  );
  $('usage-prev').disabled = state.usageOffset === 0;
  $('usage-next').disabled = state.usageOffset + 50 >= data.filtered_calls;
  $('usage-page').textContent =
    `${data.filtered_calls ? state.usageOffset + 1 : 0}–${Math.min(state.usageOffset + 50, data.filtered_calls)} / ${data.filtered_calls}회`;
  $('usage-filter-summary').textContent = data.run_totals
    ? `선택 실행: 확인 토큰 ${tokensText(data.run_totals.tokens.total_tokens)}, 확인 비용 ${usdText(data.run_totals.observed_usd)}, 미완료/미확정 예약 ${usdText(data.run_totals.pending_usd + data.run_totals.uncertain_usd)}. 위 누적 예산은 전체 기록 기준입니다.`
    : '재시도는 각각 별도 행입니다. 실패한 결과도 소모된 토큰과 비용에 포함됩니다.';
  $('usage-admin').textContent =
    `.env 관리자 누적 상한 ${usdText(s.admin_ceiling_usd)}, 출력 상한 ${tokensText(s.max_output_ceiling)}토큰. 운영 한도를 높이려면 먼저 .env 상한 변경 후 컨테이너를 재생성하세요. 값이 비어 있으면 관리자 설정을 따릅니다.`;
  if (forceSettings || !state.usageFormReady) {
    $('usage-limit').value = s.limit_usd ?? '';
    $('usage-limit').max = String(s.admin_ceiling_usd);
    $('usage-per-call').value = s.per_call_limit_usd ?? '';
    $('usage-output').value = s.max_output_tokens ?? '';
    $('usage-output').max = String(s.max_output_ceiling);
    $('usage-pause').checked = !!s.paused;
    state.usageRevision = s.revision;
    state.usageFormReady = true;
  }
  const history = clear($('usage-policy-history'));
  if (!data.settings_history.length)
    history.append(el('p', '아직 화면에서 변경한 한도 설정이 없습니다.', 'field-help'));
  for (const h of data.settings_history) {
    const r = JSON.parse(h.payload).requested;
    history.append(el('p', `${formatTime(h.created_at)} · ${r.operator} · ${r.reason}`, 'field-help'));
  }
  if (state.status) {
    state.status.llm = {
      ...data.configuration,
      provider: state.provider || state.status.llm.provider,
      budget: s,
      ready: !!data.configuration.key_configured && s.can_request,
    };
    updateModelStatus(state.status.llm);
  }
}
function writerAuth(settings, refresh = () => {}) {
  return subscriptionAccess(
    settings.terra,
    (value) => {
      settings.terra = value;
      if (state.status?.llm) {
        state.status.llm.provider = settings;
        updateModelStatus(state.status.llm);
      }
      refresh();
    },
    '/api/llm/terra/',
  );
}
function writerNotice(provider, caseId) {
  if (provider !== 'terra') return true;
  return confirm(
    caseId +
      ' 보고서를 GPT-6.1 Terra로 작성할까요?\n해당 호와 직전 호에서 추출한 문단·수치, 작성 지침서, 이전 분기 예시와 보고서가 ChatGPT로 전송됩니다. 외부 전송이 허용된 자료인지 확인하세요. 구독 한도가 적용됩니다.',
  );
}
async function loadProvider() {
  const p = await api('/api/llm/provider');
  state.provider = p;
  const box = clear($('provider-status'));
  const local = p.local;
  const health = local.health || {};
  box.append(
    el(
      'p',
      '현재 공급자: ' +
        p.labels[p.active] +
        (p.updated_by ? ` · ${p.updated_by} · ${formatTime(p.updated_at)}` : ' · 기본값(.env)'),
      'field-help',
    ),
    el(
      'p',
      local.configured
        ? `로컬 LLM: ${local.model} @ ${local.host} · 키 ${local.key_configured ? '설정됨' : '없음'} · 응답 대기 ${local.timeout_seconds}초 · 상태: ${health.message || '확인 안 함'}`
        : '로컬 LLM: .env에 KHMP_LOCAL_LLM_ENDPOINT·KHMP_LOCAL_LLM_MODEL을 설정해야 고를 수 있습니다.',
      local.configured && health.reachable && health.model_available ? 'field-help' : 'usage-alert',
    ),
  );
  box.append(writerAuth(p));
  $('provider-terra').disabled = p.terra === '로컬 접속 전용';
  $('provider-' + p.active).checked = true;
  $('provider-local').disabled = !local.configured;
  if (state.status?.llm) {
    state.status.llm.provider = p;
    updateModelStatus(state.status.llm);
  }
}
function initUsage() {
  $('provider-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const choice = document.querySelector('input[name="provider"]:checked')?.value;
    const button = $('provider-save');
    button.disabled = true;
    try {
      await api('/api/llm/provider', {
        provider: choice,
        operator: $('provider-operator').value,
        reason: $('provider-reason').value,
        expected_revision: state.provider?.revision ?? 0,
      });
      $('provider-reason').value = '';
      await loadProvider();
      notice('공급자를 저장했습니다. 새로 만드는 실행부터 적용됩니다.');
    } catch (err) {
      notice(err.message, true);
    } finally {
      button.disabled = false;
    }
  });
  $('refresh-usage').addEventListener('click', () => loadUsage(true).catch((e) => notice(e.message, true)));
  $('usage-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    state.usageFilter = $('usage-run-filter').value.trim();
    state.usageOffset = 0;
    loadUsage().catch((err) => notice(err.message, true));
  });
  $('usage-prev').addEventListener('click', () => {
    state.usageOffset = Math.max(0, state.usageOffset - 50);
    loadUsage().catch((e) => notice(e.message, true));
  });
  $('usage-next').addEventListener('click', () => {
    state.usageOffset += 50;
    loadUsage().catch((e) => notice(e.message, true));
  });
  $('usage-settings').addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = $('usage-save');
    button.disabled = true;
    try {
      await api('/api/llm/settings', {
        limit_usd: $('usage-limit').value || null,
        per_call_limit_usd: $('usage-per-call').value || null,
        max_output_tokens: $('usage-output').value ? Number($('usage-output').value) : null,
        paused: $('usage-pause').checked,
        expected_revision: state.usageRevision,
        operator: $('usage-operator').value,
        reason: $('usage-reason').value,
      });
      $('usage-reason').value = '';
      await loadUsage(true);
      notice('한도 설정을 저장했습니다. 사용량과 기존 예약은 초기화하지 않았습니다.');
    } catch (err) {
      notice(err.message, true);
    } finally {
      button.disabled = false;
    }
  });
  setInterval(() => {
    if (state.view === 'usage' && !document.hidden) loadUsage().catch((e) => notice(e.message, true));
  }, 5000);
}

function focusUsage(runId) {
  state.usageFilter = runId;
  state.usageOffset = 0;
  $('usage-run-filter').value = runId;
  changeView('usage');
}

// R-02 (A-9 rehearsal): operators retyped their ID in every "…입력자" field (about 20 times per
// session). Remember the last value in this browser and fill empty operator fields when they appear.
// Only fields whose label ends in "입력자" (who typed it) are filled; respondent/owner fields are not.
const OPERATOR_KEY = 'khmp-operator-id';
function operatorLabel(input) {
  return input instanceof HTMLInputElement && (input.labels?.[0]?.textContent.trim().endsWith('입력자') ?? false);
}
function rememberedOperator() {
  try {
    return localStorage.getItem(OPERATOR_KEY) || '';
  } catch {
    return '';
  }
}
document.addEventListener(
  'change',
  (event) => {
    const input = event.target;
    if (!operatorLabel(input) || !input.value.trim()) return;
    try {
      localStorage.setItem(OPERATOR_KEY, input.value.trim());
    } catch {
      /* storage unavailable: nothing to remember */
    }
  },
  true,
);
function fillOperators(root = document) {
  const value = rememberedOperator();
  if (!value) return;
  for (const input of root.querySelectorAll('input:not([type]), input[type=text]')) {
    if (input.value || document.activeElement === input || !operatorLabel(input)) continue;
    input.value = value;
  }
}
// Screens reset forms by assigning values (no DOM mutation), so also fill right before a click
// on a button: native required-field validation runs before any submit handler.
document.addEventListener(
  'click',
  (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (button) fillOperators(button.closest('form, section, .paper') || document);
  },
  true,
);
new MutationObserver(() => fillOperators()).observe(document.body, { childList: true, subtree: true });

// R-04 (A-9 rehearsal): save results appear in a notice at the top of each screen, invisible while
// working further down. Repeat the notice in a toast when the notice itself is off screen.
window.khmpToast = function (notice) {
  if (!notice || notice.hidden) return;
  const box = notice.getBoundingClientRect();
  if (box.top >= 0 && box.bottom <= window.innerHeight) return;
  let toast = document.getElementById('khmp-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'khmp-toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
  }
  toast.textContent = notice.textContent;
  toast.className = notice.classList.contains('error') ? 'error' : '';
  toast.hidden = false;
  clearTimeout(window.khmpToast.timer);
  window.khmpToast.timer = setTimeout(() => (toast.hidden = true), notice.classList.contains('error') ? 10000 : 6000);
};

// R-10 (A-9 rehearsal): typing or following a link with only a different #hash did not switch tabs.
const HASH_VIEWS = { '#mvp': 'mvp', '#write': 'write' };
window.addEventListener('hashchange', () => {
  const view = HASH_VIEWS[location.hash] || (location.hash ? null : 'cases');
  if (view && view !== state.view) changeView(view);
});
