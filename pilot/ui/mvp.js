'use strict';
(() => {
  const root = $('mvp-view');
  const steps = { market: '1조 시장분석', purchase: '2조 구매 검토', schedule: '3조 일정 검토', history: '검토 이력' };
  const statuses = { created: '시작', pending: '검토 대기', approved: '승인', held: '보류', withdrawn: '승인 철회' };
  const exportsByKind = {
    market: { market: '시장 검토본 HWPX' },
    purchase: { plan: '구매 추진안', sheet: '핵심 조건표' },
    schedule: { schedule: '일정 영향표' },
  };
  let view,
    step = 'dashboard',
    busy = false,
    dirty = false;
  const latest = (kind) => view.events.find((e) => e.kind === kind);
  const editable = (kind) => view.role === 'demo' || view.role === kind;
  const currentMarket = () => view.market_ref || (latest('market')?.status === 'approved' ? latest('market') : null);
  const stale = (e) => e?.kind === 'purchase' && currentMarket()?.id !== e.market_id;
  function row(...nodes) {
    const box = el('div', null, 'mv-row');
    box.append(...nodes);
    return box;
  }
  function button(title, fn, primary = false) {
    const b = el('button', title, primary ? 'primary' : 'quiet');
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function select(title, options, value) {
    const n = el('select');
    n.setAttribute('aria-label', title);
    for (const [key, label] of Object.entries(options)) n.append(new Option(label, key, false, key === value));
    return n;
  }
  function field(title, value, multiline = false) {
    const n = el(multiline ? 'textarea' : 'input');
    n.setAttribute('aria-label', title);
    if (multiline) n.rows = 3;
    n.value = value ?? '';
    return n;
  }
  function label(title, n) {
    const l = el('label', title);
    l.append(n);
    return l;
  }
  function panel(title, ...nodes) {
    const box = el('section', null, 'paper');
    box.append(el('h2', title), ...nodes);
    return box;
  }
  function hint(text) {
    return el('p', text, 'field-help');
  }
  function table(head, rows) {
    const outer = el('div', null, 'mv-scroll');
    const t = el('table');
    const h = t.createTHead().insertRow();
    for (const name of head) h.append(el('th', name));
    const body = t.createTBody();
    for (const fields of rows) {
      const tr = body.insertRow();
      for (const value of fields) tr.insertCell().append(value ?? '—');
    }
    outer.append(t);
    return outer;
  }
  function message(text, error = false) {
    const n = $('mv-feedback');
    if (!n) return;
    n.hidden = false;
    n.textContent = text;
    n.className = error ? 'mv-warn' : 'mv-ok';
    if (error && n.getBoundingClientRect().top < 0) n.scrollIntoView({ block: 'nearest' });
  }
  async function request(body, caseId = '', success = '', destination, expand = false) {
    if (busy) return;
    busy = true;
    root.inert = true;
    try {
      view = await api('/api/mvp' + (caseId ? '?case=' + encodeURIComponent(caseId) : ''), body);
      if (destination) step = destination;
      if (body?.action === 'create') step = 'market';
      if (!body && !caseId) {
        try {
          const saved = JSON.parse(sessionStorage.getItem('khmp-review-position'));
          if (saved && view.cases.includes(saved.id)) {
            if (view.case_id !== saved.id) view = await api('/api/mvp?case=' + encodeURIComponent(saved.id));
            if (saved.step === 'dashboard' || Object.hasOwn(steps, saved.step)) step = saved.step;
          }
        } catch {
          /* A new local store may no longer have the saved case. */
        }
      }
      render();
      if (success) message(success);
      if (destination || body?.action === 'create') {
        const node = expand && root.querySelector('.method-assist');
        if (node) node.open = true;
        const anchor = node || root.querySelector('h1');
        anchor.tabIndex = -1;
        anchor.focus({ preventScroll: true });
        anchor.scrollIntoView({ block: 'nearest' });
      }
    } catch (e) {
      if (!$('mv-feedback')) root.replaceChildren(el('p', e.message, 'mv-warn'));
      else message(e.message, true);
    } finally {
      root.inert = false;
      busy = false;
    }
  }
  function submit(kind, action, fields) {
    if (root.querySelector('.dq-answer.dirty') && !confirm('저장하지 않은 질문 의견을 버리고 진행할까요?')) return;
    return request(
      { case_id: view.case_id, revision: view.revision, kind, action, ...fields },
      '',
      '저장했습니다. 아래에서 검토 상태와 결과를 확인하세요.',
    );
  }
  function canLeave() {
    return (
      !busy &&
      ((!dirty && !root.querySelector('.dq-answer.dirty')) ||
        confirm('저장하지 않은 입력이 있습니다. 변경을 버리고 이동할까요?'))
    );
  }
  window.khmpMvpCanLeave = canLeave;
  window.addEventListener('beforeunload', (event) => {
    if ((dirty || root.querySelector('.dq-answer.dirty')) && !root.hidden) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  function navigate(key) {
    if (!canLeave()) return;
    step = key;
    render();
  }
  function files(e) {
    const box = row();
    if (!editable(e.kind) || !exportsByKind[e.kind] || (e.kind === 'market' && e.issues.length)) return box;
    for (const [part, title] of Object.entries(exportsByKind[e.kind])) {
      const link = el('a', title + ' ↓');
      link.href = '/api/mvp/' + view.case_id + '/' + e.revision + '/' + part;
      box.append(link);
    }
    const xlsx = el('a', '엑셀 ↓');
    xlsx.href = '/api/mvp/' + view.case_id + '/' + e.revision + '/xlsx';
    box.append(xlsx);
    return box;
  }
  function marketForm(box, e) {
    const bundle = select('합성 CMO 발행호', view.issue_sets, e?.bundle || 'main');
    const scenario = select('자료 조합', view.scenarios, e?.scenario || 'ok');
    const mode = select('처리 방식', view.modes, e?.mode || 'rules');
    const option = mode.querySelector('option[value="local"]');
    if (option) {
      option.textContent = '사내 모델 · 하이누리 연계';
      if (view.methods.local !== '설정됨') {
        option.disabled = true;
        option.textContent += ' (' + view.methods.local + ')';
        if (mode.value === 'local') mode.value = 'rules';
      }
    }
    const modeHelp = hint('');
    const modeStatus = () => {
      modeHelp.textContent =
        mode.value === 'local'
          ? '검토본 작성 시 합성 기사와 기사 정보를 사내 API에 전송합니다. 연결 상태 · ' + view.methods.local
          : mode.value === 'sample'
            ? '준비한 응답을 사용합니다. 모델 호출은 없습니다.'
            : 'Python으로 수치와 기사 분류를 확인합니다. 모델 호출은 없습니다.';
    };
    mode.onchange = modeStatus;
    modeStatus();
    const articles = select(
      '기사 근거',
      Object.fromEntries(view.news.map((n) => [n.id, n.id + ' · ' + n.facility])),
      e?.news.id,
    );
    const preview = el('div', null, 'mv-quote');
    for (const n of view.news)
      if (n.published > view.cutoff) {
        const opt = articles.querySelector('[value="' + n.id + '"]');
        opt.disabled = true;
        opt.textContent += ' · 기준일 이후 제외';
      }
    const search = field('시설명·사건일·발행일 검색', '');
    search.placeholder = '시설명 또는 날짜로 기사 검색';
    search.oninput = () => {
      const q = search.value.trim();
      for (const opt of articles.options) {
        const n = view.news.find((i) => i.id === opt.value);
        opt.hidden = ![n.facility, n.event, n.published, n.id].some((value) => value.includes(q));
      }
      const selected = Array.from(articles.options).find((opt) => !opt.disabled && !opt.hidden);
      articles.value = selected?.value || '';
      update();
    };
    const update = () => {
      const article = view.news.find((n) => n.id === articles.value);
      if (!article) {
        preview.replaceChildren(hint('기준일 내에 일치하는 기사가 없습니다.'));
        return;
      }
      preview.replaceChildren(
        el('strong', article.text),
        hint('사건 ' + article.event + ' / 발행 ' + article.published + ' · 합성 기사'),
      );
    };
    articles.onchange = update;
    update();
    const opinion = field('담당자 판단', e?.comment || view.comment, true);
    const meeting = select(
      '면담 근거',
      {
        '': '추가 근거 없음',
        ...Object.fromEntries(
          Object.entries(view.meetings || {}).map(([id, a]) => [id, id + ' · ' + a.date + ' · ' + a.title]),
        ),
      },
      e?.brief_sources?.[0]?.id,
    );
    const original = el('details');
    function originalRows() {
      const rows = view.source_sets[scenario.value]?.[bundle.value];
      original.replaceChildren(
        el('summary', '선택한 원문 표 보기'),
        rows ? priceTable(rows) : hint('승인이 필요한 자료입니다.'),
      );
      original.open = scenario.value !== 'ok';
      if (scenario.value !== 'ok')
        original.append(
          el(
            'p',
            scenario.value === 'unit'
              ? '2030년 가격 단위가 다릅니다.'
              : scenario.value === 'missing'
                ? '2030년 원문 위치가 누락됐습니다.'
                : '승인된 자료 조합을 선택하세요.',
            'mv-warn',
          ),
        );
    }
    bundle.onchange = scenario.onchange = originalRows;
    originalRows();
    const filters = el('details');
    filters.append(el('summary', '기사 검색'), search);
    box.append(
      hint('변환역무 · 유럽 장기 Composite · USD/kgU'),
      label('합성 CMO 발행호', bundle),
      original,
      row(label('자료 조합', scenario), label('처리 방식', mode)),
      modeHelp,
      filters,
      label('기사 근거', articles),
      preview,
      label('면담에서 저장한 추가 근거 · 시장 기준일 이내', meeting),
      label('담당자 판단', opinion),
      hint('정량값은 원문 표에서 자동으로 인용합니다. 이곳에는 정성 판단을 적어주세요.'),
    );
    return () => ({
      bundle: bundle.value,
      mode: mode.value,
      scenario: scenario.value,
      news: articles.value,
      brief_source: meeting.value,
      comment: opinion.value,
    });
  }
  function priceTable(rows) {
    return table(
      ['발행호 · 발행일', '원문 위치', '가격', '단위'],
      rows.map((r) => [r.issue + ' · ' + r.published, r.location || '위치 누락', r.value, r.unit]),
    );
  }
  function excelPanel(kind, apply) {
    const details = el(apply ? 'details' : 'div', null, apply ? 'mv-excel' : 'mv-quick');
    const download = el('a', '엑셀 양식 다운로드 ↓');
    download.href = '/api/mvp/template/' + kind;
    const file = field('엑셀 파일', '');
    file.type = 'file';
    file.accept = '.xlsx';
    const pasted = field('엑셀 표 붙여넣기', '', true);
    pasted.placeholder =
      kind === 'purchase' ? '품목　인도연도　물량　단위　조건' : '요청 ID　기준일　변경일　확인 근거';
    const preview = el('div', null, 'mv-preview');
    preview.setAttribute('aria-live', 'polite');
    const reset = () => {
      preview.replaceChildren();
    };
    const read = button('미리보기', async () => {
      read.disabled = true;
      file.disabled = true;
      pasted.disabled = true;
      reset();
      try {
        const payload = { kind };
        if (file.files.length) {
          const f = file.files[0];
          if (f.size > 1024 * 1024) throw Error('1 MB 이하의 .xlsx 파일을 선택하세요.');
          payload.xlsx = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = () => reject(Error('파일을 열 수 없습니다.'));
            reader.readAsDataURL(f);
          });
        } else payload.tsv = pasted.value;
        const result = await api('/api/mvp/preview', payload);
        if (!details.isConnected) return;
        if (kind === 'purchase') {
          const lines = result.lines;
          const mismatches = lines.filter((line) => line.issues.length).length;
          preview.append(
            el('strong', lines.length + '행 · 불일치 ' + mismatches + '행'),
            table(
              ['인도연도', '추진안 물량', '조건표 물량', '검사 결과'],
              lines.map(({ plan, sheet, issues }) => [
                plan.year,
                plan.amount + ' ' + plan.unit,
                sheet.amount + ' ' + sheet.unit,
                issues.join(' / ') || '일치',
              ]),
            ),
          );
          if (result.copied.length)
            preview.append(hint('조건표에 없는 열은 추진안에서 복사합니다. ' + result.copied.join(', ')));
        } else {
          preview.append(el('p', view.base['DEMO-S01'] + ' → ' + result.date + ' · ' + result.evidence));
        }
        if (!apply) {
          const save = button('Python 대조 결과 엑셀 다운로드', async () => {
            save.disabled = true;
            try {
              const response = await fetch('/api/mvp/reconcile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-KHMP-Request': '1' },
                body: JSON.stringify(payload),
              });
              if (!response.ok) throw Error((await response.json()).message);
              const link = el('a');
              link.href = URL.createObjectURL(await response.blob());
              link.download = 'python-review.xlsx';
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            } catch (err) {
              preview.append(el('p', err.message, 'mv-warn'));
            } finally {
              save.disabled = false;
            }
          });
          preview.append(
            el(
              'p',
              '추진안 합계 ' +
                Number(result.summary.total_tu).toLocaleString('ko-KR', { maximumFractionDigits: 3 }) +
                ' tU · 차이 ' +
                result.summary.differences +
                '개 · 승인 전',
              'mv-totals',
            ),
            save,
          );
          return;
        }
        preview.append(
          hint('적용하면 현재 입력을 바꿉니다. 검토본은 저장할 때 생성됩니다.'),
          button('입력에 적용', () => {
            apply(result);
            pasted.value = '';
            file.value = '';
            reset();
            details.open = false;
            details.dispatchEvent(new Event('input', { bubbles: true }));
          }),
          button('취소', reset),
        );
      } catch (e) {
        preview.append(el('p', e.message, 'mv-warn'));
      } finally {
        read.disabled = false;
        file.disabled = false;
        pasted.disabled = false;
      }
    });
    pasted.oninput = () => {
      file.value = '';
      reset();
    };
    file.onchange = () => {
      pasted.value = '';
      reset();
    };
    details.append(
      el(apply ? 'summary' : 'h3', apply ? '엑셀 가져오기 · 표 붙여넣기' : '엑셀 바로 대조 · 사례 생성 없이 사용'),
      ...(!apply
        ? [hint('추진안과 조건표를 Python으로 비교하고 결과 파일을 받습니다. 승인 이력에는 저장되지 않습니다.')]
        : []),
      download,
      hint(
        kind === 'purchase'
          ? '머리글과 합성 자료를 최대 30행까지 넣으세요. 인도연도별로 한 행씩 사용합니다.'
          : '합성 변경 요청 DEMO-S01 한 행만 사용합니다. 날짜는 YYYY-MM-DD 또는 엑셀 날짜 형식입니다.',
      ),
      file,
      label('엑셀 표 붙여넣기', pasted),
      read,
      preview,
    );
    return details;
  }
  function purchaseForm(box, e, right) {
    const m = currentMarket();
    if (!m) {
      box.append(el('p', '시장 문단의 승인이 필요합니다.', 'mv-warn'));
      if (editable('market')) box.append(button('시장분석으로 이동', () => navigate('market')));
      return null;
    }
    const quote = el('details');
    quote.append(el('summary', '승인 문단 확인 · ' + m.id), el('p', m.paragraph, 'mv-quote'));
    const initial = { product: '변환역무', year: '2029', amount: '100', unit: 'tU', terms: '인도 조건 별도 확인' };
    const list = el('div', null, 'mv-lines');
    const totals = el('div', null, 'mv-totals');
    totals.setAttribute('aria-live', 'polite');
    let lines = [];
    let copied = e?.copied || [];
    let proof = '';
    const live = el('section', null, 'mv-live');
    right.prepend(live);
    const liveRows = [];
    const origin = hint('');
    function renderLive() {
      const links = liveRows.map(({ year, amount, issues, group }, index) => {
        const open = button(year + '년', () => {
          group.open = true;
          group.scrollIntoView({ block: 'center' });
          group.querySelector('input:not(:disabled)')?.focus({ preventScroll: true });
        });
        open.setAttribute('aria-label', index + 1 + '행 입력으로 이동');
        return [open, amount, issues || '일치'];
      });
      live.replaceChildren(el('h2', '입력 중 대조'), table(['인도연도', '추진안', '확인 항목'], links));
      origin.hidden = !copied.length;
      origin.textContent = '조건표 최초 복사 항목 · ' + copied.join(', ') + '. 원본과 별도로 확인하세요.';
    }
    const keys = ['product', 'year', 'amount', 'unit', 'terms'];
    const values = (inputs) => Object.fromEntries(keys.map((k) => [k, inputs[k].value.trim()]));
    const collect = () => lines.map((line) => ({ plan: values(line.plan), sheet: values(line.sheet) }));
    function amount(value) {
      const v = value.trim();
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,3})?$/.test(v)) return null;
      const n = Number(v.replaceAll(',', ''));
      return n > 0 && n < 100000000 ? Math.round(n * 1000) : null;
    }
    const pretty = (n) => (n / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 3 });
    function recalc() {
      let diffs = 0,
        invalid = 0,
        total = 0;
      liveRows.length = 0;
      const years = new Set();
      for (const l of lines) {
        const a = values(l.plan),
          b = values(l.sheet);
        const duplicate = years.has(a.year);
        years.add(a.year);
        const errors = [];
        for (const key of keys) {
          const bad = (v) =>
            !v ||
            v.length > 120 ||
            (key === 'year' && !/^20\d{2}$/.test(v)) ||
            (key === 'amount' && amount(v) === null);
          const left = bad(a[key]) || (key === 'year' && duplicate);
          const right = bad(b[key]);
          const diff = key === 'amount' ? amount(a[key]) !== amount(b[key]) : a[key] !== b[key];
          const issue = l.actions[key];
          l.plan[key].setAttribute('aria-invalid', String(left));
          l.sheet[key].setAttribute('aria-invalid', String(right));
          issue.replaceChildren();
          issue.closest('tr').classList.toggle('mv-mismatch', left || right || diff);
          if (left || right) {
            const msg =
              key === 'year' && duplicate
                ? '연도 중복'
                : key === 'amount'
                  ? '양수, 소수 3자리 이내'
                  : key === 'year'
                    ? '연도 4자리'
                    : '필수값 확인';
            issue.append(el('span', msg, 'mv-error'));
            errors.push(view.fields[key] + ' 확인');
            invalid++;
          }
          if (diff && !left) {
            if (key === 'amount' && !right && a.unit === b.unit)
              issue.append(
                el('span', pretty(Math.abs(amount(a[key]) - amount(b[key]))) + ' ' + a.unit + ' 차이', 'mv-error'),
              );
            issue.append(
              button('맞추기', () => {
                l.sheet[key].value = l.plan[key].value;
                l.sheet[key].dispatchEvent(new Event('input', { bubbles: true }));
              }),
            );
            issue.lastChild.setAttribute('aria-label', a.year + '년 ' + view.fields[key] + '만 맞추기');
            errors.push(view.fields[key]);
            diffs++;
          }
        }
        total += amount(a.amount) || 0;
        l.heading.textContent =
          a.year +
          '년 · ' +
          a.amount +
          ' ' +
          a.unit +
          '  /  ' +
          (errors.length ? '확인 필요 — ' + [...new Set(errors)].join(', ') : '일치');
        l.heading.classList.toggle('mv-error', !!errors.length);
        liveRows.push({
          year: a.year,
          amount: a.amount + ' ' + a.unit,
          issues: [...new Set(errors)].join(', '),
          group: l.heading.parentElement,
        });
      }
      renderLive();
      totals.textContent =
        lines.length +
        '행　추진안 ' +
        (invalid ? '입력 확인' : pretty(total) + ' tU') +
        '　' +
        (invalid ? '입력 오류 ' + invalid + '개 · ' : '') +
        '차이 ' +
        diffs +
        '개';
    }
    function draw(pairs) {
      clear(list);
      lines = pairs.map((pair, i) => {
        const line = { plan: {}, sheet: {}, actions: {}, heading: el('summary') };
        const group = el('details');
        group.open = pairs.length === 1 || i === 0 || !!pair.issues?.length;
        const rows = keys.map((key) => {
          const title = view.fields[key];
          const cells = [title];
          for (const name of ['plan', 'sheet']) {
            const caption = (i ? i + 1 + '행 ' : '') + (name === 'plan' ? '추진안 ' : '조건표 ') + title;
            const value = pair[name][key];
            const n =
              key === 'unit'
                ? select(caption, { tU: 'tU', kgU: 'kgU' }, value)
                : field(caption, value, key === 'terms');
            if (name === 'plan' && ['unit', 'product'].includes(key)) n.disabled = true;
            if (key === 'amount') n.inputMode = 'decimal';
            if (key === 'year') n.inputMode = 'numeric';
            line[name][key] = n;
            cells.push(n);
          }
          line.actions[key] = el('div', null, 'mv-cell-action');
          cells.push(line.actions[key]);
          return cells;
        });
        group.append(line.heading, table(['항목', '추진안', '핵심 조건표', '차이'], rows));
        if (pairs.length > 1)
          group.append(
            button('이 행 삭제', () => {
              const current = collect();
              current.splice(i, 1);
              draw(current);
              changed();
            }),
          );
        list.append(group);
        return line;
      });
      recalc();
    }
    function changed() {
      list.dispatchEvent(new Event('input', { bubbles: true }));
    }
    list.addEventListener('input', recalc);
    draw(e?.lines ?? [e ?? { plan: initial, sheet: initial }]);
    const add = button('인도연도 추가', () => {
      if (lines.length >= 30) return message('한 번에 30행까지 작성할 수 있습니다.', true);
      const next = { ...initial, year: String(Number(lines.at(-1).plan.year.value) + 1), amount: '' };
      draw([...collect(), { plan: next, sheet: next }]);
      list.lastChild.open = true;
      lines.at(-1).plan.amount.focus();
      changed();
    });
    const sync = button('추진안 값으로 조건표 맞추기', () => {
      if (lines.length > 1 && !confirm('모든 연도의 조건표를 추진안 값으로 바꿀까요?')) return;
      for (const line of lines) for (const key of keys) line.sheet[key].value = line.plan[key].value;
      changed();
    });
    box.append(quote);
    if (editable('purchase'))
      box.append(
        excelPanel('purchase', (r) => {
          copied = r.copied;
          proof = r.proof;
          draw(r.lines);
        }),
      );
    box.append(origin, totals, list);
    if (editable('purchase')) box.append(row(add, sync));
    return () => ({
      market_id: m.id,
      ...(proof || copied.length ? { lines: collect(), copied, proof } : { manual_lines: collect() }),
    });
  }
  function scheduleForm(box, e) {
    const day = field('변경일', e?.date ?? '2027-06-17');
    day.type = 'date';
    const evidence = field('확인 근거', e?.evidence ?? '합성 변경 요청서 DEMO-S01', true);
    const confirmed = el('input');
    confirmed.type = 'checkbox';
    confirmed.checked = e?.confirmed ?? false;
    const opinion = field('검토 의견', e?.opinion, true);
    const checks = el('details');
    checks.open = true;
    checks.append(el('summary', '항목별 확인과 보류 사유'));
    const inputs = view.items.map((item) => {
      const old = e?.checks?.[item];
      const decision = select(
        item + ' 상태',
        { '재검토 요청': '재검토 요청', 확인: '확인', 보류: '보류' },
        old?.decision,
      );
      const note = field(item + ' 사유', old?.note);
      checks.append(row(label(item, decision), label('사유', note)));
      return { item, decision, note };
    });
    const changeInfo = el('div', null, 'mv-totals');
    function resetCheck() {
      confirmed.checked = false;
      opinion.value = '';
      for (const entry of inputs) {
        entry.decision.value = '재검토 요청';
        entry.note.value = '';
      }
      showDays();
    }
    function showDays() {
      const delta = (Date.parse(day.value) - Date.parse(view.base['DEMO-S01'])) / 86400000;
      changeInfo.textContent = Number.isFinite(delta)
        ? delta === 0
          ? '기존 날짜와 같습니다.'
          : Math.abs(delta) +
            '일 ' +
            (delta > 0 ? '늦어짐' : '앞당김') +
            ' · ' +
            (confirmed.checked ? '요청 확인' : '요청을 다시 확인하세요')
        : '변경일을 입력하세요.';
    }
    showDays();
    day.oninput = evidence.oninput = resetCheck;
    confirmed.onchange = showDays;
    if (editable('schedule'))
      box.append(
        excelPanel('schedule', (r) => {
          day.value = r.date;
          evidence.value = r.evidence;
          resetCheck();
        }),
      );
    box.append(
      hint('SYN-1 · 업무 담당자가 별도로 확인한 합성 변경 요청만 비교합니다.'),
      row(el('strong', 'DEMO-S01 · 기존 ' + view.base['DEMO-S01']), label('변경일', day)),
      changeInfo,
      label('확인 근거', evidence),
      label('담당자가 별도 요청을 확인함', confirmed),
      checks,
      label('검토 의견', opinion),
      hint('두 항목의 상태를 모두 확인으로 바꾸고 검토 의견을 저장해야 승인할 수 있습니다.'),
    );
    return () => ({
      change_id: 'DEMO-S01',
      base_version: 'SYN-1',
      date: day.value,
      evidence: evidence.value,
      confirmed: confirmed.checked,
      opinion: opinion.value,
      checks: Object.fromEntries(
        inputs.map(({ item, decision, note }) => [item, { decision: decision.value, note: note.value }]),
      ),
    });
  }
  function outcome(e) {
    const box = el('div', null, 'mv-outcome');
    box.append(hint(e.id + ' · ' + e.actor + ' · ' + formatTime(e.at)));
    if (e.issues?.length) box.append(el('p', e.issues.join(' / '), 'mv-warn'));
    if (e.kind === 'market') {
      const source = el('details');
      source.append(
        el('summary', '이 버전의 원문과 기사 확인'),
        priceTable(e.pairs.flatMap((x) => [x.before, x.after])),
        hint(e.news.id + ' · ' + e.news.published + ' · ' + e.news.text),
      );
      box.append(
        hint(view.modes[e.mode] + (e.model ? ' · ' + e.model : '') + ' / 기준일 ' + e.cutoff),
        table(
          ['연도', '직전 호', '이번 호', '변화'],
          e.pairs.map((x) => [x.after.year, x.before.value, x.after.value, x.diff ?? '보류']),
        ),
        source,
        el('p', e.paragraph || e.comment, 'mv-quote'),
      );
    } else if (e.kind === 'purchase') {
      if (e.copied?.length) box.append(hint('조건표 최초 복사 항목 · ' + e.copied.join(', ')));
      if (stale(e))
        box.append(el('p', '시장 문단이 변경됐습니다. 최신 승인본으로 구매안을 다시 검토하세요.', 'mv-warn'));
      box.append(
        hint('인용 버전 ' + e.market_id),
        el('p', e.paragraph, 'mv-quote'),
        table(
          ['연도', '추진안', '조건표', '확인할 차이'],
          (e.lines || [e]).map((line) => [
            line.plan.year,
            line.plan.amount + ' ' + line.plan.unit,
            line.sheet.amount + ' ' + line.sheet.unit,
            line.issues.join(' / ') || '일치',
          ]),
        ),
      );
      for (const line of e.lines || [e]) {
        const details = el('details');
        details.append(
          el('summary', line.plan.year + '년 조건 상세'),
          table(
            ['항목', '추진안', '조건표'],
            Object.entries(view.fields).map(([k, t]) => [t, line.plan[k], line.sheet[k]]),
          ),
        );
        box.append(details);
      }
    } else if (e.kind === 'schedule') {
      box.append(
        hint('요청일 ' + (e.date || '미입력') + ' / ' + (e.evidence || '근거 미입력')),
        table(
          ['합성 일정', '기준일', '변경안'],
          Object.keys(e.before).map((k) => [k, e.before[k], e.after[k]]),
        ),
      );
      if (e.items.length)
        box.append(
          el('p', '변경 1건 · ' + e.days + '일 차이 · 재검토 ' + e.items.length + '건', 'mv-ok'),
          el('p', e.items.join(' / ')),
        );
      if (e.checks)
        box.append(
          table(
            ['재검토 항목', '상태', '사유'],
            Object.entries(e.checks).map(([k, v]) => [k, v.decision, v.note || '—']),
          ),
        );
      box.append(hint('검토 의견 · ' + (e.opinion || '미입력')));
    }
    box.append(hint('기록 사유 · ' + e.reason), files(e));
    return box;
  }
  function historyView() {
    const box = panel('사례 기록', hint('저장 당시의 입력과 승인 상태를 최신순으로 표시합니다.'));
    const query = field('이력 검색', '');
    query.placeholder = '버전 번호, 사유, 의견 검색';
    const module = select(
      '업무 필터',
      { all: '전체 업무', market: '시장분석', purchase: '구매 검토', schedule: '일정 검토' },
      'all',
    );
    const status = select('상태 필터', { all: '전체 상태', ...statuses }, 'all');
    const count = el('strong');
    const entries = [];
    function filter() {
      let matched = 0;
      for (const [line, e] of entries) {
        const ok =
          (module.value === 'all' || e.kind === module.value) &&
          (status.value === 'all' || status.value === e.status) &&
          [
            e.id,
            e.market_id,
            e.reason,
            e.comment,
            e.opinion,
            e.actor,
            e.paragraph,
            ...(e.issues || []),
            ...view.question_notes.filter((n) => n.target === e.id).flatMap((n) => [n.question, n.note, n.decision]),
          ]
            .join(' ')
            .toLowerCase()
            .includes(query.value.trim().toLowerCase());
        line.hidden = !ok;
        if (ok) matched++;
      }
      count.textContent = matched + ' / ' + entries.length + '건';
    }
    query.oninput = module.onchange = status.onchange = filter;
    box.append(row(label('업무', module), label('상태', status), label('이력 검색', query), count));

    for (const e of view.events) {
      const line = el('details');
      line.append(
        el(
          'summary',
          formatTime(e.at) + '　' + (steps[e.kind] || '합성 사례') + ' · ' + statuses[e.status] + '　' + e.id,
        ),
        outcome(e),
      );
      line.append(window.khmpMethods.notes(view, e));
      if (e.kind === 'purchase' && latest('market')) {
        line.append(
          button('인용 당시 시장 승인본 열기', () => {
            const entry = entries.find(([, source]) => source.id === e.market_id);
            if (!entry) return message('인용 기록을 찾지 못했습니다.', true);
            query.value = e.market_id;
            module.value = 'market';
            status.value = 'approved';
            filter();
            entry[0].open = true;
            entry[0].scrollIntoView({ block: 'nearest' });
          }),
        );
      }
      entries.push([line, e]);
      box.append(line);
    }
    filter();
    root.append(box);
  }
  function render() {
    dirty = false;
    const pick = select('합성 사례', Object.fromEntries(view.cases.map((key) => [key, key])), view.case_id);
    pick.onchange = () => {
      if (canLeave()) request(undefined, pick.value);
      else pick.value = view.case_id;
    };
    const home = step === 'dashboard' || !view.case_id;
    const create = () => canLeave() && request({ kind: 'case', action: 'create' });
    const toolbar = row(
      el('h1', home ? '업무 대시보드' : '통합 MVP 검토'),
      el('span', '합성 자료 · ' + view.role_label, 'mv-tag'),
    );
    toolbar.classList.add('dq-title');
    const fieldLink = el('a', '세계 공급망 · RFP · 분기 취합', 'excel-demo-link');
    fieldLink.href = '/field';
    toolbar.prepend(fieldLink);
    if (editable('market')) {
      const reports = el('a', '보고서 3방식 비교', 'excel-demo-link');
      reports.href = '/report-demo';
      reports.target = '_blank';
      reports.rel = 'noopener';
      toolbar.append(reports);
    }
    if (editable('purchase')) {
      const demo = el('a', '엑셀 3방식 비교', 'excel-demo-link');
      demo.href = '/excel-demo';
      demo.target = '_blank';
      demo.rel = 'noopener';
      toolbar.append(demo);
    }
    if (!home)
      toolbar.prepend(
        button('‹ 대시보드', () => {
          if (canLeave()) request(undefined, view.case_id, '', 'dashboard');
        }),
      );

    if (!home) toolbar.append(pick);
    if (editable('market')) toolbar.append(button('새 합성 사례', create, true));
    toolbar.append(button('다시 불러오기', () => canLeave() && request(undefined, view.case_id)));
    const feedback = el('div');
    feedback.id = 'mv-feedback';
    feedback.hidden = true;
    feedback.role = 'status';
    const methods = window.khmpMethods.overview(view, excelPanel);
    root.replaceChildren(toolbar, feedback, methods);
    if (home) {
      try {
        sessionStorage.setItem('khmp-review-position', JSON.stringify({ id: view.case_id, step: 'dashboard' }));
      } catch {}
      const open = (id, kind, expand) => {
        if (canLeave()) request(undefined, id, '', kind, expand);
      };
      const excel = () => {
        if (!methods.querySelector('.mv-quick')) methods.querySelector('.quick-toggle').click();
        methods.querySelector('.mv-quick').scrollIntoView({ block: 'start' });
      };
      root.append(window.khmpDashboard(view, open, create, excel));
      return;
    }
    const visible = (key) => key === 'history' || view.role === 'viewer' || editable(key);
    if (!visible(step)) step = view.role;
    try {
      sessionStorage.setItem('khmp-review-position', JSON.stringify({ id: view.case_id, step }));
    } catch {}

    const tabs = el('div', null, 'mv-tabs');
    for (const [key, name] of Object.entries(steps)) {
      if (!visible(key)) continue;
      const e = latest(key);
      const b = button(name, () => navigate(key));
      b.append(
        el(
          'small',
          key === 'history' ? view.events.length + '건' : stale(e) ? '재검토' : statuses[e?.status] || '시작 전',
        ),
      );
      b.setAttribute('aria-pressed', key === step);
      tabs.append(b);
    }
    root.append(tabs);
    if (step === 'history') return historyView();
    const e = latest(step);
    const box = panel(
      { market: 'M-01  변환시장 전망', purchase: 'P-01  추진안과 핵심 조건표', schedule: 'S-01  합성 일정 변경' }[step],
    );
    const right = panel(e ? '저장된 검토본 · ' + (stale(e) ? '재검토' : statuses[e.status]) : '저장된 검토본');
    const grid = el('div', null, 'mv-grid mv-' + step);
    grid.append(box, right);
    root.append(grid);
    const getData = { market: marketForm, purchase: purchaseForm, schedule: scheduleForm }[step](box, e, right);
    if (e && editable(step) && e.status !== 'withdrawn' && !stale(e) && !(e.kind === 'market' && e.issues.length))
      right.append(window.khmpMethods.compare(view, e));
    if (e) right.append(outcome(e), window.khmpMethods.notes(view, e));
    else right.append(hint('입력을 저장하면 대조 결과와 원문, 출력 링크가 나타납니다.'));
    const actions = row();
    const reason = field('기록 사유', e ? '' : '시연 기준안 검토');
    if (getData && editable(step)) {
      reason.placeholder = '수정하거나 보류할 때 이유를 적어주세요';
      box.append(
        label('기록 사유', reason),
        button(
          { market: '시장 검토본 작성', purchase: '구매안 작성·대조', schedule: '일정 변경 비교' }[step],
          () => submit(step, 'draft', { data: getData(), reason: reason.value }),
          true,
        ),
      );
      const unsaved = el('p', '변경 사항을 저장해야 승인할 수 있습니다.', 'mv-warn');
      unsaved.hidden = true;
      box.insertBefore(unsaved, box.lastChild);
      box.oninput = (ev) => {
        if (ev.target === reason) dirty = true;
        if (ev.target !== reason) {
          const compare = right.querySelector('.method-assist');
          if (compare) compare.hidden = true;
          dirty = true;
          actions.hidden = true;
          unsaved.hidden = false;
          feedback.hidden = true;
        }
      };
      if (e) {
        function decide(action) {
          const fallback = action === 'approve' ? '검토본 및 근거 확인' : '';
          return submit(step, action, { target: e.id, reason: reason.value.trim() || fallback });
        }
        if (e.status === 'pending' && !stale(e)) {
          actions.append(
            button('보류', () => decide('hold')),
            button(
              { market: '전망 승인', purchase: '구매안 승인', schedule: '일정 검토 승인' }[step],
              () => decide('approve'),
              true,
            ),
          );
        } else if (e.status === 'approved') {
          actions.append(button('승인 철회', () => decide('withdraw')));
        }
        right.append(actions);
      }
    } else if (!editable(step)) {
      box.querySelectorAll('input,select,textarea,button').forEach((n) => (n.disabled = true));
      box.append(hint('현재 시연 역할은 이 단계에서 조회만 가능합니다.'));
    }
    if (e?.status === 'approved' && !stale(e) && view.role === 'demo') {
      const next = { market: 'purchase', purchase: 'schedule', schedule: 'history' }[step];
      right.append(
        button(next === 'history' ? '검토 이력 보기 →' : steps[next] + '로 이동 →', () => navigate(next), true),
      );
    }
  }
  window.khmpMvp = () => request(undefined, view?.case_id);
  if (document.body.hasAttribute('data-independent')) {
    if (!location.hash) location.replace('/field');
    else window.khmpMvp();
  }
})();
