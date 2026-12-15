'use strict';
// 사례 / 보고서 비교 화면. app.js의 $, el, clear, api, notice, changeView, openEvidence, formatTime을 쓴다.
(function () {
  const EXPORTS = [
    ['한글 검토용(HWPX)', 'format=hwpx&mode=review'],
    ['한글 제출용(HWPX)', 'format=hwpx&mode=submit'],
    ['한글 제출용(HWP·시험)', 'format=hwp&mode=submit'],
    ['Markdown', 'format=md'],
    ['HTML', 'format=html'],
    ['JSON', 'format=json'],
  ];
  const cs = { list: null, caseId: null, runId: null, inputs: null, poll: null };
  const sectionOrder = ['market', 'supply_demand', 'price_outlook', 'judgment', 'implications', 'risk', 'work_plan'];
  const pct = (v) => (v == null ? '—' : `${Math.round(v * 1000) / 10}%`);
  const statusText = { ready: '정제 완료', registered: '미정제', failed: '정제 실패', locked: '잠금' };
  const runText = { running: '작성 중', done: '완료', failed: '실패' };

  function badge(text, cls) {
    return el('span', text, 'case-badge ' + (cls || ''));
  }

  async function loadCases() {
    cs.list = await api('/api/cases');
    await renderSummary();
    renderTable();
    fillCaseSelect();
  }

  async function renderSummary() {
    const box = clear($('cases-summary'));
    const reports = cs.list.cases.filter((c) => c.kind === 'report');
    const train = reports.filter((c) => c.split === 'TRAIN');
    const valid = reports.filter((c) => c.split === 'VALID');
    const by = (rows, key) => rows.filter((c) => c.purpose === key).length;
    const items = [
      [
        '학습',
        `${train.length}건`,
        `지침용 ${by(train, 'guide')} · 조정용 ${by(train, 'tune')} · 참고 ${by(train, 'ref')}`,
      ],
      ['검증', `${valid.length}건`, `주 검증 ${by(valid, 'main')} · 보조 검증(발췌본 입력) ${by(valid, 'aux')}`],
      [
        '사람 보고서 구조화',
        `학습 ${train.filter((c) => c.gold).length}/${train.length} · 검증 ${valid.filter((c) => c.gold).length}/${valid.length}`,
        valid.some((c) => c.reference_status !== 'locked')
          ? '검증 쪽은 주 조건 작성 완료 뒤 열람'
          : '검증 쪽은 주 조건 작성 완료 뒤',
      ],
      [
        'Agent 작성',
        `${reports.filter((c) => c.latest_run && c.latest_run.status === 'done').length}건`,
        '학습 사례 작성(조정·확인 실행 포함)',
      ],
    ];
    const frozen = await api('/api/freeze').catch(() => null);
    if (frozen)
      items.push([
        '기준 고정',
        frozen.frozen ? (frozen.differences.length ? '고정 후 변경됨' : '기준 고정됨') : '기준 고정 전',
        frozen.frozen
          ? `${frozen.created_at.slice(0, 16)} · 지침서 ${Object.values(frozen.playbooks).join(', ')}${frozen.differences.length ? ' · 차이: ' + frozen.differences.join('; ') : ''}`
          : '검증 실행은 기준 고정 뒤',
      ]);
    for (const [title, value, note] of items) {
      const card = el('div', null, 'usage-metric');
      card.append(el('span', title, 'small-label'), el('strong', value), el('small', note));
      box.append(card);
    }
  }

  function renderTable() {
    const market = $('cases-market').value;
    const split = $('cases-split').value;
    const rows = cs.list.cases.filter((c) => (!market || c.market === market) && (!split || c.split === split));
    const wrap = clear($('cases-table'));
    const table = el('table', null, 'cases-table');
    const head = el('tr');
    for (const t of [
      '사례',
      '분야',
      '기간',
      '구분',
      '입력 정보지',
      '직전 호',
      '사람 보고서',
      '구조화',
      '작성',
      '점수(항목/수치/UxC표)',
    ])
      head.append(el('th', t));
    const thead = el('thead');
    thead.append(head);
    table.append(thead);
    const body = el('tbody');
    for (const c of rows) {
      const tr = el('tr');
      const idCell = el('td');
      if (c.split === 'TRAIN' && c.kind === 'report') {
        const b = el('button', c.id, 'doc-link');
        b.addEventListener('click', () => openCompare(c.id));
        idCell.append(b);
      } else idCell.append(el('span', c.id));
      if (c.kind !== 'report')
        idCell.append(badge({ duplicate: '중복본', summary: '요약본', combined: '종합본' }[c.kind] || c.kind, 'muted'));
      const purpose = badge(c.purpose_label, c.split === 'VALID' ? 'valid' : c.purpose === 'tune' ? 'tune' : 'train');
      const ref = el('td');
      if (c.reference_status === 'locked') ref.append(badge('🔒 잠금', 'locked'));
      else ref.append(el('span', statusText[c.reference_status] || c.reference_status || '—'));
      const goldCell = el('td');
      if (c.gold) {
        goldCell.append(
          el('span', `${c.gold.summary.numbers}개 수치 · 전망표 ${c.gold.summary.forecast_rows.length}행`),
        );
        if (c.gold.checks) goldCell.append(badge(`점검 ${c.gold.checks}`, 'warn'));
        if (c.review) goldCell.append(badge(c.review.human_confirmed ? '사람 검수' : 'AI 원문 대조', 'muted'));
      } else goldCell.append(el('span', c.split === 'VALID' ? '기준 고정 후' : '—'));
      const runCell = el('td');
      if (c.latest_run) {
        const m = c.latest_run.metadata || {};
        runCell.append(
          el(
            'span',
            `${runText[c.latest_run.status] || c.latest_run.status}${m.cost_usd != null ? ` · $${Number(m.cost_usd).toFixed(3)}` : ''}${m.seconds ? ` · ${m.seconds}초` : ''}`,
          ),
        );
      } else runCell.append(el('span', '—'));
      const score = c.score ? `${pct(c.score.coverage)} / ${pct(c.score.numbers)} / ${pct(c.score.forecast_uxc)}` : '—';
      const inputCell = el('td');
      inputCell.append(el('span', c.input_title || '—'));
      if (c.input_quality === 'essay_only') inputCell.append(badge('발췌본만', 'warn'));
      tr.append(
        idCell,
        el('td', c.market),
        el('td', c.period),
        (() => {
          const td = el('td');
          td.append(purpose);
          return td;
        })(),
        inputCell,
        el('td', c.prev_title || '—'),
        ref,
        goldCell,
        runCell,
        el('td', score),
      );
      if (c.note) tr.title = c.note;
      body.append(tr);
    }
    table.append(body);
    wrap.append(table);
  }

  function fillCaseSelect() {
    const select = $('compare-case');
    const current = cs.caseId || select.value || 'ENR-20Q2';
    clear(select);
    for (const c of cs.list.cases.filter(
      (x) => (x.split === 'TRAIN' || (x.split === 'VALID' && x.reference_status !== 'locked')) && x.kind === 'report',
    )) {
      const o = el('option', `${c.id} · ${c.market} ${c.period} (${c.purpose_label})`);
      o.value = c.id;
      select.append(o);
    }
    select.value = current;
  }

  function openCompare(caseId, runId) {
    cs.caseId = caseId;
    cs.runId = runId || null;
    changeView('compare');
  }

  async function showCompare() {
    if (!cs.list) await loadCases();
    cs.caseId = cs.caseId || $('compare-case').value || 'ENR-20Q2';
    $('compare-case').value = cs.caseId;
    const c = cs.list.cases.find((x) => x.id === cs.caseId);
    $('compare-title').textContent = `보고서 비교 · ${c.market} ${c.period}`;
    const [gold, drafts] = await Promise.all([
      api(`/api/cases/${cs.caseId}/gold`).catch((e) => ({ error: e.message })),
      api(`/api/cases/${cs.caseId}/drafts`),
    ]);
    renderGold(gold);
    const select = clear($('compare-run'));
    for (const d of drafts) {
      const m = JSON.parse(d.metadata || '{}');
      const o = el(
        'option',
        `${d.condition ? (d.condition === 'main' ? '[검증 주 조건] ' : '[검증 보조 조건] ') : ''}${formatTime(d.created_at)} · ${runText[d.status] || d.status}${m.cost_usd != null ? ` · $${Number(m.cost_usd).toFixed(3)}` : ''}`,
      );
      o.value = d.id;
      select.append(o);
    }
    if (!drafts.length) select.append(el('option', '작성본 없음'));
    if (cs.runId && drafts.some((d) => d.id === cs.runId)) select.value = cs.runId;
    cs.runId = drafts.length ? select.value : null;
    $('compare-write-help').textContent =
      '작성 공급자 · ' +
      (state.status?.llm?.provider?.labels?.[state.status.llm.provider.active] || '기본 설정') +
      ' · 해당 호와 직전 호 정보지, 지침서와 이전 보고서를 사용합니다.';
    const running = drafts.find((d) => d.status === 'running');
    $('compare-write').disabled = Boolean(running);
    if (running) startPoll();
    await showRun();
  }

  function startPoll() {
    if (cs.poll) return;
    cs.poll = setInterval(async () => {
      if (state.view !== 'compare') return;
      const drafts = await api(`/api/cases/${cs.caseId}/drafts`).catch(() => []);
      if (!drafts.some((d) => d.status === 'running')) {
        clearInterval(cs.poll);
        cs.poll = null;
        cs.runId = drafts.length ? drafts[0].id : null;
        await showCompare();
        loadCases().catch(() => {});
      }
    }, 3000);
  }

  async function showRun() {
    const agent = clear($('compare-agent'));
    const score = clear($('compare-score'));
    if (!cs.runId) {
      agent.append(el('p', '아직 작성본이 없습니다. "이 사례 작성 실행"을 누르세요.', 'muted'));
      return;
    }
    const run = await api(`/api/cases/${cs.caseId}/drafts/${cs.runId}`);
    if (run.status === 'running') {
      agent.append(el('p', '작성 중입니다. 끝나면 자동으로 표시합니다.', 'muted'));
      startPoll();
      return;
    }
    if (run.status === 'failed') {
      agent.append(el('p', `작성 실패: ${run.error || ''}`, 'error-text'));
      return;
    }
    cs.inputs = await runInputs(run);
    renderAgent(run);
    const result = await api(`/api/cases/${cs.caseId}/score?run=${cs.runId}`);
    renderScore(result);
  }

  async function runInputs(run) {
    // 5단계 작성본은 그 실행이 실제로 쓴 수치표(2-facts)와 문서(1-collect)로 출처를 연다.
    if (run.writer_version && run.writer_version.startsWith('agent-')) {
      const data = await api(`/api/runs/${run.id}/stages`).catch(() => null);
      if (!data) return null;
      const stage = (name) => (data.stages.find((x) => x.file.includes(name)) || {}).content || {};
      const collect = stage('collect');
      return {
        facts: stage('facts').facts || [],
        documents: collect.documents || [],
        examples: (collect.examples || []).map((id) => ({ case_id: id })),
        blocks: collect.blocks || [],
      };
    }
    return api(`/api/cases/${cs.caseId}/inputs`).catch(() => null);
  }

  function numberChips(sentence, clickable) {
    const wrap = el('span', null, 'num-chips');
    for (const n of sentence.numbers.filter((x) => x.kind === 'quantity')) {
      const chip = el('button', n.raw, 'num-chip' + (n.supported === false ? ' unsupported' : ''));
      chip.type = 'button';
      chip.title = n.supported === false ? '정보지에서 찾지 못한 수치' : n.subject || '';
      if (clickable) chip.addEventListener('click', () => openSentenceSource(sentence));
      else {
        chip.disabled = true;
        chip.dataset.sid = sentence.id;
        chip.dataset.raw = n.raw;
      }
      wrap.append(chip);
    }
    return wrap;
  }

  function sectionBlock(section, clickable, headlines = {}) {
    const box = el('div', null, 'compare-section');
    box.append(
      el('h3', `${section.heading}`),
      badge({ A: 'A 정보지 도출', B: 'B 담당자 판단', C: 'C 내부' }[section.category], 'cat-' + section.category),
    );
    if (section.placeholder) box.append(el('p', section.placeholder, 'muted'));
    const list = el('ul');
    // Agent 요약 줄(□ 소제목 뒤 한 줄): 문장 묶음의 첫 문장 앞에, 판단근거는 맨 앞에 보인다. 채점 대상은 아니다.
    if (section.key === 'judgment' && headlines.judgment)
      list.append(el('li', `□ (종합전망) ${headlines.judgment}`, 'headline-line'));
    for (const s of section.sentences) {
      if (headlines[s.id])
        list.append(el('li', `□ ${s.subheading ? `(${s.subheading}) ` : ''}${headlines[s.id]}`, 'headline-line'));
      const li = el('li');
      if (s.subheading) li.append(el('strong', `(${s.subheading}) `));
      li.append(document.createTextNode(s.text + ' '));
      li.append(numberChips(s, clickable));
      if (clickable && (s.fact_ids.length || s.block_ids.length)) {
        const src = el('button', '출처', 'citation-button');
        src.type = 'button';
        src.addEventListener('click', () => openSentenceSource(s));
        li.append(src);
      }
      list.append(li);
    }
    box.append(list);
    for (const table of section.data_tables || []) box.append(dataTable(table));
    return box;
  }

  function dataTable(table) {
    const wrap = el('div');
    wrap.append(el('p', `${table.title} · 단위 ${table.unit}`, 'field-help'));
    const t = el('table', null, 'forecast-table');
    const head = el('tr');
    head.append(el('th', '구분'));
    for (const y of table.years) head.append(el('th', `’${y.slice(2)}`));
    t.append(head);
    for (const row of table.rows) {
      const tr = el('tr');
      tr.append(el('th', row.label));
      for (const y of table.years) {
        const td = el('td');
        const v = row.values[y];
        if (v && row.page && row.source_id) {
          const b = el('button', v, 'num-chip');
          b.type = 'button';
          b.addEventListener('click', () => {
            const box = clear($('evidence-content'));
            box.append(el('h3', `${row.label} ’${y.slice(2)} = ${v}`, 'evidence-title'));
            box.append(el('p', '정보지 수요 전망표 값을 코드가 소수 첫째 자리로 반올림해 채웠습니다.', 'field-help'));
            showFact(box, {
              id: '',
              label: row.label,
              table: row.table,
              page: row.page,
              issue: row.label.startsWith('직전') ? 'previous_issue' : 'input',
              values: { [y]: v },
              source_id: row.source_id,
            });
          });
          td.append(b);
        } else td.textContent = v || '';
        tr.append(td);
      }
      t.append(tr);
    }
    wrap.append(t);
    return wrap;
  }

  function forecastTable(forecast, clickable) {
    const years = forecast.years;
    const table = el('table', null, 'forecast-table');
    const head = el('tr');
    head.append(el('th', `구분 (${forecast.unit || ''})`));
    for (const y of years) head.append(el('th', `’${y.slice(2)}`));
    table.append(head);
    for (const row of forecast.rows) {
      const tr = el('tr', null, 'cat-row-' + row.category);
      tr.append(
        el('th', `${row.label}${row.group ? ` (${row.group})` : ''}${row.placeholder ? ' · 담당자 입력' : ''}`),
      );
      for (const y of years) {
        const td = el('td');
        const v = row.values[y];
        if (v != null && clickable && row.evidence && row.evidence[y]) {
          const b = el('button', v, 'num-chip');
          b.type = 'button';
          b.addEventListener('click', () => openProjection(row, y));
          td.append(b);
        } else td.textContent = v == null ? '' : v;
        tr.append(td);
      }
      table.append(tr);
    }
    return table;
  }

  function renderGold(gold) {
    const box = clear($('compare-gold'));
    if (gold.error) {
      box.append(el('p', gold.error, 'error-text'));
      return;
    }
    box.append(el('p', `${gold.source_title} · 구조화기 ${gold.structurer_version}`, 'field-help'));
    for (const check of gold.checks)
      box.append(
        el(
          'p',
          `구조화 점검: ${check.detail || check.type}${check.problems ? ' — ' + check.problems.map((p) => p.type).join(', ') : ''}`,
          'warn-text',
        ),
      );
    const sections = [...gold.sections].sort((a, b) => sectionOrder.indexOf(a.key) - sectionOrder.indexOf(b.key));
    for (const s of sections) {
      box.append(sectionBlock(s, false));
      if (s.key === 'price_outlook' && gold.forecast.rows.length) box.append(forecastTable(gold.forecast, false));
    }
  }

  function renderAgent(run) {
    const box = clear($('compare-agent'));
    const report = run.report;
    const m = run.metadata || {};
    box.append(
      el(
        'p',
        `${run.provider} · ${m.model || ''} · ${run.provider === 'terra' ? 'ChatGPT 구독' : '$' + Number(m.cost_usd || 0).toFixed(4)} · ${m.seconds || '?'}초 · 수치 ${m.numbers_checked}개: 인용한 출처 안에서 확인 ${m.cited_numbers ?? '—'}, 정보지 다른 곳에서만 확인 ${m.packet_only_numbers ?? '—'}, 미확인 ${m.unsupported_numbers}. 값 존재 확인이며 대상·기간 일치는 확인하지 않습니다.`,
        'field-help',
      ),
    );
    const links = el('div', null, 'export-links');
    const choices = run.has_group1_review
      ? [
          ...EXPORTS,
          ['1조 기사 반영 검토본', 'format=hwpx&variant=team1'],
          ['기사 미반영 대조본', 'format=hwpx&variant=control'],
        ]
      : EXPORTS;
    for (const [label, query] of choices) {
      if (query.includes('mode=submit') && !run.approval?.approved) continue;
      const a = el('a', label);
      a.href = `/api/cases/${cs.caseId}/drafts/${cs.runId}/export?${query}`;
      links.append(a);
    }
    if (run.approval) {
      const state = run.approval;
      const action = state.approved ? 'withdraw' : 'approve';
      const decide = el('button', state.approved ? '제출 승인 철회' : '제출용 판본 승인');
      decide.disabled = !!state.blocked.length;
      if (decide.disabled) links.append(el('span', state.blocked.join(' · '), 'field-help'));
      decide.onclick = async () => {
        const reason = prompt('검토 사유를 입력하세요.');
        if (!reason?.trim()) return;
        try {
          await api(`/api/cases/${run.case_id}/drafts/${run.id}/decision`, { ...state, reason, action });
          await showRun();
        } catch (e) {
          notice(e.message, true);
        }
      };
      links.append(decide);
    }
    if (run.can_review_group1) {
      const button = el('button', run.has_group1_review ? '1조 기사 비교본 다시 생성' : '1조 기사 비교본 생성');
      button.type = 'button';
      button.addEventListener('click', async () => {
        button.disabled = true;
        button.textContent = '대조·통합 초안 생성 중';
        try {
          await api(`/api/cases/${run.case_id}/drafts/${run.id}/group1`, {});
          if (cs.runId === run.id) await showRun();
        } catch (err) {
          notice(err.message, true);
          button.disabled = false;
          button.textContent = '1조 기사 비교본 다시 생성';
        }
      });
      links.append(button);
    }
    box.append(links);
    if (report.inputs?.playbook)
      box.append(
        el(
          'p',
          '작성 지침서 ' +
            report.inputs.playbook +
            ' · 이전 보고서 ' +
            (report.inputs.examples?.join(', ') || '예시 없음') +
            ' · 전분기 ' +
            (report.inputs.previous_report?.case_id || '없음'),
          'field-help',
        ),
      );
    if (cs.inputs)
      $('compare-inputs').textContent =
        `입력: ${cs.inputs.documents.map((d) => `${d.title}(${d.use === 'input' ? '해당 호' : '직전 호'})`).join(', ')} · 예시 ${cs.inputs.examples.map((e) => e.case_id).join(', ')} · 정보지 표 수치 ${cs.inputs.facts.length}개 · 요약 문단 ${cs.inputs.blocks.length}개`;
    for (const s of report.sections) {
      box.append(sectionBlock(s, true, report.headlines || {}));
      if (s.key === 'price_outlook') {
        box.append(forecastTable(report.forecast, true));
        for (const row of report.forecast.rows)
          if (row.basis && !Object.keys(row.values).length)
            box.append(el('p', '담당자 전망 보류 사유 · ' + row.basis, 'field-help'));
      }
    }
  }

  function factById(id) {
    return cs.inputs ? cs.inputs.facts.find((f) => f.id === id) : null;
  }

  function showFact(box, fact) {
    const card = el('div', null, 'fact-card');
    card.append(el('strong', `${fact.id} · ${fact.label}`));
    card.append(
      el('div', `${fact.table} · PDF ${fact.page}쪽 · ${fact.issue === 'input' ? '해당 호' : '직전 호'}`, 'field-help'),
    );
    card.append(
      el(
        'div',
        Object.entries(fact.values)
          .map(([k, v]) => `${k}: ${v}`)
          .join('  '),
        'evidence-quote',
      ),
    );
    if (fact.line) card.append(el('pre', fact.line, 'fact-line'));
    const doc = cs.inputs.documents.find((d) => d.id === fact.source_id);
    const actions = el('div', null, 'evidence-actions');
    const preview = el('button', '원문 쪽 보기');
    preview.addEventListener('click', () => {
      preview.disabled = true;
      const image = el('img', null, 'page-preview');
      image.alt = `${doc ? doc.title : fact.source_id} ${fact.page}쪽`;
      image.src = `/api/documents/${fact.source_id}/page?number=${fact.page}`;
      actions.after(image);
    });
    const file = el('a', '원문 PDF 열기');
    file.href = `/api/documents/${fact.source_id}/file#page=${fact.page}`;
    file.target = '_blank';
    file.rel = 'noopener';
    actions.append(preview, file);
    card.append(actions);
    box.append(card);
  }

  function openSentenceSource(sentence) {
    if (sentence.fact_ids.length && cs.inputs) {
      const box = clear($('evidence-content'));
      box.append(el('h3', '정보지 표 수치', 'evidence-title'));
      box.append(el('p', sentence.text, 'field-help'));
      for (const id of sentence.fact_ids) {
        const fact = factById(id);
        if (fact) showFact(box, fact);
      }
      for (const id of sentence.block_ids) {
        const b = el('button', `문단 ${id.slice(-6)} 열기`, 'citation-button');
        b.addEventListener('click', () => openEvidence(id));
        box.append(b);
      }
    } else if (sentence.block_ids.length) openEvidence(sentence.block_ids[0]);
  }

  function openProjection(row, year) {
    const e = row.evidence[year];
    const box = clear($('evidence-content'));
    box.append(el('h3', `${row.label} ’${year.slice(2)} = ${row.values[year]}`, 'evidence-title'));
    box.append(
      el('p', `정보지 표 값 ${e.raw}를 코드가 반올림(HALF_UP)해 채웠습니다. 모델이 옮긴 값이 아닙니다.`, 'field-help'),
    );
    showFact(box, {
      id: '',
      label: row.label,
      table: e.table,
      page: e.page,
      issue: 'input',
      values: { [year]: e.raw },
      source_id: e.source_id,
    });
  }

  function renderScore(result) {
    const box = clear($('compare-score'));
    const grid = el('div', null, 'usage-metrics');
    const metric = (t, v, n) => {
      const card = el('div', null, 'usage-metric');
      card.append(el('span', t, 'small-label'), el('strong', v), el('small', n));
      grid.append(card);
    };
    metric(
      '항목 충족률',
      pct(result.coverage.rate),
      `${result.coverage.covered.length} / ${result.coverage.expected.length} 항목`,
    );
    metric('A영역 수치 일치율', pct(result.numbers.rate), `${result.numbers.matched} / ${result.numbers.expected}개`);
    if (result.numbers.sentences)
      metric(
        '문장 수치 / 표 칸',
        `${pct(result.numbers.sentences.rate)} / ${pct(result.numbers.tables.rate)}`,
        `모델이 쓴 문장 ${result.numbers.sentences.matched}/${result.numbers.sentences.expected} · 코드가 채운 표 ${result.numbers.tables.matched}/${result.numbers.tables.expected}`,
      );
    metric(
      'UxC 전망표 일치율',
      pct(result.forecast_uxc.rate),
      `${result.forecast_uxc.matched} / ${result.forecast_uxc.cells}칸`,
    );
    const unsupported = result.unsupported_numbers ? result.unsupported_numbers.count : null;
    metric(
      '근거 없는 수치',
      unsupported == null ? '—' : `${unsupported}개`,
      '정보지에서 값을 찾지 못한 수치(값 존재만 확인)',
    );
    box.append(grid);
    // 사람 보고서 수치에 판정 표시: 일치(초록) / Agent에 없음(빨강)
    for (const d of result.numbers.details) {
      for (const chip of document.querySelectorAll(`#compare-gold .num-chip[data-sid="${d.sentence_id}"]`)) {
        if (chip.dataset.raw === d.raw) chip.classList.add(d.matched ? 'gold-match' : 'gold-miss');
      }
    }
    // 전망표 나란히 보기: 사람 / Agent / 차이
    const rows = result.forecast_uxc.rows;
    if (rows.length || result.manager.length) {
      const years = [
        ...new Set(rows.flatMap((r) => r.cells.map((c) => c.year)).concat(result.manager.flatMap((m) => m.years))),
      ].sort();
      const t = el('table', null, 'forecast-table');
      const head = el('tr');
      head.append(el('th', '행 (사람 / Agent)'));
      for (const y of years) head.append(el('th', `’${y.slice(2)}`));
      t.append(head);
      for (const r of rows) {
        const tr = el('tr');
        tr.append(el('th', `${r.source}${r.group ? ` (${r.group})` : ''}`));
        for (const y of years) {
          const c = r.cells.find((x) => x.year === y);
          tr.append(
            el(
              'td',
              c ? `${c.reference} / ${c.candidate ?? '—'}` : '',
              c ? (c.matched ? 'cell-match' : 'cell-miss') : '',
            ),
          );
        }
        t.append(tr);
      }
      for (const m of result.manager) {
        const tr = el('tr');
        tr.append(el('th', `담당자 전망 오차(Agent−사람)${m.group ? ` (${m.group})` : ''}`));
        for (const y of years) tr.append(el('td', m.errors[y] ?? ''));
        t.append(tr);
      }
      box.append(el('h3', '전망표 연도별 비교'), t);
    }
    for (const m of result.manager) {
      box.append(
        el(
          'p',
          `담당자 전망${m.group ? ` (${m.group})` : ''}: 연도별 평균 절대 오차 ${m.mean_abs_error ?? '—'}, 전년 대비 방향 일치 ${m.direction_agree} / ${m.direction_total}. 오차(Agent−사람): ${Object.entries(
            m.errors,
          )
            .map(([y, e]) => `’${y.slice(2)} ${e}`)
            .join(', ')}`,
        ),
      );
    }
    const table = el('table', null, 'score-table');
    const head = el('tr');
    for (const t of ['항목', '사람 보고서 수치', '대상', 'Agent 수치', '판정']) head.append(el('th', t));
    table.append(head);
    for (const d of result.numbers.details) {
      const tr = el('tr', null, d.matched ? 'match' : 'miss');
      tr.append(
        el('td', d.section),
        el('td', d.raw),
        el('td', d.subject || ''),
        el('td', d.candidate_raw || ''),
        el('td', d.matched ? '일치' : '없음'),
      );
      table.append(tr);
    }
    const details = el('details', null, 'provenance');
    details.append(
      el('summary', `수치별 판정 ${result.numbers.details.length}개와 허용 규칙`),
      table,
      el('pre', result.rules),
    );
    box.append(details);
  }

  async function write() {
    const button = $('compare-write');
    button.disabled = true;
    try {
      const provider = (await api('/api/llm/provider?probe=0')).active;
      if (!writerNotice(provider, cs.caseId)) {
        button.disabled = false;
        return;
      }
      const res = await api(`/api/cases/${cs.caseId}/write`, { provider });
      cs.runId = res.run_id;
      notice(`작성을 시작했습니다(${res.provider}). 끝나면 자동으로 표시합니다.`);
      await showCompare();
    } catch (e) {
      notice(e.message, true);
      button.disabled = false;
    }
  }

  function init() {
    $('refresh-cases').addEventListener('click', () => loadCases().catch((e) => notice(e.message, true)));
    $('cases-market').addEventListener('change', renderTable);
    $('cases-split').addEventListener('change', renderTable);
    $('compare-case').addEventListener('change', () => {
      cs.caseId = $('compare-case').value;
      cs.runId = null;
      showCompare().catch((e) => notice(e.message, true));
    });
    $('compare-run').addEventListener('change', () => {
      cs.runId = $('compare-run').value;
      showRun().catch((e) => notice(e.message, true));
    });
    $('compare-write').addEventListener('click', write);
  }

  window.khmpCases = { loadCases, showCompare, openCompare };
  init();
})();
