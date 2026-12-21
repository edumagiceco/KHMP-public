import {estimate,aiProgress} from './uxplus.js?v=u4';
import {request,endpoint} from './client.js?v=recover1';
export function team3(root,s,log,role,esc,health){
 const $=q=>root.querySelector(q), e=x=>esc(String(x??'')), reviewer=role==='검토자', writer=role==='작성자';
 const key='t3work:'+(health.pilot||health.storageId), demo='2026Q4';
 const recordKey=x=>JSON.stringify([x.who,x.where,x.sheet,(x.msg||'').split('(')[0].replace(/[\d,]/g,'')]);
 const currentAudit=a=>{
  if(!a?.dues)return a||{};
  const today=new Date(Date.now()+32400000).toISOString().slice(0,10);
  return {...a,late:a.dues.filter(x=>x<today).length}
 };
 const meta=()=>currentAudit(item?.summary?.audit);
 const refAt=i=>state.tickets[i]?.ref||'W'+(i+1);
 const labelAt=i=>refAt(i)+' · '+(state.tickets[i]?.code||'저장 전');
 function startView(){
    return `<div class="t3entry">
    ${[['start','새 분기 업무','분기와 자료 기준일 확인'],['again','이전 업무','종료 기록 검색·재개'],['check','검토 요청','변경 내용과 예외 확인'],['sample','예제로 실습','원본 회신 12건 취합']].map(([k,l,h],i)=>`<button data-start="${k}" ${reviewer&&(i===0||i===3)?'disabled':''}><small>0${i+1}</small><strong>${l}</strong><span>${h}</span></button>`).join('')}</div>`;
 }
 function flowView(){
    if(!job)return startView();
    const a=meta(),review=['검토 요청','검토 완료'].includes(item.stage);
    const pos=terminal(item.stage)?5:item.stage==='검토 완료'?5:review?4:!a.complete?0:a.mismatch&&!state.reason?1:a.open?2:3;
    const next=['자료 취합 범위를 확인하세요.','기간 차이의 사유를 기록하세요.','미처리 경고를 확인하세요.','문안을 작성하고 제출 조건을 확인하세요.','검토함에서 판정하세요.',terminal(item.stage)?item.stage+' · 업무함에서 후속 내역을 확인하세요.':'검토 완료본을 내려받으세요.'][pos];
    return `<div class="t3flow">${['접수','검증','정정','보고','검토'].map((v,i)=>`<button data-panel="${['업무','접수·정정','접수·정정','보고·검토','검토함'][i]}" class="${i<pos?'past':i===pos?'here':''}">${i<pos?'✓ ':''}${v}</button>`).join('')}</div><p>${e(a.block?.length&&!review&&item.stage!=='종료'?a.block.join(' · '):next)} · ${pos===4?'검토자':pos===5?'기록 조회':'작성자'}</p>`
 }
 function searchJobs(){
    return `<details id="t3library"><summary>업무 검색 · 종료 기록 · 예외 관리대장</summary>
      <input id="t3search" type="search" placeholder="분기, 업무번호 또는 상태" aria-label="업무 검색">
      ${rows.map(r=>{const m=JSON.parse(r.summary);return `<div data-archive><button data-job="${e(r.job)}">${e(r.period)} · ${e(r.job)} · ${e(r.stage)}</button> ${m.follow?'예외 후속일 '+e(m.follow):''}</div>`}).join('')||'저장된 업무가 없습니다.'}</details>`;
 }
 const day=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
 const nextStatus=f=>f.closed?'확인 완료':f.due<day()?'기한 경과':f.due===day()?'오늘 도래':Date.parse(f.due)-Date.parse(day())<=604800000?'7일 이내':'예정';
 const terminal=x=>['종료','중단','취소','정상 종료','후속 관리 중'].includes(x);
 const grouped=()=>rows.map(x=>({...x,...JSON.parse(x.summary)}));
 const median=xs=>{if(!xs.length)return '—';const a=[...xs].sort((x,y)=>x-y),i=Math.floor(a.length/2);return (a.length%2?a[i]:(a[i]+a[i-1])/2).toFixed(1)};
 let measured={},tick=Date.now(),pulse=tick,paused=false;
 function clockStep(){
   const now=Date.now(),elapsed=(now-tick)/1000;tick=now;
   if(!ready||!job||pending||!item||item.v!==version||terminal(item.stage)||item.stage==='검토 완료')return;
   const phase=paused||document.hidden||now-pulse>90000?'wait':reviewer||item.stage==='검토 요청'?'review':item.feedback?'edit':'active';
   measured[phase]=(measured[phase]||0)+elapsed;
 }
 const timing=setInterval(clockStep,1000);
 for(const ev of ['keydown','pointerdown','focusin'])root.addEventListener(ev,()=>{clockStep();pulse=Date.now()});
 const durations=()=>{clockStep();return Object.fromEntries(Object.entries(measured).map(([k,v])=>[k,Math.round(v)]))};
 function nextOptions(){
    return `<div class="t3line">
     <label>실증 구분 <select id="caseGroup"><option>교육 실습</option><option>자동시험</option>${health.pilot&&!health.pilot.startsWith('T')?'<option>현업 실증</option>':''}</select></label>
     <label>비교 과제 <select id="caseTask">${['분기 취합','정정 대조','보고 작성','검토 인계'].map(v=>'<option>'+v+'</option>').join('')}</select></label></div>`
 }
 function followPanel(){
    if(!job)return '';
    const items=item.currentFollow||state.followups||[],x=JSON.parse(rows.find(r=>r.job===job)?.summary||'{}').next||{}, active=items.filter(f=>!f.closed);
    return `<div class="nxbox"><h3>예외 후속 관리 · 진행 ${active.length}건</h3>
    <p>최신 후속 대장 · 원 승인본은 판정 당시 상태를 유지합니다.</p><p>${health.pilot?'보관 만료 예정 '+e(x.until||'저장 후 산출'):'방문자는 로그아웃 시 삭제됩니다.'} · 기한이 더 늦으면 근거 ZIP을 먼저 보관하고 승인된 내부 대장으로 이관하세요.</p>
    ${items.map(f=>`<section class="nxrow"><b>${e(f.id)} · ${nextStatus(f)} · ${e(f.due)}</b>　${e(f.owner)}<p>인정 ${e(f.by)} · ${e(f.at)} / ${e(f.reason)} / ${e(f.decision)}</p>
    ${!f.closed&&(!health.pilot||f.due>=x.until)?'<strong class="nxalert">보관기간 충돌 · 이관 필요</strong>':''}
    ${f.closed?`<p>확인 ${e(f.closed)} · ${e(f.closedBy)} · ${e(f.note)}</p>`:!reviewer&&item.v===version&&['검토 완료','후속 관리 중','작성 중','보완 요청'].includes(item.stage)?`<input maxlength="300" placeholder="후속 확인 결과 6자 이상" aria-label="후속 확인 결과"><button data-follow="${e(f.id)}">확인 결과 기록</button>`:''}</section>`).join('')||'<p>등록된 후속 확인이 없습니다.</p>'}</div>`
 }
 function inbox(){
   const tasks=[];
   function push(r,type,due,owner,desc){tasks.push({id:r.job,type,due,owner,desc,priority:due&&due<day()?0:due===day()?1:due?2:3})}
   for(const r of grouped()){
     const x=r.next||{};
     for(const f of x.follow||[])if(!f.closed)push(r,'예외 재확인',f.due,f.owner,!health.pilot||f.due>=x.until?'보관 만료 전 이관':'후속 확인');
     if(terminal(r.stage))continue;
     if(r.stage==='검토 요청')push(r,'검토 대기',x.due,'검토자',r.period);
     if(x.unanswered)push(r,'미답변',null,x.person,x.unanswered+'건');
     if(r.audit?.open)push(r,r.audit.waiting?'정정·회신':'자료 대조',[...(r.audit.dues||[])].sort()[0],x.owners?.join(', ')||'지정 필요',r.audit.open+'건');
     if(!r.audit?.complete)push(r,'취합',null,x.person,'미제출 확인');
   }
   const sorted=tasks.sort((a,b)=>a.priority-b.priority||String(a.due).localeCompare(String(b.due)));
   return `<h3>통합 확인사항 · ${day()}</h3><div class="t3cards">${cards([['기한 경과',tasks.filter(x=>x.priority===0).length],['오늘 확인',tasks.filter(x=>x.priority===1).length],['미답변 업무',tasks.filter(x=>x.type==='미답변').length],['예외 재확인',tasks.filter(x=>x.type==='예외 재확인').length]])}</div>
    <label>업무 또는 담당 검색 <input id="nxfilter" type="search" placeholder="담당, 기한, 업무번호"></label>
    ${sorted.map(t=>`<div data-taskrow class="nxrow"><button data-job="${e(t.id)}">${e(t.id)}</button> <strong class="${t.priority<2?'nxalert':''}">${e(t.type)} · ${e(t.due||'기한 미지정')}</strong>　${e(t.owner)} / ${e(t.desc)}</div>`).join('')||'<p>현재 권한에서 대기 중인 업무가 없습니다.</p>'}${followPanel()}`
 }
 function answers(){
   const comments=state.comments||[];
   return `${state.carry?`<p>재개 · ${e(state.carry.why)} / 미처리 ${e(state.carry.pending.join(', ')||'없음')} / 이전 예외 ${e(state.carry.priorException||'없음')} / 이전 의견 ${e(state.carry.memo)}</p>`:''}
    ${comments.length?`<h3>검토 지적과 답변 · ${comments.length}건</h3>`:''}
    ${comments.map(c=>`<div class="nxrow"><strong>${e(c.id)} · 제${c.v}판 · ${c.confirmed?'검토 확인':c.answer?'답변 등록':'미답변'}</strong><p>${e(c.text)}</p>
    ${writable()&&!c.confirmed?`<textarea aria-label="${e(c.id)} 답변" data-answer="${e(c.id)}" maxlength="350" placeholder="수정 근거와 답변 4자 이상">${e(c.answer)}</textarea>`:`<p>답변 · ${e(c.answer||'대기')}</p>`}</div>`).join('')}`
 }
 function eventHistory(){
   return `<details><summary>경고별 사건 이력 · 번호별 재발 및 해소</summary>${Object.entries(state.incidents||{}).map(([k,log])=>`<p><strong>${e(k)}</strong>　${log.map(v=>e('제'+v.v+'판 '+v.at+' '+v.stage+' '+v.owner)).join(' → ')}</p>`).join('')||'기록 없음'}</details>`
 }
 function performance(){
   const sets=new Map(),lines=['업무 비교 · 실습/시험과 현업을 합산하지 않습니다.','유형·과제별 동일 업무의 수동 기준시간과 저장된 활동시간 비교 (초)'];
   for(const r of grouped()){
     const x=r.next||{},k=(x.cohort||'기존 실습')+' / '+(x.taskName||'기존 분류');
     if(!sets.has(k))sets.set(k,[]);sets.get(k).push(r)
   }
   for(const [k,g] of sets){
     const total=key=>g.reduce((v,r)=>v+(r.next?.times?.[key]||0),0);
     const active=r=>['active','review','edit'].reduce((n,key)=>n+(r.next?.times?.[key]||0),0);
     const pairs=g.filter(x=>x.baseline>0&&active(x)>0&&(['검토 완료','정상 종료'].includes(x.stage)||x.stage==='후속 관리 중'&&x.reviewArchive==='yes'));
     const sum=key=>g.reduce((n,r)=>n+(r[key]||0),0),errors=g.filter(r=>r.rating==='오판').length,rated=g.filter(r=>r.rating).length;
     const issues=Object.create(null),models=new Map();
     for(const x of g.flatMap(r=>r.trends||[])){
       const id=x.period+' · '+x.model,m=models.get(id)||{all:0,hold:0,retry:0,edit:0,wrong:0};
       m.all++;m.hold+=Number(x.judgment==='hold');m.retry+=Number(x.retry);m.edit+=Number(x.rating==='수정 필요');m.wrong+=Number(x.rating==='오판');models.set(id,m)
     }
     for(const r of g)for(const [name,n] of Object.entries(r.next?.failures||{}))issues[name]=(issues[name]||0)+n;
     lines.push('',k+' · '+g.length+'건 / 참여 식별자 '+new Set(g.map(r=>r.next?.person).filter(Boolean)).size+'개 / 완료 짝표본 '+pairs.length+'건',
      '중앙값 · 기존 '+median(pairs.map(x=>x.baseline*60))+' / 활동 '+median(pairs.map(active))+' / 시간 차 '+median(pairs.map(x=>x.baseline*60-active(x))),
      '기록 합계 · 작성 '+total('active')+' / 대기 '+total('wait')+' / 검토 '+total('review')+' / 수정 '+total('edit')+' / AI 응답 '+total('ai'),
      '문안 오판율 '+(rated?(100*errors/rated).toFixed(1)+'% ('+errors+'/'+rated+')':'평가 없음')+' / 보완 '+sum('returns')+'회 / 만족도 중앙값 '+median(g.filter(x=>x.satisfaction).map(x=>x.satisfaction))+' / 5',
      '비용 상한 추정 '+(sum('nano')*1327.7/1e9).toFixed(2)+'원 · 비용 미확인 '+sum('unknown')+'회',
      '검증 원인 · '+(Object.entries(issues).map(([x,n])=>x+' '+n+'건').join(', ')||'해당 없음'))
     for(const [id,m] of models)lines.push(id+' · '+m.all+'건 / 보류 '+m.hold+' / 재검증 '+m.retry+' / 수정 '+m.edit+' / 오판 '+m.wrong)
   }
   return lines.join('\n')
 }

 function track(){return performance()}
 function factsPanel(lock){
  const a=meta();
  if(!job)return '<p>새 업무를 만들면 원자료 기준 분기와 경고를 확인할 수 있습니다.</p>';
  return `<section class="t3audit"><div class="t3line"><b>${e(a.edition)} · ${e(a.range||'기간 미확인')}</b>
    <span>업무 ${e(title())} / 자료 ${e(a.q||'미확인')} · ${e(a.periodType)}</span>
    <strong class="${a.mismatch?'warn':''}">${a.mismatch?'기간 차이 확인':'기간 일치'}</strong></div>
   <details><summary>제출처별 기간 대조 · ${a.periods?.errors?.length||0}건 확인</summary>${(a.periods?.rows||[]).map(x=>`<p>${e(x.name)} · ${e(x.raw||'공란')} → ${e(x.standard)} · ${e(x.status)}</p>`).join('')||'제출처 개별 회신이 없는 내장 예시입니다.'}</details>
   ${a.mismatch||state.reason?`<label>기간 차이 사유 <input data-meta="reason" maxlength="180" value="${e(state.reason)}" ${lock?'disabled':''} placeholder="이전 분기 활용 사유 6자 이상"></label>`:''}
   <div class="t3line"><label>검토 범위 <select data-meta="scope" ${lock?'disabled':''}><option>행정</option><option ${state.scope==='종합'?'selected':''}>종합</option></select></label>
   <span>접수 ${a.complete?'완료':'누락'} · 전망 ${a.fresh?'계산됨':'재계산 필요'} · 행정 검토 ${e(item.stage)}</span></div>
   <details><summary>입력자료별 판본 · ${e(a.engine)} / ${e(a.hash)}</summary><p>${e(a.effects)}</p>${Object.entries(a.parts||{}).map(([k,v])=>`<p>${e(({source:'출처',edition:'회신판',engine:'엔진',fc:'주기계획',tp:'일정',rq:'제출 조건',result:'취합표',settings:'설정'})[k])} · ${e(v)}</p>`).join('')}</details>
   <p>행정 검토는 기술 승인을 포함하지 않습니다. 종합 검토는 원본 화면에서 전망을 다시 계산한 후 요청하세요.</p>
   ${state.accepted?`<p>예외 인정 · ${e(state.reviewer)} / ${e(state.acceptedAt)} / 후속 확인 ${e(state.follow)} · ${e(item.feedback)}</p>`:''}
   <p>${state.accepted?'검토자 예외 인정 · 원자료 경고 유지':a.block?.length?'확인할 사항 · '+e(a.block.join(' / ')):'저장된 판본 기준 · 추가 확인 사항 없음'}</p></section>`
 }
 function reviewBox(){
  if(!job)return `<div class="upPreview"><b>${rows.length?'업무를 선택하세요.':'검토 요청받은 업무가 없습니다.'}</b><p>검토자에게는 제출된 판본만 보입니다. 아래 예시에서 확인할 항목을 미리 볼 수 있습니다.</p><div class="upActions"><button data-art="brief">예시 검토본 보기</button>${!reviewer?'<button data-start="start">새 업무 시작</button>':'<a href="#field">실증함 확인</a>'}</div></div>`;
  const a=meta(), entries=Object.entries(state.resolved||{});
  return factsPanel(!writable())+`<h3>제출 전후 확인</h3><p>${e(state.delta?.join(' / ')||'직전 제출과 비교할 판본이 없습니다.')}</p>
  <div class="t3cards">${cards([['원자료 경고',a.total],['대조 미완료',a.open],['정정 후 해소',entries.length],['기한 경과',a.late]])}</div>
  <p>자료판 ${e(a.hash)} · 검토 범위 ${e(state.scope||'행정')} · 예외 사유 ${e(state.exception||'없음')}</p>
  ${entries.map(([k,x])=>`<p>해소 · ${e(k)} / ${e(x.edition)} / ${e(x.issue.where)} / 기존 의견 ${e(x.ticket.note)}</p>`).join('')}
  ${read().issues.map((x,i)=>`<p><button data-ref="${e(refAt(i))}">${e(labelAt(i))}</button> ${e(x.where)} · ${e(state.tickets[i].stage)} · ${e(state.tickets[i].who)} · ${e(state.tickets[i].note)}</p>`).join('')}
  <p>작성 의견 · ${e(state.memo||'미입력')}</p>
  ${history.filter(h=>h.v<=item.v).slice(-6).reverse().map(h=>`<p>제${h.v}판 · ${e(h.event)} · ${e(h.summary.audit?.edition)} · ${e((h.summary.changed||[]).join(' / ')||'상태 기록')}</p>`).join('')}
  <button data-panel="보고·검토">근거와 보고서 대조 및 판정</button>`
 }
 function comparison(a){
  if(!a?.facts)return '';
  return `<details class="t3proof"><summary>문장별 원자료 대조 · ${a.facts.n}개 경고</summary>
  <div class="pair"><p>검증 대장 · 총 ${a.facts.n} / 대조 ${a.facts.d} / 미처리 ${a.facts.o}</p><p>${e(a.summary)}</p></div>
  ${read().issues.map((x,i)=>{
    const ref=refAt(i),t=state.tickets[i];
    return `<div class="pair"><p><button data-ref="${ref}">${ref} · ${e(t.code)}</button> ${e(x.msg)}<br>${e(t.stage)} · ${e(t.note)}</p><p>${e(a.letter.split('\n').find(l=>l.startsWith('['+ref+']'))||'추가 정정 요청 없음')}<br>${e(a.handoff.split('\n').find(l=>l.startsWith('['+ref+']'))||a.handoff)}</p></div>`
  }).join('')}
  <div class="pair"><p>승인된 합성 상태 · ${e(a.status)} / ${e(a.refs.join(', '))}</p><p>권고 · ${e(a.focus)}<br>요청 · ${e(a.request)}<br>인계 · ${e(a.transfer)}</p></div></details>`
 }
 function teamStats(summaries){
  const count=k=>summaries.reduce((n,x,i)=>n+(terminal(rows[i].stage)?0:(x.audit?.[k]||0)),0), rated=summaries.filter(x=>x.rating);
  const due=rows.map((r,i)=>({...r,x:summaries[i]})).filter(r=>!terminal(r.stage));

  const amended=rated.filter(x=>x.rating==='수정 필요').length;
  return `<h3>부서장 요약 · 열람 가능한 업무</h3>
   <div class="t3cards">${cards([['회신 대기',count('waiting')],['기한 경과',count('late')],['오류 해소',count('fixed')],['담당 미지정',count('missing')]])}</div>
   ${due.sort((a,b)=>(b.x.audit?.late||0)-(a.x.audit?.late||0)).map(x=>`<p><button data-job="${e(x.job)}">${e(x.job)}</button> ${e(x.stage)} · ${e(x.x.audit?.edition)} · 기한 경과 ${x.x.audit?.late||0}건 · ${e(x.x.changed?.slice(0,2).join(' / '))}</p>`).join('')}
   <p>현재 업무의 회신 기한 기준입니다. 예외 후속일은 통합 업무함에서 확인하세요. 열람 기록 전체 평가 ${rated.length}건 · 수정 필요 ${rated.length?(100*amended/rated.length).toFixed(1)+'%':'미평가'} · 오판 ${rated.filter(x=>x.rating==='오판').length}건 · 근거 누락 ${summaries.reduce((n,v)=>n+(v.quality?.missing||0),0)}건</p>
   <p>최신 판본 기준 · 비용과 반려는 업무 누적입니다. 실습값을 현업 실적으로 사용하지 마세요.</p>`
 }

 let queued=null, reading=false;
 let audience='담당자';
 let rows=[],job='',version=0,item,history=[],state,source,initial,dirty=false,pending=false,external=false,restoring=false,tab=reviewer?'검토함':'업무',timer,began=Date.now(),ready=false;
 const tabs=['업무','통합 업무함','접수·정정','판본 비교','검토함','보고·검토','실증 현황','사용 안내'],extra=['판본 비교','실증 현황','사용 안내'];
 const btn=(id,label,off=false,main=false)=>`<button id="t3${id}" ${off?'disabled':''} class="${main?'primary':''}">${label}</button>`;
 root.innerHTML=`<section class="t3bar"><div class="t3line"><h1>후행주기 종합관리</h1><b title="실습 자료 r61">3조 · 합성 실습</b>${btn('pause','대기 시작')}${btn('wide','넓게 보기')}<a href="#field">실증함</a></div>
 <p>내장 자료로 만든 작업과 의견만 닷홈에 저장됩니다. ${health.pilot?'개인키 · 마지막 저장 후 30일':'방문자 · 현재 세션에서만 조회, 로그아웃 시 삭제'}</p>
 <div id="t3flow"></div><div id="t3top" class="t3line"></div><div id="t3state" role="status">자료 준비 중…</div>
 <div class="t3tabs">${tabs.filter(t=>!extra.includes(t)).map(t=>`<button data-panel="${t}">${t}</button>`).join('')}<details id="t3more"><summary>더보기</summary>${extra.map(t=>`<button data-panel="${t}">${t}</button>`).join('')}</details></div><div id="t3pane"></div></section>
 <iframe title="3조 저장조 포화도 관리" sandbox="allow-scripts allow-downloads allow-modals"></iframe>`;
 const manual=new Map();
 function manualKey(x){return x.id||x.parentElement.querySelector('[data-follow]')?.dataset.follow}
 function abandon(){
   if(!manual.size)return true;
   if(!confirm('아직 제출하지 않은 검토 의견 또는 후속 기록이 있습니다. 버리고 이동할까요?'))return false;
   manual.clear();return true
 }
 root.upManual=()=>manual.size;
 root.upClear=()=>manual.clear();
 const manualSelector='#t3feedback,#followOwner,#t3follow,#t3accept,#referenceCase,#endNote,#t3why,.nxrow input[placeholder="후속 확인 결과 6자 이상"]';
 root.addEventListener('input',ev=>{
   const x=ev.target;if(!x.matches(manualSelector))return;
   const k=manualKey(x),v=x.type==='checkbox'?x.checked:x.value;
   if(k&&v)manual.set(k,v);else manual.delete(k)
 },true);
 const frame=$('iframe'),status=msg=>$('#t3state').textContent=msg;
 const writable=()=>!reviewer&&!external&&!restoring&&(!job||item?.v===version&&['작성 중','보완 요청'].includes(item.stage));
 const title=()=>rows.find(r=>r.job===job)?.period||(source?.result?.period?.startsWith('26.7.')?'2026Q3':demo);
 const desc=()=>job?job+' · '+title()+' · v'+item.v+' '+item.stage:'미등록 사례';
 const read=()=>JSON.parse(state.raw).result;
 const fresh=raw=>({raw,baseline:0,seconds:0,memo:'',tickets:JSON.parse(raw).result.issues.map(()=>({who:'',stage:'미확인',note:''}))});
 const time=()=>state.seconds+Math.floor((Date.now()-began)/1000);
 function changed(){
  if(!writable())return;
  dirty=true;status(job?'저장 대기 중…':'새 업무를 만들어 변경값을 보관하세요.');
  clearTimeout(timer);if(job)timer=setTimeout(()=>act('save'),900);
 }
 function loadFrame(raw){
  restoring=true;frame.inert=true;draw();
  if(external){external=false;initial=null;frame.src='team3.php';return}
  frame.contentWindow.postMessage({type:'t3-load',raw},'*');
 }
 function accept(d,load){
  measured={...(d.item.state.times||{})};tick=pulse=Date.now();paused=false;
  rows=d.rows;item=d.item;version=d.version;history=d.history;state=structuredClone(item.state);
  source=JSON.parse(state.raw);dirty=false;began=Date.now();
  if(load)loadFrame(state.raw);
  localStorage.setItem(key,job);draw();
 }
 async function api(op,args={}){
  const d=await request(endpoint('t3/'+op),args);
  if(d.error)throw Error(d.error);return d;
 }
 async function act(op,args={}){
  if(pending)return;
  if(['open','new','restore'].includes(op)&&!abandon()){if($('#t3jobs'))$('#t3jobs').value=job;return}
  if(reading){status('자료를 읽고 있습니다. 취합이 끝나면 다시 시도하세요.');return}
  if((restoring||external)&&op!=='open'){status('저장된 판본을 다시 연 뒤 진행하세요.');return}
  const focus=document.activeElement, selector=focus?.dataset?.answer?'[data-answer="'+focus.dataset.answer+'"]':focus?.dataset?.key?'[data-i="'+focus.closest('fieldset').dataset.i+'"] [data-key="'+focus.dataset.key+'"]':focus?.id==='t3memo'?'#t3memo':focus?.dataset?.meta?'[data-meta="'+focus.dataset.meta+'"]':null;
  args.times=durations();
  const caret=selector?focus.selectionStart:null;
  if(['open','restore','close','review','ai','reopen','follow','new'].filter(x=>job||x!=='new').includes(op)&&dirty){status('먼저 현재 변경을 저장하세요.');return}
  if(['submit','save'].includes(op)&&(!job||!writable()))return;
  if(['new','save','submit'].includes(op)){
    if(external||restoring||reviewer)return;
    args.state={...state,seconds:time(),answers:Object.fromEntries((state.comments||[]).map(c=>[c.id,c.answer]))};
    if(op==='submit')args.reviewDue=$('#reviewDue')?.value||'';
    if(op==='new'){args.cohort=$('#caseGroup')?.value||'교육 실습';args.taskName=$('#caseTask')?.value||'분기 취합'}
    if(op==='new'&&job){
      args.copyMode=$('#t3copy').value;args.copyFrom=job;
      const data=JSON.parse(initial);
      if(args.copyMode==='settings'){data.settings=source.settings;delete data.settings.unitFix;delete data.archive;data.calculated=false;data.transferred=false}
      args.state=args.copyMode==='settings'?fresh(JSON.stringify(data)):{...args.state,seconds:0,memo:''};
    }
  }
  clearTimeout(timer);
  const finish=op==='ai'&&args.consent?aiProgress(root,'후행주기'):null;
  pending=true;root.setAttribute('aria-busy','true');$('#t3pane').inert=true;frame.inert=true;status('처리 중…');
  try{
    const d=await api(op,{id:job,version,...args});
    if(finish)finish(d.item.state.ai);
    if(['review','close','follow','reopen'].includes(op))manual.clear();
    job=d.id||args.id||job;accept(d,['open','restore','reopen'].includes(op)||!!args.copyFrom);
    if(!['open','save'].includes(op))log('3조 후행주기 · '+item.event,desc());
    status(desc()+' · '+(op==='open'?'열었습니다':'저장 완료')+' · '+item.time);
  }catch(err){
    if(finish)finish(null);
    status(err.message+' · '+(dirty?'미저장 상태입니다. 판본 저장으로 다시 시도하세요.':'목록에서 최신 판본을 확인하세요.'));
    if(op==='save'&&dirty&&!navigator.onLine)window.addEventListener('online',()=>{if(root.isConnected&&dirty)act('save')},{once:true});
  }
  finally{pending=false;root.removeAttribute('aria-busy');$('#t3pane').inert=false;frame.inert=!!restoring;
    if(queued){const ev=queued;queued=null;incoming(ev)}
    if(op==='save'&&selector&&$(selector)){$(selector).focus({preventScroll:true});if(caret!==null)$(selector).setSelectionRange(caret,caret)}
  }
 }
 function incoming(ev){
  if(ev.source!==frame.contentWindow||ev.origin!=='null'||ev.data?.type!=='t3-case')return;
  const d=ev.data;
  if(d.activity){clockStep();pulse=Date.now();return}
  if('reading' in d){reading=d.reading;if(reading)status('원본 회신을 읽고 있습니다…');else if(dirty&&job)changed();return}
  if(d.privateRun){external=true;clearTimeout(timer);status('외부 입력 감지 · 자동 저장과 제출 중단. 내장 사례 복원 후 다시 시작하세요.');draw();return}
  if(d.failed){restoring=false;external=true;frame.inert=false;draw();status('복원 오류 · 새로고침하고 이전 판본을 선택하세요.');return}
  if(d.restored){restoring=false;frame.inert=pending;draw();return}
  if(!d.raw)return;
  if(!initial){
    initial=d.raw;
    if(restoring){loadFrame(state.raw);return}
    state=fresh(initial);source=JSON.parse(initial);init();return
  }
  if(pending&&!restoring){queued=ev;return}
  if(!ready||restoring||external||d.raw===state.raw)return;
  if(!writable()){
    status('잠긴 판본의 변경은 반영되지 않습니다. 원래 상태로 돌아갑니다.');loadFrame(state.raw);return
  }
  const next=fresh(d.raw),r=JSON.parse(d.raw);
  const same=r.result.period===source.result.period;
  if(!same||JSON.stringify(r.result.issues)!==JSON.stringify(source.result.issues)){
    const old=new Map(source.result.issues.map((x,i)=>[recordKey(x),[x,state.tickets[i]]]));
    state.tickets=r.result.issues.map((x,i)=>{
      const pair=old.get(recordKey(x));
      if(!same||!pair)return next.tickets[i];
      return pair[0].msg===x.msg?pair[1]:{...pair[1],stage:'미확인',note:''}
    });
    state.exception='';if(!same)state.reason='';
  }
  state.raw=d.raw;source=r;delete state.ai;state.rating='';state.edit='';changed();draw()
 }
 async function init(){
  try{
   rows=(await api('list')).rows;ready=true;frame.inert=false;
   const recent=localStorage.getItem(key);
   if(rows.some(r=>r.job===recent))await act('open',{id:recent});
   else {draw();status(reviewer?'제출된 업무를 선택하세요.':'분기를 정하고 새 업무를 만들면 자동 저장이 시작됩니다.')}
  }catch(err){status(err.message)}
 }
 function draw(){
  const r=read(),lock=!writable(),h=item?.v!==version&&job;
  $('#t3flow').innerHTML=flowView();
  $('#t3top').innerHTML=`<select id="t3jobs" aria-label="저장한 업무"><option value="">업무 선택 (${rows.length})</option>${rows.map(x=>`<option value="${e(x.job)}" ${job===x.job?'selected':''}>${e(x.period)} · ${e(x.job)} · ${e(x.stage)}</option>`).join('')}</select>
  ${btn('reload','다시 열기',!job)}${btn('reset','내장 사례 복원')}${!reviewer?btn('save','판본 저장',lock||!job,true):''}`;
  root.querySelectorAll('[data-panel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.panel===tab)));
  $('.t3bar').classList.toggle('t3fresh',!job&&!rows.length);
  const more=$('#t3more');if(more){more.open=extra.includes(tab);more.querySelector('summary').textContent=extra.includes(tab)?'더보기 · '+tab:'더보기'}
  let html='';
  if(tab==='업무')html=`${reviewer?'':nextOptions()}<div class="t3line">${reviewer?'같은 조의 제출본을 선택해 보고·검토에서 판정하세요.':`<input aria-label="분기" id="t3period" value="${title()}" maxlength="6">${job?'<select id="t3copy" aria-label="복제 정책"><option value="settings">기본 설정만 · 내장 자료</option><option value="inputs">입력자료 유지</option><option value="owners">입력자료와 담당 유지</option></select>':''}${btn('new',job?'현재 판본 복제':'새 업무 만들기',external||!!restoring,true)}${job&&!terminal(item.stage)?'<select aria-label="종료 유형" id="finishKind"><option>정상 종료</option><option>중단</option><option>취소</option></select><input id="endNote" placeholder="중단·취소 사유" maxlength="160">':''}${btn('close','종료',!job||h||terminal(item?.stage)||item?.stage==='검토 요청')}`}</div>
  ${!job&&!reviewer?`<div class="upActions"><button data-start="sample">기간 일치 실습 · 3분기 회신</button><button data-start="mismatch">기간 차이 실습 · 4분기 업무</button></div>`:''}
  <p>내장 기본 사례는 2026Q4, 회신 12건은 2026Q3입니다. 1차 정정은 누락 시트, 2차 정정은 나머지 불일치까지 고친 합성 사례입니다. 아래 <strong>회신 12건 다시 취합</strong>을 누른 뒤 접수·정정에서 확인하세요.</p>
  <div class="t3cards">${cards([['현재 호기',r.units.length],['접수처',r.nSub+' / '+r.nPlants],['검증 항목',r.issues.length],['미처리',state.tickets.filter(t=>t.stage!=='대조 완료'||!t.who||t.note.trim().length<4).length]])}</div>`;
  if(tab==='업무'&&job)html+=`<details><summary>보고 서식 · A-02 실습용</summary><p>문서번호와 판정 이력은 자동 입력됩니다. 사내 정식 결재 서식은 별도 승인 후 적용합니다.</p><label>작성 부서 <input maxlength="40" data-meta="department" value="${e(state.department)}" ${lock?'disabled':''}></label><label>배포 범위 <input maxlength="40" data-meta="distribution" value="${e(state.distribution)}" ${lock?'disabled':''}></label></details>`;
  if(tab==='업무')html+=searchJobs()+(terminal(item?.stage)&&!reviewer?`<select id="nxcarry" aria-label="인수인계 방식"><option value="reference">기존 의견 참조 · 후속일 유지</option><option value="tasks">미처리 진행도 함께 인계</option></select><input id="t3why" placeholder="재개 사유 6자 이상" maxlength="160">${btn('reopen','사유 기록 후 재개')}`:'');
  if(tab==='업무'||tab==='접수·정정')html+=factsPanel(lock);
  if(tab==='접수·정정')html+=eventHistory()+ledger(r,lock);
  if(tab==='검토함')html=reviewBox()+answers()+followPanel();
  if(tab==='통합 업무함')html=inbox();
  if(tab==='업무'&&job)html+=followPanel();
  if(tab==='판본 비교')html=diff(h);
  if(tab==='보고·검토')html=factsPanel(lock)+answers()+report(r,lock,h);
  if(tab==='실증 현황')html=metrics()+`<details><summary>검토자가 채택한 합성 정답 사례 · 현재 보관 범위</summary>${grouped().filter(x=>x.benchmark).map(x=>`<p><button data-job="${e(x.job)}">${e(x.job)}</button> ${e(x.benchmark.label)} · 제${x.benchmark.version}판 · ${e(x.benchmark.approved)}</p>`).join('')||'채택된 사례가 없습니다.'}</details>`;
  if(tab==='사용 안내')html=guide();
  root.classList.toggle('upUnregistered',!job);
  $('#t3pane').innerHTML=(!job?'<div class="upPreview"><b>예시 미리보기 · 미등록</b>　아래 수치와 결과는 내 업무 기록이 아닙니다. 업무를 만들면 저장이 시작됩니다.</div>':'')+(job?`<p>${e(desc())}${h?' · 과거 판본':''} ${item.feedback?' / 검토 의견 '+e(item.feedback):''}</p>`:'')+html;
  if(job&&tab==='업무'){
   const p=rows.find(x=>x.job===job)?.period||'',q=Number(p.slice(-1)),nextPeriod=(Number(p.slice(0,4))+(q===4?1:0))+'Q'+(q%4+1)
   const last=stage=>history.filter(x=>stage.includes(x.stage)).at(-1)?.v||'없음'
   const open=state.tickets.filter(t=>t.stage!=='대조 완료'||!t.who.trim()||t.note.trim().length<4)
   $('#t3pane').insertAdjacentHTML('afterbegin',`<details id="carryCard"><summary>행정 판본 대조 · 현재 V${item.v} / 최신 V${version}</summary>
    <div id="returns3"></div><p>마지막 제출 판본 ${last(['검토 요청'])} · 검토 완료 판본 ${last(['검토 완료'])} · 출력 기준 V${item.v} · ${dirty?'저장 필요':'저장됨'}</p>
    <p>미결 회신 ${open.length}건 · 미종결 예외 ${(state.followups||[]).filter(x=>!x.closed).length}건 · 미답변 ${(state.comments||[]).filter(x=>!x.answer).length}건 · ${e(nextPeriod)} 이관 후보</p>
    ${reviewer||h?'':`<label>후속 확인 기한<input type="date" id="carryDue"></label><button id="t3carry" data-next="${e(nextPeriod)}">후속 이관본 준비</button> <a href="#relay">인계함 열기 →</a>`}</details>`)
  }
  const resultBox=$('#returns3')
  if(resultBox){
   const origin=job,period=rows.find(t=>t.job===job)?.period
   request(endpoint('relay/list'),{}).then(({rows:list})=>{
    if(!resultBox.isConnected)return
    resultBox.innerHTML=list.filter(x=>x.kind==='후속'&&(x.events[0].data.업무번호===origin||x.events[0].data.다음분기===period)).map(x=>{
      const info=x.events[0].data,answers=x.events.findLast(v=>v.answers)?.answers||[]
      return `<div class="upPreview">${info.업무번호===origin?'이 업무의 처리 결과':'같은 분기 이관 후보'} · ${e(info.업무번호)} → ${e(info.다음분기)} · ${e(x.stage)} · ${!x.valid?'재확인 필요':x.stage==='종결'&&x.settled?'원 담당자 해소 확인 완료':x.stage==='종결'?'원 담당자 확인 대기':'처리 중'} · ${x.valid?'':'이전 판본 대조 필요'}<br>${e(x.result||'회신 대기')}${(info.미결목록||[]).map((k,i)=>'<p>'+e(k)+' → '+e(answers[i]||'미답변')+'</p>').join('')}<a href="#relay">인계함 열기</a></div>`
    }).join('')
   }).catch(()=>{resultBox.textContent='후속 이력 조회 실패'})
  }
  for(const x of root.querySelectorAll(manualSelector)){
   const v=manual.get(manualKey(x));if(v!==undefined){if(x.type==='checkbox')x.checked=v;else x.value=v}
  }
  estimate(root,health);
 }
 function cards(entries){return entries.map(([k,v])=>`<div>${e(k)}<strong>${e(v)}</strong></div>`).join('')}
 function ledger(r,lock){
  const kst=new Date(Date.now()+32400000).toISOString().slice(0,10)
  const requests=state.tickets.map((t,i)=>({t,i})).filter(({t})=>t.stage==='정정 요청').sort((a,b)=>(a.t.due||'9999').localeCompare(b.t.due||'9999'))
  return `<details id="replyQueue"><summary>회신 대기 ${requests.length}건 · 기한 경과 ${requests.filter(({t})=>t.due&&t.due<kst).length}건</summary>
  ${requests.map(({t,i})=>`<p><button data-ref="${e(refAt(i))}">${e(labelAt(i))}</button> ${e(t.who||'담당 미지정')} · ${e(t.due||'기한 미정')}</p><pre>${e((t.due&&t.due<kst?'[재요청] ':'')+letter(i))} / 회신 기한 ${e(t.due||'협의 필요')}</pre>`).join('')||'정정 요청서를 만들면 기한 순으로 표시됩니다.'}</details><details><summary>제출처별 관리대장 · ${r.nSub}곳</summary>${r.status.map(x=>`<p>${e(x.plant)} · ${e(x.state)} · ${e(x.file||'내장 합성표')} · ${e(x.period)}</p>`).join('')}</details>
  <p>원자료의 경고는 보존됩니다. 회신을 대조한 뒤 처리 근거를 기록하세요. 정정 요청은 내부 실습용이며 외부로 발송되지 않습니다.</p>
  ${r.issues.map((x,i)=>{
    const t=state.tickets[i];
    return `<fieldset data-i="${i}" ${lock?'disabled':''}><legend>${e(labelAt(i))} · ${e(x.lvl)} · ${e(x.who)}</legend>
     <p>${e(x.where)} · ${e(x.msg)}</p>
     <div class="t3line"><input aria-label="담당 부서" placeholder="담당 부서" data-key="who" maxlength="24" value="${e(t.who)}">
     <select data-key="stage" aria-label="처리 상태">${['미확인','정정 요청','회신 접수','대조 완료'].map(v=>`<option ${v===t.stage?'selected':''}>${v}</option>`).join('')}</select>
     <input data-key="note" aria-label="근거" placeholder="대조 결과 4자 이상" maxlength="300" value="${e(t.note)}">
     <label>요청일 <input type="date" data-key="sent" value="${e(t.sent)}"></label><label>회신 기한 <input type="date" data-key="due" value="${e(t.due)}"></label>
     <button data-letter="${i}">정정 요청서</button></div><pre></pre></fieldset>`
  }).join('')||'현재 검증 항목 없음 · 회신 12건을 취합하면 경고 사례가 표시됩니다.'}
  ${btn('recheck','처리 내역 재검증',!r.issues.length)}<p id="t3check"></p>`;
 }
 function diff(h){
  return `<p>아래 판본을 열어 비교하세요. 복원은 기존 판본을 유지하고 새 판본으로 저장합니다. 일반 저장본은 최근 35건 범위에서 정리합니다.</p>
   ${[...history].reverse().map(v=>`<div class="t3line"><button data-open="${v.v}">v${v.v} 열기</button> ${e(v.time)} · ${e(v.actor)} · ${e(v.event)} · 미처리 ${v.summary.open}건 <button data-diff="${v.v}">현재와 비교</button></div>`).join('')}
   ${h&&!reviewer?btn('restore','이 판본 복원'):''}<pre id="t3diff"></pre>`;
 }
 async function compare(v){
   const before=(await api('open',{id:job,pick:v})).item.state;
   const changes=[];
   function walk(a,b,path){
    if(a===b)return;
    if(a&&b&&typeof a==='object'&&typeof b==='object'){
     for(const k of new Set([...Object.keys(a),...Object.keys(b)]))if(k!=='archive')walk(a[k],b[k],path+'.'+k);
    }else changes.push(path+'  '+JSON.stringify(a??'—')+' → '+JSON.stringify(b??'—'));
   }
   for(const [k,n] of [['tickets','처리'],['memo','의견'],['ai','문안']])walk(before[k],state[k],n);
   const old=JSON.parse(before.raw);
   for(const k of ['settings','result','fc','tp','rq'])walk(old[k],source[k],k);
   if($('#t3diff'))$('#t3diff').textContent='v'+v+' → 현재 · '+changes.length+'개 변경\n'+changes.join('\n');
 }
 function documentText(r){
   const a=state.ai;
   const edits=Object.entries(source.settings.unitFix||{}).map(([k,v])=>'[S1 수정] '+k+' · '+JSON.stringify(v));
   return [desc()+' / '+(item?.stage==='검토 완료'?'검토 완료본':item?.stage==='검토 요청'?'검토본':'초안')+' · 행정 기록용 / 기술 검증 제외',
   '[S1] '+(r.period||'내장 사례')+' · 접수 '+r.nSub+'/'+r.nPlants+'곳 · 호기 '+r.units.length+'개',
   '[S2] 원자료 검증 '+r.issues.length+'건 · 대조 기록은 원자료와 별도',
   ...r.issues.map((x,i)=>{const t=state.tickets[i];return '['+labelAt(i)+'] '+x.who+' / '+x.where+' / '+x.msg+' → '+t.stage+' · '+t.who+' '+t.note}),
   ...edits,
   '[S3] 주기계획 '+(source.fc.plan?.rows?.length||0)+'건 · 전망 '+(source.calculated?'산출됨':'재계산 필요'),
   '검토 범위 · '+(state.scope||'행정')+' / 자료판 '+(meta().hash||'대기')+' / 정정 해소 '+(meta().fixed||0)+'건',
   '기간 사유 · '+(state.reason||'해당 없음')+' / 예외 사유 · '+(state.exception||'해당 없음'),
   '문안 평가 · '+(state.rating||'미평가')+' / '+(state.edit||''),
   '작성 의견 · '+state.memo, '검토 의견 · '+(item?.feedback||'대기'),
   ...(state.accepted?['현재 예외 인정 완료 · 후속일 '+state.follow+' / 다음 문안은 제출 당시 기록입니다.']:[]),
   ...(a?.format===2?['문안 판본 v'+a.version+' · '+a.audience+'용 · '+a.status,'근거 '+a.refs.join(', '),'보고 권고 · '+a.focus,'요청 문안 · '+a.request,'인계 문안 · '+a.transfer,'검증 회차 '+a.trail.length+' · 필수 근거 연결률 '+a.quality.coverage+'%']:[]),
   ...(a?[a.mode+' · '+a.explain,'정정 요청 · '+a.letter,'업무 요약 · '+a.summary,'인수인계 · '+a.handoff,'문안 대조 · '+a.result+' / '+a.reason]:[])].join('\n');
 }
 function quality(a){
   if(!a)return '<p>저장한 판본으로 문안을 만들면 검증 결과가 표시됩니다.</p>';
   if(a.format!==2)return '<p>이전 양식 · 재작성 후 제출하세요.</p>';
   const q=a.quality,live=a.trail.length>0,f=a.facts;
   const label=!live?'무료 예시 · 서버 검산':a.result==='hold'?'보류 · 제출 차단':q.revised?'자동 보완 후 통과':'행정 문안 검증 통과';
   const names={focus:'보고 권고',request:'요청 문안',transfer:'인계 문안',state:'업무 상태',refs:'근거 목록',summary:'업무 요약',explain:'경고 설명',handoff:'인수인계',letter:'정정 요청'};
   return `<section id="t3quality" class="${a.result==='hold'?'hold':''}">
   <div class="t3line"><b>${label}</b><span>v${a.version} · ${e(a.audience)}용 · ${e(a.status)}</span></div>
   <p class="upPreview">원자료 · 미처리 ${f.o}건 / 최초 정정 해소 ${Object.keys(f.resolved||{}).length}건　행정 규칙 오류 ${q.ruleErrors}건　문안 · ${e(label)}${a.result==='hold'?' · 담당자가 '+e(names[a.trail?.at(-1)?.field]||'검토 사유')+' 확인 후 보완':''}</p>
   <p>${e(a.summary)}</p>
   <div class="t3cards">${cards([['경고 대조 완료',f.d+' / '+f.n],['미처리',f.o+'건'],['필수 근거 연결률',q.coverage+'%'],['검증 의견 불일치',q.cross+'회']])}</div>
   <p>필수 근거 ${q.matched}/${q.required} · 누락 ${q.missing} · 최종 규칙 위반 ${q.ruleErrors} · ${e(a.mode)} · ${a.usage.calls}회 / ${a.usage.tokens}토큰</p>
   <p>${f.o?'미처리 경고가 남아 검토 요청은 잠겨 있습니다.':'문안 대조는 원자료 자체의 정확성을 보증하지 않습니다.'}</p>
   <div class="t3line">${a.refs.map(ref=>ref==='S2'?'<button data-go="issues">S2 검증대장</button>':`<button data-ref="${e(ref)}">${e(ref)} · ${e(f.items[ref][1])}</button>`).join('')}</div>
   ${a.trail.map((t,i)=>`<details ${t.decision==='hold'?'open':''}><summary>${i?'보완 문안 재검증':'최초 작성 및 독립 검증'} · ${t.decision==='hold'?'보류':'통과'} · 규칙 ${Object.keys(t.rules).length}건 지적 / AI ${t.judge.result==='hold'?'보류':'통과'}</summary>
    <p>${e(t.draft.state)} · ${e(t.draft.refs.join(', '))}</p>
    <p>보고 권고　${e(t.draft.focus)}<br>요청　${e(t.draft.request)}<br>인계　${e(t.draft.transfer)}</p>
    ${Object.entries(t.rules).map(([k,v])=>`<p>규칙 · ${e(names[k]||k)} — ${e(v)}</p>`).join('')}
    ${t.field!=='없음'?`<p>지적 문장 · ${e(names[t.field])}　${e(t.sentence)}</p>`:''}
    <p>근거 [${e(t.judge.ref)}]　${e(t.judge.reason)}</p>
    ${t.judge.result==='hold'?`<p>수정 권고　${e(t.judge.suggestion)}</p>`:''}</details>`).join('')}
   <p>${e(a.reason)}</p></section>`;
 }
 function report(r,lock,h){
   return `<div class="t3line"><label>보고 대상 <select id="t3aud" ${lock?'disabled':''}>${['담당자','검토자','부서장'].map(x=>`<option ${audience===x?'selected':''}>${x}</option>`).join('')}</select></label><span>다음 작성에 적용 · ${e(health.models?.team3||'예시 전용')}</span></div>
   ${state.accepted?`<p>현재 예외 인정 완료 · 후속일 ${e(state.follow)} / 아래 AI 기록은 제출 당시 문안입니다.</p>`:''}${state.ai?`<p>허용 행동 · ${e(state.ai.facts?.allowed)} / 검증 원인 · ${e(Object.keys(state.ai.failures||{}).join(', ')||'없음')}</p>`:''}${quality(state.ai)}${comparison(state.ai)}
   ${state.ai?`<label>문안 평가 <select data-meta="rating" ${lock?'disabled':''}><option value="">미평가</option>${['적절','수정 필요','오판'].map(x=>`<option ${x===state.rating?'selected':''}>${x}</option>`).join('')}</select></label>
    <input data-meta="edit" maxlength="300" placeholder="담당자 수정 문안·오판 근거" value="${e(state.edit)}" ${lock?'disabled':''}>`:''}
   ${r.issues.length?`<label>미해소 경고 예외 검토 사유 <input data-meta="exception" maxlength="250" value="${e(state.exception)}" ${lock?'disabled':''} placeholder="대조 후에도 남은 사유 8자 이상"></label>`:''}
   <p>근거로 이동　<button data-go="status">S1 접수</button> <button data-go="issues">S2 검증</button> <button data-go="fcst">S3 전망</button> <button data-panel="접수·정정">W 경고별 조치</button></p>
   <pre id="t3preview">${e(documentText(r))}</pre>
   <div class="t3line">${btn('brief','부서장 1쪽',!job||dirty)}${btn('hwpx','통합 한글 보고서',!job||dirty,true)}${btn('bundle','보고서·근거 ZIP',!job||dirty)}${btn('doc','판본 텍스트',!job||dirty)}
   ${btn('free','무료 문안 예시',lock||!job)}${btn('ai','유료 AI 작성·검증',lock||!job||health.reportMode!=='api')}</div>
   <div class="upEstimate" data-estimate="team3">최근 생성 기록 조회 중…</div>
   <p>AI에는 검토 의견의 분류와 답변 건수만 추가로 전달합니다. 지적별 원문과 수정 답변은 이 화면에서 대조하세요.</p><p>AI는 합성 경고 번호·유형·처리 단계와 검산 수치로 행정 문안을 작성하고 다른 모델이 표현을 대조합니다. 원본 파일·수정값·직접 쓴 의견은 AI에 보내지 않습니다.</p>
   ${!lock?`<label>검토 기한 <input type="date" data-meta="reviewDue" id="reviewDue" value="${e(state.reviewDue||'')}"></label><textarea id="t3memo" maxlength="600" placeholder="검토 요청 사유와 다음 조치 (4자 이상)">${e(state.memo)}</textarea>${btn('submit','변경본 검토 요청',!job,true)}`:''}
   ${!writer&&!h&&!external&&!restoring&&item?.stage==='검토 요청'?`${r.issues.length?'<label>후속 담당 <input id="followOwner" placeholder="담당 부서" maxlength="24"></label><label><input type="checkbox" id="t3accept"> 원자료 미해소 경고의 예외를 인정합니다</label><label>후속 확인일<input type="date" id="t3follow"></label>':''}${state.ai?'<label><input type="checkbox" id="referenceCase"> 실습용 정답 사례로 채택</label>':''}<textarea id="t3feedback" maxlength="300" placeholder="보완은 줄마다 지적 1건 · 판정 사유 4자 이상"></textarea>${btn('back','보완 요청')}${btn('ok','검토 완료',false,true)}`:''}`;
 }
 function metrics(){
   const summaries=rows.map(x=>{const v=JSON.parse(x.summary);v.audit=currentAudit(v.audit);return v}),sum=k=>summaries.reduce((v,x)=>v+x[k],0);
   return `<p>활동은 화면 입력 기준 추정값입니다. 90초 무입력·화면 숨김·대기 시작은 대기로 구분하며 판본 저장 시 반영됩니다. 과제별 기준은 수동 입력입니다.</p><label>업무별 만족도 <select id="t3sat" ${writable()&&job?'':'disabled'}>${[0,1,2,3,4,5].map(v=>`<option value="${v}" ${+state.satisfaction===v?'selected':''}>${v?v+'점':'미응답'}</option>`).join('')}</select></label> ${btn('performance','성과 보고서 저장',dirty)}<pre>${e(track())}</pre>${teamStats(summaries)}<p>열람 권한 내 업무만 집계합니다. 시간은 저장된 화면 체류 시간, 비교 기준은 수동 입력입니다.</p>
   <div class="t3cards">${cards([['전체',rows.length],['검토 대기',rows.filter(x=>x.stage==='검토 요청').length],['미처리',sum('open')],['보완 요청 횟수',sum('returns')]])}</div>
   ${rows.map((x,i)=>{const v=summaries[i];return `<p><button data-job="${e(x.job)}">${e(x.period)} · ${e(x.job)}</button> ${e(x.stage)} · 경고 ${v.flags}건 / 미처리 ${v.open}건 · ${e(v.next?.cohort||'기존 실습')} · 활동 ${(v.next?.times?.active||0)+(v.next?.times?.review||0)+(v.next?.times?.edit||0)}초 · ${v.baseline?'수동 기준 '+v.baseline+'분':'기준 미입력'} · ${v.quality?'근거 연결 '+v.quality.coverage+'% / '+(v.judgment==='hold'?'보류':v.quality.revised?'보완 후 통과':'검산 통과')+' · ':''}AI ${v.calls}회 ${v.tokens}토큰 / ${v.unknown?'비용 미확인':(v.nano*1327.7/1e9).toFixed(2)+'원'}</p>`}).join('')}
   <p>추정 상한 · 1달러 1,327.7원 가정. 실패한 호출은 비용 관리자에서 확인하세요.</p>
   <label>기존 소요 시간(분) <input id="t3base" type="number" min="0" max="10000" value="${Number(state.baseline)}" ${writable()?'':'disabled'}></label>`;
 }
 function guide(){
  return `<p><a href="t3media.php?file=detail" target="_blank" rel="noopener">3조 상세 설명서</a> · <a href="t3media.php?file=changes" target="_blank" rel="noopener">원본 변경 이력</a></p>
  <p>회신 실습은 2026Q3을 선택하세요. 원본 취합 → 1차 정정본 → 2차 정정본 순서로 진행하면 같은 자료의 경고가 4건 → 3건 → 0건으로 변합니다. 정정본은 원본의 합성 생성기에서 오류만 제거한 교육용 자료입니다. 다른 분기 자료라면 활용 사유를 입력하세요.</p>
  <p>대조 완료는 오류 해소를 의미하지 않습니다. 잔여 경고가 있으면 작성자가 예외 사유를 기록하고 검토자는 검토함에서 근거를 확인해 별도 인정해야 합니다. 자료를 변경한 뒤 종합 검토를 하려면 전망을 다시 계산하세요. 실제 업무 승인과 외부 발송은 하지 않습니다.</p>
  <ol><li>업무에서 새 분기를 만드세요. 시작 자료는 3조 내장 사례입니다.</li><li>아래 회신 12건을 취합한 뒤 접수·정정에서 경고별 담당과 처리 근거를 기록하세요.</li><li>판본 비교에서 변경 내역을 확인하고 보고·검토에서 문안과 의견을 제출하세요.</li><li>검토자가 보완을 요청하면 수정 후 재제출하세요. 제출한 판본은 편집할 수 없습니다.</li></ol>
  <p>외부 파일은 화면 안에서만 열립니다. 내장 사례 복원으로 돌아오면 저장하지 않은 값은 사라집니다. 시연용 시간·비용은 실적이 아닙니다.</p>
  <a href="t3media.php?file=manual" target="_blank" rel="noopener">3조 원본 매뉴얼</a> · <a href="t3media.php?file=ppt">음성 PPT</a> · <a href="t3media.php?file=video" target="_blank" rel="noopener">설명 영상</a> · <a href="assets/team3-notice.txt" target="_blank" rel="noopener">고지</a>`;
 }
 function letter(i){
  const x=read().issues[i];
  return desc()+' / '+labelAt(i)+' 정정 요청\n'+x.who+' 담당자께, '+x.where+'의 경고 사항을 확인해 주세요.\n'+x.msg+'\n대조한 근거와 수정 여부를 회신해 주세요.';
 }
 root.addEventListener('input',ev=>{
  const el=ev.target;
  if(el.id==='nxfilter'){root.querySelectorAll('[data-taskrow]').forEach(x=>x.hidden=!x.textContent.includes(el.value));return}
  if(el.id==='t3search'){root.querySelectorAll('[data-archive]').forEach(x=>x.hidden=!x.textContent.toLowerCase().includes(el.value.toLowerCase()));return}
  if(!writable())return;
  if(el.dataset.answer){state.comments.find(c=>c.id===el.dataset.answer).answer=el.value;delete state.ai}
  else if(el.id==='t3sat')state.satisfaction=+el.value;
  else if(el.dataset.meta)state[el.dataset.meta]=el.value;
  else if(el.dataset.key){state.tickets[+el.closest('fieldset').dataset.i][el.dataset.key]=el.value;delete state.ai;const q=$('#replyQueue');if(q){const box=document.createElement('div');box.innerHTML=ledger(read(),false);const next=box.firstElementChild;next.open=q.open;q.replaceWith(next)}}
  else if(el.id==='t3memo')state.memo=el.value;
  else if(el.id==='t3base')state.baseline=+el.value;
  else return;
  changed();if($("#t3preview")){$("#t3preview").textContent=documentText(read());$('#t3doc').disabled=true}
 });
 root.addEventListener('change',ev=>{
  if(ev.target.id==='t3aud')audience=ev.target.value;
  if(ev.target.id==='t3jobs'&&ev.target.value)act('open',{id:ev.target.value});
 });
 root.addEventListener('click',async ev=>{
  const b=ev.target.closest('button');if(!b||pending||!ready)return;
  const id=b.id.slice(2),d=b.dataset;
  if(id==='carry'){
    if(!job||dirty||reviewer||item.v!==version)return status('본인의 최신 판본을 저장하세요.')
    const due=$('#carryDue').value
    if(!due)return status('후속 확인 기한을 지정하세요.')
    const open=state.tickets.filter(t=>t.stage!=='대조 완료'||!t.who.trim()||t.note.trim().length<4)
    s.carry3={업무번호:job,판본:version,다음분기:d.next,기한:due,후속:'미결 회신 '+open.length+'건, 미답변 '+(state.comments||[]).filter(x=>!x.answer).length+'건, 미종결 예외 '+(state.followups||[]).filter(x=>!x.closed).length+'건 · 서버에서 재집계'}
    log('후속 이관 준비',job+' V'+version);status('인계함의 후속 항목에서 수신자를 선택하세요.');return
  }
  if(d.follow)return act('follow',{case:d.follow,note:b.parentElement.querySelector('input').value});
  if(id==='pause'){clockStep();paused=!paused;b.textContent=paused?'작업 재개':'대기 시작';return}
  if((d.start||d.panel||d.ref||id==='reset')&&!abandon())return;
  if(d.start){
    if(d.start==='check'){tab='검토함';draw();if(rows.length)$('#t3jobs').focus();else $('#t3pane').scrollIntoView({block:'nearest'})}
    if(d.start==='again'){tab='업무';draw();$('#t3library').open=true;$('#t3search').focus()}
    if(d.start==='start'){tab='업무';draw();$('#t3period')?.focus()}
    if(d.start==='sample'||d.start==='mismatch'){const cg=$('#caseGroup')?.value,ct=$('#caseTask')?.value;tab='업무';draw();if(cg)$('#caseGroup').value=cg;if(ct)$('#caseTask').value=ct;const period=d.start==='sample'?'2026Q3':'2026Q4';$('#t3period').value=period;await act('new',{period});if(job)frame.contentWindow.postMessage({type:'t3-load',batch:true},'*')}
    return
  }
  if(id==='reopen')return act('reopen',{carry:$('#nxcarry').value,why:$('#t3why').value});
  if(d.ref){tab='접수·정정';draw();const el=$('fieldset[data-i="'+state.tickets.findIndex((_,i)=>refAt(i)===d.ref)+'"]');if(el){el.classList.add('t3selected');el.scrollIntoView({block:'center'})}return}
  if(d.panel){tab=d.panel;draw();return}
  if(d.job){await act('open',{id:d.job});if(job===d.job){tab=reviewer?'검토함':'업무';draw()}return}
  if(d.open)return act('open',{pick:+d.open});
  if(d.diff)return compare(+d.diff).catch(err=>status(err.message));
  if(d.go){frame.contentWindow.postMessage({type:'t3-load',tab:d.go},'*');frame.scrollIntoView();return}
  if(d.letter){
    const i=+d.letter,fs=b.closest('fieldset');
    const sent=fs.querySelector('[data-key=sent]');
    if(!sent.value){sent.value=new Date(Date.now()+32400000).toISOString().slice(0,10);sent.dispatchEvent(new Event('input',{bubbles:true}))}
    fs.querySelector('pre').textContent=letter(i)+'\n요청일 '+sent.value+' / 회신 기한 '+(state.tickets[i].due||'미지정');
    const sel=fs.querySelector('select');sel.value='정정 요청';sel.dispatchEvent(new Event('input',{bubbles:true}));return
  }
  if(id==='recheck'){
    const remaining=state.tickets.flatMap((t,i)=>t.stage==='대조 완료'&&t.who.trim()&&t.note.trim().length>=4?[]:[refAt(i)]);
    $('#t3check').textContent=remaining.length?'확인 필요 '+remaining.join(', '):'처리 근거 입력 완료. 원자료 검증은 회신을 다시 취합하세요.';return
  }
  if(id==='wide'){b.textContent=root.classList.toggle('expanded')?'기본 보기':'넓게 보기';return}
  if(id==='reset'&&confirm('저장하지 않은 변경을 버리고 새 내장 사례를 열까요?')){
    clearTimeout(timer);localStorage.removeItem(key);const freshRoot=root.cloneNode(false);root.replaceWith(freshRoot);team3(freshRoot,s,log,role,esc,health);return
  }
  if(id==='new')return act('new',{period:$('#t3period').value});
  if(id==='reload')return act('open');
  if(id==='restore')return act('restore',{pick:item.v});
  if(id==='close'&&confirm('미확인 예외는 후속 관리로 유지됩니다. 종료할까요?'))return act('close',{finish:$('#finishKind').value,why:$('#endNote').value});
  if(['save','submit'].includes(id))return act(id);
  if(['back','ok'].includes(id))return act('review',{decision:id==='back'?'보완 요청':'검토 완료',reference:!!$('#referenceCase')?.checked,followOwner:$('#followOwner')?.value||'',follow:$('#t3follow')?.value||'',accept:!!$('#t3accept')?.checked,feedback:$('#t3feedback').value});
  if(id==='free'||id==='ai'&&confirm('합성 경고별 상태로 작성과 독립 검증을 실행합니다. 보류 시 서버가 문안을 보완하고 한 번 재검증합니다. 유료 요청은 최대 3회입니다. 계속할까요?'))return act('ai',{consent:id==='ai',audience,maxCalls:3,expectedModel:health.models?.team3});
  if(['bundle','hwpx','brief'].includes(id)){
    if(!job||dirty||external||restoring)return status('저장한 판본을 열어 주세요.');
    const code=job+'-v'+item.v;
    try{
      const blob=await request(endpoint('t3/'+id),{id:job,pick:item.v},true);
      if(await blob.slice(0,2).text()!=='PK')throw Error('판본과 권한을 확인하세요.');
      const link=document.createElement('a');link.download=code+(id==='bundle'?'.zip':id==='brief'?'-brief.hwpx':'.hwpx');link.href=URL.createObjectURL(blob);
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),6000);
    }catch(err){status(err.message)}
    return
  }
  if(id==='performance'){if(dirty)return status('먼저 판본을 저장하세요.');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+track()],{type:'text/plain;charset=utf-8'}));a.download='3조-실증성과.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);return}
  if(id==='doc'&&!dirty){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+documentText(read())],{type:'text/plain;charset=utf-8'}));a.download=job+'-v'+item.v+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
 });
 root.hasUncommitted=()=>dirty||pending||reading;
 const guard=ev=>{if(root.hasUncommitted()||manual.size){ev.preventDefault();ev.returnValue=true}};
 const leave=ev=>{if(root.hasUncommitted()&&ev.target.closest('a[href^="#"],#logout,#role,button[data-a=reset]')){ev.preventDefault();ev.stopImmediatePropagation();status('이동 전 판본 저장을 마쳐 주세요.')}};
 window.addEventListener('beforeunload',guard);
 document.addEventListener('click',leave,true);
 frame.inert=true;window.addEventListener('message',incoming);
 const observer=new MutationObserver(()=>{if(!frame.isConnected){clearInterval(timing);clearTimeout(timer);window.removeEventListener('message',incoming);observer.disconnect();window.removeEventListener('beforeunload',guard);document.removeEventListener('click',leave,true)}});
 observer.observe(document.querySelector('article'),{childList:true,subtree:true});
 frame.src='team3.php';
}
