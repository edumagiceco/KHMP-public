const shapes = {
  home: 'M3 10 12 3l9 7v11h-6v-7H9v7H3z',
  desk: 'm10 3 2 6 6 2-6 2-2 7-2-7-6-2 6-2zM19 2v6m-3-3h6M18 16v5m-2-2h4',
  web: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  paper: 'M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h6',
  person: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-2a8 6 0 1 1 16 0v2z',
  buy: 'M4 4h9v16H4zM8 9h2m-2 4h2m6-6h4v13h-4M16 12h4',
  data: 'M3 4h18v16H3zM3 10h18M9 10v10M12 15l2 2 4-4',
  docs: 'M2 6h8l2 2h10v13H2zM5 3h6l2 2h6',
  graph: 'M3 3v17h18M7 15v-4m5 4V6m5 9V9',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  card: 'M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5M3 12h18M7 8h4m-4 8h8',
  menu: 'M3 5h18M3 12h18M3 19h18',
  change: 'M3 7h17l-5-5m5 15H3l5 5',
  next: 'M3 12h18m-7-7 7 7-7 7',
  play: 'M9 6l9 6-9 6z',
};
export const icon = (k) => `<svg class="ux-i" viewBox="0 0 24 24" aria-hidden="true"><path d="${shapes[k]}"/></svg>`;
const tasks = [
  ['actual','graph','미국 원전 구매 실적','1조가 공유한 미국 EIA 통계의 구매량과 평균가를 확인합니다.','공개 원표와 대조한 보고서'],
  ['research', 'web', '시장동향 조사', '공개 발표와 UxC 발췌문을 검토합니다.', '출처가 연결된 한글 보고서'],
  ['report', 'paper', '정보지 두 호 비교', '교육용 PDF의 지수와 정정 내용을 비교합니다.', '분기 시장분석 보고서'],
  ['connect', 'person', '해외 출장·명함 찾기', '명함을 읽고 면담 이력과 약속을 확인합니다.', '출장보고서와 후속 일정'],
  ['2', 'buy', '구매 문서 대조', '세 문서의 수량과 일정, 통화를 맞춥니다.', '한글 4종과 엑셀 대조표'],
  ['3', 'data', '부서 자료 취합', '엑셀·PDF·이미지의 수치를 원문과 대조합니다.', '분기 집계표와 한글 보고서'],
  ['ledger','data','4조 통합 관리대장','구매 판본을 연결하고 계획과 실적을 대조합니다.','판본별 장부 이력'],
  ['scan','paper','5조 문서 판독','합성 문서를 대조하고 변경된 항목만 선택합니다.','검토본 엑셀'],
  ['results','data','업무성과·판단 검색','사후 오차와 업무시간을 대조하고 이전 판단을 찾습니다.','조별 성과와 비용'],
  ['changes', 'change', '변경 영향 확인', '인수 일정, 장부 잔액과 주기계획을 비교합니다.', '변경 검토서'],
  ['library','paper','사전 자료 대조','기기 내에서 과거 분기 보고서와 1조 시장자료를 조회합니다.','기기 전용 대조표'],
  ['labpractice','graph','시장정보 통합 분석 · 합성','가상 지표로 1조의 통계 분석과 승인 절차를 연습합니다.','모형 성능 비교와 한글 검토본'],
  ['quarterpractice','graph','분기 전망 심화 실습','내 업무함에서 분기별 근거 대조부터 구매팀 회신까지 이어갑니다.','전망 검토본과 사후평가'],
];
export function landing() {
  return `<div class="ux-welcome">
 <div class="ux-intro"><div class="ux-kicker">업무별 도구　/　공개·기기 전용·합성 구분</div>
 <h1>관련 업무 찾기</h1>
 <form id="uxSearch"><label>${icon('search')}<input type="search" id="uxTerm" aria-label="개인 업무비서 통합 검색" maxlength="180" placeholder="기업, 인물, 보고서 검색"></label><button class="primary" type="submit">검색</button></form>
 <a href="#desk" class="desk-intro">내 후속 업무와 정정 공지 보기 ${icon('next')}</a></div>
 <div class="ux-first"><b>처음이신가요?</b><p>예제로 한 단계씩 따라 해 보세요.<br>연습 과정에는 AI 비용이 들지 않습니다.</p><a class="btn" href="#tour3">${icon('play')}3분 무료 체험</a></div></div>
 <details class="ux-tools" id="uxTools"><summary><b>다른 업무 도구 ${tasks.length}개</b><span>구매·취합·면담·시장자료·심화 실습</span><i>펼치기</i></summary>
 <div class="ux-title"><small>입력할 자료와 결과물을 확인하세요. 분기 검토 4단계는 위쪽 ‘이번 분기 검토 순서’에서 시작합니다.</small><a class="btn" href="#field">현업 실증함 · 측정과 인계 ↗</a></div>
 <div class="ux-start">${tasks.map(([path, i, title, body, output]) => `<a href="#${path}" class="ux-task ${i === 'person' ? 'cn-invite' : ''} ${i === 'paper' ? 'report-link' : ''}"><div><i>${icon(i)}</i><strong>${title}</strong>${icon('next')}</div><p>${body}</p><small>결과　${output}</small></a>`).join('')}</div></details>`;
}
const grouped = [
  ['home', '업무 홈', [['0', '업무 홈']]],
  ['desk','연료실 통합 업무함',[['common','연료실 통합 업무함'],['relay','서버 저장·업무 인계']]],
  [
    'graph',
    '분기 업무',
    [
      ['marketlab', '01 시장정보 분석'],
      ['forecast', '02 분기 가격전망'],
      ['reportdesk', '03 AI 보고서 작성'],
      ['handover', '04 구매 검토 인계'],
    ],
    true,
  ],
  ['data', '후행주기 종합관리', [['team3', '후행주기 종합관리']]],
  ['desk', '개인 업무비서', [['desk', '내 업무·통합 검색']]],
  ['person', '해외 출장·면담', [['connect', '해외 출장·면담']]],
  ['buy', '구매·계약', [['2', '구매·계약']]],
  [
    'data',
    '자료 취합·변경',
    [
      ['3', '자료 취합·검증'],
      ['changes', '변경 영향 검토'],['ledger','4조 통합 관리대장'],['scan','5조 문서 판독'],['results','업무성과·판단 검색'],
    ],
  ],
  [
    'docs',
    '내 문서함',
    [
      ['docs', '결과물 모아보기'],
      ['briefings', '시장보고서 이력'],
      ['4', '지식과 인수인계'],
    ],
  ],
  '자료 · 실습 · 관리',
  [
    'web',
    '시장정보 자료',
    [
      ['actual', '공개 구매 실적'],
      ['research', '시장동향 조사'],
      ['report', '정보지 두 호 비교'],
      ['1', '공급망·분기 전망'],
      ['library', '기기 자료실 (선택)'],
    ],
  ],
  [
    'play',
    '실습 과정',
    [
      ['tour3','3분 무료 체험'],['showroom','결과물 전시'],['helpdesk','업무 도움말·용어'],['learn', '처음 사용하기'],
      ['labpractice', '통계·판본 실습'],
      ['quarterpractice', '분기·사후평가 실습'],
    ],
  ],
  [
    'graph',
    '실증·관리',
    [
      ['field', '현업 실증함'],
      ['cost', 'API 비용 관리'],
      ['5', '성과 대시보드'],
    ],
  ],
];
export function mainNav(key) {
  return grouped
    .map((group) => {
      if (typeof group === 'string') return `<p class="ux-navsep">${group}</p>`;
      const [ic, label, links, pinned] = group;
      const link = ([path, title], single = false) =>
        `<a class="${path === key ? 'on' : ''}" ${path === key ? 'aria-current="page"' : ''} href="#${path}">${single ? icon(ic) : ''}${title}</a>`;
      if (links.length === 1) return link([links[0][0], label], true);
      return `<details class="ux-navgroup" ${pinned || links.some(([p]) => p === key) ? 'open' : ''}><summary>${icon(ic)}${label}</summary>${links.map((l) => link(l)).join('')}</details>`;
    })
    .join('');
}
export function documents(s, esc, fresh, qOK) {
  const all = [
    ['시장보고서', s.market, '1'],
    ['구매안', s.buy, '2'],
    ['분기 집계', s.quarter, '3'],
  ];
  const list = all
    .flatMap(([type, items, path]) =>
      items.map((v, i) => {
        const recent = i === items.length - 1;
        const stale = recent && ((path === '2' && !fresh()) || (path === '3' && !qOK()));
        return `<details class="ux-stored"><summary>${type} · ${i + 1}차 승인 (${esc(v.id)})　${stale ? '재검토 필요' : recent ? '최근 승인' : '이전 판본'}</summary><small>${esc(v.when)}</small><pre>${esc(v.lines.join('\n'))}</pre>
 <div class="actions"><a href="#${path}">${stale ? '변경 내용 확인' : '업무 열기'} ↗</a>${recent && !stale ? `<button data-a="${path === '1' ? 'exportM' : path === '2' ? 'zip' : 'reportQ'}">파일 미리보기</button>` : ''}</div></details>`;
      }),
    )
    .reverse();
  return `<h1>내 문서함</h1><p>현재 체험에서 승인한 판본과 결과를 모았습니다. 로그아웃·기록 삭제 전에 파일을 보관하세요.</p>
 <div class="ux-doc-links"><a href="#briefings">시장보고서 이력 <small>작성 중 · 보류 · 검토 대기 · 승인</small></a><a href="#connect" data-jump="trip">출장보고서 <small>행사별 면담과 후속 업무</small></a><a href="#changes">변경 검토서 <small>담당 업무별 확정 이력</small></a><a href="#4">승인 근거 <small>원본 파일 및 검토 사유 대조</small></a></div>
 <section><h2>시연 승인 이력 · ${list.length}건</h2>${list.join('') || '<p>아직 승인한 판본이 없습니다. 검토한 보고서나 구매안을 승인하면 여기에 표시됩니다.</p><a href="#tour3">합성 예시로 연습하기 ↗</a>'}</section>`;
}

// A course changes only on an observed action or an actual result in the workbench.
const courses = [
  [
    'research',
    'web',
    '시장보고서 만들기',
    '공개 자료에서 근거를 찾고 검토본을 미리 봅니다.',
    '공개 자료를 정리하고 인용을 연결했습니다. 직접 원문을 확인한 뒤 승인하세요.',
    [
      ['[data-m=start]', '공개 사례로 조사를 시작하세요.', '[data-m=export]'],
      [
        '[data-m=tab][data-key=validation]',
        '검증을 눌러 확인할 항목을 살펴보세요.',
        '[data-m=tab][data-key=validation].primary',
      ],
      ['[data-m=export]', '검토본을 미리 보세요. 승인 전 초안입니다.', 'preview'],
    ],
  ],
  [
    'connect',
    'person',
    '명함에서 과거 대화 찾기',
    '예시 명함을 읽고 동명이인의 소속을 구분합니다.',
    '명함에서 후보를 찾고 직접 소속을 대조했습니다. 면담 이력에서 원래 대화를 확인할 수 있습니다.',
    [
      ['[data-cn=sample]', '예시로 인식을 눌러 가상 명함을 읽으세요.', '[data-scan-ready]'],
      ['#cnList [data-cn=person][data-key="0"]', '같은 이름 중 Northline Energy 소속을 고르세요.', 'pick'],
      ['[data-cn=sub][data-key=history]', '면담 이력에서 누가 누구를 만났는지 확인하세요.', '.cn-item[id^=cn-M]'],
    ],
  ],
  [
    '2',
    'buy',
    '구매 문서 오류 고치기',
    '네 조건을 대조하고 구매 문서 5개를 확인합니다.',
    '값을 대조해 수정하고 시연 승인했습니다. 실제 결재는 이루어지지 않았습니다.',
    [
      ['[data-a=extended]', '통화·인도일 오류 예제를 엽니다. 현재 입력값은 예제로 바뀝니다.', '[data-a=extended]'],
      ['[data-a=fix]', '네 차이를 확인하고 선택한 값으로 수정하세요.', '[data-a=approveP]:enabled'],
      ['[data-a=approveP]', '수정 사유를 확인하고 시연 승인하세요.', '[data-a=zip]:enabled'],
      ['[data-a=zip]', '구매 문서 5개를 미리 보고 필요한 파일을 받으세요.', 'preview'],
    ],
  ],
  [
    '3',
    'data',
    '부서 자료 취합하기',
    '미제출과 분기 오류를 구분하고 합계를 확인합니다.',
    '정정 사항을 반영하고 엑셀의 합계와 행별 수치를 대조했습니다.',
    [
      [
        '[data-a=complete]',
        'C 정정과 D 추가를 눌러 네 부서 합계를 확인하세요.',
        '[data-a=acceptQ]:enabled, [data-a=excel]:enabled',
      ],
      ['[data-a=acceptQ]', '부서별 값을 확인한 뒤 합계를 승인하세요.', '[data-a=excel]:enabled'],
      ['[data-a=excel]', '엑셀 집계표와 합계 수식을 확인하세요.', 'preview'],
    ],
  ],
  [
    'research',
    'paper',
    '잘못된 AI 문장 고치기',
    '공개 예시의 문장을 일부러 바꿔 검사를 시험합니다.',
    '근거 없는 단정을 찾고 이전 문장을 대조한 뒤 새 판본으로 재검사했습니다.',
    [
      ['[data-m=start]', '공개 사례 조사를 시작하세요. 유료 AI는 호출하지 않습니다.', '[data-m=edit]'],
      ['[data-m=edit]', '본문 수정을 눌러 편집을 엽니다.', '[data-claim="0"]'],
      [
        '[data-claim="0"]',
        '시험 문장을 넣고 수정본을 재검증하세요.',
        '.ux-stop [data-m=inspect][data-key=fail]',
        'inject',
      ],
      ['.ux-stop [data-m=inspect][data-key=fail]', '수정할 문장 확인을 눌러 보류 이유를 여세요.', '#uxRepair'],
      [
        '[data-m=restore-sentence]',
        '근거와 비교한 뒤 이전 판본 문장을 수정란에 넣으세요.',
        '[data-m=restore-sentence]',
      ],
      ['#uxFixReason', '수정 사유를 적고 수정본 저장 및 재검사를 누르세요.', '[data-m=export]:enabled'],
    ],
  ],
  [
    'desk',
    'desk',
    '업무비서로 하루 시작하기',
    '내 업무에서 정정 공지와 과거 면담을 대조합니다.',
    '회사별 기록을 찾고 서류 발급일과 계약상 납기를 구분했습니다. 승인 전에는 구매 기준이 유지됩니다.',
    [
      ['[data-dk=query][data-v=노스라인]', '노스라인을 검색해 관련 자료를 확인하세요.', '[data-dk=type]'],
      ['[data-dk=section][data-v=stream]', '이슈 흐름에서 날짜별 발표와 면담을 읽어 보세요.', '.dk-timeline'],
      ['[data-dk=correction]', '서류 발급일 정정 내용을 비교하세요.', '.dk-revs'],
      ['.dk-revs', '두 날짜와 미확인 납기를 대조했으면 체험을 마치세요.', 'manual'],
    ],
  ],
];
export function learning() {
  return `<div class="ux-title"><h1>처음 사용하기</h1><a href="#0">홈으로</a></div><p>합성 자료로 직접 연습합니다. 안내가 가리키는 버튼을 누르면 다음 단계로 넘어갑니다. 진행 중에는 유료 요청을 차단합니다.</p>
 <div class="ux-start">${courses.map(([path, i, title, desc, , steps], n) => `<button class="ux-task" data-course="${n}"><div><i>${icon(i)}</i><strong>${title}</strong>${icon('next')}</div><p>${desc}</p><small>${steps.length}단계 체험 시작</small></button>`).join('')}</div>
 <p class="ux-hint">현재 체험 기록을 사용합니다. 검토와 승인에는 ‘작성과 검토 모두’ 권한이 필요합니다. 기록을 삭제하면 체험 진행도 종료됩니다.</p>`;
}
export function experience({ read, render, network, research, desk, toast, health }) {
  const guide = document.createElement('div');
  guide.id = 'uxGuide';
  guide.hidden = true;
  document.querySelector('article').before(guide);
  const storage = 'ai4pm.course.' + health.storageId;
  let run = JSON.parse(sessionStorage.getItem(storage) || 'null'),
    target = null,
    last = '';
  const active = () => run && courses[run.n];
  function end() {
    run = null;
    last = '';
    sessionStorage.removeItem(storage);
    guide.hidden = true;
    target?.classList.remove('ux-focus');
    document.body.classList.remove('guided');
  }
  const locate = () => {
    if (target?.isConnected) {
      target.scrollIntoView({ block: 'center' });
      target.focus?.({ preventScroll: true });
    } else toast('해당 업무 화면에서 현재 단계를 확인하세요.');
  };
  function show() {
    if (!active()) return;
    const [path, , title, , result, steps] = active();
    const here = location.hash === '#' + path;
    guide.hidden = false;
    document.body.classList.add('guided');
    const step = steps[run.i];
    const next = step && here ? document.querySelector(step[0]) : null;
    if (step && here && run.n === 2 && (run.i === 1 || run.i === 2) && document.querySelector('[data-a=zip]:enabled')) {
      run.i = 2;
      return advance();
    }
    if (
      step &&
      here &&
      (step[2][0] === '[' || step[2][0] === '.' || step[2][0] === '#') &&
      step[2] !== step[0] &&
      document.querySelector(step[2])
    ) {
      if (step[2] === '.cn-item[id^=cn-M]' && document.querySelector('.cn-scanner')) return;
      return advance();
    }
    const key = [run.n, run.i, here, !!next, next?.disabled].join('-');
    const changed = target !== next;
    if (changed) target?.classList.remove('ux-focus');
    target = next;
    if (target) target.classList.add('ux-focus');
    if (last === key && !changed) return;
    last = key;
    const back = ' <button data-co="resume">해당 업무로</button>';
    const hint = step?.[1] || result;
    guide.innerHTML = `<div><b>${step ? title + '　' + (run.i + 1) + ' / ' + steps.length : '체험 완료 · ' + title}</b><p>${here || !step ? hint : '다른 화면을 보고 있습니다. 체험을 이어가거나 종료하세요.'}</p></div>
  <div class="ux-guide-act">${!step ? '<button data-co="list">다른 체험</button>' : !here ? back : step[3] === 'inject' ? '<button data-co="inject">시험 문장 넣기</button>' : step[2] === 'manual' ? '<button data-co="done">확인 완료</button>' : target && !target.disabled ? '<button data-co="locate">위치 보기</button>' : '<button data-co="retry">단계 도움말</button>'}<button data-co="end">종료</button></div>`;
    if (changed && target && here && !document.querySelector('dialog[open]') && !target.disabled)
      requestAnimationFrame(() => {
        if (target?.isConnected) target.scrollIntoView({ block: 'center' });
      });
  }
  function advance() {
    if (!active() || run.i >= active()[5].length) return;
    run.i++;
    sessionStorage.setItem(storage, JSON.stringify(run));
    show();
  }
  function start(n) {
    if (!courses[n]) return;
    const path = courses[n][0];
    if (read().role !== '통합 시연') {
      toast('상단 시연 권한을 ‘작성과 검토 모두’로 바꿔 주세요.');
      return;
    }
    if (path === 'connect' && !network.jump('scan')) return;
    if (path === 'research') {
      if (!research.startCourse()) return;
    }
    if (path === 'desk') desk.begin();
    end();
    run = { n, i: 0 };
    sessionStorage.setItem(storage, JSON.stringify(run));
    location.hash = path;
    setTimeout(show, 0);
  }
  const change = () => {
    if (active()) show();
  };
  new MutationObserver(change).observe(document.querySelector('article'), {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled'],
  });
  window.addEventListener('hashchange', () => setTimeout(change, 0));
  document.addEventListener('ux-preview', (ev) => {
    const course = active();
    if (!course || location.hash !== '#' + course[0] || course[5][run.i]?.[2] !== 'preview') return;
    if (!document.querySelector('#uxPreview[open] .ux-sheet p,#uxPreview[open] .ux-book tr')) return;
    const expected = run.n === 2 ? '구매문서_' + read().buy.at(-1)?.id + '.zip' : run.n === 3 ? '분기대장.xlsx' : null;
    if (
      (run.n === 0 &&
        /^시장정보_R-[A-F0-9]{7}\.hwpx$/.test(ev.detail) &&
        document.getElementById('marketWorkspace')?.textContent.includes(ev.detail.slice(5, -5))) ||
      (run.n !== 0 && expected === ev.detail)
    )
      advance();
  });
  document.addEventListener(
    'click',
    (ev) => {
      const t = ev.target.closest('button,a');
      if (!t) return;
      if (t.dataset.course !== undefined) {
        start(+t.dataset.course);
        return;
      }
      const course = active();
      if (!course) return;
      if (
        t.matches(
          '[data-m=mode][data-key=api],[data-cn=ai],[data-cn=parse],[data-dk=ask],[data-r=run],[data-m=combined],[data-m=retry],[data-m=resume]',
        )
      ) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        toast('유료 기능은 체험을 종료한 뒤 이용하세요.');
        return;
      }
      if (location.hash !== '#' + course[0]) return;
      const step = course[5][run.i];
      if (!step) return;
      if ((step[0] === step[2] && t.matches(step[0])) || (step[2] === 'pick' && t.matches(step[0])))
        setTimeout(advance, 0);
    },
    true,
  );
  guide.onclick = (ev) => {
    const k = ev.target.dataset.co;
    if (!k || !active()) return;
    if (k === 'end') end();
    if (k === 'list') {
      end();
      location.hash = 'learn';
    }
    if (k === 'resume') location.hash = active()[0];
    if (k === 'done') advance();
    if (k === 'locate') locate();
    if (k === 'retry')
      toast(
        '처리 중이면 잠시 기다려 주세요. 입력 오류와 시연 권한을 확인하고, 이미 진행한 업무라면 처음 사용하기에서 다시 시작하세요.',
      );
    if (k === 'inject') {
      const field = document.querySelector('[data-claim="0"]'),
        reason = document.querySelector('#mxReason');
      if (field && reason) {
        field.value = '6개 주기 연료를 전량 인도했다.';
        reason.value = '발표와 실제 인도 구분 연습';
        for (const el of [field, reason]) el.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-m=save]')?.scrollIntoView({ block: 'center' });
      }
    }
  };
  const bottom = document.createElement('div');
  bottom.id = 'uxBottom';
  bottom.setAttribute('role', 'navigation');
  bottom.setAttribute('aria-label', '모바일 바로가기');
  bottom.innerHTML = `<a href="#0">${icon('home')}홈</a><a href="#desk">${icon('desk')}AI 비서</a><button data-jump="scan">${icon('card')}명함</button><a href="#docs">${icon('docs')}문서</a><button data-jump="all">${icon('menu')}전체</button>`;
  document.body.append(bottom);
  const drawer = document.createElement('dialog');
  drawer.id = 'uxDrawer';
  drawer.setAttribute('aria-label', '전체 메뉴');
  document.body.append(drawer);
  function mark() {
    for (const n of bottom.children) {
      const active = n.hash === (location.hash || '#0') || (location.hash === '#connect' && n.dataset.jump === 'scan');
      if (active) n.setAttribute('aria-current', 'page');
      else n.removeAttribute('aria-current');
    }
    drawer.close();
  }
  mark();
  window.addEventListener('hashchange', mark);
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-jump],#uxDrawer a');
    if (!b) return;
    const k = b.dataset.jump;
    if (k === 'all') {
      drawer.innerHTML = `<div class="spread"><h2>전체 메뉴</h2><button data-jump="close">닫기</button></div>${grouped.filter((g) => typeof g !== 'string').map(([ic, t, links]) => `<div><b>${icon(ic)}${t}</b>${links.map(([route, label]) => `<a href="#${route}">${label} ↗</a>`).join('')}</div>`).join('')}`;
      drawer.showModal();
      drawer.scrollTop = 0;
    } else if (k === 'close' || !k) drawer.close();
    else if (!network.jump(k)) ev.preventDefault();
    else location.hash = 'connect';
  });

  setTimeout(change, 0);
  return { end };
}
