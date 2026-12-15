'use strict';
(() => {
  const desk = $('desk'),
    modal = $('modal'),
    path = '/api/mvp/field';
  const esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const input = (label, id, value, type = 'text') =>
    `<label>${label}<input type="${type}" id="${id}" value="${esc(value)}"></label>`;
  const area = (label, id, value, rows = 3) =>
    `<label>${label}<textarea id="${id}" rows="${rows}">${esc(value)}</textarea></label>`;
  const options = (rows, key) =>
    rows
      .map(([id, label]) => `<option value="${esc(id)}" ${id === key ? 'selected' : ''}>${esc(label)}</option>`)
      .join('');
  const btn = (label, action, cls = '', disabled = false) =>
    `<button data-do="${esc(action)}" class="${cls}" ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;
  const link = (label, href, cls = '') => `<a class="button ${cls}" href="${esc(href)}">${esc(label)}</a>`;
  const dl = (label, kind, format, cls = '') =>
    link(label, path + '/download?' + new URLSearchParams({ kind, format, rev: db[kind].rev }), cls);
  const table = (heads, rows) =>
    `<div class="scroll"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => '<tr>' + row.map((cell) => '<td>' + cell + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`;
  const tag = (label, cls = '') => `<span class="tag ${cls}">${esc(label)}</span>`;
  const documentNames = ['구매계약 추진안', '입찰안내서', '수정 이력판', '핵심 요약본'];
  const statusNames = { draft: '작성 중', reviewed: '검토 완료', approved: '승인', withdrawn: '철회' };
  const number = (n) => Number(n).toLocaleString('ko-KR');
  const date = (s) => s?.slice(0, 10).replaceAll('-', '.');
  const title = (name, desc, actions = '') =>
    `<div class="pagehead row split"><div><h1>${name}</h1><p>${desc}</p></div><div class="row">${actions}</div></div>`;
  let db,
    world,
    current,
    dirty = false,
    saving = false,
    docTab = 0,
    timer,
    focusUnit = '',
    mapZoom = 1;
  const filter = { q: '', country: '', stage: '', topic: '', partner: 'P01', site: '', as_of: '2026-12-06' };
  const viewer = () => db.role === 'viewer';
  const changeNote = () => $('reason')?.value.trim() || '';
  const allowedPages = () => ({
    home: '업무 현황',
    ...(db.brief ? { supply: '공급망 지도' } : {}),
    ...(db.rfp ? { rfp: '입찰 문서' } : {}),
    ...(db.quarter ? { quarter: '분기 취합' } : {}),
  });
  function notice(message, error = false) {
    clearTimeout(timer);
    const n = $('notice');
    n.hidden = false;
    n.className = error ? 'error' : '';
    n.textContent = message;
    timer = setTimeout(() => (n.hidden = true), error ? 8500 : 3800);
  }
  function dialog(heading, body) {
    $('dialog-title').textContent = heading;
    $('dialog-content').innerHTML = body;
    if (!modal.open) modal.showModal();
  }
  $('close').onclick = () => modal.close();
  const discard = () => !dirty || confirm('아직 저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?');
  window.addEventListener('beforeunload', (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  desk.addEventListener('input', (e) => {
    if (e.target.closest('.editor')) dirty = true;
  });
  document.addEventListener('click', (e) => {
    const item = e.target.closest('[data-do]');
    if (!item) return;
    e.preventDefault();
    if (saving) return;
    const [cmd, ...args] = item.dataset.do.split(':');
    Promise.resolve()
      .then(() => actions[cmd](...args))
      .catch((e) => notice(e.message, true));
  });
  async function reload() {
    db = await api(path + '?as_of=' + filter.as_of);
    if (db.brief && !world) {
      world = await api('/earth.json');
      const last = sessionStorage.getItem('field-partner');
      if (db.directory.partners.some((p) => p.id === last)) filter.partner = last;
    }
  }
  async function save(kind, action, data, reason) {
    if (saving) return;
    saving = true;
    desk.inert = true;
    try {
      const body = { kind, action, data, reason, expected_revision: db[kind].rev, request_id: crypto.randomUUID() };
      await api(path, body);
      dirty = false;
      modal.close();
      await reload();
      render();
      if (kind === 'rfp') {
        if (innerWidth <= 1100 && (action === 'review' || action === 'approve'))
          desk.querySelector('aside')?.scrollIntoView({ block: 'start' });
        else window.scrollTo(0, 0);
      }
      if (kind === 'quarter' && ['replace', 'approve'].includes(action))
        desk.querySelector('.cols')?.scrollIntoView({ block: 'nearest' });
      const messages = {
        collect: '자료 대조 완료',
        review: '조항 검토 완료 · 최종 승인해 주세요',
        approve: '승인본을 내려받을 수 있습니다',
        replace: '정정본을 반영했습니다',
        withdraw: '승인을 철회했습니다',
      };
      notice((messages[action] || '저장했습니다') + ' · ' + db[kind].rev + '판');
    } finally {
      saving = false;
      desk.inert = false;
    }
  }
  function go(page) {
    if (!discard()) return;
    dirty = false;
    location.hash = page;
    if (current === page) render();
  }
  function render() {
    const pages = allowedPages();
    current = location.hash.slice(1).split('/').pop() || 'home';
    if (!Object.hasOwn(pages, current)) current = 'home';
    $('nav').innerHTML =
      Object.entries(pages)
        .map(([k, label]) => btn(label, 'go:' + k, k === current ? 'active' : ''))
        .join('') + link('기존 검토함', '/review/#mvp');
    $('env').innerHTML = `<i></i>합성 자료 · ${db.offline ? '이 브라우저에 저장' : esc(db.role_name)}`;
    if (current === 'home') home();
    else if (current === 'supply') supply();
    else if (current === 'quarter') quarter();
    else rfp();
    if (viewer())
      desk
        .querySelectorAll('.editor input,.editor textarea,.editor select,[data-write] button')
        .forEach((n) => (n.disabled = true));
  }
  window.addEventListener('hashchange', () => {
    if (!db) return;
    if (!discard()) {
      history.replaceState(null, '', '#' + current);
      return;
    }
    dirty = false;
    render();
    window.scrollTo(0, 0);
  });
  function flows() {
    const rows = [];
    if (db.brief) {
      const all = Object.values(db.brief.value),
        open = all.filter((b) => !b.done).sort((a, b) => a.due.localeCompare(b.due));
      const b = open[0],
        p = b && db.directory.partners.find((p) => p.id === b.partner);
      rows.push({
        page: 'supply',
        title: '해외 면담 준비',
        steps: ['회사 검색', '이슈 확인', '면담지 작성', '후속 확인'],
        level: b ? 3 : all.length ? 4 : 0,
        owner: b?.owner || '시장 담당',
        due: b?.due || '2026-12-08',
        next: b ? p.name + ' 회신 확인' : all.length ? '면담 기록 보기' : '거래처 이슈 찾기',
        action: b ? 'partner:' + b.partner : 'go:supply',
      });
    }
    if (db.rfp) {
      const { value: r, issues } = db.rfp;
      const stage = !r.lines.length ? 0 : r.findings.length ? 1 : issues.length ? 2 : r.status === 'approved' ? 4 : 3;
      rows.push({
        page: 'rfp',
        title: '입찰 문서 · RFP',
        steps: ['자료 취합', '조건 대조', '조항 검토', '승인·출력'],
        level: stage,
        owner: stage === 2 ? '계약 검토자' : '구매 담당',
        due: r.deadline,
        next: ['자료 불러오기', r.findings[0], issues[0], '최종 승인', '문서 4종 받기'][stage],
      });
    }
    if (db.quarter) {
      const { value: r, summary: s } = db.quarter;
      const n = Object.keys(r.pending).length,
        first = Object.keys(r.pending)[0] || s.missing[0] || '';
      const stage = !s.received ? 0 : n ? 1 : s.missing.length ? 0 : r.status === 'approved' ? 4 : 3;
      rows.push({
        page: 'quarter',
        title: '분기 현황 보고',
        steps: ['제출 확인', '오류 정정', '집계', '승인·출력'],
        level: stage,
        owner: '취합 담당',
        due: '2026-12-05',
        next: n
          ? first + ' 부서 정정 대기'
          : s.missing.length
            ? '미제출 ' + s.missing.join('·')
            : stage === 4
              ? '보고서 열기'
              : '집계 확인 및 승인',
        action: s.received && first ? 'unit:' + first : 'go:quarter',
      });
    }
    return rows;
  }
  function home() {
    if (db.brief) {
      filter.q = '';
      filter.country = filter.stage = filter.topic = '';
      filter.site = '';
    }
    const rows = flows().sort((a, b) => Number(a.level === 4) - Number(b.level === 4) || a.due.localeCompare(b.due));
    const count = rows.filter((r) => r.level === 4).length;
    desk.innerHTML =
      title('업무 현황', '2026년 12월 6일 기준', db.brief ? searchInput() : '') +
      `<div class="homegrid">${db.brief ? `<section class="panel mapbox"><div class="row split heading"><h2>세계 공급망</h2>${btn('지도 크게 보기', 'go:supply', 'bare')}</div>${mapBox()}<div id="mini"></div></section>` : ''}
 <section class="panel todo"><div class="row split heading"><h2>업무 바로가기</h2>${tag('진행 중 ' + (rows.length - count) + '건', 'blue')}</div>
 ${rows.map((r) => `<button class="task" data-do="${r.action || 'go:' + r.page}"><span>${tag(r.level === 4 ? '완료' : r.due < db.as_of ? '기한 경과' : r.steps[r.level], r.level === 4 ? 'ok' : r.due < db.as_of ? 'warn' : 'blue')}<small>${esc(r.title)}</small></span><strong>${esc(r.next)}</strong><small>${esc(r.owner)} · ${date(r.due)}까지</small></button>`).join('')}
 </section></div>
 <section class="panel flow"><div class="row split heading"><h2>업무별 진행 단계</h2><small>${db.quarter ? '자료 도착 ' + db.quarter.summary.received + '/4 · 검증 ' + db.quarter.summary.valid + '/4　' : ''}완료 ${count} / ${rows.length}개 업무</small></div>
 ${rows.map((r) => `<button class="track" data-do="${r.action || 'go:' + r.page}"><strong>${r.title}</strong><span class="stages">${r.steps.map((s, i) => `<span class="${i < r.level ? 'passed' : i === r.level ? 'now' : ''}">${i < r.level ? '✓ ' : ''}${s}</span>`).join('')}</span><small>${esc(r.owner)}</small></button>`).join('')}</section>
 <div class="row footer">${db.measurement ? btn('업무시간 기록', 'measure') + (db.measurement.rev ? dl('측정표', 'measurement', 'xlsx') : '') : ''}${db.brief && !viewer() ? link('보고서 3방식 비교', '/report-demo/') : ''}${db.rfp && !viewer() ? link('엑셀 3방식 비교', '/excel-demo/') : ''}${link('시장·구매·일정 검토 이력', '/review/#mvp')}</div>`;
    if (db.brief) {
      mapZoom = 1;
      bindSearch();
      mapRefresh();
    }
  }
  function searchInput() {
    return `<div class="lookup"><input type="search" id="find" aria-label="회사·시설 검색" value="${esc(filter.q)}" placeholder="회사명, 영문 약칭, 국가 또는 시설 검색"><div id="results" hidden></div></div>`;
  }
  function mapBox() {
    return `<div class="atlas"><canvas id="earth" aria-label="세계 공급망 지도. 아래 목록에서도 회사를 선택할 수 있습니다."></canvas><div class="zoom">${btn('＋', 'zoom:1')}${btn('−', 'zoom:-1')}${btn('전체', 'zoom:0')}</div><small id="legend"></small></div>`;
  }
  const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/\s/g, '');
  function matches() {
    const { partners, sites, issues } = db.directory;
    const q = norm(filter.q);
    return partners
      .flatMap((p) => {
        const related = sites.filter(
          (s) =>
            s.partners.includes(p.id) &&
            (!filter.country || filter.country === s.country) &&
            (!filter.stage || s.stage === filter.stage) &&
            (!filter.topic || issues.some((e) => e.site === s.id && e.category === filter.topic)),
        );
        const keys = [p.name, p.en, p.alias, p.country, p.region].map(norm);
        const match = keys.some((k) => k.includes(q));
        const found = related.filter((s) => match || norm(s.name).includes(q));
        return found.length
          ? [{ ...p, sites: found, score: keys.includes(q) ? 0 : keys.some((k) => k.startsWith(q)) ? 1 : 2 }]
          : [];
      })
      .sort((a, b) => a.score - b.score);
  }
  function bindSearch() {
    const f = $('find');
    f.oninput = () => {
      if (!discard()) {
        f.value = filter.q;
        return;
      }
      dirty = false;
      filter.q = f.value;
      filter.site = '';
      filter.partner = '';
      mapRefresh();
    };
    f.onkeydown = (e) => {
      if (e.key === 'Enter' && matches().length === 1) actions.partner(matches()[0].id);
    };
  }
  function supply() {
    const d = db.directory;
    const select = (key, label, values) =>
      `<select id="${key}" aria-label="${label}">${options([['', label], ...[...new Set(values)].map((v) => [v, v])], filter[key])}</select>`;
    desk.innerHTML =
      title('세계 공급망', '회사별 이슈와 원문을 확인하고 면담 질문을 준비하세요.', searchInput()) +
      `<div class="filters row">${btn('지도·목록 보기', 'jumpMap', 'mobilemap')}${select(
        'country',
        '전체 국가',
        d.sites.map((s) => s.country),
      )}${select(
        'stage',
        '전체 단계',
        d.sites.map((s) => s.stage),
      )}${select(
        'topic',
        '전체 이슈',
        d.issues.map((e) => e.category),
      )}<label class="inline">기준일<input type="date" id="asof" max="2026-12-06" value="${filter.as_of}"></label>${btn('초기화', 'reset', 'bare')}</div>
 <div class="supplygrid"><div class="panel mapbox">${mapBox()}<div class="row split heading"><h2 id="companyCount"></h2><small>자료 갱신 2026.12.06</small></div><div id="companies"></div></div><aside id="brief" class="panel"></aside></div>`;
    bindSearch();
    for (const key of ['country', 'stage', 'topic'])
      $(key).onchange = (e) => {
        if (!discard()) {
          e.target.value = filter[key];
          return;
        }
        dirty = false;
        filter[key] = e.target.value;
        filter.site = '';
        filter.partner = '';
        mapRefresh();
      };
    $('asof').onchange = async (e) => {
      const value = e.target.value;
      if (!value || value > '2026-12-06' || value < '2000-01-01') {
        e.target.value = filter.as_of;
        return;
      }
      if (!discard()) {
        e.target.value = filter.as_of;
        return;
      }
      filter.as_of = value;
      dirty = false;
      try {
        await reload();
        render();
      } catch (err) {
        notice(err.message, true);
      }
    };
    mapRefresh();
  }
  let observer;
  function mapRefresh() {
    const rows = matches();
    const selected = rows.find((p) => p.id === filter.partner) || (rows.length === 1 ? rows[0] : null);
    if (selected) {
      filter.partner = selected.id;
      sessionStorage.setItem('field-partner', selected.id);
    }
    const list =
      rows
        .map(
          (p) =>
            `<button class="company ${selected === p ? 'selected' : ''}" data-do="partner:${p.id}"><span><strong>${esc(p.name)}</strong> <small>${p.en}</small></span><small>${p.country} · ${p.sites.length}곳</small></button>`,
        )
        .join('') || '<p class="empty">검색 결과가 없습니다. 검색어나 필터를 바꿔주세요.</p>';
    if ($('companies')) {
      $('companyCount').textContent = '거래처 ' + rows.length + '개사';
      $('companies').innerHTML = list;
      brief(selected);
    } else {
      $('results').hidden = !filter.q;
      $('results').innerHTML = list;
      $('mini').innerHTML = selected
        ? `<button class="company" data-do="partner:${selected.id}"><span><strong>${selected.name}</strong> · ${selected.country}</span><b>이슈와 면담 질문 보기</b></button>`
        : '<p class="empty">지도에서 지점을 선택하거나 회사명을 입력하세요.</p>';
    }
    const sites = [...new Map(rows.flatMap((p) => p.sites.map((s) => [s.id, s]))).values()];
    $('legend').textContent =
      rows.length + '개사 · ' + sites.length + '개 시설' + (sites.some((s) => !s.point) ? ' (위치 미상 1)' : '');
    const canvas = $('earth');
    observer?.disconnect();
    observer = new ResizeObserver(() => drawMap(canvas, sites, selected));
    observer.observe(canvas);
  }
  function drawMap(canvas, sites, selected) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const c = canvas.getContext('2d');
    c.scale(ratio, ratio);
    const scale = Math.min(w / 364, h / 148) * mapZoom;
    const active = sites.find((s) => s.id === filter.site) || selected?.sites[0];
    const [cx, cy] = mapZoom > 1 ? active?.point || [0, 15] : [0, 15];
    const xy = ([x, y]) => [w / 2 + (x - cx) * scale, h / 2 - (y - cy) * scale];
    c.lineWidth = 0.65;
    c.strokeStyle = '#cddfe9';
    for (let i = -180; i <= 180; i += 30) {
      c.beginPath();
      c.moveTo(...xy([i, 90]));
      c.lineTo(...xy([i, -90]));
      c.stroke();
    }
    for (let j = -60; j <= 90; j += 30) {
      c.beginPath();
      c.moveTo(...xy([-180, j]));
      c.lineTo(...xy([180, j]));
      c.stroke();
    }
    c.fillStyle = '#b2c9d7';
    c.strokeStyle = '#f5fbff';
    c.lineWidth = 0.8;
    for (const ring of world.rings) {
      c.beginPath();
      for (const point of ring) c.lineTo(...xy(point));
      c.closePath();
      c.fill();
      c.stroke();
    }
    const marks = [];
    for (const site of sites.filter((s) => s.point)) {
      const [x, y] = xy(site.point);
      const on = filter.site ? filter.site === site.id : site.partners.includes(selected?.id);
      const ink = on ? '#f2682c' : '#125db9';
      marks.push({ x, y, site });
      for (const [r, color] of [
        [on ? 13 : 8, ink + '33'],
        [on ? 8 : 6, 'white'],
        [on ? 6 : 4.2, ink],
      ]) {
        c.beginPath();
        c.fillStyle = color;
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (active?.point) {
      const [x, y] = xy(active.point),
        label = selected?.name || active.country;
      c.font = 'bold 13px sans-serif';
      const width = c.measureText(label).width + 20,
        left = Math.max(3, Math.min(w - width - 3, x - width / 2)),
        top = y < 42 ? y + 12 : y - 37;
      c.fillStyle = '#102e51';
      c.beginPath();
      c.roundRect(left, top, width, 24, 5);
      c.fill();
      c.fillStyle = 'white';
      c.fillText(label, left + 10, top + 17);
    }
    const hit = (e) =>
      marks
        .filter((m) => Math.hypot(m.x - e.offsetX, m.y - e.offsetY) < 14)
        .sort((a, b) => Math.hypot(a.x - e.offsetX, a.y - e.offsetY) - Math.hypot(b.x - e.offsetX, b.y - e.offsetY))[0]
        ?.site;
    canvas.onmousemove = (e) => {
      const s = hit(e);
      canvas.title = s?.name || '';
      canvas.style.cursor = s ? 'pointer' : 'default';
    };
    canvas.onclick = (e) => {
      const s = hit(e);
      if (s) {
        const p =
          matches().find((p) => s.partners.includes(p.id) && p.id === filter.partner) ||
          matches().find((p) => s.partners.includes(p.id));
        if (p) actions.partner(p.id, s.id);
      }
    };
  }
  function brief(p) {
    const box = $('brief');
    if (!p) {
      box.innerHTML = '<div class="empty">회사를 선택하면 최신 이슈와 면담 질문이 열립니다.</div>';
      return;
    }
    const record = db.brief.value[p.id];
    const saved = record?.as_of <= filter.as_of ? record : null;
    const related = db.directory.issues.filter(
      (e) =>
        p.sites.some((s) => s.id === e.site) &&
        (!filter.site || filter.site === e.site) &&
        (!filter.topic || filter.topic === e.category),
    );
    const preferred = related.find((e) => e.sources.length);
    const reuse = saved?.as_of === filter.as_of && saved.issues.every((id) => related.some((e) => e.id === id));
    const marked = reuse ? saved.issues : [preferred?.id];
    const rows = [...related].sort((a, b) => Number(marked.includes(b.id)) - Number(marked.includes(a.id)));
    function issueRow(e) {
      const site = p.sites.find((s) => s.id === e.site);
      return `<section class="issue"><div class="row split"><label class="inline">
        <input type="checkbox" name="issue" aria-label="${esc(e.title)} 브리핑 포함" value="${e.id}" ${marked.includes(e.id) ? 'checked' : ''} ${!e.sources.length ? 'disabled' : ''}>
        ${tag(e.category, ['상충', '일정 정정', '공급 확인'].includes(e.category) ? 'warn' : 'ok')} ${esc(site.name.split(' ').pop())}</label><small>${date(e.date)}</small></div>
        <strong>${esc(e.title)}</strong><details><summary>${e.sources.length ? '원문 및 이력 보기' : '출처 누락 · 보류'}</summary>
        <p>${esc(e.detail)}</p><small>${esc(site.name)} · 사건 ${date(e.event)} · 입수 ${date(e.available)}<br>${esc(e.sources.join(' / '))}<br>${esc(e.prior)}</small></details></section>`;
    }
    box.innerHTML = `<div class="row split"><div><small>${p.country}　/　${p.region}</small><h2>${p.name}</h2><p>${p.en} · ${p.alias}</p></div>${tag(related.length + '건', 'blue')}</div>
      <div class="row sites">${btn('회사 전체', 'site', !filter.site ? 'chosen' : '')}${p.sites.map((s) => btn(s.name.split(' ').pop() + ' · ' + s.stage + (s.point ? '' : ' · 위치 미상'), 'site:' + s.id, s.id === filter.site ? 'chosen' : '')).join('')}</div>
      <div id="focusIssue"></div>
      <div class="row split"><h3>면담에 포함할 이슈</h3><small id="picked"></small></div>
      ${rows.slice(0, 3).map(issueRow).join('') || '<p class="empty">등록된 기사 없음</p>'}
      ${rows.length > 3 ? `<details><summary>다른 이슈 ${rows.length - 3}건에서 선택</summary>${rows.slice(3).map(issueRow).join('')}</details>` : ''}
      ${saved ? `<div class="info">최근 면담 · ${esc(saved.question)}<br>${esc(saved.owner)} · ${saved.due} · ${saved.done ? '확인 완료' : '후속 확인 대기'}</div>` : ''}
      ${
        preferred && !viewer()
          ? `<div class="editor" id="questions"><h3>면담 질문 편집</h3>
      ${saved ? link('저장한 근거로 시장 검토 열기', '/review/#mvp') + '<p>시장 기준일인 11월 30일까지 입수한 기사만 새 합성 사례에서 인용할 수 있습니다.</p>' : ''}
      ${area('한국어', 'question', reuse ? saved.question : preferred.ko, 2)}${area('영어', 'english', reuse ? saved.english : preferred.en, 2)}
      <p id="languageNote" hidden>한영 질문의 뜻이 일치하는지 확인하세요. 빈 번역란은 인쇄에서 제외됩니다.</p>
      ${area('답변과 내부 메모 · 인쇄에서 제외', 'memo', saved?.memo, 2)}
      <div class="two">${input('후속 담당', 'owner', saved?.owner || '시장 담당')}${input('확인 기한', 'due', saved?.due || '2026-12-08', 'date')}</div>
      <label class="inline"><input type="checkbox" id="done" ${reuse && saved.done ? 'checked' : ''}> 후속 확인 완료</label>
      <div class="row">${btn('면담 기록 저장', 'brief', 'primary')}${btn('한 장 브리핑', 'printBrief')}</div></div>`
          : ''
      }`;
    const recommended = () =>
      chosenIssues()
        .map((e) => e.ko)
        .join('\n');
    function focus() {
      const selected = chosenIssues(),
        first = selected[0];
      $('picked').textContent = selected.length + ' / 3건 선택';
      if (!first) {
        $('focusIssue').innerHTML = preferred ? '<p class="info">면담에 사용할 근거를 아래에서 선택하세요.</p>' : '';
        return;
      }
      const site = p.sites.find((s) => s.id === first.site);
      $('focusIssue').innerHTML = `<div class="issueFocus"><small>${esc(site.name)} · ${date(first.date)}</small>
        <h3>${esc(first.title)}</h3><p>${esc(first.unknown || first.detail)}</p>
        <div class="ask"><b>면담에서 물어볼 질문</b><strong>${esc($('question')?.value ?? first.ko)}</strong><span>${esc($('english')?.value ?? first.en)}</span></div>
        <small>${esc(first.sources.join(' / '))}</small>
        ${viewer() ? '' : `<div class="row">${btn('한 장 브리핑', 'printBrief', 'primary')}${btn('질문·답변 편집', 'focusQuestion')}</div>`}</div>`;
    }
    focus();
    if (!$('question')) return;
    let edited =
      $('question').value !== recommended() ||
      $('english').value !==
        chosenIssues()
          .map((e) => e.en)
          .join('\n');
    for (const id of ['question', 'english'])
      $(id).oninput = () => {
        if (
          id === 'question' &&
          $('english').value ===
            chosenIssues()
              .map((e) => e.en)
              .join('\n')
        )
          $('english').value = '';
        edited = true;
        $('languageNote').hidden = false;
        focus();
      };
    for (const check of box.querySelectorAll('[name=issue]'))
      check.onchange = () => {
        if (chosenIssues().length > 3) {
          check.checked = false;
          notice('최대 3건입니다. 기존 선택 하나를 먼저 해제하세요.', true);
          return;
        }
        if (edited && !confirm('선택한 이슈의 추천 질문으로 교체할까요?')) {
          check.checked = !check.checked;
          return;
        }
        $('question').value = recommended();
        $('english').value = chosenIssues()
          .map((e) => e.en)
          .join('\n');
        $('done').checked = false;
        edited = false;
        dirty = true;
        focus();
      };
  }
  function chosenIssues() {
    const ids = Array.from(document.querySelectorAll('[name=issue]:checked'), (n) => n.value);
    return db.directory.issues.filter((e) => ids.includes(e.id));
  }
  function historyBox(kind) {
    const list = db[kind].history;
    return list.length
      ? `<details class="history"><summary>변경 이력 · ${list.length}건</summary>${list.map((v) => `<div class="row split"><span>${v.rev}판 · ${esc(v.reason)}<br><small>${esc(v.actor)} · ${formatTime(v.at)}</small></span>${btn('열기', 'history:' + kind + ':' + v.rev, 'bare')}</div>`).join('')}</details>`
      : '';
  }
  function uploader(kind) {
    return `<label class="upload">여러 파일 불러오기<input type="file" data-kind="${kind}" accept=".xlsx,.tsv" multiple></label>`;
  }
  function paper(heading, lines) {
    const sections = [
      '연도별 구매 조건',
      '시장 근거',
      '검토 의견',
      '입찰 조건',
      '조항별 개정 전후',
      '제출 현황',
      '부서별 집계',
      '정정 내역',
    ];
    return `<article class="paper"><small>연료실　/　합성 자료</small><h2>${esc(heading)}</h2>${lines.map((l) => `<p class="${sections.includes(l) ? 'section-title' : ''}">${esc(l)}</p>`).join('')}</article>`;
  }
  function printSheet(heading, content) {
    dialog(heading, content + '<div class="row printButtons">' + btn('인쇄 / PDF 저장', 'print', 'primary') + '</div>');
  }
  function quarter() {
    const { value: v, summary: s, rev } = db.quarter;
    const stages = ['A', 'B', 'C', 'D'];
    const read = viewer();
    const items = stages.map((u) => {
      const entry = v.entries[u],
        pending = v.pending[u],
        errors = pending?.errors;
      const state = pending ? (errors.length ? '오류' : '교체 대기') : entry ? '확인 완료' : '미제출';
      const action =
        pending && !errors.length && !read ? btn('교체 확인', 'replace:' + u) : btn('상세 보기', 'detail:' + u, 'bare');
      return [
        `<strong>${u} 부서</strong>`,
        tag(state, entry && !pending ? 'ok' : 'warn'),
        pending
          ? `<strong>${esc(pending.name)}</strong>${entry ? `<small class="oldfile">반영 중 · ${esc(entry.name)}</small>` : ''}`
          : esc(entry?.name || '—'),
        entry ? number(entry.total) + '건' : '—',
        pending
          ? errors.length
            ? esc(errors[0])
            : `${number(entry.total)} → ${number(pending.total)}건<br><small>교체 후 전체 ${number(s.total - entry.total + pending.total)}건</small>`
          : entry
            ? '검증 완료'
            : '자료 요청 필요',
        action,
      ];
    });
    const sample = !read
      ? `<div class="row">${btn('예제 3개 취합', 'receive:A,B,C0', 'primary')}${btn('C 정정본과 D 추가', 'receive:C,D', '', !v.pending.C && !!v.entries.D)}${btn('B 정정본 제출', 'receive:B2', '', !v.entries.B)}</div>`
      : '';
    desk.innerHTML =
      title(
        '분기 자료 취합',
        '2026년 3분기 · 제출 기한 12월 5일',
        read ? '' : uploader('quarter') + dl('엑셀 양식', 'quarter', 'A'),
      ) +
      `<section class="panel submissions"><div class="row split heading"><h2>부서별 제출 현황</h2>${sample}</div>
 <div class="row stats">${[
   ['도착', s.received + ' / 4'],
   ['검증 완료', s.valid + ' / 4'],
   ['미제출', s.missing.join(', ') || '없음'],
   ['정정 대기', Object.keys(v.pending).length + '건'],
 ]
   .map(([k, val]) => `<div><small>${k}</small><strong>${val}</strong></div>`)
   .join('')}</div>
 <div class="guide">${
   !s.received
     ? '분기현황 양식을 부서별로 올리거나 예제 3개를 취합하세요.'
     : s.ready
       ? `검증 완료 · 전기 90건에서 ${number(s.total)}건으로 ${s.total - 90 > 0 ? '+' : ''}${s.total - 90}건 변동${v.status === 'approved' ? ' · 승인본을 내려받을 수 있습니다.' : ' · 보고서를 미리 보고 승인하세요.'}`
       : `${s.missing.length ? '미제출 ' + s.missing.join('·') + ' 부서의 자료를 요청하세요. ' : ''}${Object.entries(
           v.pending,
         )
           .map(([u, p]) =>
             p.errors.length
               ? u + ' 부서 오류를 수정해 그 파일만 다시 올리세요.'
               : u + ' 부서 정정 전후를 확인한 뒤 교체하세요.',
           )
           .join(' ')}`
 }</div>
 ${table(['제출처', '상태', '자료명', '반영 건수', '확인 사항', ''], items)}
 <div class="row split foot"><small>${v.duplicates.length ? '중복 제외 · ' + esc(v.duplicates.join(', ')) : 'XLSX·TSV 최대 20개 · 파일당 1MB · 제출처별 500행'}</small>${rev && !read ? dl('취합표와 오류 목록', 'quarter', 'xlsx') : ''}</div></section>
 <div class="cols"><section class="panel inset"><div class="row split"><h2>${s.ready ? (v.status === 'approved' ? '승인 합계' : '확정 대상') : '잠정 집계'}</h2>${tag('전기 90건')}</div><div class="total">${number(s.total)}건 <small>${s.ready ? '전기 대비 ' + (s.total >= 90 ? '+' : '') + (s.total - 90) + '건' : Object.keys(v.pending).some((u) => v.entries[u]) ? '기존 유효값 유지' : '미확인 자료 제외'}</small></div>
 ${stages.map((u) => `<button class="bar" data-do="detail:${u}"><span>${u} 부서</span><progress max="${Math.max(40, ...Object.values(v.entries).map((e) => e.total))}" value="${v.entries[u]?.total || 0}"></progress><b>${v.entries[u] ? number(v.entries[u].total) + '건' : '—'}</b></button>`).join('')}
 ${
   v.corrections?.length
     ? `<h3>정정 전후</h3>${table(
         ['부서', '기존', '정정', '증감'],
         v.corrections.map((c) => [
           esc(c.unit),
           number(c.before),
           number(c.after),
           (c.after > c.before ? '+' : '') + number(c.after - c.before),
         ]),
       )}`
     : ''
 }
 ${historyBox('quarter')}</section><section class="panel inset"><div class="row split"><h2>분기 현황 보고서</h2>${tag(statusNames[v.status], v.status === 'approved' ? 'ok' : 'blue')}</div>
 <p>${s.ready ? '모든 부서 자료를 확인했습니다. 집계와 검토 의견을 확인하세요.' : '미제출과 정정 대기 항목을 해소한 뒤 승인할 수 있습니다.'}</p>
 <div class="editor">${area('검토 의견', 'note', v.note || '제출 자료와 집계 내역을 대조했습니다.', 2)}</div>
 <div class="row" data-write>${read ? '' : btn('보고서 미리보기', 'previewQuarter') + (v.status === 'approved' ? dl('승인본 HWPX', 'quarter', 'hwpx', 'primary') + btn('철회', 'withdraw:quarter') : btn('보고서 승인', 'approveQuarter', 'primary', !s.ready))}</div></section></div>`;
    if (v.status === 'approved') $('note').readOnly = true;
    if (focusUnit) {
      detail(focusUnit);
      focusUnit = '';
    }
  }
  function detail(u) {
    const v = db.quarter.value;
    const entries = [v.entries[u], v.pending[u]].filter(Boolean);
    dialog(
      u + ' 부서 제출 자료',
      entries
        .map(
          (r) =>
            `<h3>${esc(r.name)}</h3><small>SHA-256 · ${esc(r.sha)}</small>${r.errors.map((e) => `<p class="danger">${esc(e)}</p>`).join('')}${table(
              ['행', '기간', '항목', '값', '기준일'],
              r.rows.map((line, i) => [i + 2, ...[line[1], line[3], line[4], line[6]].map(esc)]),
            )}`,
        )
        .join('') || '<p>아직 제출된 자료가 없습니다. 분기현황 양식을 확인하고 파일을 추가하세요.</p>',
    );
  }
  function quarterPaper(record, note = record.value.note) {
    const lines = record.report.slice();
    lines[lines.length - 1] = note || '작성 대기';
    return paper('2026년 3분기 업무 현황', lines);
  }
  function rfp() {
    const { value: v, references: refs, documents, issues, rev } = db.rfp;
    const read = viewer(),
      approved = v.status === 'approved' && !issues.length;
    const changes = Object.entries(v.clauses).filter(([, c]) => c.new !== c.old);
    const name = documentNames[docTab],
      lines = documents[name];
    desk.innerHTML =
      title(
        '입찰 문서 작성',
        '자료 취합 → 공통 조건 확인 → 변경 조항 검토 → 승인 및 문서 4종 출력',
        read ? '' : btn('예제 자료 3개 취합', 'rfpExample', 'primary') + uploader('rfp'),
      ) +
      `<div class="rfpgrid"><div><section class="panel inset"><div class="row split"><h2>자료함</h2>${tag(v.files.length + '개', 'blue')}</div>
 ${v.files.map((f) => `<details><summary>${esc(f.name)} · ${f.rows}행</summary><small>자료 해시 ${esc(f.hash)}</small></details>`).join('') || '<p>수급계획과 조건표를 함께 올리거나 예제 자료로 시작하세요.</p>'}
 ${read ? '' : `<div class="row templates">${dl('계획 양식', 'rfp', 'plan')}${dl('조건표 양식', 'rfp', 'sheet')}${dl('과거입찰 양식', 'rfp', 'past')}</div>`}
 ${
   v.history.length
     ? `<details><summary>과거 입찰 ${v.history.length}건 보기</summary>${table(
         ['사례', '검토 결과'],
         v.history.map((row) => row.map(esc)),
       )}</details>`
     : ''
 }
 ${
   v.lines.length
     ? table(
         ['연도', '계획 (tU)', '조건표'],
         v.lines.map((r, i) => [
           r.plan.year,
           number(r.plan.amount) + `<small class="oldfile">C${r.plan_row || i + 2}</small>`,
           `<span class="${r.issues.length ? 'danger' : ''}">${number(r.sheet.amount)} ${r.sheet.unit}</span><small class="oldfile">${v.files.some((f) => f.role === 'combined') ? 'H' : 'C'}${r.sheet_row || i + 2}</small>`,
         ]),
       )
     : ''
 }</section>
 <section class="panel inset editor"><h2>공통 조건</h2>${input('문서 제목', 'title', v.title)}${input('제안 마감일', 'deadline', v.deadline, 'date')}
 <label>시장 승인 문단<select id="reference">${options(
   refs.map((r) => [r.id, r.id === 'SYN-REF-003' ? '합성 예제 승인본' : r.id]),
   v.ref,
 )}</select></label><p class="info" id="quote"></p>
 ${area('추진안 검토 의견', 'notes', v.notes, 2)}
 ${input('변경 사유', 'reason', v.reason || '자료 및 변경 조건 검토')}
 ${read ? '' : btn('4종 문서에 반영', 'saveRfp:save', 'primary')}</section></div>
 <div><section class="panel"><div class="row split heading"><h2>문서 미리보기</h2>${tag(approved ? '승인 완료' : v.status === 'approved' ? '재검토' : statusNames[v.status], approved ? 'ok' : 'blue')}</div>
 <div class="tabs">${['추진안', 'RFP 안내서', '수정 이력', '요약본'].map((t, i) => btn(t, 'tab:' + i, docTab === i ? 'chosen' : '')).join('')}</div>
 <div id="paper">${v.lines.length ? paper(name, lines) : '<div class="paper"><h2>자료를 먼저 선택하세요</h2><p>수급계획과 조건표를 함께 올리면 연도별 물량을 확인할 수 있습니다. 과거 입찰 자료는 선택 사항입니다.</p><p>처음이라면 위의 ‘예제 자료 3개 취합’을 눌러 문서 네 종류를 확인하세요.</p></div>'}</div></section>
 <section class="panel inset editor" id="amendments"><div class="row split"><h2>조항별 변경 검토</h2>${tag(changes.length + '개 변경', 'warn')}</div>
 <p>변경된 조항을 열어 이전 문구와 대조하세요. 모든 변경 조항을 채택하고 검토 의견을 남기면 승인할 수 있습니다.</p>
 ${Object.entries(v.clauses)
   .sort((a, b) => Number(b[1].old !== b[1].new) - Number(a[1].old !== a[1].new))
   .map(
     ([k, c]) =>
       `<div class="clause"><details><summary>제${k}조 · ${esc(c.title)} ${c.new === c.old ? '' : tag(!c.old ? '추가' : !c.new ? '삭제' : '수정', 'warn')}</summary><p>이전　${esc(c.old || '없음')}</p>${area('개정 문구 · 비우면 삭제', 'c' + k, c.new, 2)}</details><select aria-label="제${k}조 판단" id="decision${k}" ${c.new === c.old ? 'hidden' : ''}>${options(
         ['검토 대기', '채택', '법무 확인', '반려'].map((v) => [v, v]),
         c.decision,
       )}</select></div>`,
   )
   .join('')}
 ${area('조항 검토 의견 · 합성 검토자 확인', 'legal', v.review_note || v.legal, 2)}
 <div class="row">${read ? '' : btn('변경안 저장', 'saveRfp:save') + btn('조항 검토 완료', 'saveRfp:review', 'primary', !v.lines.length || !!v.findings.length)}</div></section></div>
 <aside class="panel inset"><h2>승인 및 출력</h2>
 ${!read && v.lines.length && !v.findings.length && issues.length ? btn('변경 조항 확인하기', 'reviewClauses', 'primary') : ''}
 ${v.findings.length ? '<p>계획과 조건표의 원본을 확인하세요. 두 파일을 따로 올렸다면 조건표만 교체할 수 있습니다.</p>' : ''}${issues.map((e) => `<p class="warn note">${esc(e)}</p>`).join('') || '<p class="success">자료 대조와 조항 검토가 끝났습니다.</p>'}
 <p>${rev}판 · 합성 문서 4종과 조건 대조표</p><p id="impact" class="info" hidden></p>
 <div class="row">${read ? '' : approved ? dl('승인본 ZIP', 'rfp', 'zip', 'primary') + btn('승인 철회', 'withdraw:rfp') : btn('최종 승인', 'approveRfp', 'primary', !!issues.length || v.status !== 'reviewed')}</div>
 ${historyBox('rfp')}</aside></div>`;
    const quote = () =>
      ($('quote').textContent =
        refs.find((r) => r.id === $('reference').value)?.paragraph || '승인 문단을 선택하세요.');
    $('legal').oninput = updatePaper;
    $('reason').oninput = updatePaper;
    $('reference').onchange = () => {
      quote();
      updatePaper();
    };
    quote();
    for (const id of ['title', 'deadline', 'notes']) $(id).oninput = updatePaper;
    for (const [key, c] of Object.entries(v.clauses)) {
      $('decision' + key).onchange = updatePaper;
      $('c' + key).oninput = () => {
        const choice = $('decision' + key);
        choice.hidden = $('c' + key).value === c.old;
        choice.value = '검토 대기';
        updatePaper();
        $('impact').hidden = false;
        $('impact').textContent = '제' + key + '조 변경 · 안내서와 수정 이력에서 재확인이 필요합니다.';
      };
    }
    $('deadline').addEventListener('input', () => {
      $('decision3').value = '검토 대기';
      updatePaper();
    });
    desk.querySelectorAll('.editor').forEach((n) =>
      n.addEventListener('input', () => {
        desk
          .querySelectorAll('[data-do="approveRfp"],aside a,[data-do="withdraw:rfp"]')
          .forEach((a) => (a.hidden = true));
        $('impact').hidden = false;
        if (!$('impact').textContent) $('impact').textContent = '확인 결과를 저장한 뒤 조항 검토를 완료하세요.';
      }),
    );
  }
  function updatePaper() {
    const v = db.rfp.value;
    const name = documentNames[docTab],
      lines = db.rfp.documents[name];
    $('impact').hidden = false;
    $('impact').textContent =
      $('deadline').value !== v.deadline
        ? '마감일 변경 · 문서 4종과 제3조에 반영됩니다. 변경안을 저장하고 다시 검토하세요.'
        : '공통 조건을 검토하고 변경안을 저장하세요.';
    if (!v.lines.length) return;
    const changed = [...lines];
    changed[0] = $('title').value;
    changed[1] = changed[1].replace(v.deadline, $('deadline').value);
    const clauses = Object.entries(v.clauses).map(([key, c]) => ({
      ...c,
      key,
      new: $('c' + key).value.trim(),
      decision: $('decision' + key).value,
    }));
    const diffs = clauses.filter((c) => c.new !== c.old);
    if (docTab === 1) {
      changed.splice(
        changed.lastIndexOf('입찰 조건') + 1,
        Infinity,
        ...clauses
          .filter((c) => c.new)
          .map((c) => `제${c.key}조 ${c.title}  ${c.new}${c.key === '3' ? ' (' + $('deadline').value + ')' : ''}`),
      );
    }
    if (docTab === 2) {
      changed.splice(
        changed.lastIndexOf('조항별 개정 전후') + 1,
        Infinity,
        ...diffs.map((c) => `제${c.key}조 ${c.title} · ${c.decision}  |  ${c.old || '신규'} → ${c.new || '삭제'}`),
        '조항 검토 · ' + ($('legal').value || '확인 대기'),
        '변경 사유 · ' + changeNote(),
      );
    }
    if (docTab === 0 || docTab === 3) {
      const pos = changed.indexOf(v.ref + ' ' + v.paragraph);
      if (pos >= 0) changed[pos] = $('reference').value + ' ' + $('quote').textContent;
      if (docTab === 3) {
        const i = changed.findIndex((l) => l.startsWith('변경 조항 '));
        if (i >= 0) {
          changed[i] = '변경 조항 ' + diffs.length + '건';
          changed[i + 1] = '조항 검토 · ' + ($('legal').value || '확인 대기');
          changed[i + 2] = '변경 사유 · ' + changeNote();
        }
      }
      changed[changed.length - 1] = $('notes').value || '추가 의견 없음';
    }
    $('paper').innerHTML = paper(name, changed);
    $('impact').hidden = !dirty;
  }
  const actions = {
    jumpMap() {
      desk.querySelector('.supplygrid .mapbox').scrollIntoView({ block: 'start' });
    },
    reviewClauses() {
      const section = $('amendments');
      section.querySelectorAll('select:not([hidden])').forEach((s) => (s.previousElementSibling.open = true));
      section.scrollIntoView({ block: 'start' });
    },
    measure() {
      dialog(
        '업무시간과 재작업 기록',
        `<div class="two"><label>업무<select id="task">${['해외 면담', '입찰 문서', '분기 보고', '관리·인계'].map((t) => '<option>' + t + '</option>').join('')}</select></label><label>방식<select id="method"><option>MVP</option><option>기존 방식</option></select></label></div>
  <div class="two">${input('직접 작업(초)', 'seconds', '', 'number')}${input('대기(초)', 'wait', 0, 'number')}${input('발견 오류', 'errors', 0, 'number')}${input('재입력 횟수', 'reentry', 0, 'number')}</div>
  <label>결과<select id="outcome"><option>성공</option><option>보완</option><option>실패</option><option>미실행</option></select></label>
  ${area('사례와 관찰 내용', 'observation', '', 2)}${btn('측정 기록 저장', 'recordTime', 'primary')}<p id="measureError" class="danger"></p>`,
      );
    },
    async recordTime() {
      const data = { task: $('task').value, method: $('method').value, outcome: $('outcome').value };
      if (!$('seconds').value && data.outcome !== '미실행') {
        $('measureError').textContent = '실제 작업 시간을 입력하세요.';
        return;
      }
      for (const k of ['seconds', 'wait', 'errors', 'reentry']) data[k] = Number($(k).value);
      try {
        await save('measurement', 'save', data, $('observation').value || data.task + ' · ' + data.outcome);
      } catch (e) {
        $('measureError').textContent = e.message;
      }
    },
    go,
    detail,
    partner(id, site = '') {
      if (!discard()) return;
      dirty = false;
      filter.partner = id;
      filter.site = site;
      sessionStorage.setItem('field-partner', id);
      if (current !== 'supply') go('supply');
      else {
        mapRefresh();
        if (innerWidth < 850 || $('brief').getBoundingClientRect().top < 0)
          $('brief').scrollIntoView({ block: 'start' });
      }
    },
    site(id = '') {
      if (!discard()) return;
      dirty = false;
      filter.site = id;
      mapRefresh();
    },
    reset() {
      if (!discard()) return;
      dirty = false;
      Object.assign(filter, { q: '', country: '', stage: '', topic: '', partner: 'P01', site: '' });
      mapZoom = 1;
      supply();
    },
    zoom(d) {
      mapZoom = Number(d) ? Math.min(4, Math.max(1, mapZoom + Number(d) * 0.5)) : 1;
      observer?.disconnect();
      const local = matches();
      const p = local.find((p) => p.id === filter.partner);
      drawMap($('earth'), [...new Map(local.flatMap((p) => p.sites.map((s) => [s.id, s]))).values()], p);
    },
    unit(id) {
      focusUnit = id;
      go('quarter');
    },
    brief() {
      return save(
        'brief',
        'save',
        {
          partner: filter.partner,
          as_of: filter.as_of,
          issues: chosenIssues().map((e) => e.id),
          question: $('question').value,
          english: $('english').value,
          memo: $('memo').value,
          owner: $('owner').value,
          due: $('due').value,
          done: $('done').checked,
        },
        '면담 질문 및 후속 확인',
      );
    },
    print() {
      window.print();
    },
    printBrief() {
      const p = db.directory.partners.find((p) => p.id === filter.partner);
      const issues = chosenIssues();
      if (!issues.length) throw Error('면담지에 넣을 이슈를 선택하세요.');
      if (!$('question').value.trim()) throw Error('면담 질문을 입력하세요.');
      const sections = issues
        .map((e) => {
          const site = db.directory.sites.find((s) => s.id === e.site);
          return `<section><h3>${esc(site.name)} · ${esc(e.title)}</h3>
        <p>${esc(e.detail)}</p>${e.unknown ? `<p>확인할 사항　${esc(e.unknown)}</p>` : ''}
        <small>${e.date} · ${esc(e.sources.join(' / '))}</small></section>`;
        })
        .join('');
      printSheet(
        '면담 브리핑',
        `<article class="paper briefing"><small>합성 자료 · ${filter.as_of} 기준 · ${p.country}</small><h2>${p.en} · ${p.name}</h2>
      ${sections}<h3>면담 질문</h3><p>${esc($('question').value)}</p><p>${esc($('english').value)}</p></article>`,
      );
    },
    focusQuestion() {
      $('question').focus();
      $('questions').scrollIntoView({ block: 'center' });
    },
    receive(keys) {
      if (discard()) return save('quarter', 'receive', { examples: keys.split(',') }, '분기 예제 자료 취합');
    },
    replace(u) {
      if (discard()) return save('quarter', 'replace', { unit: u }, u + ' 부서 정정본 적용');
    },
    previewQuarter() {
      printSheet('분기 보고서', quarterPaper(db.quarter, $('note').value));
    },
    approveQuarter() {
      return save('quarter', 'approve', { note: $('note').value }, '분기 검토 및 승인');
    },
    rfpExample() {
      if (discard()) return save('rfp', 'collect', { example: true }, '계획·조건표·과거입찰 취합');
    },
    tab(i) {
      docTab = Number(i);
      desk.querySelectorAll('.tabs button').forEach((b, k) => b.classList.toggle('chosen', k === docTab));
      if (dirty) updatePaper();
      else if (db.rfp.value.lines.length) {
        const name = documentNames[docTab];
        $('paper').innerHTML = paper(name, db.rfp.documents[name]);
      }
      $('paper').scrollTop = 0;
    },
    saveRfp(action) {
      const edits = Object.fromEntries(Object.keys(db.rfp.value.clauses).map((k) => [k, $('c' + k).value]));
      const decisions = Object.fromEntries(Object.keys(edits).map((k) => [k, $('decision' + k).value]));
      return save(
        'rfp',
        action,
        {
          ref: $('reference').value,
          title: $('title').value,
          deadline: $('deadline').value,
          notes: $('notes').value,
          legal: $('legal').value,
          edits,
          decisions,
        },
        changeNote(),
      );
    },
    approveRfp() {
      if (dirty) throw Error('수정한 조건을 먼저 저장하세요.');
      return save('rfp', 'approve', {}, '검토된 문서 묶음 승인');
    },
    withdraw(kind) {
      if (!discard()) return;
      const note = prompt('승인 철회 사유를 입력하세요.');
      if (note?.trim()) return save(kind, 'withdraw', {}, note);
    },
    async history(kind, rev) {
      const old = await api(path + '?kind=' + kind + '&rev=' + rev);
      const v = old.value;
      dialog(
        '보관용 · ' + rev + '판',
        `<p>당시 상태 ${statusNames[v.status]} · 최신 ${db[kind].rev}판</p>` +
          (kind === 'quarter'
            ? quarterPaper(old)
            : Object.entries(old.documents)
                .map(([t, lines]) => paper(t, lines))
                .join('')),
      );
    },
  };
  desk.addEventListener('change', async (e) => {
    const file = e.target;
    if (file.type !== 'file' || !file.files.length) return;
    try {
      if (!discard()) return;
      const kind = file.dataset.kind;
      if (file.files.length > 20 || [...file.files].some((f) => f.size > 1048576))
        throw Error('파일당 최대 1MB, 20개까지 가능합니다.');
      const files = await Promise.all(
        [...file.files].map(
          (f) =>
            new Promise((res, rej) => {
              const reader = new FileReader();
              reader.onload = () => res({ name: f.name, content: reader.result.split(',')[1] });
              reader.onerror = () => rej(Error('파일을 읽을 수 없습니다.'));
              reader.readAsDataURL(f);
            }),
        ),
      );
      await save(kind, kind === 'rfp' ? 'collect' : 'receive', { files }, '지정 양식 ' + files.length + '개 취합');
    } catch (err) {
      notice(err.message, true);
    } finally {
      file.value = '';
    }
  });
  reload()
    .then(render)
    .catch((e) => {
      desk.textContent = e.message;
    });
})();
