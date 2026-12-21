import { purchaseDocs } from './operations.js?v=p20';
import { trace, clearTrace, traceText } from './observation.js?v=p20';
import { request, endpoint } from './client.js?v=recover1';
export function fieldDesk(root, s, e, blocked, flush) {
  const $ = (q) => root.querySelector(q);
  let parent = null;
  let data = {},
    ticket;
  const inputs = { 시장: s.market.at(-1), 구매: s.buy.at(-1), 면담: null, 취합: s.quarter.at(-1) };
  for (let i = 0; i < 3; i++) inputs[i + 3 + '조'] = s.desks?.[i]?.records.at(-1);
  const kst = (t) => new Date(t.replace(' ', 'T') + 'Z').toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  function show() {
    ticket = crypto.randomUUID().replaceAll('-', '');
    const { uid, review, rows } = data;
    root.innerHTML = `<div class="row"><h1>현업 실증함</h1><a href="#team3">3조 판본 제출·검토 ↗</a><a href="#0">업무 홈으로 ↗</a></div>
 <p>합성 사례 전용 · 개인키 접속 시 전체 업무 화면에 작성·검토 역할이 적용됩니다. 연습과 실증 자료는 별도입니다. 제출본은 수정·삭제할 수 없고 재검토 요청 시 새 판본을 연결합니다. 30일 후 조회가 종료됩니다. 만료분은 다음 실증함 접속 시 정리합니다.</p>
 <div role="status" id="fStatus"></div>
 ${
   !uid
     ? `<section><h2>참여자 접속</h2><p>담당자에게 받은 개인 실증키를 입력하세요. 작성자는 본인 제출본만, 검토자는 같은 실증 그룹 전체를 확인합니다.</p><label>개인 실증키<input type="password" id="fKey" maxlength="60" autocomplete="off"></label><button class="primary" id="fEnter">실증함 열기</button></section>`
     : `<section class="row"><b>${e(uid)}　${review ? '검토자 · 그룹 전체' : '작성자 · 내 기록'}　${rows.length}건</b><button id="fRefresh">새로고침</button><button id="fLeave">실증함 잠금</button></section>
 <div id="fStats"></div>
 <div class="grid" ${review ? 'style="grid-template-columns:1fr"' : ''}>${
   review
     ? ''
     : `<section><h2>사례 제출</h2><p>근거에는 가장 최근 확정본을 불러옵니다. 면담만 직접 입력합니다. 다른 업무는 원 화면에서 수정하세요. 실명·원문·구독 자료 입력 금지</p>
 <div id="fResubmit"></div><label>업무<select id="fKind">${Object.keys(inputs)
   .map((k) => `<option>${k}</option>`)
   .join('')}</select></label>
 <label>사례명<input id="fCase" maxlength="40" placeholder="예시 · 구매 A-01"></label>
 <p id="fVersion" role="status"></p><label>대조한 근거<textarea rows="6" maxlength="8000" id="fProof"></textarea></label>
 <label>검토 의견과 다음 조치<textarea rows="3" maxlength="500" id="fNote"></textarea></label>
 <p id="fAuto" class="p-trends"></p><div id="fMeasure"></div>
 <button class="primary" id="fSubmit">검토자에게 제출</button></section>`
 }
 <section><h2>제출 이력</h2>${
   rows
     .map(
       (
         r,
       ) => `<details class="f-record"><summary>${e(r.decision || '대기')} · ${e(r.content.kind)} / ${e(r.content.case)} · ${e(r.author)}</summary>
 <b>${e(r.content.edition || '이전 기록')} ${r.content.gap ? '· 미해결 예외' : ''}</b> <small>${e(r.id.slice(0, 8))} ${r.content.parent ? '← 원본 ' + e(r.content.parent.slice(0, 8)) : ''}</small>
 ${r.content.parent ? `<p>이전 검토 의견 · ${e(r.content.feedback)}</p>` : ''}
 ${r.decision === '재검토' && !review && !rows.some((x) => x.content.parent === r.id) ? `<button data-resubmit="${r.id}">수정본 제출 준비</button>` : ''}
 <small>제출 ${e(kst(r.created_at))} KST</small><p>${e(traceText(r.content.trace))}</p>
 ${r.reviewed_at ? `<small>검토 대기 포함 처리 시간 ${Math.max(0, (Date.parse(r.reviewed_at.replace(' ', 'T') + 'Z') - Date.parse(r.created_at.replace(' ', 'T') + 'Z')) / 1000)}초</small>` : ''}
 <pre>${e(r.content.evidence)}</pre><p>${e(r.content.note)}</p><div class="f-result"></div>
 ${r.reviewer ? `<b>${e(r.reviewer)} · ${e(r.decision)}　${e(kst(r.reviewed_at))}</b><p>${e(r.memo)}</p>` : review ? `<label>검토 사유<textarea maxlength="250"></textarea></label><button data-verdict="${r.id}">${r.content.gap ? '예외 승인' : '확인'}</button> <button data-verdict="${r.id}">재검토</button>` : ''}</details>`,
     )
     .join('') || '<p>아직 제출한 기록이 없습니다.</p>'
 }</section></div>`
 }`;
    if ($('#fKind')) {
      const drafts = new Map();
      let previousKind;
      const preserve = () => {
        const key = $('#fKind').value;
        drafts.set(key, { name: $('#fCase').value, proof: $('#fProof').value, note: $('#fNote').value });
      };
      for (const id of ['#fCase', '#fProof', '#fNote']) $(id).oninput = preserve;
      const fill = () => {
        const kind = $('#fKind').value;
        let reason = blocked(kind);
        $('#fAuto').textContent = traceText(trace(kind)) + ' · 같은 탭에서 기록한 시간으로 수동 측정값과 별도입니다.';
        const raw =
          kind === '구매' && inputs[kind]?.sections
            ? purchaseDocs(inputs[kind])[0].join('\n')
            : inputs[kind]?.lines?.join('\n') || '';
        if (raw.length > 8000) reason = '8,000자를 초과했습니다. 원 업무에서 자료를 나누어 주세요.';
        $('#fVersion').textContent = reason || '선택 업무의 현재 제출본';
        $('#fVersion').className = reason ? 'alert' : 'note';
        if (previousKind !== kind) {
          $('#fCase').value = drafts.get(kind)?.name || '';
          $('#fNote').value = drafts.get(kind)?.note || '';
        }
        previousKind = kind;
        $('#fProof').value = reason ? '' : kind === '면담' ? drafts.get(kind)?.proof || '' : raw;
        $('#fProof').readOnly = kind !== '면담';
        $('#fProof').dataset.block = reason ? '1' : '';
        $('#fSubmit').disabled = !!reason || !!$('#useClock')?.disabled;
      };
      $('#fKind').onchange = fill;
      fill();
    }
    if (uid) measureUI(root, rows, e, uid);
    if (review) {
      const dashboard = document.createElement('section');
      dashboard.id = 'pManagement';
      const authors = new Set(rows.map((r) => r.author));
      const pct = (x, n) => (n ? ((100 * x) / n).toFixed(1) + '%' : '—');
      const sum = (items, f) => items.reduce((a, r) => a + f(r), 0);
      const kinds = ['시장', '구매', '면담', '취합', '3조', '4조', '5조','후행주기'];
      dashboard.innerHTML = `<div class="spread"><h2>실증 관리 · 최근 30일</h2><a class="btn" href="#cost">API 사용량과 비용 ↗</a></div><p>제출 참여 ${authors.size}명 / ${uid.startsWith('T') ? 2 : 12}명 · 미판정 ${rows.filter((r) => !r.decision).length}건 · 예외 승인 ${rows.filter((r) => r.decision === '예외 승인').length}건</p>
     <div class="table"><table><thead><tr>${['업무', '제출자', '판본', '판정 중 재검토', '도구 오류율', '누적 단축(초)', '평균 체류(초)'].map((t) => '<th>' + t + '</th>').join('')}</tr></thead><tbody>
     ${kinds
       .map((k) => {
         const group = rows.filter((r) => r.content.kind === k),
           judged = group.filter((r) => r.decision),
           checked = group.filter((r) => r.decision === '확인' && r.content.measure).map((r) => r.content.measure);
         const timed = group.filter((r) => r.content.trace);
         return (
           '<tr>' +
           [
             k,
             new Set(group.map((r) => r.author)).size,
             group.length,
             pct(judged.filter((r) => r.decision === '재검토').length, judged.length),
             pct(
               sum(checked, (m) => m.assistedErrors),
               sum(checked, (m) => m.total),
             ),
             checked.length ? sum(checked, (m) => m.manual + m.manualFix - m.assisted - m.assistedFix) : '—',
             timed.length ? (sum(timed, (r) => r.content.trace.ms) / timed.length / 1000).toFixed(1) : '—',
           ]
             .map((v) => '<td>' + e(v) + '</td>')
             .join('') +
           '</tr>'
         );
       })
       .join(
         '',
       )}</tbody></table></div><small>판본은 재제출 포함입니다. 재검토율은 판정된 판본 기준입니다. 오류와 시간 차이는 일반 확인 건 중 동일 과제 수기 측정만, 체류는 자동 기록이 있는 모든 판본을 집계합니다. — 는 측정 없음입니다.</small>`;
      $('#fStats').before(dashboard);
    }
  }
  let pending = false;
  async function send(op, d = {}) {
    if (pending) return;
    pending = true;
    try {
      const result = await request(endpoint('field/' + op), { uid: data.uid, ...d });
      if (op === 'enter' || op === 'leave') {
        if (op === 'leave') sessionStorage.removeItem('field.clock.' + data.uid);
        localStorage.setItem('p20.identity', crypto.randomUUID());
        location.reload();
        return;
      }
      if (!root.isConnected) return;
      if (op === 'submit') sessionStorage.removeItem('field.clock.' + data.uid);
      if (op === 'submit') {
        clearTrace(d.record.kind);
        parent = null;
      }
      data = result;
      show();
      if (op === 'review' || op === 'submit') message('저장 완료 · 제출 이력에서 확인하세요.');
    } catch (err) {
      message(err.message);
    } finally {
      pending = false;
    }
  }
  function message(v) {
    const el = $('#fStatus');
    if (el) {
      el.textContent = v;
      el.className = 'note';
      el.scrollIntoView({ block: 'nearest' });
    }
  }
  root.onclick = async (ev) => {
    const b = ev.target.closest('button');
    if (!b || pending) return;
    if (b.id === 'fEnter') {
      const key = $('#fKey').value;
      $('#fKey').value = '';
      send('enter', { key });
    }
    if (b.id === 'fLeave') send('leave');
    if (b.id === 'fRefresh') {
      if ($('#fCase')?.value && !confirm('새로고침하면 미제출 입력이 지워집니다. 계속할까요?')) return;
      send('list');
    }
    if (b.dataset.resubmit) {
      parent = data.rows.find((x) => x.id === b.dataset.resubmit);
      $('#fKind').value = parent.content.kind;
      $('#fKind').onchange();
      $('#fKind').disabled = true;
      $('#fCase').value = parent.content.case;
      $('#fCase').readOnly = true;
      $('#fNote').value = '';
      $('#fResubmit').innerHTML =
        `<p class="alert">${e(parent.id.slice(0, 8))} 재검토 · ${e(parent.memo)}</p><button id="fCancelRevision">새 사례로 전환</button>`;
      if (parent.content.kind === '면담') $('#fProof').value = parent.content.evidence;
      $('#fResubmit').scrollIntoView({ block: 'center' });
    }
    if (b.id === 'fCancelRevision' || b.id === 'fRefresh') {
      parent = null;
      if (b.id === 'fCancelRevision') show();
    }
    if (b.dataset.verdict && confirm('검토 결과를 확정할까요?'))
      send('review', {
        id: b.dataset.verdict,
        decision: b.textContent,
        memo: b.closest('details').querySelector('textarea').value,
      });
    if (b.id === 'fSubmit') {
      try {
        await flush();
        const reason = blocked($('#fKind').value);
        if (reason || $('#fProof').dataset.block) throw Error(reason || $('#fVersion').textContent);
        const record = {
          kind: $('#fKind').value,
          case: $('#fCase').value.trim(),
          note: $('#fNote').value.trim(),
          evidence: $('#fProof').value.trim(),
          edition:
            inputs[$('#fKind').value]?.id ||
            ($('#fKind').value === '면담'
              ? 'NOTE'
              : 'C' + $('#fKind').value[0] + '-' + s.desks?.[parseInt($('#fKind').value) - 3]?.records.length),
          market: s.buy.at(-1)?.source,
          gap: inputs[$('#fKind').value]?.gap || false,
          parent: parent?.id,
          trace: trace($('#fKind').value),
          measure: readMeasure(root),
        };
        if (record.case.length < 2 || record.note.length < 4 || record.evidence.length < 4)
          throw Error('사례명은 2자, 근거와 의견은 각각 4자 이상 입력하세요.');
        if (confirm('합성 자료임을 확인하고 30일 보관함에 제출할까요?')) send('submit', { record, id: ticket });
      } catch (err) {
        message(err.message);
      }
    }
  };
  root.innerHTML = '<p id="fStatus">실증함 확인 중…</p>';
  return send('list');
}

const measures = {
  manual: '수작업 초',
  assisted: '도구 사용 초',
  manualFix: '수작업 재작업 초',
  assistedFix: '도구 재작업 초',
  total: '동일 검사 항목 수',
  manualErrors: '수작업 오류 수',
  assistedErrors: '도구 오류 수',
};
function readMeasure(root) {
  if (!root.querySelector('#useClock')?.checked) return null;
  const m = {};
  for (const [k, label] of Object.entries(measures)) {
    const node = root.querySelector('#ft' + k);
    if (node.value === '' || !node.validity.valid) throw Error(label + ' 값을 확인하세요.');
    m[k] = node.valueAsNumber;
  }
  if (m.manualErrors > m.total || m.assistedErrors > m.total) throw Error('오류 수는 검사 항목 수 이하여야 합니다.');
  return m;
}
function result(m) {
  const a = m.manual + m.manualFix,
    b = m.assisted + m.assistedFix;
  return `재작업 포함 ${a}초 → ${b}초 (${a >= b ? '단축' : '증가'} ${Math.abs(a - b)}초) · 오류율 ${((100 * m.manualErrors) / m.total).toFixed(1)}% → ${((100 * m.assistedErrors) / m.total).toFixed(1)}% (검사 ${m.total}건)`;
}
function measureUI(root, rows, e, uid) {
  const $ = (q) => root.querySelector(q);
  const measured = rows.filter((r) => r.content.measure);
  const approved = measured.filter((r) => r.decision === '확인');
  $('#fStats').innerHTML =
    `<section><div class="row"><h2>실증 결과 · 측정 ${measured.length}건 / 검토 확인 ${approved.length}건</h2>
 <button id="fExport" ${rows.some((r) => r.content.trace || r.content.measure) ? '' : 'disabled'}>측정값 CSV</button></div>
 <p>검토자가 확인한 건만 업무별로 합산합니다. 수기 입력을 포함한 관찰값이며 난이도나 숙련도를 보정하지 않습니다.</p>
 ${[...new Set(approved.map((r) => r.content.kind))]
   .map((k) => {
     const group = approved.filter((r) => r.content.kind === k);
     const m = Object.fromEntries(
       Object.keys(measures).map((key) => [key, group.reduce((n, r) => n + r.content.measure[key], 0)]),
     );
     return `<p><b>${e(k)} · ${group.length}건</b>　${result(m)}</p>`;
   })
   .join('')}</section>`;
  root.querySelectorAll('.f-result').forEach((el, i) => {
    const m = rows[i].content.measure;
    if (m) el.textContent = result(m);
  });
  $('#fExport').onclick = () => {
    const vals = [
      [
        '제출번호',
        '참여코드',
        '업무',
        '사례명',
        '판정',
        '제출 UTC',
        '이전 번호',
        '검토 UTC',
        '체류 ms',
        '입력 변경',
        '정정 동작',
        '작업 시작 UTC',
        '최초 입력 UTC',
        '최종 입력 UTC',
        '파일 수',
        ...Object.values(measures),
      ],
      ...rows
        .filter((r) => r.content.trace || r.content.measure)
        .map((r) => [
          r.id,
          r.author,
          r.content.kind,
          r.content.case,
          r.decision || '대기',
          r.created_at,
          r.content.parent || '',
          r.reviewed_at || '',
          r.content.trace?.ms ?? '',
          r.content.trace?.edits ?? '',
          r.content.trace?.changes ?? '',
          ...[r.content.trace?.start, r.content.trace?.firstEdit, r.content.trace?.lastEdit].map((t) =>
            t ? new Date(t).toISOString() : '',
          ),
          r.content.trace?.files ?? '',
          ...Object.keys(measures).map((k) => r.content.measure?.[k] ?? ''),
        ]),
    ];
    const csv = vals
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v)
                .replace(/[\r\n\t]/g, ' ')
                .replace(/^\s*[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(','),
      )
      .join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.download = '실증측정.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  if (!$('#fMeasure')) return;
  const key = 'field.clock.' + uid;
  const running = JSON.parse(sessionStorage.getItem(key) || 'null');
  $('#fMeasure').innerHTML =
    `<label><input type="checkbox" id="useClock" ${running ? 'checked' : ''}> 동일 과제 비교 측정 추가</label>
 <div id="fClockBox" ${running ? '' : 'hidden'}><p>재작업 시간을 분리해 입력하세요. 타이머를 시작한 후 같은 탭에서 업무를 수행하고 여기로 돌아와 종료하세요. 이동 전 입력한 사례와 의견은 저장되지 않습니다.</p>
 <div class="row"><select id="fTarget" aria-label="측정 구간">${Object.entries(measures)
   .slice(0, 4)
   .map(([k, l]) => `<option value="${k}">${l}</option>`)
   .join('')}</select><button id="fClock">측정 시작</button></div>
 <div class="f-pairs">${Object.entries(measures)
   .map(
     ([k, l], i) =>
       `<label>${l}<input id="ft${k}" type="number" min="${[0, 1, 4].includes(i) ? 1 : 0}" max="${i >= 4 ? 10000 : 86400}" step="1" value="${e(running?.values?.[k] ?? ([0, 1, 4].includes(i) ? '' : 0))}"></label>`,
   )
   .join('')}</div><p id="fCalc"></p><button id="fDiscard">측정 초기화</button></div>`;
  const calc = () => {
    try {
      $('#fCalc').textContent = result(readMeasure(root));
    } catch {
      $('#fCalc').textContent = '양쪽 시간과 동일 검사 항목 수를 확인하세요.';
    }
  };
  $('#useClock').onchange = (ev) => {
    $('#fClockBox').hidden = !ev.target.checked;
    calc();
  };
  let current = running?.current || null;
  const persist = () =>
    sessionStorage.setItem(
      key,
      JSON.stringify({
        current,
        values: Object.fromEntries(Object.keys(measures).map((k) => [k, $('#ft' + k).value])),
      }),
    );
  function refresh() {
    $('#fTarget').disabled = !!current;
    if (current) $('#fTarget').value = current.k;
    $('#fClock').textContent = current
      ? '측정 종료 · ' + new Date(current.start).toLocaleTimeString('ko-KR') + ' 시작'
      : '측정 시작';
    $('#useClock').disabled = !!current;
    $('#fSubmit').disabled = !!current || !!$('#fProof').dataset.block;
    calc();
  }
  $('#fClockBox').oninput = () => {
    persist();
    calc();
  };
  $('#fClock').onclick = () => {
    if (!current) current = { start: Date.now(), k: $('#fTarget').value };
    else {
      $('#ft' + current.k).value = Math.max(1, Math.round((Date.now() - current.start) / 1000));
      current = null;
    }
    persist();
    refresh();
  };
  $('#fDiscard').onclick = () => {
    current = null;
    sessionStorage.removeItem(key);
    measureUI(root, rows, e, uid);
    $('#fSubmit').disabled = !!$('#fProof').dataset.block;
  };
  refresh();
}
