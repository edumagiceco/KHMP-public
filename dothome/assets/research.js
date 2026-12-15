import { sourceReview } from './sourceReview.js?v=recover1';
import { integrityView, collection, statistics } from './integrity.js?v=recover1';
import { previewFile } from './preview.js?v=1';
import { endpoint, request } from './client.js?v=recover1';
import { createUxc } from './uxc.js?v=f1';

const names = ['자료 조사', '정보 정리', '시장 분석', '업무 영향', '보고서 작성', '근거 검증'];
const icons = [
  'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M3 12h18M12 3Q4 12 12 21Q20 12 12 3',
  'M3 7l9-4 9 4-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
  'M3 4v16h18M6 15l5-6 4 3 6-8M16 4h5v5',
  'M3 4h6v6H3zM15 14h6v6h-6zM3 14h6v6H3zM9 7h9v7M6 10v4',
  'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6M9 16h5',
  'M12 2l9 4v6q-1 6-9 10Q4 18 3 12V6zM8 12l3 3 5-6',
];
const outputs = [
  '공개 자료와 선택한 PDF의 발췌문을 구분해 수집합니다.',
  '같은 사건을 묶고 날짜와 원문을 대조합니다.',
  '시장 변화의 근거와 불확실성을 분리합니다.',
  '구매와 수급 관리에 필요한 확인 사항을 정리합니다.',
  '인용 번호가 붙은 보고서 초안을 만듭니다.',
  '출처와 수치를 검사해 검토할 항목을 표시합니다.',
];
const status = { running: '진행 중', ready: '검토 대기', held: '보류', approved: '승인 완료' };
const kinds = { examples: '공개 사례 · AI 호출 없음', api: '실시간 웹 조사 · 유료 API' };
const stepLabels = { paused: '멈춤', running: '진행 중', pending: '대기', done: '완료', held: '보류' };
const checks = { pass: '통과', warn: '확인 필요', fail: '보류' };
const call = (action, data = {}, blob = false) => request(endpoint('research/' + action), data, blob);
const formDefaults = () => ({
  mode: 'examples',
  topic: '글로벌 원자력 연료시장 주요 동향',
  from: '2026-11-30',
  to: '2026-12-13',
  region: '글로벌',
  field: '원자력 연료시장',
  audience: '부서장',
  pages: 2,
});
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

function processMap(esc, job, live, active = -1, home = false, paused = false) {
  const engines = live
    ? ['AI 검색', '규칙', 'AI', 'AI', 'AI', '규칙']
    : ['공개 사례', '규칙', '예시', '예시', '예시', '규칙'];
  return `<div class="mx-nodes">${names
    .map((name, i) => {
      const step = job?.steps[i],
        state =
          job?.state === 'running' && job.stage === i ? (paused ? 'paused' : 'running') : step?.state || 'pending';
      const amount = job
        ? [
            job.sources.length,
            job.events.length,
            job.analysis?.length || 0,
            job.impact?.length || 0,
            job.claims.length,
            job.checks.length,
          ][i]
        : 0;
      const unit = ['건', '건', '건', '건', '문장', '항목'][i];
      const amountText = state === 'done' && amount ? ' ' + amount + unit : '';
      const attrs = home ? 'disabled' : `data-m="stage" data-key="${i}" aria-pressed="${i === active}"`;
      return `<button type="button" class="mx-node ${state === 'running' ? 'live' : state}" ${attrs}>
      <i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[i]}"/></svg></i>
      <b>${name}</b>${home ? '' : `<small>${esc(step?.engine || engines[i])} · ${stepLabels[state]}${amountText}</small>`}
    </button>`;
    })
    .join('')}</div>`;
}

export function createResearch({ esc, health, role, toast, publish, latest }) {
  const key = 'ai4pm.php.research.' + health.storageId;
  let reviewMode='standard', form = formDefaults(),
    job = null,
    archive = [],
    previous = null,
    selected = '',
    active = -1,
    tab = 'claims',
    busy = false,
    paused = false,
    editing = null,
    reason = '',
    ack = false,
    error = '',
    restoring = '',
    running = false,
    epoch = 0,
    consent = false,
    screen = '',
    compareJob = null,
    timer,
    elapsedTimer,
    startedAt,
    filter = 'all';
  const allowWrite = () => role() !== '검토자';
  const root = () => document.getElementById('marketWorkspace');
  const uxc = createUxc({ esc, toast, live: () => form.mode === 'api' });
  const btn = (action, label, id = '', css = '', ok = true) =>
    `<button type="button" class="${css}" data-m="${action}" data-key="${esc(id)}" ${ok ? '' : 'disabled'}>${esc(label)}</button>`;
  const options = (values, v) =>
    values.map((x) => `<option ${String(x) === String(v) ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const sourceButtons = (refs, full = false) =>
    (refs || [])
      .map((id) => {
        const source = job.sources.find((s) => s.id === id);
        const label = source?.kind === 'uxc' ? 'UxC ' + source.page + '쪽' : source?.org;
        const external =
          full && source && /^https:\/\//i.test(source.url)
            ? `<a class="mx-original" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer" title="${esc(source.title)}">${esc(label)} ↗</a>`
            : '';
        return (
          btn(
            'source',
            id + (full && !external ? ' · ' + label : ''),
            id,
            'mx-id' + (selected === id ? ' primary' : ''),
          ) + external
        );
      })
      .join(' ');
  const useJob = () => (screen === 'research' ? job : null);

  function home() {
    return `<div class="mx-map"><div class="spread"><div><h2>AI 시장정보 조사실</h2><p>공개 자료와 UxC 발췌문에서 보고서의 판단 근거를 추적하세요.</p></div>
    <div class="row"><a class="btn primary" href="#research">조사실 열기</a><a class="btn" href="#briefings">시장정보 보고서함</a></div></div>
    ${processMap(esc, null, false, -1, true)}</div>`;
  }
  function guide() {
    return (
      names.map((n, i) => `<p><b>${i + 1}. ${n}</b>　${outputs[i]}</p>`).join('') +
      '<p>공개 사례는 저장된 자료로 연습합니다. 실시간 조사에는 별도 전송 동의가 필요합니다. 검토자가 승인하면 구매안에 반영됩니다.</p>'
    );
  }
  function setup() {
    const live = form.mode === 'api',
      disabled = live ? '' : 'disabled';
    const input = (id, label, type = 'text', attrs = '') =>
      `<label ${id === 'topic' ? 'class=all' : ''}>${label}<input type="${type}" id="mx-${id}" name="${id}" ${attrs} required value="${esc(form[id])}" ${disabled}></label>`;
    return `<div class="mx-columns">
    <section><h2>조사 조건</h2>
    <div class="mx-options">${btn('mode', '공개 사례로 연습', 'examples', !live ? 'primary' : '')}${btn('mode', '실시간 웹 조사', 'api', live ? 'primary' : '', health.reportMode === 'api')}</div>
    <p class="mx-bound">${live ? '한전원자력연료·EDF·enCore Energy·World Nuclear News·IAEA의 최신 발표 목록에서 선별합니다. 최대 90일을 지정할 수 있으며, 목록에 없는 과거 자료는 누락될 수 있습니다.' : '이미 확보한 공개 자료로 연습합니다. 주제와 기간은 고정되며 비용이 들지 않습니다.'}</p>
    <form id="mxForm" class="mx-fields">
      ${input('topic', '조사 주제', 'text', 'maxlength=200 minlength=3')}
      ${input('from', '시작일', 'date', 'max=' + today())}${input('to', '종료일', 'date', 'max=' + today())}
      ${input('region', '지역', 'text', 'maxlength=32')}${input('field', '조사 영역', 'text', 'maxlength=32')}
      <label>보고 대상<select name="audience">${options(['부서장', '실무자', '경영진'], form.audience)}</select></label>
      <label>본문 목표 (부록 별도)<select name="pages">${[1, 2, 5].map((n) => `<option value="${n}" ${n === +form.pages ? 'selected' : ''}>${n}쪽</option>`).join('')}</select></label>
    </form></section>
    <section><div id="uxc"></div>
    <label class="mx-reviewpause"><input type="checkbox" id="mxPause" ${pauseAtSearch ? 'checked' : ''}> 자료 조사 직후 멈춰 출처 직접 선택</label>
    ${previous ? `<div class="note">비교 기준　${esc(previous.version)} · ${esc(previous.topic)} ${btn('forget', '연결 해제', '', 'compact')}</div>` : ''}
    ${
      live
        ? `<div class="alert"><b>유료 OpenAI API · ${esc(health.models?.research||health.reportModel)}</b><p>검색어와 조사 조건, 별도로 동의한 PDF 발췌문을 전송합니다. AI가 지정 기관의 발표 제목과 발췌문을 분석합니다. 선택한 검증 모드에 따라 추가 요청이 과금됩니다. 재조사에는 공개 근거만 사용합니다. 회사 내부 정보는 입력하지 마세요.</p>
      <label class="mx-field">원문 재검증 방식<select id="rvMode">
      <option value="standard" ${reviewMode==='standard'?'selected':''}>기본 · 새 조사와 원문 검증 최대 5회</option>
      <option value="deep" ${reviewMode==='deep'?'selected':''}>심층 · 조사 질문 설계와 독립 재검증 최대 7회</option>
      <option value="case" ${reviewMode==='case'?'selected':''}>기존 검토본 재검증 · 공개 사례 4건, 최대 1회</option></select></label>
      <p id="rvHint">${reviewMode==='case'?'기존 R-7439DA9 문장과 공개 출처를 사용합니다. 기간은 2026.10.15~12.13으로 고정됩니다. PDF와 이전 승인본은 연결하지 마세요.':'필수 확인 항목이 있으면 원문을 다시 읽고 근거가 확인된 항목만 자동 대조합니다.'}</p>
      <label><input id="mxConsent"  type="checkbox" ${consent ? 'checked' : ''}> 전송 범위와 비용을 확인하고 실시간 조사에 동의합니다.</label></div>`
        : ''
    }
    ${btn('start', busy ? '조사를 준비하고 있습니다…' : live ? '실시간 조사 시작' : '공개 사례 조사 시작', '', 'primary mx-cta', allowWrite() && !busy)}
    ${!allowWrite() ? '<small>작성자 역할에서 조사를 시작하세요.</small>' : ''}</section>
    </div>`;
  }
  function sourceDetail() {
    const src = job.sources.find((x) => x.id === selected) || job.sources[0];
    if (!src) return '<p>자료 조사가 끝나면 출처와 발행일이 여기에 표시됩니다.</p>';
    const pdf = src.kind === 'uxc';
    return `<div class="row">${job.sources.map((x) => btn('source', x.id, x.id, 'mx-id' + (src.id === x.id ? ' primary' : ''))).join('')}</div>
      <div class="mx-item"><small>${pdf ? 'UxC · 별도 PDF ' + esc(src.page) + '쪽' : '공개 웹 · ' + esc(src.org)}</small>
      <h3>${esc(src.title)}</h3><small>발행 ${esc(src.date)}　조사 ${esc(job.created)}</small>
      <blockquote><small>${pdf ? '선택한 발췌문' : esc(src.basis || '발표 내용 요약 · 원문에서 확인')}</small><br>${esc(src.text)}</blockquote>
      ${pdf ? btn('pdf', 'PDF에서 발췌 위치 확인', src.id) : /^https?:\/\//i.test(src.url) ? `<a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">발표 원문 열기 ↗</a><br><small>${esc(src.url.split('/')[2])}</small>` : '<span class="mx-hold">원문 주소를 확인하세요.</span>'}</div>
      <h3>이 출처를 인용한 문장</h3>${
        job.claims
          .filter((c) => c.refs.includes(src.id))
          .map((c) => `<p class="mx-bound"><b>${esc(c.id)}</b>　${esc(c.text)}</p>`)
          .join('') || '<small>아직 연결된 문장이 없습니다.</small>'
      }`;
  }
  function metrics() {
    const { sources, claims, events, excluded, checks } = job;
    const count = sources.filter((x) => x.kind === 'uxc').length;
    const reviewed = checks.filter((x) => x.state === 'pass').length;
    const failures = checks.filter((c) => c.state === 'fail'),
      broken = new Set(failures.map((c) => c.claim).filter(Boolean)).size;
    const warns = checks.filter((c) => c.state === 'warn').length;
    const totals = checks.length
      ? `<div class="ux-verdict ${failures.length ? 'ux-stop' : ''}"><strong>${failures.length ? '승인 불가 · ' + (broken ? '수정할 문장 ' + broken + '개' : '자료 확인 필요') : job.state === 'approved' ? '시연 승인 완료' : job.state==='running'?'추가 검증 진행 중':job.unresolved?.length?'미결 항목을 확인하고 조치를 기록하세요.':'초안 작성 완료 · 원문 확인 후 승인하세요.'}</strong>
 <p>${job.state === 'approved' ? '승인 당시 확인한 주의사항' : '담당자 확인 사항'} ${warns}건 · 아래 숫자는 자동 검사 건수입니다. 문장별 사실 정확도를 뜻하지 않습니다.</p>
 ${broken ? btn('inspect', '수정할 문장 확인', 'fail', 'primary') : ''}</div><div class="mx-checkbar">
      <strong>자동 검사</strong>${bars()}
      ${['pass', 'warn', 'fail'].map((k) => btn('inspect', { pass: '✓ 규칙 통과', warn: '! 확인 필요', fail: '× 수정 필요' }[k] + ' ' + checks.filter((c) => c.state === k).length + '건', k, k)).join('')}
      <small>${job.state === 'approved' ? '담당자가 검토를 마쳤습니다.' : '의미와 사실관계는 직접 대조하세요.'}</small>
    </div>`
      : '';
    return `<div class="mx-strip">${[
      ['조사 자료', '공개 ' + (sources.length - count) + '건 · 발췌 ' + count + '건'],
      ['주요 사건 ' + events.length + '건', '중복 ' + excluded + '건 통합'],
      [
        '출처 연결',
        claims.length ? claims.length + '문장 중 ' + claims.filter((x) => x.refs.length).length + '개' : '작성 전',
      ],
      ['규칙 검사 ' + checks.length + '건', checks.length ? '통과 ' + reviewed + '건' : '검증 대기'],
    ]
      .map(
        ([k, v], i) =>
          `<button type="button" data-m="metric" data-key="${['sources', 'events', 'claims', 'validation'][i]}">${k}<b>${v}</b></button>`,
      )
      .join('')}</div>${totals}${sources.length || job.coverage ? coverage() : ''}`;
  }
  function coverage() {
    const orgs = ['한전원자력연료', 'EDF', 'enCore Energy', 'World Nuclear News', 'IAEA'];
    const articles = job.sources.filter((s) => s.kind === 'web');
    const ids = new Set(job.claims.flatMap((c) => c.refs));
    const missing = orgs.filter((org) => !articles.some((s) => s.org === org));
    return `<details class="f-columns" id="fCoverage"><summary>조사 범위 · ${esc(job.from)} ~ ${esc(job.to)}　|　근거가 없는 발행처 ${missing.length}/5</summary>
    <p>${job.mode === 'examples' ? '예시 자료 · 실시간 검색 없음' : '선별한 근거 기준'} · 직접 제외 ${+job.removed || 0}건 · 중복 묶음 ${+job.excluded || 0}건</p>
    ${[...new Set([...orgs, ...articles.map((s) => s.org)])]
      .map((org) => {
        const list = articles.filter((s) => s.org === org),
          used = list.filter((s) => ids.has(s.id));
        return `<div class="row"><b>${esc(org)}</b><small>${esc(job.coverage?.[org] || '')}</small>${list.length ? `근거 ${list.length}건 · 인용 ${used.length}건 · ${esc(list.map((s) => s.id).join(', '))}` : '미확인 · 원문 목록 대조 필요'}</div>`;
      })
      .join('')}
    <p class="alert">미확인에는 수집 누락, 조회 실패, 제외가 포함될 수 있습니다. 해당 기간에 발표가 없었다는 뜻은 아닙니다. UxC 발췌는 별도로 집계합니다.</p></details>`;
  }
  function bars() {
    return `<div class="mx-bands">${['pass', 'warn', 'fail'].map((k) => `<i class="${k}" style="width:${(job.checks.filter((c) => c.state === k).length / job.checks.length) * 100}%"></i>`).join('')}</div>`;
  }
  let fixIndex = 0;
  const fixList = () => job.claims.filter((c) => job.checks.some((t) => t.claim === c.id && t.state === 'fail'));
  function proposal(c) {
    const original = job.diff?.find((v) => v.after === c.text && v.before && v.kind === '같은 출처 · 수정')?.before;
    if (original && original !== c.text && original !== '이번에 추가')
      return { label: '이전 판본 문장 · 원문 재확인 필요', value: original };
    const web = job.sources.find((s) => s.kind === 'web' && c.refs.includes(s.id));
    if (job.mode === 'examples' && web && c.type === '사실' && web.text !== c.text && web.text.length <= 300)
      return { label: '공개 예시의 근거 요약 · 확인 후 사용', value: web.text };
    return { label: '수정 방향', value: '' };
  }
  function repairPanel() {
    const list = fixList();
    if (!list.length || filter !== 'fail' || tab !== 'validation') return '';
    if (fixIndex >= list.length) fixIndex = 0;
    const c = list[fixIndex],
      i = job.claims.indexOf(c),
      problems = job.checks.filter((t) => t.claim === c.id && t.state === 'fail'),
      recommend = proposal(c);
    const refs = c.refs.map((id) => job.sources.find((x) => x.id === id)).filter(Boolean);
    return `<div class="ux-repair" id="uxRepair"><div class="spread"><h3>수정할 문장 ${fixIndex + 1} / ${list.length}</h3><div class="row">${btn('fix-prev', '이전', '', 'compact', fixIndex > 0)}${btn('fix-next', '다음 오류', '', 'compact', fixIndex < list.length - 1)}</div></div>
   <div class="ux-pair"><div><small>작성 문장 · ${esc(c.id)}</small><p>${esc(c.text)}</p></div>
   <div><small>연결된 근거</small>${refs.map((r) => `<p><b>${esc(r.org)} · ${esc(r.date)}${r.page ? ' · ' + esc(r.page) + '쪽' : ''}</b><br>${esc(r.text)}</p>`).join('')}${sourceButtons(c.refs, true)}</div></div>
   ${problems.map((t) => `<p class="alert"><b>${esc(t.label)}</b>　${esc(t.detail)}</p>`).join('')}
   <div class="ux-advice"><b>${recommend.label}</b><p>${esc(recommend.value || '확인되지 않은 단정과 숫자를 걷어내고, 위 근거에서 확인한 주체·시점·상태만 적어 주세요. 자동으로 복원할 수 있는 이전 문장이 없습니다.')}</p>
   ${allowWrite() && recommend.value ? btn('restore-sentence', '이 문장을 수정란에 넣기', c.id, 'compact') : ''}</div>
   ${
     allowWrite()
       ? `<label class="mx-field">수정할 내용<textarea rows="4" maxlength="300" data-repair="${i}">${esc(editing?.[i] ?? c.text)}</textarea></label>
   <label class="mx-field">수정 사유<input id="uxFixReason" maxlength="200" value="${esc(reason)}" placeholder="확인한 내용과 변경 이유를 적어 주세요"></label>
   <p class="ux-hint">다음 오류로 이동해도 입력은 유지됩니다. 재검사하면 수정한 문장을 새 판본에 저장합니다.</p>
   ${btn('repair-save', '수정본 저장 및 재검사', '', 'primary')}`
       : '<p>작성자 권한으로 전환해 수정하세요.</p>'
   }</div>`;
  }

  function validation() {
    if (!job.checks.length) return '<p>검증 단계에서 출처와 본문의 대조 결과가 나옵니다.</p>';
    const parts = ['pass', 'warn', 'fail'].map((k) => [k, job.checks.filter((c) => c.state === k).length]);
    return `${repairPanel()}${bars()}
      <div class="row">${parts.map(([k, n]) => btn('filter', checks[k] + ' ' + n, k, filter === k ? 'compact primary' : 'compact')).join('')}${btn('filter', '전체', 'all', 'compact')}</div>
      <small>수치·단위, 일부 회사명·시점·방향·부정과 이행 표현을 대조합니다. 통과 문장도 해당 회사와 계약, 기준일이 맞는지 원문에서 확인하세요.</small>
      ${
        job.checks
          .filter((c) => filter === 'all' || filter === c.state)
          .map(
            (
              c,
            ) => `<div class="mx-item"><b class="${c.state === 'pass' ? 'mx-success' : 'mx-hold'}">${c.state === 'pass' ? '✓' : '!'} ${checks[c.state]}</b>　${esc(c.label)}
      <p>${esc(c.detail)}</p>${c.claim ? btn('claim', c.claim + ' 문장 보기', c.claim) : ''}${sourceButtons(c.refs)}</div>`,
          )
          .join('') || '<p>해당 항목이 없습니다.</p>'
      }`;
  }
  function claims() {
    return (
      job.claims
        .map(
          (c, i) => `<div id="mxClaim-${esc(c.id)}" class="mx-item ${c.refs.includes(selected) ? 'mx-lit' : ''}">
       <b>${esc(c.type)}</b> <small>${esc(c.id)}</small>
       ${editing ? `<textarea data-claim="${i}" maxlength="300" aria-label="${esc(c.id)} 본문">${esc(editing[i])}</textarea>` : `<p>${esc(c.text)}</p>`}
       <div class="mx-citations">${sourceButtons(c.refs, true)}</div>
       ${job.checks
         .filter((k) => k.claim === c.id)
         .map(
           (k) =>
             `<small class="${k.state === 'pass' ? 'mx-success' : 'mx-hold'}">${k.state === 'pass' ? '✓' : '!'} ${esc(k.detail)}</small>`,
         )
         .join('')}</div>`,
        )
        .join('') || '<p>분석 결과가 도착하면 사실과 판단을 구분해 표시합니다.</p>'
    );
  }

  let panel='', included = new Set(), excluded = new Set(),
    pauseAtSearch = false;
  function sources() {
    return (
      job.sources
        .map(
          (x) => `<div class="mx-item ${selected === x.id ? 'mx-lit' : ''}">
      ${sourceButtons([x.id])} <small>${esc(x.org)}　${esc(x.date)}</small>
      <h3>${x.kind === 'uxc' ? esc(x.title) + ' · ' + esc(x.page) + '쪽' : /^https?:\/\//i.test(x.url) ? `<a href="${esc(x.url)}" target="_blank" rel="noreferrer noopener">${esc(x.title)} ↗</a>` : esc(x.title)}</h3>
      <small>${x.kind === 'uxc' ? '사용자 선택 발췌' : esc(x.basis || '공개 자료 요약')}</small><p>${esc(x.text)}</p>
      ${job.stage === 1 && paused ? `<label><input type="checkbox" data-exclude="${esc(x.id)}" ${excluded.has(x.id) ? 'checked' : ''}> 이번 조사에서 제외</label>` : ''}
    </div>`,
        )
        .join('') || '<p>출처를 확인하고 있습니다.</p>'
    );
  }
  const tabs = ['sources', 'events', 'analysis', 'impact', 'claims', 'validation', 'diff'];
  const titles = ['자료', '사건', '분석', '영향', '보고서', '검증', '비교'];
  function content() {
    if (tab === 'validation') return validation();
    if (tab === 'sources') return sources();
    if (tab === 'claims') return claims();
    if (tab === 'diff') {
      const diff = compareJob?.compared === job.id ? compareJob.pairs : job.diff;
      const label = compareJob?.version || job.previousTitle || '이전 자료';
      return `<p class="mx-bound">같은 문장은 순서가 바뀌어도 제외합니다. 출처와 유형이 한 쌍으로 맞는 수정만 연결하고 나머지는 추가·제외로 구분합니다.</p><div class="mx-pair"><b>${esc(label)}</b><b>${esc(job.version)}</b></div>
      ${diff.map((d) => `<div class="mx-pair mx-item"><div><small>${esc(d.kind || '이전')}</small><p>${esc(d.before)}</p></div><div><small>이번</small><p>${esc(d.after)}</p></div></div>`).join('') || '<p>이전 보고서와 비교할 변경점이 없습니다. 보고서함에서 비교 기준을 선택할 수 있습니다.</p>'}`;
    }
    return (
      (tab === 'events'
        ? `<p class="mx-bound">사건 ${job.events.length}건 · 중복 보도 ${esc(job.excluded)}건 통합 · 직접 제외 ${esc(job.removed || 0)}건</p>`
        : '') +
      ((job[tab] || [])
        .map(
          (item) => `<div class="mx-item ${item.refs.includes(selected) ? 'mx-lit' : ''}">
      ${item.date ? `<small>${job.mode === 'api' && item.status !== '담당자 대조' ? '발표일' : '기준일'} ${esc(item.date)} · ${esc(item.status)}</small>` : ''}
      <p>${esc(item.title || item.text)}</p>${sourceButtons(item.refs)}</div>`,
        )
        .join('') || '<p>아직 이 단계의 결과가 없습니다.</p>')
    );
  }
  function review() {
    const approved = job.state === 'approved',
      failed = job.checks.some((c) => c.state === 'fail');
    if (!['ready', 'approved'].includes(job.state)) return '';
    const approve = role() !== '작성자' && !failed && !approved && !job.proof?.error;
    return `<div class="mx-review">${job.reason ? `<p class="mx-bound">검토 기록　${esc(job.reason)}</p>` : ''}
      ${failed ? '<p class="alert">보류 항목이 있습니다. 검증 결과를 확인하고 본문을 수정하세요.</p>' : ''}
      ${editing || approve ? `<label class="mx-field">${editing ? '수정' : '승인'} 사유<input id="mxReason" value="${esc(reason)}" maxlength="200" placeholder="확인한 근거와 판단을 기록하세요"></label>` : ''}
      ${editing ? '<small>근거 번호는 유지됩니다. 각 문장을 6~300자로 작성하세요.</small>' : approve ? `<label><input type="checkbox" id="mxAck" ${ack ? 'checked' : ''}> 출처와 본문의 일치 여부 및 검증 경고를 직접 확인했습니다.</label>` : ''}
      <div class="row">${
        editing
          ? btn('save', '수정본 재검증', '', 'primary') + btn('cancel', '취소')
          : btn('edit', '본문 수정', '', '', allowWrite()) +
            (health.pilot && allowWrite()
              ? btn(
                  'pilot-draft',
                  '검토본을 시장 근거로 저장',
                  '',
                  'primary',
                  !failed && !approved && latest()?.researchId !== job.id,
                )
              : approved
                ? latest()?.researchId === job.id
                  ? '<small>최신 구매안에 연결됐습니다.</small>'
                  : '<small>기존 승인본입니다. 구매안에는 최신 승인이 적용됩니다.</small>'
                : btn('approve', '검토 완료 및 승인', '', 'primary', approve&&!job.unresolved?.length)) +
            btn('export', job.proof?.warningCopy?'검증 보류 · 경고 검토본 받기':approved ? '승인본 한글 미리보기' : '검토본 한글 미리보기', job.id, '', (!failed||job.proof?.warningCopy)&&!job.proof?.error)
      }</div>
      ${approved ? '' : '<small>승인하면 구매안에 연결되고 이전 구매안은 재검토 대상이 됩니다. UxC 자료가 포함된 경우에는 제목과 판본만 전달합니다.</small>'}</div>`;
  }
  function progress() {
    const s = job.steps[active];
    const failed = job.checks.some((c) => c.state === 'fail');
    return `<div class="spread"><div><h2>${esc(job.topic)}</h2>
      <small>${job.mode==='api'?esc(job.model)+' · ':''}${esc(job.version)}　${esc(job.from)} ~ ${esc(job.to)}　${esc(job.field)} · ${esc(job.region)}　${esc(job.audience)} · ${job.pages}쪽 요청</small></div>
      <div class="row">
      ${job.state === 'running' ? btn(paused ? 'resume' : 'pause', paused ? (running ? '현재 단계 처리 중' : '계속 진행') : '다음 단계 전 멈춤', '', 'primary', !paused || !running) : ''}
      ${job.state === 'ready' ? btn('jump', failed ? '보류 사유 확인' : '검토·승인 ↓', '', 'compact') : ''}
      ${job.state === 'approved' && latest()?.researchId === job.id ? '<a class="btn primary" href="#2">구매안에서 승인 내용 확인 ↗</a>' : ''}
      ${job.state === 'held' && job.mode === 'api' && job.stage === 3 && job.calls < 5 ? btn('combined', '영향·초안 함께 복구 · 유료 1회', '', 'primary', allowWrite()) : ''}
      ${job.state === 'held' && job.mode === 'api' && [3, 4].includes(job.stage) ? btn('partial', '기존 분석만 묶기 · 무료', '', '', allowWrite()) : ''}
      ${job.retryable ? btn('retry', job.mode === 'api' ? '중단 단계 재시도 · 유료' : '중단 단계 재시도', '', '', allowWrite()) : ''}
      <span class="tag ${failed || job.state === 'held' ? 'warn' : ''}">${failed ? '검증 보류' : job.state === 'running' && paused ? (running ? '단계 완료 후 멈춤' : '일시 정지') : status[job.state]}</span></div></div>
      ${restoring?`<p id="mxRecovered" class="note" role="status">${esc(restoring)}</p>`:''}
      ${job.interruption?`<p class="alert">${esc(job.interruption.step)} 응답이 중단됐습니다. 관리자 화면에서 ${esc(job.version)}의 비용을 확인하세요.</p>`:''}
      ${job.error ? `<div class="alert">${esc(job.error)}</div>` : ''}
      ${paused && job.stage === 1 && !running ? '<div class="note">자료를 확인하고 제외할 출처를 선택한 뒤 계속 진행하세요.</div>' : ''}
      ${sourceReview(job,esc)}${metrics()}${collection(job,esc,job.stage===1&&paused&&!running,included)}${integrityView(job,esc,btn,role(),!!editing,panel)}
      <div class="mx-columns">
       <section><div class="mx-tabs">${titles.map((name, i) => btn('tab', name, tabs[i], tab === tabs[i] ? 'primary' : '')).join('')}</div>
       ${s ? `<div class="mx-bound"><b>${esc(s.engine)} · ${esc(s.name)}</b>　${esc(s.summary || outputs[active])}</div>` : ''}
       ${content()}${review()}</section>
       <section class="mx-source"><div class="spread"><h2>원문 대조</h2><span class="tag ${job.state === 'approved' ? '' : 'warn'}">${job.state === 'approved' ? '담당자 승인' : '사실관계 직접 확인'}</span></div>
       ${sourceDetail()}
       ${tab !== 'validation' ? '<h3>검증 결과</h3>' + validation() : ''}</section>
      </div>`;
  }
  function list() {
    const rows = archive.filter((x) => filter === 'all' || (x.blocked ? 'held' : x.state) === filter);
    return `<section class="mx-list">${statistics(rows)}<div class="row">${Object.entries({ all: '전체', ...status })
      .map(([v, label]) =>
        btn(
          'filter',
          label + ' ' + archive.filter((x) => v === 'all' || (x.blocked ? 'held' : x.state) === v).length,
          v,
          filter === v ? 'primary compact' : 'compact',
        ),
      )
      .join('')} ${btn('list', '새로고침', '', 'compact')}</div>
      <p class="mx-bound">현재 세션의 조사 기록입니다. 비교 기준을 고른 뒤 다른 보고서를 열어 두 문안을 대조하세요.</p>
      ${compareJob ? `<div class="note">비교 기준　${esc(compareJob.topic)} · ${esc(compareJob.version)} ${btn('unpair', '해제', '', 'compact')}</div>` : ''}
      ${
        rows
          .map(
            (
              x,
            ) => `<div class="mx-item spread"><div><small>${esc(x.created)} · ${esc(x.version)} · ${esc(x.audience)}</small>
      <h3>${esc(x.topic)}</h3><span class="tag ${x.state === 'held' || x.blocked ? 'warn' : ''}">${x.blocked ? '검증 보류' : status[x.state]} ${x.stage}/6</span> <small>${kinds[x.mode]}</small></div>
      <div class="row">${['ready', 'approved'].includes(x.state) ? btn('pair', '비교 기준', x.id) + btn('export', x.canHold?'경고 검토본':'한글 미리보기', x.id, '', !x.blocked||x.canHold) : ''}
      ${x.state === 'approved' ? btn('rewrite', '이어서 조사', x.id, '', allowWrite()) : ''}
      ${btn('open', compareJob && compareJob.id !== x.id ? '비교 열기' : '열기', x.id, 'primary')}</div></div>`,
          )
          .join('') ||
        (busy
          ? '<p>이력을 불러오고 있습니다.</p>'
          : '<p>해당하는 기록이 없습니다. <a href="#research">조사실 열기 ↗</a></p>')
      }
    </section>`;
  }
  function draw() {
    const el = root();
    if (!el) return;
    const research = screen === 'research',
      j = useJob();
    const head = `<div class="spread"><h1>${research ? 'AI 시장정보 조사실' : '시장정보 보고서함'}</h1><div class="row">
      ${research ? '<a href="#briefings" class="btn">시장정보 보고서함</a>' : '<a href="#research" class="btn">조사실</a>'}
      ${j || !research ? btn('new', '새 조사', '', 'primary', !busy) : ''}</div></div>`;
    const live = (j ? j.mode : form.mode) === 'api';
    const current = j?.state === 'running' && !paused ? j.stage : active;
    const step = j && j.steps[current];
    const handoff =
      step && current > 0 && j.steps[current - 1]?.state === 'done'
        ? `<strong>${esc(j.steps[current - 1].name)} → ${esc(step.name)}</strong> `
        : '';
    const transfer =
      j?.state === 'running' && j.stage > 0 && !paused
        ? `<b class="mx-transfer">${esc(j.steps[j.stage - 1].summary)} 전달</b>`
        : '';
    const pipeline = `<div class="mx-map"><div class="spread"><b>시장정보 Agent 협업 과정</b><small>${kinds[live ? 'api' : 'examples']}${j ? '　·　' + j.calls + '회 AI 요청　·　' + j.stage + '/6단계 완료'+(j.review?.phase&&j.review.phase!=='done'?' · 원문 재검증 진행 중':'') : ''} ${j && running ? '<span id="mxElapsed"></span>' : ''}</small></div>
      ${processMap(esc, j, live, current, false, paused && !running)}
      <div class="mx-handoff" role="status">${step ? `${handoff || '<strong>' + esc(step.name) + '</strong>'} ${transfer} ${esc(step.summary || outputs[current])}${step.state === 'done' ? '<em>' + (step.seconds < 0.001 ? '0.001초 미만' : step.seconds + '초') + '</em>' : ''}` : active >= 0 ? outputs[active] : '단계를 선택하면 담당 업무와 전달할 결과를 볼 수 있습니다.'}</div></div>`;
    el.innerHTML =
      head +
      (research ? pipeline : '') +
      '<div id="mxError" role="alert"></div>' +
      (research ? (j ? progress() : setup()) : list());
    if (research && !j) {
      uxc.mount(el.querySelector('#uxc'));
    }
    if (error) displayError(error);
  }
  function displayError(msg) {
    error = msg;
    const box = root()?.querySelector('#mxError');
    if (box) {
      box.innerHTML = `<div class="alert">${esc(msg)}</div>`;
      box.scrollIntoView({ block: 'nearest' });
    } else toast(msg);
  }
  function setTab(t) {
    tab = t;
    active = tabs.indexOf(t);
    filter = 'all';
    if (active === 6) active = -1;
  }
  function show(j, auto = false) {
    job = j;
    panel='';included.clear();
    fixIndex = 0;
    sessionStorage.setItem(key, j.id);
    editing = null;
    reason = '';
    ack = false;
    selected = '';
    error = '';
    excluded.clear();
    paused = j.state === 'running' && !auto;
    setTab(
      j.state === 'ready' || j.state === 'approved'
        ? compareJob && compareJob.id !== j.id
          ? 'diff'
          : 'claims'
        : tabs[Math.min(5,Math.max(0, j.stage - 1))],
    );
    if (j.state === 'running' && !paused) timer = setTimeout(step, j.mode === 'examples' ? 800 : 150);
  }
  const transient=e=>[502,503,504].includes(e.httpStatus)||e instanceof TypeError||e instanceof SyntaxError||e.message==='요청을 처리할 수 없습니다.';
  const waitForStatus=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function advanceSaved(request,stamp) {
    try{return await call('step',request);}catch(e){
      if(!transient(e)||!request.cursor)throw e;
    }
    for(const delay of [900,2100,4200]){
      if(stamp!==epoch||job?.id!==request.id)break;
      restoring='연결이 끊겨 저장된 단계와 요청 상태를 확인하고 있습니다.';draw();
      await waitForStatus(delay);
      if(stamp!==epoch||job?.id!==request.id)break;
      try{
        const current=await call('status',{id:request.id});
        if(stamp!==epoch||job?.id!==request.id)break;
        if(current.state!=='running'||current.cursor!==request.cursor){
          restoring=current.state==='held'?'처리 결과 미확인 · 중복 과금을 막기 위해 멈췄습니다.':'저장된 결과를 복구했습니다. 처리된 단계는 다시 요청하지 않았습니다.';
          return current;
        }
        if(paused)return current;
        // Same cursor, no reservation on the server. A late request with
        // this cursor is deduplicated on the server under its session lock.
        restoring='저장된 단계에서 재개합니다.';draw();
        return await call('step',request);
      }catch(e){if(!transient(e))throw e;}
    }
    restoring='';throw Error('서버 상태를 확인하지 못했습니다. 기존 조사에서 계속 진행을 선택하세요.');
  }
  async function step() {
    if (paused || running || !job || job.state !== 'running') return;
    if (job.mode === 'api' && document.body.classList.contains('guided')) {
      paused = true;
      draw();
      return;
    }
    const id = job.id,
      stamp = epoch;
    running = true;
    startedAt = performance.now();
    clearInterval(elapsedTimer);
    elapsedTimer = setInterval(() => {
      const clock = root()?.querySelector('#mxElapsed');
      if (clock) clock.textContent = ' · 현재 단계 ' + Math.floor((performance.now() - startedAt) / 1000) + '초';
    }, 1000);
    draw();
    try {
      const j = await advanceSaved({ id,cursor:job.cursor, ...(job.stage === 1 ? { excludedIds: [...excluded], includeIds:[...included] } : {}) },stamp);
      if (stamp !== epoch || job?.id !== id) return;
      show(j, !paused && !(j.stage === 1 && pauseAtSearch));
    } catch (e) {
      if (stamp === epoch) {
        paused = true;
        error = e.message;
      }
    } finally {
      if (stamp === epoch) {
        clearInterval(elapsedTimer);
        running = false;
        draw();
      }
    }
  }
  async function download(id) {
    const data = job?.id === id ? job : await call('status', { id });
    const warningCopy=!!data.proof?.warningCopy;
    if(warningCopy&&!confirm('검증 보류 문장이 포함된 미승인 검토본입니다. 검토 목적으로만 내려받으시겠습니까?'))return;
    const file = await call('export', { id, revision: data.revision,warningCopy }, true);
    return previewFile(file, (warningCopy?'검증보류_미승인_':'')+'시장정보_' + data.version + '.hwpx');
  }
  function stop() {
    epoch++;
    clearTimeout(timer);
    clearInterval(elapsedTimer);
    running = false;
    paused = true;
    busy = false;
  }
  function reset() {
    stop();
    archive = [];
    excluded.clear();
    pauseAtSearch = false;
    job = null;
    editing = null;
    reason = '';
    ack = false;
    selected = '';
    previous = null;
    compareJob = null;
    restoring='';form = formDefaults();reviewMode='standard';
    error = '';
    active = -1;
    consent = false;
    sessionStorage.removeItem(key);
    uxc.clear();
  }

  async function run(action, id) {
    if (busy) return;
    error = '';
    const stamp = epoch;
    const invoke = async (name, data) => {
      busy = true;
      root()
        ?.querySelectorAll('[data-m],#mxForm input,#mxForm select')
        .forEach((x) => (x.disabled = true));
      const value = await call(name, data);
      if (stamp !== epoch) throw Error('조사를 중단했습니다.');
      return value;
    };
    let scroll = '';
    try {
      switch (action) {
        case 'layout':
        case 'decision': {
          const box=root().querySelector('#ig-'+id);
          const fields=action==='layout'?{
            pins:[...root().querySelectorAll('[data-pin]:checked')].map(x=>x.dataset.pin),
            audience:root().querySelector('#igAudience').value,
            pages:Number(root().querySelector('#igPages').value)
          }:{ checkId:id,verdict:box.querySelector('select').value,note:box.querySelector('input').value.trim() };
          panel=action;
          scroll=action==='layout'?'#igProof':'#ig-'+id;
          if(action==='decision'&&fields.note.length<4)throw Error('검토 근거를 4자 이상 적어 주세요.');
          job=await invoke(action,{id:job.id,revision:job.revision,role:role(),...fields});
          ack=false;
          toast(action==='layout'?'본문 배치와 파일을 다시 확인했습니다.':'조치 이력을 저장했습니다.');
          break;
        }
        case 'new':
          reset();
          location.hash = 'research';
          break;
        case 'mode':
          if (form.mode !== id) {
            const keep = { audience: form.audience, pages: form.pages };
            form = { ...formDefaults(), ...keep, mode: id };
            if (id === 'api') {
              form.to = today();
              form.from = new Date(Date.now() + 9 * 3600000 - 13 * 86400000).toISOString().slice(0, 10);
            }
            consent = false;
            uxc.invalidate();
          }
          break;
        case 'fix-next':
        case 'fix-prev':
          fixIndex = Math.max(0, Math.min(fixList().length - 1, fixIndex + (action === 'fix-next' ? 1 : -1)));
          scroll = '#uxRepair';
          break;
        case 'restore-sentence': {
          const c = job.claims.find((t) => t.id === id);
          if (!c || !allowWrite()) return;
          editing ??= job.claims.map((t) => t.text);
          const replacement = proposal(c).value;
          if (replacement) editing[job.claims.indexOf(c)] = replacement;
          scroll = '#uxRepair';
          break;
        }
        case 'repair-save':
          if (!editing || editing.every((v, i) => v === job.claims[i].text)) throw Error('먼저 문장을 수정하세요.');
          if (!reason.trim()) throw Error('수정 사유를 적어 주세요.');
          if (editing.some((t) => t.trim().length < 6 || t.trim().length > 300))
            throw Error('각 문장을 6~300자로 작성하세요.');
          show(await invoke('revise', { id: job.id, role: role(), reason, texts: editing }));
          if (fixList().length) {
            setTab('validation');
            filter = 'fail';
            scroll = '#uxRepair';
          } else scroll = '.ux-verdict';
          break;
        case 'jump':
          if (job.checks.some((c) => c.state === 'fail')) {
            setTab('validation');
            filter = 'fail';
            scroll = '.mx-tabs';
          } else scroll = '.mx-review';
          break;
        case 'stage':
          if (job) setTab(tabs[+id]);
          else active = +id;
          break;
        case 'inspect':
          setTab('validation');
          filter = id;
          scroll = '.mx-tabs';
          break;
        case 'metric':
          setTab(id);
          scroll = '.mx-tabs';
          break;
        case 'tab':
          setTab(id);
          break;
        case 'filter':
          filter = id;
          break;
        case 'claim':
          setTab('claims');
          scroll = '#mxClaim-' + CSS.escape(id);
          break;
        case 'source':
          selected = id;
          if (window.innerWidth <= 1080) scroll = '.mx-source';
          else root().querySelector('.mx-source')?.scrollTo(0, 0);
          break;
        case 'pdf': {
          const src = job.sources.find((x) => x.id === id);
          uxc.open({ hash: src.hash || job.uxc?.hash, page: src.page, text: src.text });
          return;
        }
        case 'start': {
          if (!allowWrite() || !root().querySelector('#mxForm').reportValidity()) return;
          if (form.mode === 'api' && document.body.classList.contains('guided'))
            throw Error('무료 체험을 종료한 뒤 이용하세요.');
          if (form.mode === 'api' && !consent) throw Error('전송 범위와 API 비용을 확인한 뒤 동의해 주세요.');
          const pdf = uxc.selection();
          if (pdf?.date > form.to) throw Error('조사 종료일보다 늦게 발행된 PDF는 사용할 수 없습니다.');
          const startToken=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
          const params={startToken,
            ...form,reviewMode,
            pages: +form.pages,
            role: role(),
            consent: true,expectedModel:health.models?.research,
            previous: previous?.id,
            uxc: pdf,
          };
          let created;
          try{created=await invoke('start',params);}catch(e){
            if(stamp!==epoch||!transient(e))throw e;
            await waitForStatus(900);
            if(stamp!==epoch)return;
            created=await invoke('start',params);
          }
          uxc.invalidate();
          consent = false;
          compareJob = null;
          show(created, true);
          window.scrollTo(0, 0);
          break;
        }
        case 'pause':
          paused = true;
          clearTimeout(timer);
          break;
        case 'resume': {
          if (
            job.mode === 'api' &&
            job.state === 'running' &&
            job.calls === 0 &&
            !confirm('유료 웹 조사 요청을 계속하시겠습니까?')
          )
            return;
          if(job.stage===1&&job.sources.filter(x=>x.kind==='web'&&!excluded.has(x.id)).length+included.size>6)
            throw Error('공개 기사를 6건 이내로 선택하세요. 기존 자료 탭에서 제외할 수 있습니다.');
          const updated = await invoke('status', { id: job.id });
          if (updated.cursor!==job.cursor || updated.stage !== job.stage || updated.state !== 'running') show(updated,updated.state==='running');
          else {
            paused = false;
            timer = setTimeout(step, 100);
          }
          break;
        }
        case 'combined':
        case 'partial':
          if (
            action === 'combined' &&
            !confirm('저장한 시장 분석으로 업무 영향과 초안을 함께 작성합니다. API 요청 1회에 동의하시겠습니까?')
          )
            return;
          show(await invoke('recover', { id: job.id, role: role(), combined: action === 'combined' }), true);
          break;
        case 'retry':
          if (job.mode === 'api' && !confirm('유료 요청 비용이 추가될 수 있습니다. 해당 단계를 다시 시도하시겠습니까?'))
            return;
          show(await invoke('retry', { id: job.id, role: role() }), true);
          break;
        case 'edit':
          setTab('claims');
          editing ??= job.claims.map((c) => c.text);
          reason = '';
          ack = false;
          scroll = '.mx-tabs';
          break;
        case 'cancel':
          editing = null;
          reason = '';
          ack = false;
          break;
        case 'save':
          if (!reason.trim()) throw Error('수정 사유를 입력하세요.');
          if (editing.some((t) => t.trim().length < 6 || t.trim().length > 300))
            throw Error('문장마다 6~300자로 입력하세요.');
          show(await invoke('revise', { id: job.id, role: role(), reason, texts: editing }));
          scroll = '.mx-strip';
          break;
        case 'pilot-draft': {
          if (!health.pilot || !allowWrite() || job.state !== 'ready' || job.checks.some((x) => x.state === 'fail'))
            return;
          const note = prompt('원문 대조 결과를 6자 이상 기록하세요. 실증함에서 별도 판정합니다.');
          if (!note?.trim() || note.trim().length < 6) return;
          const restricted = job.uxc || job.sources.some((x) => x.kind === 'uxc');
          publish(
            restricted ? job.topic + ' · 구독 발췌 전달 제외' : job.summary,
            note.trim(),
            [
              job.version,
              job.topic,
              ...job.sources.filter((x) => x.kind === 'web').map((x) => x.id + ' ' + x.org + ' ' + x.date),
            ],
            { researchId: job.id },
          );
          location.hash = 'field';
          return;
        }
        case 'approve': {
          if (!ack || !reason.trim()) throw Error('원문과 검증 결과를 확인하고 승인 사유와 확인 표시를 입력하세요.');
          const approved = await invoke('approve', { id: job.id, revision: job.revision, role: role(), reason, ack });
          if (approved.state === 'approved') {
            const restricted = approved.uxc || approved.sources.some((s) => s.kind === 'uxc');
            publish(
              restricted
                ? approved.version + ' · ' + approved.topic + ' · 발췌문을 포함한 보고서는 조사실에서 확인하세요.'
                : approved.summary,
              restricted ? '담당자 원문 대조 완료' : reason,
              [approved.version, approved.topic, kinds[approved.mode]],
              { researchId: approved.id },
            );
          }
          show(approved);
          scroll = '.mx-strip';
          break;
        }
        case 'open': {
          const record = await invoke('status', { id });
          if (compareJob?.id === record.id) compareJob = null;
          if (compareJob) {
            const r = await invoke('compare', { id, previous: compareJob.id });
            compareJob.pairs = r.pairs;
            compareJob.compared = id;
          }
          show(record);
          location.hash = 'research';
          break;
        }
        case 'list':
          archive = (await invoke('list', {})).items;
          break;
        case 'pair':
          compareJob = await invoke('status', { id });
          break;
        case 'unpair':
          compareJob = null;
          break;
        case 'rewrite': {
          const prior = await invoke('status', { id });
          reset();
          previous = prior;
          for (const k of Object.keys(form)) form[k] = prior[k] ?? form[k];
          if (form.mode === 'api' && health.reportMode !== 'api') form = formDefaults();
          location.hash = 'research';
          break;
        }
        case 'forget':
          previous = null;
          break;
        case 'restore':
          show(await invoke('status', { id }));
          break;
        case 'export':
          await download(id);
          break;
      }
    } catch (e) {
      if (stamp === epoch) error = e.message;
    } finally {
      if (stamp === epoch || action === 'new' || action === 'rewrite') {
        busy = false;
        draw();
        if (scroll && root()) root().querySelector(scroll)?.scrollIntoView({ block: 'start' });
      }
    }
  }
  function mount(article, page) {
    const changed = page !== screen;
    screen = page;
    article.innerHTML = '<div id="marketWorkspace"></div>';
    const el = root();
    el.onclick = (e) => {
      const b = e.target.closest('[data-m]');
      if (b && !b.disabled) run(b.dataset.m, b.dataset.key);
    };
    el.oninput = (e) => {
      const x = e.target;
      if (x.form?.id === 'mxForm') {
        form[x.name] = x.value;
        consent = false;
        if (el.querySelector('#mxConsent')) el.querySelector('#mxConsent').checked = false;
      }
      if (x.dataset.repair !== undefined && allowWrite()) {
        editing ??= job.claims.map((c) => c.text);
        editing[+x.dataset.repair] = x.value;
        ack = false;
      }
      if (x.id === 'uxFixReason' || x.id === 'mxReason') {
        reason = x.value;
        const mirror = el.querySelector(x.id === 'mxReason' ? '#uxFixReason' : '#mxReason');
        if (mirror) mirror.value = reason;
      }
      if (x.dataset.claim !== undefined && editing) editing[+x.dataset.claim] = x.value;
      if (x.id === 'mxAck') ack = x.checked;
      if (x.id === 'mxReason') reason = x.value;
      if (x.id === 'mxPause') pauseAtSearch = x.checked;
      if(x.id==='rvMode'){reviewMode=x.value;consent=false;draw();return;}
      if (x.id === 'mxConsent') consent = x.checked;
      if(x.dataset.include){if(x.checked)included.add(x.dataset.include);else included.delete(x.dataset.include);}
      if (x.dataset.exclude) {
        if (x.checked) excluded.add(x.dataset.exclude);
        else excluded.delete(x.dataset.exclude);
      }
    };
    el.onsubmit = (e) => {
      e.preventDefault();
    };
    if (!allowWrite() && editing) {
      editing = null;
      reason = '';
      ack = false;
    }
    if (changed) {
      filter = 'all';
      error = '';
    }
    if (page === 'briefings') {
      paused = true;
      clearTimeout(timer);
      draw();
      run('list');
      return;
    }
    const saved = sessionStorage.getItem(key);
    if (!job && saved) {
      draw();
      run('restore', saved);
      return;
    }
    draw();
  }
  return {
    mount,
    home,
    guide,
    download,
    clear: reset,
    startCourse() {
      if (
        (editing || uxc.active?.() || job?.state === 'running') &&
        !confirm('작성 중인 입력을 닫고 공개 예시로 시작할까요? 이미 저장한 판본은 보고서함에서 열 수 있습니다.')
      )
        return false;
      reset();
      return true;
    },
    openFromDesk(id) {
      reset();
      sessionStorage.setItem(key, id);
      location.hash = 'research';
    },
  };
}
