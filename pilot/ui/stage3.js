'use strict';
// 3단계 화면: 검증 결과 / 전문가 평가. app.js의 $, el, clear, api, notice, changeView를 쓴다.
(function () {
  const ev = { session: null, caseId: null };
  const pct = (v) => (v == null ? '—' : `${Math.round(v * 1000) / 10}%`);

  function table(headers, rows) {
    const t = el('table', null, 'score-table');
    const head = el('tr');
    for (const h of headers) head.append(el('th', h));
    t.append(head);
    for (const r of rows) {
      const tr = el('tr');
      for (const c of r)
        tr.append(
          c instanceof Node
            ? (() => {
                const td = el('td');
                td.append(c);
                return td;
              })()
            : el('td', c == null ? '—' : String(c)),
        );
      t.append(tr);
    }
    return t;
  }

  async function validationView() {
    const data = await api('/api/validation');
    const box = clear($('validation-body'));
    const st = data.status;
    const f = st.freeze;
    box.append(
      el(
        'p',
        `기준 고정 ${f.frozen ? f.id : '없음'}${f.differences && f.differences.length ? ' · 고정 후 변경됨: ' + f.differences.join('; ') : ''} · 주 조건 작성 ${st.main_done}/${st.total}건 · 검증 보고서 ${st.opened ? '열람 ' + st.opened.opened_at.slice(0, 19) + ' (마지막 작성 ' + st.opened.last_run_finished_at.slice(0, 19) + ' 뒤)' : '잠금'}`,
        'field-help',
      ),
    );
    if (f.note && f.note.includes('블라인드 아님'))
      box.append(
        el(
          'p',
          `주의: 이 작성 기준은 검증 보고서를 연 뒤에 고정한 것이라 블라인드 결과가 아닙니다. 메모: ${f.note}`,
          'field-help',
        ),
      );
    const agg = data.aggregate;
    if (agg.groups && agg.groups.condition) {
      const cards = el('div', null, 'usage-metrics');
      const main = agg.headline || {};
      box.append(el('p', `대표 수치 기준: ${agg.headline_basis}. 다른 조건은 아래 표에서 따로 봅니다.`, 'field-help'));
      for (const [t, v, n] of [
        ['문장 수치 일치(모델)', pct(main.sentence_rate), main.sentence_numbers],
        ['코드 작성 표 칸 일치', pct(main.table_rate), main.table_numbers],
        [
          'UxC 전망표(Agent가 만든 행)',
          pct(main.uxc_own_mean),
          `사람 표 전체 ${pct(main.uxc_mean)} · ${main.n || 0}건`,
        ],
        ['항목 충족률', pct(main.coverage_mean), '사람 보고서 항목 중 Agent에도 있는 비율'],
        ['담당자 전망 평균 오차', main.manager_mae_mean ?? '—', `방향 일치 ${main.direction || '—'}`],
        ['근거 없는 수치', main.unsupported ?? '—', '값 존재 확인 기준'],
      ]) {
        const c = el('div', null, 'usage-metric');
        c.append(el('span', t, 'small-label'), el('strong', String(v)), el('small', n || ''));
        cards.append(c);
      }
      box.append(cards);
      for (const [key, title] of [
        ['condition', '조건별'],
        ['market', '분야별'],
        ['year', '연도별'],
        ['purpose', '주 검증 / 보조 검증별'],
      ]) {
        box.append(el('h3', title));
        box.append(
          table(
            [
              '구분',
              '건수',
              '항목 충족',
              '문장 수치',
              '표 칸',
              'UxC(Agent 행)',
              'UxC(사람 표 전체)',
              'Agent에 없는 UxC 행',
              '담당자 오차',
              '방향',
              '근거 없음',
            ],
            Object.entries(agg.groups[key]).map(([k, g]) => [
              k,
              g.n,
              pct(g.coverage_mean),
              `${g.sentence_numbers} (${pct(g.sentence_rate)})`,
              `${g.table_numbers} (${pct(g.table_rate)})`,
              pct(g.uxc_own_mean),
              pct(g.uxc_mean),
              g.uxc_missing_rows,
              g.manager_mae_mean,
              g.direction,
              g.unsupported,
            ]),
          ),
        );
      }
      box.append(el('h3', '대체 가능한 항목 / 사람이 써야 하는 항목'));
      box.append(
        table(
          ['항목', '구분', '측정', '판정', '근거'],
          agg.replaceable.map((r) => [r.item, r.area, r.measure, r.verdict, r.basis]),
        ),
      );
    } else
      box.append(
        el('p', '아직 채점 결과가 없습니다. 주 조건 검증 작성 → 열람 → 구조화 → 채점 순서로 진행합니다.', 'muted'),
      );
    box.append(el('h3', '사례별 결과'));
    const scores = {};
    for (const r of agg.rows || []) scores[`${r.case_id}|${r.condition}`] = r;
    box.append(
      table(
        [
          '사례',
          '분야',
          '기간',
          '구분',
          '주 조건',
          '문장 수치',
          'UxC',
          '담당자 오차',
          '보조 조건',
          '보조 문장 수치',
          '',
        ],
        st.cases.map((c) => {
          const m = scores[`${c.case_id}|main`] || {};
          const h = scores[`${c.case_id}|human_prev`] || {};
          const link = el('button', '비교', 'quiet');
          link.disabled = !(st.opened && c.main && c.main.status === 'done');
          link.addEventListener('click', () => window.khmpCases.openCompare(c.case_id, c.main.run_id));
          return [
            c.case_id,
            c.market,
            c.period,
            c.purpose === 'aux' ? '보조 검증(발췌본)' : '주 검증',
            c.main ? `${c.main.status}${c.main.attempts > 1 ? ` (시도 ${c.main.attempts})` : ''}` : '대기',
            m.sentence_numbers,
            m.forecast_uxc == null ? '—' : pct(m.forecast_uxc),
            m.manager_mae,
            c.human_prev ? c.human_prev.status : '—',
            h.sentence_numbers,
            link,
          ];
        }),
      ),
    );
    await compareSection(box);
    const ex = data.experts;
    box.append(el('h3', `전문가 평가 집계 (${ex.reviews}건, 평가자 ${ex.reviewers.join(', ') || '없음'})`));
    if (ex.reviews)
      box.append(
        table(
          ['항목', 'Agent: 그대로/수정/불가', 'Agent 수정 시간', '사람: 그대로/수정/불가', '사람 수정 시간'],
          ex.items.map((i) => [
            i.name,
            `${i.agent['그대로 사용']}/${i.agent['수정 후 사용']}/${i.agent['사용 불가']}`,
            i.agent['평균 수정 시간(분)'],
            `${i.human['그대로 사용']}/${i.human['수정 후 사용']}/${i.human['사용 불가']}`,
            i.human['평균 수정 시간(분)'],
          ]),
        ),
      );
    else box.append(el('p', '아직 저장된 전문가 평가가 없습니다. 전문가 평가 탭에서 입력합니다.', 'muted'));
  }

  async function compareSection(box) {
    const cmp = await api('/api/validation/compare').catch(() => null);
    if (!cmp) return;
    box.append(el('h3', '공급자 비교: Anthropic Sonnet 5.5 vs 로컬 LLM (같은 고정 기준, 주 검증)'));
    const p = cmp.providers;
    const cols = ['main', 'main_local'];
    const fmt = (h, key) => {
      if (!h) return '실행 안 함';
      const v = h[key];
      if (v == null) return '—';
      if (['sentence_rate', 'table_rate', 'uxc_own_mean'].includes(key)) return pct(v);
      if (key === 'cost_usd') return `$${Number(v).toFixed(3)}`;
      if (key === 'seconds_mean') return `${v}초`;
      return String(v);
    };
    const rows = [
      ['건수', 'n'],
      ['문장 수치 일치', 'sentence_rate'],
      ['코드 작성 표 칸', 'table_rate'],
      ['UxC 전망표(Agent 행)', 'uxc_own_mean'],
      ['담당자 전망 평균 오차', 'manager_mae_mean'],
      ['근거 없는 수치', 'unsupported'],
      ['비용 합계', 'cost_usd'],
      ['1건 평균 시간', 'seconds_mean'],
    ].map(([label, key]) => [label, ...cols.map((c) => fmt(p[c], key))]);
    for (const m of ['농축', '정광', '변환'])
      rows.push([`UxC 전망표 · ${m}`, ...cols.map((c) => (p[c] ? pct(p[c].by_market_uxc[m]) : '실행 안 함'))]);
    box.append(table(['지표', cmp.labels.main, cmp.labels.main_local], rows));
    box.append(
      el(
        'p',
        '로컬 LLM은 비용이 0이고, 같은 지침서·프롬프트·코드로 모델만 바꿨습니다. UxC 전망표는 코드가 정보지 표에서 채우므로 두 공급자가 같습니다. 모델 차이는 문장 수치·근거 없는 수치·담당자 전망에서 봅니다. 실패한 사례는 아래 사례별 표의 상태로 보입니다.',
        'field-help',
      ),
    );
    box.append(
      table(
        [
          '사례',
          '분야',
          'Anthropic 상태',
          'Anthropic 문장',
          'Anthropic UxC',
          'Anthropic 담당자 오차',
          '로컬 상태',
          '로컬 문장',
          '로컬 UxC',
          '로컬 담당자 오차',
        ],
        cmp.cases.map((c) => [
          c.case_id,
          c.market,
          c.main_status || '—',
          c.main ? c.main.sentence_numbers : '—',
          c.main && c.main.forecast_uxc_own != null ? pct(c.main.forecast_uxc_own) : '—',
          c.main ? c.main.manager_mae : '—',
          c.main_local_status || '실행 안 함',
          c.main_local ? c.main_local.sentence_numbers : '—',
          c.main_local && c.main_local.forecast_uxc_own != null ? pct(c.main_local.forecast_uxc_own) : '—',
          c.main_local ? c.main_local.manager_mae : '—',
        ]),
      ),
    );
    if (cmp.freezes.length) {
      box.append(el('h3', '고정 기준 간 비교 (주 조건 · 주 검증, 같은 채점기). 건수가 다르면 직접 비교할 수 없습니다'));
      box.append(
        table(
          [
            '기준 고정',
            '일시',
            '건수',
            '문장 수치',
            '표 칸',
            'UxC(Agent 행)',
            'UxC 농축/정광/변환',
            '담당자 오차',
            '근거 없음',
            '비용',
            '메모',
          ],
          cmp.freezes.map((f) => [
            f.freeze_id + (f.active ? ' (현재)' : ''),
            f.created_at.slice(0, 16),
            f.main ? f.main.n : '—',
            f.main ? pct(f.main.sentence_rate) : '—',
            f.main ? pct(f.main.table_rate) : '—',
            f.main ? pct(f.main.uxc_own_mean) : '—',
            f.main ? ['농축', '정광', '변환'].map((m) => pct(f.main.by_market_uxc[m])).join(' / ') : '—',
            f.main ? f.main.manager_mae_mean : '—',
            f.main ? f.main.unsupported : '—',
            f.main ? `$${Number(f.main.cost_usd).toFixed(2)}` : '—',
            f.note.slice(0, 80),
          ]),
        ),
      );
    }
  }

  async function evalView() {
    const list = await api('/api/eval/cases');
    const select = clear($('eval-case'));
    for (const c of list) {
      const o = el(
        'option',
        `${c.case_id} · ${c.market} ${c.period} (${c.split === 'VALID' ? '검증' : '조정용·연습'}, 평가 ${c.reviews}건)`,
      );
      o.value = c.case_id;
      select.append(o);
    }
    if (!list.length) select.append(el('option', '평가할 사례 없음(검증 보고서 열람 전에는 조정용만)'));
  }

  function side(label, report, letter) {
    const col = el('section', null, 'paper compare-side');
    col.append(el('h2', label));
    for (const s of report.sections) {
      const box = el('div', null, 'compare-section');
      box.append(el('h3', s.name));
      const ul = el('ul');
      for (const line of s.lines) ul.append(el('li', line));
      if (!s.lines.length) ul.append(el('li', '(내용 없음)'));
      box.append(ul);
      if (s.key === 'price_outlook' && report.forecast.rows.length) {
        const years = report.forecast.years;
        const t = el('table', null, 'forecast-table');
        const head = el('tr');
        head.append(el('th', `구분 (${report.forecast.unit || ''})`));
        for (const y of years) head.append(el('th', `’${y.slice(2)}`));
        t.append(head);
        for (const r of report.forecast.rows) {
          const tr = el('tr');
          tr.append(el('th', r.label));
          for (const y of years) tr.append(el('td', r.values[y] || ''));
          t.append(tr);
        }
        box.append(t);
      }
      box.append(ratingRow(letter, s.key));
      col.append(box);
    }
    return col;
  }

  function ratingRow(letter, key) {
    const row = el('div', null, 'rating-row');
    const select = el('select');
    select.dataset.side = letter;
    select.dataset.key = key;
    select.dataset.field = 'verdict';
    select.append(Object.assign(el('option', '판정 선택'), { value: '' }));
    for (const [v, t] of Object.entries({ use: '그대로 사용', edit: '수정 후 사용', reject: '사용 불가' })) {
      const o = el('option', t);
      o.value = v;
      select.append(o);
    }
    const minutes = el('input');
    Object.assign(minutes, { type: 'number', min: 0, max: 600, placeholder: '수정 시간(분)' });
    Object.assign(minutes.dataset, { side: letter, key, field: 'minutes' });
    const comment = el('input');
    Object.assign(comment, { placeholder: '의견' });
    Object.assign(comment.dataset, { side: letter, key, field: 'comment' });
    row.append(select, minutes, comment);
    return row;
  }

  async function openEval() {
    const reviewer = $('eval-reviewer').value.trim();
    if (!reviewer) return notice('평가자 이름을 입력하세요.', true);
    ev.caseId = $('eval-case').value;
    ev.session = await api(`/api/eval/${ev.caseId}?reviewer=${encodeURIComponent(reviewer)}`);
    const wrap = clear($('eval-body'));
    wrap.append(
      el(
        'p',
        `${ev.session.market} ${ev.session.period} · 두 보고서 중 하나는 사람, 하나는 Agent가 썼습니다. 저장하면 공개합니다.`,
        'field-help',
      ),
    );
    const cols = el('div', null, 'compare-columns');
    cols.append(side('보고서 A', ev.session.A, 'A'), side('보고서 B', ev.session.B, 'B'));
    wrap.append(cols);
    const comment = el('textarea');
    comment.id = 'eval-comment';
    comment.rows = 3;
    comment.placeholder = '전체 의견';
    const save = el('button', '평가 저장 후 공개', 'primary');
    save.type = 'button';
    save.addEventListener('click', saveEval);
    wrap.append(comment, save);
  }

  async function saveEval() {
    const ratings = { A: {}, B: {} };
    for (const input of document.querySelectorAll('#eval-body [data-side]')) {
      const r = (ratings[input.dataset.side][input.dataset.key] ||= {});
      r[input.dataset.field] =
        input.dataset.field === 'minutes' ? (input.value === '' ? null : Number(input.value)) : input.value;
    }
    try {
      const res = await api(`/api/eval/${ev.caseId}`, {
        session_id: ev.session.session_id,
        ratings,
        comment: $('eval-comment').value,
      });
      notice(`저장했습니다. Agent 보고서는 ${res.agent_was}, 사람 보고서는 ${res.human_was}였습니다.`);
      $('eval-body').prepend(
        el('p', `공개: 보고서 ${res.agent_was} = Agent, 보고서 ${res.human_was} = 사람`, 'warn-text'),
      );
      evalView().catch(() => {});
    } catch (e) {
      notice(e.message, true);
    }
  }

  function init() {
    $('refresh-validation').addEventListener('click', () => validationView().catch((e) => notice(e.message, true)));
    $('eval-open').addEventListener('click', () => openEval().catch((e) => notice(e.message, true)));
  }

  window.khmpStage2 = Object.assign(window.khmpStage2 || {}, { validation: validationView, eval: evalView });
  init();
})();
