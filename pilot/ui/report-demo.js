'use strict';
(() => {
  const labels = { python: 'Python 독립 처리', hainuri: '하이누리', terra: 'GPT-6.1 Terra' };
  const tags = { rules: '규칙 계산', mock: '모의 응답', replay: '실제 호출 기록', live: '이번 실제 호출' };
  const initial = () => ({ edits: {}, done: new Set(), elapsed: 0, since: null });
  let revision = 0;
  let persisted = '';
  const snapshot = () =>
    JSON.stringify(states.map((s) => ({ edits: s.edits, done: [...s.done], elapsed: Math.round(elapsed(s)) })));
  let data,
    section = 0,
    states = [initial(), initial(), initial()],
    running = false;
  const b = (text, fn, cls = '') => {
    const n = el('button', text, cls);
    n.type = 'button';
    n.onclick = fn;
    return n;
  };
  const timeText = (ms) =>
    ms < 1 ? ms.toFixed(3) + ' ms' : ms < 1000 ? ms.toFixed(1) + ' ms' : (ms / 1000).toFixed(1) + '초';
  const elapsed = (s) => s.elapsed + (s.since === null ? 0 : performance.now() - s.since);
  const clock = (s) => {
    if (s.since === null && !s.elapsed) return '미측정';
    const seconds = Math.floor(elapsed(s) / 1000);
    return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  };
  const edited = (i, j) => states[i].edits[j] ?? data.reports[i].sections[j].text;
  function notice(msg, err = false) {
    $('notice').textContent = msg;
    $('notice').hidden = !msg;
    $('notice').className = err ? 'error' : '';
  }
  function pause() {
    for (const s of states)
      if (s.since !== null) {
        s.elapsed = elapsed(s);
        s.since = null;
      }
  }
  function start(i) {
    pause();
    states[i].since = performance.now();
  }
  function tick() {
    document.querySelectorAll('[data-clock]').forEach((n) => {
      n.textContent = clock(states[Number(n.dataset.clock)]);
    });
  }
  function dialog(title, children, actions = []) {
    $('modal').classList.remove('wide');
    $('dtitle').textContent = title;
    $('dialog-body').replaceChildren(...children);
    $('dialog-actions').replaceChildren(...actions);
    if (!$('modal').open) $('modal').showModal();
    $('dialog-body').scrollTop = 0;
  }
  function close() {
    $('modal').close();
  }
  $('close').onclick = close;
  function diffCount(i) {
    return Object.keys(states[i].edits).length;
  }
  function price(part) {
    const outer = el('div', null, 'scroll'),
      t = el('table');
    const head = t.createTHead().insertRow();
    for (const h of ['US$/SWU', ...data.years]) head.append(el('th', h));
    const body = t.createTBody();
    for (const row of part.rows) {
      const tr = body.insertRow();
      tr.append(el('th', row.label));
      for (const v of row.values) tr.append(el('td', v));
    }
    outer.append(t);
    return outer;
  }
  function refs(part) {
    return part.refs.map((key) => {
      const box = el('div', null, 'evidence');
      box.append(el('strong', key), el('p', data.evidence[key]));
      return box;
    });
  }
  function saveFile(title, body, extension = 'md') {
    const link = el('a');
    link.download = title + '.' + extension;
    link.href = URL.createObjectURL(
      new Blob([body], { type: extension === 'html' ? 'text/html;charset=utf-8' : 'text/markdown;charset=utf-8' }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  }
  function markdown(i) {
    const r = data.reports[i],
      s = states[i];
    const text = [
      '# ' + labels[r.method] + ' · ' + tags[r.mode] + ' · 합성 검토본',
      '2020년 2분기 농축시장 · ' + data.case,
      '합성 입력 SHA-256 ' + data.source,
      '시연 기준 · 직접 작성 ' +
        r.sections.filter((p) => p.action === '작성').length +
        '개 절 · 검토 ' +
        r.sections.filter((p) => p.action === '검토').length +
        '개 절 · 완료 ' +
        s.done.size +
        '/6',
      '생성 ' + timeText(r.ms) + ' · ' + scope(r) + ' · 검토 타이머 ' + clock(s) + ' · 수정 ' + diffCount(i) + '개 절',
      r.run_id ? '실행 ' + r.run_id + ' · 구독 호출 ' + r.calls + '회 · ' + r.at : '모델 호출 없음',
    ];
    r.sections.forEach((part, j) => {
      text.push('## ' + (j + 1) + '. ' + part.title);
      if (part.rows)
        text.push(
          [
            '| 구분 (US$/SWU) | ' + data.years.join(' | ') + ' |',
            '|---|' + data.years.map(() => '---|').join(''),
            ...part.rows.map((row) => '| ' + row.label + ' | ' + row.values.join(' | ') + ' |'),
          ].join('\n'),
        );
      text.push(edited(i, j));
      if (j in s.edits) text.push('수정 전 · ' + part.text);
      text.push('담당자 ' + part.action + ' · ' + part.review + ' (' + (s.done.has(j) ? '완료' : '미완료') + ')');
      if (part.refs.length) text.push('근거 · ' + part.refs.join(', '));
    });
    return text.join('\n\n') + '\n';
  }
  function scope(r) {
    return {
      rules: '정리된 자료에서 규칙으로 생성',
      mock: '모의 문구 조립 시간 · 실제 하이누리 속도 미측정',
      replay: '5단계 생성 당시 시간 · 이번 호출 없음',
      live: '이번 5단계 보고서 생성 시간',
    }[r.mode];
  }
  function showFull(i) {
    const r = data.reports[i],
      parts = [];
    parts.push(el('p', tags[r.mode] + ' · ' + timeText(r.ms) + ' · ' + scope(r), 'caption'));
    if (r.run_id)
      parts.push(
        el(
          'p',
          r.run_id +
            ' · ' +
            formatTime(r.at) +
            ' · 모델 호출 ' +
            r.calls +
            '회 · 본문 수치 검사 ' +
            r.checked +
            '개 · 미확인 ' +
            r.unsupported +
            '개 · 잘못된 참조 ' +
            r.unknown_refs +
            '개',
          'caption',
        ),
      );
    r.sections.forEach((p, j) => {
      parts.push(el('h3', j + 1 + '. ' + p.title));
      if (p.rows) parts.push(price(p));
      parts.push(el('p', edited(i, j), 'copy'));
      if (p.refs.length) parts.push(el('small', '근거 · ' + p.refs.join(', ')));
      if (j in states[i].edits) parts.push(el('p', '수정 전 · ' + p.text, 'caption'));
      parts.push(el('p', (states[i].done.has(j) ? '완료' : '담당자 ' + p.action) + ' · ' + p.review, 'task'));
    });
    dialog(labels[r.method] + ' 전체 보고서', parts, [
      b('보고서 저장 ↓', () => saveFile('합성보고서-' + r.method, markdown(i)), 'solid'),
    ]);
  }
  function edit(i, j) {
    const s = states[i],
      part = data.reports[i].sections[j],
      area = el('textarea');
    area.maxLength = 4000;
    area.value = edited(i, j);
    area.rows = 7;
    area.setAttribute('aria-label', '수정할 본문');
    const error = el('p', null, 'error');
    error.role = 'alert';
    dialog(
      labels[data.reports[i].method] + ' · ' + part.title,
      [
        el('p', part.review, 'task'),
        el('h3', '처음 생성된 문장'),
        el('p', part.text, 'copy'),
        el('h3', '검토 후 본문'),
        area,
        el('small', '합성 문구만 입력하세요. 원본 수치표와 근거는 유지되며 수정문은 자동 검증되지 않습니다.'),
        error,
      ],
      [
        b('원문 불러오기', () => {
          area.value = part.text;
        }),
        b(
          '수정 반영',
          () => {
            const value = area.value.trim();
            if (!value) {
              error.textContent = '본문을 입력하세요.';
              return;
            }
            if (value === part.text) delete s.edits[j];
            else s.edits[j] = value;
            s.done.delete(j);
            close();
            draw();
          },
          'solid',
        ),
      ],
    );
    area.focus();
  }
  function whole() {
    const wrap = el('div', null, 'whole');
    const trio = () => el('div', null, 'trio');
    const heading = trio();
    data.reports.forEach((r, i) => {
      const info = el('div', null, r.method);
      const needed = r.sections.filter((part) => part.action === '작성').length;
      info.append(
        el('strong', labels[r.method] + ' · ' + tags[r.mode]),
        el('p', timeText(r.ms) + ' · ' + scope(r)),
        el('p', '직접 작성 ' + needed + '개 절 · 검토 ' + (6 - needed) + '개 절'),
        el(
          'small',
          '직접 검토 ' + clock(states[i]) + ' · 수정 ' + diffCount(i) + '개 절 · 완료 ' + states[i].done.size + '/6',
        ),
      );
      heading.append(info);
    });
    wrap.append(
      heading,
      el(
        'p',
        '직접 작성과 검토는 여섯 절에 적용한 시연용 분류입니다. 조립 시간과 5단계 생성 시간은 측정 범위가 다릅니다.',
        'caption',
      ),
    );
    data.reports[0].sections.forEach((p, j) => {
      const trioRow = trio();
      data.reports.forEach((r, i) => {
        const part = r.sections[j],
          cell = el('div', null, r.method);
        cell.append(el('strong', labels[r.method]));
        if (part.rows) cell.append(price(part));
        cell.append(el('p', edited(i, j), 'copy'));
        if (j in states[i].edits) cell.append(el('p', '수정 전 · ' + part.text, 'caption'));
        if (part.refs.length) cell.append(el('small', '근거 · ' + part.refs.join(', ')));
        cell.append(
          el('p', (states[i].done.has(j) ? '완료' : '담당자 ' + part.action) + ' · ' + part.review, 'review-note'),
        );
        trioRow.append(cell);
      });
      wrap.append(el('h3', j + 1 + '. ' + p.title), trioRow);
    });
    const r = data.reports[2];
    wrap.append(
      el('p', '합성 자료 ' + data.case + ' · ' + data.playbook + ' · ' + data.examples.join(', '), 'caption'),
      el('p', 'GPT-6.1 Terra · ' + r.run_id + ' · ' + r.at + ' · 구독 ' + r.calls + '회', 'caption'),
      el('p', '합성 입력 SHA-256 ' + data.source, 'caption'),
    );
    return wrap;
  }
  function saveHtml() {
    const doc = document.implementation.createHTMLDocument('합성 자료 · 연료실 보고서 3방식 비교');
    doc.documentElement.lang = 'ko';
    const meta = doc.createElement('meta');
    meta.setAttribute('charset', 'utf-8');
    doc.head.prepend(meta);
    const viewport = doc.createElement('meta');
    viewport.name = 'viewport';
    viewport.content = 'width=device-width,initial-scale=1';
    doc.head.append(viewport);
    const style = doc.createElement('style');
    style.textContent = `body{font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#162f49;line-height:1.65;word-break:keep-all;overflow-wrap:anywhere;max-width:1420px;width:94%;margin:24px auto}h1{font-size:26px}h3{padding:8px 14px;background:#eef3f8;margin:20px 0 0}p{margin:6px 0}.caption,small{color:#52667b;font-size:13px}.trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;break-inside:avoid}.trio>div{padding:12px 10px;min-width:0}.python strong{color:#047368}.hainuri strong{color:#2559a1}.terra strong{color:#684596}.trio:first-child>div{border-top:3px solid #24455d}.copy{white-space:pre-line}.review-note{background:#f4f7fa;padding:10px;font-size:14px}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:13px;white-space:nowrap;text-align:right}th,td{padding:5px;border-bottom:1px solid #e1e8ee}th:first-child{text-align:left}@media screen and (max-width:850px){.trio{grid-template-columns:1fr;gap:0}}@media print{@page{size:A4 landscape;margin:10mm}body{width:100%;font-size:10pt}h3{break-after:avoid}table{font-size:9pt}}`;
    doc.head.append(style);
    doc.body.append(el('h1', '2020년 2분기 농축시장 · 합성 보고서 비교'), whole());
    saveFile('합성보고서-3방식-전체비교', '<!doctype html>' + doc.documentElement.outerHTML, 'html');
  }
  function showAll() {
    dialog('전체 보고서 비교 · 합성 자료', [whole()], [b('HTML 비교표 저장 ↓', saveHtml, 'solid')]);
    $('modal').classList.add('wide');
  }
  function draw() {
    const nav = $('sections');
    nav.replaceChildren();
    data.reports[0].sections.forEach((part, j) => {
      const choice = b(part.title, () => {
        section = j;
        draw();
        $('sections').children[j].focus({ preventScroll: true });
      });
      choice.setAttribute('aria-pressed', String(j === section));
      nav.append(choice);
    });
    nav.append(b('전체 본문 비교', showAll, 'all-reports'));
    const cards = $('cards');
    cards.replaceChildren();
    data.reports.forEach((r, i) => {
      const s = states[i],
        part = r.sections[section],
        card = el('article', null, r.method);
      const head = el('div', null, 'card-title');
      head.append(el('h2', labels[r.method]), el('span', tags[r.mode], 'tag'));
      const duration = el('div', null, 'duration');
      duration.append(el('span', r.method === 'terra' ? '5단계 생성' : '문구 조립'), el('b', timeText(r.ms)));
      const write = r.sections.filter((p) => p.action === '작성').length;
      const top = el('div', null, 'metrics');
      top.append(head, duration, el('p', scope(r), 'caption'));
      const counts = el('div', null, 'counts');
      counts.append(
        el('strong', '직접 작성 ' + write + '개 절'),
        el('span', '검토 ' + (r.sections.length - write) + '개 절'),
        el('span', '완료 ' + s.done.size + '/6'),
      );
      top.append(counts);
      const strip = el('div', null, 'strip');
      r.sections.forEach((p, k) => {
        const key = b(
          '',
          () => {
            section = k;
            draw();
          },
          (s.done.has(k) ? 'done' : p.action === '작성' ? 'write' : 'review') + (section === k ? ' here' : ''),
        );
        key.title = p.title + ' · ' + (s.done.has(k) ? '완료' : p.action);
        key.setAttribute('aria-label', key.title);
        strip.append(key);
      });
      top.append(strip);
      const body = el('div', null, 'excerpt');
      const sub = el('div', null, 'sub');
      sub.append(el('h3', part.title + (section in s.edits ? ' · 수정됨' : '')));
      if (part.refs.length)
        sub.append(b('근거 ' + part.refs.length + '건', () => dialog(part.title + ' · 합성 근거', refs(part)), 'link'));
      body.append(sub);
      if (part.rows) body.append(price(part));
      body.append(el('p', edited(i, section), 'copy'));
      const todo = el('div', null, 'todo');
      todo.append(
        el('strong', s.done.has(section) ? '검토 완료' : part.action === '작성' ? '직접 작성할 부분' : '확인할 부분'),
        el('p', part.review),
      );
      const bar = el('div', null, 'controls');
      bar.append(
        ...(part.action === '작성' && !(section in s.edits) ? [] : [b('본문 수정', () => edit(i, section))]),
        b(
          s.done.has(section)
            ? '완료 취소'
            : part.action === '작성' && !(section in s.edits)
              ? '작성하기'
              : '검토 완료',
          () => {
            if (part.action === '작성' && !(section in s.edits)) return edit(i, section);
            if (s.done.has(section)) s.done.delete(section);
            else s.done.add(section);
            if (s.done.size === 6 && s.since !== null) pause();
            draw();
          },
          'confirm',
        ),
      );
      const tracker = el('div', null, 'tracker'),
        watch = el('strong', clock(s));
      watch.dataset.clock = i;
      tracker.append(
        el('span', '직접 검토'),
        watch,
        b(s.since === null ? (s.elapsed ? '계속' : '시작') : '일시정지', () => {
          if (s.since === null) start(i);
          else pause();
          draw();
        }),
        el('span', '수정 ' + diffCount(i) + '개 절'),
      );
      const foot = el('div', null, 'card-foot');
      foot.append(
        b('전체 보고서', () => showFull(i), 'link'),
        b('저장 ↓', () => saveFile('합성보고서-' + r.method, markdown(i)), 'link'),
      );
      card.append(top, body, todo, bar, tracker, foot);
      cards.append(card);
    });
  }
  function how() {
    const table = el('table');
    const row = table.createTHead().insertRow();
    ['시연 기준', ...data.reports.map((r) => labels[r.method])].forEach((label) => row.append(el('th', label)));
    const body = table.createTBody();
    data.reports[0].sections.forEach((part, j) => {
      const tr = body.insertRow();
      tr.append(el('th', part.title));
      data.reports.forEach((r, i) => {
        tr.append(el('td', states[i].done.has(j) ? '완료' : r.sections[j].action));
      });
    });
    const outer = el('div', null, 'scroll');
    outer.append(table);
    dialog('검토 항목 한눈에 보기', [
      outer,
      el('h3', '자동 생성 시간'),
      el(
        'p',
        'Python과 하이누리는 공통 자료를 읽은 뒤 규칙 보고서와 모의 문구를 각각 조립하는 시간을 서버에서 측정합니다. 하이누리의 실제 추론 시간은 알 수 없습니다.',
      ),
      el(
        'p',
        'Terra는 자료 수집부터 조립·자체 점검까지 5단계 시간입니다. 시연용 저장소 준비와 파일 다운로드는 제외합니다. 측정 범위가 달라 속도 순위나 업무 절감률을 계산하지 않습니다.',
      ),
      el('h3', '담당자 업무'),
      el(
        'p',
        '여섯 절을 기준으로 초안에 빠진 내용이 있어 작성이 필요한 절과, 초안이 있어 우선 검토할 절을 나눴습니다. 시연용 점검 기준이며 실제 오류 개수나 직원 평가 결과가 아닙니다.',
      ),
      el(
        'p',
        '직접 검토 시간은 시작을 눌러 재세요. 한 번에 한 열만 측정됩니다. 다른 열의 타이머를 시작하거나 탭을 숨기면 자동 일시정지됩니다. 수정 수는 처음 문장과 달라진 절의 개수입니다.',
      ),
    ]);
  }
  function inputInfo() {
    const parts = [
      el('p', '모든 열은 같은 합성 자료를 사용합니다. 정보지와 원문은 예제이며 실제 시황이 아닙니다.'),
      el('p', '자료 지문 · ' + data.source, 'caption'),
      el('h3', '합성 정보지 2건 · SRC-911 / SRC-912'),
      ...refs({ refs: ['SRC-911-b1', 'SRC-911-b2', 'SRC-911-b3', 'SRC-911-b4', 'P4', 'P5', 'P2', 'B1'] }),
      el('h3', '형식과 판단 기준'),
      el('p', '작성 지침서 ' + data.playbook + ' · 이전 보고서 ' + data.examples.join(', ')),
      el(
        'p',
        '중간 가격과 과거 두 건의 연차별 비율로 기준선을 계산했습니다. Python은 표와 원문 확인에, 하이누리는 모의 문구 작성에, Terra는 5단계 보고서 작성에 활용합니다.',
      ),
    ];
    dialog('세 방식의 공통 입력', parts);
  }
  async function live() {
    if (running) return;
    const button = $('live');
    button.disabled = true;
    try {
      const preview = await api('/api/report-demo/preview', { source: data.source });
      const raw = el('details');
      raw.append(el('summary', '전송할 합성 자료 전체 보기'), el('pre', preview.materials.join('\n\n')));
      dialog(
        'GPT-6.1 Terra로 다시 작성',
        [
          el(
            'p',
            '고정된 합성 정보지 2건에서 추출한 표·문단, 작성 지침서, 과거 합성 보고서 2건으로 5단계를 다시 실행합니다. 직접 입력한 수정문과 업무 기록은 전송하지 않습니다.',
          ),
          el(
            'p',
            '이 PC의 ChatGPT 구독 한도를 사용합니다. 보통 3회, 수치 보완이 필요하면 최대 4회 호출합니다. 확인은 3분간 한 번만 유효합니다.',
            'task',
          ),
          el('p', '성공하면 Terra 열의 검토 시간과 수정 표시가 초기화됩니다. 다른 두 열은 유지됩니다.'),
          raw,
        ],
        [b('취소', close), b('확인 후 구독으로 작성', () => run(preview.confirmation), 'solid')],
      );
    } catch (e) {
      notice(e.message, true);
    } finally {
      button.disabled = false;
    }
  }
  async function run(confirmation) {
    if (running) return;
    close();
    pause();
    draw();
    running = true;
    $('live').disabled = true;
    $('cards').inert = true;
    $('sections').inert = true;
    const started = performance.now();
    const update = () =>
      notice(
        'Terra 보고서 작성 중 · ' +
          Math.floor((performance.now() - started) / 1000) +
          '초 경과 · 아래는 이전 결과입니다.',
      );
    update();
    const interval = setInterval(update, 1000);
    try {
      const report = await api('/api/report-demo/run', { source: data.source, confirmation });
      if (report.source !== data.source || report.mode !== 'live') throw Error('동일 자료 확인 실패');
      data.reports[2] = report;
      states[2] = initial();
      draw();
      notice(
        '이번 실행 완료 · ' +
          timeText(report.ms) +
          ' · 구독 ' +
          report.calls +
          '회 · 본문 수치 ' +
          report.checked +
          '개 검사 / 미확인 ' +
          report.unsupported +
          '개 · 참조 오류 ' +
          report.unknown_refs +
          '개',
      );
    } catch (e) {
      notice(e.message + ' 이전 비교 결과를 유지했습니다.', true);
    } finally {
      clearInterval(interval);
      running = false;
      $('live').disabled = false;
      $('cards').inert = false;
      $('sections').inert = false;
    }
  }
  async function init() {
    try {
      data = await api('/api/report-demo');
      const endpoint = '/api/mvp/field?kind=reports';
      const stored = await api(endpoint);
      revision = stored.rev;
      if (revision && stored.value.source === data.source) {
        stored.value.states.forEach((s, i) => {
          if (i !== 2 || stored.value.run === data.reports[2].run_id)
            states[i] = { ...s, done: new Set(s.done), since: null };
        });
        notice('저장한 검토 기록 ' + revision + '판을 열었습니다.');
      }
      persisted = snapshot();
      $('persist').onclick = async () => {
        const reason = prompt('수정 또는 검토 사유를 입력하세요.', '검토 결과 저장');
        if (!reason?.trim()) return;
        pause();
        draw();
        const frozen = snapshot();
        $('persist').disabled = true;
        try {
          const result = await api('/api/mvp/field', {
            kind: 'reports',
            action: 'save',
            request_id: crypto.randomUUID(),
            reason,
            expected_revision: revision,
            data: { states: JSON.parse(frozen), source: data.source, run: data.reports[2].run_id || '' },
          });
          revision = result.rev;
          persisted = frozen;
          notice('검토 기록 ' + revision + '판을 저장했습니다.');
        } catch (e) {
          notice(e.message, true);
        } finally {
          $('persist').disabled = false;
        }
      };
      $('history').onclick = async () => {
        try {
          const list = (await api(endpoint)).history;
          dialog(
            '저장 이력',
            list.length
              ? list.map((entry) =>
                  b(entry.rev + '판 · ' + entry.reason + ' · ' + formatTime(entry.at), async () => {
                    const { value } = await api(endpoint + '&rev=' + entry.rev);
                    const lines = value.states.flatMap((s, i) => [
                      el(
                        'h3',
                        labels[data.reports[i].method] +
                          ' · ' +
                          s.done.length +
                          '/6 · ' +
                          Math.round(s.elapsed / 1000) +
                          '초',
                      ),
                      ...Object.entries(s.edits).flatMap(([j, copy]) => [
                        el('strong', data.reports[i].sections[j].title),
                        el('p', copy),
                      ]),
                    ]);
                    dialog(entry.rev + '판 · ' + entry.reason, lines, []);
                  }),
                )
              : [el('p', '저장한 검토 기록이 없습니다.')],
            [],
          );
        } catch (e) {
          notice(e.message, true);
        }
      };
      if (!data.reports.every((r) => r.source === data.source)) throw Error('입력 자료가 다릅니다.');
      $('reference').textContent = '합성 정보지 2건 · 이전 보고서 2건 · 지침서 1건';
      $('inputs').onclick = inputInfo;
      $('export').title = '세 보고서와 검토 내역을 Markdown으로 저장';
      $('how').onclick = $('matrix').onclick = how;
      $('export').onclick = () =>
        saveFile('보고서-3방식-비교', data.reports.map((_, i) => markdown(i)).join('\n\n---\n\n'));
      $('live').onclick = live;
      $('live').hidden = data.status !== 'ChatGPT 인증됨';
      if (['ChatGPT 로그인 필요', '로그인 진행 중'].includes(data.status)) {
        $('session').append(
          subscriptionAccess(
            data.status,
            (status) => {
              $('live').hidden = status !== 'ChatGPT 인증됨';
            },
            '/api/llm/terra/',
          ),
        );
      } else $('session').textContent = data.status;
      $('content').hidden = false;
      $('loading').hidden = true;
      draw();
      setInterval(tick, 500);
    } catch (e) {
      $('loading').hidden = false;
      $('loading').textContent = e.message;
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && data) {
      pause();
      tick();
      draw();
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (running || (persisted && persisted !== snapshot())) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  init();
})();
