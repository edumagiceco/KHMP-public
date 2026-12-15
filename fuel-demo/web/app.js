import { createReportWorkbench } from './report.js';

const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)],
  esc = (v) =>
    String(v ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
const [db, earth, health] = await Promise.all(
  ['/demo.json', '/earth.json', '/health'].map((u) => fetch(u).then((r) => r.json())),
);
const names = ['업무 종합 현황', '시장정보 분석', '구매·계약', '자료 취합·검증', '지식과 인수인계', '성과 대시보드'];
const icons = [
  'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  'M2 12h20 M12 2a10 10 0 1 0 .01 0 M12 2q-10 10 0 20q10-10 0-20',
  'M5 2h9l5 5v15H5z M14 2v6h5M8 12h8M8 16h6',
  'M3 4h18v16H3z M3 9h18M9 9v11 M12 14l2 2 4-4',
  'M12 6Q7 2 2 4v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15',
  'M3 3v18h18M8 17v-5M13 17V6M18 17V9',
];
const key = 'khmp.demo.12.1',
  baseline = () => ({ PLAN: ['100', '2026-12-18'], SHEET: ['110', '2026-12-18'], NOTICE: ['100', '2026-12-20'] });
const start = () => ({
  role: '통합 시연',
  firm: 'P01',
  market: [],
  buy: [],
  quarter: [],
  events: [],
  rules: [],
  prices: [31.2, 28.5, 33.1],
  table: 31,
  p: baseline(),
  reason: '추진안 원본과 대조',
  notes: {},
  q: { A: [20, 18], B: [30, 18] },
  pending: { C: ['C', '2026Q2', 25, 18] },
  sim: [20, 120, 50, 60, 120],
  counter: {},
  seen: {},
});
let s = JSON.parse(localStorage.getItem(key) || 'null') || start(),
  page,
  timer,
  preview = '',
  draft = '',
  origin = '',
  assistant = '',
  token = 0;
const top = (k) => s[k].at(-1),
  firm = () => db.partners.find((x) => x.id === s.firm);
const issues = () => db.issues.filter((i) => db.sites.some((t) => t.id === i.site && t.partners.includes(s.firm)));
for (const i of db.issues) {
  i.unknown ??= '';
  i.prior ??= '';
}
const edit = () => s.role !== '검토자',
  review = () => s.role !== '작성자';
const save = () => localStorage.setItem(key, JSON.stringify(s));
function log(title, detail = '') {
  s.events.unshift([new Date().toLocaleString('ko-KR'), s.role, title, detail]);
  save();
}
function toast(t) {
  clearTimeout(timer);
  $('#toast').textContent = t;
  timer = setTimeout(() => ($('#toast').textContent = ''), 3700);
}
const btn = (a, l, cls = '', ok = true) => `<button data-a="${a}" class="${cls}" ${ok ? '' : 'disabled'}>${l}</button>`;
const tag = (l, w = false) => `<span class="tag ${w ? 'warn' : ''}">${esc(l)}</span>`;
const act = (...xs) => `<div class="actions">${xs.join('')}</div>`;
const row = (l, r) => `<div class="spread">${l}${r}</div>`;
const note = (str, b = false) => `<div class="${b ? 'alert' : 'note'}">${str}</div>`;
const tbl = (h, rows) =>
  `<div class=table><table><thead><tr>${h.map((t) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`;
const kpis = (x) => `<div class=kpis>${x.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>`;
const link = (i, l = names[i]) => `<a href="#${i}" class=btn>${l} ↗</a>`;
const box = (t, b) => `<section><h2>${t}</h2>${b}</section>`;
const field = (k, l, v, area = false) =>
  `<label>${l}${area ? `<textarea id="${k}" maxlength=1200>${esc(v)}</textarea>` : `<input id="${k}" value="${esc(v)}" maxlength=240>`}</label>`;
const val = (k) => $('#' + k)?.value.trim() || '';
const dialog = (t, h) => {
  let d = $('dialog');
  d.innerHTML = row('<h2>' + esc(t) + '</h2>', btn('close', '닫기')) + h;
  if (!d.open) d.showModal();
};
const limits = () => s.rules.filter((r) => r.approved && r.kind === 'days').map((r) => r.value);
const sum = () => Object.values(s.q).reduce((a, r) => a + r[0], 0);
const valid = () => Object.keys(s.q).length === 4 && !Object.keys(s.pending).length && !warnings().length;
const warnings = () => Object.keys(s.q).filter((k) => limits().some((v) => s.q[k][1] > v));
const quote = () =>
  top('market') || { id: 'M00', text: '교육용 선승인 문장. 5월호 표 31과 12월호 표 33의 장기 전망을 대조했다.' };
const fresh = () =>
  top('buy')?.source === quote().id && top('buy').base === JSON.stringify(s.p) && top('buy').reason === s.reason;
const pending = () => Object.keys(s.pending).length;
const reports = createReportWorkbench({
  health,
  esc,
  toast,
  role: () => s.role,
  latest: () => top('market'),
  nextVersion: () => 'M' + String(s.market.length + 1).padStart(2, '0'),
  publish: (text, reason, lines, extra) => version('market', text, reason, lines, extra),
});
function reportLink() {
  if (!health.reportEnabled) return '';
  return `<a class="report-link" href="#report">
    <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 3h13l7 7v19H6z M19 3v7h7 M11 23h10 M11 18l3-4 3 2 4-4"/></svg>
    <span><b>${health.reportMode === 'examples' ? 'PDF 시장분석 보고서 체험' : 'PDF로 AI 보고서 작성'}</b><small>두 호의 전망과 정정 근거를 비교하고 한글 문서를 만드세요.</small></span>
    <span aria-hidden="true">↗</span></a>`;
}
function home() {
  let routes = [
    ['시장정보 분석', '합성 회신을 읽고 유럽 장기 전망의 비교표를 선택하세요.', top('market')?.id || '원문 대조'],
    [
      '구매·계약',
      '세 문서의 수량과 마감일을 맞추고 검토본을 출력하세요.',
      fresh() ? '검토 완료' : top('buy') ? '재검토' : diff().length + '개 차이',
    ],
    [
      '자료 취합·검증',
      '미제출 자료와 정정본을 확인하고 합계를 다시 계산하세요.',
      Object.keys(s.q).length + ' / 4 유효',
    ],
  ];
  return `${reportLink()}<div class=grid>${box('이번 분기 검토할 업무', routes.map(([k, t, a], i) => `<a href="#${i + 1}" class=cardlink>${row('<b>' + k + ' ↗</b>', tag(a, i > 0 && !a.includes('완료')))}<p>${t}</p></a>`).join('') + act(btn('tour', '20분 시연 안내', 'primary'), '<a class=btn href="/samples.zip" download>실습 파일 ZIP ↓</a>'))}
${box('글로벌 공급망', map() + row('가상 기업 12곳 · 6권역', link(1, '기업 열기')))}</div>
<div class="grid even">${box('최근 작업', timeline(4) + link(4, '전체 이력'))}${box(
    '이번 실습에서 남긴 기록',
    kpis([
      ['승인본', s.market.length + s.buy.length + s.quarter.length + '건'],
      ['승인 규칙', s.rules.filter((r) => r.approved).length + '개'],
      ['유효 합계', sum() + '건'],
    ]) +
      note('기록은 현재 브라우저에 저장됩니다. 실제 회사 자료를 업로드하지 마세요.') +
      link(5),
  )}</div>`;
}
function map() {
  const paths = earth.rings
    .map((r) => 'M' + r.map(([x, y]) => [x + 180, 83 - y].map((n) => n.toFixed(1)).join(',')).join('L') + 'Z')
    .join('');
  return `<div class=map><svg viewBox="0 0 360 160"><path d="${paths}" fill="#37728a" stroke="#194963" stroke-width=".32"/></svg>${db.partners
    .map((p) => {
      let [x, y] = db.sites.find((t) => t.partners.includes(p.id) && t.point).point;
      return `<button class="pin ${p.id === s.firm ? 'active' : ''}" data-a="select:${p.id}" aria-label="${p.en}" title="${p.en}" style="left:${(180 + x) / 3.6}%;top:${(83 - y) / 1.6}%"></button>`;
    })
    .join('')}<small>Natural Earth · 가상 지점</small></div>`;
}
function market() {
  let p = firm(),
    news = issues(),
    match = s.table === 33;
  const [a, b, c] = s.prices.map((n) => n.toFixed(2));
  const feeds = [...news, ...news.slice(0, 3)];
  const unique = new Set(feeds.map((i) => i.id));

  return `${reportLink()}<div class=grid><section>${row('<h2>공급망과 면담 준비</h2>', tag(p.region + ' / ' + p.country))}<div class=row><input style="flex:1" id=search placeholder="기업명 또는 NLD 검색" aria-label="기업 검색"><select id=company aria-label="기업 선택">${companies()}</select></div>${map()}
${row('<h2>' + p.name + ' · ' + p.alias + '</h2>', btn('brief', '면담지 준비', 'primary'))}
${news
  .slice(0, 2)
  .map(
    (i) =>
      `<div class=item>${row('<b>' + i.title + '</b>', tag(i.category))}<p>${i.unknown || i.detail}</p><small>${i.date}　${i.sources.join(' / ')}</small></div>`,
  )
  .join(
    '',
  )}<details><summary>뉴스·회신 ${feeds.length}건 → 출처 ID ${unique.size}건 · 재인용 ${feeds.length - unique.size}건 제외</summary><small>첫 3건의 재인용을 포함한 합성 입력. 같은 원문 ID를 하나로 묶습니다.</small>${news.map((i) => `<p class=line>${i.title}<br>${i.detail} ${i.prior || ''}<br><small>${i.sources.join(' / ')}</small></p>`).join('')}</details></section>
<section>${row('<h2>분기 전망 대조</h2>', tag('규칙 계산'))}<p>2029년 유럽 변환시장 · 합성 지수</p>
${tbl(
  ['발행호', '표 번호', '유형', '지수'],
  [
    ['5월', '31', '장기', a],
    ['12월', '31', '현물', b],
    ['12월', '33', '장기', c],
  ],
)}
<details><summary>시장표 XLSX 가져오기</summary><a href="/samples.zip" download>market.xlsx 포함 ZIP ↓</a><input type=file id=mfile accept=".xlsx" ${edit() ? '' : 'disabled'}></details><label>5월호 장기 전망과 비교할 12월호 표<select class=wide id=table ${edit() ? '' : 'disabled'}><option value=31>표 31 · 현물</option><option value=33 ${match ? 'selected' : ''}>표 33 · 장기</option></select></label>
${note(match ? '비교 가능　장기 전망 지수 ' + (Number(c) >= Number(a) ? '+' : '') + (c - a).toFixed(2) + '<br>두 발행 시점의 전망 차이입니다.' : '인용 보류　표 번호는 같지만 현물과 장기가 섞여 있습니다. 12월호 표 33을 확인하세요.', !match)}
${field('outlook', '담당자 해석 · 준비 문안 수정 가능', s.outlook ?? '변동 원인은 공급사에 추가로 확인한다.', true)}
${field('why', '판단 근거', s.why ?? '표 제목과 대상 연도, 단위를 대조함')}
${act(btn('saveM', '검토 요청', '', edit() && match), btn('acceptM', '전망 승인', 'primary', review() && match), btn('exportM', 'HWPX ↓', '', !!top('market')))}
${approved('market')}${act(link(2, '구매안 인계'))}</section></div>`;
}
function companies(q = '') {
  return db.partners
    .filter((p) => Object.values(p).join(' ').toLowerCase().includes(q.toLowerCase()))
    .map((p) => `<option value=${p.id} ${p.id === s.firm ? 'selected' : ''}>${p.en}</option>`)
    .join('');
}
function approved(k) {
  let v = top(k);
  return v
    ? `<details open><summary>최근 승인 ${v.id}</summary><p>${esc(v.text)}</p><small>${esc(v.reason)}</small></details>`
    : '';
}
function brief() {
  const p = firm(),
    ns = issues().slice(0, 5);
  dialog(
    p.name + ' 면담지',
    tag('합성 회신 · 준비 문안') +
      `<p>${ns[0].detail} ${ns[0].unknown || ''}</p>` +
      field(
        'questions',
        '한영 질문 · 인쇄용',
        s.notes[p.id]?.questions || ns.map((i) => i.ko + '\n' + i.en).join('\n'),
        true,
      ) +
      field('memo', '내부 메모 · 출력 제외', s.notes[p.id]?.memo) +
      field('due', '후속 확인일', s.notes[p.id]?.due || '2026-12-21') +
      act(
        btn('saveBrief', '저장', '', edit()),
        btn('printBrief', '면담지 HWPX', 'primary'),
        btn('model', '연결 모델에 질문', '', !!health.model),
      ) +
      `<p id=answer>${health.model ? '연결 요청 시 첫 합성 회신만 설정한 모델에 보냅니다.' : '연결 모델 미설정 · 오프라인 예시 사용'}</p>`,
  );
  $('#questions').rows = 10;
}
const docs = { PLAN: '구매계획', SHEET: '조건표', NOTICE: '안내서' };
const diff = () =>
  ['SHEET', 'NOTICE'].flatMap((k) => s.p[k].map((v, j) => (v !== s.p.PLAN[j] ? [k, j, v] : null)).filter(Boolean));
const goodP = () =>
  /^[1-9]\d{0,5}$/.test(s.p.PLAN[0]) &&
  /^\d{4}-\d\d-\d\d$/.test(s.p.PLAN[1]) &&
  Number.isFinite(Date.parse(s.p.PLAN[1])) &&
  new Date(s.p.PLAN[1]).toISOString().startsWith(s.p.PLAN[1]);
const upload = (k) =>
  `<label>${k === 'p' ? '조건표 묶음 XLSX' : '부서 자료 XLSX · PDF · PNG · JPG'}<input type=file ${k === 'p' ? 'accept=".xlsx"' : 'multiple accept=".xlsx,.pdf,.png,.jpg,.jpeg"'} id=${k}file ${edit() ? '' : 'disabled'}></label>`;
function purchase() {
  let dif = diff(),
    q = quote(),
    last = top('buy'),
    blocked = dif.length || !goodP();
  return `<div class=grid><section>${row('<h2>공통 조건 대조</h2>', tag(dif.length + '개 불일치', !!dif.length))}
<p>구매계획을 기준으로 검토합니다. 변경할 셀만 선택하세요.</p>
${tbl(
  ['원본', '수량 (개)', '제출기한'],
  Object.entries(s.p).map(([k, r]) => [
    docs[k],
    ...r.map(
      (v, j) =>
        `<input aria-label="${k} ${j}" class="${v !== s.p.PLAN[j] ? 'warn' : ''}" data-p="${k}:${j}" value="${esc(v)}" ${edit() ? '' : 'readonly'}>`,
    ),
  ]),
)}
${dif.map(([k, j, v]) => `<label class=alert><input type=checkbox name=fix value="${k}:${j}" checked> ${docs[k]} ${['수량', '마감'][j]}　${esc(v)} → ${esc(s.p.PLAN[j])}</label>`).join('')}
${!goodP() ? note('수량은 1~999999 정수, 날짜는 YYYY-MM-DD로 입력하세요.', true) : !dif.length ? note('검사 위치 4곳 일치. 시장 근거와 변경 사유를 검토하세요.') : ''}
${act(btn('fix', '선택 항목 반영', 'primary', edit() && dif.length && goodP()), btn('fault', '오류 예제', '', edit()), btn('normal', '정상 예제', '', edit()))}<hr>
${upload('p')}<a href="/samples.zip" download>실습 파일 내려받기 ↓</a></section>
<section><h2>승인된 시장 근거 ${q.id}</h2><div class=line>${esc(q.text)}</div>
${last && !fresh() ? note('시장 근거나 원본이 바뀌었습니다. 이전 구매안은 보존하고 재승인 전에는 출력을 보류합니다.', true) : ''}
${field('reason', '검토 및 수정 사유', s.reason, true)}
${act(btn('approveP', '구매안 승인', 'primary', !blocked && review()), btn('zip', '문서 묶음 ZIP ↓', '', fresh()))}
${approved('buy')}<h3>연결된 문서와 원장</h3>${tbl(
    ['문서', '참조 항목'],
    [
      ['추진안 · 결재 요약', '시장 근거 ' + q.id],
      ['입찰안내서', '수량 · 마감일'],
      ['신구조문대비표', s.changes?.length ? s.changes.length + '건 수정' : '검토 대기'],
      ['구매 관리대장', fresh() ? esc(last.text) : '직전 승인 유지'],
    ],
  )}
${act(link(3))}</section></div>`;
}

const units = ['A', 'B', 'C', 'D'];
function qSign() {
  return JSON.stringify(s.q);
}
function qOK() {
  return valid() && top('quarter')?.base === qSign();
}
const okRow = (r) =>
  r[1] === '2026Q3' && [r[2], r[3]].every((v, i) => /^(0|[1-9]\d{0,5})$/.test(v) && (!i || +v <= 92));
function quarter() {
  const n = Object.keys(s.q).length;
  return `<div class=grid><section>${row('<h2>부서별 제출 현황</h2>', tag('2026년 3분기'))}
${tbl(
  ['부서', '유효 건수', '일수', '처리 상태'],
  units.map((k) => {
    let r = s.pending[k],
      v = s.q[k];
    return [
      k,
      v?.[0] ?? '—',
      v?.[1] ?? '—',
      r
        ? btn('check:' + k, okRow(r) ? '후보 검토' : '기간·값 오류', 'compact warn')
        : warnings().includes(k)
          ? tag('규칙 초과', true)
          : tag(v ? '유효' : '미제출', !v),
    ];
  }),
)}
${act(btn('complete', 'C 정정과 D 추가', 'primary', edit() && (!s.q.C || !s.q.D)), btn('correct', 'B 정정본 접수', '', edit() && s.q.B?.[0] !== 32), btn('misread', '판독 오류 실습', '', edit()))}
${note('오류 실습은 원문 18일을 13일로 잘못 읽은 상황을 재현합니다. 실제 파일 판독과 별개입니다.')}
${upload('q')}<a href="/samples.zip" download>부서 자료 예제 ↓</a>　<a href="/B.pdf" target="_blank">원본 B 보기 ↗</a>
<p id=uploadMsg class=muted>합성 양식 전용 · 파일당 3MB 이하 · PDF 첫 장</p></section>
<section>${row('<h2>집계와 정정</h2>', tag(valid() ? '검토 가능' : '잠정 집계', !valid()))}
${kpis([
  ['유효 부서', n + '/4'],
  ['현재 합계', sum() + '건'],
  ['전기 90건 대비', valid() ? signed(sum() - 90) : '대기'],
])}
${units.map((k) => `<small>${k}부서　${s.q[k]?.[0] ?? '미제출'}</small><div class=bar><div style="width:${((s.q[k]?.[0] || 0) * 100) / Math.max(1, ...Object.values(s.q).map((r) => r[0]))}%"></div></div>`).join('')}
${note(warnings().length ? '일수 규칙 초과 ' + warnings().join(', ') + '부서. 원문 또는 규칙을 재검토하세요.' : pending() ? '후보를 확인하기 전까지 기존 집계를 유지합니다.' : s.change || '반영 내역이 없습니다.', !valid())}
${act(btn('acceptQ', '합계 승인', 'primary', review() && valid()), btn('excel', 'Excel ↓', '', qOK()), btn('reportQ', 'HWPX ↓', '', qOK()))}
${approved('quarter')}</section></div>`;
}
let checking;
function check(k) {
  checking = k;
  let r = s.pending[k],
    src = s.source?.[k] || {},
    img = src.preview;
  dialog(
    k + '부서 원본 대조',
    tag(src.mode || '내장 합성 양식') +
      (img
        ? `<img style="max-height:265px;object-fit:contain" alt="판독 원본" src="${img}">`
        : note('입력 원본　' + esc((src.raw || r).join(' / ')))) +
      tbl(
        ['항목', '기존', '판독 후보', '반영값'],
        ['건수', '일수'].map((t, j) => [
          t,
          s.q[k]?.[j] ?? '—',
          esc(r[j + 2]),
          `<label><input id=sel${j} type=checkbox checked> 선택</label><input aria-label="반영 ${t}" id=v${j} value="${esc(r[j + 2])}">`,
        ]),
      ) +
      (r[1] !== '2026Q3'
        ? note('판독 분기 ' + esc(r[1]) + ' · 2026Q3 원본이 맞는지 확인하세요.', true) +
          (src.mode === 'OCR' ? field('ocrperiod', '원문에서 확인한 분기 코드', '') : '')
        : '') +
      (!review() ? note('보류 후 검토자로 전환해 후보를 확인하세요.') : '') +
      field('qwhy', '확인 사유', '원본 대조 완료') +
      act(
        btn('applyQ', '선택한 값 반영', 'primary', review() && (r[1] === '2026Q3' || src.mode === 'OCR')),
        btn('rejectQ', '반려하고 기존 유지', '', review()),
        btn('close', '보류'),
      ),
  );
}
function receive(r, src = {}) {
  let k = r[0];
  if (!units.includes(k)) throw Error('부서 코드는 A~D만 허용합니다.');
  if (s.pending[k] && !(k === 'C' && s.pending.C[1] === '2026Q2' && r[1] === '2026Q3')) {
    if (JSON.stringify(r) === JSON.stringify(s.pending[k])) return log(k + '부서 중복 제외');
    throw Error(k + '부서 기존 후보를 먼저 처리하세요.');
  }
  s.source ??= {};
  s.source[k] = src;
  s.pending[k] = r;
  log(k + '부서 후보 접수', r.join(' / '));
}
function timeline(n = 200) {
  return (
    s.events
      .slice(0, n)
      .map(
        ([t, r, l, d]) => `<div class=item><small>${esc(t)}　${esc(r)}</small><b>${esc(l)}</b><p>${esc(d)}</p></div>`,
      )
      .join('') || '<p>시연에서 저장한 내역이 이곳에 쌓입니다.</p>'
  );
}
function knowledge() {
  return `<div class="grid even"><section><h2>검증 규칙 등록</h2><p>확인한 사례를 동료에게 넘기고 다음 분기 자료에 적용하세요.</p>
${field('limit', '일수 상한 (1~92일)', '31') + field('rule', '판단 근거', '월별 실적을 보고하는 부서의 1개월 최대 일수 확인')}
${act(btn('propose', '규칙 검토 요청', 'primary', edit()))}
${s.rules.map((r, i) => `<div class=item><b>일수 ${r.value}일 초과 시 승인 보류</b><p>${esc(r.why)}</p>${r.approved ? btn('retire:' + i, '적용 해제', '', review()) : btn('activate:' + i, '승인 및 재검사', '', review())}</div>`).join('')}
<h2>승인본 다시 열기</h2>${['market', 'buy', 'quarter'].map((k, i) => `<h3>${names[i + 1]}</h3>${s[k].map((v) => `<details><summary>${v.id} · ${v.when}</summary><pre>${esc(v.lines.join('\n'))}</pre></details>`).join('') || '<p>승인 전</p>'}`).join('')}
</section>${box('업무 이력', field('find', '근거·수정 사유 검색', '') + act(btn('events', '기록 Excel ↓', '', s.events.length)) + '<div id=events>' + timeline() + '</div>')}</div>`;
}
const signed = (n) => (n > 0 ? '+' : '') + n + '건';
function calc() {
  const [n, m, a, b, c] = s.sim,
    t = (n * m) / 60,
    g = (t * a * b) / 10000,
    h = g - c / 60;
  const f = (n) => n.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
  return (
    kpis([
      ['기존 월 인시', f(t)],
      ['월 총확보', f(g)],
      ['월 순확보', f(h)],
      ['연간 순확보', f(12 * h)],
    ]) +
    note(
      h > 0
        ? '현업 시험 96인시 회수에 약 ' + f(96 / h) + '개월. 12개월 내 회수 기준은 월 8인시입니다.'
        : '순확보 시간이 0 이하입니다. 운영 부담을 재검토하세요.',
      h <= 0,
    ) +
    '<small>순확보 = 건수 × 건당 분 ÷ 60 × 적용 비중 × 단축률 − 추가 부담(분) ÷ 60. 개발비와 이용료는 제외합니다.</small>'
  );
}
function perf() {
  let a = s.counter;
  return `<section><h2>이 실습에서 관찰한 값</h2>${kpis([
    ['전망 승인', s.market.length + '건'],
    ['조건 선택 반영', (a.fixes || 0) + '곳'],
    ['자료 선택 반영', (a.selected || 0) + '칸'],
    ['직접 고친 판독값', (a.override || 0) + '칸'],
    ['승인 규칙', limits().length + '개'],
    ['파일 판독', (a.files || 0) + '건'],
  ])}<small>반복 실습을 포함한 브라우저 누계입니다. 내장 예제 버튼은 업로드 수에서 제외합니다. 판독 정확도는 정답 대조가 필요합니다.</small>${a.ms ? note('최근 파일 처리 ' + a.ms + ' ms · 요청부터 응답까지, 사람의 검토시간 제외') : ''}</section>
<div class="grid even"><section>${row('<h2>생산성 시뮬레이터</h2>', tag('가정 D', true))}
${['월 처리 건수', '건당 작업시간 (분)', '적용 비중 (%)', '대상 작업 단축률 (%)', '월 추가 부담 (분)'].map((l, i) => `<label>${row(l, '<b id=num' + i + '>' + s.sim[i] + '</b>')}<input data-sim=${i} type=range min=0 max=${[150, 600, 100, 100, 1200][i]} value=${s.sim[i]}></label>`).join('')}
${act(btn('preset:0', '보수적'), btn('preset:1', '기준'), btn('preset:2', '적극적'), btn('preset:3', '초깃값'))}<small>세 시나리오는 기존 100시간 기준으로 바뀝니다.</small></section>
${box('가정에 따른 확보 시간', '<div id=calc>' + calc() + '</div><h3>조직 역량으로 연결하는 방법</h3><p>확보 가능 시간을 근거 재검토와 후임자 훈련에 배정하고, 다음 회의에서는 실제 마친 검토 건수와 독립 재현 사례를 확인하세요.</p>' + act(btn('results', '실습 결과 Excel ↓')))}</div>`;
}
const pages = [home, market, purchase, quarter, knowledge, perf];
function render() {
  page = /^#[0-5]$/.test(location.hash) ? Number(location.hash[1]) : 0;
  const reporting = health.reportEnabled && location.hash === '#report';
  if (reporting) page = 1;
  $('nav').innerHTML = names
    .map(
      (n, i) =>
        `${i === 4 ? '<hr>' : ''}<a class="${page === i ? 'on' : ''}" href="#${i}"><svg viewBox="0 0 24 24"><path d="${icons[i]}"/></svg>${n}</a>`,
    )
    .join('');
  $('header').innerHTML =
    `<div class=row>${tag('합성 데모')} ${reporting ? '<a href="#1">← 시장정보 분석</a>' : health.model ? '면담 모델 ' + esc(health.model) : health.reportMode === 'api' ? '웹 체험판 · 실시간 API' : health.reportMode === 'examples' ? '웹 체험판 · 예시 문안' : '기본 실습 · 규칙과 예시 문안'}</div><div class=row><select aria-label="역할" id=role>${['통합 시연', '작성자', '검토자'].map((v) => '<option ' + (v === s.role ? 'selected' : '') + '>' + v + '</option>').join('')}</select>${btn('tour', '시연 안내')}${btn('reset', '초기화')}</div>`;
  if (reporting) return reports.mount($('article'));
  $('article').innerHTML =
    row(
      '<h1>' + names[page] + '</h1>',
      '<small>' +
        [
          '12월 실습 · 5개 조의 세 가지 업무',
          '1조 · 정정 이력과 시장 근거',
          '2·4조 · 기준정보와 문서',
          '3·5조 · 판독과 정정',
          '동료 검산 · 승인본 보존',
          '실습 계측과 가정 구분',
        ][page] +
        '</small>',
    ) + pages[page]();
  if (page === 1 && !edit()) all('article input:not(#search),article textarea').forEach((v) => (v.readOnly = true));
  if (page === 2 && !edit()) $('#reason').readOnly = true;
}
window.onhashchange = () => {
  $('dialog').close();
  render();
  window.scrollTo(0, 0);
};
function version(k, text, reason, lines, extra = {}) {
  let id = k[0].toUpperCase() + String(s[k].length + 1).padStart(2, '0'),
    when = new Date().toLocaleString('ko-KR');
  s[k].push({ id, text, reason, lines: [id + '　' + when, text, reason, ...lines], when, ...extra });
  log(names[['market', 'buy', 'quarter'].indexOf(k) + 1] + ' 승인 ' + id, text + ' / ' + reason);
  toast(id + ' 승인본을 보존했습니다.');
}
async function api(path, data, blob = false) {
  let r = await fetch('/' + path, {
    method: 'POST',
    body: data instanceof Blob ? data : JSON.stringify(data),
    headers: { 'X-Demo': '1' },
  });
  if (!r.ok) throw Error((await r.json()).error);
  return blob ? r.blob() : r.json();
}
async function download(name, data) {
  let u = URL.createObjectURL(await api('export', data, true)),
    a = document.createElement('a');
  a.download = name;
  a.href = u;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 2500);
}
const hw = (title, rows) => download(title + '.hwpx', { title, kind: 'hwpx', rows });
function setP(p) {
  s.p = p;
  s.changes = [];
  log('구매 조건표 불러오기', diff().length + '개 불일치');
}
function changeP(k, j, v) {
  let old = s.p[k][j];
  if (v === old) return;
  s.p[k][j] = v;
  s.changes ??= [];
  s.changes.push([docs[k], ['수량', '마감일'][j], old, v]);
  log('구매 조건 변경', s.changes.at(-1).join(' / '));
}
document.oninput = (e) => {
  if (e.target.closest('#report')) return;
  let t = e.target,
    idx = t.dataset.sim;
  if (idx != null) {
    s.sim[idx] = +t.value;
    $('#num' + idx).textContent = t.value;
    $('#calc').innerHTML = calc();
  }
  if (t.id === 'search') $('#company').innerHTML = companies(t.value);
  if (t.id === 'find') all('#events .item').forEach((x) => (x.hidden = !x.textContent.includes(t.value)));
  if (['outlook', 'why', 'reason'].includes(t.id)) {
    s[t.id] = t.value;
    if (t.id === 'reason') $('[data-a=zip]').disabled = !fresh();
  }
  save();
};
document.onchange = async (e) => {
  if (e.target.closest('#report')) return;
  let t = e.target;
  try {
    if (t.id === 'role') s.role = t.value;
    else if (t.id === 'company') s.firm = t.value;
    else if (t.id === 'table') {
      s.table = +t.value;
      log('대조 표 선택', s.table === 33 ? '장기 · 비교 가능' : '현물 · 보류');
    } else if (t.dataset.p) {
      changeP(...t.dataset.p.split(':'), t.value.trim());
    } else if (t.type === 'file') {
      let files = [...t.files];
      if (files.length > 4) throw Error('한 번에 4개까지 선택하세요.');
      let rev = token;
      for (let f of files) {
        if (f.size > 3000000) throw Error('파일당 3MB까지 가능합니다.');
        const tick = performance.now(),
          d = await api('read', f);
        if (rev !== token) return;
        s.counter.ms = Math.round(performance.now() - tick);
        if (t.id === 'mfile' && d.market) {
          s.prices = d.market;
          s.table = 31;
          log('전망 지수 입력', d.market.join(' / '));
        } else if (t.id === 'pfile' && d.purchase) setP(d.purchase);
        else if (t.id === 'qfile' && d.row) {
          receive(d.row, { mode: d.mode, preview: d.preview, raw: d.row });
        } else throw Error('현재 업무에 맞는 양식을 선택하세요.');
        s.counter.files = (s.counter.files || 0) + 1;
        save();
      }
      toast('판독 완료 · 후보를 확인하세요.');
    } else return;
    save();
    render();
  } catch (err) {
    render();
    toast(err.message);
  }
};

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'search' && $('#company').value) {
    s.firm = $('#company').value;
    save();
    render();
  }
});
document.onclick = async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  let [a, k] = b.dataset.a.split(':'),
    d = $('dialog');
  try {
    switch (a) {
      case 'close':
        return d.close();
      case 'tour':
        return dialog(
          '20분 시연 순서',
          note('합성 자료만 사용합니다. 통합 시연에서는 한 사람이 두 역할을 수행합니다. 역할 전환은 실습용입니다.') +
            (health.reportEnabled ? '<p>' + btn('goto:report', 'AI 보고서 별도 시연', 'compact') + '　두 PDF로 보고서를 만든 뒤 정정호로 바꿔 판단의 변화를 확인합니다.</p>' : '') +
            [
              '2분　교육 과제 5개와 실습 파일을 소개합니다.',
              '5분　노스라인 면담지를 열고 12월호 표 31을 33으로 바꾼 뒤 전망을 승인합니다.',
              '5분　수량·마감일 차이를 반영하고 구매안 승인 후 ZIP을 받습니다. 전망을 다시 승인해 구매안 재검토를 확인합니다.',
              '5분　C 정정과 D 추가 후 100건을 승인합니다. B 정정본을 반영하고 102건을 확인합니다. 판독 오류 실습에서는 원문 18일로 바로잡습니다.',
              '1분　이전 승인본을 찾고 일수 상한 규칙을 시험합니다.',
              '2분　실습 관찰값과 100시간 시나리오를 비교합니다.',
            ]
              .map((v, i) => `<p>${btn('goto:' + i, names[i], 'compact')}　${v}</p>`)
              .join(''),
        );
      case 'goto':
        d.close();
        location.hash = k;
        return;
      case 'reset':
        return dialog(
          '실습을 처음부터 시작할까요?',
          '<p>이 브라우저의 데모 입력·이력·승인본을 모두 지웁니다. 내려받은 파일은 유지됩니다.</p>' +
            act(btn('clear', '실습 기록 초기화', 'primary')),
        );
      case 'clear':
        s = start();
        save();
        token++;
        await reports.clear();
        d.close();
        location.hash = '0';
        break;
      case 'select':
        s.firm = k;
        location.hash = '1';
        break;
      case 'brief':
        return brief();
      case 'saveBrief':
      case 'printBrief': {
        let v = { questions: val('questions'), memo: val('memo'), due: val('due') };
        if (!v.questions) throw Error('질문을 작성하세요.');
        if (a === 'printBrief')
          return await hw('면담지', [
            firm().name,
            v.questions,
            '후속 확인일 ' + v.due,
            ...issues()
              .slice(0, 5)
              .map((i) => i.sources.join(' / ')),
          ]);
        s.notes[s.firm] = v;
        log(firm().name + ' 면담 질문 저장', v.due);
        d.close();
        break;
      }
      case 'model': {
        let dest = $('#answer');
        dest.textContent = '모델 요청 중…';
        try {
          dest.textContent = '모델 제안 · 검토 필요\n' + (await api('assist', { id: issues()[0].id })).text;
        } catch (err) {
          dest.textContent = err.message;
        }
        return;
      }
      case 'saveM':
      case 'acceptM': {
        if (s.table !== 33 || !val('why') || !val('outlook')) throw Error('장기 표와 판단 근거를 확인하세요.');
        s.outlook = val('outlook');
        s.why = val('why');
        if (a === 'saveM') {
          log('전망 검토 요청', s.outlook);
          toast('검토자로 전환해 승인할 수 있습니다.');
          break;
        }
        version(
          'market',
          '유럽 장기 전망(2029년)은 ' +
            s.prices[0].toFixed(2) +
            '에서 ' +
            s.prices[2].toFixed(2) +
            '으로 변동. 지수 차이 ' +
            (s.prices[2] - s.prices[0]).toFixed(2) +
            '. ' +
            s.outlook,
          s.why,
          [
            '합성 CMO 5월호 표 31 / 12월호 표 33 · 지수',
            '12월호 표 31은 현물로 제외',
            '별도 면담 이슈 · ' + firm().name,
            issues()[0].detail,
            issues()[0].unknown || '',
            issues()[0].sources.join(' / '),
          ],
        );
        break;
      }
      case 'exportM':
        if (top('market').reportId) return await reports.exportApproved(top('market'));
        return await hw('분기 시장분석 ' + top('market').id, top('market').lines);
      case 'fault':
        setP(baseline());
        break;
      case 'normal':
        setP({ PLAN: ['100', '2026-12-18'], SHEET: ['100', '2026-12-18'], NOTICE: ['100', '2026-12-18'] });
        break;
      case 'fix': {
        const picks = all('[name=fix]:checked');
        if (!picks.length) throw Error('수정할 항목을 선택하세요.');
        for (let el of picks) {
          let [doc, j] = el.value.split(':');
          changeP(doc, j, s.p.PLAN[j]);
        }
        s.counter.fixes = (s.counter.fixes || 0) + picks.length;
        break;
      }
      case 'approveP': {
        if (diff().length || !goodP() || !val('reason')) throw Error('조건과 사유를 다시 확인하세요.');
        s.reason = val('reason');
        version(
          'buy',
          '검토 수량 ' + s.p.PLAN[0] + '개 · 제출기한 ' + s.p.PLAN[1],
          s.reason,
          ['시장 근거 ' + quote().id, quote().text, ...(s.changes || []).map((r) => r.join(' / '))],
          { source: quote().id, base: JSON.stringify(s.p) },
        );
        break;
      }
      case 'zip': {
        if (!fresh()) throw Error('재승인이 필요합니다.');
        let v = top('buy'),
          l = v.lines;
        return await download('구매문서_' + v.id + '.zip', {
          kind: 'bundle',
          docs: [
            ['구매 검토의 근거 및 계획', ...l],
            ['제안서 제출 안내', ...l.slice(0, 2), '기한까지 증빙을 함께 제출합니다.'],
            [
              ...l.slice(0, 3),
              '대상 / 항목 / 이전 / 변경',
              ...l.slice(5),
              ...(!l.slice(5).length ? ['변경 없음'] : []),
            ],
            ['승인 요청 사항', ...l.slice(0, 5)],
          ],
          rows: [
            ['문서', '수량', '마감일', '시장 판본'],
            ...Object.entries(s.p).map(([k, r]) => [docs[k], ...r, v.source]),
          ],
        });
      }
      case 'complete': {
        let added = [];
        for (let u of ['C', 'D']) {
          if (s.q[u] || (s.pending[u] && s.source?.[u])) continue;
          s.q[u] = [25, 18];
          delete s.pending[u];
          added.push(u);
        }
        if (!added.length) throw Error('제출한 후보를 먼저 검토하세요.');
        s.change = added.join('·') + '부서 예제를 반영했습니다.';
        log(s.change, sum() + '건');
        break;
      }
      case 'correct':
        receive(['B', '2026Q3', 32, 18]);
        break;
      case 'misread':
        receive(['B', '2026Q3', s.q.B[0], 13], {
          raw: ['B', '2026Q3', s.q.B[0], 18],
          mode: '의도적 판독 오류',
          fault: true,
        });
        render();
        return check('B');
      case 'check':
        return check(k);
      case 'rejectQ':
        delete s.pending[checking];
        delete s.source?.[checking];
        log(checking + '부서 반려', val('qwhy'));
        d.close();
        break;
      case 'applyQ': {
        let u = checking,
          r = s.pending[u],
          before = sum(),
          candidate = [...r],
          n = 0,
          o = 0;
        for (let j = 0; j < 2; j++) {
          if ($('#sel' + j).checked) {
            n++;
            candidate[j + 2] = val('v' + j);
            if (String(r[j + 2]) !== candidate[j + 2]) o++;
          } else candidate[j + 2] = s.q[u]?.[j];
        }
        if ($('#ocrperiod')) candidate[1] = val('ocrperiod');
        if (!n || !okRow(candidate) || !val('qwhy')) throw Error('기간, 숫자, 선택 항목과 사유를 확인하세요.');
        if (s.source?.[u]?.fault && +candidate[3] !== 18) throw Error('원문 18일과 다릅니다. 저장을 보류합니다.');
        s.q[u] = candidate.slice(2).map(Number);
        delete s.pending[u];
        delete s.source?.[u];
        s.counter.selected = (s.counter.selected || 0) + n;
        s.counter.override = (s.counter.override || 0) + o;
        s.change = u + '부서 반영　' + before + ' → ' + sum() + '건　이번 변경 ' + signed(sum() - before);
        log(s.change, r.join(' / ') + ' → ' + candidate.join(' / ') + '　' + val('qwhy'));
        d.close();
        break;
      }
      case 'acceptQ':
        if (!valid()) throw Error('미처리 자료를 확인하세요.');
        version(
          'quarter',
          '합계 ' + sum() + '건 · 전기 대비 ' + signed(sum() - 90),
          s.change || '원본 대조',
          units.map((k) => k + '부서 ' + s.q[k][0] + '건 / ' + s.q[k][1] + '일'),
          { base: qSign() },
        );
        break;
      case 'excel':
        if (qOK())
          return await download('분기대장.xlsx', {
            kind: 'quarter',
            rows: [['부서', '분기', '건수', '일수'], ...units.map((k) => [k, '2026Q3', ...s.q[k]])],
          });
        break;
      case 'reportQ':
        if (qOK()) return await hw('분기 업무현황 ' + top('quarter').id, top('quarter').lines);
        break;
      case 'propose': {
        let v = +val('limit');
        if (!Number.isInteger(v) || v < 1 || v > 92 || !val('rule'))
          throw Error('1~92일 사이의 상한과 근거가 필요합니다.');
        s.rules.push({ kind: 'days', value: v, why: val('rule') });
        log('규칙 제안 ' + v + '일', val('rule'));
        break;
      }
      case 'activate':
      case 'retire':
        s.rules[k].approved = a === 'activate';
        log(
          a === 'activate' ? '검증 규칙 승인' : '규칙 적용 해제',
          s.rules[k].value + '일 / 재검토 ' + warnings().length + '개 부서',
        );
        break;
      case 'events':
        return await download('이력.xlsx', { rows: [['일시', '역할', '작업', '상세'], ...s.events] });
      case 'results':
        return await download('실습결과.xlsx', {
          rows: [
            ['구분', '지표', '값'],
            ...all('article .kpis>div').map((v, i) => [
              i < 6 ? '실습' : '가정',
              v.firstChild.textContent,
              v.lastChild.textContent,
            ]),
            ...s.sim.map((v, i) => ['가정', ['건수', '분', '적용%', '단축%', '부담 분'][i], v]),
          ],
        });
      case 'preset':
        s.sim = [
          [50, 120, 30, 30, 180],
          [50, 120, 50, 50, 300],
          [50, 120, 70, 70, 600],
          [20, 120, 50, 60, 120],
        ][k];
        break;
    }
    save();
    render();
  } catch (err) {
    if (d.open) {
      d.querySelector('.feedback')?.remove();
      let p = document.createElement('p');
      p.className = 'feedback alert';
      p.textContent = err.message;
      d.append(p);
      p.scrollIntoView();
    } else toast(err.message);
  }
};
render();
