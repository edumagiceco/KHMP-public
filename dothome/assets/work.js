export function workspace({d,state,health,btn,opt,panel,table,cards,e,pct}){
 let person='전체',question=0;
 const status=r=>r.stale?'재검토 필요':r.state;
 const reports=()=>Object.values(state.reports).reverse();
 const personal=()=>reports().filter(r=>health.pilot?.[1]!=='W'||r.actor===health.pilot);
 const select=(id,a,v)=>`<select id="${id}">${opt(a.map(x=>[x,x]),v)}</select>`;
 const summary=()=>panel('내 업무 · '+e(health.pilot||'방문자'),cards([
   ['검토 대기',personal().filter(r=>r.state==='미확인'&&!r.stale).length],
   ['보완 필요',personal().filter(r=>['보완 필요','재검토 필요'].includes(r.state)).length],
   ['구판',personal().filter(r=>r.stale).length],['승인 대기',state.pending?1:0]])+
   `<p>V${state.edition} · ${e(d.modelStatus)} · 새 자료나 정정은 판본 관리에서 확인합니다.</p>`+
   btn('tab','검토함',19)+btn('tab','판본 관리',17)+btn('tab','자동 계측',18));
 function desk(){
   const rows=personal().filter(r=>person==='전체'||status(r)===person);
   return panel('업무별 진행 상태',select('wkFilter',['전체','미확인','보완 필요','재검토 필요','대조 완료'],person)+
    table(['업무','담당','판본','상태','열기·복원'],rows.map(r=>[r.id+' · '+e(r.title),e(r.actor||'—'),'V'+r.edition,e(status(r)),btn('openDoc','열기',r.id)+(health.pilot&&health.pilot!==r.actor?'':btn('recover','백업으로 새 초안',r.id))]))+
    '<p>백업에서 기준과 기사 선택을 복원합니다. 승인과 AI 결론은 승계하지 않습니다. 방문자는 로그아웃 전까지, 실증키는 30일 보관합니다.</p>')+
    panel('승인된 수정 기준',table(['대상','수정 전 → 후','수정 이유','승인자','상태'],(state.lessons||[]).map((l,i)=>[e(l.target),e(l.old)+' → '+e(l.new),e(l.reason),e(l.reviewer),l.active?btn('deactivate','사용 중단',i):'사용 중단'])));
 }
 function evidence(job,writer){
   const sources=Object.entries(job.usage||{});
   const text=job.lines.map((s,i)=>{
     const refs=sources.filter(([id])=>s.includes('['+id+']'));
     return `<h3>${['해석','반대 근거와 한계','확인 질문','별도 검증'][i]}</h3><p>${e(s)}</p>`+refs.map(([id])=>`<details><summary>${id} · 근거 문장 보기</summary><p>${e(id==='PRICE'?job.facts['월별 자료']:d.texts[d.news[id][1]].join(' / '))}</p></details>`).join('');
   }).join('');
   return `<p>${e(job.mode)}　/　검증 ${e(job.verify)}　/　입력 지문 ${e(job.digest.slice(0,12))}</p>`+
    (job.restored?'<p>복원 기준 '+e(job.restored)+'</p>':'')+
    table(['근거','주제·사용 분류','대조 결과'],sources.map(([id,v])=>id==='PRICE'?[id,'합성 가격표 · '+e(v),e(job.facts['월별 자료'])]:[id,e(d.topics[d.news[id][1]])+' · '+e(v),d.official[id]?.[0]||'공식 대조 없음']))+text+
    (job.lessons||[]).map(l=>'<p class="tmRef">이전 승인 기준 · '+e(l.reason)+' / '+e(l.new)+'</p>').join('')+
    (job.edits||[]).map(l=>`<p>변경 전　${e(l.old)}<br>수정 후　${e(l.new)}<br>사유　${e(l.reason)} · ${e(l.by)}</p>`).join('')+
    (writer?`<details><summary>문장 수정 요청 · 재검토 필요</summary><form id="wkRevise"><select name="line"><option value="0">해석</option><option value="1">한계</option><option value="2">질문</option></select><textarea name="text" required maxlength="150" placeholder="새 문장 · 기사 번호는 자동 유지"></textarea><input name="reason" required maxlength="120" placeholder="수정 이유와 향후 적용할 기준"><button>수정본 제출</button></form></details>`:'');
 }
 function metrics(){
  const rows=reports();
  const groups=k=>[...new Set(rows.map(x=>x[k]))].map(group=>{
    const a=rows.filter(x=>x[k]===group),total=k=>a.reduce((n,v)=>n+(v[k]||0),0);
    return [e(group||'—'),a.length,a.filter(x=>!x.stale&&x.state==='대조 완료').length,(total('active')/a.length).toFixed(1),pct(a.filter(x=>x.errors).length/a.length),pct(a.filter(x=>x.returns).length/a.length),a.some(x=>x.cost==null)?'미확인':'$'+(total('cost')/1e9).toFixed(6)];
  });
  return panel('조·담당자별 비교',table(['구분','작성','유효 완료','평균 활동 초','오류율','재작업률','생성비 상한'],[...groups('team'),...groups('actor')])+'<p>이 실증 공간 안의 보고서에 한합니다. 방문자는 가상 조를 선택하고 실증키는 본인 조에서만 조회합니다.</p>');
 }
 function cases(){
  const r=d.cases[question];
  return panel('검증 연습 · 합성 반례',`<p>${question+1} / ${d.cases.length}　원문　${e(r[1])}</p><h3>검토 문장　${e(r[2])}</h3>`+
    btn('quiz','근거 일치','yes')+btn('quiz','확인 필요','no')+'<p id="wkAnswer" role="status"></p>'+btn('nextCase','다음 문항'));
 }
 function answer(v){const t=d.cases[question][3];return ((v==='yes')===(t==='근거 일치')?'정답':'재검토')+' · '+t}
 function shift(){question=(question+1)%d.cases.length}
 return {summary,desk,evidence,metrics,cases,answer,shift,filter:v=>person=v};
}
