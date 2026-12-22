import {bodyReady,templateBody} from './control.js?v=df1'
import {request,endpoint} from './client.js?v=recover1'
const api=async(op,data={})=>{
 const x=await request(endpoint('relay/'+op,{feedback:1}),data)
 if(x.validation)throw Error(x.validation)
 return x
}
export const timing=h=>'priority.trace.pass.'+h.storageId
let tick
export function measureWork(page,h){
 tick?.()
 const k=timing(h),names={marketlab:'시장',forecast:'전망',reportdesk:'보고서',2:'구매',team3:'후행주기',ledger:'대장',scan:'판독',relay:'인계'}
 let at=document.hidden?null:performance.now(),recent=at,active=0
 const interact=()=>{if(at==null)return;const n=performance.now();active+=Math.min(30000,n-recent);recent=n}
 for(const ev of ['pointerdown','keydown','input','scroll'])document.addEventListener(ev,interact,true)
 const flush=()=>{
  if(at!=null&&names[page]){
   const records=JSON.parse(sessionStorage.getItem(k)||'{}'),name=names[page]
   records[name]=(records[name]||0)+Math.round(performance.now()-at)
   const split=JSON.parse(sessionStorage.getItem(k+'.split')||'{}')
   interact()
   split[name]=(split[name]||0)+Math.round(active);active=0
   sessionStorage.setItem(k+'.split',JSON.stringify(split))
   sessionStorage.setItem(k,JSON.stringify(records))
  }
  at=null
 }
 const visible=()=>{if(document.hidden)flush();else recent=at=performance.now()}
 document.addEventListener('visibilitychange',visible)
 window.addEventListener('pagehide',flush)
 tick=()=>{flush();for(const ev of ['pointerdown','keydown','input','scroll'])document.removeEventListener(ev,interact,true);document.removeEventListener('visibilitychange',visible);window.removeEventListener('pagehide',flush)}
}
const answers=r=>(r.events.findLast(t=>t.op==='finish')?.answers||[]).map((x,i)=>[r.events.at(-1).data.미결목록?.[i],x])
const show=(v,e)=>Object.entries(v).map(([k,x])=>`<p><b>${e(k)}</b>　${e(Array.isArray(x)?x.join(' / '):x)}</p>`).join('')
export async function relay(root,c){
 const {esc:e,s,health,edit,save,sections,diff}=c,me=health.pilot
 const {rows,peers,backups=[],catalog=[]}=await api('list')
 const $=q=>root.querySelector(q)
 const sources={}
 if(window.__cycleRelay)sources.주기검토=window.__cycleRelay
 const a=s.p.PLAN,l=s.ledger4?.at(-1),x=s.scan5?.at(-1),m=s.measures?.at(-1)
 if(bodyReady(s)&&!diff().length&&a.length===4)sources.구매={본문:s.passage??templateBody(a),수량:a[0],통화:a[2],마감일:a[1],인도일:a[3],단위:'개',사유:s.reason,문안:sections(s,me)}
 if(l&&(!l.link||l.parent))sources.대장={대장:l.code,판본:l.rev,기초:l.opening,소요:l.need,분기:l.period,단위:l.unit||'개',계획:l.plan,실적:l.actual,원본:l.origin,사유:l.note,대조액:l.expected||0,청구액:l.claimed||0}
 if(x)sources.판독={UNIT:x.row[0],PERIOD:x.row[1],COUNT:x.row[2],DAYS:x.row[3],변경:x.changes.join(', '),출처:x.file}
 if(m)sources.성과={업무:m.team,사례:m.case,기존분:m.t0,개선분:m.t1,수정:m.r0+' → '+m.r1,누락:m.m0+' → '+m.m1}
 const bulk=(s.ledger4||[]).filter(x=>!x.link)
 if(bulk.length>1)sources.묶음={}
 if(s.shareNote)sources.면담=s.shareNote
 if(s.carry3)sources.후속=s.carry3
 if(me&&catalog.length)sources.시장근거={}
 const writer=me?me[1]==='W':edit()
 const own=r=>!me||r.writer===me,recipient=r=>!me||r.receiver===me
 const opts=xs=>xs.map(x=>`<option>${e(x)}</option>`).join('')
 const ended=r=>['종결','사유 종결','대체 종결','취소'].includes(r.stage)
 const pending=r=>r.needsReview||r.valid&&!ended(r)
 const choices=(key,arr)=>arr.map((x,i)=>`<option value="${i}">${e(key+' · '+(x.key||x.file||x.case||x.id||'')+' V'+(x.rev||i+1))}</option>`).reverse().join('')
 const people=type=>peers.map(id=>`<label><input type="checkbox" name="${type}" value="${e(id)}"> ${e(id)}</label>${type==='reviewers'?`<input data-duty="${e(id)}" aria-label="${e(id)} 검토 범위" maxlength="100" placeholder="이 검토자의 필수 확인 항목">`:''}`).join('')
 const readChecks=(el,n)=>[...el.querySelectorAll('[name='+n+']:checked')].map(x=>x.value)
 const filters=()=>`<div class="upGrid"><label>자료·판본<select id="pickVersion"></select></label><label>성과 구분<select id="cohort">${opts(me?.startsWith('T')?['시험']:me?['시험','실습','현업 실증']:['실습'])}</select></label></div>
 ${me?`<details id="reviewPlan"><summary>공동 검토·참조 설정</summary><p>담당 수신자가 먼저 수신하면 필수 검토를 시작합니다. 같은 사람을 중복 지정할 수 없습니다.</p><label>진행 방식<select id="order">${opts(['병렬','순차'])}</select></label>
 <b>필수 검토자 · 순차는 표시 순서</b><div class="upActions">${people('reviewers')}</div><b>참조 · 열람 전용</b><div class="upActions">${people('cc')}</div></details>`:''}`
 const today=new Date(Date.now()+32400000).toISOString().slice(0,10)
 const due=r=>ended(r)?r.stage:!r.valid?'사용 중지':!r.due?'기한 미지정':r.due<today?'기한 경과':r.due===today?'오늘 마감':'예정'
 const stageNames=['사용 중지','미확인','대체 종결','사유 종결','취소','수신 대기','검토 중','반려','인수 완료','처리 중','결과 제출','종결']
 const groups={
 '재검토 필요':r=>r.needsReview,'대체 검토 중':r=>r.resolution==='대체 검토 중','인수 대기':r=>recipient(r)&&pending(r)&&['수신 대기','검토 중'].includes(r.stage),
 '검토 요청':r=>r.stage==='검토 중'&&r.required?.includes(me)&&!r.votes?.[me],
 '보완 요청':r=>own(r)&&r.stage==='반려','정정 진행':r=>r.patch&&pending(r),'참조 알림':r=>r.unread&&r.cc?.includes(me),
 '마감 임박':r=>pending(r)&&r.due<=new Date(Date.now()+36e5*57).toISOString().slice(0,10),
 '결과 확인':r=>own(r)&&r.stage==='결과 제출','전체 완료':r=>r.chain?.complete}
 const verbs={comment:'항목 의견',answer:'답변',confirmIssue:'해결 확인',follow:'변경 대장 재인계',agree:'의견 승인',disagree:'검토 반려',cancel:'취소',replace:'대체 종결',retire:'사유 종결',reopen:'정정 재개',send:'발신',read:'수신',return:'반려',resend:'재제출',accept:'인수',begin:'후속 생성',finish:'결과 보고',close:'종결',revise:'보완 요청',assign:'재배정',due:'기한 변경',remind:'재요청'}
 const action=(op,t)=>`<button type="button" data-relay="${op}">${t}</button>`
 const memo='<label>전달·판정 사유 (4자 이상)<input maxlength="180" name="memo"></label>'
 root.innerHTML=`<div class="spread"><h1>서버 저장·업무 인계</h1><a href="#common">통합 업무함 ↗</a></div>
 <p class="upPreview">${me?e(me)+' · 같은 실증 그룹의 지정 수신자와 30일 보관':'방문자 개인 실습 · 본인만 조회, 로그아웃 시 삭제 · <a href="#field">다른 직원과 인계하려면 개인 실증키로 접속 →</a>'}<br>합성 작업의 선택한 판본과 의견만 서버에 저장합니다. 실제 자료·개인정보 입력 금지. 인수는 실습 문서 수령 확인입니다.</p>
 ${writer?`<section class="upCard" id="outgoing"><h2>현재 작업에서 보내기</h2>${l?.link&&!l.parent?'<p>로컬 구매와 연결한 대장은 인수 완료된 서버 구매본에서 다시 연결하세요.</p>':''}
 <div class="upActions"><a href="#2">구매 조건 맞추기</a><a href="#ledger">대장</a><a href="#scan">판독</a><a href="#results">성과</a><a href="#team3">후속</a></div>
 ${Object.keys(sources).length?`<div class="upGrid"><label>저장할 최신 작업<select id="kind">${opts(Object.keys(sources))}</select></label><label>받을 사람<select id="recipient">${opts(me?peers:['본인'])}</select></label></div><label>처리 기한<input type="date" name="due" value="${new Date(Date.now()+32400000+7*86400000).toISOString().slice(0,10)}"></label>${filters()}<div id="snapshot"></div>${memo}${action('send',me?'지정 수신자에게 보내기':'내 판본 서버 저장')}`:'등록할 작업이 없습니다. 구매계획과 조건표를 일치시키거나 대장·판독·성과를 먼저 저장하세요.'}</section>`:''}
 <section class="upCard"><h2>오늘의 업무</h2><div class="upActions">${Object.entries(groups).map(([k,f])=>'<button data-group="'+k+'">'+k+' '+rows.filter(f).length+'건</button>').join('')}</div>
 <details><summary>변경 영향 · 대장별 조치 ${rows.filter(x=>x.impact).length}건</summary>${rows.filter(x=>x.impact).map(r=>'<p><button data-find="'+r.id+'">'+e(r.id)+'</button> '+e(r.writer)+' · '+e(r.impact.fieldname)+' → '+e(r.impact.child)+' · '+e(r.resolution||'이력')+' '+e(r.substitute||'')+'</p>').join('')}</details></section>
 <section class="upCard" id="searchRelay"><h2>내 인계함</h2><div class="upGrid"><input type="search" id="queryRelay" placeholder="업무번호·담당자·키워드"><select aria-label="상태 필터" id="scopeRelay">${opts(['전체','보낸 업무','받은 업무','미처리','기한 경과','오늘 마감',...Object.keys(groups),...stageNames])}</select></div><p id="counts"></p>${action('seenAll','전체 읽음 처리')}
 <small>인수 → 후속 업무 생성 → 결과 제출 → 발신자 종결 · 재요청은 인계함에 기록됩니다. 사내 결재와 별도입니다.</small></section>
 ${me?`<details class="upCard" id="archivePanel"><summary>종결 보관함 · ${backups.length}건</summary><p>발신자가 선택한 합성 종결본만 90일간 보관합니다. 읽기 전용으로 복원합니다.</p>${backups.map(b=>`<button type="button" data-backup="${e(b.id)}">${e(b.id)} · ${e(b.expires)} UTC까지 복원</button>`).join('')}<div id="archiveView"></div></details>`:''}
 <div role="status" id="notice"></div><h2>인계 이력 · ${rows.length}건</h2><button data-relay="reload">새로고침</button>
 ${rows.map((r,i)=>{
  const v=r.events.at(-1),prev=r.events.filter(t=>t.stage==='수신 대기'&&(!t.op||['send','resend'].includes(t.op))).at(-2)
  const required=r.required||[],left=required.filter(id=>!r.votes?.[id])
  const mine=left.includes(me)&&(r.order!=='순차'||left[0]===me)
  const lastProof=r.events.findLast(x=>x.proof)
  let cmd=!r.valid?'':recipient(r)&&r.stage==='수신 대기'?action('read','수신 확인'):recipient(r)&&r.stage==='검토 중'?action('return','반려')+(left.length?'':action('accept','인수 완료')):own(r)&&r.stage==='반려'?action('resend','현재 수정본으로 재제출'):''
  if(r.valid&&r.patch&&own(r)&&r.stage==='반려')cmd=`<label>${e(r.patch.field)} 보완값<input name="newValue" value="${e(r.patch.after)}"></label>${(r.patch.extra||[]).map(a=>'<label>'+e(a.field)+' 보완값<input data-extra="'+e(a.field)+'" value="'+e(a.value)+'"></label>').join('')}${r.kind==='구매'?'<textarea name="body">'+e(v.data.본문)+'</textarea>':''}${r.kind==='면담'?'<label><input type="checkbox" name="consentAgain">보완한 면담을 기존 수신자에게 공유 승인</label>':''}${action('resend','보완 정정본 재제출')}`
  if(r.valid&&mine&&r.stage==='검토 중')cmd=`<label><input type="checkbox" name="duty"> 지정 항목 확인 · ${e(r.checksBy?.[me]||r.condition)}</label>`+action('agree','공동 검토 승인')+action('disagree','반려 의견 제출')
  if(r.valid&&recipient(r)&&r.stage==='인수 완료')cmd=action('begin','후속 업무 생성')
  if(r.valid&&recipient(r)&&r.stage==='처리 중')cmd=`<label>최종 결과물 이름·판본 또는 근거 위치<input name="proof" maxlength="180"></label><label><input type="checkbox" name="checked"> ${e(r.condition)} 확인</label>`+(v.data.미결목록||[]).map(t=>`<label>${e(t)}<input name="answer" placeholder="처리 결과 4자 이상"></label>`).join('')+action('finish','결과 제출')
  if(r.valid&&own(r)&&r.stage==='결과 제출')cmd='<label><input type="checkbox" name="verified"> 최종 결과물과 미결 사항을 확인했습니다</label>'+action('revise','보완 요청')+action('close','확인 후 종결')
  if(me&&own(r)&&r.stage==='종결'&&!backups.some(b=>b.id===r.id))cmd=action('archive','90일 보관')
  if(r.valid&&own(r)&&r.stage!=='종결')cmd+=`<details><summary>담당자·기한 관리</summary><input type="date" name="due" value="${e(r.due)}">${action('due','기한 변경')}${action('remind','재요청')}${me&&r.kind!=='면담'&&['수신 대기','검토 중','처리 중'].includes(r.stage)?'<select name="to">'+opts(peers.filter(p=>p!==r.receiver))+'</select>'+action('assign','재배정'):''}</details>`
  if(r.valid&&own(r)&&r.kind==='후속'&&r.stage==='종결'&&!r.settled)cmd+=action('settle','원 업무 해소 확인')
  if(own(r)&&!ended(r)){
   if(!r.valid)cmd=`<label>대체할 유효 업무<select name="target"><option value="">선택</option>${opts(rows.filter(n=>n.valid&&n.kind===r.kind&&own(n)&&n.id!==r.id).map(n=>n.id))}</select></label>`+action('replace','대체 종결')+action('retire','사유 종결')
   else cmd+=action('cancel','취소')
  }
  if(r.valid&&!r.supersession&&r.editable?.length&&r.stage==='종결'&&own(r))cmd+=`<details><summary>정정·재개</summary><p>원본을 보존하고 변경값으로 재발행합니다. 정정본 종결 전까지 원본이 유효합니다.</p>
    <label>정정 항목<select name="field"><option value="">항목 선택</option>${opts(r.editable)}</select></label>
    <p class="upPreview" data-prior>항목을 선택하면 이전 값이 표시됩니다.</p>
    <label>새 값<input name="newValue" maxlength="220"></label>
    ${r.kind==='구매'?'<details><summary>함께 바꿀 항목 · 필요한 값만 입력</summary>'+r.editable.map(k=>'<label>'+e(k)+'<input maxlength="220" data-extra="'+e(k)+'"></label>').join('')+'</details>':''}
    <label hidden data-editbody>표와 대조할 수정 본문<textarea name="body" maxlength="5000">${e(v.data.본문||'')}</textarea></label><input name="correction" maxlength="180" placeholder="바꿀 항목과 변경 전후"><input type="date" name="due" value="${today}">${r.kind==='면담'?'<label><input type="checkbox" name="consentAgain">기존 수신자 공유 승인</label>':''}${action('reopen','새 정정 업무 생성')}</details>`
  if(r.needsReview&&own(r)&&r.stage==='종결')cmd+=action('follow','새 구매본으로 대체 대장 인계')
  if(r.valid&&r.stage==='검토 중'){
   if(recipient(r)||required.includes(me))cmd+='<label>의견 대상<select name="subject">'+opts([...Object.keys(v.data).filter(k=>k!=='문안'&&k!=='정정내용'),...(r.kind==='구매'?r.editable.slice(0,7):[])])+'</select></label>'+action('comment','사유를 필수 의견으로 등록')
   for(const [n,t] of (r.issues||[]).entries())if(!t.confirmed){
    if(own(r))cmd+='<button data-relay="answer" data-issue="'+n+'">의견 '+(n+1)+' 답변</button>'
    if((!me||t.by===me)&&t.answer)cmd+='<button data-relay="confirmIssue" data-issue="'+n+'">의견 '+(n+1)+' 해결 확인</button>'
   }
  }
  return `<section class="upCard" data-refid="${e(r.id)}" data-index="${i}"><small>${e(r.id)} · V${r.rev} · ${me?e(r.writer+' → '+r.receiver):'방문자'}</small><h2>${e(r.kind)} · ${e(r.stage)}</h2>
  <div class="upActions"><small>${e(r.cohort||'구분 전')} · ${e(r.order||'단독')} · ${e(r.cc?.includes(me)?'참조 전용':own(r)?'발신':recipient(r)?'담당':'공동 검토')}</small>${r.unread?action('seen','미확인 · 읽음 처리'):''}${ended(r)?action('bundle','종결 기록 ↓'):''}</div>
  ${required.length?`<p>필수 검토　${required.map(id=>e(id)+' '+e(r.checksBy?.[id]||r.condition)+' '+(r.votes?.[id]?'승인':r.stage==='반려'?'재검토':'대기')).join(' / ')}</p>`:''}
  ${r.settled?'<p>원 담당자 해소 확인 · '+e(r.settled.time)+' · '+e(r.settled.memo)+'</p>':''}
  ${r.kind==='후속'&&r.stage==='종결'?`<p>${r.settled?'최종 해소 · '+e(r.settled.memo):'원 담당자 확인 대기'}</p>`:''}
  ${r.previous?`<p>원 종결본 ${e(r.previous)} V${r.priorRev} · ${e(r.correction)}</p>`:''}
  ${r.replacedBy?'<p>대체 업무 '+e(r.replacedBy)+'</p>':''}
  ${(r.related||[]).map(t=>`<p>연결 결과 · ${e(t.id)} ${e(t.stage)} · ${e(t.result||t.why||'처리 전')}</p>`).join('')}
  ${lastProof?`<p>결과물 · ${e(lastProof.proof)} · ${e(lastProof.condition)}</p>`:''}
  ${r.supersession?`<p class="upPreview">${r.supersession.phase==='final'?'구판 · 새 업무에 사용 금지':'정정 검토 중 · 현재 원본 유효'} · ${e(r.supersession.fieldname)} → ${e(r.supersession.child)}</p>`:''}
  ${r.chain?'<p class="upPreview">'+(r.chain.complete?'전체 완료':!r.valid?'구판 또는 사용 중지':'전체 완료 대기')+' · 연결 대장 '+r.chain.total+'건 / 남은 검토 '+r.chain.open+'건</p>':''}
  ${r.lineage?.length>1?'<p>판본 계보 · '+e(r.lineage.join(' → '))+'</p>':''}
  ${r.replacesLedger?'<p>대체 대상 '+e(r.replacesLedger)+' · 실적·청구액은 이전 값을 가져왔습니다. 대조 후 제출하세요.</p>':''}
  ${(r.issues||[]).map((t,n)=>'<p class="upPreview">'+(n+1)+' · '+e(t.field)+' / '+e(me?t.by:'방문 실습')+' · '+e(t.text)+' → '+e(t.answer||'답변 대기')+' · '+e(t.confirmed?'해결 확인 · '+t.confirmed:'미해결')+'</p>').join('')}
  ${r.substitute?'<p>'+e(r.resolution)+' · '+e(r.substitute)+'</p>':r.impact?'<p class="alert">상위 '+e(r.impact.fieldname)+' 변경 · 반영 보류 / '+e(r.impact.child)+'</p>':''}
  ${r.patch?`<div class="upPreview"><b>${e(r.patch.field)} 변경</b><p>${e(r.patch.before)} → ${e(r.patch.after)}</p>${e(r.patch.impact)} · ${r.stage==='종결'&&r.valid?'유효 정정본':'판본 이력'}<details><summary>항목별 비교</summary>${r.patch.diff.map(([k,x,y,z])=>'<p>'+e(k)+' · '+e(z)+' · '+e(x)+(x===y?'':' → '+e(y))+'</p>').join('')}</details></div>`:''}
  ${r.artifact&&['종결','결과 제출'].includes(r.stage)?`<div class="upActions">${action('package','검증 결과물 ZIP ↓')}<small>제출 V${r.artifact.version} · 파일 ${Object.keys(r.artifact.files).length}개 대조 · ${e(r.artifact.digest.slice(0,12))}</small></div>`:''}
  <p>${e(r.basis)} ${e(r.parent)} ${r.valid?'':ended(r)?'이력 보존 · 재사용 금지':'상위 변경 또는 만료 · 사용 중지 및 재검토'}</p>
  <p class="${due(r)==='기한 경과'?'alert':'upPreview'}">${due(r)} ${e(r.due)} · 보관 만료 ${e(r.until)} KST ${r.until?.slice(0,10)<=r.due?' · 기한 전 이관 필요':''}</p>
  ${r.task?`<p><b>${e(r.task)}</b> · ${e(r.title)} · ${e(r.result||'처리 결과 대기')}</p>`:''}
  ${show(v.data,e)}
  ${prev?`<small>직전 제출 대비 변경 · ${e(Object.keys(v.data).filter(k=>JSON.stringify(prev.data[k])!==JSON.stringify(v.data[k])).join(', ')||'없음')}</small>`:''}
  <details><summary>처리자·사유와 이전 판본</summary>${r.events.map((t,j)=>`<p>V${j+1} · ${e(t.time)} · ${e(t.who)} · ${e(verbs[t.op]||t.stage)} · ${e(t.memo)} ${e(t.due)} ${t.from?e(t.from+' → '+t.to):''} ${e(t.answers?.join(' / '))}</p>${t.stage==='수신 대기'?show(t.data,e):''}`).join('')}</details>
  ${cmd?memo+'<div class="upActions">'+cmd+'</div>':''}
  ${writer&&(own(r)||recipient(r))&&r.valid&&r.kind==='구매'&&(!r.patch||r.stage==='종결')&&['인수 완료','처리 중','결과 제출','종결'].includes(r.stage)?action('ledger','이 인수본으로 대장 작성'):''}
  ${writer&&r.valid&&(own(r)||recipient(r))&&r.kind==='구매'&&(!r.patch||r.stage==='종결')&&['인수 완료','종결'].includes(r.stage)?action('copy','편집본으로 복사'):''}
  ${writer&&r.valid&&own(r)&&!r.patch&&r.kind==='구매'&&r.stage==='반려'?action('restore','구매 편집기로 복원'):''}
  ${answers(r).map(([k,t])=>'<p>'+e(k)+' → '+e(t)+'</p>').join('')}
  <div role="status"></div></section>`
 }).join('')}`
 function filter(){
  const k=$('#scopeRelay').value,q=$('#queryRelay').value.toLowerCase().trim()
  let count=0
  root.querySelectorAll('section[data-index]').forEach(el=>{
    const r=rows[+el.dataset.index]
    const visible=(k==='전체'||groups[k]?.(r)||k==='미처리'&&pending(r)||k==='미확인'&&r.unread||k==='보낸 업무'&&own(r)||k==='받은 업무'&&recipient(r)||r.stage===k||due(r)===k)&&JSON.stringify(r).toLowerCase().includes(q)
    el.hidden=!visible;if(visible)count++
  })
  $('#counts').textContent=count+'건 표시 · 미처리 '+rows.filter(pending).length+'건 · 사용 중지 '+rows.filter(x=>!x.valid&&!ended(x)).length+'건 · 종료 '+rows.filter(ended).length+'건'
 }
 root.querySelectorAll('[data-group],[data-find]').forEach(b=>b.onclick=()=>{$('#queryRelay').value=b.dataset.find||'';$('#scopeRelay').value=b.dataset.group||'전체';filter();$('#searchRelay').scrollIntoView()})
 $('#queryRelay').oninput=filter;$('#scopeRelay').onchange=filter;filter()
 if($('#kind')){
  const choicesByKind={대장:(s.ledger4||[]).filter(a=>!a.link||a.parent),판독:s.scan5||[],성과:s.measures||[]}
  const pick=()=>{
    const k=$('#kind').value,i=$('#pickVersion').value,z=choicesByKind[k]?.[i]
    if(k==='대장'&&z)sources[k]={대장:z.code,판본:z.rev,기초:z.opening,소요:z.need,분기:z.period,단위:z.unit||'개',계획:z.plan,실적:z.actual,원본:z.origin,사유:z.note,대조액:z.expected||0,청구액:z.claimed||0}
    if(k==='판독'&&z)sources[k]={UNIT:z.row[0],PERIOD:z.row[1],COUNT:z.row[2],DAYS:z.row[3],변경:z.changes.join(', '),출처:z.file}
    if(k==='성과'&&z)sources[k]={업무:z.team,사례:z.case,기존분:z.t0,개선분:z.t1,수정:z.r0+' → '+z.r1,누락:z.m0+' → '+z.m1}
    preview()
  }
  const preview=()=>{
   const f=$('#outgoing [name=due]'),source=sources[$('#kind').value]
   f.readOnly=!!source.기한;f.value=source.기한||new Date(Date.now()+32400000+7*86400000).toISOString().slice(0,10)
   if($('#kind').value==='시장근거'){
     $('#snapshot').innerHTML='<p>공개 교육자료 · 검토자에게 보내 대조 후 종결하면 분기 근거에 추가됩니다.</p>'+catalog.map((x,i)=>'<label><input type="checkbox" name="market" value="'+i+'">'+e(x.date+' · '+x.org+' · '+x.title)+'</label>').join('')
     return
   }
   if($('#kind').value==='묶음'){
     $('#snapshot').innerHTML='<p>직접 입력된 대장 2~10건을 선택하세요. 연결 대장은 원 인수본에서 별도 인계합니다.</p>'+bulk.map((x,i)=>'<label><input type="checkbox" name="entry" value="'+i+'">'+e(x.key)+' V'+x.rev+' · '+e(x.note)+'</label>').join('')
     return
   }
   $('#snapshot').innerHTML=show(sources[$('#kind').value],e)+($('#kind').value==='면담'?'<label><input type="checkbox" id="grant">선택한 수신자에게 이 합성 면담만 공유 승인</label>':'')
  }
  $('#recipient').onchange=preview;$('#pickVersion').onchange=pick
  $('#kind').onchange=()=>{
    const k=$('#kind').value
    $('#pickVersion').innerHTML=choices(k,choicesByKind[k]||[])||'<option>현재 편집본</option>'
    if($('#reviewPlan'))$('#reviewPlan').hidden=k==='면담'
    pick()
  };$('#kind').onchange()
 }
 root.querySelectorAll('[name=field]').forEach(el=>el.onchange=()=>{
  const box=el.closest('[data-index]'),data=rows[+box.dataset.index].events.at(-1).data
  const k=el.value,pos=['추진 배경과 목적','직전 검토 이력','적용 기준과 예외','협의 부서와 의견','제출 서류·문의 창구','검토 일정과 후속 조치','붙임 목록'].indexOf(k)
  box.querySelector('[data-prior]').textContent='이전 값 · '+(pos<0?data[k]||'':data.문안[pos])
  box.querySelector('[name=newValue]').value=''
  box.querySelector('[data-editbody]').hidden=!box.querySelector('[data-extra]')&&!['수량','통화','마감일','인도일'].includes(k)
 })
 root.onclick=async ev=>{
  if(ev.target.dataset.backup){
    try{const {restored:r}=await api('restoreArchive',{id:ev.target.dataset.backup})
      $('#archiveView').innerHTML='<h3>'+e(r.id)+' · '+e(r.stage)+'</h3>'+show(r.events.at(-1).data,e)+answers(r).map(([k,t])=>'<p>'+e(k)+' → '+e(t)+'</p>').join('')+r.events.map(x=>'<p>'+e(x.time+' '+x.who+' '+x.memo)+'</p>').join('')
    }catch(err){$('#archiveView').textContent=err.message}return
  }
  const b=ev.target.closest('[data-relay]');if(!b)return
  const op=b.dataset.relay,box=b.closest('section'),r=box?.dataset.index!=null?rows[+box.dataset.index]:null
  const notice=box?.querySelector('[role=status]')||$('#notice')
  const kind=r?.kind||$('#kind')?.value
  b.disabled=true
  try{
   if(op==='package'){
    const file=await request(endpoint('relay/package'),{id:r.id,rev:r.rev},true)
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=r.id+'-V'+r.rev+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);return
   }
   if(op==='seenAll'){
    await api('seenAll',{items:rows.filter(x=>x.unread).map(({id,rev})=>({id,rev}))});return relay(root,c)
   }
   if(op==='seen'){
    await api('seen',{id:r.id,rev:r.rev});r.unread=false;b.remove();filter();return
   }
   if(op==='ledger'||op==='restore'||op==='copy'){
    const v=r.events.at(-1).data
    if(op==='ledger')s.passBuy={id:r.id,delivery:v.인도일,unit:v.단위,volume:v.수량,source:r.basis||r.id}
    else{
     if(!confirm('선택한 판본을 구매 편집기에 복사하고 재검토할까요?'))return
     const line=[v.수량,v.마감일,v.통화,v.인도일];s.p={PLAN:line,SHEET:[...line],NOTICE:[...line]};s.sections=v.문안;s.reason=v.사유;s.passage=v.본문;delete s.passageKey
     delete s.purchaseFile;delete s.receipt;s.changes=[]
     if(r.basis){
       const [ref,rev]=r.basis.split('-V')
       s.receipt={ref,rev:Number(rev),id:r.basis,text:v.시장요약+' / '+v.검토한계}
     }
    }
    await save();location.hash=op==='ledger'?'ledger':'2';return
   }
   if(op!=='reload'){
    if(op==='bundle'){
     const a=document.createElement('a');a.download=r.id+'-V'+r.rev+'.json'
     a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);return
    }
    if(['retire','cancel','replace','close','reopen'].includes(op)&&!confirm('사유와 대상 업무를 확인하셨습니까?'))return
    if(op==='archive'&&!confirm('이 종결본을 서버에 90일간 별도로 보관할까요?'))return
    const data={answers:[...box.querySelectorAll('[name=answer]')].map(x=>x.value),due:box.querySelector('[name=due]')?.value,to:box.querySelector('[name=to]')?.value,memo:box.querySelector('input[name=memo]')?.value.trim()||'',id:r?.id,rev:r?.rev}
    for(const k of ['proof','correction','field','newValue','body','target'])data[k]=box.querySelector('[name='+k+']')?.value
    for(const k of ['checked','verified'])data[k]=!!box.querySelector('[name='+k+']')?.checked
    if(['reopen','resend'].includes(op)&&box.querySelector('[name=consentAgain]')?.checked)data.consentTo=me?r.receiver:'본인'
    if(op==='agree'&&box.querySelector('[name=duty]')?.checked)data.checkItem=r.checksBy?.[me]||r.condition
    if(op==='follow'){data.target=r.impact.child;if(!confirm('정정된 구매본을 기준으로 계획과 분기를 갱신합니다. 기존 실적과 청구액은 인수 후 검토하세요.'))return}
    if(op==='comment')data.subject=box.querySelector('[name=subject]').value
    if(b.dataset.issue)data.issue=Number(b.dataset.issue)
    if(op==='reopen'||op==='resend'&&r.patch)data.extra=[...box.querySelectorAll('[data-extra]')].filter(x=>x.value.trim()).map(x=>({field:x.dataset.extra,value:x.value.trim()}))
    if(op==='send'){
     data.cohort=$('#cohort').value
     if(me&&kind!=='면담'){data.reviewers=readChecks(box,'reviewers');data.cc=readChecks(box,'cc');data.order=$('#order').value;data.checksBy=Object.fromEntries(data.reviewers.map(id=>[id,box.querySelector('[data-duty="'+id+'"]').value.trim()||'근거와 판본 일치 확인']))}
    }
    if(['send','resend'].includes(op)&&!r?.patch){
     if(!sources[kind])throw Error('해당 작업에서 수정본을 먼저 준비하세요.')
     if(kind==='시장근거')sources.시장근거={items:readChecks($('#outgoing'),'market').map(Number)}
     if(kind==='묶음')sources.묶음={rows:readChecks($('#outgoing'),'entry').map(i=>{
       const z=bulk[i];return {대장:z.code,판본:z.rev,기초:z.opening,소요:z.need,분기:z.period,단위:z.unit,계획:z.plan,실적:z.actual,원본:z.origin,사유:z.note,대조액:z.expected||0,청구액:z.claimed||0}
     })}
     if(kind==='면담'){
       if(!$('#grant')?.checked)throw Error('면담을 선택하고 공유 승인하세요.')
       if(r&&me&&$('#recipient').value!==r.receiver)throw Error('원래 수신자를 선택해 다시 승인하세요.')
       data.consentTo=$('#recipient').value;sources.면담.공유='승인'
     }
     Object.assign(data,{to:$('#recipient')?.value,kind,data:sources[kind],basis:kind==='구매'?s.receipt?.id:'',parent:kind==='대장'?(s.ledger4||[]).filter(a=>!a.link||a.parent)[$('#pickVersion').value]?.parent:''})
    }
    $('#notice').textContent='';const res=await api(op,data)
    await relay(root,c);$('#notice').textContent=res.id+' V'+res.rev+' · '+res.stage
   }else await relay(root,c)
  }catch(err){notice.textContent=err.message}finally{b.disabled=false}
 }
}
