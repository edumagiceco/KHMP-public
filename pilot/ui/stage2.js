'use strict';
// 2단계 화면: 작성 지침서 / 보고서 작성(5단계 진행) / 조정 기록. app.js의 $, el, clear, api, notice, changeView를 쓴다.
(function () {
  const EXPORTS = [
    ['한글 검토용(HWPX)', 'format=hwpx&mode=review'],
    ['한글 제출용(HWPX)', 'format=hwpx&mode=submit'],
    ['한글 제출용(HWP·시험)', 'format=hwp&mode=submit'],
    ['Markdown', 'format=md'],
    ['HTML', 'format=html'],
    ['JSON', 'format=json'],
  ];
  const codes = { 농축: 'ENR', 정광: 'URA', 변환: 'CNV' };
  const runLabel = { running: '작성 중', done: '완료', failed: '중단' };
  const st = { book: null, writeCase: null, writeRun: null, poll: null };
  const pct = (v) => (v == null ? '—' : `${Math.round(v * 1000) / 10}%`);

  function markdown(box, text) {
    // 화면 표시용 간단 렌더러: 제목, 목록, 표. 원문 HTML은 넣지 않는다(textContent만 사용).
    clear(box);
    let table = null;
    for (const line of text.split('\n')) {
      if (line.startsWith('|')) {
        const cells = line
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());
        if (cells.every((c) => /^-+$/.test(c))) continue;
        if (!table) {
          table = el('table', null, 'score-table');
          box.append(table);
        }
        const tr = el('tr');
        for (const c of cells) tr.append(el(table.rows.length ? 'td' : 'th', c));
        table.append(tr);
        continue;
      }
      table = null;
      if (line.startsWith('# ')) box.append(el('h2', line.slice(2)));
      else if (line.startsWith('## ')) box.append(el('h3', line.slice(3)));
      else if (line.startsWith('- ')) box.append(el('p', '• ' + line.slice(2), 'md-item'));
      else if (line.trim()) box.append(el('p', line));
    }
  }

  async function playbookView(versionId) {
    const market = $('playbook-market').value;
    const data = await api(`/api/playbooks/${codes[market]}` + (versionId ? `?version=${versionId}` : ''));
    st.book = data;
    $('playbook-badge').textContent =
      `v${data.book.version} · ${data.record.origin === 'edited' ? '사람/Claude 편집' : '코드 생성'}`;
    markdown($('playbook-body'), data.book.markdown);
    $('playbook-text').value = data.book.markdown;
    for (const id of ['playbook-version', 'playbook-diff']) {
      const select = $(id);
      const keep = select.value;
      clear(select);
      if (id === 'playbook-diff') select.append(Object.assign(el('option', '비교 안 함'), { value: '' }));
      for (const h of data.history) {
        const o = el(
          'option',
          `v${h.version} · ${h.origin === 'edited' ? '편집' : '생성'} · ${h.created_by} · ${h.note}`,
        );
        o.value = h.id;
        select.append(o);
      }
      select.value = id === 'playbook-version' ? data.record.id : keep;
    }
    const side = clear($('playbook-side'));
    side.append(
      el('p', `재료: ${data.book.materials.join(', ')} · 예시: ${data.book.examples.join(', ')}`, 'field-help'),
    );
    side.append(
      el(
        'p',
        `전망 조정: ${data.book.adjustment.reproducible ? '기간별 UxC Mid 비율로 기준선 계산' : '재현 불가(근거 서술만)'}`,
        'field-help',
      ),
    );
    const table = el('table', null, 'score-table');
    const head = el('tr');
    for (const t of ['사례', '항목', '보고서 수치', '정보지 위치']) head.append(el('th', t));
    table.append(head);
    for (const c of data.cases) {
      for (const n of c.numbers.filter((x) => ['market', 'supply_demand'].includes(x.section))) {
        const w = n.where;
        const where = !w
          ? '정보지 밖'
          : w.kind === 'table'
            ? `표 ${w.table} · ${w.label} · ${w.page}쪽`
            : `문단 ${w.section} · ${w.page}쪽`;
        const tr = el('tr', null, w ? 'match' : 'miss');
        tr.append(el('td', c.case_id), el('td', n.section), el('td', n.raw), el('td', where));
        table.append(tr);
      }
    }
    const details = el('details');
    details.append(el('summary', '사례별 출처 대응표(지침용 보고서 수치 → 정보지)'), table);
    side.append(details);
    await showDiff();
  }

  async function showDiff() {
    const a = $('playbook-diff').value;
    const b = st.book ? st.book.record.id : '';
    if (!a || a === b) {
      $('playbook-diff-text').textContent = '비교할 버전을 고르세요.';
      return;
    }
    const data = await api(`/api/playbooks-diff?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`);
    $('playbook-diff-text').textContent = data.diff || '차이 없음';
  }

  async function savePlaybook(event) {
    event.preventDefault();
    try {
      const market = $('playbook-market').value;
      const res = await api(`/api/playbooks/${codes[market]}`, {
        markdown: $('playbook-text').value,
        editor: $('playbook-editor').value,
        note: $('playbook-note').value,
      });
      notice(`지침서 v${res.version}로 저장했습니다. 다음 작성부터 적용됩니다.`);
      await playbookView();
    } catch (e) {
      notice(e.message, true);
    }
  }

  function writerState() {
    const provider = $('write-provider').value;
    const box = clear($('write-access'));
    if (provider === 'terra') {
      box.append(
        writerAuth(st.provider, writerState),
        el('span', '작성 지침서, 이전 보고서 예시, 정보지 문단과 수치를 ChatGPT로 보냅니다. 구독 한도가 적용됩니다.'),
      );
    } else
      box.append(
        el(
          'span',
          provider === 'local'
            ? '설정된 사내 모델에서 작성합니다.'
            : 'Anthropic API 키와 사용 가능한 비용 한도가 필요합니다.',
        ),
      );
    $('write-start').disabled =
      !st.writeCase || st.running || (provider === 'terra' && st.provider.terra !== 'ChatGPT 인증됨');
  }
  async function writeView() {
    const [list, settings] = await Promise.all([api('/api/cases'), api('/api/llm/provider?probe=0')]);
    st.provider = settings;
    $('report-demo-link').hidden = !settings.report_demo;
    $('write-provider').value = settings.active;
    $('write-provider').querySelector('[value="terra"]').disabled = settings.terra === '로컬 접속 전용';
    const select = $('write-case');
    const eligible = list.cases.filter((x) => ['TRAIN', 'NEW'].includes(x.split) && x.kind === 'report');
    const latest = eligible
      .filter((c) => c.latest_run)
      .sort((a, b) => b.latest_run.created_at.localeCompare(a.latest_run.created_at))[0];
    const keep = st.writeCase || select.value || latest?.id || 'ENR-20Q4';
    clear(select);
    for (const c of eligible) {
      const o = el(
        'option',
        `${c.id} · ${c.market} ${c.period} (${c.split === 'NEW' ? '신규 작성 시연' : c.purpose_label})`,
      );
      o.value = c.id;
      select.append(o);
    }
    select.value = [...select.options].some((o) => o.value === keep) ? keep : select.options[0]?.value || '';
    st.writeCase = select.value;
    $('write-compare').disabled = !st.writeCase;
    if (!st.writeCase) {
      clear($('write-run'));
      clear($('write-stages'));
      clear($('write-detail')).append(
        el('p', '작성 가능한 사례가 없습니다. 먼저 합성 사례 또는 승인된 입력 자료를 준비하세요.'),
      );
      writerState();
      return;
    }
    await loadWriteRuns();
  }

  async function loadWriteRuns() {
    const selected = st.writeCase;
    const drafts = await api(`/api/cases/${selected}/drafts`);
    if (st.writeCase !== selected) return;
    const agentRuns = drafts.filter((d) => d.writer_version.startsWith('agent-'));
    const select = clear($('write-run'));
    for (const d of agentRuns) {
      const m = JSON.parse(d.metadata || '{}');
      const usage =
        d.provider === 'terra'
          ? 'Terra · 구독'
          : d.provider === 'local'
            ? '로컬 LLM'
            : 'Anthropic · $' + Number(m.cost_usd || 0).toFixed(3);
      const o = el('option', formatTime(d.created_at) + ' · ' + (runLabel[d.status] || d.status) + ' · ' + usage);
      o.value = d.id;
      select.append(o);
    }
    if (!agentRuns.length) select.append(el('option', '5단계 작성 기록 없음'));
    if (st.writeRun && agentRuns.some((d) => d.id === st.writeRun)) select.value = st.writeRun;
    st.writeRun = agentRuns.length ? select.value : null;
    st.running = agentRuns.some((d) => d.status === 'running');
    writerState();
    await showStages();
  }

  async function showStages() {
    const list = clear($('write-stages'));
    const detail = clear($('write-detail'));
    if (!st.writeRun) {
      detail.append(el('p', '이 사례의 5단계 작성 기록이 없습니다.', 'field-help'));
      return;
    }
    const current = st.writeRun;
    const data = await api(`/api/runs/${current}/stages`);
    if (current !== st.writeRun) return;
    const meta = typeof data.run.metadata === 'string' ? JSON.parse(data.run.metadata) : data.run.metadata || {};
    const done = new Set((meta.stages || []).map((s) => s.stage));
    const names = {
      collect: '자료 수집',
      facts: '수치표 작성',
      sections: '항목별 작성',
      forecast: '가격 전망',
      assemble: '조립·자체 점검',
    };
    for (const key of Object.keys(names)) {
      const info = (meta.stages || []).find((s) => s.stage === key);
      const state = done.has(key)
        ? 'done'
        : data.run.status === 'running'
          ? 'waiting'
          : data.run.status === 'failed'
            ? 'failed'
            : 'waiting';
      const card = el('div', null, 'stage-card ' + state);
      card.append(
        el('strong', names[key]),
        el(
          'small',
          info
            ? data.run.provider === 'terra'
              ? info.seconds + '초'
              : `${info.seconds}초 · $${Number(info.cost_usd || 0).toFixed(4)}`
            : state === 'failed'
              ? '중단'
              : '대기',
        ),
      );
      list.append(card);
    }
    detail.append(
      el(
        'p',
        `${runLabel[data.run.status] || data.run.status} · ${meta.seconds != null ? meta.seconds + '초 · ' : ''}지침서 ${meta.playbook || ''} · ${meta.agent_version || ''}/${meta.prompt_version || ''} · ${data.run.provider === 'terra' ? 'GPT-6.1 Terra · ChatGPT 구독' + (meta.subscription_calls ? ' ' + meta.subscription_calls + '회' : '') : '합계 $' + Number(meta.cost_usd || 0).toFixed(4)}${meta.memorization_check ? ' · 지침서 재료 사례(외움 확인용)' : ''}${data.run.error ? ' · ' + data.run.error : ''}`,
        'field-help',
      ),
    );
    if (data.run.status === 'done' && meta.numbers_checked != null) {
      const summary = el('div', null, 'writer-verification');
      summary.append(
        el('strong', '본문 수치 ' + meta.numbers_checked + '개 검사'),
        el('span', '인용 근거 확인 ' + meta.cited_numbers + '개'),
        el('span', '다른 자료에서 확인 ' + meta.packet_only_numbers + '개'),
        el('span', '미확인 ' + meta.unsupported_numbers + '개'),
      );
      detail.append(summary);
    }
    if (data.run.status === 'done') {
      const links = el('div', null, 'export-links');
      for (const [label, query] of EXPORTS) {
        if (query.includes('mode=submit') && !data.run.approval?.approved) continue;
        const a = el('a', label);
        a.href = `/api/cases/${data.run.case_id}/drafts/${data.run.id}/export?${query}`;
        links.append(a);
      }
      detail.append(links);
    }
    for (const s of data.stages) {
      const box = el('details', null, 'provenance');
      const c = s.content;
      let summary = s.file;
      if (c.blocks)
        summary += ` · 문단 ${c.blocks.length}개, 예시 ${c.examples.join(', ')}, 전분기 ${c.previous_report ? c.previous_report.case_id + '(' + (c.previous_report.source === 'agent' ? 'Agent' : '사람') + ')' : '없음'}`;
      if (c.facts)
        summary += ` · 수치 ${c.facts.length}개, 연도 ${c.years.length}개${c.demand_compare ? ', 수요 비교표' : ''}`;
      if (c.self_check)
        summary += ` · 수치 ${c.self_check.numbers_checked}개, 1차 미확인 ${c.self_check.first_pass_unsupported.length} → 최종 ${c.self_check.unsupported.length}`;
      if (c.output?.sections) summary += ' · 시장 동향, 수요·공급, 시사점';
      if (c.output?.manager_forecast)
        summary += ' · 담당자 전망 ' + c.output.manager_forecast.values.length + '개 연도';
      box.append(el('summary', summary), el('pre', JSON.stringify(c, null, 1).slice(0, 20000)));
      detail.append(box);
    }
    if (data.run.status === 'running' && !st.poll) {
      st.poll = setInterval(async () => {
        if (state.view !== 'write') return;
        const again = await api(`/api/runs/${st.writeRun}/stages`).catch(() => null);
        if (!again || again.run.status !== 'running') {
          clearInterval(st.poll);
          st.poll = null;
          if (again) {
            await loadWriteRuns();
            return;
          }
        }
        await showStages();
      }, 3000);
    }
  }

  async function startWrite() {
    if (!writerNotice($('write-provider').value, st.writeCase)) return;
    $('write-start').disabled = true;
    try {
      const res = await api(`/api/cases/${st.writeCase}/write`, { provider: $('write-provider').value });
      st.writeRun = res.run_id;
      notice('5단계 작성을 시작했습니다. 단계마다 표시합니다.');
      await loadWriteRuns();
    } catch (e) {
      notice(e.message, true);
      writerState();
    }
  }

  async function tuningView() {
    const rows = await api('/api/tuning');
    const wrap = clear($('tuning-table'));
    if (!rows.length) {
      wrap.append(el('p', '조정 기록이 없습니다. python -m pilot tune --note "..."로 실행합니다.', 'muted'));
      return;
    }
    const cases = [...new Set(rows.flatMap((r) => r.results.map((x) => x.case_id)))];
    for (const metric of [
      ['sentence_numbers', '문장 수치 일치(모델이 쓴 문장)'],
      ['table_numbers', '표 칸 수치 일치(코드가 채운 표)'],
      ['numbers', 'A영역 수치 일치율(합계)'],
      ['forecast_uxc', 'UxC 전망표 일치율'],
      ['manager_mae', '담당자 전망 평균 오차'],
      ['unsupported', '근거 없는 수치(최종, 1·2차는 당시 점검 기준)'],
      ['coverage', '항목 충족률'],
    ]) {
      wrap.append(el('h3', metric[1]));
      const table = el('table', null, 'score-table');
      const head = el('tr');
      head.append(el('th', '반복'), el('th', '지침서·프롬프트'), el('th', '비용'));
      for (const c of cases) head.append(el('th', c));
      table.append(head);
      for (const r of rows) {
        const tr = el('tr');
        tr.append(
          el('td', `${r.number}차`),
          el('td', `${Object.values(r.playbooks).join(', ')} · ${r.prompt_version}`),
          el('td', `$${Number(r.cost_usd).toFixed(3)}`),
        );
        for (const c of cases) {
          const x = r.results.find((y) => y.case_id === c);
          let v = x ? x[metric[0]] : null;
          if (x && x.status !== 'done') v = '실패';
          else if (['numbers', 'forecast_uxc', 'coverage'].includes(metric[0]))
            v = pct(v) + (metric[0] === 'numbers' && x ? ` (${x.numbers_matched}/${x.numbers_expected})` : '');
          tr.append(el('td', v == null ? '—' : String(v)));
        }
        table.append(tr);
      }
      wrap.append(table);
    }
    const notes = el('ul');
    for (const r of rows) notes.append(el('li', `${r.number}차: ${r.note}`));
    wrap.append(el('h3', '반복별 변경 내용'), notes);
  }

  function init() {
    $('playbook-market').addEventListener('change', () => playbookView().catch((e) => notice(e.message, true)));
    $('playbook-version').addEventListener('change', () =>
      playbookView($('playbook-version').value).catch((e) => notice(e.message, true)),
    );
    $('playbook-diff').addEventListener('change', () => showDiff().catch((e) => notice(e.message, true)));
    $('playbook-form').addEventListener('submit', savePlaybook);
    $('write-case').addEventListener('change', () => {
      st.writeCase = $('write-case').value;
      st.writeRun = null;
      loadWriteRuns().catch((e) => notice(e.message, true));
    });
    $('write-run').addEventListener('change', () => {
      st.writeRun = $('write-run').value;
      showStages().catch((e) => notice(e.message, true));
    });
    $('write-provider').addEventListener('change', () => {
      if (st.provider) writerState();
    });
    $('write-start').addEventListener('click', startWrite);
    $('write-compare').addEventListener('click', () => {
      if (window.khmpCases) window.khmpCases.openCompare(st.writeCase, st.writeRun);
    });
    $('refresh-tuning').addEventListener('click', () => tuningView().catch((e) => notice(e.message, true)));
  }

  window.khmpStage2 = { playbook: () => playbookView(), write: writeView, tuning: tuningView };
  init();
})();
