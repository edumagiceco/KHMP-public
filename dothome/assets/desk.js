import { request, endpoint } from './client.js?v=recover1';
const seoul = () => new Date(Date.now() + 32400000).toISOString().slice(0, 10);
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const icon = (k) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${k === 'search' ? 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6' : 'M4 12h16m-6-6 6 6-6 6'}"/></svg>`;
const types = ['인물', '면담', '기업 공지', '시장보고서', '구매·검토', '후속 업무'];
const byDate = (a, b) => (b.date || '').localeCompare(a.date || '');
export function createDesk({
  esc: e,
  health,
  role,
  toast,
  read,
  network,
  research,
  approve,
  canReview,
  hw,
  selectedStaff,
  chooseStaff,
}) {
  let staff = 1,
    company = 0,
    section = 'today',
    term = '',
    category = '',
    host,
    pool = [],
    reportsCache = [],
    seed,
    state,
    actions = [],
    busy = false,
    answer = null,
    stamp = 0,
    limit = 12;
  const $ = (q) => host.querySelector(q);
  const action = (k, label, v = '', cls = '', allow = true) =>
    `<button type="button" data-dk="${k}" data-v="${e(v)}" class="${cls}" ${allow && !busy ? '' : 'disabled'}>${label}</button>`;
  const options = (names, n) =>
    names.map((a, i) => `<option value="${i}" ${n === i ? 'selected' : ''}>${e(a)}</option>`).join('');
  const chip = (s, alert = false) => `<span class="dk-chip ${alert ? 'amber' : ''}">${e(s)}</span>`;
  const approved = () => read().market.findLast((v) => v.correction === 'S01-R1');
  function index(reports) {
    reportsCache = reports;
    pool = [];
    actions = [];
    const s = read(),
      people = seed.people.concat(state.contacts);
    function add(type, title, body, m = {}) {
      const org = seed.companies[m.company],
        v = { idx: pool.length, type, title, body, ...m };
      v.text = norm([type, title, body, m.key, m.date, m.words, m.by, org?.name, org?.en, org?.country].join(' '));
      pool.push(v);
      return v;
    }
    for (const p of people)
      add('인물', p.name, seed.companies[p.company].name + ' · ' + p.title, {
        person: p.id,
        company: p.company,
        words: p.ko,
      });
    for (const m of [...state.added, ...seed.meetings]) {
      const p = people[m.person],
        who = seed.staff[m.staff];
      const meta = {
        person: p.id,
        company: p.company,
        staff: m.staff,
        date: m.day,
        key: m.id,
        words: p.ko + ' ' + p.name + ' ' + who,
      };
      add('면담', p.name + ' · ' + seed.events[m.event].city, m.note, {
        ...meta,
        by: who + ' · ' + m.kind,
        ai: m.id.startsWith('M'),
      });
      for (const [i, t] of [m, ...(m.more || [])].entries()) {
        if (!t.task) continue;
        const key = m.id + (i ? '-' + (i + 1) : ''),
          due = state.moves?.[key] ?? t.due,
          closed = state.closed.includes(key);
        const by = state.cancelled?.[key]
          ? '취소'
          : closed
            ? '완료'
            : !due
              ? '기한 미정'
              : due < seoul()
                ? '기한 경과'
                : due === seoul()
                  ? '오늘'
                  : '예정';
        actions.push(
          add('후속 업무', t.task, who + ' · ' + p.name + ' · ' + (due || '기한 미정'), {
            ...meta,
            key,
            by,
            due,
            closed,
            words: meta.words + (closed ? '' : ' 미결'),
          }),
        );
      }
    }
    for (const n of seed.news)
      add('기업 공지', n.title, [n.body, n.prior, n.check].filter(Boolean).join(' '), {
        by: seed.companies[n.company].name + ' · ' + n.kind,
        company: n.company,
        key: n.source,
        date: n.date,
        ai: true,
        notice: true,
      });
    for (const j of reports)
      add('시장보고서', j.topic, j.summary || '작성 전', {
        key: j.version,
        by: j.blocked ? '보류' : { approved: '승인', ready: '검토 대기', running: '진행', held: '보류' }[j.state],
        date: j.created.slice(0, 10),
        words: [j.index, ...(j.publishers || [])].join(' '),
        doc: j.id,
      });
    for (const k of ['market', 'buy', 'quarter'])
      for (const v of s[k])
        add(
          k === 'market' ? '시장보고서' : '구매·검토',
          v.id + ' · ' + { market: '시장 승인', buy: '구매 승인', quarter: '분기 집계' }[k],
          v.text,
          {
            key: v.id,
            words: v.lines.join(' '),
            lines: v.lines,
            route: k === 'buy' ? '2' : '4',
            date: v.iso || '',
            company: v.company,
          },
        );
    for (const x of Object.values(s.desks || {}))
      for (const r of x.records)
        add('구매·검토', r.lines[0], r.lines.slice(1).join(' · '), { route: 'changes', lines: r.lines });
  }
  function card(r) {
    const label =
      r.person != null
        ? '인물과 기록'
        : r.notice
          ? section === 'stream'
            ? '기업 이슈'
            : '이슈 흐름'
          : r.doc
            ? '보고서 열기'
            : '업무 화면';
    return `<div class="dk-row"><div>${chip(r.type, r.by === '기한 경과' || r.by === '보류')} <small>${mark(r.date || '')}　${mark(r.by || '')}　${mark(r.key || '')}</small></div><b>${mark(r.title)}</b><p>${mark(r.body)}</p>${r.lines ? `<details><summary>판본과 근거 보기</summary><pre>${e(r.lines.join('\n'))}</pre></details>` : ''}${action('item', label + ' ↗', r.idx, 'dk-link')}</div>`;
  }
  function tasks() {
    const mine = actions
      .filter((x) => x.staff === staff && !x.closed)
      .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const review = pool.filter((x) => x.doc && x.by !== '승인'),
      s = read(),
      last = s.buy.at(-1);
    const n = seed.news.find((v) => v.source === 'S01-R1');
    return `<div class="dk-columns"><section class="dk-section">
 <div class="dk-heading"><h2>내 후속 업무</h2>${chip('미결 ' + mine.length + '건')}</div>
 <small>${e(seed.staff[staff])} · 기한이 빠른 순서</small>
 ${mine.map((x) => `<div class="dk-task">${chip(x.by, x.by === '기한 경과' || x.by === '오늘')}<div><b>${e(x.title)}</b><small>${e(x.body)}</small></div>${action('item', '조회', x.idx)}</div>`).join('') || '<p>등록된 미결 조치가 없습니다.</p>'}
 ${action('mine', '기한 변경·완료 관리 ' + icon('arrow'), '', 'dk-link')}
 <hr><div class="dk-heading"><h2>검토 대기 보고서</h2>${chip(review.length + '건')}</div>${review.slice(0, 4).map(card).join('') || '<p>진행 중이거나 검토할 보고서가 없습니다.</p>'}<a href="#briefings">보고서함 열기 ↗</a></section>
 <section class="dk-section"><div class="dk-heading"><h2>정정 공지와 영향</h2>${chip(approved() ? '검토 기록 있음' : '확인 필요', !approved())}</div>
 <div class="dk-lead"><small>노스라인 · 합성 공지 ${e(n.source)} / ${e(n.date)}</small><h2>${e(n.title)}</h2><p>${e(n.check)}</p>${action('correction', approved() ? '검토 근거 다시 보기' : '전후 비교하고 검토', '', 'primary')}</div>
 ${last && last.source !== (s.market.at(-1)?.id || 'M00') ? '<a class="dk-alert" href="#2">시장 기준 변경 · 구매 재승인 필요 ↗</a>' : ''}
 <h3>함께 볼 기업 소식</h3>
 ${pool
   .filter((r) => r.notice && r.company !== 0 && /정정|변경|상충|보류/.test(r.title))
   .sort(byDate)
   .slice(0, 4)
   .map((r) => action('item', `<span>${mark(r.by || '')}<b>${e(r.title)}</b></span>${icon('arrow')}`, r.idx, 'dk-news'))
   .join('')}</section></div>`;
  }
  const unsupported = () =>
    /적없|않[은았는고]|아닌|제외|없었던|없는|없이|못만|안만|못한|안한|미면담|미접촉|만나지|하지않|하지못|취소되지|완료되지/.test(
      norm(term),
    );
  function searchDates() {
    const q = norm(term),
      today = seoul(),
      y = +today.slice(0, 4),
      m = +today.slice(5, 7);
    const month = (n) => new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
    const wanted = q.match(/(\d{1,2})월/),
      recent = q.match(/최근(\d{1,2})개월/);
    let year = q.includes('작년') || q.includes('지난해') ? y - 1 : +q.match(/(20\d\d)년/)?.[1] || y;
    if (recent) return [month(1 - Math.max(1, +recent[1])), month(0)];
    if (/지난달|전월/.test(q)) return [month(-1), month(-1)];
    if (/이번달|이달/.test(q)) return [month(0), month(0)];
    if (/직전분기|지난분기/.test(q)) return [month((-(m - 1) % 3) - 3), month((-(m - 1) % 3) - 1)];
    if (wanted) {
      const v = year + '-' + wanted[1].padStart(2, '0');
      return [v, v];
    }
    if (/작년|지난해|올해|20\d\d년/.test(q)) return [year + '-01', year + '-12'];
    return null;
  }
  function matches(group = category) {
    const tokens = [
      ...new Set(
        term
          .split(/[ ,.?!·/]+/)
          .map(norm)
          .filter(Boolean),
      ),
    ];
    const full = norm(term);
    const firms = seed.companies.flatMap((c, i) =>
      [c.name, c.en, c.alias].some((v) => v && norm(v).length >= 3 && full.includes(norm(v))) ? [i] : [],
    );
    const allPeople = [...seed.people, ...state.contacts];
    const named = allPeople.filter((p) => [p.ko, p.name].some((v) => v && full.includes(norm(v))));
    const people = (
      named.length
        ? named
        : allPeople.filter((p) =>
            [p.name.split(' ')[0], p.ko.split(' ')[0]].some((v) => v && norm(v).length >= 3 && full.includes(norm(v))),
          )
    ).map((p) => p.id);
    const ask = /요청|부탁/.test(full);
    const intent = /미결|미완료|후속|약속|할일/.test(full)
      ? '후속 업무'
      : /면담|대화|만났|만난|협의|이야기/.test(full)
        ? '면담'
        : /발표|정정|최근소식/.test(full)
          ? '기업 공지'
          : '';
    const openOnly = /미결|미완료|미처리/.test(full);
    if (unsupported()) return [];
    const cancelled = full.includes('취소') && !/취소공지|취소발표/.test(full);
    const completed = !openOnly && full.includes('완료');
    const overdue = /기한경과|기한지난|기한이지난/.test(full);
    const wanted = group || (openOnly || cancelled || completed || overdue ? '후속 업무' : intent);
    const known = [
      ...firms.flatMap((i) => {
        const c = seed.companies[i];
        return [c.name, c.en, c.alias];
      }),
      ...allPeople.filter((p) => people.includes(p.id)).flatMap((p) => [p.name, p.ko, p.ko.split(' ')[0]]),
    ]
      .filter(Boolean)
      .map(norm)
      .sort((a, b) => b.length - a.length);
    let rest = full;
    for (const k of known) rest = rest.replaceAll(k, ' ');
    const dates = searchDates();
    const filters = rest
      .replace(
        /최근\d{1,2}개월|지난달|전월|이번달|이달|직전분기|지난분기|\d{1,2}월|요청(?:한|했던|사항)?|부탁한?|자료를?|에서|에게|담당자|사람/g,
        ' ',
      )
      .replace(
        /20\d{2}년?|작년에?|지난해에?|올해|미완료|미처리|미결|취소(?:된|한|했던)?|완료(?:한|된)?|기한경과|기한이?지난|후속|할일|업무|약속|면담|대화|만났|만난|협의|이야기|최근소식|발표|정정|내역|내용|기록|알려줘|보여줘|찾아줘|무슨|언제|했어|했지|했나/g,
        ' ',
      )
      .split(/\s+/)
      .map((x) => x.replace(/(에게|에서|와|과|을|를|은|는|이|가|의|에)$/, ''))
      .filter((x) => x.length >= 2);
    if (wanted && filters.some((t) => !pool.some((r) => r.text.includes(t)))) return [];
    return pool
      .filter((r) => {
        if (wanted && wanted !== r.type) return false;
        if (wanted && !filters.every((t) => r.text.includes(t))) return false;
        if (openOnly && (r.closed || r.by === '취소')) return false;
        if (cancelled && r.by !== '취소') return false;
        if (completed && r.by !== '완료') return false;
        if (
          ask &&
          (!['면담', '후속 업무'].includes(r.type) ||
            !/요청|부탁|회신|전달|자료|보내|공유/.test(norm(r.body + ' ' + r.title)))
        )
          return false;
        const d = (r.type === '후속 업무' ? r.due : r.date)?.slice(0, 7);
        if (dates && (!d || d < dates[0] || d > dates[1])) return false;
        if (people.length && !people.includes(r.person)) return false;
        if (
          firms.length &&
          !firms.includes(r.company) &&
          !firms.some((i) => r.text.includes(norm(seed.companies[i].name)))
        )
          return false;
        if (overdue && r.by !== '기한 경과') return false;
        return true;
      })
      .map((r) => {
        const score = tokens.reduce((n, t) => n + (r.text.includes(t) ? (norm(r.title).includes(t) ? 4 : 2) : 0), 0);
        const entity = people.length || firms.length;
        return [r, score + (entity ? 5 : 0) + (wanted === r.type && (entity || intent || openOnly || wanted) ? 12 : 0)];
      })
      .filter(([, score]) => score || !tokens.length)
      .sort((a, b) => b[1] - a[1] || byDate(a[0], b[0]))
      .map(([r]) => r);
  }

  const recentKey = 'ux.queries.' + health.storageId;
  let hiddenIds = new Set();
  const recent = () => JSON.parse(sessionStorage.getItem(recentKey) || '[]');
  function remember() {
    hiddenIds.clear();
    if (term)
      sessionStorage.setItem(recentKey, JSON.stringify([term, ...recent().filter((s) => s !== term)].slice(0, 5)));
  }
  function mark(text) {
    if (section !== 'search' || !term) return e(text);
    const keys = term.match(/[가-힣a-z0-9]{2,}/gi) || [];
    return keys.length
      ? String(text)
          .split(new RegExp('(' + keys.join('|') + ')', 'gi'))
          .map((t, i) => (i % 2 ? '<mark>' + e(t) + '</mark>' : e(t)))
          .join('')
      : e(text);
  }
  const escDates = () => e([...new Set(searchDates())].join(' ~ ')) + ' · ';
  function results() {
    const all = matches(''),
      list = category ? all.filter((a) => a.type === category) : all,
      items = list.filter((r) => r.ai).slice(0, 6);
    return `<div class="dk-heading"><h2>검색 결과 ${list.length}건</h2><small>${searchDates() ? escDates() : ''} ${/요청|부탁/.test(term) ? '요청·회신 관련 기록 · ' : ''}회사·인물·상태 동시 적용 · 면담일 또는 후속 기한 기준</small></div>
 <div class="dk-chips">${['', ...types].map((s) => action('type', (s || '전체') + ' ' + (s ? all.filter((a) => a.type === s).length : all.length), s, category === s ? 'chosen' : '')).join('')}</div>
 ${
   term && items.length
     ? `<div class="dk-lead"><b>AI 답변에 사용할 근거 선택</b><p>일치하는 내장 면담·소식 중 상위 ${items.length}건입니다. 제외할 자료는 체크를 해제하세요.</p>
 <div class="ux-evidence">${items.map((r) => `<div><label><input type="checkbox" data-proof="${e(r.key)}" ${hiddenIds.has(r.key) ? '' : 'checked'} ${busy ? 'disabled' : ''}>${e(r.date)} · ${e(r.title)}<small>${e(r.type)}　${mark(r.by || '')}</small></label>${action('cite', r.key + ' 보기', r.idx, 'dk-ref')}</div>`).join('')}</div>
 <p id="dkCount">선택 ${items.filter((r) => !hiddenIds.has(r.key)).length}건</p>
 ${action('ask', 'AI에 질문 · 유료 1회', '', 'primary', role() !== '검토자' && health.reportMode === 'api' && term.trim().length >= 2 && items.some((r) => !hiddenIds.has(r.key)))}
 <small>검색은 무료입니다. 동의하면 검색어와 선택한 합성 근거만 전송합니다.</small>
 ${answer ? `<h3>AI 답변 · 담당자 검토 필요</h3><p>${e(answer.answer)}</p><b>확인할 사항</b><p>${e(answer.check)}</p>${answer.refs.map((id) => action('cite', e(id), items.find((i) => i.key === id)?.idx, 'dk-ref')).join(' ')}<small>인용 번호 대조 완료 · 사실관계는 원문 확인 필요</small>` : ''}</div>`
     : ''
 }
 ${
   list
     .slice(0, limit)
     .map((r) => `<div id="dk-r-${r.idx}">${card(r)}</div>`)
     .join('') ||
   (unsupported()
     ? '<p>부정·제외 질문은 지원하지 않습니다. 회사명과 면담 이력을 검색해 직접 대조하세요.</p>'
     : '<p>일치하는 자료가 없습니다. 이름, 회사명 또는 업무 상태를 확인하세요.</p>')
 }
 ${list.length > limit ? action('more', '12건 더 보기') : ''}`;
  }
  function stream() {
    const list = pool.filter((r) => r.company === company && r.type !== '인물').sort(byDate);
    return `<section class="dk-section"><div class="dk-heading"><h2>기업별 이슈 타임라인</h2><select id="dkFirm" aria-label="타임라인 기업">${options(
      seed.companies.map((c) => c.name + ' · ' + c.country),
      company,
    )}</select></div>
 <p>합성 공지와 면담을 최신 기록일부터 표시합니다. 조치 기한은 각 본문에서 확인하세요.</p>
 ${company === 0 ? action('correction', '서류 발급일 정정 대조', '', 'primary') : ''}
 <div class="dk-timeline">${list.map((r) => `<div class="dk-point" id="dk-t-${r.idx}">${card(r)}</div>`).join('')}</div></section>`;
  }

  function correction() {
    const n = seed.news.find((x) => x.source === 'S01-R1'),
      approvedItem = approved(),
      s = read(),
      purchase = s.buy.at(-1);
    return `<section class="dk-section"><div class="dk-heading"><h2>주간동향 정정 검토</h2>${chip('노스라인 · 합성 실습')}</div>
 <div class="dk-revs"><div><small>기존 예시 문장 · 12월 2일</small><h3>출하 서류 발급 예정일은 <del>12월 9일</del>이다.</h3></div>
 <div><small>${e(n.source)} · ${e(n.date)} 정정</small><h3>출하 서류 발급 예정일은 <ins>12월 12일</ins>이다.</h3></div></div>
 <div class="dk-heading"><h3>근거 대조</h3>${action('stream', '기업 타임라인', '0')}</div>
 <p>${e(n.prior)} ${e(n.body)}</p>
 <p>${action('linkMeeting', 'M001 면담 기록 ↗', '', 'dk-link')}　${e(seed.meetings.find((m) => m.id === 'M001').note)}</p>
 <div class="dk-alert">일정 차이 +3일 · ${e(n.check)} 구매안의 인도일은 자동으로 변경되지 않습니다.</div>
 ${
   approvedItem
     ? `<h3>승인 기록 ${e(approvedItem.id)}</h3><p>${e(approvedItem.text)}</p><small>승인 사유 · ${e(approvedItem.reason)}</small>
 ${action('doc', '변경 검토서 한글 미리보기')}`
     : `<fieldset><legend>어떤 문장을 반영할까요?</legend>
 <label><input type="radio" name="dkPick" value="late"> 서류 발급과 계약상 납기가 모두 3일 연기됐다.</label>
 <label><input type="radio" name="dkPick" value="paper"> 서류 발급 예정일만 정정되고 계약상 납기는 추가 확인이 필요하다.</label></fieldset>
 <label>검토 사유<textarea id="dkReason" rows="2" maxlength="220" placeholder="확인한 공지와 추가 조치를 적어 주세요."></textarea></label>
 <label><input id="dkAck" type="checkbox"> 근거를 확인했습니다. 승인하면 이번 세션의 구매 검토 기준이 새 시장보고서 버전으로 바뀝니다.</label>
 ${action('approve', '정정 승인 및 구매 인계', '', 'primary', canReview())}`
 }
 <div class="dk-review"><h3>구매안 영향</h3><p>${purchase ? e(purchase.id) + ' 참조 ' + e(purchase.source) + ' · ' + (purchase.source !== (s.market.at(-1)?.id || 'M00') ? '기준 변경으로 재검토 필요' : '현재 인용 판본과 일치') : '아직 승인된 구매안이 없습니다.'}</p>
 <a href="#2">구매 조건 및 인용 판본 확인 ↗</a></div></section>`;
  }
  function draw() {
    if (!host?.isConnected) return;
    host.innerHTML = `<div class="dk-banner">
 <div class="dk-heading"><div><small>AI4PM　 /　합성 업무 자료　 ·　${seoul()} 한국시간</small><h1>${e(seed.staff[staff].replace('·', ' '))}의 업무비서</h1></div>
 <select id="dkStaff" aria-label="업무 담당자">${options(seed.staff, staff)}</select></div>
 <div class="dk-ask">${icon('search')}<input id="dkSearch" type="search" aria-label="통합 검색" maxlength="180" value="${e(term)}" placeholder="이름, 기업, 면담 내용, 보고서 또는 질문을 입력하세요" ${busy ? 'disabled' : ''}>${action('search', '검색', '', 'primary')}</div>
 <div class="dk-chips">${['노스라인', '마이클', '일정 변경', '미결'].map((k) => action('query', k, k)).join('')}</div></div>
 ${
   section === 'search'
     ? `<div class="ux-recent-search">${
         action('resetQuery', '검색 초기화') +
         recent()
           .map((q) => action('query', e(q.slice(0, 28)), q))
           .join('')
       }${recent().length ? action('eraseHistory', '최근 검색 삭제') : ''}</div>`
     : ''
 }
 <div class="dk-menu">${[
   ['today', '내 업무'],
   ['search', '통합 검색'],
   ['stream', '이슈 흐름'],
   ['correction', '변경 검토'],
 ]
   .map(([k, l]) => action('section', l, k, k === section ? 'selected' : ''))
   .join('')}</div>
 <div id="dkStatus" role="status" ${busy ? '' : 'hidden'}>${busy ? '근거를 대조해 답변을 작성하고 있습니다.' : ''}</div>
 <div id="dkBody">${section === 'search' ? `<section class="dk-section">${results()}</section>` : section === 'stream' ? stream() : section === 'correction' ? correction() : tasks()}</div>`;
  }
  function select(next) {
    section = next;
    answer = null;
    limit = 12;
    draw();
  }
  async function handler(ev) {
    const b = ev.target.closest('[data-dk]');
    if (!b || b.disabled || busy) return;
    const k = b.dataset.dk,
      v = b.dataset.v,
      seq = stamp;
    try {
      switch (k) {
        case 'resetQuery':
          term = category = '';
          hiddenIds.clear();
          select('search');
          $('#dkSearch').focus();
          break;
        case 'eraseHistory':
          sessionStorage.removeItem(recentKey);
          draw();
          break;
        case 'query':
          term = v;
          category = '';
          remember();
          select('search');
          break;
        case 'section':
          select(v);
          break;
        case 'search':
          term = $('#dkSearch').value.trim();
          category = '';
          remember();
          select('search');
          break;
        case 'more':
          limit += 12;
          draw();
          break;
        case 'type':
          category = v;
          hiddenIds.clear();
          select('search');
          break;
        case 'mine':
          network.mine(staff);
          location.hash = 'connect';
          break;
        case 'linkMeeting':
          network.focus(0, staff);
          location.hash = 'connect';
          break;
        case 'stream':
          company = +v;
          select('stream');
          break;
        case 'cite': {
          const r = pool[+v];
          if (!r) return;
          const idx = matches().findIndex((x) => x.idx === r.idx);
          if (idx < 0) return;
          if (idx >= limit) {
            limit = idx + 1;
            draw();
          }
          const target = $('#dk-r-' + v);
          target.scrollIntoView({ block: 'center' });
          target.classList.add('dk-mark');
          break;
        }
        case 'item': {
          const r = pool[+v];
          if (r.doc) {
            research.openFromDesk(r.doc);
            return;
          }
          if (r.person != null) {
            network.focus(r.person, staff, r.type === '인물' ? 'summary' : 'history', r.key);
            location.hash = 'connect';
            return;
          }
          if (r.notice) {
            if (section === 'stream') {
              network.focus(seed.people.find((p) => p.company === r.company).id, staff, 'issues');
              location.hash = 'connect';
              return;
            }
            company = r.company;
            select('stream');
            $('#dk-t-' + r.idx)?.scrollIntoView({ block: 'center' });
            return;
          }
          if (r.route) {
            location.hash = r.route;
            return;
          }
          break;
        }
        case 'correction':
          company = 0;
          select('correction');
          break;
        case 'approve': {
          if (!canReview() || approved()) return;
          if (!$('input[name=dkPick]:checked')) throw Error('반영할 문장을 먼저 선택하세요.');
          if ($('input[name=dkPick]:checked')?.value !== 'paper')
            throw Error('보류 · 계약상 납기까지 변경됐다는 근거가 없습니다. 서류와 납기를 구분하세요.');
          const reason = $('#dkReason').value.trim();
          if (reason.length < 4) throw Error('검토 사유를 네 글자 이상 작성하세요.');
          if (!$('#dkAck').checked) throw Error('공지와 면담 기록을 대조한 뒤 확인란을 선택하세요.');
          await approve(reason);
          index(reportsCache);
          draw();
          toast('정정한 문장을 승인했습니다. 구매안을 확인하세요.');
          break;
        }
        case 'doc': {
          const m = approved();
          if (m) await hw('주간동향 정정 검토서', m.lines);
          break;
        }
        case 'ask': {
          const ids = matches()
            .filter((r) => r.ai)
            .slice(0, 6)
            .filter((r) => !hiddenIds.has(r.key))
            .map((r) => r.key);
          if (!ids.length || $('#dkSearch').value.trim() !== term) throw Error('검색을 다시 실행해 근거를 확인하세요.');
          if (
            !confirm(
              (health.models?.ask||health.reportModel)+' · 검색어와 표시된 합성 근거 ' +
                ids.join(', ') +
                '를 OpenAI로 보냅니다. 개인정보나 내부 자료가 없는지 확인하세요. 유료 요청 1회에 동의하시겠습니까?',
            )
          )
            return;
          busy = true;
          draw();
          try {
            const res = await request(endpoint('connect/ask'), {
              topic: term,
              ids,
              version: state.version,
              consent: true,expectedModel:health.models?.ask,
              role: role(),
            });
            if (seq === stamp) answer = res;
          } finally {
            if (seq === stamp) {
              busy = false;
              draw();
            }
          }
          break;
        }
      }
    } catch (ex) {
      if (seq === stamp) {
        const el = $('#dkStatus');
        el.textContent = ex.message;
        el.hidden = false;
        el.scrollIntoView({ block: 'nearest' });
        if (section === 'correction') {
          const input =
            !$('input[name=dkPick]:checked') || $('[name=dkPick]:checked')?.value !== 'paper'
              ? '[name=dkPick]'
              : $('#dkReason')?.value.trim().length < 4
                ? '#dkReason'
                : '#dkAck';
          $(input)?.focus({ preventScroll: true });
        }
      }
    }
  }
  async function mount(article) {
    const seq = ++stamp;
    staff = selectedStaff();
    busy = false;
    answer = null;
    article.innerHTML = '<div id="dk"><p role="status">담당 업무와 승인 기록을 확인하고 있습니다.</p></div>';
    host = article.firstElementChild;
    try {
      const [d, r] = await Promise.all([
        request(endpoint('connect/load'), {}),
        request(endpoint('research/list'), { desk: true }),
      ]);
      if (seq !== stamp || !host.isConnected) return;
      seed = d.seed;
      state = d.state;
      index(r.items);
      draw();
      host.onclick = handler;
      host.onchange = (ev) => {
        if (ev.target.dataset.proof) {
          const id = ev.target.dataset.proof;
          if (ev.target.checked) hiddenIds.delete(id);
          else hiddenIds.add(id);
          answer = null;
          draw();
          host.querySelector('[data-proof="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true });
        }
        if (ev.target.id === 'dkStaff') {
          staff = +ev.target.value;
          chooseStaff(staff);
          select('today');
        }
        if (ev.target.id === 'dkFirm') {
          company = +ev.target.value;
          draw();
        }
      };
      host.onkeydown = (ev) => {
        if (ev.target.id === 'dkSearch' && ev.key === 'Enter' && !ev.isComposing) {
          ev.preventDefault();
          $('[data-dk=search]').click();
        }
      };
    } catch (ex) {
      if (seq === stamp) host.textContent = ex.message;
    }
  }
  return {
    mount,
    begin() {
      section = 'today';
      company = 0;
      term = category = '';
      answer = null;
      hiddenIds.clear();
    },
    query(q) {
      term = q;
      category = '';
      section = 'search';
      limit = 12;
      answer = null;
      remember();
    },
    clear() {
      sessionStorage.removeItem(recentKey);
      hiddenIds.clear();
      stamp++;
      staff = 1;
      company = 0;
      section = 'today';
      term = category = '';
      answer = host = seed = state = null;
      pool = [];
      actions = [];
      reportsCache = [];
    },
  };
}
