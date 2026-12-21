import { previewFile } from './preview.js?v=1';
import { request, endpoint } from './client.js?v=recover1';
import { releaseScanner, readImage, norm, candidates, arrange } from './connect-scan.js?v=p20';
const paths = {
  scan: 'M3 8V4h5m8 0h5v4m0 8v4h-5m-8 0H3v-4M2 12h20M7 8h5m-5 8h10',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4v4m-7 0h2m5-7v1',
  search: 'M17 17l5 5M18 10a8 8 0 1 0-16 0 8 8 0 1 0 16 0',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8',
  map: 'M4 18l7-13 9 13H4M11 5v14M1 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0M8 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M17 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  doc: 'M5 2h10l4 4v16H5zM9 10h6m-6 4h6m-6 4h4',
  edit: 'M4 16L17 3l4 4-13 13H4zM14 6l4 4M12 21h9',
  star: 'M11 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM19 2v5m-2-3h5',
};
const icon = (k) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`;
const day = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const download = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6000);
};
export function createConnect({ esc: e, health, role, toast, latest, meetingSources, goCompany, selectedStaff, chooseStaff }, earth) {
  let seed,
    state,
    root,
    people,
    rows,
    staff = 0,
    event = 0,
    id = 0,
    tab = 'people',
    sub = 'summary',
    filter = 'priority',
    query = '',
    company = -1,
    read = null,
    scan = '',
    draft = null,
    busy = '',
    error = '',
    ai = null,
    voice,
    epoch = 0,
    market = null;
  const active = () => root?.isConnected && location.hash === '#connect';
  const own = () => role() !== '검토자';
  const $ = (q) => root?.querySelector(q);
  const call = (name, extra = {}, binary = false) =>
    request(
      endpoint('connect/' + name),
      { version: state?.version, person: id, event, staff, role: role(), ...extra },
      binary,
    );
  const person = () => people[id],
    org = (p) => seed.companies[p.company];
  const history = (p) => rows.filter((x) => x.person === p.id);
  const open = (r) => r.actions.some((a) => !a.closed);
  const news = (p) => seed.news.filter((n) => n.company === p.company).sort((a, b) => b.date.localeCompare(a.date));
  const opt = (v, label, x) => `<option value="${e(v)}" ${v === x ? 'selected' : ''}>${e(label)}</option>`;
  const btn = (a, label, key = '', cls = '', enabled = true) =>
    `<button type="button" data-cn="${a}" data-key="${e(key)}" class="${cls}" ${enabled && !busy ? '' : 'disabled'}>${label}</button>`;
  const badge = (t, c = '') => `<span class="cn-tag ${c}">${e(t)}</span>`;
  const ava = (p) =>
    `<span class="cn-avatar c${p.id % 5}">${e(
      p.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0])
        .join('')
        .toUpperCase(),
    )}</span>`;
  const fields = (items, selected) => items.map((v, i) => opt(i, v, selected)).join('');
  function apply(s) {
    state = s;
    people = [...seed.people, ...s.contacts];
    rows = [...s.added, ...seed.meetings]
      .map((m) => ({
        ...m,
        actions: [{ task: m.task, due: m.due }, ...(m.more || [])]
          .map((a, i) => {
            const key = m.id + (i ? '-' + (i + 1) : '');
            return {
              ...a,
              id: key,
              due: s.moves?.[key] ?? a.due,
              closed: s.closed.includes(key),
              cancelled: s.cancelled?.[key],
            };
          })
          .filter((a) => a.task),
      }))
      .sort((a, b) => b.day.localeCompare(a.day));
    if (!people[id]) id = 0;
  }
  let targetRecord = null,
    focusProfile = false;
  let inbox = 'mine',
    pasted = '',
    trips = '',
    tripSources = [],
    extracted = false,
    checked = null;
  const headings = ['면담일', '이름', '소속', '면담자', '행사도시', '구분', '요약', '후속업무', '기한'];
  const sampleRows = [
    headings,
    [
      '2026-12-01',
      'Michael Anderson',
      'Northline Energy',
      '이서준·과장',
      '비엔나',
      '확인 필요',
      '분기별 회신 창구를 제안했다.',
      '담당 창구 확인',
      '2026-12-08',
    ],
    [
      '2026-12-02',
      'Sarah Williams',
      'Meridian Outlook',
      '김민서·차장',
      '비엔나',
      '직접 면담',
      '설문 일정 조율을 요청했다.',
      '개정 일정 요청',
      '2026-12-24',
    ],
  ];
  const toText = (rs) => rs.map((x) => x.join('\t')).join('\n');
  function parsed() {
    // Keep empty trailing cells when pasting rows without a deadline.
    const raw = pasted
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .filter((s) => s.trim())
      .map((s) => s.split('\t'));
    if (raw[0]?.[0] === '면담일') {
      if (raw[0].join() !== headings.join()) throw Error('예제의 열 순서를 유지하세요.');
      raw.shift();
    }
    if (!raw.length || raw.length > 20) throw Error('데이터를 1~20행 붙여넣으세요.');
    if (new Blob([JSON.stringify(raw)]).size > 38000) throw Error('한 번에 등록할 분량을 줄여주세요.');
    return raw;
  }
  function tripRows() {
    const blocks = trips
      .trim()
      .split(/(?:^|\n)\s*(?=면담일\s*[:：])/)
      .filter((x) => x.trim());
    if (!blocks.length || blocks.length > 20) throw Error('면담일로 시작하는 기록을 1~20건 입력하세요.');
    return blocks.map((b, i) => {
      const row = Array(9).fill(''),
        seen = new Set();
      for (const line of b
        .trim()
        .split(/\n/)
        .filter((x) => x.trim())) {
        const match = line.trim().match(/^([^:：]+)[:：]\s*(.*)$/);
        const idx = match ? headings.indexOf(match[1].trim()) : -1;
        if (idx < 0 || seen.has(idx) || line.includes('\t'))
          throw Error(i + 1 + '번 기록의 누락·중복 항목 또는 구분 기호를 확인하세요.');
        seen.add(idx);
        row[idx] = match[2].trim();
      }
      row[5] ||= '확인 필요';
      if (!row[7] && !row[8]) {
        const a = arrange(row[6], row[0]);
        if (a.more.length || a.hint)
          throw Error(i + 1 + '번 기록은 기한 또는 복수 약속을 확인하고 후속업무와 기한을 직접 입력하세요.');
        row[7] = a.task;
        row[8] = a.due;
      }
      return row;
    });
  }
  function tripLinks() {
    if (!checked) return '';
    const grouped = new Map();
    checked.rows.forEach((r, i) => {
      if (!checked.preview[i].ok) return;
      const name = r[2] + ' · ' + r[1],
        list = grouped.get(name) || [];
      list.push(i + 1 + '번 ' + r[0] + ' / ' + r[3]);
      grouped.set(name, list);
    });
    return (
      '<h3>소속 → 인물 → 내부 면담자</h3>' +
      [...grouped].map(([k, list]) => '<p><b>' + e(k) + '</b><br>' + e(list.join(' · ')) + '</p>').join('')
    );
  }
  function importView() {
    return `<div class="cn-sheet cn-edit"><h2>면담 이력 일괄 등록</h2>
 <details class="f-columns" ${trips ? 'open' : ''}><summary>출장보고서 여러 건에서 면담 이력 추출</summary>
 <p>가상 보고서의 항목별 본문을 붙여 넣으세요. ‘면담일’로 기록을 구분하며, 후속업무가 비어 있으면 요약에서 약속을 찾습니다. 자유 서술 문서는 파일당 1건을 추정합니다. 면담일과 요약, 이름·소속을 원문과 대조하고 빈칸을 채워 주세요.</p>
 <label>합성 출장보고서 · TXT, HWPX, DOCX, 텍스트 PDF (40쪽 이내) · 합계 10MB<input id="tripFiles" type="file" accept=".txt,.docx,.hwpx,.pdf" multiple></label>
 ${btn('tripFilesRead', '파일 모아 읽기')} ${btn('tripExample', '보고서 예시 불러오기')}
 ${tripSources.map((x, i) => `<details class="tripSrc"><summary>${i + 1} · ${e(x.name)} / ${e(x.mode)}</summary><pre>${e(x.raw)}</pre></details>`).join('')}
 <textarea id="tripRaw" rows="7" maxlength="26000" aria-label="출장보고서 본문">${e(trips)}</textarea>
 ${btn('tripExtract', '항목 추출 → 아래 표에 넣기', '', 'primary', own())}
 </details>
 <p>엑셀의 9개 열을 복사해 붙여 넣으세요. 한 번에 최대 20건이며 한 행에 후속 업무 한 건을 넣습니다. 이름과 소속이 일치하는 가상 인물만 연결합니다.</p>
 <div class="cn-flex">${btn('sampleImport', '합성 예시 2건') + btn('format', '입력 양식 받기')}</div>
 <small>${headings.join('　/　')}</small>
 <textarea id="cnPaste" rows="6" maxlength="30000" aria-label="면담 이력 붙여넣기" placeholder="실제 개인정보 및 사내 자료 입력 금지">${e(pasted)}</textarea>
 <small>구분은 직접 면담, 개인 의견, 확인 필요, 상충 중에서 선택합니다. 검토할 내용은 현재 방문자 세션의 서버로 전달합니다.</small>
 <div class="cn-flex">${btn('preview', '입력 검증', '', 'primary', navigator.onLine && own())}</div>
 <div id="cnPreview">${tripLinks()}${checked ? checked.preview.map((r, i) => `<div class="cn-item">${badge(i + 1 + '행 ' + (r.ok ? '연결 가능' : '보류'), r.ok ? '' : 'red')} ${e(r.result)}<small>${e(checked.rows[i].join(' / '))}</small></div>`).join('') + `<p>오류가 있으면 전체 등록을 보류합니다. 로그아웃 전에 필요한 기록을 내보내세요.</p>${btn('import', '확인한 ' + checked.rows.length + '건 등록', '', 'primary', own() && checked.preview.every((r) => r.ok))}` : ''}</div></div>`;
  }
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
  const actionRows = (list) =>
    list.flatMap((m) =>
      m.actions.map((a) => ({ ...a, person: m.person, staff: m.staff, meeting: m.id, day: m.day, event: m.event })),
    );
  function queue() {
    const tasks = actionRows(rows)
      .filter((t) => !t.closed)
      .sort(byDue);
    const mine = tasks.filter((t) => t.staff === staff),
      late = (t) => t.due && t.due < day();
    const showing = inbox === 'mine' ? mine : inbox === 'late' ? tasks.filter(late) : tasks;
    return `<div class="cn-sheet"><div class="cn-heading"><div><h2>후속 업무</h2><p>${e(seed.staff[staff])} · 전체 행사 · ${e(day())} 한국시간 기준</p></div>${btn('tab', '이력 일괄 등록', 'import', 'primary', own())}</div>
 <div class="cn-flex">${[
   ['mine', '내 업무', mine.length],
   ['late', '부서 지연', tasks.filter(late).length],
   ['all', '부서 미결', tasks.length],
 ]
   .map(([k, t, v]) => btn('inbox', t + ' ' + v, k, k === inbox ? 'primary' : ''))
   .join('')}</div>
 ${
   showing
     .map(
       (
         t,
       ) => `<div class="cn-event cn-heading"><div>${badge(t.due || '기한 미정', late(t) ? 'red' : 'blue')} ${late(t) ? '기한 경과 · ' : ''}<b>${e(t.task)}</b>
 <small>${e(people[t.person].name)} · ${e(seed.staff[t.staff])} · ${e(seed.events[t.event].city)} / ${e(t.id)}</small></div><div class="cn-flex">${btn('meeting', '기록 보기', t.meeting) + btn('toggle', '완료 처리', t.id, '', own() && navigator.onLine)}</div></div>`,
     )
     .join('') || '<p class="cn-pad">남은 조치가 없습니다. 부서 미결을 눌러 다른 직원의 일정을 확인하세요.</p>'
 }
 <small>직원 선택은 시연용입니다. 방문자 간에는 데이터가 공유되지 않습니다.</small></div>`;
  }
  function extras() {
    return `${(draft.more || [])
      .map(
        (
          a,
          i,
        ) => `<div class="cn-extra"><div class="cn-heading"><b>추가 조치 ${i + 2}</b>${btn('remove', '삭제', i, 'mini')}</div>
 <label>후속 업무<input data-extra="${i}" data-part="task" maxlength="150" value="${e(a.task)}"></label>
 <label>후속 기한<input data-extra="${i}" data-part="due" type="date" value="${e(a.due)}"></label></div>`,
      )
      .join('')}
 ${btn('add', '＋ 조치 추가', '', '', draft.more.length < 7)}
 ${draft.hint ? `<p class="cn-due">${e(draft.hint)}</p>` : ''}`;
  }

  function guide() {
    return '<p>합성 명함과 가상 면담으로 연습합니다. 마이클은 본인 면담, 사라는 동료 면담, 데이비드는 새 교류 예시입니다.</p><p>명함을 읽고 소속과 직책을 대조하세요. 질문을 확인하고 면담 기록을 저장한 뒤 출장보고서를 내려받으세요. 같은 세션에서 담당자를 바꾸면 인수인계를 확인할 수 있습니다.</p><p>로그아웃·초기화 시 삭제됩니다. 실제 개인정보나 회사 기밀을 입력하지 마세요.</p>';
  }
  async function mount(article) {
    busy = '';
    const stamp = ++epoch;
    if (!draft) {
      if (staff !== selectedStaff()) ai = null;
      staff = selectedStaff();
    }
    article.innerHTML = '<div id="cn"><p role="status">행사 명단을 여는 중입니다.</p></div>';
    root = article.firstElementChild;
    root.addEventListener('click', click);
    root.addEventListener('input', input);
    root.addEventListener('change', change);
    try {
      if (navigator.onLine || !seed) {
        const d = await call('load');
        if (stamp !== epoch || !active()) return;
        seed = d.seed;
        if (state && d.state.version !== state.version) ai = null;
        apply(d.state);
      }
      draw();
      if (focusProfile) {
        focusProfile = false;
        const m = targetRecord?.split('-')[0];
        const item = m && /^([MV])\d+$/.test(m) ? $('#cn-' + m) : null;
        (item || $('#cnProfile'))?.scrollIntoView({ block: 'start' });
        item?.classList.add('cn-lit');
        targetRecord = null;
      }
    } catch (ex) {
      if (active()) {
        error = ex.message;
        root.innerHTML = `<p class="alert">${e(error)}</p>${btn('reload', '다시 연결')}`;
      }
    }
  }
  function leave() {
    releaseScanner();
    ++epoch;
    stopVoice();
    busy = '';
    read = null;
    scan = '';
    error = '';
  }
  function clear() {
    leave();
    pasted = '';
    trips = '';
    tripSources = [];
    extracted = false;
    checked = null;
    inbox = 'mine';
    seed = state = ai = market = draft = null;
    rows = people = [];
    filter = 'priority';
    tab = 'people';
    sub = 'summary';
    id = staff = event = 0;
    query = '';
    company = -1;
  }
  function header() {
    const ev = seed.events[event];
    return `<div class="cn-heading"><div><h1>글로벌 네트워크</h1><small>AI4PM Connect　 /　가상 인물 전용</small></div>
 <div class="cn-fields"><label>업무 담당자<select id="cnStaff" ${draft || busy ? 'disabled' : ''}>${fields(seed.staff, staff)}</select></label><label>행사<select id="cnEvent" ${draft || busy ? 'disabled' : ''}>${fields(
   seed.events.map((x) => x.city + ' · ' + x.name),
   event,
 )}</select></label></div></div>
 <div class="cn-menu">${[
   ['people', '인물 찾기', 'search'],
   ['map', '관계도', 'map'],
   ['tasks', '후속 업무', 'edit'],
   ['trip', '출장보고서', 'doc'],
 ]
   .map(([k, t, i]) => btn('tab', icon(i) + t, k, tab === k ? 'sel' : ''))
   .join('')}<span>${e(ev.day)}　${navigator.onLine ? '합성 자료' : '오프라인 열람'}</span></div>`;
  }
  function directory() {
    return `<div class="cn-directory">
 <div class="cn-locate"><label class="cn-query">${icon('search')}<input id="cnQuery" type="search" autocomplete="off" aria-label="인물 통합 검색" placeholder="이름, 회사, 직책, 국가 검색" value="${e(query)}" ${busy ? 'disabled' : ''}></label>
 <div class="cn-pair">${btn('scan', icon('scan') + '명함 촬영', 'ocr', 'primary') + btn('scan', icon('qr') + 'QR 스캔', 'qr')}</div>
 ${scan ? scanner() : ''}
 </div>
 <div class="cn-filters">${[
   ['priority', '추천'],
   ['attend', '참석자'],
   ['task', '미결'],
   ['all', '전체'],
 ]
   .map(([k, t]) => btn('filter', t, k, filter === k && !query ? 'sel' : ''))
   .join('')}${btn('new', '＋ 등록', '', 'mini', own())}</div>
 <div id="cnList">${list()}</div>
 <div class="cn-aux">${btn('pack', '오프라인 행사 명단 받기', '', 'plain')}<a href="assets/samples/connect-cards.zip" download>연습 명함 15장 ↓</a></div></div>`;
  }
  function scanner() {
    return `<div class="cn-scanner"><strong>${scan === 'ocr' ? '영문 명함 인식' : '시연용 QR 또는 vCard'}</strong>
 <p>카메라나 파일에서 합성 명함을 선택하세요. 이미지는 이 기기에서만 읽습니다.</p>
 <input type="file" accept="image/jpeg,image/png,image/webp" id="cnUpload" aria-label="이미지 파일" ${busy ? 'disabled' : ''}>
 <input type="file" hidden capture="environment" accept="image/*" id="cnCam">
 <div class="cn-flex">${btn('camera', '카메라 열기') + btn('sample', '예시로 인식', '0') + btn('dismiss', '닫기')}</div>
 <div id="cnRead" role="status">${e(busy)}</div>${read ? `<strong>소속과 이름을 확인해 선택하세요.</strong>${read.text ? `<details><summary>인식한 글자</summary><pre>${e(read.text.slice(0, 600))}</pre></details>` : ''}` : ''}
 </div>`;
  }
  function list() {
    const attending = (p) => p.attends.includes(event) || history(p).some((r) => r.event === event);
    const score = (p) => {
      const h = history(p);
      return (
        h.filter(open).length * 6 +
        (h.length === 0 ? 4 : 0) +
        (p.title === 'Market Analyst' ? 2 : 0) +
        (h.some((r) => r.staff === staff) ? 1 : 0)
      );
    };
    let matched = read
      ? candidates(people, seed.companies, read)
      : people.filter((p) => {
          const c = org(p);
          if (query)
            return norm([p.name, p.ko, c.en, c.name, c.alias, p.title, c.country, p.mail].join(' ')).includes(
              norm(query),
            );
          if (company >= 0) return p.company === company;
          return filter === 'all' || (filter === 'task' ? history(p).some(open) : attending(p));
        });
    if (filter === 'priority' && !query && !read && company < 0) {
      const order = matched.sort((a, b) => score(b) - score(a));
      matched = [
        ...new Set([
          order[0],
          order.find((p) => p.title === 'Market Analyst'),
          order.find((p) => !history(p).length),
          ...order,
        ]),
      ]
        .filter(Boolean)
        .slice(0, 10);
    }
    return `<div class="cn-count" ${read && matched.length ? 'data-scan-ready' : ''}>${read ? '인식 후보' : query ? '전체 검색' : company >= 0 ? e(seed.companies[company].en) : filter === 'priority' ? '만나볼 사람' : filter === 'task' ? '후속 확인 대상' : filter === 'all' ? '전체 인물' : '행사 참석자'}　${matched.length}명${read || query ? ' · 소속과 직책을 대조한 뒤 선택하세요.' : ''}</div>
 <div class="cn-scroll">${
   matched
     .map((p) => {
       const h = history(p),
         n = actionRows(h).filter((a) => !a.closed).length;
       const label = n
         ? '미결 ' + n + '건'
         : !h.length
           ? '첫 교류'
           : p.title === 'Market Analyst'
             ? '시장 전문가'
             : h.some((r) => r.staff === staff)
               ? '직접 면담'
               : '동료 면담';
       return btn(
         'person',
         ava(p) +
           `<span><b>${e(p.name)}</b><small>${e(org(p).en)}</small>${read || query ? `<small>${e(p.title)}</small>` : ''}</span>` +
           badge(p.cue || label, p.cue ? 'amber' : n ? 'amber' : !h.length ? 'blue' : ''),
         p.id,
         'cn-row ' + (!read && !query && id === p.id ? 'current' : ''),
       );
     })
     .join('') || '<p class="cn-pad">일치하는 인물이 없습니다. 이름 일부를 입력하거나 새 인물을 등록하세요.</p>'
 }</div>`;
  }
  function profile() {
    const p = person(),
      c = org(p),
      h = history(p),
      mine = h.filter((m) => m.staff === staff),
      pending = actionRows(h)
        .filter((a) => !a.closed)
        .sort(byDue);
    const selecting = !!(read || query);
    return `<div id="cnChoose" class="cn-sheet" ${selecting ? '' : 'hidden'}><h2>인물을 확인해 주세요</h2><p>동명이인이 있을 수 있습니다. 이름과 소속, 직책이 일치하는 후보를 선택하면 면담 기록이 표시됩니다.</p></div><div class="cn-person" id="cnProfile" ${selecting ? 'hidden' : ''}>
 ${btn('back', '‹ 명단으로', '', 'cn-back')}
 <div class="upPreview" id="brief10"><b>10초 브리핑 · ${e(p.contactId||'사례-'+(p.id+1))}</b>
 <p>${e(p.name)} · 최근 등록 소속 ${e(seed.companies[state.affiliations?.[id]?.at(-1)?.to??p.company].name)} · 마지막 접촉 ${e(h[0]?.day||'없음')} · 미결 ${pending.length}건</p>
 <p>확인할 질문 · ${e(pending[0]?.task||news(p)[0]?.check||'소속과 담당 업무를 확인하세요.')}</p>
 <details><summary>동명이인 후보 및 소속 이력</summary>
 ${people.filter(x=>x.id!==p.id&&x.name.toLowerCase().replace(/\s/g,'')===p.name.toLowerCase().replace(/\s/g,'')).map(x=>'<p>'+e(x.name)+' · '+e(org(x).name)+'</p>').join('')||'동일 이름 후보 없음'}
 ${(state.affiliations?.[id]||[]).map(x=>'<p>'+e(x.date)+' '+e(seed.companies[x.from].name)+' → '+e(seed.companies[x.to].name)+'</p>').join('')}
 <small>합성 인물만 사용합니다. 기등록 면담과 기관 뉴스는 당시 소속 기준입니다.</small>
 ${own()?'<select id="moveOrg">'+seed.companies.map((x,i)=>'<option value="'+i+'">'+e(x.name)+'</option>').join('')+'</select><button id="saveOrg">소속 이력 추가</button>':''}</details></div>
 <div class="cn-pass"><div class="cn-identity">${ava(p)}<div><h2>${e(p.name)}</h2><div>${e(p.title)}</div><small>${e(c.en)} · ${e(c.country)}</small></div></div>
 <div class="cn-stats">${[
   ['본인 면담', mine.length + '회'],
   ['부서 전체', h.length + '회'],
   ['최근 면담', h[0]?.day || '기록 없음'],
   ['미결 업무', pending.length + '건'],
 ]
   .map(([l, v], i) => btn('stat', '<small>' + l + '</small><b>' + e(v) + '</b>', i))
   .join('')}</div></div>
 <details id="meetingSources"><summary>이 인물의 시장조사 근거·다음 질문</summary><div></div></details><div class="p-brief"><b>현장 브리핑 · ${mine.length ? '직접 면담' : h.length ? '동료 면담' : '첫 접점 후보'}</b>
 <p>${h.length ? e(h[0].day + ' · ' + seed.staff[h[0].staff] + ' / ' + h[0].note.slice(0, 130)) : '이전 면담 기록 없음 · 이름과 소속 확인'}</p>
 <p>${pending.length ? e('다음 약속 · ' + (pending[0].due || '기한 미정') + ' ' + pending[0].task) : '미결 약속 없음'}</p>
 <p>${e(news(p)[0]?.title || '기업 공지 미확인')}</p><small>${e(news(p)[0]?.check || '최근 담당 업무가 바뀌었는지 확인해 보세요.')}</small></div>
 <div class="cn-actions">${btn('record', icon('edit') + '면담 기록', '', 'primary', own() && navigator.onLine) + btn('network', icon('map') + '연결 보기') + btn('ai', icon('star') + 'AI 브리핑', '', '', canAI())}</div>
 <div class="cn-sub">${[
   ['summary', '현장 브리핑'],
   ['history', '면담 이력'],
   ['issues', '기업 이슈'],
   ['tasks', '후속 업무'],
 ]
   .map(([k, t]) => btn('sub', t, k, sub === k ? 'sel' : ''))
   .join('')}</div>
 <div class="cn-body">${sub === 'history' && h.some((m) => m.id.startsWith('V') && m.event === event) ? `<div class="ux-done">저장한 면담을 출장보고서에 반영했습니다. ${btn('tab', '출장보고서 확인', 'trip', 'mini')}</div>` : ''}${sub === 'summary' ? summary(p, h, mine, pending) : sub === 'issues' ? issues(p) : timeline(sub === 'tasks' ? h.filter((m) => m.task) : sub === 'mine' ? mine : h)}</div>
 </div>`;
  }
  function canAI() {
    return own() && health.reportMode === 'api' && id < 80 && navigator.onLine;
  }

  function ref(k) {
    return btn('ref', e(k), k, 'mini');
  }
  function summary(p, h, mine, pending) {
    const n = news(p)[0],
      v = mine[0],
      m = h[0],
      task = pending[0];
    const welcome = v
      ? 'It’s good to see you again.'
      : m
        ? 'It’s a pleasure to meet you. I understand you’ve spoken with our team.'
        : 'Hello, I’m with KHNP. It’s a pleasure to meet you.';
    const greet = v
      ? '다시 만나 반갑습니다.'
      : m
        ? '처음 뵙겠습니다. 저희 팀과 대화하신 적이 있다고 들었습니다.'
        : '안녕하세요. 한수원에서 왔습니다. 만나서 반갑습니다.';
    return `<div class="cn-process">${[
      ['person', '인물 대조'],
      ['history', '면담 ' + h.length + '건'],
      ['issues', '이슈 ' + news(p).length + '건'],
      ['summary', ai ? 'AI 요약' : '기록 요약'],
      ['tasks', '미결 ' + pending.length + '건'],
    ]
      .map(([k, t]) => btn('sub', t, k, 'plain'))
      .join('<i>›</i>')}</div>
 <p class="cn-muted">${ai ? 'OpenAI 생성 · 인용 번호 대조 완료 · 의미 확인 필요' : '기록과 규칙으로 구성 · AI 호출 없음'}${id >= 80 ? ' · 추가 인물은 외부 전송 제외' : ''}</p>
 ${ai ? `<div class="cn-ai"><b>AI 브리핑</b><p>${e(ai.summary)}</p>${ai.refs.map(ref).join(' ')}<p>${e(ai.task)}</p><div lang="en">${e(ai.english)}</div></div>` : ''}
 <h3>${v ? '직접 만난 적이 있습니다' : m ? '우리 팀에 면담 기록이 있습니다' : '부서에 이전 면담 기록이 없습니다'}</h3>
 ${v ? `<p>${e(v.day)} · ${e(seed.events[v.event].city)}에서 직접 면담했습니다. ${ref(v.id)}<br>${e(v.note)}</p>` : ''}
 ${m && m !== v ? `<p>최근 ${e(seed.staff[m.staff])} 면담　${ref(m.id)}<br>${e(m.note)}</p>` : ''}
 ${task ? `<div class="cn-due">${badge('후속 확인', 'amber')} ${e(task.task)}　${e(task.due || '미정')} ${ref(task.meeting)}</div>` : ''}
 <h3>최근 기업 이슈　${ref(n.source)}</h3><p>${e(n.title)} · ${e(n.date)}<br>${e(n.check)}</p>
 <div class="cn-talk"><h3>첫마디와 질문</h3><p lang="en">${e(welcome)}</p><small>${e(greet)}</small><p lang="en">${e(n.en)}</p><small>${e(n.ko)}</small></div>
 <p class="cn-muted">시연용 기록입니다. 인물과 회사를 대조하고, 동명이인과 과거 소속을 확인하세요.</p>`;
  }
  function timeline(list) {
    return (
      list
        .map(
          (
            m,
          ) => `<div class="cn-item" id="cn-${m.id}"><b>${e(m.day)}　${e(seed.events[m.event].city)}</b> ${badge(m.kind, m.kind === '상충' ? 'red' : 'blue')}<small>${e(seed.staff[m.staff])}　/　면담 기록 ${e(m.id)}</small>
 <p>${e(m.note)}</p>${m.actions
   .map(
     (
       a,
     ) => `<div class="cn-due">${badge(a.cancelled ? '취소' : a.closed ? '완료' : '미결', a.cancelled ? 'red' : a.closed ? '' : 'amber')} ${e(a.task)}　${e(a.due || '기한 미정')}
<div class="cn-flex">${btn('toggle', a.closed ? '다시 열기' : '완료 처리', a.id, 'mini', own() && navigator.onLine)}${a.closed ? '' : btn('move', '기한 변경', a.id, 'mini', own() && navigator.onLine) + btn('cancelTask', '약속 취소', a.id, 'mini', own() && navigator.onLine)}</div>
${(state.trail || [])
  .filter((t) => t.id === a.id)
  .map(
    (t) =>
      `<small>${e(t.at)} · ${{ move: '기한 변경', cancel: '취소', close: '완료', reopen: '다시 열기' }[t.op]} ${t.op === 'move' ? e(t.from + ' → ' + t.to) : ''} · ${e(t.reason)}</small>`,
  )
  .join('')}</div>`,
   )
   .join('')}</div>`,
        )
        .join('') || '<p>해당 기록이 없습니다.</p>'
    );
  }
  function issues(p) {
    const v = latest();
    return (
      news(p)
        .map(
          (
            n,
          ) => `<div class="cn-item" id="cn-${n.source}">${badge(n.kind, n.kind === '상충' ? 'red' : n.kind === '공식 발표' ? '' : 'amber')} ${e(n.date)}　${e(n.source)}
 <h3>${e(n.title)}</h3><p>${e(n.body)}</p>${n.prior ? `<p class="cn-due">${e(n.prior)}</p>` : ''}
 <p>${e(n.check)}</p><small>${e(org(p).name)} · 합성 자료 / 2026년 12월 기준</small></div>`,
        )
        .join('') +
      `<h3>시장정보 조사실</h3><p>승인 자료는 별도로 대조하세요. 해당 기업과의 관련성은 직접 확인해야 합니다.</p>
 ${v?.researchId ? btn('market', '최근 승인 보고서 대조 · ' + e(v.id)) : ''}
 ${market ? `<div class="cn-ai">${e(market.version)} · ${e(market.topic)}<p>${e(market.summary)}</p></div>` : ''}
 <div class="cn-flex">${p.company < 12 ? btn('firm', '공급망 면담지', org(p).id) : ''}<a href="#research">시장정보 조사실 ↗</a><a href="#briefings">보고서함 ↗</a></div>`
    );
  }
  function network() {
    const p = person(),
      h = history(p);
    const colleagues = [...new Set(h.map((m) => m.staff))]
      .map((k) => [k, h.filter((m) => m.staff === k).length])
      .sort((a, b) => b[1] - a[1]);
    const peers = people.filter((a) => a.company === p.company && a.id !== id);
    const lines = earth.rings
      .map((r) => 'M' + r.map(([x, y]) => [x + 180, 83 - y].map((z) => z.toFixed(1))).join('L') + 'Z')
      .join('');
    const side = (labels, side) =>
      labels
        .slice(0, 4)
        .map(
          ([k, title, count], i) =>
            `<button type="button" class="cn-node" style="left:${side ? 84 : 16}%;top:${((i + 1) * 100) / (Math.min(4, labels.length) + 1)}%" data-cn="${side ? 'peer' : 'colleague'}" data-key="${k}">${e(title)}<small>${e(count)}</small></button>`,
        )
        .join('');
    return `<div class="cn-grid"><div class="cn-sheet"><h2>교류 지역</h2><p>지점을 눌러 기업과 담당자를 찾습니다.</p>
 <div class="cn-world"><svg viewBox="0 0 360 170"><path d="${lines}"/></svg>
 ${seed.companies.map((c, i) => `<button aria-label="${e(c.en)}" title="${e(c.en)}" data-cn="mapco" data-key="${i}" class="${i === p.company ? 'hit' : ''}" style="left:${(180 + c.point[0]) / 3.6}%;top:${(83 - c.point[1]) / 1.7}%"></button>`).join('')}</div>
 <select id="cnCompany" aria-label="교류 기업">${fields(
   seed.companies.map((c) => c.country + ' · ' + c.en),
   p.company,
 )}</select>
 ${[p, ...peers].map((v) => btn('peer', ava(v) + `<span><b>${e(v.name)}</b><small>${e(v.title)}</small></span>` + badge(history(v).length + '회'), v.id, 'cn-row ' + (v === p ? 'current' : ''))).join('')}</div>
 <div class="cn-sheet"><h2>${e(p.name)}</h2><p>왼쪽은 면담 직원, 오른쪽은 같은 회사의 관계자입니다.</p>
 <div class="cn-net"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${[colleagues, peers]
   .map((l, x) =>
     l
       .slice(0, 4)
       .map((_, i) => `<path d="M50 50L${x ? 84 : 16} ${((i + 1) * 100) / (Math.min(4, l.length) + 1)}"/>`)
       .join(''),
   )
   .join('')}</svg>
 ${side(
   colleagues.map(([k, n]) => [k, seed.staff[k], n + '회']),
   0,
 )}${side(
   peers.map((a) => [a.id, a.name, history(a).length + '회']),
   1,
 )}
 ${btn('person', ava(p) + e(p.name), p.id, 'cn-node center')}</div>
 ${colleagues.length ? `<h3>소개를 부탁할 직원</h3><p>${e(seed.staff[colleagues[0][0]])} · 면담 ${colleagues[0][1]}회</p><div class="cn-flex">${colleagues.map(([k, n]) => btn('colleague', e(seed.staff[k]) + ' ' + n + '회', k)).join('')}</div>` : '<p>직접 면담한 직원이 없습니다. 같은 회사의 다른 관계자를 확인하세요.</p>'}
 <p class="cn-muted">직원을 누르면 해당 직원 관점으로 전환합니다. 같은 소속은 개인적 친분을 의미하지 않습니다.</p>${btn('person', '브리핑 열기', p.id, 'primary')}</div></div>`;
  }
  function trip() {
    const list = rows.filter((r) => r.event === event),
      todo = actionRows(list).filter((t) => !t.closed);
    return `<div class="cn-sheet"><div class="cn-heading"><h2>${e(seed.events[event].city)} 출장 결과</h2>${btn('export', icon('doc') + '출장보고서 미리보기', '', 'primary', list.length && navigator.onLine)}</div>
 <p>면담 ${list.length}건　·　교류 ${new Set(list.map((r) => r.person)).size}명　·　미결 ${todo.length}건</p>
 ${!list.length ? '<p>이번 행사에서 면담한 인물을 찾아 첫 기록을 남겨 보세요.</p>' + btn('tab', '인물 찾기', 'people') : ''}
 ${list.map((r) => `<div class="cn-event">${btn('person', e(people[r.person].name) + ' · ' + e(org(people[r.person]).en), r.person, 'plain')}${timeline([r])}</div>`).join('')}
 <small>시연 조직은 현재 방문자 세션 안에서만 공유됩니다. 초기화와 로그아웃 전에 보고서를 보관하세요.</small></div>`;
  }

  function editor() {
    if (draft.create)
      return `<div class="cn-sheet cn-edit"><h2>새 교류 인물</h2><p>연습용 이름과 소속을 확인하세요. 실제 명함의 개인정보는 저장하지 마세요.</p>
 <label>이름<input data-field="name" maxlength="70" value="${e(draft.name)}"></label>
 <label>소속<select data-field="company">${fields(
   seed.companies.map((c) => c.en),
   draft.company,
 )}</select></label>
 <label>직책<input data-field="title" maxlength="65" value="${e(draft.title)}"></label>
 <div class="cn-flex">${btn('cancel', '취소') + btn('create', '등록하고 열기', '', 'primary')}</div></div>`;
    return `<div class="cn-sheet cn-edit"><h2>${e(person().name)} 면담 기록</h2><small>${e(org(person()).en)} · ${e(person().title)}</small>
 <p>${e(seed.staff[staff])}　·　${e(seed.events[event].name)}　·　합성 내용 전용</p>
 <label>면담일 <input type="date" data-field="day" value="${e(draft.day)}"></label>
 <label>구술 또는 직접 입력<textarea rows="4" maxlength="600" data-field="memo" placeholder="다음 주 금요일까지 공식 답변을 보내기로 했습니다.">${e(draft.memo)}</textarea></label>
 <div class="cn-flex">${btn('voice', icon('mic') + (voice ? '듣기 중지' : '음성 입력')) + btn('example', '예문 넣기') + btn('arrange', '할 일과 기한 찾기') + btn('parse', 'AI로 정리', '', '', canAI())}</div>
 <small>본인의 면담 후 메모만 구술하세요. 브라우저 음성 서비스가 음성을 처리할 수 있습니다. 미지원 기기는 키보드 받아쓰기를 이용하세요.</small>
 <div class="cn-divider"></div><h3>저장할 내용 확인</h3>
 <label>정보 구분<select data-field="kind">${['직접 면담', '개인 의견', '확인 필요', '상충'].map((t) => opt(t, t, draft.kind)).join('')}</select></label>
 <label>요약<textarea rows="3" maxlength="600" data-field="note">${e(draft.note)}</textarea></label>
 <label>후속 업무<input maxlength="150" data-field="task" value="${e(draft.task)}"></label>
 <label>후속 기한<input type="date" data-field="due" value="${e(draft.due)}"></label>
 ${extras()}<small>면담일을 기준으로 이번 주·다음 주의 요일을 계산합니다. 여러 약속이 있으면 기한과 조치를 직접 대조하세요. 구술 원문은 별도 보관하지 않습니다.</small>
 <label class="cn-check"><input id="cnAck" type="checkbox" ${draft.confirmed ? 'checked' : ''}> 면담자·요약·기한을 확인했습니다.</label>
 <div class="cn-flex">${btn('cancel', '취소') + btn('save', '면담 기록 저장', '', 'primary', !voice && navigator.onLine)}</div></div>`;
  }
  function draw() {
    if (!active() || !seed) return;
    if (!own()) draft = null;
    root.innerHTML =
      header() +
      `<div id="cnMsg" role="status" ${error || busy ? '' : 'hidden'}>${e(error || busy)}</div>` +
      (draft
        ? editor()
        : tab === 'map'
          ? network()
          : tab === 'tasks'
            ? queue()
            : tab === 'import'
              ? importView()
              : tab === 'trip'
                ? trip()
                : `<div class="cn-grid">${directory()}${profile()}</div>`);
    const change=root.querySelector('#saveOrg')
    if(change)change.onclick=async ev=>{
      ev.stopPropagation()
      try{const data=await call('affiliation',{company:Number($('#moveOrg').value)});apply(data);draw()}catch(err){warn(err.message)}
    }
    const panel=root.querySelector('#meetingSources')
    if(panel){
      const who=id,sharedId=person().contactId||'합성 인물 '+(Number(id)+1),links=meetingSources(),text=panel.querySelector('div'),saved=[links.saved[who]||[]].flat()
      panel.ontoggle=async()=>{
        if(!panel.open)return
        text.textContent='근거 조회 중…'
        try{
          const {choices}=await request(endpoint('qd/load'),{})
          if(!panel.isConnected)return
          text.innerHTML=`<p>${saved.length?saved.map((v,i)=>'<b>'+e(v.date||'기존')+' · '+e(v.label)+'</b><br>'+e(v.question)+' · '+e(v.answer||'미답변')+(own()?'<button type="button" data-reply="'+i+'">답변 기록</button><button type="button" data-share-note="'+i+'">지정 공유 준비</button>':'')+'<br>').join(''):'연결된 자료가 없습니다.'}</p><a href="#research">시장조사 열기 ↗</a>`
          const shared=await request(endpoint('relay/list'),{})
          const matched=shared.rows.filter(r=>r.kind==='면담'&&r.stage==='종결'&&r.valid&&r.events[0].data.공유==='승인'&&r.events[0].data.인물===sharedId)
          text.insertAdjacentHTML('beforeend','<h3>출장 전 브리핑 · 공유 승인된 종결 기록 '+matched.length+'건</h3>'+matched.map(r=>{
            const v=r.events[0].data;return '<p>'+e(r.closedAt||'')+' · '+e(v.질문)+' → '+e(v.답변)+' / '+e(r.result)+' · '+e(v.근거)+'</p>'
          }).join(''))
          for(const el of text.querySelectorAll('[data-reply]'))el.onclick=ev=>{
            ev.stopPropagation();const a=prompt('합성 답변만 입력하세요. 실제 개인 메모 입력 금지')
            if(!a?.trim())return
            saved[+el.dataset.reply].answer=a.trim().slice(0,200);links.set(who,saved);panel.open=false
          }
          for(const el of text.querySelectorAll('[data-share-note]'))el.onclick=ev=>{
            ev.stopPropagation()
            const note=saved[+el.dataset.shareNote]
            if(!confirm('이 합성 질문·답변과 근거를 인계함에 준비할까요? 수신자 지정과 공유 승인은 인계함에서 완료합니다.'))return
            links.share({인물:sharedId,근거:note.label,질문:note.question,답변:note.answer||'답변 대기',조치:note.answer?'회신 검토':'추가 확인'})
            location.hash='relay'
          }
          if(!choices.length||!own())return
          text.insertAdjacentHTML('beforeend',`<select aria-label="시장 근거">${choices.map(x=>'<option>'+e(x.label)+'</option>').join('')}</select><input placeholder="다음 면담에서 확인할 질문" maxlength="140"><button type="button">면담 근거 저장</button>`)
          text.querySelector('button:not([data-reply],[data-share-note])').onclick=ev=>{
            ev.stopPropagation()
            const question=text.querySelector('input').value.trim()
            if(!question)return text.querySelector('input').focus()
            const label=choices[text.querySelector('select').selectedIndex].label
            saved.push({label,question,date:new Date().toISOString().slice(0,10)});links.set(who,saved);text.textContent=label+' · '+question+' / 누적 '+saved.length+'건'
          }
        }catch{text.textContent='근거 조회 실패 · 다시 열어 주세요.'}
      }
    }
  }
  function warn(message) {
    error = message;
    const m = $('#cnMsg');
    if (m) {
      m.hidden = false;
      m.textContent = message;
      m.scrollIntoView({ block: 'nearest' });
    }
  }
  function input(ev) {
    ev.stopPropagation();
    const t = ev.target;
    if (t.id === 'cnQuery') {
      query = t.value.trim();
      company = -1;
      read = null;
      if (scan) {
        scan = '';
        $('.cn-scanner')?.remove();
      }
      filter = 'all';
      $('#cnList').innerHTML = list();
      $('#cnProfile').hidden = !!query;
      $('#cnChoose').hidden = !query;
      root.querySelectorAll('.cn-filters .sel').forEach((b) => b.classList.remove('sel'));
    }
    if (t.id === 'tripRaw') {
      trips = t.value;
      checked = null;
      if (extracted) {
        pasted = '';
        $('#cnPaste').value = '';
      }
      $('#cnPreview').innerHTML = '';
    }
    if (t.id === 'cnPaste') {
      extracted = false;
      pasted = t.value;
      checked = null;
      $('#cnPreview').innerHTML = '';
    }
    if (t.dataset.extra !== undefined && draft) {
      draft.more[+t.dataset.extra][t.dataset.part] = t.value;
      draft.confirmed = false;
      $('#cnAck').checked = false;
    }
    if (t.dataset.field && draft) {
      if (t.dataset.field === 'day' && !draft.create && draft.memo && t.value !== draft.day) {
        draft.hint = '면담일이 바뀌었습니다. 상대 날짜가 있으면 기한을 다시 추출하거나 수정하세요.';
        toast(draft.hint);
      }
      draft[t.dataset.field] = t.dataset.field === 'company' ? Number(t.value) : t.value;
      if (!draft.create) {
        draft.confirmed = false;
        $('#cnAck').checked = false;
      }
    }
    if (t.id === 'cnAck' && draft) draft.confirmed = t.checked;
  }
  function change(ev) {
    ev.stopPropagation();
    const t = ev.target;
    if (t.id === 'cnUpload' || t.id === 'cnCam') {
      if (t.files[0]) recognize(t.files[0]);
      return;
    }
    if (t.id === 'cnStaff') {
      inbox = 'mine';
      staff = Number(t.value);
      chooseStaff(staff);
      ai = null;
      sub = 'summary';
    } else if (t.id === 'cnCompany') {
      selectCompany(+t.value);
    } else if (t.id === 'cnEvent') {
      event = +t.value;
      resetList();
      id = people.find((p) => p.attends.includes(event))?.id ?? 0;
      ai = null;
      sub = 'summary';
    } else return;
    draw();
  }
  function resetList() {
    query = '';
    filter = 'priority';
    company = -1;
    scan = '';
    read = null;
  }
  function selectCompany(i) {
    id = people.find((p) => p.company === i).id;
    ai = null;
  }
  async function recognize(file) {
    const stamp = epoch,
      mode = scan;
    busy = '기기에서 사진 확인 중';
    read = null;
    error = '';
    draw();
    try {
      const result = await readImage(file, mode, (t) => {
        if (active() && stamp === epoch && $('#cnRead')) $('#cnRead').textContent = t;
      });
      if (stamp !== epoch) return;
      read = result;
      query = '';
      filter = 'all';
      company = -1;
    } catch (ex) {
      if (stamp === epoch) error = ex.message;
    } finally {
      if (stamp === epoch) {
        busy = '';
        draw();
        if (read) $('#cnList').scrollIntoView({ block: 'start' });
      }
    }
  }
  function stopVoice() {
    if (voice) {
      const v = voice;
      voice = null;
      v.abort();
    }
  }
  function dictate() {
    if (voice) {
      voice.stop();
      return;
    }
    const Voice = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Voice) throw Error('이 브라우저는 음성 인식을 지원하지 않습니다. 입력 칸에서 키보드 받아쓰기를 사용하세요.');
    if (!confirm('합성 메모만 말하세요. 브라우저 음성 인식 서비스로 음성이 전송될 수 있습니다. 시작할까요?')) return;
    let v = new Voice();
    voice = v;
    v.lang = 'ko-KR';
    v.interimResults = false;
    v.onresult = (ev) => {
      if (voice === v && draft) {
        draft.memo = (draft.memo + ' ' + ev.results[0][0].transcript).trim().slice(0, 600);
        draft.confirmed = false;
        Object.assign(draft, arrange(draft.memo, draft.day));
      }
    };
    v.onerror = () => {
      if (v === voice) error = '마이크 권한과 연결을 확인하거나 입력 칸에서 키보드 받아쓰기를 사용하세요.';
    };
    v.onend = () => {
      if (v === voice) {
        voice = null;
        draw();
      }
    };
    try {
      v.start();
    } catch (ex) {
      voice = null;
      throw ex;
    }
  }
  function pack() {
    const cards = seed.people
      .filter((p) => p.attends.includes(event))
      .map((p) => {
        const n = news(p)[0],
          h = seed.meetings.filter((m) => m.person === p.id).sort((a, b) => b.day.localeCompare(a.day));
        return `<section><h2>${e(p.name)} · ${e(p.ko)}</h2><b>${e(org(p).en)} / ${e(p.title)}</b>
 <p>합성 원본 기준 부서 ${h.length}회, 본인 ${h.filter((m) => m.staff === staff).length}회</p>
 <p>${h.length ? e(h[0].day + ' · ' + h[0].note) : '부서 기록 없음'}</p><p>${e(n.date + ' ' + n.title)} [${e(n.source)}]</p><b>${e(n.en)}</b></section>`;
      })
      .join('');
    const page = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>오프라인 출장 명단</title><style>body{max-width:700px;margin:auto;padding:16px;background:#eff5f7;color:#14344b;font:16px/1.6 system-ui}section{border-top:3px solid #007069;padding:15px;background:white;margin:18px 0}h2{margin:0 0 5px;font-size:18px}</style><h1>${e(seed.events[event].city)} 행사 명단</h1>${e(seed.staff[staff])} · 2026년 12월 합성 원본 전용 · 사용자가 추가한 기록 제외. 브라우저 ‘페이지에서 찾기’로 검색하세요.${cards}</html>`;
    download(new Blob([page], { type: 'text/html;charset=utf-8' }), 'Connect-행사명단.html');
  }
  async function click(ev) {
    const b = ev.target.closest('[data-cn]');
    if (!b || busy) return;
    const a = b.dataset.cn,
      k = b.dataset.key,
      stamp = epoch;
    if (a === 'camera') {
      $('#cnCam').click();
      return;
    }
    let scroll = '';
    error = '';
    try {
      switch (a) {
        case 'add':
          draft.more.push({ task: '', due: '' });
          draft.confirmed = false;
          break;
        case 'remove':
          draft.more.splice(+k, 1);
          draft.confirmed = false;
          break;
        case 'inbox':
          inbox = k;
          break;
        case 'meeting': {
          const m = rows.find((r) => r.id === k);
          resetList();
          tab = 'people';
          id = m.person;
          sub = 'history';
          ai = market = null;
          scroll = '#cn-' + m.id;
          break;
        }
        case 'tripFilesRead': {
          const files = [...$('#tripFiles').files];
          if ((trips || pasted) && !confirm('입력 중인 내용을 선택한 파일들로 바꿀까요?')) return;
          busy = '문서 본문 추출 중';
          draw();
          const { tripDocuments } = await import('./trip-reader.js?v=p20');
          const { text, sources } = await tripDocuments(files, seed, headings);
          if (stamp !== epoch) return;
          tripSources = sources;
          trips = text;
          checked = null;
          pasted = '';
          break;
        }
        case 'tripExample':
          if ((trips || pasted) && !confirm('입력 중인 자료를 예시로 교체할까요?')) return;
          tripSources = [];
          trips = sampleRows
            .slice(1)
            .map((r) => r.map((v, i) => headings[i] + ' : ' + v).join('\n'))
            .join('\n\n');
          checked = null;
          pasted = '';
          break;
        case 'tripExtract':
          pasted = toText([headings, ...tripRows()]);
          checked = null;
          extracted = true;
          break;
        case 'sampleImport':
          trips = '';
          tripSources = [];
          extracted = false;
          pasted = toText(sampleRows);
          checked = null;
          break;
        case 'format':
          download(
            new Blob(['\uFEFF' + toText(sampleRows)], { type: 'text/tab-separated-values;charset=utf-8' }),
            '면담자료-양식.tsv',
          );
          break;
        case 'preview': {
          const batch = parsed();
          busy = '면담자와 기존 기록 대조 중';
          draw();
          const res = await call('preview', { rows: batch });
          if (stamp === epoch) checked = { ...res, rows: batch };
          break;
        }
        case 'import': {
          if (!checked || !confirm('검토한 가상 면담 기록을 이 세션에 등록할까요?')) return;
          busy = '기록 저장 중';
          draw();
          const updates = checked.preview.filter((r) => r.update);
          if (
            updates.length &&
            !confirm(
              '기존 약속의 기한을 변경합니다. 이전 기한은 이력에 남습니다.\n' + updates.map((r) => r.result).join('\n'),
            )
          )
            return;
          const result = await call('import', {
            rows: checked.rows,
            confirmed: true,
            acceptUpdates: updates.length > 0,
          });
          if (stamp !== epoch) return;
          apply(result);
          checked = null;
          pasted = '';
          trips = '';
          tripSources = [];
          extracted = false;
          tab = 'tasks';
          inbox = 'all';
          ai = null;
          toast('면담 기록을 등록했습니다.');
          break;
        }
        case 'reload':
          location.reload();
          return;
        case 'tab':
          if (draft && !confirm('저장하지 않은 내용을 닫을까요?')) return;
          stopVoice();
          draft = null;
          tab = k;
          if (k === 'tasks') inbox = 'mine';
          break;
        case 'filter':
          resetList();
          filter = k;
          break;
        case 'scan':
          resetList();
          scan = k;
          break;

        case 'sample': {
          const f = await fetch('assets/samples/connect-' + k + '.png');
          if (!f.ok) throw Error('명함을 읽을 수 없습니다.');
          if (stamp === epoch) await recognize(await f.blob());
          return;
        }
        case 'dismiss':
          resetList();
          break;
        case 'person':
          id = +k;
          tab = 'people';
          sub = 'summary';
          ai = null;
          market = null;
          scroll = '#cnProfile';
          if (read || query) resetList();
          break;
        case 'back':
          scroll = '.cn-directory';
          break;
        case 'peer':
          id = +k;
          ai = null;
          break;
        case 'colleague':
          staff = +k;
          chooseStaff(staff);
          ai = null;
          tab = 'people';
          sub = 'mine';
          scroll = '#cnProfile';
          break;
        case 'mapco':
          selectCompany(+k);
          break;
        case 'network':
          tab = 'map';
          break;
        case 'stat':
          sub = ['mine', 'history', 'history', 'tasks'][+k];
          scroll = '.cn-sub';
          break;
        case 'sub':
          if (k === 'person') {
            scroll = '.cn-directory';
            break;
          }
          sub = k;
          break;
        case 'ref':
          sub = history(person()).some((m) => m.id === k) ? 'history' : 'issues';
          scroll = '#cn-' + k;
          break;
        case 'firm':
          goCompany(k);
          return;
        case 'pack':
          pack();
          return;
        case 'new':
          {
            const raw =
              read?.text
                ?.split(/\r?\n/)
                .map((t) => t.trim())
                .filter(Boolean) || [];
            const name = raw.find((v) => /^[A-Z][a-z]+(?: [A-Z][a-z]+){1,3}$/.test(v)) || '';
            const c = seed.companies.findIndex((c) => raw.some((v) => norm(v) === norm(c.en)));
            const title = raw.find((v) => /analyst|president|manager|director|commercial|VP/i.test(v)) || '';
            draft = { create: true, name, title, company: Math.max(0, c) };
          }
          break;
        case 'record':
          scroll = '.cn-edit';
          draft = {
            day: event === 0 ? day() : seed.events[event].day,
            note: '',
            more: [],
            task: '',
            due: '',
            memo: '',
            kind: '직접 면담',
            confirmed: false,
          };
          break;
        case 'cancel':
          scroll = '#cnProfile';
          stopVoice();
          draft = null;
          break;
        case 'voice':
          dictate();
          break;
        case 'example':
          draft.memo =
            '공급 일정에 대해 논의했습니다. 다음 주 화요일까지 견적서를 받고 금요일까지 검토 의견을 전달하기로 했습니다.';
          draft.confirmed = false;
          break;
        case 'arrange':
          if (!draft.memo.trim()) throw Error('구술 내용을 먼저 입력하세요.');
          Object.assign(draft, arrange(draft.memo, draft.day), { confirmed: false });
          scroll = '.cn-divider';
          break;
        case 'market': {
          const job = await request(endpoint('research/status'), { id: latest().researchId });
          if (stamp !== epoch) return;
          if (job.state !== 'approved') throw Error('승인본을 확인하세요.');
          market = job;
          break;
        }
        case 'move':
        case 'cancelTask': {
          const old = actionRows(rows).find((t) => t.id === k);
          if (!old || old.closed) return;
          const due = a === 'move' ? prompt('변경 기한을 YYYY-MM-DD로 입력하세요.', old.due) : '';
          if (due === null) return;
          const reason = prompt(
            a === 'move' ? '기한 정정 사유를 입력하세요.' : '취소할 업무입니다. 취소 사유를 입력하세요.',
            '',
          );
          if (reason === null) return;
          if (reason.trim().length < 2) throw Error('사유는 두 글자 이상 입력하세요.');
          const changed = await call(a === 'move' ? 'move' : 'cancel', { id: k, due, reason });
          if (stamp === epoch) {
            apply(changed);
            ai = null;
            toast('이전 기록을 보존했습니다.');
          }
          break;
        }
        case 'save':
        case 'create':
        case 'toggle':
        case 'brief':
        case 'ai':
        case 'parse':
        case 'export': {
          const paid = a === 'ai' || a === 'parse';
          if (a === 'save' && !draft.confirmed) throw Error('저장 전 확인 상자를 선택하세요.');
          if (a === 'parse' && draft.memo.trim().length < 4) throw Error('면담 메모를 먼저 입력하세요.');
          if (
            paid &&
            !confirm(
              (health.models?.[a==='ai'?'brief':'parse']||health.reportModel)+' · '+(a === 'ai'
                ? '이 인물의 최근 면담 기록(추가한 내용 포함), 합성 기업 이슈와 담당자 번호'
                : '입력한 구술 메모') +
                '를 OpenAI에 전송하고 유료 API를 1회 호출합니다. 실제 개인정보·기밀이 없는 합성 자료임을 확인하고 동의하시겠습니까?',
            )
          )
            return;
          busy = paid ? 'AI가 전달받은 근거를 검토하고 있습니다.' : '처리 중입니다.';
          draw();
          const res = await call(
            a === 'ai' ? 'brief' : a === 'create' ? 'contact' : a,
            a === 'toggle'
              ? { id: k }
              : paid
                ? { consent: true, expectedModel:health.models?.[a==='ai'?'brief':'parse'],...(a === 'parse' ? { memo: draft.memo } : {}) }
                : a === 'save'
                  ? { ...draft, memo: undefined }
                  : a === 'create'
                    ? draft
                    : {},
            a === 'export',
          );
          if (stamp !== epoch) return;
          if (a === 'export') await previewFile(res, seed.events[event].city + '-출장보고서.hwpx');
          else if (a === 'ai') {
            ai = res;
            sub = 'summary';
            scroll = '.cn-body';
          } else if (a === 'parse') {
            const parsed = arrange(draft.memo, draft.day);
            Object.assign(draft, parsed, { note: res.summary, confirmed: false });
            if (res.task && parsed.task && !parsed.more.length && !parsed.hint) draft.task = res.task;
            scroll = '.cn-divider';
          } else {
            apply(res);
            draft = null;
            ai = null;
            if (a === 'create') {
              id = people.length - 1;
              resetList();
              filter = 'all';
              sub = 'summary';
              scroll = '#cnProfile';
            }
            if (a === 'save') {
              sub = 'history';
              scroll = '#cnProfile';
              toast('면담을 저장했습니다. 출장보고서에서 결과를 확인하세요.');
            }
            if (a === 'toggle') {
              toast('후속 업무 상태를 변경했습니다.');
            }
          }
          break;
        }
      }
    } catch (ex) {
      if (stamp === epoch) error = ex.message;
    } finally {
      if (stamp === epoch && active()) {
        busy = '';
        draw();
        if (error) warn(error);
        else if (scroll) {
          const target = $(scroll);
          target?.scrollIntoView({ block: 'start' });
          if (a === 'record' && target) {
            const title = target.querySelector('h2');
            title.tabIndex = -1;
            title.focus({ preventScroll: true });
          }
          if (a === 'ref') target?.classList.add('cn-lit');
        }
      }
    }
  }
  for (const action of ['online', 'offline'])
    window.addEventListener(action, () => {
      if (active() && seed) {
        draw();
        toast(navigator.onLine ? '연결되었습니다.' : '열어 둔 명단에서 조회만 가능합니다.');
      }
    });
  return {
    guide,
    mount,
    leave,
    clear,
    mine(i) {
      resetList();
      staff = i;
      chooseStaff(staff);
      tab = 'tasks';
      inbox = 'mine';
      draft = ai = market = null;
    },
    focus(personIndex, staffIndex, view = 'history', key = null) {
      targetRecord = key;
      resetList();
      id = personIndex;
      staff = staffIndex;
      chooseStaff(staff);
      tab = 'people';
      draft = ai = market = null;
      sub = view;
      focusProfile = true;
    },
    jump(view) {
      if (draft && !confirm('저장하지 않은 면담 기록을 닫을까요?')) return false;
      stopVoice();
      draft = null;
      resetList();
      tab = view === 'scan' ? 'people' : view;
      sub = 'summary';
      if (view === 'scan') scan = 'ocr';
      if (active()) {
        draw();
        window.scrollTo(0, 0);
      }
      return true;
    },
    openQueue() {
      draft = null;
      tab = 'tasks';
      inbox = 'all';
      resetList();
    },
  };
}
