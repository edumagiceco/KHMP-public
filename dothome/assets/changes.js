// Compare administrative records only. This does not model plant operation.
const groups = [
  {
    id: 'handover',
    name: '3조 · 인수 일정',
    heading: '인수일 변경과 보고 기준일',
    label: '인수 예정일',
    values: ['2026-12-20', '2027-01-04', '2026-12-31'],
    fields: ['기존 일정', '변경 통보', '보고 기준일'],
    src: '합성 일정 통보 A-17',
    ask: '어느 분기 자료에 잠정 반영할지 인수 담당자와 확인하세요.',
  },
  {
    id: 'balance',
    name: '4조 · 수급 대조',
    heading: '계약 변경과 장부 잔액',
    label: '입고 예정 수량',
    values: ['40', '100', '75', '130'],
    fields: ['기초 장부 수량', '기존 계약', '변경 계약', '예정 소요'],
    src: '합성 계약대장 B-04',
    ask: '계약 변경 이력과 소요 자료의 기준 기간 및 단위를 대조하세요.',
  },
  {
    id: 'period',
    name: '5조 · 주기계획',
    heading: '주기계획 문서의 일정 정정',
    label: '문서상 기간',
    values: ['2026-12-01', '2026-12-18', '2026-12-02', '2026-12-21'],
    fields: ['기존 시작일', '기존 종료일', '정정 시작일', '정정 종료일'],
    src: '합성 주기계획표 C-12',
    ask: '원본 표와 그래프의 시작일·종료일, 개정번호를 대조하세요.',
  },
];
const date = (n) =>
  /^\d{4}-\d\d-\d\d$/.test(n) && Number.isFinite(Date.parse(n)) && new Date(n).toISOString().startsWith(n);
const days = (x, y) => (Date.parse(y) - Date.parse(x)) / 86400000;
const signed = (x) => (x > 0 ? '+' : '') + x;
export function compareChange(idx, values) {
  const [a, b, c, d] = values;
  if (idx === 1) {
    if (!values.every((v) => /^(0|[1-9]\d{0,5})$/.test(v))) return null;
    const old = +a + +b - d,
      now = +a + +c - d;
    return {
      before: old + '개',
      after: now + '개',
      delta: signed(now - old) + '개',
      detail: '기초 + 계약 − 소요 · 동일 기간, 동일 단위 가정',
      reason: now < 0 ? '부족 표시 · 소요와 계약 원문 확인' : '장부상 음수 없음 · 실제 입고 여부 확인',
      flag: now < 0,
    };
  }
  if (!values.every(date)) return null;
  if (idx === 0) {
    const crossed = a <= c !== b <= c;
    return {
      before: a,
      after: b,
      delta: signed(days(a, b)) + '일',
      detail: '보고 기준일 ' + c + ' 포함',
      flag: crossed,
      reason: crossed ? '기준일 경계 이동 · 집계 대상 재확인' : '기준일 전후 구분 유지',
    };
  }
  const old = days(a, b) + 1,
    now = days(c, d) + 1;
  if (old < 1 || now < 1) return null;
  return {
    before: old + '일',
    after: now + '일',
    delta: signed(now - old) + '일',
    detail: '시작 ' + signed(days(a, c)) + '일 / 종료 ' + signed(days(b, d)) + '일 · 양 끝 날짜 포함',
    flag: a !== c || b !== d,
    reason: a !== c || b !== d ? '일정 변경 · 그래프와 원장 재대조' : '기존 일정과 동일',
  };
}
export function changeSign(m) {
  return JSON.stringify([
    m.values,
    m.source,
    m.opinion,
    m.book ?? null,
    m.exception || '',
    m.link || null,
    m.graph || null,
    m.register || null,
  ]);
}
export function outdated(s, m, i, fresh, qOK) {
  if (i === 1 && s.buy.length) return !fresh() || m.link !== s.buy.at(-1).id;
  if (i === 0 && s.quarter.length) return !qOK() || m.link !== s.quarter.at(-1).id;
  return false;
}
export function changesDesk(host, { s, esc, edit, review, save, log, hw, toast, fresh, qOK }) {
  let idx = s.changeTab || 0;
  const $ = (q) => host.querySelector(q);
  s.desks ??= {};
  const load = () =>
    (s.desks[idx] ??= { values: [...groups[idx].values], source: groups[idx].src, opinion: '', records: [] });
  const registers = [
    ['분기 보고대장 D-03', '인수 반영 분기', '2026Q4'],
    ['재고 요약대장 D-04', '보고 잔액 (개)', '10'],
    ['그래프 주석 D-05', '표시 종료일', '2026-12-18'],
  ];
  const sign = changeSign;
  const ledger = { period: '2026Q4', code: 'B-04' };
  const graph = (m) => m.graph || { start: groups[2].values[0], revision: 'R1', docRevision: 'R2' };
  function cross(m, r) {
    const [doc, label, v] = registers[idx],
      current = m.book ?? v;
    if (!r) return null;
    const target =
      idx === 0
        ? m.values[1].slice(0, 4) + 'Q' + Math.ceil(+m.values[1].slice(5, 7) / 3)
        : idx === 1
          ? r.after.slice(0, -1)
          : m.values[3];
    const valid = [/^20\d\dQ[1-4]$/.test(current), /^-?(?:0|[1-9]\d{0,6})$/.test(current), date(current)][idx];
    if (idx === 2) {
      const g = graph(m),
        bars = [
          ['시작일', g.start, m.values[2]],
          ['종료일', current, target],
          ['개정번호', g.revision, g.docRevision],
        ];
      const good =
        valid &&
        date(g.start) &&
        g.start <= current &&
        [g.revision, g.docRevision].every((v) => /^[a-zA-Z0-9-]{1,16}$/.test(v));
      return {
        target,
        valid: good,
        gap: !good || bars.some(([, x, y]) => x !== y),
        text:
          doc +
          ' · ' +
          (!good ? '형식 오류 · ' : '') +
          bars.map(([k, x, y]) => k + ' ' + x + ' → ' + y + (x === y ? ' 일치' : ' 불일치')).join(' / '),
      };
    }
    return {
      target,
      gap: current !== target,
      valid,
      text:
        doc +
        ' · ' +
        label +
        ' ' +
        current +
        ' / 변경 기준 ' +
        target +
        ' · ' +
        (!valid ? '형식 오류' : current === target ? '일치' : '불일치 · 전사 및 정정 여부 확인'),
    };
  }
  const mismatch = (m, r) => !r || cross(m, r).gap;
  function explain(r) {
    if (!r) return '비교할 값을 먼저 확인하세요.';
    const after = parseInt(r.after),
      amount = parseInt(r.delta);
    if (idx === 1)
      return (
        (after < 0
          ? '장부상 ' + -after + '개 부족 예상'
          : after === 0
            ? '예정 소요와 장부 수량이 같습니다'
            : '장부상 ' + after + '개 잔여 예상') +
        ' · 기존 대비 ' +
        (amount === 0 ? '변동 없음' : Math.abs(amount) + '개 ' + (amount > 0 ? '증가' : '감소'))
      );
    if (idx === 0)
      return (
        '인수 예정일이 ' +
        (amount === 0 ? '같습니다.' : Math.abs(amount) + '일 ' + (amount > 0 ? '늦어집니다.' : '앞당겨집니다.')) +
        (r.flag ? ' 보고 기준일을 넘어 집계 대상이 달라집니다.' : '')
      );
    return (
      '문서상 기간이 ' +
      (amount === 0 ? '같습니다.' : Math.abs(amount) + '일 ' + (amount > 0 ? '길어집니다.' : '짧아집니다.'))
    );
  }
  function status() {
    const m = load(),
      r = compareChange(idx, m.values),
      last = m.records.at(-1),
      stale = outdated(s, m, idx, fresh, qOK),
      current = !stale && last && last.signature === sign(m);
    $('#fdConclusion').textContent = explain(r);
    $('#fdConclusion').className = 'ux-verdict ' + (!r || r.flag ? 'ux-warn' : '');
    $('#fdResults').innerHTML = r
      ? `<div class="fd-band"><div>기존 ${['예정일', '잔액', '기간'][idx]}<b>${r.before}</b></div><div>변경 ${['예정일', '잔액', '기간'][idx]}<b>${r.after}</b></div><div>변경 − 기존<b>${r.delta}</b></div></div>
 <p>${r.detail}</p><div class="${r.flag ? 'alert' : 'note'}">${r.reason}</div>`
      : '<p class="alert">유효한 날짜 순서 또는 0~999999 범위 정수를 입력하세요.</p>';
    const check = cross(m, r);
    $('#fdCompare').textContent = check?.text || '입력 확인 필요';
    $('#fdCompare').className = check?.valid && !check.gap ? 'note' : 'alert';
    $('#fdCopy').disabled = !edit() || !check || !check.gap;
    const gap = mismatch(m, r);
    $('#fdExceptionWrap').hidden = !gap;
    $('#fdState').textContent = stale
      ? '상위 자료 변경 · 연결 필요'
      : current
        ? last.status
        : last
          ? '변경됨 · 재확인 필요'
          : gap
            ? '추가 확인 필요'
            : '대조 완료 · 기록 전';
    $('#fdSign').textContent = gap ? '예외 검토본 작성' : '검토본 확정';
    $('#fdSign').disabled =
      !r ||
      (idx === 1 && (!/^20\d\dQ[1-4]$/.test((m.register || ledger).period) || !(m.register || ledger).code.trim())) ||
      stale ||
      !check?.valid ||
      (gap && (!m.exception || m.exception.trim().length < 8)) ||
      !review() ||
      !m.source.trim() ||
      m.opinion.trim().length < 4 ||
      current ||
      m.records.length >= 30;
    $('#fdPrint').disabled = !current;
    $('#fdWhy').textContent = stale
      ? '상위 자료를 재검토한 뒤 연결 버튼을 누르세요.'
      : current
        ? last.status
        : gap && (!m.exception || m.exception.trim().length < 8)
          ? '불일치를 해소하거나 예외 사유와 후속 조치를 8자 이상 기록하세요.'
          : !r
            ? '입력값을 확인하세요.'
            : !m.source.trim()
              ? '근거 문서를 적어 주세요.'
              : m.opinion.trim().length < 4
                ? '검토 의견을 네 글자 이상 적어야 확정할 수 있습니다.'
                : !review()
                  ? '검토자에게 확정을 요청하세요.'
                  : '확정한 뒤 파일을 볼 수 있습니다.';
  }
  function paint() {
    const g = groups[idx],
      m = load();
    const upstream = idx === 1 ? s.buy.at(-1) : idx === 0 ? s.quarter.at(-1) : null;
    const usable = upstream && (idx === 1 ? fresh() : qOK());
    host.innerHTML = `<div class="spread"><h1>변경 영향 검토</h1><span class="tag">합성 행정자료 · 시연</span></div>
 <p>원본과 변경 통보를 나란히 확인합니다. 계산은 문서 대조용이며 시설 운영 판단이나 원장 자동 반영에 쓰이지 않습니다.</p>
 <div class="actions">${groups.map((v, i) => `<button class="${idx === i ? 'primary' : ''}" data-fd="${i}">${v.name}</button>`).join('')}</div>
 ${
   upstream
     ? `<section class="p-trends"><b>${idx === 1 ? '구매' : '취합'} 판본 ${esc(upstream.id)} · 연결 ${esc(m.link || '없음')}</b><p>${esc(upstream.text)}</p>
 <button id="fdLink" ${usable && edit() ? '' : 'disabled'}>${idx === 1 ? '구매 수량을 변경 계약에 연결' : '취합 근거 연결'}</button> ${!usable ? '원 업무에서 변경분을 먼저 확인하세요.' : ''}</section>`
     : ''
 }
 <div id="fdConclusion" aria-live="polite"></div><div class="grid even"><section><h2>${g.heading}</h2>
 <div class="fd-input">${g.fields.map((t, i) => `<label>${t}${idx === 1 ? ' (개)' : ''}<input data-fv="${i}" type="${idx === 1 ? 'text' : 'date'}" maxlength="6" value="${esc(m.values[i])}" ${edit() ? '' : 'readonly'}></label>`).join('')}</div>
 <label>근거 문서와 쪽 번호<input maxlength="140" id="fdSource" value="${esc(m.source)}" ${edit() ? '' : 'readonly'}></label>
 <div id="fdResults" aria-live="polite"></div>
 <h3>연계 자료 대조 · ${registers[idx][0]}</h3>
 ${
   idx === 1
     ? `<h3>4조 통합 관리대장</h3>
 <div class="f-pairs">${[
   ['code', '대장 번호'],
   ['period', '기준 분기'],
 ]
   .map(
     ([k, l]) =>
       `<label>${l}<input maxlength="30" data-ledger="${k}" value="${esc((m.register || ledger)[k])}" ${edit() ? '' : 'readonly'}></label>`,
   )
   .join('')}</div>
 <p>단위 · 개 / 구매와 소요가 동일 분기인지 확인하세요.</p>
 <details><summary>판본별 장부 이력 ${m.records.length}건</summary>${m.records.map((x) => '<p>' + esc(x.ledger || x.lines[0]) + '</p>').join('')}</details>`
     : ''
 }
 ${
   idx === 2
     ? `<div class="f-pairs">${[
         ['start', '그래프 시작일'],
         ['docRevision', '문서 개정번호'],
         ['revision', '그래프 개정번호'],
       ]
         .map(
           ([k, l]) =>
             `<label>${l}<input data-graph="${k}" maxlength="16" value="${esc(graph(m)[k])}" ${edit() ? '' : 'readonly'}></label>`,
         )
         .join('')}</div>`
     : ''
 }
 <label>${registers[idx][1]}<input id="fdBook" maxlength="12" value="${esc(m.book ?? registers[idx][2])}" ${edit() ? '' : 'readonly'}></label>
 <div id="fdCompare" aria-live="polite"></div><button id="fdCopy">변경 기준을 대조칸에 반영</button>
 <small>불일치를 유지해 검토 의견에 남겨도 됩니다. 원본은 변경되지 않습니다.</small></section>
 <section><div class="spread"><h2>검토 의견</h2><span class="tag" id="fdState"></span></div>
 <label id="fdExceptionWrap">불일치 예외 사유와 후속 조치<textarea id="fdException" maxlength="250" ${edit() ? '' : 'readonly'}>${esc(m.exception || '')}</textarea></label>
 <p>${g.ask}</p><label>근거 확인 결과와 후속 담당자<textarea id="fdOpinion" rows="4" maxlength="500" placeholder="확인한 근거와 다음 조치를 4자 이상 입력하세요." ${edit() ? '' : 'readonly'}>${esc(m.opinion)}</textarea></label>
 <div class="actions"><button class="primary" id="fdSign">검토본 확정</button><button id="fdPrint">현재 검토서 미리보기</button></div>
 <p id="fdWhy" class="ux-hint"></p><small>역할은 시연용입니다. 확정 후 입력을 바꾸면 재확인이 필요합니다.</small>
 <a href="#field">실증함에서 확정본 인계 ↗</a><h3>확정 이력 (${m.records.length}/30)</h3>${
   [...m.records]
     .reverse()
     .map(
       (r, i) =>
         `<details><summary>${esc(r.lines[0])}</summary><pre>${esc(r.lines.slice(1).join('\n'))}</pre><button data-print="${m.records.length - i - 1}">이 한글 문서 미리보기</button></details>`,
     )
     .join('') || '<p>확정 전입니다.</p>'
 }</section></div>`;
    status();
  }
  host.addEventListener('input', (ev) => {
    const t = ev.target,
      m = load();
    if (!edit()) return;
    if (idx === 1 && t.dataset.fv === '2') m.link = null;
    if (t.dataset.fv !== undefined) m.values[+t.dataset.fv] = t.value;
    if (t.id !== 'fdOpinion' && t.id !== 'fdException' && m.exception) {
      m.exception = '';
      $('#fdException').value = '';
    }
    if (t.dataset.ledger) m.register = { ...(m.register || ledger), [t.dataset.ledger]: t.value };
    if (t.dataset.graph) m.graph = { ...graph(m), [t.dataset.graph]: t.value };
    if (t.id === 'fdException') m.exception = t.value;
    if (t.id === 'fdBook') m.book = t.value.trim();
    if (t.id === 'fdSource') m.source = t.value;
    if (t.id === 'fdOpinion') m.opinion = t.value;
    status();
    save();
  });
  host.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    const m = load(),
      g = groups[idx];
    if (b.dataset.fd != null) {
      idx = s.changeTab = +b.dataset.fd;
      save();
      paint();
      return;
    }
    if (b.id === 'fdLink' && edit()) {
      const u = idx === 1 ? s.buy.at(-1) : s.quarter.at(-1);
      if (!u || !(idx === 1 ? fresh() : qOK())) return;
      if (idx === 1) {
        if (!u.volume) return toast('구매 검토본을 다시 작성하세요.');
        m.values[2] = u.volume;
      }
      m.link = u.id;
      m.opinion = '';
      m.exception = '';
      save();
      paint();
      return;
    }
    if (b.id === 'fdCopy' && edit()) {
      const r = cross(m, compareChange(idx, m.values));
      if (!r) return;
      if (idx === 2) m.graph = { ...graph(m), start: m.values[2], revision: graph(m).docRevision };
      m.exception = '';
      m.book = r.target;
      paint();
      save();
      return;
    }
    if (b.id === 'fdSign' && review()) {
      const r = compareChange(idx, m.values);
      if (!r) return;
      const gap = mismatch(m, r);
      if (gap && (!m.exception || m.exception.trim().length < 8)) return;
      const status = gap ? '미해결 · 예외 판정 대기' : r.flag ? '대조 일치 · 후속 확인 필요' : '조치 완료 · 대조 일치';
      const reg = m.register || ledger;
      const balance =
        idx === 1
          ? [
              reg.period,
              reg.code,
              '구매 ' + (m.link || '연결 전'),
              '기초 ' + m.values[0],
              '변경 ' + m.values[2],
              '소요 ' + m.values[3],
              '잔액 ' + r.after,
            ].join(' / ')
          : '';
      const lines = [
        g.name + ' · ' + (m.records.length + 1) + '차 검토 · ' + new Date().toLocaleString('ko-KR'),
        '근거 문서   ' + m.source,
        ...(m.link ? ['연계 판본 ' + m.link + (idx === 1 ? ' / 시장 ' + s.buy.at(-1).source : '')] : []),
        ...g.fields.map((t, i) => t + '   ' + m.values[i]),
        '기존 ' + r.before + ' → 변경 ' + r.after + ' / ' + r.delta,
        r.detail,
        r.reason,
        ...(balance ? [balance] : []),
        cross(m, r).text,
        status,
        ...(gap ? ['예외 사유 및 조치   ' + m.exception] : []),
        '검토 의견   ' + m.opinion,
        '합성 자료 · 행정 문서 대조용',
      ];
      m.records.push({ signature: sign(m), lines, status, gap, ledger: balance });
      log(g.name + ' 검토본 확정', lines.join(' / '));
      paint();
    } else if (b.id === 'fdPrint' || b.dataset.print !== undefined) {
      const rec = b.id === 'fdPrint' ? m.records.at(-1) : m.records[Number(b.dataset.print)];
      if (!rec || (b.id === 'fdPrint' && rec.signature !== sign(m))) return;
      try {
        await hw(g.heading, rec.lines);
      } catch (ex) {
        toast(ex.message);
      }
    }
  });
  paint();
}
