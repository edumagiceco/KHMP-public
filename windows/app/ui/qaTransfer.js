// Isolated file exchanges, including competing deliveries to a single recipient.
import {act,merge,packet,batch,complete,basis} from './flow.js'
const profile=user=>({user,team:'실증',device:crypto.randomUUID(),jobs:[],reports:[],buy:[],ledger4:[],scan5:[],people:[],docs:[],draft:{}})
const doc={id:'a'.repeat(64),name:'합성 근거.txt',lines:['자료'],raw:'7J6Q66OM'}
const job=(s,id)=>s.jobs.find(x=>x.id===id)
const run=(s,id,op,args={})=>act(s,op,id,{note:'독립 시험 문안 대조',...args})
const copy=(s,id)=>office('open',office('package',packet(s,id)))
const send=(s,t,id)=>merge(t,copy(s,id))
function refuses(s,fn){
 const before=JSON.stringify(s)
 try{fn()}catch(err){return !(err instanceof TypeError||err instanceof ReferenceError)&&JSON.stringify(s)===before}
 return false
}
function setup(opts={}){
 const a=profile('가'),b=profile('나'),c=profile('다')
 a.docs.push({...doc})
 function buy(n,quantity=100){
  const x={id:'P-X'+n,series:'합성 시험',body:'교육 문구 '+n,unit:'개',delivery:'2027-02-01',volume:String(quantity),sections:Array(7).fill('대조 문안'),lines:['문서 원본'],table:[['수량',String(quantity)],['마감일','2027-01-01'],['통화','USD'],['인도일','2027-02-01'],['문의처','부서 '+n]]}
  a.buy.push(x)
  return x.id
 }
 const {id}=run(a,'','jobStart',{pick:buy(1),peers:b.user,...opts})
 const current=()=>job(a,id)
 const task=(op,args)=>run(a,id,op,args)
 const comment=()=>{send(a,b,id);run(b,id,'jobComment',{subject:'수량',note:'전기 대비 근거 확인'});send(b,a,id)}
 const approve=(who=b,key=id)=>{send(a,who,key);run(who,key,'jobYes');send(who,a,key)}
 const finish=(key=id)=>{approve(profile('나'),key);run(a,key,'jobClose')}
 function ledger(code,rev,parent=a.buy.at(-1)){
  const key=code+'-2027Q1'
  a.ledger4.push({code,key,period:'2027Q1',rev,link:parent.id,unit:'개',plan:Number(parent.volume),actual:92+rev,origin:'합성 실적표',note:'문서 대조'})
  return key+' V'+rev
 }
 const submit=pick=>run(a,'','jobStart',{peers:'나',pick}).id
 return {a,b,c,id,current,task,comment,approve,finish,buy,ledger,submit}
}
export async function qaTransfer({test}){
 const check=(group,label,fn,opts)=>test(group,label,()=>fn(setup(opts)))

 await check(11,'묶음 수신 · 같은 요청 두 건은 신규 한 건과 중복 한 건',({a,b,id})=>{
  const result=batch(b,[copy(a,id),copy(a,id)])
  return result.join(',')==='신규,중복'&&b.jobs.length===1
 })
 await check(11,'묶음 수신 · 다른 수신자 문서와 정상 요청을 격리',({a,b,id,buy})=>{
  const other=run(a,'','jobStart',{pick:buy(2),peers:'다'}).id
  const result=batch(b,[copy(a,other),copy(a,id)])
  return result.join(',')==='보류,신규'&&b.jobs.length===1&&b.jobs[0].id===id
 })
 await check(11,'묶음 수신 · 같은 판본의 서로 다른 본문을 충돌 처리',({a,b,id})=>{
  const conflicting=copy(a,id)
  conflicting.data.body='별개 수정 내용'
  const result=batch(b,[copy(a,id),conflicting])
  return result.join(',')==='신규,충돌'&&job(b,id).data.body==='교육 문구 1'
 })
 await check(11,'회수 후 재발신 · 문서 판본과 업무번호 유지, 요청 차수 갱신',({a,b,id,task,current})=>{
  const before=copy(a,id)
  task('jobRecall')
  task('jobResend',{peers:b.user,due:'2027-03-15'})
  const j=current()
  return j.id===id&&j.key===before.key&&j.rev===before.rev&&j.token!==before.token&&j.requestNo===(before.requestNo||1)+1&&j.due==='2027-03-15'
 })
 await check(11,'회수 후 재발신 · 변경된 검토자와 담당자에게만 전달',({a,b,c,id,task})=>{
  task('jobRecall');task('jobResend',{peers:c.user,worker:'라',due:'2027-03-25'})
  send(a,c,id)
  return job(c,id).worker==='라'&&refuses(b,()=>send(a,b,id))
 })

 await check(12,'필수 첨부를 검토자가 등록하지 않으면 승인 불가',({a,b,id})=>{
  send(a,b,id)
  return refuses(b,()=>run(b,id,'jobYes'))
 },{fileId:doc.id})
 await check(12,'승인 뒤 작성자 필수 원본 삭제 시 종결 차단, 복원 후 종결',({a,b,approve,task,current})=>{
  b.docs.push({...doc});approve();a.docs=[]
  if(!refuses(a,()=>task('jobClose')))return false
  a.docs.push({...doc});task('jobClose');return current().stage==='종결'
 },{fileId:doc.id})
 await check(12,'미해결 의견을 담당자 재배정 후에도 유지',({task,comment,current})=>{
  comment();task('jobAssign',{to:'마'})
  return current().issues.some(x=>x.by==='나'&&x.note==='전기 대비 근거 확인'&&!x.confirmed)
 },{worker:'라'})
 await check(12,'바뀐 답변에 이전 답변의 해결 회신을 잘못 병합하지 않음',({a,b,id,comment,task})=>{
  comment();task('jobAnswer',{issue:0,note:'검토 근거 A'});send(a,b,id)
  run(b,id,'jobResolve',{issue:0});task('jobAnswer',{issue:0,note:'검토 근거 B'})
  return refuses(a,()=>send(b,a,id))
 })
 await check(12,'묶음 회신 · 중복 승인 포함 병렬 검토자 두 명만 집계',({a,b,c,id,current})=>{
  for(const who of [b,c]){send(a,who,id);run(who,id,'jobYes')}
  const result=batch(a,[copy(b,id),copy(b,id),copy(c,id)])
  return result.join(',')==='갱신,중복,갱신'&&current().votes.length===2
 },{peers:'나,다'})

 await check(13,'회수 후 동일 문서 재요청 시 과거 회신 거부',({a,b,id,task})=>{
  send(a,b,id);run(b,id,'jobYes')
  task('jobRecall');task('jobResend',{peers:'나'})
  return refuses(a,()=>send(b,a,id))
 })
 await check(13,'같은 검토자가 동일 판본 재요청을 받아 최신 차수로 승인',({a,b,id,task,current})=>{
  send(a,b,id);task('jobRecall');task('jobResend',{peers:'나'})
  send(a,b,id);run(b,id,'jobYes');send(b,a,id);task('jobClose')
  return current().stage==='종결'&&current().rev===1&&job(b,id).token===current().token
 })
 await check(13,'검토 중 요청을 회수 없이 재발신하지 못함',({a,task})=>refuses(a,()=>task('jobResend',{peers:'나'})))
 await check(13,'의견 미해소 상태에서 문서 정정 후 이전 지적을 보존',({a,b,id,comment,task,buy,current})=>{
  comment();task('jobRecall');task('jobRevise',{pick:buy(2)})
  send(a,b,id)
  return current().issues.length===1&&current().issues[0].subject==='수량'&&refuses(b,()=>run(b,id,'jobYes'))
 })
 await check(13,'미발신 연결 대장이 있으면 구매 종결 후에도 전체 완료 보류',({a,current,finish,ledger})=>{
  finish();ledger('L',1);return !complete(a,current())
 })
 await check(13,'동일 코드 대장의 새 미발신 판본이 생기면 전체 완료 해제',({a,current,finish,ledger,submit})=>{
  finish();finish(submit(ledger('L',1)))
  if(!complete(a,current()))return false
  ledger('L',2);return !complete(a,current())
 })
 await check(13,'동일 대장 최신판 재종결로 이전 판본의 미처리 중복 제거',({a,current,finish,ledger,submit})=>{
  finish();const key=submit(ledger('L',1));finish(key)
  run(a,key,'jobRevise',{pick:ledger('L',2)});finish(key)
  return complete(a,current())&&job(a,key).rev===2
 })
 await check(13,'구매 문구만 변경해도 기존 연결 미발신 대장은 처리 대상 유지',({a,current,finish,task,buy,ledger})=>{
  finish();ledger('L',1);task('jobRevise',{pick:buy(2)});finish()
  return !complete(a,current())
 })
 await check(13,'같은 기준의 구 구매본을 참조한 수정 대장을 최신 구매본에 연결',({a,current,finish,task,buy,ledger,submit})=>{
  finish();const key=submit(ledger('L',1));finish(key)
  task('jobRevise',{pick:buy(2)});finish()
  run(a,key,'jobRevise',{pick:ledger('L',2,a.buy[0])});finish(key)
  return job(a,key).parentInfo.key===current().key&&basis(a,job(a,key))==='일치'&&complete(a,current())
 })
 await check(13,'구매 수량 변경 시 구판 참조 수정 대장을 최신판으로 오인하지 않음',({a,finish,task,buy,ledger,submit})=>{
  finish();const key=submit(ledger('L',1));finish(key)
  task('jobRevise',{pick:buy(2,101)});finish()
  const pick=ledger('L',2,a.buy[0])
  return refuses(a,()=>run(a,key,'jobRevise',{pick}))
 })
}
