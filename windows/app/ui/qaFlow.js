// Each case gets its own profiles. Exercise the same JSON envelope as the file picker.
import {act,packet,merge,impact,basis,complete} from './flow.js'
const profile=user=>({user,team:'가상 검토팀',device:crypto.randomUUID(),jobs:[],buy:[],reports:[],people:[],ledger4:[],scan5:[],docs:[],draft:{}})
const purchase=(n,overrides={})=>({
 id:'P-'+n,series:'합성 구매',volume:'100',unit:'개',delivery:'2027-02-01',body:'시연 자료 '+n,
 table:[['수량','100'],['마감일','2027-01-02'],['통화','USD'],['인도일','2027-02-01'],['문의처','자료팀']],
 lines:['교육용'],sections:Array(7).fill('시연용 문안'),...overrides
})
const ledger=(code,rev,b)=>({key:code+'-2027Q1',code,period:'2027Q1',rev,plan:+b.volume,link:b.id,unit:'개',origin:'시연 대장',note:'가상 자료 비교'})
const run=(s,op,id='',args={})=>act(s,op,id,{note:'합성 자료 검토 결과',...args})
const view=(s,id)=>s.jobs.find(x=>x.id===id)
const raw=(s,id)=>office('package',packet(s,id))
const send=(from,to,id)=>merge(to,office('open',raw(from,id)))
const blocked=(s,action)=>{
 const prev=JSON.stringify(s)
 try{action()}catch(err){return !(err instanceof TypeError)&&!(err instanceof ReferenceError)&&JSON.stringify(s)===prev}
 return false
}
function setup(args={}){
 const a=profile('A'),b=profile('B'),c=profile('C'),d=profile('D'),w=profile('W')
 a.buy.push(purchase(1))
 const {id}=run(a,'jobStart','',{pick:'P-1',peers:'B',...args})
 const current=()=>view(a,id)
 const open=x=>send(a,x,id)
 const reply=(x,op='jobYes',extra={})=>{run(x,op,id,extra);send(x,a,id)}
 const vote=(x,op='jobYes')=>{open(x);reply(x,op)}
 const close=()=>run(a,'jobClose',id)
 const revise=(n,field=0,val='101',overrides={})=>{
  const v=purchase(n,overrides)
  if(field>=0)v.table[field][1]=val
  if(field===0)v.volume=val
  if(field===3)v.delivery=val
  a.buy.push(v)
  return run(a,'jobRevise',id,{pick:v.id})
 }
 const addLedger=(code='L',rev=1,prior='')=>{
  const row=ledger(code,rev,a.buy.at(-1))
  a.ledger4.push(row)
  return run(a,prior?'jobRevise':'jobStart',prior,{peers:'C',pick:row.key+' V'+rev})
 }
 const settle=key=>{
  const user=profile('C')
  send(a,user,key);run(user,'jobYes',key);send(user,a,key);run(a,'jobClose',key)
 }
 return {a,b,c,d,w,id,current,open,reply,vote,close,revise,addLedger,settle}
}

export async function qaFlow({test}){
 const hand=(name,fn,opts)=>test(10,name,()=>fn(setup(opts)))
 const joint=(name,fn,opts={peers:'B,C'})=>test(11,name,()=>fn(setup(opts)))
 const revision=(name,fn,opts)=>test(12,name,()=>{const f=setup(opts);f.vote(f.b);f.close();return fn(f)})
 await hand('요청 파일에 구매 원본 식별값 유지',({b,id,open})=>{open(b);return view(b,id).key==='P-1'&&view(b,id).owner==='A'})
 await hand('전송 후 수신본과 발신본 독립성',({b,id,open,current})=>{open(b);view(b,id).data.table[0][1]='9';return current().data.table[0][1]==='100'})
 await hand('지정하지 않은 수신자 거부',({c,open})=>blocked(c,()=>open(c)))
 await hand('원 작성자에게 요청 역수입 거부',({a,open})=>blocked(a,()=>open(a)))
 await hand('수신함 중복 요청 차단',({b,open})=>{open(b);return blocked(b,()=>open(b))})
 await hand('합성 문서 내용 변조 거부',({a,id})=>{const text=raw(a,id);return text.includes('P-1')&&blocked(a,()=>office('open',text.replace('P-1','P-2')))})
 await hand('업무 파일과 백업 형식 구별',({a,id})=>{const doc=JSON.parse(raw(a,id));doc.type='backup';return blocked(a,()=>office('open',JSON.stringify(doc)))})
 await hand('상위 없는 독립 구매 상태',({a,current})=>basis(a,current())==='독립')
 await hand('검토 기한 수신 후 유지',({b,id,open})=>{open(b);return view(b,id).due==='2027-02-15'},{due:'2027-02-15'})
 await hand('자기 자신에게 검토 발신 차단',({a})=>{a.buy.push(purchase(2));return blocked(a,()=>run(a,'jobStart','',{pick:'P-2',peers:'A'}))})
 await hand('검토자 없는 요청 차단',({a})=>{a.buy.push(purchase(2));return blocked(a,()=>run(a,'jobStart','',{pick:'P-2',peers:''}))})
 await hand('동일 원본의 두 번째 업무 발행 거부',({a})=>blocked(a,()=>run(a,'jobStart','',{pick:'P-1',peers:'C'})))
 await hand('참조자에게 요청 열람 허용',({d,id,open})=>{open(d);return view(d,id).kind==='구매'},{cc:'D'})
 await hand('참조자의 검토 승인 거부',({d,id,open})=>{open(d);return blocked(d,()=>run(d,'jobYes',id))},{cc:'D'})
 await hand('담당자의 인수 기록이 발신자에게 도착',({w,open,reply,current})=>{open(w);reply(w,'jobReceive');return current().processing==='인수 완료'},{worker:'W'})
 await hand('인수 전 처리 시작 금지',({w,id,open})=>{open(w);return blocked(w,()=>run(w,'jobBegin',id))},{worker:'W'})
 await hand('처리 시작 전 결과 제출 금지',({w,id,open})=>{open(w);run(w,'jobReceive',id);return blocked(w,()=>run(w,'jobFinish',id))},{worker:'W'})
 await hand('인수 후 처리 중 상태 전달',({w,open,reply,current})=>{open(w);reply(w,'jobReceive');open(w);reply(w,'jobBegin');return current().processing==='처리 중'},{worker:'W'})
 await hand('검토자 승인만으로 담당 결과 생략 금지',({a,b,vote,close})=>{vote(b);return blocked(a,close)},{worker:'W'})
 await hand('처리 결과 제출 및 검토 후 종결본 수신',({b,w,id,open,reply,vote,close})=>{for(const op of ['jobReceive','jobBegin','jobFinish']){open(w);reply(w,op)}vote(b);close();open(b);return view(b,id).stage==='종결'},{worker:'W'})

 await joint('병렬 검토 후순위 먼저 승인',({c,vote,current})=>{vote(c);return current().votes.some(v=>v.by==='C'&&v.ok)})
 await joint('서로 다른 두 병렬 회신 병합',({b,c,open,reply,current})=>{open(b);open(c);reply(c);reply(b);return new Set(current().votes.map(v=>v.by)).size===2})
 await joint('두 검토자 중 한 명 누락 시 차단',({b,a,vote,close})=>{vote(b);return blocked(a,close)})
 await joint('전원 승인 이후 작성자 종결',({b,c,vote,close,current})=>{vote(b);vote(c);close();return current().stage==='종결'})
 await joint('검토자 본인의 종결 거부',({b,id,open})=>{open(b);return blocked(b,()=>run(b,'jobClose',id))})
 await joint('같은 회신 재병합 거부',({a,b,id,vote})=>{vote(b);return blocked(a,()=>send(b,a,id))})
 await joint('동일 검토자의 서로 다른 의견 충돌 차단',({a,b,id,open,reply})=>{open(b);const twin=structuredClone(b);reply(b);run(twin,'jobNo',id);return blocked(a,()=>send(twin,a,id))})
 await joint('반려가 승인보다 먼저 도착해도 반려 유지',({b,c,open,reply,current})=>{open(b);open(c);reply(b,'jobNo');reply(c);return current().stage==='반려'&&current().votes.length===2})
 await joint('승인 후 반려가 도착하면 종결 불가',({a,b,c,open,reply,close})=>{open(b);open(c);reply(b);reply(c,'jobNo');return blocked(a,close)})
 await joint('순차 검토에서 앞사람 응답 전 승인 거부',({c,id,open})=>{open(c);return blocked(c,()=>run(c,'jobYes',id))},{order:'순차',peers:'B,C'})
 await joint('순차 검토 앞사람 승인 반영 후 다음 검토 가능',({b,c,vote,close,current})=>{vote(b);vote(c);close();return current().stage==='종결'},{order:'순차',peers:'B,C'})
 await joint('필수 의견의 해당 항목과 지적 내용 전달',({b,open,reply,current})=>{open(b);reply(b,'jobComment',{subject:'수량',note:'기준 자료 요청'});const row=current().issues[0];return row.subject==='수량'&&row.note==='기준 자료 요청'})
 await joint('해결되지 않은 의견이 있으면 승인 금지',({b,id,open,reply})=>{open(b);reply(b,'jobComment',{subject:'수량'});return blocked(b,()=>run(b,'jobYes',id))})
 await joint('검토자가 작성자 대신 답변할 수 없음',({b,id,open,reply})=>{open(b);reply(b,'jobComment',{subject:'수량'});return blocked(b,()=>run(b,'jobAnswer',id,{issue:0}))})
 await joint('작성자 답변을 검토자가 재수신',({a,b,id,open,reply})=>{open(b);reply(b,'jobComment',{subject:'수량'});run(a,'jobAnswer',id,{issue:0,note:'수량 근거 대조'});open(b);return view(b,id).issues[0].answer==='수량 근거 대조'})
 await joint('다른 검토자가 지적을 임의로 해소하지 못함',({a,b,c,id,open,reply})=>{open(b);reply(b,'jobComment',{subject:'수량'});run(a,'jobAnswer',id,{issue:0});open(c);return blocked(c,()=>run(c,'jobResolve',id,{issue:0}))})
 await joint('원 검토자의 해결 확인이 작성자에게 도착',({a,b,id,open,reply,current})=>{open(b);reply(b,'jobComment',{subject:'수량'});run(a,'jobAnswer',id,{issue:0});open(b);reply(b,'jobResolve',{issue:0});return !!current().issues[0].confirmed})
 await joint('재배정 후 기존 담당자 응답 거부',({a,w,id,open})=>{open(w);run(w,'jobReceive',id);run(a,'jobAssign',id,{to:'D'});return blocked(a,()=>send(w,a,id))},{peers:'B',worker:'W'})
 await joint('재배정 시 신규 담당자에게 신규 판본 전달',({a,d,id,open})=>{run(a,'jobAssign',id,{to:'D'});open(d);return view(d,id).rev===2&&view(d,id).worker==='D'},{peers:'B',worker:'W'})
 await joint('필수 검토자를 처리 담당자로 재배정 거부',({a,id})=>blocked(a,()=>run(a,'jobAssign',id,{to:'B'})),{peers:'B',worker:'W'})

 await revision('연결 의무가 없는 종결본 완료 판정',({a,current})=>complete(a,current()))
 await revision('필수 대장 미도착 시 전체 완료 보류',({a,current})=>!complete(a,current()),{expected:1})
 await revision('대장만 전달받은 검토자의 상위 미수신 판정',({c,a,addLedger})=>{const x=addLedger();send(a,c,x.id);return basis(c,view(c,x.id))==='미수신'&&impact(c).length===0})
 await revision('같은 판본을 가진 작성자에게 정상 연결 표시',({a,addLedger})=>basis(a,addLedger())==='일치')
 await revision('하위 대장 검토 중 전체 완료 금지',({a,current,addLedger})=>{addLedger();return !complete(a,current())})
 await revision('상위 미일치 계획값을 대장으로 발행 차단',({a})=>{const x=ledger('L',1,a.buy[0]);x.plan=99;a.ledger4.push(x);return blocked(a,()=>run(a,'jobStart','',{pick:x.key+' V1',peers:'C'}))})
 await revision('최초 종결본 정정 시 이전 조건과 상태 보존',({current,revise})=>{revise(2);const j=current();return j.history[0].data.volume==='100'&&j.history[0].stage==='종결'&&j.data.volume==='101'})
 await revision('연속 정정 시 최초부터 세 판본 유지',({b,vote,close,revise,current})=>{revise(2);vote(b);close();revise(3,0,'102');vote(b);close();const j=current();return j.stage==='종결'&&j.rev===3&&j.history.map(x=>x.key).join(',')==='P-1,P-2'})
 await revision('구매 구판을 새 검토로 재사용 금지',({a,revise})=>{revise(2);return blocked(a,()=>run(a,'jobStart','',{pick:'P-1',peers:'C'}))})
 await revision('최초 승인 회신을 정정 후 다시 반영하지 않음',({a,b,id,revise})=>{const old=raw(b,id);revise(2);return blocked(a,()=>merge(a,office('open',old)))})
 await revision('문의처 단독 정정 시 대장 영향 제외',({a,b,vote,close,addLedger,settle,revise})=>{const x=addLedger();settle(x.id);revise(2,4,'문서팀');vote(b);close();return basis(a,x)==='일치'&&!impact(a).length})
 for(const [i,k,v] of [[0,'수량','101'],[1,'마감일','2027-01-03'],[2,'통화','EUR'],[3,'인도일','2027-02-03']]){
  await revision(k+' 변경 시 기존 대장 재검토 표시',({a,b,vote,close,addLedger,settle,revise})=>{const x=addLedger();settle(x.id);revise(2,i,v);vote(b);close();return basis(a,x)==='변경'&&impact(a).length===1})
 }
 await revision('검토 중 상위 변경 후 기존 요청 회수',({a,b,vote,close,addLedger,revise})=>{const x=addLedger();revise(2);vote(b);close();run(a,'jobRecall',x.id);return view(a,x.id).stage==='회수'})
 await revision('회수 후 새 기준으로 재제출 및 재종결',({a,b,current,vote,close,addLedger,settle,revise})=>{const x=addLedger();revise(2);vote(b);close();run(a,'jobRecall',x.id);addLedger('L',2,x.id);settle(x.id);return complete(a,current())&&view(a,x.id).data.plan===101})
 await revision('복수 대장 3건 중 마지막 해소 때만 전체 완료',({a,b,current,vote,close,addLedger,settle,revise})=>{const ids=['A','B','C'].map(c=>addLedger(c).id);ids.forEach(settle);revise(2);vote(b);close();const n=[];for(const [i,key] of ids.entries()){n.push(impact(a).length);addLedger('ABC'[i],2,key);settle(key);if(i<2&&complete(a,current()))return false}return n.join(',')==='3,2,1'&&complete(a,current())},{expected:3})
 await revision('다른 구매 계열로 정정 거부',({a,revise})=>{a.buy.push(purchase(2,{series:'별도 구매'}));return blocked(a,()=>run(a,'jobRevise',a.jobs[0].id,{pick:'P-2'}))})
 await revision('반려된 시장보고서에 행정 보고서를 연결하지 않음',({a,b})=>{a.reports.push({id:'R1',category:'market',series:'시장',period:'2026Q4',title:'시장 보고',lines:['시장']},{id:'R2',category:'admin',series:'시장',period:'2026Q4',title:'행정 보고',lines:['행정']});const j=run(a,'jobStart','',{pick:'R1',peers:'B'});send(a,b,j.id);run(b,'jobNo',j.id);send(b,a,j.id);return blocked(a,()=>run(a,'jobRevise',j.id,{pick:'R2'}))})
}

export async function conflictAudit(){
 const results=[]
 const verify=(ok,msg)=>{if(!ok)throw Error(msg);results.push(msg)}
 {
  const {a,b,c,id,open,vote,current}=setup({peers:'B,C'})
  open(b);run(b,'jobComment',id,{subject:'수량',note:'대조 의견 보존'});vote(c);open(b)
  verify(view(b,id).unsent?.note==='대조 의견 보존','병렬 의견 보존')
  run(b,'jobRetry',id);send(b,a,id)
  verify(current().issues.length===1&&current().votes.length===1,'병렬 회신 재적용')
  run(a,'jobAnswer',id,{issue:0,note:'정정 전 답변'});open(b);run(b,'jobResolve',id,{issue:0})
  run(a,'jobAnswer',id,{issue:0,note:'정정 후 답변'})
  verify(blocked(a,()=>send(b,a,id)),'수정 전 답변의 해결 회신 거부')
  open(b);run(b,'jobResolve',id,{issue:0});send(b,a,id)
  verify(current().issues[0].confirmed,'수정 후 재확인 통과')
 }
 {
  const {a,b,id,open}=setup()
  view(a,id).mustAttach={id:'a1',name:'시험용'}
  open(b)
  verify(blocked(b,()=>run(b,'jobYes',id)),'미수신 필수 첨부 승인 차단')
  b.docs=[{id:'a1'}];run(b,'jobYes',id);send(b,a,id)
  verify(view(a,id).votes.length===1,'첨부 등록 후 승인')
 }
 return results
}
