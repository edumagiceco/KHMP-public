// Distinct profiles. Only packet copies move between them; source inventories never alias.
import {act,packet,merge,proofGaps,complete,receipt} from './flow.js'
const file=(n,name)=>({id:n.repeat(64),name})
const originals=[file('a','사본.xlsx'),file('b','대조.pdf'),file('c','연계.xlsx')]
const profile=(user,refs=originals)=>({user,team:'실증',device:crypto.randomUUID(),jobs:[],reports:[],docs:structuredClone(refs).map(t=>({...t,lines:['검토 원문']})),people:[],buy:[],forecasts:[],ledger4:[],scan5:[],draft:{}})
function report(rev=1){
 return {category:'cycle',id:'C-'+rev,period:'2026Q1',series:'case1',rev,title:'5조 → 3조 검토 '+rev,lines:['원문 확인','변경 V'+rev],refs:structuredClone(originals),exceptions:['대조'],review:{pending:['차이1'],answers:{차이1:'원문 대조 완료'},expected:82,received:82,missing:0,sourceCount:3}}
}
function blocked(s,fn){
 const old=JSON.stringify(s)
 try{fn()}catch(e){return e instanceof Error&&!(e instanceof TypeError||e instanceof ReferenceError)&&JSON.stringify(s)===old}
 return false
}
function setup({missing=false,worker='',cc='',peers='검토',order='병렬',proof=originals}={}){
 const a=profile('작성'),b=profile('검토',proof),c=profile('동료'),w=profile('접수')
 const r=report()
 if(missing)r.review.answers={}
 a.reports.push(r)
 const j=act(a,'jobStart','',{pick:r.id,note:'5조 변경자료 인계',peers,worker,cc,order})
 const now=()=>a.jobs[0]
 const action=(who,op,args={})=>act(who,op,j.id,{note:'검토 의견 확인',...args})
 const request=()=>packet(a,j.id)
 const get=who=>merge(who,request())
 const submit=(who,op,args)=>{action(who,op,args);return merge(a,packet(who,j.id))}
 const reply=(who,op='jobYes',args)=>{get(who);return submit(who,op,args)}
 const close=()=>action(a,'jobClose')
 const finish=()=>{reply(b);close();return complete(a,now())}
 const revise=(props={})=>{
  const next={...report(2),...props};a.reports.push(next)
  return action(a,'jobRevise',{pick:next.id})
 }
 return {a,b,c,w,r,j,now,action,request,get,submit,reply,close,finish,revise}
}
export async function qaFlow150({test}){
 const group=async(g,rows)=>{for(const [label,fn,opts] of rows)await test(g,'5조 검토 · '+label,()=>fn(setup(opts)))}
 await group(20,[
  ['취합 근거 3개 모두 보유 시 검산',({a,j})=>!proofGaps(a,j).length],
  ['요청 원본 식별값 순서 유지',({get,b})=>get(b).data.refs.map(t=>t.id).join()===originals.map(t=>t.id).join()],
  ['자료 파일명만 바뀌어도 해시로 확인',({b,get})=>{b.docs[0].name='다른 이름.xlsx';return !proofGaps(b,get(b)).length}],
  ['이름이 같은 다른 판본 식별',({a,j})=>{a.docs[0].id='d'.repeat(64);return proofGaps(a,j).some(x=>x.includes('사본.xlsx'))}],
  ['두 원문 누락을 개별 자료명으로 통지',({a,j})=>{a.docs.splice(0,2);const t=proofGaps(a,j).join();return t.includes('사본.xlsx')&&t.includes('대조.pdf')}],
  ['연계본도 근거 개수 검산에 포함',({a,j})=>{j.data.refs.pop();return proofGaps(a,j).length>0}],
  ['같은 판본 재요청의 근거 목록 불변',({a,action,j})=>{action(a,'jobRecall');action(a,'jobResend');return j.requestNo===2&&j.data.rev===1&&j.data.refs.length===3}],
  ['원문 목록은 전달본 수정과 독립',({request,j})=>{request().data.refs[0].name='독립';return j.data.refs[0].name==='사본.xlsx'}],
  ['동일 문서번호 두 업무로 시작 금지',({a,r})=>blocked(a,()=>act(a,'jobStart','',{pick:r.id,peers:'동료',note:'재사용 시도'}))],
  ['정정 때 원문명 변경에도 계보 유지',({finish,revise,j})=>{finish();const refs=structuredClone(originals);refs[1].name='수정.pdf';const v=revise({refs});return v.id===j.id&&v.history[0].data.refs[1].name==='대조.pdf'&&v.data.refs[1].name==='수정.pdf'}],
  ['기준일 변경 정정에도 같은 업무번호',({finish,revise})=>{finish();return revise({period:'2026Q2'}).data.period==='2026Q2'}],
  ['정정 시 타 업무번호 대입 방지',({a,finish,action,j})=>{finish();a.reports.push({...report(2),series:'case2'});return blocked(a,()=>action(a,'jobRevise',{pick:'C-2'}))&&j.rev===1}],
  ['더 높은 판본만 정정 허용',({a,finish,action})=>{finish();a.reports.push({...report(2),rev:1});return blocked(a,()=>action(a,'jobRevise',{pick:'C-2'}))}],
  ['신판 등록 후 구판 전체 완료 해제',({a,j,finish})=>{finish();a.reports.push(report(2));return !complete(a,j)}],
  ['별개 업무 신판은 종결 상태 유지',({a,j,finish})=>{finish();a.reports.push({...report(2),series:'case2'});return complete(a,j)}]
 ])
 const none={proof:[]},pair={peers:'검토,동료'},worker={worker:'접수'}
 await group(21,[
  ['빈 자료함에서 검토 요청 자체는 수신',({b,get})=>get(b).stage==='검토 요청'&&!b.docs.length,none],
  ['빈 자료함에서 수신증 회신 가능',({a,b,get})=>merge(a,receipt(b,get(b))).acks.includes('검토'),none],
  ['원문 전부 없는 검토자의 승인 거부',({b,get,action})=>{get(b);return blocked(b,()=>action(b,'jobYes'))},none],
  ...originals.map((t,i)=>[t.name+' 한 개만 누락해도 승인 차단',({b,get,action})=>{get(b);return blocked(b,()=>action(b,'jobYes'))},{proof:originals.filter((_,k)=>k!==i)}]),
  ['파일 수만 맞춘 구판 근거의 승인 차단',({b,get,action})=>{get(b);b.docs[1].id='e'.repeat(64);return blocked(b,()=>action(b,'jobYes'))}],
  ['자료 수신 후 같은 요청의 승인 재시도',({a,b,get,action,submit})=>{get(b);if(!blocked(b,()=>action(b,'jobYes')))return false;b.docs=structuredClone(a.docs);return submit(b,'jobYes').votes[0].ok},none],
  ['근거 누락을 사유로 반려 허용',({reply,b})=>reply(b,'jobNo',{note:'근거 미수신'}).stage==='반려',none],
  ['근거 보완 의견을 원문 없이 발신',({reply,b})=>reply(b,'jobComment',{subject:'원본 목록'}).issues[0].subject==='원본 목록',none],
  ['참조자 원문 보유로는 승인 불가',({get,c,action})=>{get(c);return blocked(c,()=>action(c,'jobYes'))},{cc:'동료'}],
  ['참조자도 수신 확인 가능',({a,get,c})=>merge(a,receipt(c,get(c))).acks.includes('동료'),{cc:'동료'}],
  ['검토 외 사용자에게 근거 목록 병합 거부',({c,get})=>blocked(c,()=>get(c))],
  ['3조 담당자와 검토자 중복 배정 금지',({a})=>{a.reports.push({...report(2),series:'case2'});return blocked(a,()=>act(a,'jobStart','',{pick:'C-2',peers:'접수',worker:'접수',note:'중복'}))}],
  ['검토 이후 작성자가 처리 근거를 바꾼 경우 구회신 차단',({a,b,j,action,get})=>{get(b);action(b,'jobYes');action(a,'jobDisposition',{issue:0,note:'새로운 확인 내용'});return blocked(a,()=>merge(a,packet(b,j.id)))}],
  ['다른 업무 회신이 섞이면 거부',({a,b,get,action,j})=>{get(b);action(b,'jobYes');return blocked(a,()=>merge(a,{...packet(b,j.id),id:'other'}))}],
  ['같은 검토 회신 두 번 집계 방지',({a,b,reply,j})=>{reply(b);return blocked(a,()=>merge(a,packet(b,j.id)))}],
  ['확인증만으로 종결되지 않음',({a,get,b,close})=>{merge(a,receipt(b,get(b)));return blocked(a,close)}],
  ['반려 후 신판의 근거 교체와 수신',({b,reply,revise,get})=>{reply(b,'jobNo');revise();const latest=get(b);return latest.data.rev===2&&latest.history[0].stage==='반려'}],
  ['직렬 검토 첫 번째 미확인 시 후순위 차단',({c,get,action})=>{get(c);return blocked(c,()=>action(c,'jobYes'))},{...pair,order:'순차'}],
  ['선행 승인 후 후순위 자료 누락 별도 검사',({b,c,reply,get,action})=>{reply(b);get(c);c.docs.pop();return blocked(c,()=>action(c,'jobYes'))},{...pair,order:'순차'}],
  ['병렬 검토자 각자의 원본으로 승인',({b,c,reply,close,a,j})=>{reply(c);reply(b);close();return complete(a,j)&&j.votes.length===2},pair],
  ['구판 수신증의 정정본 혼입 방지',({a,b,get,submit,revise})=>{const old=receipt(b,get(b));submit(b,'jobNo');revise();return blocked(a,()=>merge(a,old))}],
  ['재발신 후 이전 인수자 확인 이력 초기화',({a,b,get,action,j})=>{merge(a,receipt(b,get(b)));action(a,'jobRecall');action(a,'jobResend');return !j.acks.length&&j.events.some(t=>t.action==='수신 확인')}],
  ['종결 회람은 새 승인으로 해석하지 않음',({b,get,finish})=>{finish();const done=get(b);return done.stage==='종결'&&done.votes.length===1}]
 ])
 const pending={missing:true}
 const hasGap=({a,j},v)=>{Object.assign(j.data.review,v);return proofGaps(a,j).length>0}
 await group(22,[
  ['처리 근거 없는 미결은 검토자 승인도 차단',({a,b,get,j,action})=>proofGaps(a,j).length>0&&get(b)&&blocked(b,()=>action(b,'jobYes')),pending],
  ['다른 경고에 답한 경우 원 경고 유지',t=>hasGap(t,{answers:{차이2:'별도 검토'}})],
  ['공백만 있는 조치 내용 거부',t=>hasGap(t,{answers:{차이1:'       '}})],
  ['세 글자 조치만 입력한 문서 거부',t=>hasGap(t,{answers:{차이1:'미확인'}})],
  ['두 경고 중 하나만 조치한 문서 보류',t=>hasGap(t,{pending:['차이1','차이2']})],
  ['미결 항목에 대응하는 모든 근거 충족',t=>!hasGap(t,{pending:['차이1','차이2'],answers:{차이1:'기록 확인',차이2:'대조 확인'}})],
  ['작성자만 조치 근거 등록',({a,j,action})=>{action(a,'jobDisposition',{issue:0,note:'대조 의견 확인'});return j.data.review.answers['차이1']==='대조 의견 확인'},pending],
  ['외부 검토자 대리 조치 거부',({get,b,action})=>{get(b);return blocked(b,()=>action(b,'jobDisposition',{issue:0}))},pending],
  ['미등록 경고 번호 보호',({a,action})=>blocked(a,()=>action(a,'jobDisposition',{issue:8})),pending],
  ['조치 등록 후 검토 요청 포함',({a,get,b,action})=>{action(a,'jobDisposition',{issue:0});return get(b).data.review.answers['차이1']==='검토 의견 확인'},pending],
  ['조치만으로 승인 생략 불가',({a,action,close})=>{action(a,'jobDisposition',{issue:0});return blocked(a,close)},pending],
  ['조치 후 동료 독립 검토 종결',({a,action,finish})=>{action(a,'jobDisposition',{issue:0});return finish()},pending],
  ['회신 수신 뒤 조치 근거 무단 수정 불가',({a,action,reply,b})=>{reply(b);return blocked(a,()=>action(a,'jobDisposition',{issue:0,note:'번복된 근거'}))}],
  ['종결본의 원래 경고는 감사용으로 유지',({finish,j})=>finish()&&j.data.exceptions[0]==='대조'],
  ['승인 후 발신자의 근거 유실 시 종결 금지',({a,b,reply,close})=>{reply(b);a.docs.pop();return blocked(a,close)}],
  ['종결 후 근거 삭제 시 완료 해제',({a,j,finish})=>{finish();a.docs.pop();return !complete(a,j)}],
  ['후속 신판 미결에도 이전 조치 기록 보존',({finish,revise})=>{finish();const next=report(2);next.review.answers={};const t=revise(next);return !t.data.review.answers['차이1']&&t.history[0].data.review.answers['차이1']==='원문 대조 완료'}],
  ['검토 의견과 기술 경고는 별개',({b,reply,j})=>{reply(b,'jobComment',{subject:'출처 검토'});return !j.issues[0].confirmed&&j.data.review.answers['차이1']==='원문 대조 완료'}],
  ['검토자가 종결본을 받아도 작성자 전용 완료 미판정',({b,finish,get})=>{finish();return !complete(b,get(b))}],
  ['재종결 후 신판 결재 기록 추가',({finish,revise,j})=>{finish();revise();return finish()&&j.history[0].votes.length===1&&j.events.at(-1).action==='재종결'}]
 ])
 await group(23,[
  ['연계 행 81개면 불충족',t=>hasGap(t,{received:81})],
  ['연계 행 83개면 재확인',t=>hasGap(t,{received:83})],
  ['송수신 양쪽 모두 0인 묶음 거부',t=>hasGap(t,{expected:0,received:0})],
  ['전체 건수는 같아도 필수값 누락 식별',t=>hasGap(t,{missing:1})],
  ['연계 결과가 달라진 경우 종결 차단',({a,b,reply,j,close})=>{reply(b);j.data.review.received=75;return blocked(a,close)}],
  ['발신자에서 수신 담당자로 행수 전달',({get,w})=>{const r=get(w).data.review;return r.expected===82&&r.received===82&&r.missing===0},worker],
  ['형식 확인과 실제 인수 구분',({get,w})=>get(w).processing==='수신 대기',worker],
  ['수신증만으로 작업 착수 불가',({a,get,w,action})=>{merge(a,receipt(w,get(w)));return blocked(w,()=>action(w,'jobBegin'))},worker],
  ['인수 후 처리 단계 기록',({reply,w})=>{reply(w,'jobReceive');return reply(w,'jobBegin').processing==='처리 중'},worker],
  ['처리 중 연계본 유실 시 결과 제출 거부',({w,reply,get,action})=>{reply(w,'jobReceive');reply(w,'jobBegin');get(w);w.docs.pop();return blocked(w,()=>action(w,'jobFinish'))},worker],
  ['정상 인수 완료 전 동료 승인만으로 종결 불가',({a,b,reply,close})=>{reply(b);return blocked(a,close)},worker],
  ['수신 업무 처리 결과만으로 검토 생략 불가',({a,w,reply,close})=>{for(const op of ['jobReceive','jobBegin','jobFinish'])reply(w,op);return blocked(a,close)},worker],
  ['수신 결과와 검토가 모두 도착하면 종결',({w,reply,finish,j})=>{for(const op of ['jobReceive','jobBegin','jobFinish'])reply(w,op);return finish()&&j.result==='검토 의견 확인'},worker],
  ['3조 인수 직후 대체 담당자에게 재배정',({a,w,reply,action,j})=>{reply(w,'jobReceive');action(a,'jobAssign',{to:'후속'});return j.processing==='수신 대기'&&j.worker==='후속'&&j.history[0].worker==='접수'},worker],
  ['재배정 이전 담당자의 처리 회신 차단',({a,w,reply,get,action,j})=>{reply(w,'jobReceive');get(w);action(w,'jobBegin');action(a,'jobAssign',{to:'후속'});return blocked(a,()=>merge(a,packet(w,j.id)))},worker]
 ])
}
