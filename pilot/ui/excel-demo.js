'use strict';
(() => {
  let data,
    original,
    links,
    choices,
    selected = 0,
    sourceName = '',
    changed = new Set();
  let attempts = 0;
  const replies = new Map();
  const fmt = (x) => Number(x).toLocaleString('ko-KR', { maximumFractionDigits: 3 });
  const amount = (x) => fmt(x.amount) + ' ' + x.unit;
  const fieldMap = { 품목: 'product', 인도연도: 'year', 물량: 'amount', 단위: 'unit', 조건: 'terms' };
  const pairOf = ({ plan, sheet }) => ({ plan: { ...plan }, sheet: { ...sheet } });
  const stateText = (line) =>
    line.fields.length ? line.fields.join('·') + ' 차이' : data.copied.length ? '원본 확인' : '일치';
  function alertText(message = '') {
    $('error').textContent = message;
    $('error').hidden = !message;
  }
  function loading(on) {
    $('wait').hidden = !on;
    $('work').inert = on;
    $('sample').disabled = $('upload').disabled = on;
  }
  async function load(file) {
    loading(true);
    $('work').hidden = true;
    alertText();
    try {
      let body = { sample: true };
      if (file) {
        if (!/\.xlsx$/i.test(file.name) || file.size > 1024 * 1024) throw Error('1 MB 이하의 .xlsx 파일을 선택하세요.');
        body = {
          xlsx: await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = () => reject(Error('파일을 읽지 못했습니다.'));
            reader.readAsDataURL(file);
          }),
        };
      }
      data = await api('/api/mvp/excel-demo', body);
      replies.clear();
      original = data.lines.map(pairOf);
      links = data.links;
      choices = {};
      selected = Math.max(
        0,
        data.lines.findIndex((l) => l.fields.length),
      );
      sourceName = file?.name || 'KHMP-1223.xlsx';
      changed = new Set();
      $('article').replaceChildren(
        new Option('합성 기사 선택 · 연결된 기사 없음', ''),
        ...data.articles.map((n) => new Option(n.id + ' · ' + n.facility + ' · ' + n.date, n.id)),
      );
      $('work').hidden = false;
      $('lines').replaceChildren();
      render();
    } catch (e) {
      data = original = null;
      alertText(e.message + ' 시연 엑셀을 받거나 예제를 다시 열어 주세요.');
    } finally {
      loading(false);
      $('file').value = '';
    }
  }
  function selectRow(index) {
    selected = index;
    alertText();
    [...$('lines').children].forEach((tr, i) => {
      tr.classList.toggle('active', i === index);
      tr.querySelector('button').setAttribute('aria-pressed', String(i === index));
    });
    const row = data.source_rows[index],
      line = data.lines[index];
    $('context').textContent = row + '행 · ' + line.plan.year + '년 검토 결과';
    $('edit-label').textContent = row + '행 가상 수정';
    $('amount-label').textContent = '조건표 물량 (' + line.sheet.unit + ')';
    $('amount').value = line.sheet.amount;
    $('amount').disabled = $('apply').disabled = data.copied.includes('물량');
    $('align').disabled = !line.fields.length;
    $('undo').disabled = !changed.size && !Object.keys(choices).length;
    const difference =
      line.delta === null ? '계산 보류' : (Number(line.delta) > 0 ? '+' : '') + fmt(line.delta) + ' tU';
    $('facts').replaceChildren(
      el('p', '물량 차이 · 조건표에서 추진안을 뺀 값', 'kicker'),
      el('strong', difference, 'difference'),
      el('p', amount(line.plan) + ' → ' + amount(line.sheet), 'amounts'),
    );
    if (line.delta === null)
      $('facts').append(
        el(
          'p',
          data.copied.includes('물량') ? '조건표 원본 물량이 없습니다.' : '두 단위가 달라 물량을 뺄 수 없습니다.',
          'warning',
        ),
      );
    const detail = $('math-detail');
    detail.replaceChildren(el('strong', stateText(line)));
    for (const name of line.fields) {
      const key = fieldMap[name];
      detail.append(el('p', name + '　' + line.plan[key] + ' → ' + line.sheet[key]));
    }
    if (!line.fields.length)
      detail.append(
        el('p', data.copied.length ? '복사한 열은 독립 대조에서 제외합니다.' : '공통 항목 5개가 모두 일치합니다.'),
      );
    $('questions').replaceChildren(
      el('p', '담당자가 확인할 질문', 'kicker'),
      ...line.questions.map((q) => el('p', q, 'quote')),
    );
    $('inside').replaceChildren(
      el('strong', '질문에 쓰인 정보'),
      el(
        'p',
        [
          line.fields.length
            ? '불일치 항목 · ' + line.fields.join(', ')
            : data.copied.length
              ? '비교 가능한 항목 일치'
              : '대조 결과 · 전체 일치',
          data.copied.length ? '복사한 열 있음' : '',
        ]
          .filter(Boolean)
          .join(' / '),
      ),
      el('small', '금액·물량·계약 문구는 질문에 포함하지 않습니다.'),
    );
    $('article').value = choices[selected] ?? links[line.plan.year] ?? '';
    renderArticle();
  }
  function subscription(entry) {
    const panel = $('subscription');
    panel.replaceChildren();
    panel.hidden = !data.terra;
    if (!data.terra) return;
    $('outside-title').textContent = 'GPT-6.1 Terra';
    $('intro').textContent =
      'Python은 실제 계산, 하이누리는 모의 응답입니다. Terra는 확인 후 ChatGPT 구독으로 요청할 수 있습니다.';
    if (!entry) return;
    const action = el('button', '구독으로 검토');
    const message = el('p');
    message.role = 'status';
    const state = subscriptionAccess(data.terra, (value) => {
      data.terra = value;
      action.disabled = value !== 'ChatGPT 인증됨';
    });
    action.disabled = data.terra !== 'ChatGPT 인증됨';
    panel.append(state, action, message);
    if (replies.has(entry.id)) {
      const reset = el('button', '예시로 돌아가기');
      reset.onclick = () => {
        replies.delete(entry.id);
        renderArticle();
      };
      panel.append(reset);
    }
    action.onclick = async () => {
      action.disabled = true;
      const dialog = $('terra-dialog');
      try {
        const preview = await api('/api/mvp/terra/preview', { article: entry.id });
        if (!action.isConnected) return;
        $('outgoing').textContent = preview.evidence['기사'];
        const confirmed = await new Promise((resolve) => {
          $('abort-turn').onclick = () => dialog.close('cancel');
          $('send-turn').onclick = () => dialog.close('send');
          dialog.onclose = () => resolve(dialog.returnValue === 'send');
          dialog.returnValue = '';
          dialog.showModal();
        });
        if (!confirmed || !action.isConnected) return;
        $('network').textContent = '구독 요청 ' + ++attempts + '건 · 엑셀 전송 없음';
        message.textContent = 'GPT-6.1 Terra가 합성 기사를 확인하고 있습니다…';
        $('work').inert = true;
        $('sample').disabled = $('upload').disabled = true;
        const result = await api('/api/mvp/terra/ask', { article: entry.id, confirmation: preview.confirmation });
        if (!action.isConnected || result.target !== 'excel:' + entry.id) return;
        replies.set(entry.id, result);
        renderArticle();
      } catch (e) {
        message.textContent = e.message;
        if (action.isConnected)
          state.replaceChildren(
            subscriptionAccess('Codex 상태 확인 실패', (value) => {
              data.terra = value;
              action.disabled = value !== 'ChatGPT 인증됨';
            }),
          );
      } finally {
        if (action.isConnected) action.disabled = data.terra !== 'ChatGPT 인증됨';
        if (!dialog.open) {
          $('work').inert = false;
          $('sample').disabled = $('upload').disabled = false;
        }
      }
    };
  }
  function renderArticle() {
    const entry = data.articles.find((n) => n.id === $('article').value);
    const linked = links[data.lines[selected].plan.year];
    subscription(entry);
    const live = entry && replies.get(entry.id);
    $('outside-badge').textContent = live ? '실제 응답 · ' + live.seconds + '초' : entry ? '모의 응답' : '미선택';
    $('article-origin').textContent = !entry
      ? '기사 미선택'
      : linked === entry.id
        ? '엑셀 기사참조 시트에서 연결'
        : '화면에서 선택한 별도 합성 기사';
    if (!entry) {
      $('news').replaceChildren(el('p', '기사 근거가 없습니다. 등록된 합성 기사를 선택해 비교해 보세요.'));
      $('combined').replaceChildren(
        el('strong', '엑셀 전송 차단'),
        el('p', '구매표만으로 외부 모델에 질문하지 않습니다.'),
      );
      return;
    }
    const raw = el('details');
    raw.append(el('summary', '합성 기사 원문'), el('p', entry.text));
    $('news').replaceChildren(
      el('p', live?.summary ?? entry.summary, 'excerpt'),
      el('p', live?.suggestion ?? entry.question, 'follow'),
      raw,
    );
    $('combined').replaceChildren(el('strong', '이 PC에서 엑셀과 대조'), el('p', data.lines[selected].local_note));
  }
  function render() {
    const s = data.summary;
    $('name').textContent = sourceName;
    $('modified').hidden = !changed.size;
    $('metrics').replaceChildren(
      el('span', s.rows + '행'),
      el('span', '추진안 합계 ' + fmt(s.total_tu) + ' tU'),
      el('strong', '불일치 ' + s.mismatched_rows + '행'),
    );
    $('copied').hidden = !data.copied.length;
    $('copied').textContent =
      '원본이 없어 추진안에서 복사한 열 · ' + data.copied.join(', ') + ' — 이 항목은 별도 확인이 필요합니다.';
    const pos = $('lines').parentElement.scrollTop;
    $('lines').replaceChildren(
      ...data.lines.map((line, i) => {
        const tr = el('tr'),
          cell = el('td'),
          b = el('button', data.source_rows[i] + '행' + (changed.has(i) ? ' *' : ''));
        b.type = 'button';
        b.setAttribute('aria-label', data.source_rows[i] + '행 선택');
        tr.onclick = () => selectRow(i);
        cell.append(b);
        tr.append(
          cell,
          el('td', line.plan.year + '년'),
          el('td', amount(line.plan)),
          el('td', amount(line.sheet)),
          el('td', stateText(line), line.fields.length || data.copied.length ? 'warn' : 'ok'),
        );
        return tr;
      }),
    );
    $('lines').parentElement.scrollTop = pos;
    selectRow(selected);
    if (!pos && selected > 2)
      $('lines').parentElement.scrollTop = $('lines').children[selected].offsetTop - $('lines').children[0].offsetTop;
  }
  async function recalc(mode) {
    const lines = data.lines.map(pairOf);
    if (mode === 'reset') original.forEach((l, i) => (lines[i] = pairOf(l)));
    else if (mode === 'align') lines[selected].sheet = { ...lines[selected].plan };
    else lines[selected].sheet.amount = $('amount').value.trim();
    alertText();
    loading(true);
    try {
      data = await api('/api/mvp/excel-demo', { lines, source_rows: data.source_rows, copied: data.copied });
      if (mode === 'reset') choices = {};
      changed = new Set();
      data.lines.forEach((line, i) => {
        if (Object.values(fieldMap).some((k) => line.sheet[k] !== original[i].sheet[k])) changed.add(i);
      });
      render();
    } catch (e) {
      alertText(e.message + ' 이전에 계산한 결과를 유지했습니다.');
      $('amount').value = data.lines[selected].sheet.amount;
    } finally {
      loading(false);
    }
  }
  $('sample').onclick = () => load();
  $('upload').onclick = () => $('file').click();
  $('file').onchange = () => {
    if ($('file').files[0]) load($('file').files[0]);
  };
  $('article').onchange = () => {
    choices[selected] = $('article').value;
    $('undo').disabled = false;
    renderArticle();
  };
  $('change').onsubmit = (e) => {
    e.preventDefault();
    recalc('amount');
  };
  $('align').onclick = () => recalc('align');
  $('undo').onclick = () => recalc('reset');
  load();
})();
