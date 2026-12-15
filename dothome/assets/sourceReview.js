const labels={plan:'조사 질문 설계',collect:'원문 추가 조사',verify:'AI 교차검증·보완',audit:'독립 재검증',done:'최종 검사'};
export function sourceReview(job,e){
 const r=job.review;
 if(!r)return job.previousReview?'<p class="alert">새 판본입니다. 이전 AI 검증 결과를 해제했습니다. 원문과 다시 대조하세요.</p>':'';
 const issues=Object.values(r.issues),docs=Object.values(r.docs),done=r.phase==='done';
 const groups=[...new Set(issues.map(i=>i.group))];
 const steps=Object.keys(labels).filter(k=>job.reviewMode==='deep'||!['plan','audit'].includes(k));
 const detail=v=>{
    const ok=v.status==='대조 완료',change=r.changes.find(x=>x.claim===v.claim);
    return `<details class="rv-card" ${!ok&&done?'open':''}>
    <summary><span class="${ok?'rv-pass':'rv-open'}">${e(v.status)}</span> ${e([v.id,v.label,v.claim].join(' '))}</summary>
    <div class="rv-pair"><div><b>${v.before?'검토 문장':'사건 대조'}</b><p>${e(v.before||v.refs.join(' · '))}</p>
    ${v.query?`<p>조사 질문 · ${e(v.query)}</p>`:''}
    ${v.units.map(u=>`<p><small>${e([u.text,u.phase,u.match].join(' · '))}</small><br>
      ${[['주체·대상',u.subjects],['수량',u.values],['시점',u.dates],['조건',u.conditions]].map(([label,items])=>`<small>${label} · ${e(items?.join(', ')||(label==='주체·대상'?'문맥 확인':'표시 없음'))}　</small>`).join('')}</p>`).join('')}
    ${change?`<p class="rv-pass">자동 보완 후 재검사</p><p>${e(change.after)}</p>`:v.proposal?`<p>미적용 제안 · ${e(v.proposal)}</p>`:''}
    ${v.arbitration?`<p class="rv-ruling">${e(v.arbitration)}</p>`:''}
    <p><b>판정 근거</b>　${e(v.reason||'추가 확인 중이거나 충분한 근거가 없습니다.')}</p>
    ${ok?'':`<p class="rv-question">${e(v.question)}</p>`}
    ${v.search?`<p><small>${e(v.search.from+' ~ '+v.search.to)} · 후속 제목 ${v.search.titles}건 중 변경 후보 ${v.search.changes.length}건 · 미조회 ${e(v.search.missing.join(', ')||'없음')}</small></p>${v.search.changes.map(s=>`<p>${e(s)}</p>`).join('')}`:''}
    ${(v.dates||[]).map(t=>`<p><small>${e(t)}</small></p>`).join('')}</div>
    <div><b>대조한 원문</b>${v.evidence.map(key=>{
       const d=r.docs[key.split('-')[0]];
       return `<blockquote><a href="${e(d.url)}" target="_blank" rel="noopener noreferrer">${e(key+' · '+d.org+' · '+d.date)} ↗</a><br>${e(d.lines[key])}</blockquote>`;
    }).join('')||'<p>직접 연결된 근거 없음</p>'}</div></div></details>`
 };
 return `<section class="ig-box" id="rvPanel" aria-live="polite"><div class="spread"><h2>AI 원문 재검증</h2>
 <b>${done?r.note?'직접 확인 필요':'대조 종료':e(labels[r.phase])+' 중'}</b></div>
 <div class="ig-track">${steps.map(k=>{
    const s=r.timeline.find(t=>t.stage===k);
    return `<span class="${s?.ok?'ig-on':k===r.phase&&!done?'rv-active':''}">${labels[k]}<br>${s?(s.ok?'완료':'보류')+' · '+s.seconds+'초':k===r.phase?done?'종료':'진행 중':done?'생략':'대기'}</span>`
 }).join('')}</div>
 <div class="rv-stats"><div>최초 검토<b>${r.initial}건</b></div><div>AI 대조 완료<b>${r.resolved}건</b></div><div>자동 보완<b>${r.changes.length}문장</b></div><div>미결·보류<b>${done?job.unresolved.length+job.checks.filter(v=>v.state==='fail'&&!job.unresolved.includes(v.id)).length+'건':'검증 중'}</b></div></div>
 ${r.note?`<p class="alert">${e(r.note)}</p>`:''}
 <p>추가 요청 ${r.calls}회 · 전체 ${job.calls}/${job.reviewMode==='deep'?7:job.reviewMode==='case'?1:5}회 · ${e(job.model)}　${(r.tokens||[]).map(t=>e(t.step)+' '+(t.input+t.output).toLocaleString()+' 토큰').join(' / ')}</p>
 <small>추가 조사 비용은 관리자 화면의 해당 보고서에 합산됩니다. 같은 발표를 인용한 기사는 별도 독립 확인으로 계산하지 않습니다.</small>
 ${docs.length?`<details id="rvSources"><summary>재조회한 목록 ${r.indexCount}건 · 본문 확보 ${docs.filter(d=>d.count).length}/${docs.length}건 · 추가 후보 ${r.extra.length}건</summary>
 <p>${e(r.asOf)} · 목록 조회 실패 ${e(r.failedIndexes.join(', ')||'없음')} · 발행처 최신 목록과 읽을 수 있는 본문 기준</p>
 ${docs.map(d=>`<p><a href="${e(d.url)}" target="_blank" rel="noopener noreferrer">${e(d.id+' · '+d.title)} ↗</a><br>${e(d.origin)} · ${d.count}단락 탐색 / ${Object.keys(d.lines).length}단락 선별 · ${e(d.phase)} · 정정·변경 단서 ${d.risk.length}건</p>`).join('')}</details>`:''}
 ${groups.map(g=>`<h3>${e(g+' · '+(job.events.find(x=>x.id===g)?.title||'추가 확인'))}</h3>${issues.filter(i=>i.group===g).map(detail).join('')}`).join('')}
 ${done&&r.initial?`<p>최초 경고 중 자동 대조 완료 ${Math.round(r.resolved/r.initial*100)}% · 최종 승인은 검토자가 진행합니다.</p>`:''}</section>`
}
