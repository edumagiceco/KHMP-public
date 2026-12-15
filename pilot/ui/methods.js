'use strict';
window.khmpMethods = (() => {
  function action(title, handle) {
    const button = el('button', title);
    button.type = 'button';
    button.onclick = handle;
    return button;
  }
  function overview(view, excelPanel) {
    const caps = view.methods;
    const external = caps.external;
    const terra = external === 'terra';
    const frame = el('div', null, 'method-bar');
    const heading = el('div', null, 'method-heading');
    heading.append(
      el('strong', caps.independent ? 'Python 독립판' : 'Python + 모델 연계판'),
      el(
        'span',
        caps.independent
          ? '표 대조·승인·내보내기까지 이 PC에서 처리합니다.'
          : '기본은 Python 대조입니다. 모델은 선택한 검토에만 사용합니다.',
      ),
    );
    const toggle = action('기능과 연결 조건 비교', () => {
      content.hidden = !content.hidden;
      toggle.setAttribute('aria-expanded', String(!content.hidden));
      toggle.textContent = content.hidden ? '기능과 연결 조건 비교' : '비교 접기';
    });
    toggle.setAttribute('aria-expanded', 'false');
    heading.append(toggle);
    const content = el('div', null, 'method-matrix');
    content.hidden = true;
    const options = [
      [
        'Python 데이터 처리',
        '사용 가능',
        '조건표에서 다른 값과 행을 표시하고, 합계와 날짜 차이를 계산합니다. 엑셀·한글 검토본과 이력을 남깁니다.',
        'PC에서 계산 · 모델 전송 없음',
      ],
      [
        '사내 AI · 하이누리 연계',
        caps.local,
        '기사 해석, 불일치 점검 질문, 일정 재확인 문구를 제안합니다. 실제 하이누리의 API 호환성과 권한 확인이 필요합니다.',
        '사내 호환 API · 합성 기사 또는 검토 항목명만',
      ],
      [
        terra ? '외부 LLM · GPT-6.1 Terra' : '외부 LLM · Anthropic',
        caps[external],
        '관리자가 허용한 경우 내장된 합성 기사만 전달해 추가 확인 질문을 받습니다. 구매·일정 검토는 서버에서 차단합니다.',
        terra ? 'ChatGPT 구독 로그인 · 사용 한도 적용' : '관리자 허용·키·예산 필요 · 유료 호출',
      ],
    ];
    for (const [name, status, what, limit] of options) {
      const column = el('section');
      column.append(el('strong', name), el('div', status, 'method-state'), el('p', what), el('small', limit));
      content.append(column);
    }
    const hint = el(
      'p',
      '설정 여부는 연결 성공과 별개입니다. 저장한 검토본에서 Python 결과와 설명 예시를 비교할 수 있습니다.',
      'field-help',
    );
    content.append(hint);
    frame.append(heading, content);
    if (view.role === 'demo' || view.role === 'purchase') {
      const quick = action('엑셀 바로 대조', () => {
        const panel = frame.querySelector('.mv-quick');
        if (panel) panel.remove();
        else frame.append(excelPanel('purchase', null));
        quick.textContent = panel ? '엑셀 바로 대조' : '바로 대조 닫기';
        quick.setAttribute('aria-expanded', String(!panel));
      });
      quick.className = 'quick-toggle';
      quick.setAttribute('aria-expanded', 'false');
      heading.insertBefore(quick, toggle);
    }
    return frame;
  }

  function compare(view, e) {
    const caps = view.methods;
    const external = caps.external;
    const terra = external === 'terra';
    const block = el('details', null, 'method-assist');
    const result = el('div', null, 'method-result');
    result.setAttribute('aria-live', 'polite');
    const buttons = el('div', null, 'mv-row');
    const labels = { market: '기사 해석', purchase: '구매 조건 확인', schedule: '일정 재검토' };
    const calculation =
      e.kind === 'market'
        ? e.pairs.map((pair) => pair.after.year + '년 ' + pair.diff).join(' / ') + ' USD/kgU'
        : e.kind === 'purchase'
          ? (e.lines?.length || 1) +
            '행 · 차이 ' +
            e.issues.length +
            '개' +
            (e.summary ? ' · 합계 ' + e.summary.total_tu + ' tU' : '')
          : (e.days === null ? '변경일 미입력' : (e.days > 0 ? '+' : '') + e.days + '일') +
            ' · 확인 필요 ' +
            e.issues.length +
            '건';
    block.append(
      el('summary', 'Python 결과와 AI 지원 비교'),
      el('p', labels[e.kind] + ' · 저장된 ' + e.id + ' 기준', 'field-help'),
      el('strong', 'Python 계산 · ' + calculation),
      result,
      buttons,
    );
    let reviewed = false;
    const sample = action('설명 예시 보기', () => run('sample'));
    const local = action('사내 LLM에 질문 요청', () => run('local'));
    const cloud = action(terra ? 'GPT-6.1 Terra에 질문 요청' : '합성 기사로 외부 유료 요청', () => run(external));
    buttons.append(sample);
    if (!caps.independent) {
      buttons.append(local);
      if (e.kind === 'market') buttons.append(cloud);
    }
    const status = el('p', null, 'field-help');
    const answer = el('div', null, 'dq-answer');
    const confirmBox = el('div', null, 'dq-confirm');
    block.append(confirmBox, answer);
    block.append(status);
    function lock(pending) {
      sample.disabled = pending;
      local.disabled = pending || !reviewed || caps.local !== '설정됨';
      cloud.disabled = pending || !reviewed || caps[external] !== (terra ? 'ChatGPT 인증됨' : '설정됨');
      status.textContent = caps.independent
        ? '독립판에서는 준비한 예시만 표시합니다. 모델 요청은 차단됩니다.'
        : '하이누리 연계 · ' +
          caps.local +
          ' · 외부 모델 ' +
          (e.kind === 'market' ? caps[external] : '시장 기사만 허용');
    }
    if (terra && !caps.independent && e.kind === 'market' && caps.terra !== 'ChatGPT 인증됨')
      block.append(
        subscriptionAccess(caps.terra, (state) => {
          caps.terra = state;
          lock(false);
        }),
      );
    lock(false);
    async function run(provider, confirmation) {
      if (
        !(provider === external && !confirmation) &&
        answer.classList.contains('dirty') &&
        !confirm('작성 중인 검토 의견을 버리고 다른 질문을 확인할까요?')
      )
        return;
      confirmBox.replaceChildren();
      answer.hidden = provider === external && !confirmation;
      if (!answer.hidden) {
        answer.replaceChildren();
        answer.classList.remove('dirty');
      }
      const request = { case_id: view.case_id, kind: e.kind, target: e.id, provider };
      if (provider === external && !confirmation) {
        lock(true);
        try {
          const preview = await api('/api/mvp/external-preview', request);
          if (!block.isConnected) return;
          const send = action(terra ? '확인 후 구독으로 전송' : '확인 후 유료 전송', () =>
            run(provider, preview.confirmation),
          );
          const cancel = action('전송 취소', () => {
            confirmBox.replaceChildren();
            lock(false);
            answer.hidden = false;
            cloud.focus();
          });
          confirmBox.append(
            el('strong', terra ? '외부 전송 전 확인 · GPT-6.1 Terra' : '외부 전송 전 확인 · Anthropic'),
            el('p', preview.evidence['기사']),
            el(
              'p',
              terra
                ? 'ChatGPT 구독의 Codex 사용 한도가 적용됩니다.'
                : '잔여 예산 $' + preview.remaining_usd + ' / 한도 $' + preview.limit_usd,
            ),
            el(
              'small',
              '위 합성 기사와 질문 작성 지시만 보냅니다. 3분 이내 한 번만 유효하며 아직 전송되지 않았습니다.',
            ),
            send,
            cancel,
          );
          cancel.focus();
        } catch (err) {
          answer.hidden = false;
          confirmBox.append(el('p', err.message, 'mv-warn'));
          lock(false);
        }
        return;
      }
      if (confirmation) request.confirmation = confirmation;
      lock(true);
      const line = el('p', provider === 'sample' ? '검토 자료 확인 중…' : '모델 응답 확인 중…');
      result.replaceChildren(line);
      try {
        const reply = await api('/api/mvp/assist', request);
        if (!block.isConnected) return;
        reviewed = true;
        const evidence = el(
          'p',
          Object.entries(reply.evidence)
            .map(([k, v]) => k + ' · ' + v)
            .join(' / '),
        );
        const desc = reply.called
          ? (provider === 'local' ? '사내 모델 응답' : '외부 모델 응답') +
            ' · ' +
            reply.model +
            ' · ' +
            reply.seconds +
            '초' +
            (provider === 'anthropic' ? ' · $' + reply.cost_usd : '')
          : '설명 예시 · 모델 호출 없음';
        result.replaceChildren(
          el('strong', '질문 요청 시 전달할 업무 정보'),
          evidence,
          el('strong', desc),
          ...(reply.summary ? [el('p', reply.summary)] : []),
          el('p', reply.suggestion, 'mv-quote'),
          el('small', '검토 제안은 원자료, 계산값, 승인 상태에 자동 반영되지 않습니다.'),
        );
        if (!caps.independent || reply.called) {
          const decision = el('select');
          decision.setAttribute('aria-label', '질문 검토 결과');
          for (const name of ['추가 확인', '확인 완료', '제외']) decision.append(new Option(name, name));
          const note = el('textarea');
          note.placeholder = '확인 내용이나 제외 사유를 적어주세요';
          note.maxLength = 200;
          note.rows = 2;
          note.setAttribute('aria-label', '질문 검토 의견');
          const info = el('p', null, 'field-help');
          info.role = 'status';
          answer.oninput = () => answer.classList.add('dirty');
          const save = action('질문 검토 기록', async () => {
            if (!note.value.trim()) {
              info.textContent = '검토 의견을 입력하세요.';
              note.focus();
              return;
            }
            lock(true);
            save.disabled = decision.disabled = note.disabled = true;
            try {
              const item = await api('/api/mvp/question-review', {
                case_id: view.case_id,
                target: e.id,
                kind: e.kind,
                provider,
                proof: reply.proof,
                suggestion: reply.suggestion,
                decision: decision.value,
                note: note.value,
              });
              if (!block.isConnected) return;
              view.question_notes.unshift(item);
              const old = block.parentElement.querySelector('.dq-notes');
              if (old) old.replaceWith(notes(view, e));
              answer.classList.remove('dirty');
              info.textContent = '저장했습니다. 검토 이력에서 확인할 수 있습니다.';
            } catch (err) {
              info.textContent = err.message;
              save.disabled = decision.disabled = note.disabled = false;
            } finally {
              lock(false);
            }
          });
          answer.append(el('strong', '담당자 검토'), decision, note, save, info);
        }
      } catch (err) {
        reviewed = false;
        result.replaceChildren(
          el('p', err.message + ' 다시 요청하려면 설명 예시에서 전달 범위를 확인하세요.', 'mv-warn'),
        );
      } finally {
        lock(false);
      }
    }
    block.ontoggle = () => {
      if (block.open && !reviewed && !sample.disabled) run('sample');
    };
    return block;
  }
  function notes(view, e) {
    const box = el('div', null, 'dq-notes');
    const records = view.question_notes.filter((note) => note.target === e.id);
    if (records.length) box.append(el('h3', '질문 검토 기록 · ' + records.length + '건'));
    for (const n of records) {
      const line = el('div');
      const source = {
        sample: '설명 예시',
        local: '사내 모델',
        anthropic: '외부 모델',
        terra: 'GPT-6.1 Terra · ChatGPT 구독',
      }[n.provider];
      line.append(
        el('small', source + ' · ' + formatTime(n.at) + ' · ' + n.actor),
        el('p', n.question),
        el('strong', n.decision + ' · ' + n.note),
      );
      box.append(line);
    }
    return box;
  }
  return { overview, compare, notes };
})();
