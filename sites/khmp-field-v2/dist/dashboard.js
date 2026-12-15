'use strict';
window.khmpDashboard = (() => {
  const titles = { market: '시장분석', purchase: '구매 검토', schedule: '일정 검토' };
  const labels = {
    stale: '재검토',
    held: '보류',
    pending: '검토 대기',
    ready: '시작 전',
    blocked: '승인 대기',
    approved: '승인 완료',
  };
  const groups = {
    attention: ['held', 'stale'],
    pending: ['pending'],
    open: ['ready', 'blocked'],
    approved: ['approved'],
  };
  const names = { attention: '조치 필요', pending: '검토 대기', open: '미착수', approved: '승인 완료' };
  const colors = { attention: '#c95627', pending: '#2875cb', open: '#d2deea', approved: '#02887b' };
  let filter = 'all',
    kind = 'all',
    q = '',
    page = 0,
    level = 0;
  function btn(label, fn, cls = '') {
    const b = el('button', label, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function ring(counts, total) {
    const svg = (tag, attrs) => {
      const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      return n;
    };
    const arc = svg('svg', { viewBox: '0 0 106 106', 'aria-hidden': 'true' });
    const circle = { cx: 53, cy: 53, r: 45, fill: 'none', 'stroke-width': 10, pathLength: 100 };
    arc.append(svg('circle', { ...circle, stroke: '#e9eff5' }));
    let start = 0;
    for (const [k, n] of Object.entries(counts)) {
      if (!n) continue;
      const span = (100 * n) / total;
      arc.append(
        svg('circle', {
          ...circle,
          stroke: colors[k],
          transform: 'rotate(-90 53 53)',
          'stroke-dasharray': Math.max(span - (span === 100 ? 0 : 0.85), 0.15) + ' 100',
          'stroke-dashoffset': -start,
        }),
      );
      start += span;
    }
    const box = el('div', null, 'dq-ring');
    const caption = el('div');
    caption.append(el('strong', total ? Math.round((100 * counts.approved) / total) + '%' : '—'), el('span', '승인율'));
    box.append(arc, caption);
    return box;
  }
  function render(view, open, create, excel) {
    const board = el('div', null, 'dq');
    const tasks = view.tasks;
    const group = (t) => Object.keys(groups).find((k) => groups[k].includes(t.status));
    const counts = Object.fromEntries(Object.keys(groups).map((k) => [k, tasks.filter((t) => group(t) === k).length]));
    const summary = el('section', null, 'dq-summary');
    const graph = el('div', null, 'dq-graph');
    const intro = el('div');
    intro.append(el('h2', '업무 현황'), el('span', view.cases.length + '개 사례 · ' + tasks.length + '개 업무'));
    graph.append(ring(counts, tasks.length), intro);
    const indicators = el('div', null, 'dq-indicators');
    const controls = {};
    for (const [key, name] of Object.entries(names)) {
      const b = btn(
        null,
        () => {
          filter = filter === key ? 'all' : key;
          page = 0;
          draw();
        },
        'dq-stat dq-' + key,
      );
      b.append(el('span', name), el('strong', String(counts[key])), el('small', '건'));
      b.setAttribute('aria-label', name + ' ' + counts[key] + '건 보기');
      controls[key] = b;
      indicators.append(b);
    }
    summary.append(graph, indicators);
    const next =
      tasks.find((t) => !['approved', 'blocked'].includes(t.status)) || tasks.find((t) => t.status === 'blocked');
    const focus = el('section', null, 'dq-focus');
    const go = (t) => open(t.case_id, t.needs_market && view.role === 'demo' ? 'market' : t.kind);
    const canStart = ['demo', 'market'].includes(view.role);
    const title = next
      ? titles[next.kind] + ' · ' + labels[next.status]
      : tasks.length
        ? '모든 업무 승인 완료'
        : '첫 검토 시작';
    focus.append(
      el('small', next ? '우선 확인  /  ' + next.case_id : '다음 작업'),
      el('h2', title),
      el(
        'p',
        next?.note ||
          (tasks.length
            ? '완료된 검토본과 근거를 이력에서 확인하세요.'
            : canStart
              ? '합성 사례를 만들어 원문 비교부터 시작하세요.'
              : '시장 담당자가 사례를 생성하면 표시됩니다.'),
      ),
    );
    if (next || tasks.length || canStart)
      focus.append(
        btn(next ? '업무 열기' : tasks.length ? '이력 보기' : '사례 만들기', () =>
          next ? go(next) : tasks.length ? open(tasks[0].case_id, 'history') : create(),
        ),
      );
    const top = el('div', null, 'dq-top');
    top.append(summary, focus);
    const queue = el('section', null, 'dq-queue');
    const head = el('div', null, 'dq-head');
    const subtitle = el('h2', '업무 목록');
    const total = el('span', null, 'dq-count');
    total.setAttribute('aria-live', 'polite');
    const search = el('input');
    search.type = 'search';
    search.placeholder = '사례 번호, 확인 내용 검색';
    search.value = q;
    search.setAttribute('aria-label', '업무 검색');
    const category = el('select');
    category.setAttribute('aria-label', '업무 구분');
    const allowed = Object.keys(titles).filter((k) => ['demo', 'viewer', k].includes(view.role));
    if (!allowed.includes(kind)) kind = 'all';
    category.append(new Option('전체 업무', 'all'));
    allowed.forEach((k) => category.append(new Option(titles[k], k)));
    category.value = kind;
    category.onchange = () => {
      kind = category.value;
      page = 0;
      draw();
    };
    search.oninput = () => {
      q = search.value;
      page = 0;
      draw();
    };
    const reset = btn(
      '초기화',
      () => {
        filter = kind = category.value = 'all';
        q = search.value = '';
        page = 0;
        draw();
      },
      'dq-reset',
    );
    head.append(subtitle, total, category, search, reset);
    const list = el('div', null, 'dq-list');
    const footer = el('div', null, 'dq-foot');
    const filterLabel = el('span');
    const prev = btn('이전', () => {
      page--;
      draw();
    });
    const position = el('span');
    const after = btn('다음', () => {
      page++;
      draw();
    });
    footer.append(filterLabel, prev, position, after);
    queue.append(head, list, footer);
    const menu = el('aside', null, 'dq-levels');
    menu.append(el('h2', '단계별 활용'), el('p', '사용 환경에 따라 지원 범위를 확인하세요.'));
    const terra = view.methods.external === 'terra';
    const stages = [
      [
        'Python 기본 처리',
        '사용 가능',
        '표 대조와 승인 이력',
        '엑셀의 추진안과 조건표를 대조합니다. 날짜 차이와 원문 수치를 계산하고 승인본을 보관합니다.',
        '모델 호출 없음',
      ],
      [
        '하이누리 연계',
        view.methods.local,
        '검토 질문과 담당자 의견',
        view.methods.independent
          ? '독립판에서는 준비된 설명 예시를 확인할 수 있습니다. 사내 모델 요청과 의견 기록은 연계판에서 사용합니다.'
          : '저장된 검토본에서 확인 질문에 답하고, 추가 확인이나 제외 사유를 기록합니다.',
        '사내 API 호환성·권한 확인 필요',
      ],
      [
        '외부 LLM 활용',
        allowed.includes('market') ? view.methods[view.methods.external] : '시장 담당자 전용',
        terra ? 'GPT-6.1 Terra · ChatGPT 구독' : '전송 전 확인과 비용 관리',
        terra
          ? view.methods.independent
            ? '독립판은 예시만 보여줍니다. 실제 구독 요청은 연계판에서 사용할 수 있습니다.'
            : '이 PC의 ChatGPT 로그인으로 합성 기사만 검토합니다. 전송 전 본문을 확인하세요. 구독 사용 한도가 적용됩니다.'
          : '시장분석의 합성 기사만 요청할 수 있습니다. 기사 본문과 예산을 확인한 후 유료 요청을 확정합니다.',
        '구매 조건·일정·담당자 의견 전송 차단',
      ],
    ];
    const action = el('div', null, 'dq-info');
    const modes = stages.map(([name, status], i) => {
      const b = btn(
        null,
        () => {
          level = i;
          show();
        },
        'dq-level',
      );
      const text = el('span');
      text.append(el('strong', name), el('small', status));
      b.append(el('b', String(i + 1)), text, el('span', '›'));
      menu.append(b);
      return b;
    });
    menu.append(action);
    function show() {
      modes.forEach((b, i) => b.setAttribute('aria-pressed', String(i === level)));
      const [, , name, description, limit] = stages[level];
      action.replaceChildren(el('strong', name), el('p', description), el('small', limit));
      if (level === 2 && terra && !view.methods.independent && ['demo', 'market'].includes(view.role)) {
        action.append(
          subscriptionAccess(view.methods.terra, (state) => {
            view.methods.terra = state;
            modes[2].querySelector('small').textContent = state;
          }),
        );
      }
      if (level === 2 && view.methods.remaining_usd !== undefined) {
        action.append(
          el('p', '잔여 예산 $' + view.methods.remaining_usd + ' / $' + view.methods.limit_usd, 'dq-budget'),
        );
      }
      const t = tasks.find((item) => item.can_compare && (level !== 2 || item.kind === 'market'));
      if (view.role === 'viewer') {
        action.append(el('p', '조회 역할에서는 저장한 이력을 볼 수 있습니다.'));
        return;
      }
      if (level === 0 && ['demo', 'purchase'].includes(view.role)) action.append(btn('엑셀 대조 열기', excel));
      else if (level === 2 && !allowed.includes('market')) action.append(el('p', '시장 담당자만 요청할 수 있습니다.'));
      else if (t) {
        const choices = tasks.filter((item) => item.can_compare && (level !== 2 || item.kind === 'market'));
        const select = el('select');
        select.setAttribute('aria-label', '비교할 검토본');
        for (const item of choices) select.append(new Option(titles[item.kind] + ' · ' + item.case_id, item.target));
        const launch = btn('검토본 열기', () => {
          const chosen = choices[select.selectedIndex];
          open(chosen.case_id, chosen.kind, level > 0);
        });
        action.append(select, launch);
      } else if (canStart)
        action.append(btn('시장 검토 시작', () => (tasks.length ? open(tasks[0].case_id, 'market') : create())));
    }
    function draw() {
      const filtered = tasks.filter(
        (t) =>
          (filter === 'all' || group(t) === filter) &&
          (kind === 'all' || t.kind === kind) &&
          [t.case_id, t.note, titles[t.kind], labels[t.status], t.target]
            .join(' ')
            .toLowerCase()
            .includes(q.trim().toLowerCase()),
      );
      const pages = Math.max(1, Math.ceil(filtered.length / 6));
      page = Math.max(0, Math.min(page, pages - 1));
      for (const [key, b] of Object.entries(controls)) b.setAttribute('aria-pressed', String(filter === key));
      total.textContent = (names[filter] || '전체') + ' ' + filtered.length + '건';
      reset.disabled = filter === 'all' && kind === 'all' && !q;
      list.replaceChildren();
      if (filtered.length) {
        const line = el('div', null, 'dq-line dq-columns');
        for (const text of ['업무 / 사례', '상태', '확인할 내용', '최근 기록', '']) line.append(el('span', text));
        list.append(line);
      }
      for (const t of filtered.slice(page * 6, page * 6 + 6)) {
        const item = btn(null, () => go(t), 'dq-line');
        const label = el('span');
        label.append(el('strong', titles[t.kind]), el('small', t.case_id));
        item.append(
          label,
          el('span', labels[t.status], 'dq-badge dq-' + group(t)),
          el('span', t.note, 'dq-note'),
          el('time', formatTime(t.at)),
          el('span', '›', 'dq-next'),
        );
        list.append(item);
      }
      if (!filtered.length) {
        const empty = el('div', null, 'dq-empty');
        if (tasks.length)
          empty.append(
            el('strong', '조건에 맞는 업무가 없습니다.'),
            btn('모든 업무 보기', () => reset.click()),
          );
        else {
          empty.append(el('h3', '사례를 만들면 업무별 진행 상태가 표시됩니다.'));
          for (const k of allowed) {
            const l = el('div');
            l.append(
              el('strong', titles[k]),
              el(
                'span',
                {
                  market: '원문 수치 비교와 전망 승인',
                  purchase: '승인 문단 인용과 엑셀 대조',
                  schedule: '일정 변경 확인과 검토 이력 관리',
                }[k],
              ),
            );
            empty.append(l);
          }
        }
        list.append(empty);
      }
      prev.disabled = page === 0;
      after.disabled = page + 1 >= pages;
      position.textContent = page + 1 + ' / ' + pages;
      footer.hidden = !filtered.length;
      filterLabel.textContent = '조치 필요 우선 · 같은 상태는 최신순';
    }
    draw();
    show();
    const lower = el('div', null, 'dq-main');
    lower.append(queue, menu);
    board.append(top, lower);
    return board;
  }
  return render;
})();
