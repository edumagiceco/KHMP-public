import { previewFile } from './preview.js?v=1';
import { endpoint, request } from './client.js?v=recover1';
import { pdfImage } from './reader.js';
// Store a run reference and synthetic issue settings, never the PDF contents or full drafts.

const variants = { A: '12월호', B: '12월 정정호', C: '12월호 · 장기 표 누락', D: '직접 설정한 지수' };
const statusNames = {
  preview: '검토 전',
  running: '분석 중',
  held: '판단 보류',
  failed: '작성 중단',
  ready: '검토 대기',
  approved: '승인 완료',
};
const sample = (kind, value, number) => endpoint('report/sample', { kind, ...(kind === 'D' ? { value, number } : {}) });
const pageUrl = (id, doc) => endpoint('report/page', { id, doc });
const statusUrl = (id) => endpoint('report/status', { id });
const format = (n) => Number(n).toFixed(2);
const isEditable = (role) => role !== '검토자';

async function exportDoc(job) {
  const blob = await request(endpoint('report/export'), { id: job.id, revision: job.report.revision }, true);
  return previewFile(blob, '유럽_변환시장_분석_' + (job.report.version || '검토용') + '.hwpx');
}

export function createReportWorkbench({ esc, toast, role, latest, nextVersion, publish, health }) {
  const sessionKey = 'ai4pm.php.report.' + health.storageId;
  const examples = health.reportMode === 'examples';

  const write = () => isEditable(role());
  const root = () => document.getElementById('report');
  const button = (name, label, style = '', enabled = true, more = '') =>
    `<button data-r="${name}" class="${style}" ${enabled ? '' : 'disabled'} ${more}>${esc(label)}</button>`;
  const initial = () => ({
    kind: 'A',
    value: '30.70',
    number: '41',
    doc: 'Y',
    page: 1,
    source: '',
    uploading: false,
    job: null,
    old: null,
    comparing: false,
    edits: null,
    reason: '',
    error: '',
    pending: '',
  });
  let state = initial(),
    poll,
    generation = 0;
  function remember(job) {
    state.job = job;
    sessionStorage.setItem(
      sessionKey,
      JSON.stringify({
        id: job.id,
        kind: state.kind,
        value: state.value,
        number: state.number,
        previous: state.previous,
      }),
    );
  }
  function sourceImage() {
    const { job, doc, page, source } = state;
    const src = job.docs.find((d) => d.doc === doc);
    const ref = src.evidence.find((e) => e.id === source);
    let marker = '';
    if (ref?.box && ref.page === page) {
      const [x, y, x2, y2] = ref.box.map((n) => Number(n) * 100);
      marker = `<span class="r-marker" style="left:${x}%;top:${y}%;width:${x2 - x}%;height:${y2 - y}%"></span>`;
      if (ref.cellBox) {
        const [l, t, r, b] = ref.cellBox.map((n) => Number(n) * 100);
        marker += `<span class="r-cell" style="left:${l}%;top:${t}%;width:${r - l}%;height:${b - t}%"></span>`;
      }
    }
    return `<div class="r-image"><img width="560" height="720" aria-busy="true" alt="${esc(src.title)} ${page}쪽">${marker}</div>`;
  }
  async function renderSource(container) {
    const image = container.querySelector('.r-image img');
    if (!image) return;
    const { job, doc, page } = state;
    try {
      const file = await request(pageUrl(job.id, doc), null, true);
      if (!image.isConnected) return;
      const url = await pdfImage(file, page);
      if (!image.isConnected) return;
      image.src = url;
      image.setAttribute('aria-busy', 'false');
    } catch {
      const warning = document.createElement('div');
      warning.className = 'alert';
      warning.setAttribute('role', 'alert');
      warning.textContent = '원문을 표시할 수 없습니다. 새로고침한 후 자료를 다시 선택하세요.';
      image.parentNode?.replaceWith(warning);
    }
  }
  function paper() {
    const { job, doc, page, source } = state;
    if (!job) return '';
    const src = job.docs.find((d) => d.doc === doc);
    const ref = src.evidence.find((e) => e.id === source);
    return `<div class="r-tools">
      <div class="r-tabs">${job.docs.map((d, i) => button('doc', i ? '최신호' : '이전호', 'compact', true, `data-doc="${esc(d.doc)}" aria-pressed="${doc === d.doc}"`)).join('')}</div>
      <div class="r-pager">${button('prev', '‹', 'compact', page > 1, 'aria-label="이전 쪽"')} ${page} / ${src.pages}
      ${button('next', '›', 'compact', page < src.pages, 'aria-label="다음 쪽"')}${button('zoom', '확대', 'compact')}</div></div>
      ${ref ? `<div class="r-quote" aria-live="polite"><b>[${esc(ref.id)}] ${esc(src.date)} · ${page}쪽</b> ${esc(ref.text)}</div>` : ''}
      <div class="r-sheet">${sourceImage()}</div>
      <small class="r-meta">${esc(src.title)}　${esc(src.date)} · ${src.pages}쪽</small>`;
  }
  function citations(ids) {
    return ids
      .map((id) => {
        for (const [index, doc] of state.job.docs.entries()) {
          const ref = doc.evidence.find((item) => item.id === id);
          if (ref) {
            const topic = { supply: '공급', demand: '수요', stock: '재고' }[ref.topic] || ref.id;
            const label = `${index ? '최신' : '이전'} ${ref.page}쪽 ${ref.kind === 'table' ? '표 ' + ref.number : topic}`;
            return button(
              'source',
              label,
              'r-ref',
              true,
              `data-id="${esc(id)}" title="${esc(ref.text)}" aria-pressed="${state.source === id}"`,
            );
          }
        }
        return '<span class="tag warn">원문 확인 필요</span>';
      })
      .join(' ');
  }
  function controls() {
    const { job, kind, value, number, pending, uploading, edits } = state;
    const locked = !write() || !!pending || job?.state === 'running' || !!edits;
    const disabled = locked ? 'disabled' : '';
    return `<div class="r-choose">
      <span>이전호 <b>5월호</b></span><span aria-hidden="true">→</span>
      <label>최신호 <select id="rKind" ${disabled}>
      ${Object.entries({ ...variants, file: '파일로 불러오기' })
        .map(([key, label]) => `<option value="${key}" ${kind === key ? 'selected' : ''}>${label}</option>`)
        .join('')}</select></label>
      ${kind === 'D' ? `<label>장기 지수 <input id="rValue" required type="number" min="1" max="99" step="0.01" value="${esc(value)}" ${disabled}></label><label>표 번호 <input id="rNumber" required type="number" min="34" max="99" value="${esc(number)}" ${disabled}></label>${button('generate', 'PDF 만들기', 'compact', !locked)}` : ''}
      ${
        kind !== 'file' && !(kind === 'D' && !job)
          ? `<div class="r-links"><a href="${sample('MAY')}" download="5월호.pdf">이전 PDF ↓</a>
        <a href="${esc(sample(kind, value, number))}" download="12월호.pdf">최신 PDF ↓</a></div>`
          : ''
      }
      ${button('files', uploading ? '예제 선택' : 'PDF 직접 등록', 'compact', !locked)}
    </div>
    ${
      uploading
        ? `<form class="r-files">
        <small>이 화면에서 내려받은 합성 PDF만 등록하세요. 각 3MB, 12쪽까지 지원합니다.</small>
        <label>이전 정보지<input type="file" id="rFirst" required accept=".pdf" ${disabled}></label>
        <label>최신 정보지<input type="file" id="rSecond" required accept=".pdf" ${disabled}></label>
        <button class="primary" ${disabled}>두 PDF 확인</button>
      </form>`
        : ''
    }`;
  }
  function preview() {
    const job = state.job;
    const canRun = write() && (examples || !!job.model) && !!job.token;
    const caption = examples ? '예시 보고서 열기' : '실시간 AI 보고서 작성';
    const notice = examples
      ? '원문에서 지수와 표 위치를 새로 읽고, 공급 공지에 맞는 예시 문안을 불러옵니다. 외부 AI 호출이나 비용은 발생하지 않습니다.'
      : '작성 버튼을 누르면 합성 문단과 표를 OpenAI API로 전송합니다. 보고서마다 최대 3회 요청하며 서버 운영자에게 과금됩니다. 세션당 하루 ' +
        esc(health.sessionLimit) +
        '건까지 작성할 수 있습니다. 직접 편집한 내용은 보내지 않습니다.';
    return `<h2>두 호를 대조할 준비가 됐습니다</h2>
      <p>유럽 변환시장의 2029년 장기 전망을 분석합니다. ${examples ? '기존 보고서와 정정호의 판단을 비교해 보세요.' : 'AI가 비교할 표를 고르고 공급 상황과 판단 근거를 한국어로 정리합니다.'}</p>
      <div class="r-docs">${job.docs
        .map(
          (doc, i) => `<button data-r="doc" data-doc="${esc(doc.doc)}">
        <small>${i ? '최신' : '이전'} 정보지　${doc.pages}쪽</small>
        <b>${esc(doc.title)}</b>
        <small>${esc(doc.date)}　파일 지문 ${esc((doc.sha256 || doc.hash).slice(0, 10))}</small></button>`,
        )
        .join('')}</div>
      <p class="r-consent">${!write() ? '작성자 역할에서 보고서 작성을 시작하세요.' : !examples && !job.model ? '모델 설정을 확인하세요.' : notice}</p>
      ${job.token ? button('run', caption, 'primary r-start', canRun) : button('retry', '확인 만료 · 자료 다시 읽기', 'primary r-start', write())}
      <small class="r-meta">검토자가 승인한 요약만 구매안에 반영됩니다.</small>`;
  }
  function comparison(report) {
    const c = report.comparison;
    const d = Number(c.after) - Number(c.before);
    return `<div class="ux-verdict"><strong>${d === 0 ? '두 호의 장기 전망 지수가 같습니다.' : '장기 전망 지수가 ' + format(Math.abs(d)) + '포인트 ' + (d > 0 ? '상승했습니다.' : '하락했습니다.')}</strong><p>2029년 유럽 변환시장 전망 · 두 발행호의 합성 지수입니다. 표와 원문을 대조하세요.</p></div><div class="r-values">
      <div><small>5월호 장기 지수</small><b>${format(c.before)}</b>${citations(c.refs.slice(0, 1))}</div>
      <div><small>비교호 장기 지수</small><b>${format(c.after)}</b>${citations(c.refs.slice(1))}</div>
      <div><small>지수 차이</small><b>${esc(c.delta)}</b><small>비교호 − 5월호 · 포인트</small></div>
    </div>`;
  }
  function result() {
    const { job, old, comparing, edits, reason } = state;
    const report = job.report,
      approved = job.state === 'approved',
      editing = !!edits && write();
    const approvedCurrent = approved && latest()?.reportId === job.id;
    const paired = comparing && old;
    return `<div class="spread"><h2>유럽 변환시장 전망</h2>
      <div class="row">${old ? button('compare', paired ? '원문 대조' : '이전 결과 비교', 'compact') : ''}
      ${button('export', approved ? '승인본 한글 미리보기' : '검토본 한글 미리보기', 'compact', !edits)}</div></div>
      ${comparison(report)}
      ${paired ? `<div class="r-pair"><b>이전 승인 ${esc(old.report.version)} · ${esc(old.report.comparison.delta)}</b><b>이번 보고서 · ${esc(report.comparison.delta)}</b></div>` : ''}
      ${report.sections
        .map((group, i) => {
          const before = paired?.report?.sections.find((s) => s.id === group.id);
          return `<div class="r-section"><h3>${esc(group.title)}</h3>
          <div class="${paired ? 'r-pair' : ''}">
            ${paired ? `<p class="r-old">${esc(before?.text || '이전 문단 없음')}</p>` : ''}
            <div>${editing ? `<textarea maxlength="175" data-section="${i}" aria-label="${esc(group.title)}" rows="4">${esc(edits[i])}</textarea>` : `<p>${esc(group.text)}</p>`}
            ${citations(group.refs)}</div>
          </div></div>`;
        })
        .join('')}
      ${
        job.history?.length
          ? `<details><summary>수정·승인 이력 ${job.history.length}건</summary>
        ${job.history
          .map(
            (
              record,
              i,
            ) => `<div class="r-section"><b>${record.action === 'review' ? '본문 수정' : '승인'} · ${esc(record.role)}</b>
          <p>${esc(record.reason)}</p>
          ${record.previous.sections
            .map((before, j) => {
              const after = (job.history[i + 1]?.previous || report).sections[j];
              return before.text === after.text
                ? ''
                : `<p><small>${esc(before.title)} · 이전</small><br>${esc(before.text)}</p><p><small>수정 후</small><br>${esc(after.text)}</p>`;
            })
            .join('')}</div>`,
          )
          .join('')}</details>`
          : ''
      }
      ${report.reason ? `<p class="r-meta">검토 기록　${esc(report.reason)}</p>` : ''}
      ${editing ? `<small>표의 수치는 고정됩니다. 각 문단은 숫자 없이 한국어로 6~175자까지 수정하세요.</small>` : ''}
      ${editing || (!approved && role() !== '작성자') ? `<label>${editing ? '수정' : '승인'} 사유<input id="rReason" maxlength="160" placeholder="검토한 근거와 사유를 적으세요" value="${esc(reason)}"></label>` : ''}
      <div class="actions">${
        editing
          ? button('save', '수정 반영 및 재검산', 'primary') + button('discard', '취소')
          : approved
            ? button('edit', '수정본 만들기', '', write()) +
              (approvedCurrent
                ? '<a class="btn primary" href="#2">구매안에서 승인 내용 확인 ↗</a>'
                : '<small>과거 승인본입니다. 구매안에는 가장 최근 승인이 적용됩니다.</small>')
            : button('edit', '본문 수정', '', write()) +
              button('approve', '보고서 승인', 'primary', role() !== '작성자' && !edits)
      }
      </div>
      ${!approved && role() === '작성자' && !edits ? '<small>검토자 역할로 바꾸면 승인할 수 있습니다.</small>' : ''}
      ${!editing && edits ? '<small>작성자의 미저장 수정이 있습니다. 작성자 역할에서 반영하거나 취소하세요.</small>' : ''}
      <small class="r-meta">인용을 누르면 원문 위치를 확인할 수 있습니다. 30분간 사용하지 않으면 세션이 만료됩니다.</small>`;
  }

  function content() {
    const { job, pending } = state;
    if (pending) return `<div class="r-wait" role="status">${esc(pending)}</div>`;
    if (!job) {
      if (!write()) return '<p>작성자에게 분석을 요청하세요.</p>';
      if (state.uploading)
        return '<h2>정보지 직접 등록</h2><p>내려받은 5월호와 12월호를 차례로 선택하고 두 PDF 확인을 누르세요.</p>';
      if (state.kind === 'D')
        return '<h2>장기 전망표 바꾸기</h2><p>새 지수와 표 번호를 입력하고 PDF를 만드세요. 변경한 표와 원문이 분석에 반영됩니다.</p>';
      return button('retry', '예제 다시 열기');
    }
    if (job.state === 'running')
      return `<div class="r-wait" role="status">${esc(job.stage)}</div>
      <p>표를 고른 이유와 수급 판단을 정리합니다. 이 화면을 벗어나도 같은 탭에서 다시 볼 수 있습니다.</p>
      ${state.error ? button('sync', '상태 다시 확인') + ' ' + button('retry', '자료 다시 선택', '', write()) : ''}`;
    if (job.state === 'preview') return preview();
    if (job.state === 'ready' || job.state === 'approved') return result();
    return `<h2>${esc(statusNames[job.state])}</h2>
      <div class="alert" role="alert">${esc(job.error || job.stage)}</div>
      <p>기존 승인본은 유지됩니다. 원문을 확인하고 최신호를 다시 선택하세요.</p>
      ${button('retry', '다시 확인', '', write())}`;
  }
  function draw() {
    const panel = root();
    if (!panel) return;
    const { job, pending, error } = state;
    const model = job ? job.model : health.reportModel;
    const current = latest();
    const old = current?.reportId && current.reportId !== job?.id;
    const modelLabel = examples
      ? '예시 체험'
      : job?.report
        ? state.restored
          ? '이전 실행'
          : '실시간 생성'
        : job?.state === 'running'
          ? '요청 모델'
          : '설정 모델';
    const status =
      job && job.state !== 'preview'
        ? `<div class="r-progress">
      <b>${esc(job.report?.version || '')} ${esc(statusNames[job.state])}</b>
      <span>${job.state === 'held' || statusNames[job.state] === job.stage ? '' : esc(job.stage)}</span><small>실행 ${esc(job.id)} · 모델 요청 ${job.calls}회 · ${Number(job.seconds).toFixed(1)}초</small></div>`
        : '';
    const html = `<div class="spread"><h1>AI 시장분석 보고서</h1>
      <div class="row">${old && job?.state !== 'running' ? button('last', current.id + ' 승인본 ↓', 'compact') : ''}
      <span class="tag ${model ? '' : 'warn'}">${examples ? '예시 체험 · AI 호출 없음' : model ? modelLabel + ' · ' + esc(model) : '모델 미설정'}</span></div></div>
      ${controls()}
      ${error ? `<div role="alert" class="alert">${esc(error)} ${job?.state === 'preview' ? button('retry', '자료 다시 확인', 'compact', write()) : ''}</div>` : ''}
      ${status}`;
    panel.querySelector('.r-head').innerHTML = html;
    panel.querySelector('.r-body').innerHTML = content();
    const pane = panel.querySelector('.r-paper');
    const signature = [job?.id, state.doc, state.page, state.source].join('.');
    if (pane.dataset.paper !== signature) {
      pane.innerHTML = paper();
      renderSource(pane);
      pane.dataset.paper = signature;
    }
    pane.inert = !!pending;
    if (pending) panel.querySelectorAll('.r-head button').forEach((el) => (el.disabled = true));
    if (error) panel.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' });
  }
  function show(job) {
    remember(job);
    draw();
    if (job.state === 'running') {
      clearTimeout(poll);
      poll = setTimeout(() => refresh(true), 400);
    }
  }
  async function action(label, fn) {
    if (state.pending) return;
    const active = generation;
    state.error = '';
    state.pending = label;
    if (label) draw();
    try {
      await fn(() => active === generation);
    } catch (error) {
      if (active !== generation) return;
      state.error =
        error.message === 'Failed to fetch' ? '서버 연결이 끊겼습니다. 실행 상태를 다시 확인하세요.' : error.message;
      if (!root()) toast(state.error);
    } finally {
      if (active === generation) {
        state.pending = '';
        draw();
      }
    }
  }
  async function refresh(step = false) {
    const id = state.job?.id;
    if (!id) return;
    await action('', async (valid) => {
      if (step && !examples && document.body.classList.contains('guided'))
        throw Error('진행 중인 AI 요청을 멈췄습니다. 체험 종료 후 상태를 확인하세요.');
      const job = step ? await request(endpoint('report/step'), { id }) : await request(statusUrl(id));
      if (valid() && id === state.job?.id) show(job);
    });
  }
  async function prepare(files) {
    if (!write() || state.pending) return;
    generation++;
    clearTimeout(poll);
    sessionStorage.removeItem(sessionKey);
    Object.assign(state, {
      job: null,
      doc: 'Y',
      page: 1,
      source: '',
      old: null,
      comparing: false,
      reason: '',
      edits: null,
    });
    await action('두 정보지의 본문과 표를 읽고 있습니다.', async (valid) => {
      const form = new FormData();
      const [a, b] =
        files ||
        (await Promise.all([
          request(sample('MAY'), null, true),
          request(sample(state.kind, state.value, state.number), null, true),
        ]));
      if (!valid()) return;
      form.append('first', a, 'first.pdf');
      form.append('second', b, 'second.pdf');
      const job = await request(endpoint('report/preview'), form);
      if (!valid()) return;
      state.uploading = false;
      state.previous = null;
      state.restored = false;
      remember(job);
    });
  }
  async function selectVariant(kind) {
    state.kind = kind;
    state.uploading = false;
    if (kind === 'file' || kind === 'D') {
      state.uploading = kind === 'file';
      state.job = null;
      state.error = '';
      sessionStorage.removeItem(sessionKey);
      draw();
    } else await prepare();
  }
  function highlight(id) {
    for (const doc of state.job.docs) {
      const item = doc.evidence.find((e) => e.id === id);
      if (item) {
        Object.assign(state, { doc: doc.doc, page: item.page, source: id });
        break;
      }
    }
    draw();
    const sheet = root().querySelector('.r-sheet');
    const marker = sheet.querySelector('.r-marker');
    if (marker) {
      sheet.scrollTop = marker.offsetTop - (sheet.clientHeight - marker.offsetHeight) / 2;
      marker.scrollIntoView({ block: 'nearest' });
    }
    if (window.innerWidth < 1000) root().querySelector('.r-paper').scrollIntoView({ block: 'start' });
  }
  async function previous(id) {
    if (!id) return;
    const old = await request(statusUrl(id)).catch(() => null);
    if (old?.state === 'approved') return old;
  }
  async function handle(e) {
    const target = e.target.closest('[data-r]');
    if (!target || target.disabled || state.pending) return;
    const { r, id, doc } = target.dataset;
    const { job } = state;
    switch (r) {
      case 'retry':
        return state.kind === 'file' ? selectVariant('file') : prepare();
      case 'sync':
        return refresh();
      case 'files':
        return selectVariant(state.uploading ? 'A' : 'file');
      case 'generate': {
        const fields = [root().querySelector('#rValue'), root().querySelector('#rNumber')];
        if (!fields.every((el) => el.reportValidity())) return;
        return prepare();
      }
      case 'zoom': {
        const d = document.querySelector('dialog');
        d.innerHTML = `<div class="spread"><h2>원문 확대 · ${state.page}쪽</h2><button data-a="close">닫기</button></div>${sourceImage()}`;
        d.showModal();
        renderSource(d);
        return;
      }
      case 'source':
        return highlight(id);
      case 'doc':
        Object.assign(state, { doc, page: 1, source: '' });
        break;
      case 'prev':
      case 'next':
        state.page += r === 'prev' ? -1 : 1;
        state.source = '';
        break;
      case 'compare':
        state.comparing = !state.comparing;
        break;
      case 'edit':
        state.edits = job.report.sections.map((group) => group.text);
        state.reason = '';
        break;
      case 'discard':
        state.edits = null;
        state.reason = '';
        break;
      case 'run':
        return action('분석을 요청하고 있습니다.', async (valid) => {
          const prev = latest()?.reportId;
          const result = await request(endpoint('report/run'), { id: job.id, token: job.token, previous: prev });
          if (!valid()) return;
          state.previous = prev;
          const old = await previous(prev);
          if (!valid()) return;
          state.old = old;
          show(result);
        });
      case 'approve':
      case 'save': {
        const reason = state.reason.trim();
        if (!reason) {
          const field = root().querySelector('#rReason');
          field.focus();
          toast('사유를 입력하세요.');
          return;
        }
        const approving = r === 'approve';
        const version = nextVersion();
        return action(
          approving ? '승인본을 보존하고 있습니다.' : '수정한 문장을 다시 검산하고 있습니다.',
          async (valid) => {
            const updated = await request(endpoint(approving ? 'report/approve' : 'report/review'), {
              id: job.id,
              revision: job.report.revision,
              role: role(),
              reason,
              ...(approving ? { version } : { texts: state.edits }),
            });
            if (!valid()) return;
            if (job.state === 'approved' && !approving) {
              state.old = job;
              state.previous = job.id;
            }
            remember(updated);
            state.edits = null;
            state.reason = '';
            if (approving) {
              const { comparison: c, sections } = updated.report;
              const summary = `유럽 변환시장 장기 지수 ${format(c.before)} → ${format(c.after)} (${c.delta}). ${sections[0].text}`;
              publish(
                summary,
                reason,
                [examples ? 'PDF 검산 · 예시 문안' : 'AI PDF 분석 · ' + updated.model, '실행 ' + updated.id],
                {
                  reportId: updated.id,
                },
              );
            } else toast('수정 사항을 반영했습니다. 승인 전에 다시 확인하세요.');
          },
        );
      }
      case 'export':
        return action('한글 문서를 만들고 있습니다.', () => exportDoc(job));
      case 'last':
        return action('이전 승인본을 불러오고 있습니다.', () => exportApproved(latest()));
    }
    draw();
  }
  function inputs(e) {
    const el = e.target;
    if (el.dataset.section != null) state.edits[el.dataset.section] = el.value;
    if (el.id === 'rReason') state.reason = el.value;
    if (el.id === 'rValue' || el.id === 'rNumber') {
      state[el.id === 'rValue' ? 'value' : 'number'] = el.value;
      if (state.job) {
        // Reconfirm edited parameters before enabling a run against the new PDF.
        state.job = null;
        sessionStorage.removeItem(sessionKey);
        root().querySelector('.r-links')?.remove();
        root().querySelector('.r-head .tag').textContent = examples
          ? '예시 체험 · AI 호출 없음'
          : '설정 모델 · ' + health.reportModel;
        root().querySelector('.r-progress')?.remove();
        root().querySelector('.r-paper').innerHTML = '';
        root().querySelector('.r-body').innerHTML = content();
      }
    }
  }
  function mount(article) {
    article.innerHTML =
      '<div id="report"><div class="r-head"></div><div class="r-work"><div class="r-paper"></div><section class="r-body"></section></div></div>';
    const app = root();
    app.addEventListener('click', handle);
    app.addEventListener('input', inputs);
    app.addEventListener('change', (e) => {
      if (e.target.id === 'rKind') selectVariant(e.target.value);
    });
    app.addEventListener('submit', (e) => {
      e.preventDefault();
      const files = ['#rFirst', '#rSecond'].map((id) => app.querySelector(id).files[0]);
      if (files.some((file) => file.size > 3_000_000)) return toast('파일당 3MB 이내의 PDF만 등록하세요.');
      prepare(files);
    });
    app.addEventListener(
      'error',
      (e) => {
        if (e.target.tagName === 'IMG') e.target.replaceWith('원문 만료 또는 연결 오류입니다. 파일을 다시 선택하세요.');
      },
      true,
    );
    if (state.pending || state.job || state.error || state.kind !== 'A') return draw();
    const stored = sessionStorage.getItem(sessionKey);
    if (!stored) return write() ? prepare() : draw();
    return action('최근 보고서를 불러오고 있습니다.', async (valid) => {
      const { id, kind, value, number, previous: prev } = JSON.parse(stored);
      const job = await request(statusUrl(id));
      if (job.mode !== health.reportMode) {
        sessionStorage.removeItem(sessionKey);
        throw Error('보고서 실행 방식이 변경되었습니다. 정보지를 다시 선택하세요.');
      }
      const old = await previous(prev);
      if (!valid()) return;
      Object.assign(state, { kind, value, number, previous: prev, old, restored: !!job.report });
      show(job);
    });
  }
  async function exportApproved(market) {
    const approved = await request(statusUrl(market.reportId));
    if (approved.state !== 'approved' || approved.report.version !== market.id)
      throw Error('승인본을 확인할 수 없습니다. 새로고침하세요.');
    return exportDoc(approved);
  }
  async function clear() {
    generation++;
    clearTimeout(poll);
    state = initial();
    const stored = sessionStorage.getItem(sessionKey);
    sessionStorage.removeItem(sessionKey);
    if (stored || health.reportEnabled) {
      try {
        await request(endpoint('report/clear'), {});
      } catch {
        toast('서버의 임시 문서를 삭제하지 못했습니다. 다시 초기화하세요.');
      }
    }
  }
  return { mount, exportApproved, clear };
}
