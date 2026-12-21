import {compareBody,bodyKey,bodyReady,reportBody} from './control.js?v=res1'
import {relay,measureWork} from './relay.js?v=res1';
import {five,checkLink,clauses} from './five.js?v=res1';
import * as up from './uxplus.js?v=u4';
import {team3} from './team3.js?v=res1';
import {quarterHome, mount as quarterMount} from './quarterdesk.js?v=res1';
import { actual, library, ribbon } from './actual.js?v=u3';
import { initTrace, observe } from './observation.js?v=p20';
import { sections, purchaseForm, purchaseDocs, columnsInfo, trends } from './operations.js?v=res1';
import { forecastDesk } from './forecast.js?v=w1';
import { landing, mainNav, documents, learning, experience } from './experience.js?v=res1';
import { previewFile } from './preview.js?v=1';
import { createDesk } from './desk.js?v=recover1';
import { protectWorkspace } from './sync.js?v=res1';
import { changesDesk, changeSign, outdated } from './changes.js?v=p20';
import { createConnect } from './connect.js?v=res1';
import { createResearch } from './research.js?v=recover1';
import { fieldDesk } from './field.js?v=t32';
import { costDesk } from './cost.js?v=recover1';
import { columnPicker, selectedColumns } from './columns.js?v=p20';
import { connect, endpoint, request } from './client.js?v=recover1';
import { readQuarter } from './reader.js?v=p20';
import { createReportWorkbench } from './report.js?v=recover1';

const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)],
  esc = (v) =>
    String(v ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
const [db, earth, health] = await Promise.all([
  request('assets/demo.json'),
  request('assets/earth.json'),
  connect(),
]).catch((error) => {
  $('article').innerHTML =
    '<h1>실습을 시작할 수 없습니다</h1><p>' + esc(error.message) + '</p><a class="btn" href="./">다시 열기</a>';
  throw error;
});
db.partners.find((p) => p.id === 'P01').en = 'Northline Energy';
const names = ['업무 종합 현황', '시장정보 분석', '구매·계약', '자료 취합·검증', '지식과 인수인계', '성과 대시보드'];
const key = 'ai4pm.php.' + health.storageId,
  sampleDate = (date, days) =>
    new Date(Date.now() + 32400000).toISOString().slice(0, 10) <= '2026-12-18'
      ? date
      : new Date(Date.now() + 32400000 + 86400000 * days).toISOString().slice(0, 10),
  baseline = () => ({
    PLAN: ['100', sampleDate('2026-12-18', 5), 'USD', sampleDate('2027-03-15', 92)],
    SHEET: ['110', sampleDate('2026-12-18', 5), 'USD', sampleDate('2027-03-15', 92)],
    NOTICE: ['100', sampleDate('2026-12-20', 7), 'USD', sampleDate('2027-03-15', 92)],
  });
const start = () => ({
  role: health.pilot ? (health.pilot[1] === 'R' ? '검토자' : '작성자') : '통합 시연',
  firm: 'P01',
  market: [],
  buy: [],
  quarter: [],
  events: [],
  rules: [],
  prices: [31.2, 28.5, 33.1],
  table: 31,
  p: baseline(),
  reason: health.pilot ? '' : '추진안 원본과 대조',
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
const pilotRole = health.pilot ? (health.pilot[1] === 'R' ? '검토자' : '작성자') : null;
if (pilotRole) s.role = pilotRole;
window.addEventListener('storage', (ev) => {
  if (ev.key === 'p20.identity') location.reload();
});
initTrace(health.pilot);
const top = (k) => s[k].at(-1),
  firm = () => db.partners.find((x) => x.id === s.firm);
const issues = () => db.issues.filter((i) => db.sites.some((t) => t.id === i.site && t.partners.includes(s.firm)));
for (const i of db.issues) {
  i.unknown ??= '';
  i.prior ??= '';
}
const edit = () => s.role !== '검토자',
  review = () => (pilotRole ? pilotRole === '작성자' : s.role !== '작성자');
const workspaceState = protectWorkspace(key, () => s, start);
const save = () => workspaceState.save();
workspaceState.bind(() => page);
const originText = (f) =>
  f ? f.name + ' · ' + f.hash.slice(0, 12) + (f.sheet ? ' · ' + f.sheet + '쪽' : '') : '내장 합성 자료';
async function sourceFile(f) {
  const raw = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
  return { name: f.name.slice(0, 160), hash: Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join('') };
}
const currencies = new Set([
  'USD',
  'EUR',
  'KRW',
  'JPY',
  'GBP',
  'CAD',
  'AUD',
  'CHF',
  'CNY',
  'HKD',
  'SGD',
  'SEK',
  'NOK',
  'NZD',
  'AED',
  'INR',
  'BRL',
  'DKK',
  'CZK',
  'PLN',
  'ZAR',
  'MXN',
  'HUF',
  'KZT',
  'RUB',
]);
let eventQueue = Promise.resolve();
function log(title, detail = '') {
  s.events.unshift([new Date().toLocaleString('ko-KR'), s.role, title, detail]);
  const persisted = save();
  const event = { role: s.role, title: title.slice(0, 160), detail: String(detail).slice(0, 5000) };
  eventQueue = eventQueue
    .then(async () => {
      await persisted;
      await workspaceState.flush();
      return request(endpoint('event'), event);
    })
    .catch((error) => {
      toast('이력은 브라우저에만 남았습니다. ' + error.message);
    });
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
const valid = () => units().every((k) => !!s.q[k]) && !Object.keys(s.pending).length && !warnings().length;
const warnings = () => Object.keys(s.q).filter((k) => limits().some((v) => s.q[k][1] > v));
const quote = () =>
  s.receipt || top('market') || { id: 'M00', text: '교육용 선승인 문장. 5월호 표 31과 12월호 표 33의 장기 전망을 대조했다.' };
const fresh = () => bodyReady(s) && (top('buy')?.passage??null)===(s.passage??null) &&
  !s.receipt?.forecastStale &&
  (!s.receipt ? !top('market')?.forecastStale : true) &&
  (s.receipt || !top('market')?.marketSignature || signedMarket()) &&
  goodP() &&
  (!health.pilot || (quote().id !== 'M00' && s.reason.trim() !== '추진안 원본과 대조')) &&
  JSON.stringify(top('buy')?.sections) === JSON.stringify(sections(s, health.pilot)) &&
  top('buy')?.source === quote().id &&
  (top('buy')?.fileHash || '') === (s.purchaseFile?.hash || '') &&
  (top('buy').replay || '') === replay() &&
  top('buy').base === JSON.stringify(s.p) &&
  top('buy').reason.trim() === s.reason.trim();
const pending = () => Object.keys(s.pending).length;
function qStatus(k) {
  const r = s.pending[k];
  if (r) return !okRow(r) ? '기간·값 오류' : s.q[k] ? '정정 검토' : '신규 검토';
  return !s.q[k] ? '미제출' : warnings().includes(k) ? '규칙 초과' : '반영 완료';
}
function qOverview() {
  const keys = units(),
    num = (t) => keys.filter((k) => qStatus(k) === t).length;
  const errors = num('기간·값 오류') + num('규칙 초과'),
    missing = num('미제출'),
    check = num('정정 검토') + num('신규 검토');
  const text =
    [
      [errors, '오류'],
      [missing, '미제출'],
      [check, '검토 대기'],
    ]
      .filter(([n]) => n)
      .map(([n, t]) => t + ' ' + n + '건')
      .join(' · ') || (qOK() ? (pilotRole ? '검토본 저장' : '승인 완료') : pilotRole ? '저장 대기' : '승인 대기');
  const ok = num('반영 완료');
  const projected =
    !errors && !missing && check
      ? keys.reduce((total, k) => total + (s.pending[k] ? +s.pending[k][2] : s.q[k][0]), 0)
      : null;
  return { ok, text, projected };
}
const purchaseState = () =>
  diff().length
    ? '불일치 ' + diff().length + '곳'
    : !goodP()
      ? '형식 확인'
      : top('buy') && !fresh()
        ? pilotRole
          ? '재작성 필요'
          : '재승인 필요'
        : fresh()
          ? pilotRole
            ? '검토본 저장'
            : '승인 완료'
          : '검토 가능';
const staffKey = key + '.staff';
const selectedStaff = () => {
  const v = Number(sessionStorage.getItem(staffKey) ?? 1);
  return Number.isInteger(v) && v >= 0 && v < 12 ? v : 1;
};
const chooseStaff = (i) => sessionStorage.setItem(staffKey, String(i));
const marketHooks = {
  selectedStaff,
  chooseStaff,
  health,
  esc,
  toast,
  role: () => s.role,
  latest: () => top('market'),
  nextVersion: () => 'M' + String(s.market.length + 1).padStart(2, '0'),
  publish: (text, reason, lines, extra) => version('market', text, reason, lines, extra),
};
const reports = createReportWorkbench(marketHooks);
const research = createResearch(marketHooks);
const network = createConnect(
  {
    ...marketHooks,
    meetingSources:()=>{
      return {share:x=>{s.shareNote=x;save()},saved:s.meetLinks||{},set:(k,x)=>{if(edit()){s.meetLinks={...s.meetLinks,[k]:x};save()}}}
    },
    goCompany: (k) => {
      s.firm = k;
      save();
      location.hash = '1';
    },
  },
  earth,
);
const desk = createDesk({
  ...marketHooks,
  read: () => s,
  network,
  research,
  canReview: review,
  hw: (...args) => hw(...args),
  approve: async (reason) => {
    if (!review()) throw Error('검토자 역할을 확인하세요.');
    await workspaceState.flush();
    version(
      'market',
      '노스라인 출하 서류 발급 예정일은 12월 9일에서 12일로 정정됐다. 계약상 납기는 추가 확인이 필요하다.',
      reason,
      [
        '합성 주간동향 · 정정 전 12월 9일 / 정정 후 12월 12일',
        '근거 S01-R1 · 노스라인 정정 공지 2026-12-06',
        '면담 M001 · 공급 일정 변경 시 서면 회신 요청',
        '후속 조치 · 계약상 납기 변경 여부를 원문으로 확인한다.',
      ],
      { company: 0, correction: 'S01-R1', iso: new Date(Date.now() + 32400000).toISOString().slice(0, 10) },
    );
    await workspaceState.flush();
  },
});
function reportLink() {
  if (!health.reportEnabled) return '';
  return `<a class="report-link" href="#report">
    <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 3h13l7 7v19H6z M19 3v7h7 M11 23h10 M11 18l3-4 3 2 4-4"/></svg>
    <span><b>${health.reportMode === 'examples' ? '두 호 비교 보고서 연습' : '두 호 비교 보고서 작성'}</b><small>두 호의 전망과 정정 근거를 비교하고 한글 문서를 만드세요.</small></span>
    <span aria-hidden="true">↗</span></a>`;
}
function home() {
  const recheck=Object.entries(s.desks || {}).filter(([i,m])=>m.records.length&&(outdated(s,m,+i,fresh,qOK)||m.records.at(-1).signature!==changeSign(m)||m.records.at(-1).gap)).length;
  return `${quarterHome()}<section class="fd-today" id="pToday">
  <div class="spread"><h2>오늘 확인할 업무</h2><a href="#common">연료실 통합 업무함 →</a></div>
  <p id="upClock"></p><div id="pFollow">개인 일정 확인 중…</div>
  <div class="fd-short">
    <a href="#2"><small>구매 조건</small><b>${diff().length?'불일치 '+diff().length+'곳':esc(purchaseState())}</b>수량 · 마감 · 통화 · 인도일</a>
    <a href="#3"><small>부서 자료</small><b>${esc(qOverview().text)}</b>검토 완료 ${qOverview().ok} / ${units().length}개 부서</a>
    <a href="#changes"><small>일정·수급</small><b>변경 재확인 ${recheck}건</b>일정 · 수급 · 주기계획</a>
    <a href="#connect" id="fdQueue"><small>해외 면담 · 부서</small><b>후속 업무 확인</b></a>
  </div><div class="spread"><span id="upQuarter"></span><a href="#field" id="pReviews">실증함 열기 ↗</a></div></section>
  <div class="t3home"><b>3조 · 후행주기 종합관리</b><span id="upTeam">합성 회신 12건부터 본부별 보고서까지</span><a href="#team3">포화도 관리 열기 →</a></div>
  <div id="upPersonal"></div>${landing()}
 <div class="ux-cont"><a href="#docs">내 결과물 보기 · ${pilotRole ? '검토본' : '승인'} ${s.market.length + s.buy.length + s.quarter.length}건 ↗</a>
 <a href="#1">공급망 지도와 분기 전망 ↗</a><a href="assets/samples/samples.zip" download>합성 실습 파일 ZIP ↓</a></div>
 ${s.events.length ? `<details class="ux-recent"><summary>최근 작업 ${s.events.length}건</summary>${timeline(4)}${link(4, '전체 이력')}</details>` : ''}`;
}
function map() {
  const paths = earth.rings
    .map((r) => 'M' + r.map(([x, y]) => [x + 180, 83 - y].map((n) => n.toFixed(1)).join(',')).join('L') + 'Z')
    .join('');
  return `<div class=map><svg viewBox="0 0 360 160"><path d="${paths}" fill="#37728a" stroke="#194963" stroke-width=".32"/></svg>${db.partners
    .map((p) => {
      let [x, y] = db.sites.find((t) => t.partners.includes(p.id) && t.point).point;
      return `<button class="pin ${p.id === s.firm ? 'active' : ''}" data-a="select:${p.id}" aria-label="${p.id === 'P01' ? 'Northline Energy' : p.en}" title="${p.id === 'P01' ? 'Northline Energy' : p.en}" style="left:${(180 + x) / 3.6}%;top:${(83 - y) / 1.6}%"></button>`;
    })
    .join('')}<small>Natural Earth · 가상 지점</small></div>`;
}
const verdict = (title, body, warn = false) =>
  `<div class="ux-verdict ${warn ? 'ux-warn' : ''}"><strong>${esc(title)}</strong><p>${esc(body)}</p></div>`;
const marketSignature = () =>
  JSON.stringify([
    s.firm,
    s.table,
    s.prices,
    s.marketInfo,
    s.priceFile?.hash || '',
    (s.why ?? '표 제목과 대상 연도, 단위를 대조함').trim(),
    (s.outlook ?? '변동 원인은 공급사에 추가로 확인한다.').trim(),
  ]);
const signedMarket = () => top('market')?.marketSignature === marketSignature();
function market() {
  const mi = columnsInfo(s);
  let p = firm(),
    news = issues(),
    match = s.table === columnsInfo(s).last;
  const [a, b, c] = s.prices.map((n) => n.toFixed(2));
  const feeds = [...news, ...news.slice(0, 3)];
  const unique = new Set(feeds.map((i) => i.id));

  return `${verdict(match ? '장기 전망 지수가 ' + (c === a ? '같습니다.' : Math.abs(c - a).toFixed(2) + '포인트 ' + (Number(c) > Number(a) ? '올랐습니다.' : '내렸습니다.')) : '현재 선택은 장기 전망과 현물 지수를 섞고 있습니다.', match ? '' + mi.base + '월호와 ' + mi.month + '월호의 ' + mi.year + '년 전망 차이입니다. 원인과 판단 근거를 작성하세요.' : '' + mi.month + '월호 표 ' + mi.last + '을 골라 같은 대상 연도의 장기 지수를 비교하세요.', !match)}${reportLink()}<div class=grid><section>${row('<h2>공급망과 면담 준비</h2>', tag(p.region + ' / ' + p.country))}<div class=row><input style="flex:1" id=search placeholder="기업명 또는 기업 코드 검색" aria-label="기업 검색"><select id=company aria-label="기업 선택">${companies()}</select></div>${map()}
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
<section><div class="p-trends"><b>장기 지수 자동 비교</b>${trends(s)
    .map((t) => '<p>' + esc(t) + '</p>')
    .join(
      '',
    )}<small>같은 전망 연도 · 발행월 기준 · 자료가 없는 달은 계산에서 제외</small></div>${row('<h2>분기 전망 대조</h2>', tag('규칙 계산'))}<p>${mi.year}년 유럽 변환시장 · 합성 지수</p>
${tbl(
  ['발행호', '표 번호', '유형', '지수'],
  [
    [mi.base + '월', mi.first, '장기', a],
    [mi.month + '월', mi.spot, '현물', b],
    [mi.month + '월', mi.last, '장기', c],
  ],
)}
<details><summary>시장표 XLSX 가져오기</summary><a href="assets/samples/samples.zip" download>market.xlsx 포함 ZIP ↓</a><input type=file id=mfile accept=".xlsx" ${edit() ? '' : 'disabled'}></details><label>${mi.base}월호 장기 전망과 비교할 ${mi.month}월호 표<select class=wide aria-label="12월호 비교 표" id=table ${edit() ? '' : 'disabled'}><option value=${mi.spot}>표 ${mi.spot} · 현물</option><option value=${mi.last} ${match ? 'selected' : ''}>표 ${mi.last} · 장기</option></select></label>
${note(match ? '비교 가능　장기 전망 지수 ' + (Number(c) >= Number(a) ? '+' : '') + (c - a).toFixed(2) + '<br>두 발행 시점의 전망 차이입니다.' : '인용 보류　표 번호는 같지만 현물과 장기가 섞여 있습니다. ' + mi.month + '월호 표 ' + mi.last + '을 확인하세요.', !match)}
${field('outlook', '담당자 해석 · 준비 문안 수정 가능', s.outlook ?? '변동 원인은 공급사에 추가로 확인한다.', true)}
${field('why', '판단 근거', s.why ?? '표 제목과 대상 연도, 단위를 대조함')}
${act(btn('saveM', '검토 요청', '', edit() && match), btn('acceptM', signedMarket() ? '전망 승인 완료' : '전망 승인', 'primary', review() && match && !signedMarket()), btn('exportM', '한글 미리보기', '', !!top('market')))}
${approved('market')}${top('market') ? act(link(2, '구매안에서 승인 근거 확인')) : '<small>전망을 승인하면 구매안에서 인용할 수 있습니다.</small>'}</section></div>`;
}
function companies(q = '') {
  return db.partners
    .filter((p) => Object.values(p).join(' ').toLowerCase().includes(q.toLowerCase()))
    .map(
      (p) =>
        `<option value=${p.id} ${p.id === s.firm ? 'selected' : ''}>${p.id === 'P01' ? 'Northline Energy' : p.en}</option>`,
    )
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
        btn('printBrief', '면담지 미리보기', 'primary'),
        btn('model', '연결 모델에 질문', '', !!health.model),
      ) +
      `<p id=answer>${health.model ? '연결 요청 시 첫 합성 회신만 설정한 모델에 보냅니다.' : '연결 모델 미설정 · 오프라인 예시 사용'}</p>`,
  );
  $('#questions').rows = 10;
}
const docs = { PLAN: '구매계획', SHEET: '조건표', NOTICE: '안내서' };
const diff = () =>
  ['SHEET', 'NOTICE'].flatMap((k) => s.p[k].map((v, j) => (v !== s.p.PLAN[j] ? [k, j, v] : null)).filter(Boolean));
const pLabels = ['수량', '마감일', '통화', '인도일'];
const fullP = () => s.p.PLAN.length === 4;
const dayOK = (v) =>
  /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const pastPurchase = () => s.p.PLAN[1] < new Date(Date.now() + 32400000).toISOString().slice(0, 10);
const replay = () => (s.replay ? String(s.replayWhy || '').trim() : '');
const goodP = () =>
  (s.replay ? replay().length >= 5 : !pastPurchase()) &&
  (!fullP() || (currencies.has(s.p.PLAN[2]) && dayOK(s.p.PLAN[3]) && s.p.PLAN[3] >= s.p.PLAN[1])) &&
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
    blocked = !bodyReady(s) || sections(s,health.pilot).some(x=>x.trim().length<4) || q.forecastStale || dif.length || !goodP() || (health.pilot && q.id === 'M00');
  const conclusion = !bodyReady(s)?'본문 조건 대조 필요':dif.length
    ? '구매계획과 다른 조건이 ' + dif.length + '곳 있습니다.'
    : !goodP()
      ? '기준값 확인이 필요합니다.'
      : fresh()
        ? '구매안 ' + last.id + ' 승인 완료'
        : last
          ? '기준이나 사유가 바뀌어 재승인이 필요합니다.'
          : '검사한 조건이 모두 일치합니다.';
  return `${clauses(s,sections(s,health.pilot),esc)}${verdict(conclusion, dif.length ? '기준값을 먼저 확인한 뒤 바꿀 항목만 선택하세요.' : fresh() ? '승인한 조건을 확인하고 한글 4종과 엑셀 대조표를 보관하세요.' : '구매계획 원문과 시장 근거, 검토 사유를 확인하세요.', blocked || (last && !fresh()))}<div class="grid ux-purchase"><section>${row('<h2>공통 조건 대조</h2>', tag(dif.length + '개 불일치', !!dif.length))}
<div class="f-columns"><label>일정 검토 방식<select id="pMode" ${edit() ? '' : 'disabled'}><option value="new">신규 구매 · 오늘 이후 제출</option><option value="old" ${s.replay ? 'selected' : ''}>과거 재현 · 실습 전용</option></select></label>
${s.replay ? `<label>재현 사유 (5자 이상)<input id="pReplay" maxlength="120" value="${esc(s.replayWhy || '')}" ${edit() ? '' : 'readonly'}></label>` : ''}
${pastPurchase() && !s.replay ? note('제출기한이 한국시간 기준 과거입니다. 신규 일정은 승인할 수 없습니다. 과거 사례는 재현 모드에서 사유를 기록하세요.', true) : s.replay ? note('과거 재현용입니다. 사유 입력 후 다른 곳을 클릭해 조건을 확인하세요.', true) : ''}</div>
<p>${fullP() ? '구매계획 기준 4개 조건을 대조합니다.' : '기본 양식 · 수량과 마감일만 대조합니다.'} 변경할 셀만 선택하세요.</p>
${tbl(
  ['원본', '수량 (개)', '제출기한', ...(fullP() ? ['통화', '인도일'] : [])],
  Object.entries(s.p).map(([k, r]) => [
    docs[k],
    ...r.map(
      (v, j) =>
        `<label class="ux-pcell"><span>${pLabels[j]}${j === 0 ? ' (개)' : ''}</span><input aria-label="${docs[k]} ${pLabels[j]}" class="${v !== s.p.PLAN[j] ? 'warn' : ''}" style="min-width:${j % 2 ? 115 : 68}px" maxlength="${j === 2 ? 3 : 10}" data-p="${k}:${j}" value="${esc(v)}" ${edit() ? '' : 'readonly'}><small>${v !== s.p.PLAN[j] ? '기준 ' + esc(s.p.PLAN[j]) : k === 'PLAN' ? '기준' : '일치'}</small></label>`,
    ),
  ]),
)}
${dif.map(([k, j, v]) => `<label class=alert><input type=checkbox name=fix value="${k}:${j}" checked> ${docs[k]} ${pLabels[j]}　${esc(v)} → ${esc(s.p.PLAN[j])}</label>`).join('')}
${!goodP() ? note('수량은 양의 정수, 날짜는 YYYY-MM-DD, 통화는 시연 허용 목록에서 선택하세요. 인도일은 제출기한보다 빠를 수 없습니다.', true) : !dif.length ? note('검사 위치 ' + (fullP() ? 8 : 4) + '곳 일치. 시장 근거와 변경 사유를 검토하세요.') : ''}
${fullP() ? `<details><summary>허용 통화 ${currencies.size}종 · 시연 기준</summary><p>${[...currencies].join(' · ')}</p></details>` : ''}
<small>근거 파일　${esc(originText(s.purchaseFile))}</small>
${act(btn('fix', '선택한 값으로 수정', 'primary', edit() && dif.length && goodP()), btn('fault', '오류 예제', '', edit()), btn('normal', '정상 예제', '', edit()), btn('extended', '통화·인도일 오류 예제', '', edit()))}<hr>
${upload('p')}<a href="assets/samples/samples.zip" download>실습 파일 내려받기 ↓</a>　<a href="assets/samples/field-buy.xlsx" download>4개 조건 한글 양식 ↓</a></section>
<section><h2>${q.id === 'M00' ? '실습용 기본 근거' : '승인한 시장 근거'} ${q.id}</h2><div class=line>${esc(q.text)}</div>
${q.forecastStale&&s.receipt?'<p class="alert" id="fqStale"><a href="#handover">분기 수신본을 다시 확인하세요.</a></p>':q.forecastStale?'<p class="alert" id="fqStale">분기 전망 근거가 변경되었습니다. <a href="#quarterpractice">변환 전망을 검토하고 다시 인계하세요.</a></p>':''}
${health.pilot ? note('실증용 구매문서에는 직접 작성한 시장 근거와 검토 사유가 필요합니다.', true) : ''}<div id="uxStale" class="alert" ${last && !fresh() ? '' : 'hidden'}>시장 근거, 검토 사유 또는 원본이 바뀌었습니다. 이전 구매안은 보존하고 재승인 전에는 출력을 보류합니다.</div>
${purchaseForm(s, esc, edit(), health.pilot)}${field('reason', '검토 및 수정 사유', s.reason, true)}<small>${blocked ? '기준값과 불일치를 먼저 해결하세요.' : !review() ? '검토 권한으로 전환하면 승인할 수 있습니다.' : '승인 후 문서를 미리 보고 각각 내려받을 수 있습니다.'}</small>
${act(btn('approveP', fresh() ? '✓ ' + last.id + ' 승인 완료' : last ? '변경 내용 재승인' : '구매안 승인', fresh() ? '' : 'primary', !blocked && review() && !fresh() && !!s.reason.trim()), btn('zip', '구매 문서 5개 미리보기', '', fresh()))}
${last ? `<div id="uxApproved" class="ux-done" ${fresh() ? '' : 'hidden'}><b>구매안 ${esc(last.id)} 승인 완료</b><small>${esc(last.when)} · 한글 4종과 엑셀 조건대조표 1종</small><p>문서를 확인한 뒤 내려받으세요. 수정하면 다시 승인해야 합니다.</p>${btn('reviseBuy', '수정본 작성', 'compact', edit())}</div>` : approved('buy')}<h3>연결된 문서와 원장</h3>${tbl(
    ['문서', '참조 항목'],
    [
      ['추진안 · 결재 요약', '시장 근거 ' + q.id],
      ['입찰안내서', pLabels.slice(0, s.p.PLAN.length).join(' · ')],
      ['신구조문대비표', s.changes?.length ? s.changes.length + '건 수정' : '검토 대기'],
      ['구매 관리대장', last ? esc(last.id + ' · ' + last.text) : '승인 전'],
    ],
  )}
${act(link(3))}</section></div>`;
}

const units = () => s.units || ['A', 'B', 'C', 'D'];
const quarterCode = () => s.period || '2026Q3';
function qSign() {
  return JSON.stringify([s.q, s.evidence || {}, s.period, s.units, s.previous]);
}
function qOK() {
  return valid() && top('quarter')?.base === qSign();
}
const okRow = (r) =>
  r[1] === quarterCode() && [r[2], r[3]].every((v, i) => /^(0|[1-9]\d{0,5})$/.test(v) && (!i || +v <= 92));
function quarter() {
  const summary = qOverview(),
    n = summary.ok;
  const issues = units()
    .filter((k) => qStatus(k) !== '반영 완료')
    .map((k) => k + '부서 ' + qStatus(k));
  return `${verdict(issues.length ? issues.join(' · ') : qOK() ? '분기 집계 승인 완료' : '부서 자료가 모두 반영됐습니다.', issues.length ? (top('quarter') ? '직전 승인 ' + top('quarter').id + ' · ' + top('quarter').text + '. ' : '') + (summary.projected == null ? '오류와 미제출 자료를 확인해야 합계를 승인할 수 있습니다.' : '정정 자료 반영 시 ' + summary.projected + '건 예상. 기존 합계는 ' + sum() + '건입니다.') : qOK() ? '한글 보고서 또는 엑셀 집계표를 확인하세요.' : '전기와의 차이를 검토한 뒤 합계를 승인하세요.', !!issues.length)}<div class=grid><section>${row('<h2>부서별 제출 현황</h2>', tag(quarterCode()))}
<details class="f-columns" id="qInbox"><summary>3조 제출·정정 관리 · ${issues.length}곳 확인</summary>
<p>요청 기록은 내부 메모입니다. 자동 발송되지 않습니다.</p>
${units()
  .map(
    (k) =>
      `<div class="row"><b>${k} · ${esc(s.pending[k] && s.source?.[k]?.fault ? '판독 오류' : qStatus(k))}</b><small>${esc(s.qQueue?.[k] || '')}</small>${btn('follow:' + k, s.q[k] ? '정정 확인 기록' : '제출 요청 기록', 'compact', edit())}</div>`,
  )
  .join('')}
${(s.qFailures || []).map((x) => '<div class="alert">' + esc(x) + '</div>').join('')}</details>
<details class="f-columns"><summary>취합 기준 설정 · ${units().length}개 부서</summary>
<label>대상 분기<input id="pPeriod" maxlength="6" value="${esc(quarterCode())}"></label>
<label>부서 코드 A~Z · 쉼표 구분<input id="pUnits" maxlength="76" value="${esc(units().join(','))}"></label>
<label>직전 합계<input id="pPrior" type="number" min="0" value="${s.previous ?? 90}"></label>
${btn('configureQ', '새 취합 시작', '', edit())}<p>기존 확정 이력은 보존됩니다. XLSX는 한 파일에 부서별 한 행씩 최대 26행을 넣을 수 있습니다.</p></details>
${tbl(
  ['부서', '유효 건수', '일수', '처리 상태'],
  units().map((k) => {
    let r = s.pending[k],
      v = s.q[k];
    return [
      k,
      v?.[0] ?? '—',
      v?.[1] ?? '—',
      r
        ? btn('check:' + k, qStatus(k), 'compact warn')
        : warnings().includes(k)
          ? tag('규칙 초과', true)
          : tag(qStatus(k), !v),
    ];
  }),
)}
${s.period ? '' : act(btn('complete', 'C 정정과 D 추가', 'primary', edit() && (!s.q.C || !s.q.D)), btn('correct', 'B 정정본 접수', '', edit() && s.q.B?.[0] !== 32), btn('misread', '판독 오류 실습', '', edit()))}
${note('오류 실습은 원문 18일을 13일로 잘못 읽은 상황을 재현합니다. 실제 파일 판독과 별개입니다.')}
<label>취합 PDF 판독 쪽 <input type="number" id="qPage" min="1" max="500" value="1" style="max-width:86px"></label>${Object.entries(
    s.evidence || {},
  )
    .map(
      ([k, x]) =>
        `<details><summary>${k}부서 · 최종 반영 근거</summary><p>${esc(originText(x))} / ${esc(x.mode)}</p><p>${esc(x.original.join(' · '))} → ${esc(x.applied.join(' · '))}</p><p>${esc(x.reason)}</p><small>${esc(x.hash)}</small>${verifyOrigin(x)}</details>`,
    )
    .join('')}
${upload('q')}<a href="assets/samples/samples.zip" download>부서 자료 예제 ↓</a>　<a href="assets/samples/field-quarter.pdf" download>두 쪽 PDF 예제 ↓</a>　<a href="assets/samples/B.pdf" target="_blank" rel="noopener">원본 B 보기 ↗</a>　<a href="assets/samples/B.png" download>OCR 예제 PNG ↓</a>
<p id=uploadMsg class=muted role=status>합성 양식 전용 · 파일당 3MB 이하 · PDF 지정 쪽과 이미지는 브라우저에서 판독합니다. 한글·영문 텍스트, 영문 OCR 지원.</p></section>
<section>${row('<h2>집계와 정정</h2>', tag(summary.text, !valid()))}
${kpis([
  ['검토 완료', n + ' / ' + units().length + '개 부서'],
  [qOK() ? '승인 합계' : '현재 반영 합계', sum() + '건'],
  ['전기 ' + (s.previous ?? 90) + '건 대비', valid() ? signed(sum() - (s.previous ?? 90)) : '대기'],
])}
${summary.projected !== null ? note('대기 자료 전체 반영 시 ' + summary.projected + '건 예상 · 현재보다 ' + signed(summary.projected - sum()) + ' (아직 미반영)', true) : ''}
${units()
  .map(
    (k) =>
      `<small>${k}부서　${qStatus(k)}　${s.q[k] ? s.q[k][0] + '건 반영' : ''}</small><div class=bar><div style="width:${((s.q[k]?.[0] || 0) * 100) / Math.max(1, ...Object.values(s.q).map((r) => r[0]))}%"></div></div>`,
  )
  .join('')}
${note(warnings().length ? '일수 규칙 초과 ' + warnings().join(', ') + '부서. 원문 또는 규칙을 재검토하세요.' : pending() ? '후보를 확인하기 전까지 기존 집계를 유지합니다.' : s.change || '반영 내역이 없습니다.', !valid())}
${act(btn('acceptQ', qOK() ? '승인 완료' : '합계 승인', 'primary', review() && valid() && !qOK()), btn('excel', '엑셀 미리보기', '', qOK()), btn('reportQ', '한글 미리보기', '', qOK()))}
${qOK() ? '<div class="ux-done">승인한 집계표와 한글 보고서를 확인하세요. <a href="#4">승인 기록 열기 ↗</a></div>' : ''}${approved('quarter')}</section></div>`;
}
let checking;
function check(k) {
  checking = k;
  let r = s.pending[k],
    src = s.source?.[k] || {},
    img = src.preview;
  dialog(
    k + '부서 원본 대조',
    tag((src.mode || '내장 합성 양식') + (src.sheet ? ' · ' + src.sheet + '쪽' : '')) +
      (img
        ? `<img style="max-height:min(265px,25vh);object-fit:contain" alt="판독 원본" src="${img}">`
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
      (r[1] !== quarterCode()
        ? note('판독 분기 ' + esc(r[1]) + ' · ' + quarterCode() + ' 원본이 맞는지 확인하세요.', true) +
          (src.mode === 'OCR' ? field('ocrperiod', '원문에서 확인한 분기 코드', '') : '')
        : '') +
      (!review() ? note('보류 후 검토자로 전환해 후보를 확인하세요.') : '') +
      field('qwhy', '확인 사유', '원본 대조 완료') +
      act(
        btn('applyQ', '확인한 값으로 반영', 'primary', review() && (r[1] === quarterCode() || src.mode === 'OCR')),
        btn('rejectQ', '반려하고 기존 유지', '', review()),
        btn('close', '보류'),
      ),
  );
}
function receive(r, src = {}) {
  let k = r[0];
  if (!units().includes(k)) throw Error('현재 취합 대상으로 설정한 부서인지 확인하세요.');
  if (s.pending[k] && s.source?.[k] && !(k === 'C' && s.pending.C[1] === '2026Q2' && r[1] === quarterCode())) {
    if (JSON.stringify(r) === JSON.stringify(s.pending[k])) return log(k + '부서 중복 제외');
    throw Error(k + '부서 기존 후보를 먼저 처리하세요.');
  }
  s.source ??= {};
  s.source[k] = src;
  s.pending[k] = r;
  log(k + '부서 후보 접수', r.join(' / '));
}
function timeline(n = 200, events = s.events) {
  return (
    events
      .slice(0, n)
      .map(
        ([t, r, l, d]) => `<div class=item><small>${esc(t)}　${esc(r)}</small><b>${esc(l)}</b><p>${esc(d)}</p></div>`,
      )
      .join('') || '<p>시연에서 저장한 내역이 이곳에 쌓입니다.</p>'
  );
}
function verifyOrigin(file) {
  if (!file?.hash) return '';
  return `<label>원본 파일 대조<input type="file" data-verify="${esc(file.hash)}" accept=".pdf,.png,.jpg,.jpeg,.xlsx"></label><div role="status">파일은 보내지 않고 이 기기에서 전체 SHA-256 지문을 대조합니다.</div>`;
}
function knowledge() {
  return `<div class="grid even"><section><h2>검증 규칙 등록</h2><p>확인한 사례를 동료에게 넘기고 다음 분기 자료에 적용하세요.</p>
${field('limit', '일수 상한 (1~92일)', '31') + field('rule', '판단 근거', '월별 실적을 보고하는 부서의 1개월 최대 일수 확인')}
${act(btn('propose', '규칙 검토 요청', 'primary', edit()))}
${s.rules.map((r, i) => `<div class=item><b>일수 ${r.value}일 초과 시 승인 보류</b><p>${esc(r.why)}</p>${r.approved ? btn('retire:' + i, '적용 해제', '', review()) : btn('activate:' + i, '승인 및 재검사', '', review())}</div>`).join('')}
<h2>승인본 다시 열기</h2>${['market', 'buy', 'quarter'].map((k, i) => `<h3>${names[i + 1]}</h3>${s[k].map((v) => `<details><summary>${['시장', '구매', '분기'][i]} ${Number(v.id.slice(1))}차 승인 · ${v.id} · ${v.when}</summary><pre>${esc(v.lines.join('\n'))}</pre>${(v.origins || []).map((f) => `<small>${esc(originText(f))}</small>${verifyOrigin(f)}`).join('')}</details>`).join('') || '<p>승인 전</p>'}`).join('')}
</section>${box('업무 이력', field('find', '근거·수정 사유 검색', '') + act(btn('events', '기록 엑셀 미리보기', '', s.events.length), btn('history', '서버 이력 확인')) + '<div id=events>' + timeline() + '</div>')}</div>`;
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
      ['기존 월 작업시간', f(t) + '시간'],
      ['월 예상 절감', f(g) + '시간'],
      ['월 추가 검토', f(c / 60) + '시간'],
      [h >= 0 ? '월 순절감 예상' : '월 순증가 예상', f(Math.abs(h)) + '시간'],
      [h >= 0 ? '연간 순절감 예상' : '연간 순증가 예상', f(Math.abs(12 * h)) + '시간'],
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
  return `<a class="btn" href="#field">실증 시간과 오류율 비교 ↗</a><section class="ux-actual"><span class="tag">이 브라우저에서 집계한 값</span><h2>이번 체험의 실제 작업 기록</h2>${kpis(
    [
      ['전망 승인', s.market.length + '건'],
      ['조건 선택 반영', (a.fixes || 0) + '곳'],
      ['자료 선택 반영', (a.selected || 0) + '칸'],
      ['직접 고친 판독값', (a.override || 0) + '칸'],
      ['승인 규칙', limits().length + '개'],
      ['파일 판독', (a.files || 0) + '건'],
    ],
  )}<small>반복 실습을 포함한 브라우저 누계입니다. 내장 예제 버튼은 업로드 수에서 제외합니다. 사용자 작업시간이나 실제 절감시간은 측정하지 않습니다. 판독 정확도는 정답 대조가 필요합니다.</small>${a.ms ? note('최근 파일 처리 ' + a.ms + ' ms · 요청부터 응답까지, 사람의 검토시간 제외') : ''}</section>
<div class="ux-assumed"><b>예상 효과 시뮬레이션</b><p>입력한 가정으로 계산한 예상치입니다. 연료실의 실제 성과가 아닙니다.</p>
 <div class="grid even"><section><h2>계산 가정</h2>
${['월 처리 건수', '건당 작업시간 (분)', '적용 비중 (%)', '대상 작업 단축률 (%)', '월 추가 검토시간 (분)'].map((l, i) => `<label>${row(l, '<b id=num' + i + '>' + s.sim[i] + '</b>')}<input data-sim=${i} type=range min=0 max=${[150, 600, 100, 100, 1200][i]} value=${s.sim[i]}></label>`).join('')}
${act(btn('preset:0', '보수적'), btn('preset:1', '기준'), btn('preset:2', '적극적'), btn('preset:3', '초깃값'))}<small>보수적·기준·적극적 세 시나리오는 월 50건 × 120분(기존 월 100시간) 기준입니다. 초깃값은 월 20건 × 120분(기존 월 40시간)입니다.</small></section>
${box('월간·연간 예상 효과', '<div id=calc>' + calc() + '</div><h3>조직 역량으로 연결하는 방법</h3><p>확보 가능 시간을 근거 재검토와 후임자 훈련에 배정하고, 다음 회의에서는 실제 마친 검토 건수와 독립 재현 사례를 확인하세요.</p>' + act(btn('results', '실측·가정 구분 엑셀 미리보기')))}</div></div>`;
}
const pages = [home, market, purchase, quarter, knowledge, perf];
function render() {
  page = /^#[0-5]$/.test(location.hash) ? Number(location.hash[1]) : 0;
  const reporting = health.reportEnabled && location.hash === '#report';
  if (reporting) page = 1;
  const workspace = ['#research', '#briefings'].includes(location.hash);
  if (workspace || ['#relay','#ledger','#scan','#results','#common','#showroom','#tour3','#helpdesk','#team3', '#connect', '#changes', '#desk', '#learn', '#docs', '#field', '#cost', '#forecast', '#marketlab', '#reportdesk', '#handover', '#labpractice', '#quarterpractice', '#actual', '#library'].includes(location.hash))
    page = location.hash.slice(1);
  observe(
    {
      1: '시장',
      2: '구매',
      3: '취합',
      team3: '후행주기',marketlab: '시장',
      forecast: '시장',
      research: '시장',
      briefings: '시장',
      connect: '면담',
      changes: (s.changeTab || 0) + 3 + '조',
    }[page],
  );
  document.body.classList.toggle('cn-view', page === 'connect');
  if(['changes',2].includes(page)&&s.receipt)checkLink(s,save).then(ok=>{if(!ok&&page===2){for(const el of all('[data-a=approveP],[data-a=zip]'))el.disabled=true;$('#uxApproved')?.setAttribute('hidden','')}
    if(!ok&&[2,'changes'].includes(page)&&!document.querySelector('#fvWarn'))$('article').insertAdjacentHTML('afterbegin','<p id="fvWarn" class="alert">상위 판본 확인 불가 · 구매·장부 재검토 필요</p>')});
  measureWork(page,health);up.remember(page,health);
  $('nav').innerHTML = mainNav(reporting ? 'report' : String(page));
  document.body.classList.toggle('ux-home', page === 0);
  document.body.classList.remove('ux-menu-open');
  const integrated=['marketlab','forecast','reportdesk','handover'].includes(page);
  $('header').innerHTML =
    `<div class=row>${tag(integrated?'분기 업무':page==='actual'?'공개 실적':page==='library'?'기기 전용':page===0?'연료실 업무지원':workspace?'시장정보':'합성 실습')} ${integrated?'공개 통계 · 교육용 판단':page==='team3'?'3조 · 후행주기 종합관리':page===0?'시장정보 · 분기 전망 · AI 보고서':page==='actual'?'미국 EIA 인도 기준':page==='library'?'외부 전송 차단':page === 'desk' ? '개인 업무비서' : page === 'changes' ? '변경 영향 검토' : page === 'connect' ? '해외 면담 지원' : workspace ? '시장정보 조사·검증' : reporting ? '<a href="#1">← 공급망·분기 전망</a>' : health.model ? '면담 모델 ' + esc(health.model) : health.reportMode === 'api' ? '유료 AI는 별도 동의 후 실행' : health.reportMode === 'examples' ? '보고서 · 예시 문안' : '기본 실습 · 규칙과 예시 문안'}</div><div class=row><label class="ux-role">시연 권한 <select aria-label="역할" id=role>${['통합 시연', '작성자', '검토자'].map((v) => '<option value="' + v + '" ' + (v === s.role ? 'selected' : '') + '>' + (v === '통합 시연' ? '작성과 검토 모두' : v) + '</option>').join('')}</select></label>${btn('tour', '사용 안내')}<details class="ux-acct"><summary class="btn">기록·접속</summary><div><small>기록 삭제는 이 세션의 업무를 지웁니다. 로그아웃 시 방문자 자료도 삭제되므로 먼저 내려받으세요.</small>${btn('reset', '기록 삭제')}${health.protected ? '<button class="btn" id="logout">로그아웃</button>' : ''}</div></details></div>`;
  $('header .row:last-child')?.insertAdjacentHTML('afterbegin','<a class="upHelp" href="#helpdesk">도움말</a>');
  if(page===0||page==='common'){
    const bar=$('header .row:last-child')
    request(endpoint('relay/list'),{}).then(({rows})=>{
      const n=rows.filter(r=>r.unread).length
      if(n&&bar?.isConnected)bar.insertAdjacentHTML('afterbegin','<a class="upHelp" href="#relay">미확인 '+n+'건</a>')
    }).catch(()=>{})
  }
  if (pilotRole) {
    $('header .ux-role').innerHTML =
      `<a class="btn" href="#field">${esc(health.pilot)} · ${pilotRole} / 실증함·잠금</a>`;
    if(!integrated&&![0,'actual','library'].includes(page))$('header .tag').textContent = '실증 · 최종 판정은 실증함에서';
    if (pilotRole === '검토자') $('header [data-a=reset]').disabled = true;
  }
  document.querySelector('#eaNotice')?.remove();
  if(ribbon(page))$('header').insertAdjacentHTML('afterend','<div id="eaNotice">'+ribbon(page)+'</div>');
  const tools={s,save,health,esc,edit,review,fresh,top,sections,toast,diff,request,endpoint,log};
  if(page==='relay'){
    $('article').innerHTML='<div id="five" class="fv">인계 기록 조회 중…</div>'
    return relay($('#five'),tools).catch(err=>{if($('#five'))$('#five').textContent=err.message})
  }
  if(['ledger','scan','results','common'].includes(page)){
    const article=$('article');
    if(page==='common')up.mount(article,page,health,s.role,{staff:selectedStaff(),purchase:purchaseState(),depart:qOverview().text});
    else article.innerHTML='';
    const panel=document.createElement('div');panel.id='five';article.prepend(panel);
    return five(panel,page,tools).catch(err=>panel.textContent=err.message);
  }
  if(['showroom','tour3','helpdesk'].includes(page)){
    return up.mount($('article'),page,health,s.role,{staff:selectedStaff(),purchase:purchaseState(),depart:qOverview().text});
  }
  if(page==='team3'){
    $('article').innerHTML='<div id="t3"></div>';
    return team3($('#t3'),s,log,s.role,esc,health);
  }
  if(page==='actual'||page==='library'){
    $('article').innerHTML='<div id="eaMain"></div>';
    const target=$('#eaMain');
    if(page==='library')return library(target);
    return actual(target).catch(()=>target.textContent='공개 통계를 열 수 없습니다. 로그인 상태를 확인하세요.');
  }
  if(integrated){
    $('article').innerHTML='<div id="qdRoot">분기 검토 자료를 불러옵니다…</div>';
    const root=$('#qdRoot');
    return quarterMount(root,esc,health,page,s.role,job=>{
      if(!edit()||job.state!=='수신 완료')throw Error('수신 완료한 업무를 작성자가 연결하세요.');
      if(!confirm('구매 문서의 시장 근거로 연결하고 기존 구매 승인을 재확인합니다. 계약 조건은 바꾸지 않습니다.'))return;
      s.receipt={id:job.ref+'-V'+job.rev,ref:job.ref,rev:job.rev,text:[job.draft.text[0],job.draft.text[1],'근거 '+Object.keys(job.sources).join(', '),...(job.clips||[]).map(x=>x.label)].join(' / ')};
      save();location.hash='2';
    }).catch(err=>root.textContent=err.message);
  }
  if(page==='labpractice'){
    $('article').innerHTML='<div id="team1">통합 자료를 불러옵니다…</div>';
    const root=$('#team1');
    return import('./team1.js?v=qd1').then(m=>m.mount(root,esc,health)).catch(()=>root.textContent='분석 자료를 열지 못했습니다. 새로고침해 주세요.');
  }
  if(page==='quarterpractice'){
    $('article').innerHTML='<div id="forecastDesk"></div>';
    return forecastDesk($('#forecastDesk'),{...marketHooks,save});
  }
  if (page === 'cost') {
    $('article').innerHTML='<div id="costDesk"></div>';
    return costDesk($('#costDesk'),esc,health);
  }
  if (page === 'field') {
    $('article').innerHTML = '<div id="fieldDesk"></div>';
    return fieldDesk(
      $('#fieldDesk'),
      s,
      esc,
      (kind) => {
        const v = top('market');
        if(kind==='후행주기')return '후행주기 종합관리의 업무별 제출·검토 메뉴를 이용하세요.';
        const m = s.desks?.[parseInt(kind) - 3];
        const current =
          kind === '구매'
            ? fresh() && (!v?.marketSignature || signedMarket())
            : kind === '시장'
              ? v && (!v.marketSignature || signedMarket())
              : kind === '취합'
                ? qOK()
                : kind === '면담'
                  ? true
                  : m && m.records.at(-1)?.signature === changeSign(m);
        if (m && outdated(s, m, parseInt(kind) - 3, fresh, qOK)) return '상위 근거 변경 · 연결 자료를 다시 확인하세요.';
        if (kind === '구매' && (quote().id === 'M00' || s.reason.trim() === '추진안 원본과 대조'))
          return '교육용 근거와 기본 검토 사유는 실증 제출에서 제외됩니다.';
        if (!current) return '원본이 변경됐거나 확정본이 없습니다. 해당 업무를 다시 확인하세요.';
        return '';
      },
      () => workspaceState.flush(),
    );
  }
  if (page === 'docs') {
    $('article').innerHTML = documents(s, esc, fresh, qOK);
    return;
  }
  if (page === 'learn') {
    $('article').innerHTML = learning();
    return;
  }
  if (page === 'desk') {
    $('nav a.on').scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return desk.mount($('article'));
  }
  if (page === 'changes') {
    $('nav a.on').scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('article').innerHTML = '<div id="fd"></div>';
    return changesDesk($('#fd'), { s, esc, edit, review, save, log, hw, toast, fresh, qOK });
  }
  if (page === 'connect') {
    $('nav a.on').scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return network.mount($('article'));
  }
  if (workspace) {
    $('nav a.on').scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return research.mount($('article'), page);
  }
  if (reporting) return reports.mount($('article'));
  $('article').innerHTML =
    (page === 0
      ? ''
      : row(
          '<h1>' + (page === 1 ? '공급망·분기 전망' : names[page]) + '</h1>',
          '<small>' +
            [
              '12월 실습 · 5개 조의 업무 검토',
              '1조 · 정정 이력과 시장 근거',
              '2·4조 · 기준정보와 문서',
              '3·5조 · 판독과 정정',
              '동료 검산 · 승인본 보존',
              '실습 계측과 가정 구분',
            ][page] +
            '</small>',
        )) + pages[page]();
  if (pilotRole) {
    for (const el of all(
      'article button,article small,article h2,article .ux-verdict strong,article .ux-done b,article .fd-short b',
    )) {
      if (!el.children.length && el.textContent.includes('승인'))
        el.textContent = el.textContent
          .replaceAll('승인한', '저장한')
          .replaceAll('재승인', '재작성')
          .replaceAll('승인본', '검토본')
          .replaceAll('승인', '검토본 저장');
    }
  }
  if ([1, 2, 3].includes(page) && edit()) columnPicker(page, $('#' + ['', 'm', 'p', 'q'][page] + 'file'), esc, toast);
  if (page === 0) {
    $('#uxSearch').onsubmit = (ev) => {
      ev.preventDefault();
      desk.query($('#uxTerm').value.trim());
      location.hash = 'desk';
    };
    up.home($('article'),health,s.role);
    const follow = $('#pFollow'),
      reviews = $('#pReviews');
    if (health.pilot)
      request(endpoint('field/list'), {})
        .then((d) => {
          if (!reviews.isConnected || !d.rows) return;
          const parents = new Set(d.rows.map((r) => r.content.parent));
          const count = d.rows.filter((r) =>
            d.review ? !r.decision : r.decision === '재검토' && !parents.has(r.id),
          ).length;
          reviews.textContent = (d.review ? '검토 대기 ' : '재검토 요청 ') + count + '건 ↗';
        })
        .catch(() => (reviews.textContent = '실증함 조회 재시도 ↗'));
    const target = $('#fdQueue');
    target.onclick = () => network.openQueue();
    request(endpoint('connect/summary'), { staff: selectedStaff() })
      .then((d) => {
        if (follow.isConnected && d.mine)
          follow.innerHTML = `<p><a href="#desk">${esc(d.staff)} · 기한 경과 ${d.overdue}건 · 오늘 마감 ${d.today}건 · 예정 ${d.upcoming}건 · 미결 ${d.mine.length}건 ↗</a>　${esc(d.mine[0] || '기한이 있는 약속 없음')}</p>`;
        if (target.isConnected)
          target.innerHTML = `<small>해외 면담 · 부서</small><b>${d.open}건 미결</b>기한 경과 ${d.late}건 · 기한 미정 ${d.unscheduled}건`;
      })
      .catch(() => {
        follow.textContent='개인 일정 조회 실패 · 업무비서에서 확인하세요.';target.querySelector('small').textContent = '해외 면담 · 조회 필요';
      });
  }
  if (page === 1 && !edit()) all('article input:not(#search),article textarea').forEach((v) => (v.readOnly = true));
  if (
    page === 2 &&
    pilotRole &&
    !fresh() &&
    (quote().id === 'M00' || s.reason.trim().length < 6 || sections(s, true).some((v) => v.trim().length < 4))
  )
    $('[data-a=approveP]').disabled = true;
  if (page === 1 && pilotRole && $('[data-a=saveM]')) $('[data-a=saveM]').hidden = true;
  if (page === 0 && pilotRole && $('#pToday')) $('article').prepend($('#pToday'));
  if (page === 2 && !edit()) $('#reason').readOnly = true;
}
const tour = experience({ read: () => s, render, desk, network, research, toast, health });
window.onhashchange = () => {
  if(!up.canLeave()){window.history.replaceState(null,'',up.previous());return;}
  if(document.querySelector('#t3')?.hasUncommitted?.()){
    window.history.replaceState(null,'','#team3');
    toast('저장되지 않은 작업이 있습니다. 저장 후 다시 이동하세요.');return;
  }
  if (page === 'connect') network.leave();
  $('#toast').textContent = '';
  $('dialog').close();
  render();
  window.scrollTo(0, 0);
};
function version(k, text, reason, lines, extra = {}) {
  let id = k[0].toUpperCase() + String(s[k].length + 1).padStart(2, '0'),
    when = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const origins = (
    k === 'quarter'
      ? Object.values(s.evidence || {})
      : k === 'buy'
        ? [s.purchaseFile]
        : !extra.researchId && !extra.reportId && !extra.forecastRef && !extra.correction
          ? [s.priceFile]
          : []
  )
    .filter((v) => v?.hash)
    .map(({ hash, name, sheet }) => ({ hash, name, sheet }));
  s[k].push({
    id,
    origins,
    iso: new Date(Date.now() + 32400000).toISOString().slice(0, 10),
    text,
    reason,
    lines: [id + '　' + when, text, reason, ...lines],
    when,
    ...extra,
  });
  log(
    names[['market', 'buy', 'quarter'].indexOf(k) + 1] + ' 승인 ' + id,
    [text, reason, ...lines, ...origins.map((f) => originText(f) + ' / ' + f.hash)].join('\n'),
  );
  toast(id + ' 승인본을 보존했습니다.');
}
const api = (path, data, blob = false) => request(endpoint(path), data, blob);
async function download(name, data) {
  await workspaceState.flush();
  const file = await api('export', data, true);
  return previewFile(file, name);
}
const hw = (title, rows) => download(title + '.hwpx', { title, kind: 'hwpx', rows });
function setP(p, file = null) {
  s.replay = false;
  s.replayWhy = '';
  s.purchaseFile = file;
  s.p = p;
  s.changes = [];
  log('구매 조건표 불러오기', diff().length + '개 불일치');
}
function changeP(k, j, v) {
  let old = s.p[k][j];
  if (v === old) return;
  s.p[k][j] = v;
  s.changes ??= [];
  s.changes.push([docs[k], pLabels[j], old, v]);
  log('구매 조건 변경', s.changes.at(-1).join(' / '));
}
document.oninput = (e) => {
  if (e.target.closest('#five,#t3,#qdRoot,#forecastDesk,#costDesk,#fieldDesk,#uxSearch,#dk,#fd,#cn,#report,#marketWorkspace,#uxc,.uxc-dialog')) return;
  let t = e.target,
    idx = t.dataset.sim;
  if (idx != null) {
    s.sim[idx] = +t.value;
    $('#num' + idx).textContent = t.value;
    $('#calc').innerHTML = calc();
  }
  if(t.id==='bodyCheck'){
    s.passage=t.value;delete s.passageKey;$('#bodyResult').innerHTML=reportBody(s,esc)
    $('#reason').dispatchEvent(new Event('input',{bubbles:true}));return
  }
  if (t.id === 'search') $('#company').innerHTML = companies(t.value);
  if (t.id === 'find') all('#events .item').forEach((x) => (x.hidden = !x.textContent.includes(t.value)));
  if (t.dataset.section != null && edit()) {
    s.sections = [...sections(s, health.pilot)];
    s.sections[+t.dataset.section] = t.value; if($('#fvClauses')){const body=$('#bodyCheck')?.value||'';const open=$('#fvClauses details:not(#crosswalk)').open;$('#fvClauses').outerHTML=clauses(s,s.sections,esc);$('#fvClauses details:not(#crosswalk)').open=open;$('#bodyCheck').value=body;}
    $('#reason').dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  if (['outlook', 'why', 'reason'].includes(t.id)) {
    s[t.id] = t.value;
    if (t.id !== 'reason' && $('[data-a=acceptM]')) {
      const b = $('[data-a=acceptM]');
      b.disabled = signedMarket() || s.table !== columnsInfo(s).last || !review();
      b.textContent = pilotRole
        ? signedMarket()
          ? '검토본 저장 완료'
          : '전망 검토본 저장'
        : signedMarket()
          ? '전망 승인 완료'
          : '전망 승인';
    }
    if (t.id === 'reason') {
      const approvedNow = fresh(),
        b = $('[data-a=approveP]');
      b.disabled =
        sections(s,health.pilot).some(x=>x.trim().length<4) || !bodyReady(s) || !!quote().forecastStale || (pilotRole &&
          (quote().id === 'M00' || s.reason.trim().length < 6 || sections(s, true).some((v) => v.trim().length < 4))) ||
        approvedNow ||
        !review() ||
        !s.reason.trim() ||
        !goodP() ||
        !!diff().length;
      b.textContent = approvedNow
        ? '✓ ' + top('buy').id + ' 승인 완료'
        : top('buy')
          ? '변경 내용 재승인'
          : '구매안 승인';
      if (pilotRole) b.textContent = approvedNow ? '검토본 저장 완료' : '구매 검토본 저장';
      $('[data-a=zip]').disabled = !approvedNow;
      if (top('buy')) {
        const panel = $('article .ux-verdict');
        panel.classList.toggle('ux-warn', !approvedNow);
        if (!diff().length && goodP()) {
          panel.querySelector('strong').textContent = approvedNow
            ? '구매안 ' + top('buy').id + ' 승인 완료'
            : '검토 내용이 바뀌어 재승인이 필요합니다.';
          if (pilotRole)
            panel.querySelector('strong').textContent = approvedNow
              ? '구매 검토본 저장 완료'
              : '입력 변경 · 재작성 필요';
          panel.querySelector('p').textContent = approvedNow
            ? '한글 4종과 엑셀 대조표를 보관하세요.'
            : '이전 판본과 변경한 사유를 대조하세요.';
        }
        $('#uxStale').hidden = approvedNow;
        if ($('#uxApproved')) $('#uxApproved').hidden = !approvedNow;
      }
    }
  }
  save();
};
document.onchange = async (e) => {
  if (e.target.closest('#five,#t3,#qdRoot,#forecastDesk,#costDesk,#fieldDesk,#uxSearch,#dk,#fd,#cn,#report,#marketWorkspace,#uxc,.uxc-dialog')) return;
  let t = e.target;
  try {
    if (t.dataset.verify) {
      const f = t.files[0];
      if (!f) return;
      const dest = t.closest('label').nextElementSibling;
      if (f.size > 3000000) {
        dest.textContent = '3MB 이하 원본을 선택하세요.';
        return;
      }
      const digest = await sourceFile(f),
        match = digest.hash === t.dataset.verify;
      dest.className = match ? 'note' : 'alert';
      dest.textContent = match
        ? '일치 · 승인 당시와 같은 파일입니다.'
        : '불일치 · 승인 당시 자료와 다릅니다. 원본을 확인하세요.';
      t.value = '';
      return;
    }
    if (pilotRole === '검토자' && !['company', 'qPage'].includes(t.id)) return;
    if (t.id === 'pMode' && edit()) {
      s.replay = t.value === 'old';
      s.replayWhy = '';
    } else if (t.id === 'pReplay' && edit()) s.replayWhy = t.value.trim();
    else if (t.id === 'role' && !pilotRole) {
      if($('#t3')?.hasUncommitted?.()||!up.canLeave()){t.value=s.role;return}
      s.role=t.value;
    }
    else if (t.id === 'company') s.firm = t.value;
    else if (t.id === 'table') {
      s.table = +t.value;
      log('대조 표 선택', s.table === columnsInfo(s).last ? '장기 · 비교 가능' : '현물 · 보류');
    } else if (t.dataset.p) {
      changeP(...t.dataset.p.split(':'), t.value.trim());
    } else if (t.type === 'file') {
      const qPage = Number($('#qPage')?.value || 1);
      if (!Number.isInteger(qPage) || qPage < 1 || qPage > 500) throw Error('PDF 쪽 번호는 1~500입니다.');
      let files = [...t.files];
      if (files.length > 4) throw Error('한 번에 4개까지 선택하세요.');
      let rev = token;
      for (let f of files) {
        if (f.size > 3000000) throw Error('파일당 3MB까지 가능합니다.');
        t.disabled = true;
        const tick = performance.now();
        const fileRef = await sourceFile(f);
        const signature = new Uint8Array(await f.slice(0, 2).arrayBuffer());
        const excel = signature[0] === 80 && signature[1] === 75;
        if (!excel && t.id !== 'qfile') throw Error('예제 XLSX 양식을 선택하세요.');
        const d = excel
          ? await request(endpoint('read'), f, false, selectedColumns(page))
          : await readQuarter(
              f,
              (message) => {
                if (token === rev && t.isConnected && $('#uploadMsg')) $('#uploadMsg').textContent = message;
              },
              qPage,
            );
        if (rev !== token) return;
        s.counter.ms = Math.round(performance.now() - tick);
        if (t.id === 'mfile' && d.market) {
          s.priceFile = fileRef;
          s.prices = d.market;
          s.marketInfo = d.info;
          s.table = d.info.spot;
          log('전망 지수 입력', d.market.join(' / '));
        } else if (t.id === 'pfile' && d.purchase) setP(d.purchase, fileRef);
        else if (t.id === 'qfile' && d.row) {
          const entries = d.rows || [d.row];
          for (const row of entries)
            if (
              !units().includes(row[0]) ||
              (s.pending[row[0]] && s.source?.[row[0]] && JSON.stringify(row) !== JSON.stringify(s.pending[row[0]]))
            )
              throw Error(row[0] + '부서 대상 또는 기존 후보를 확인하세요.');
          for (const row of entries)
            receive(row, {
              ...fileRef,
              sheet: signature[0] === 37 ? qPage : null,
              mode: d.mode,
              preview: d.preview,
              raw: row,
            });
        } else throw Error('현재 업무에 맞는 양식을 선택하세요.');
        s.counter.files = (s.counter.files || 0) + 1;
        save();
      }
      toast('판독 완료 · 후보를 확인하세요.');
    } else return;
    await save();
    render();
  } catch (err) {
    if (t.id === 'qfile') {
      s.qFailures = [new Date().toLocaleString('ko-KR') + ' 접수 실패 · ' + err.message, ...(s.qFailures || [])].slice(
        0,
        5,
      );
      save();
    }
    render();
    toast(err.message);
  }
};

document.addEventListener('keydown', async (e) => {
  if (e.key === 'Enter' && e.target.id === 'search' && $('#company').value) {
    s.firm = $('#company').value;
    await save();
    render();
  }
});
document.onclick = async (e) => {
  if (e.target.closest('#logout')) {
    if (
      !confirm(
        '로그아웃하면 체험 기록과 보고서가 삭제됩니다. 별도 실증함 제출본은 30일간 유지됩니다. 필요한 문서를 내려받으셨나요?',
      )
    )
      return;
    tour.end();
    await eventQueue;
    try {
      await request(endpoint('logout'), {});
    } catch (err) {
      toast(err.message);
      return;
    }
    research.clear();
    network.clear();
    desk.clear();
    sessionStorage.removeItem(staffKey);
    for (const k of Object.keys(sessionStorage))
      if (k.startsWith('market20.') || k.startsWith('flow.') || k.startsWith('field.clock.') || k.startsWith('priority.trace.')) sessionStorage.removeItem(k);
    await workspaceState.close();
    sessionStorage.removeItem('ai4pm.php.report.' + health.storageId);
    localStorage.setItem('p20.identity', crypto.randomUUID());
    location.replace('./');
    return;
  }

  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  if (
    pilotRole === '검토자' &&
    !/^(tour|close|goto|brief|history|events|results|select|check|preset|printBrief)(:|$)/.test(b.dataset.a)
  )
    return toast('검토자는 실증함에서만 판정할 수 있습니다.');
  let [a, k] = b.dataset.a.split(':'),
    d = $('dialog');
  try {
    if (['zip', 'acceptQ', 'approveP', 'acceptM', 'excel', 'exportM'].includes(a)) await workspaceState.flush();
    if(['zip','approveP'].includes(a)&&!bodyReady(s))throw Error('본문과 표를 다시 대조하세요.')
    if(['zip','approveP'].includes(a)&&s.receipt&&!await checkLink(s,save)){render();throw Error('수신한 분기 보고서가 변경됐거나 확인할 수 없습니다. 재인계하세요.')}
    if(['zip','approveP'].includes(a)&&quote().forecastId){
      const ref=quote();
      const freshData=await request(endpoint('forecast/load'),{id:ref.forecastId});
      if(freshData.job?.marketStale||freshData.job?.flow?.handoffs?.cmo?.state!=='검토 완료')throw Error('분기 근거의 수신과 검토를 다시 확인하세요.');
      const it=freshData.job.items.cmo;
      if(ref.forecastStale||it.decision?.adoptedRev!==ref.forecastRevision||!it.decision?.value||it.decision.wording!==ref.text){
        ref.forecastStale=true;save();render();throw Error('변경된 분기 전망을 다시 인계하세요.');
      }
    }
    switch (a) {
      case 'close':
        return d.close();
      case 'tour':
        if (page === 0 || page === 'learn') {
          location.hash = 'learn';
          return;
        }
        if (page === 'desk')
          return dialog(
            '업무비서 시연',
            '<p>담당자를 선택하고 미결 조치를 확인합니다. 노스라인을 검색해 면담과 정정 공지를 대조한 뒤 변경 검토에서 문장을 선택하세요. 승인하면 구매 기준이 바뀝니다.</p><p>검색과 타임라인은 현재 세션 및 내장 자료 기준입니다. 유료 질의에는 선택한 내장 자료와 검색어만 사용합니다.</p>',
          );
        if (page === 'connect') return dialog('글로벌 네트워크 이용 순서', network.guide());
        if (['research', 'briefings'].includes(page)) return dialog('조사실 이용 순서', research.guide());
        return dialog(
          '20분 시연 순서',
          note('합성 자료만 사용합니다. 통합 시연에서는 한 사람이 두 역할을 수행합니다. 역할 전환은 실습용입니다.') +
            (health.reportEnabled
              ? '<p>' +
                btn('goto:report', 'AI 보고서 별도 시연', 'compact') +
                '　두 PDF로 보고서를 만든 뒤 정정호로 바꿔 판단의 변화를 확인합니다.</p>'
              : '') +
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
          '<p>이 브라우저의 입력과 현재 세션의 서버 이력·보고서·승인본을 모두 지웁니다. 실증함 제출본과 이 기기의 엑셀 양식, 내려받은 파일은 유지됩니다.</p>' +
            act(btn('clear', '실습 기록 초기화', 'primary')),
        );
      case 'clear':
        tour.end();
        token++;
        s = start();
        await workspaceState.save(true);
        await eventQueue;
        research.clear();
        network.clear();
        desk.clear();
        sessionStorage.removeItem(staffKey);
        await reports.clear();
        for(const k of Object.keys(sessionStorage))if(k.startsWith('market20.'))sessionStorage.removeItem(k);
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
        if (s.table !== columnsInfo(s).last || !val('why') || !val('outlook'))
          throw Error('장기 표와 판단 근거를 확인하세요.');
        s.outlook = val('outlook');
        s.why = val('why');
        if (a === 'saveM') {
          log('전망 검토 요청', s.outlook);
          toast('검토자로 전환해 승인할 수 있습니다.');
          break;
        }
        if (
          health.pilot &&
          (!val('why') ||
            val('why') === '표 제목과 대상 연도, 단위를 대조함' ||
            !val('outlook') ||
            val('outlook') === '변동 원인은 공급사에 추가로 확인한다.')
        )
          throw Error('실증에서는 해석과 판단 근거를 직접 입력하세요.');
        if (signedMarket()) return toast('이미 승인한 전망입니다.');
        if (!review()) throw Error('검토 권한으로 전환하세요.');
        version(
          'market',
          '유럽 장기 전망(' +
            columnsInfo(s).year +
            '년)은 ' +
            s.prices[0].toFixed(2) +
            '에서 ' +
            s.prices[2].toFixed(2) +
            '으로 변동. 지수 차이 ' +
            (s.prices[2] - s.prices[0]).toFixed(2) +
            '. ' +
            s.outlook,
          s.why,
          [
            `합성 지수 ${columnsInfo(s).base}월호 표 ${columnsInfo(s).first} / ${columnsInfo(s).month}월호 표 ${columnsInfo(s).last}`,
            originText(s.priceFile),
            ...trends(s),
            `${columnsInfo(s).month}월호 표 ${columnsInfo(s).spot}은 현물로 제외`,
            '별도 면담 이슈 · ' + firm().name,
            issues()[0].detail,
            issues()[0].unknown || '',
            issues()[0].sources.join(' / '),
          ],
          {
            marketSignature: marketSignature(),
            series: { year: columnsInfo(s).year, month: columnsInfo(s).month, value: s.prices[2] },
          },
        );
        break;
      }
      case 'exportM':
        if (top('market').researchId) return await research.download(top('market').researchId);
        if (top('market').reportId) return await reports.exportApproved(top('market'));
        return await hw('분기 시장분석 ' + top('market').id, top('market').lines);
      case 'fault':
        setP(baseline());
        break;
      case 'extended': {
        const v = baseline();
        v.SHEET[2] = 'EUR';
        v.NOTICE[3] = sampleDate('2027-04-15', 123);
        setP(v);
        break;
      }
      case 'normal':
        setP(Object.fromEntries(Object.keys(docs).map((k) => [k, baseline().PLAN])));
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
      case 'reviseBuy':
        $('#reason').focus();
        $('#reason').select();
        toast('검토 사유나 조건을 수정하면 새 판본을 승인할 수 있습니다.');
        return;
      case 'inspectBody': {
        s.passage=$('#bodyCheck').value;s.passageKey=bodyKey(s)
        $('#bodyResult').innerHTML=reportBody(s,esc);$('#reason').dispatchEvent(new Event('input',{bubbles:true}));return
      }
      case 'detach': {
        if(!edit()||!s.receipt||!confirm('연결을 해제하고 기존 시장 근거로 돌아갈까요? 재승인이 필요합니다.'))return;
        delete s.receipt;save();render();return;
      }
      case 'approveP': {
        if(quote().forecastStale)throw Error('변경된 분기 전망을 다시 인계하세요.');
        if (!s.receipt && top('market')?.marketSignature && !signedMarket())
          throw Error('시장 근거가 변경됐습니다. 시장 검토본을 다시 작성하세요.');
        if (
          health.pilot &&
          (quote().id === 'M00' || val('reason') === '추진안 원본과 대조' || val('reason').length < 6)
        )
          throw Error('시장 근거와 구체적인 검토 사유를 직접 작성하세요.');
        if (fresh()) return toast('이미 승인한 내용입니다. 변경한 뒤 다시 승인하세요.');
        if (!review()) throw Error('검토 권한이 필요합니다.');
        if (diff().length || !goodP() || !val('reason')) throw Error('조건과 사유를 다시 확인하세요.');
        if (sections(s, health.pilot).some((v) => v.trim().length < 4))
          throw Error('추진안 필수 문안 7개를 확인하세요.');
        s.reason = val('reason');
        version(
          'buy',
          (s.replay ? '[과거 재현 · ' + replay() + '] ' : '') +
            '검토 수량 ' +
            s.p.PLAN[0] +
            '개 · 제출기한 ' +
            s.p.PLAN[1] +
            (fullP() ? ' · 통화 ' + s.p.PLAN[2] + ' · 인도일 ' + s.p.PLAN[3] : ''),
          s.reason,
          [
            '시장보고서 ' + quote().id,
            quote().text + ' / ' + originText(s.purchaseFile),
            ...(s.changes || []).map((r) => r.join(' / ')),
          ],
          {
            passage:s.passage??null,volume:s.p.PLAN[0],delivery:s.p.PLAN[3]||'',unit:'개',
            sections: [...sections(s, health.pilot)],
            replay: replay(),
            source: quote().id,
            base: JSON.stringify(s.p),
            fileHash: s.purchaseFile?.hash || '',
          },
        );
        break;
      }
      case 'zip': {
        if (!fresh()) throw Error('재승인이 필요합니다.');
        let v = top('buy'),
          l = v.lines;
        return await download('구매문서_' + v.id + '.zip', {
          kind: 'bundle',
          docs: purchaseDocs(v),
          rows: [
            ['문서', ...pLabels.slice(0, s.p.PLAN.length), '시장보고서 버전'],
            ...Object.entries(s.p).map(([k, r]) => [docs[k], ...r, v.source]),
          ],
        });
      }
      case 'follow': {
        if (!edit() || !units().includes(k)) return;
        const task = prompt(k + '부서 담당자와 조치를 입력하세요. 외부로 발송되지 않습니다.');
        if (!task?.trim()) return;
        s.qQueue ??= {};
        s.qQueue[k] = new Date().toLocaleDateString('ko-KR') + ' ' + task.trim().slice(0, 150);
        log(k + '부서 요청 기록', s.qQueue[k]);
        break;
      }
      case 'configureQ': {
        if (!edit()) return;
        const list = val('pUnits')
          .toUpperCase()
          .split(/\s*,\s*/);
        if (
          !/^20\d\dQ[1-4]$/.test(val('pPeriod')) ||
          list.some((x) => !/^[A-Z]$/.test(x)) ||
          new Set(list).size !== list.length ||
          !/^\d{1,8}$/.test(val('pPrior'))
        )
          throw Error('분기(예 2027Q1), 부서코드, 직전 합계를 확인하세요.');
        if (!confirm('작업 중인 부서 자료와 후보를 비우고 새 취합을 시작할까요? 확정 기록은 남습니다.')) return;
        Object.assign(s, {
          units: list,
          period: val('pPeriod'),
          previous: +val('pPrior'),
          q: {},
          pending: {},
          evidence: {},
          source: {},
          change: '',
          qQueue: {},
          qFailures: [],
        });
        log('새 취합 기준', quarterCode() + ' ' + list.join(','));
        break;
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
        s.evidence ??= {};
        const src = s.source?.[u] || {};
        s.evidence[u] = {
          name: src.name || '내장 합성 자료',
          hash: src.hash || '',
          sheet: src.sheet,
          mode: src.mode || '예제',
          original: r,
          applied: candidate,
          reason: val('qwhy'),
        };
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
        if (qOK()) return toast('현재 집계는 이미 승인했습니다.');
        if (!valid()) throw Error('미처리 자료를 확인하세요.');
        version(
          'quarter',
          quarterCode() + ' 합계 ' + sum() + '건 · 전기 대비 ' + signed(sum() - (s.previous ?? 90)),
          s.change || '원본 대조',
          units().flatMap((k) => [
            k + '부서 ' + s.q[k][0] + '건 / ' + s.q[k][1] + '일',
            ...(s.evidence?.[k]
              ? [
                  originText(s.evidence[k]) + ' · ' + s.evidence[k].mode,
                  '추출 ' + s.evidence[k].original.join(' / ') + ' → ' + s.evidence[k].applied.join(' / '),
                  '사유 ' + s.evidence[k].reason,
                ]
              : []),
          ]),
          { base: qSign() },
        );
        break;
      case 'excel':
        if (qOK())
          return await download('분기대장.xlsx', {
            kind: 'quarter',
            rows: [['부서', '분기', '건수', '일수'], ...units().map((k) => [k, quarterCode(), ...s.q[k]])],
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
      case 'history': {
        await eventQueue;
        const { events } = await request(endpoint('events'));
        if (page === 4)
          dialog(
            '서버 이력',
            note('현재 세션에서 저장한 최근 24시간의 업무 이력입니다. 최대 200건을 서버 시각으로 표시합니다.') +
              timeline(
                200,
                events.map((row) => [row.recorded, row.role_name, row.title, row.detail]),
              ),
          );
        return;
      }
      case 'events':
        return await download('이력.xlsx', { rows: [['일시', '역할', '작업', '상세'], ...s.events] });
      case 'results':
        return await download('실습결과.xlsx', {
          rows: [
            ['구분', '지표', '값'],
            ...all('article .kpis>div').map((v, i) => [
              i < 6 ? '실제 체험 건수' : '예상 효과 (가정)',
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
    await save();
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

document.addEventListener('click',ev=>{
 if(ev.target.id!=='fillPreset')return
 const preset=document.querySelector('#buyPreset').value
 if(!preset)return
 const start=preset==='직전 문안 재사용'?s.buy.at(-1)?.sections:preset==='정정 공고'?['변경 사유 검토','이전 공고 대조','정정 적용 범위 검토','기존 의견 재확인','변경 안내 창구 확인','재검토 일정 확인','정정 전후 대비표 첨부']:['구매 필요성 검토','직전 구매 이력 확인','구매 조건표 기준 적용','관련 부서 의견 확인','제출 목록 확인','검토 일정 확인','조건대조표 첨부']
 document.querySelectorAll('[data-section]').forEach((el,i)=>{if(!el.value.trim()&&start?.[i]){el.value=start[i];el.dispatchEvent(new Event('input',{bubbles:true}))}})
})
