import {withProof} from './work150.js'
import {obligations,absent,disposition,superseded,evidenceList} from './review150.js'
import {passwordBox,secret,waiting} from './precision.js'
import {sealedRecord,download,e,hwpx,buyZip} from './files.js'
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const log=(j,s,action,note)=>j.events.push({iso:stamp(),requestNo:j.requestNo||1,by:s.user,at:new Date().toLocaleString('ko-KR'),action,note,rev:j.rev})
const uid=()=>crypto.randomUUID()
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const get=(s,k)=>s.jobs.find(j=>j.id===k)
const sourceList=s=>[...(s.forecasts||[]).filter(x=>x.independent&&waiting(x)).map(x=>({kind:'전망',key:x.id,title:x.period+' '+x.product+' V'+x.rev,data:structuredClone(x)})),...s.reports.map(x=>({kind:'보고서',key:x.id,title:x.title,data:x})),...s.buy.map(x=>({kind:'구매',key:x.id,title:x.body,data:x})),...s.ledger4.map(x=>({kind:'대장',key:x.key+' V'+x.rev,title:x.key+' · 계획 '+x.plan,data:x})),...s.people.map(x=>({kind:'면담',key:x.id,title:x.name+' · '+x.org,data:x})),...s.scan5.map(x=>({kind:'판독',key:'SCAN-'+x.rev,title:x.file,data:x}))].reverse()
const uniq=x=>[...new Set((Array.isArray(x)?x:String(x||'').split(',')).map(t=>t.trim()).filter(Boolean))]
const stamp=()=>new Date().toISOString()
const cat=x=>x.category||(x.title?.includes('후행주기')?'admin':'market')
export function basis(s,j){
 if(!j.parent)return '독립'
 const p=get(s,j.parent)
 return !p||p.owner!==j.owner||p.kind!=='구매'?'미수신':p.target===j.parentBasis?'일치':'변경'
}
export const impact=s=>s.jobs.filter(j=>basis(s,j)==='변경')
const missing=j=>(j.issues||[]).filter(t=>!t.confirmed)
const children=(s,j)=>s.jobs.filter(x=>x.parent===j.id&&x.owner===j.owner)
const current=(s,j)=>['일치','독립'].includes(basis(s,j))&&(!j.parent||get(s,j.parent)?.stage==='종결')
const approved=j=>j.reviewers.every(n=>j.votes.some(v=>v.by===n&&v.ok))&&!missing(j).length&&(!j.worker||j.processing==='결과 제출')
const matching=(job,key)=>job.key===key||job.history.some(h=>h.key===key&&(h.target?h.target===job.target:same(h.data?.table?.slice(0,4),job.data.table.slice(0,4))))
export function outstanding(s,j){
 if(j.kind!=='구매')return []
 const linked=(s.ledger4||[]).filter(x=>x.link&&matching(j,x.link))
 const latest=new Map(linked.map(x=>[x.code+'|'+x.period,x]))
 return [...latest.values()].filter(x=>!children(s,j).some(c=>c.key===x.key+' V'+x.rev))
}
export function proofGaps(s,j){
 const d=j.data||{},source=j.kind==='구매'&&s.reports?.find(x=>x.id===d.source)
 const missing=obligations(j)
 if(superseded(s,j))missing.push("후속 판본 있음 · 정정 필요")
 const sourceId=j.kind==='구매'&&d.source&&d.source!=='직접 작성'
 if(sourceId&&!source)missing.push('구매 근거 보고서 누락')
 if(source&&s.jobs.some(y=>y.owner===j.owner&&y.kind==='보고서'&&(y.key===source.id?y.stage!=='종결':y.history.some(h=>h.key===source.id))))missing.push('근거 보고서 검토 중 또는 구판')
 for(const v of [...d.forecastRefs||[],...source?.forecastRefs||[]]){
  const current=s.forecasts?.findLast(f=>f.period===v.period&&f.product===v.product)
  if(!current||current.rev!==v.rev||waiting(current))missing.push('전망 판본 재검토 · '+v.product)
 }
 const refs=[...d.refs||[],...d.forecastRefs||[],...source?.refs||[],...source?.forecastRefs||[],...j.mustAttach?[j.mustAttach]:[]]
 for(const t of refs){
 const doc=s.docs?.find(x=>x.id===t.id)
 if(!doc||t.quote&&!(t.start==null?doc.lines[t.unit-1]?.includes(t.quote):doc.lines[t.unit-1]?.slice(t.start,t.end)===t.quote))missing.push('원문 재확인 · '+t.name)
 }
 if(d.tasks?.some(t=>!t.who||!t.due||!t.note||t.stage!=='확인 완료'))missing.push('행정 미결 또는 담당·기한 누락')
 return [...new Set(missing)]
}
export function complete(s,j){
 if(j.owner!==s.user||j.stage!=='종결'||!current(s,j)||!approved(j)||proofGaps(s,j).length||outstanding(s,j).length)return false
 const list=children(s,j)
 return (j.requiredCodes||[]).every(code=>list.some(c=>c.data.code.toUpperCase()===code))&&list.length>=(j.expected||0)&&list.every(x=>x.stage==='종결'&&current(s,x)&&approved(x)&&!proofGaps(s,x).length)
}
function compatible(j,x,parent){
 check(j.kind===x.kind,'다른 업무 유형입니다.')
 const a=j.data,b=x.data
 if(j.kind==='보고서'&&cat(a)==='cycle')check(b.rev>a.rev,'최신 검토본으로 정정하세요.')
 if(j.kind==='보고서')check(cat(a)===cat(b)&&(cat(a)==='cycle'||(a.period||'')===(b.period||'')||(!a.series&&b.series===j.key)),'보고서 분류 또는 기간 불일치')
 if(a.series||b.series)check(a.series===b.series||(!a.series&&b.series===j.key),'최초 업무번호가 다릅니다.')
 if(j.kind==='대장')check(a.code===b.code&&(j.parent||'')===(parent?.id||''),'대장 번호 또는 구매 계보 불일치')
 if(j.kind==='전망')check(a.period===b.period&&a.product===b.product&&b.rev>a.rev,'같은 분기와 품목의 최신 판본을 지정하세요.')
 if(j.kind==='면담')check((a.contactId||a.name)===(b.contactId||b.name),'다른 인물입니다.')
 if(j.kind==='판독')check((a.target||a.file)===(b.target||b.file),'판독 대상이 다릅니다.')
}
function renew(j,sameDoc=false){
 j.history.push(structuredClone({target:j.target,requestNo:j.requestNo||1,reviewers:j.reviewers,rev:j.rev,key:j.key,data:j.data,stage:j.stage,token:j.token,issues:j.issues||[],votes:j.votes,worker:j.worker,processing:j.processing}))
 if(!sameDoc)j.rev++
 j.requestNo=(j.requestNo||1)+1
 j.acks=[];j.token=uid();j.votes=[]
 j.issues=missing(j).map(i=>({...i,answerId:undefined,answer:undefined,priorAnswer:i.answer||i.priorAnswer,carried:true}));j.stage='검토 요청';j.processing='수신 대기';j.seq=1;j.receipts=[];delete j.reply;delete j.result
}
function respond(j,op,by,note,args){
 const reviewer=j.reviewers.includes(by),worker=by===j.worker
 check(worker||reviewer,'지정 대상자가 아닙니다.')
 check(['검토 요청','반려'].includes(j.stage),'현재 회신할 수 없는 판본입니다.')
 j.issues??=[]
 if(op==='jobComment'){
  check(args.subject?.trim()&&j.stage==='검토 요청','의견 대상을 선택하세요.')
  j.issues.push({by,subject:args.subject,note,rev:j.rev})
  j.votes=j.votes.filter(x=>x.by!==by)
  log(j,{user:by},'의견 · '+args.subject,note)
 }else if(op==='jobResolve'){
  const t=j.issues[args.issue]
  check(t&&(t.authority||t.by)===by&&t.answer&&t.answerId&&args.answerId===t.answerId&&!t.confirmed,'작성자 답변을 등록한 의견만 확인할 수 있습니다.')
  t.confirmed=note;log(j,{user:by},'해결 확인 · '+t.subject,note)
 }else if(op==='jobYes'||op==='jobNo'){
  check(reviewer&&!j.votes.some(v=>v.by===by),'중복·미지정 회신')
  if(j.order==='순차')check(j.reviewers.find(n=>!j.votes.some(v=>v.by===n&&v.ok))===by,'앞선 검토를 완료하세요.')
  if(op==='jobYes')check(!missing(j).length,'미해결 의견을 먼저 확인하세요.')
  const ok=op==='jobYes'
  j.votes.push({by,ok,note});if(!ok)j.stage='반려'
  log(j,{user:by},ok?'승인':'반려',note)
 }else{
  const steps={jobReceive:['수신 대기','인수 완료'],jobBegin:['인수 완료','처리 중'],jobFinish:['처리 중','결과 제출']}
  const pair=steps[op]
  check(worker&&j.stage==='검토 요청'&&pair&&(j.processing||'수신 대기')===pair[0],'처리 역할과 순서를 확인하세요.')
  if(op==='jobFinish'){check(!missing(j).length,'미해결 의견 확인 필요');j.result=note}
  j.processing=pair[1];log(j,{user:by},pair[1],note)
 }
}
export function act(s,op,key='',args={}){
 const {user}=s,note=args.note?.trim()
 check((note||op==='jobRetry')&&user,'처리 사유가 필요합니다.')
 let j=get(s,key)
 if(op==='jobStart'||op==='jobRevise'){
  const x=sourceList(s).find(t=>t.key===args.pick)
  check(x,'저장한 판본을 선택하세요.')
  if(x.kind==='전망')check(s.forecasts.findLast(t=>t.product===x.data.product&&t.period===x.data.period)?.id===x.key,'최신 전망만 검토 가능합니다.')
  const link=x.kind==='대장'&&x.data.link
  const p=link?s.jobs.find(t=>t.owner===user&&t.kind==='구매'&&matching(t,link)&&t.stage==='종결'&&!proofGaps(s,t).length):null
  if(link)check(p&&+p.data.volume===+x.data.plan&&(!p.data.unit||p.data.unit===x.data.unit),'유효하게 종결된 동일 구매본을 연결하세요.')
  check(!s.jobs.some(t=>t.owner===user&&t.kind===x.kind&&(x.key===t.key||t.history.some(h=>h.key===x.key))),'이미 사용했거나 대체된 판본입니다.')
  if(op==='jobStart'){
   const names=uniq(args.peers),cc=uniq(args.cc),worker=args.worker?.trim()||''
   const roles=[...names,...cc,user,...worker?[worker]:[]]
   check(names.length&&names.length<=12&&roles.length===new Set(roles).size,'검토자는 필수이며 각 역할은 겹치지 않아야 합니다.')
   const requiredCodes=uniq(args.codes||'').map(k=>k.toUpperCase())
   const expected=Math.max(Number(args.expected||0),requiredCodes.length)
   check(Number.isInteger(expected)&&expected>=0&&expected<=100,'연결 예정 수량 오류')
   check(!args.due||(/^\d{4}-\d\d-\d\d$/.test(args.due)&&Number.isFinite(Date.parse(args.due))&&new Date(args.due).toISOString().startsWith(args.due)),'기한 오류')
   if(x.kind==='대장')check(!s.jobs.some(t=>t.owner===user&&t.kind===x.kind&&t.data.code===x.data.code&&t.parent===(p?.id||'')&&(p||t.data.period===x.data.period)),'기존 대장 정정으로 연결하세요.')
   j={id:uid(),requestNo:1,owner:user,requiredCodes:x.kind==='구매'?requiredCodes:[],reviewers:names,cc,worker,due:args.due||'',expected:x.kind==='구매'?expected:0,order:args.order==='순차'?'순차':'병렬',rev:1,token:uid(),events:[],history:[],stage:'검토 요청',votes:[],issues:[],seq:1,processing:'수신 대기',receipts:[]}
   s.jobs.push(j)
  }else{
   check(j&&j.owner===user&&(['반려','회수','종결'].includes(j.stage)||basis(s,j)==='변경'),'회수 후 정정하세요.')
   compatible(j,x,p)
   renew(j)
  }
  const attachment=s.docs?.find(d=>d.id===args.fileId)
  if(attachment)j.mustAttach={name:attachment.name,id:attachment.id}
  if(x.kind==='구매'&&(!j.target||!same(j.data.table.slice(0,4),x.data.table.slice(0,4))))j.target=uid()
  if(x.kind==='구매'){
   const source=s.reports.find(t=>t.id===x.data.source)
   j.dependencies=[...source?.refs||[],...source?.forecastRefs||[]]
  }
  if(x.data.category==='cycle')x.data=structuredClone(x.data)
  Object.assign(j,x,{parent:p?.id||'',parentBasis:p?.target||'',parentInfo:p?{id:p.id,key:p.key,rev:p.rev,volume:p.data.volume,unit:p.data.unit,delivery:p.data.delivery}:null})
  log(j,s,j.rev===1?'인계':'정정·재개',note)
 }else{
  check(j,'업무를 찾을 수 없습니다.')
  if(user!==j.owner){
   if(op==='jobRetry'){
    check(j.unsent&&j.stage==='검토 요청','다시 전달할 회신이 없습니다.')
    return act(s,j.unsent.op,key,j.unsent)
   }
   if(op==='jobYes'||op==='jobFinish'){
    check(!superseded(s,j),'수신 기준 후속 판본을 확인하세요.')
    check(!absent(s,j).length,'근거 원문 미수신 또는 위치 불일치 · '+absent(s,j).map(t=>t.name).join(', '))
    check(!obligations(j).length,'미결 확인 항목이 있습니다.')
   }
   if(op==='jobYes'||op==='jobFinish')check(!j.mustAttach||s.docs.some(d=>d.id===j.mustAttach.id),'요청한 첨부 원본을 먼저 자료함에 등록하세요.')
   check(j.stage==='검토 요청','회신 후 갱신본을 받으세요.')
   check(basis(s,j)!=='변경','변경된 상위 판본을 확인하세요.')
   const action={by:user,op,note,reviewed:j.data.category==='cycle'&&j.data.review?JSON.stringify(j.data.review):undefined,subject:args.subject,issue:args.issue,answerId:args.answerId||j.issues?.[args.issue]?.answerId,nonce:uid()}
   respond(j,op,user,note,action)
   delete j.unsent;j.reply=action;j.stage='회신 준비'
  }else{
   if(op==='jobDisposition'){
    disposition(j,args.issue,note)
    const source=s.reports.find(t=>t.id===j.key)
    if(source?.review)source.review.answers=structuredClone(j.data.review.answers)
    log(j,s,'행정 검토 근거 · '+j.data.review.pending[args.issue],note)
   }else if(op==='jobResend'){
    check(j.stage==='회수','회수한 업무만 재발신 가능합니다.')
    const names=uniq(args.peers||j.reviewers),worker=args.worker||j.worker||'',due=args.due||j.due||''
    const roles=[...names,...j.cc||[],user,...worker?[worker]:[]]
    check(names.length&&names.length<=12&&new Set(roles).size===roles.length,'검토자 및 담당자 중복')
    check(!due||(/^\d{4}-\d\d-\d\d$/.test(due)&&Number.isFinite(Date.parse(due))&&new Date(due).toISOString().slice(0,10)===due),'기한을 확인하세요.')
    check(missing(j).every(i=>names.includes(i.authority||i.by)||(i.authority||i.by)===worker),'미해결 의견의 확인자를 유지하세요.')
    renew(j,true);Object.assign(j,{reviewers:names,worker,due});log(j,s,'동일 문서 재발신',note)
   }else if(op==='jobClose'){
    check(!proofGaps(s,j).length,proofGaps(s,j).join(' / '))
    check(j.stage==='검토 요청'&&current(s,j)&&approved(j),'필수 검토·의견·결과 제출·상위 기준을 확인하세요.')
    if(j.kind==='전망'){
     const f=s.forecasts.findLast(x=>x.period===j.data.period&&x.product===j.data.product)
     check(f?.id===j.key&&f.author===s.user&&j.reviewers.every(x=>x!==f.author)&&j.reviewers.length,'최신 전망과 독립 검토자를 확인하세요.')
     f.checkedBy=j.reviewers[0];f.review='독립 확인';f.checkedAt=stamp()
    }
    j.stage='종결';log(j,s,j.rev>1?'재종결':'종결',note)
   }else if(op==='jobAnswer'){
    const t=j.issues?.[args.issue]
    check(t&&!t.confirmed&&j.stage==='검토 요청','답변할 의견을 확인하세요.')
    t.answer=note;t.answerId=uid();log(j,s,'답변 · '+t.subject,note)
   }else if(op==='jobAssign'){
    const to=args.to?.trim()
    check(to&&![user,j.worker,...j.reviewers,...j.cc||[]].includes(to)&&j.stage==='검토 요청','담당자와 처리 단계를 확인하세요.')
    const prior=j.worker;renew(j);for(const issue of j.issues)if((issue.authority||issue.by)===prior)issue.authority=to;j.worker=to;log(j,s,'재배정 · '+to,note)
   }else if(op==='jobRecall'){
    check(j.stage==='검토 요청','진행 중인 요청만 회수할 수 있습니다.')
    j.stage='회수';log(j,s,'회수',note)
   }else throw Error('역할에 맞지 않는 처리입니다.')
   j.seq=(j.seq||1)+1
  }
 }
 return j
}
export function packet(s,key){
 const j=get(s,key)
 check(j,'업무 없음')
 if(s.user===j.owner)return structuredClone(j)
 check(j.reply,'회신할 의견 또는 결과를 먼저 기록하세요.')
 return {id:j.id,token:j.token,rev:j.rev,owner:j.owner,reply:structuredClone(j.reply)}
}
export function merge(s,x){
 check(x&&typeof x.id==='string'&&typeof x.token==='string'&&Number.isSafeInteger(x.rev)&&x.rev>0,'업무 형식 오류')
 const old=get(s,x.id)
 if(x.vote||x.reply){
  check(old&&old.owner===s.user&&x.owner===s.user&&x.rev===old.rev&&x.token===old.token,'구판·다른 업무·수신자 불일치')
  const a=x.reply||{by:x.vote.by,note:x.vote.note,op:x.vote.ok?'jobYes':'jobNo'}
  check(!x.vote||typeof x.vote.ok==='boolean','판정 형식 오류')
  check(typeof a.note==='string'&&a.note.trim()&&(!x.reply||a.nonce&&!old.receipts?.includes(a.nonce)),'회신 중복 또는 의견 누락')
  if(old.data.category==='cycle'&&old.data.review&&['jobYes','jobFinish'].includes(a.op))check(a.reviewed===JSON.stringify(old.data.review)&&!obligations(old).length,'검토 기준 변경 · 갱신된 요청을 다시 받으세요.')
  if(a.op==='receipt'){
   check(old.stage==='검토 요청'&&[...old.reviewers,...old.cc||[],old.worker].filter(Boolean).includes(a.by)&&!old.acks?.includes(a.by),'대상자 또는 수신증 중복')
   ;(old.acks??=[]).push(a.by);log(old,{user:a.by},'수신 확인',a.note)
  }else respond(old,a.op,a.by,a.note,a)
  if(a.nonce)(old.receipts??=[]).push(a.nonce)
  old.seq=(old.seq||1)+1;return old
 }
 check(x.owner!==s.user&&Array.isArray(x.reviewers)&&[...x.reviewers,x.worker,...x.cc||[]].includes(s.user)&&Array.isArray(x.history)&&Array.isArray(x.events)&&x.events.length&&x.data&&Array.isArray(x.votes)&&['검토 요청','회수','반려','종결'].includes(x.stage),'수신자 또는 요청 형식 불일치')
 if(old){
  const equivalent=same(old.data,x.data)||old.data.review&&x.data.review&&same({...old.data,review:{...old.data.review,answers:x.data.review.answers}},x.data)
  const reissued=(x.requestNo||1)>(old.requestNo||1)&&x.history.some(h=>h.rev===old.rev&&h.token===old.token)&&x.rev===old.rev&&same(old.data,x.data)
  const updated=x.rev===old.rev&&x.token===old.token&&equivalent&&old.stage!=='종결'&&((x.seq||0)>(old.seq||0)||!x.seq&&x.stage==='종결')
  check(old.owner===x.owner&&old.kind===x.kind&&(reissued||same(old.reviewers,x.reviewers)&&updated||x.rev>old.rev&&x.history.some(r=>r.rev===old.rev&&r.token===old.token&&same(r.reviewers||x.reviewers,old.reviewers))),'중복·구판 또는 변경 충돌')
  const previous=old.reply||old.unsent
  if(previous&&!updated&&!x.receipts?.includes(previous.nonce))x.archivedReply=previous
  if(updated&&previous&&!x.receipts?.includes(previous.nonce)&&x.stage==='검토 요청'){
   x.unsent=previous
  }
  s.jobs[s.jobs.indexOf(old)]=x
 }else s.jobs.push(x)
 return x
}
export function create(ctx,op,key){
 const value=id=>document.getElementById(id)?.value||''
 const j=get(ctx.s,key)
 const args={fileId:value('mustAttach'),pick:value('pick'),note:value('note'),peers:value('peers'),cc:value('cc'),worker:value('worker'),order:value('order'),due:value('due'),codes:value('codes'),expected:value('expected'),subject:value('subject'+key),issue:Number(value((op==='jobDisposition'?'dispo':'issue')+key)),to:value('to'+key)}
 act(ctx.s,op,key,args);ctx.save();ctx.render()
}
export function send(s,key,locked=false){
 const j=get(s,key),msg=packet(s,key)
 if(!confirm('지정한 동료에게만 전달하세요. 문서와 검토 기록이 포함되며 평문은 원본 별도, 암호 요청은 근거 포함입니다.'))return
 if(locked&&s.user===j.owner&&evidenceList(j).length){
  if(!confirm('원문 전체를 포함한 암호 인계 파일입니다. 수신 권한과 저장 경로를 확인했습니까?'))return
  return download('근거포함-'+key.slice(0,8)+'.foenc',office('protect',{password:secret(),text:office('package',withProof(s,msg))}))
 }
 if(locked)return download('인계-'+key.slice(0,8)+'.foenc',office('protect',{password:secret(),text:office('package',msg)}))
 download((j.owner===s.user?'업무-':'회신-')+key.slice(0,8)+'-V'+j.rev+'-R'+(j.requestNo||1)+'.ai4pm',office('package',msg))
}
export function rows(data){
 if(!data)return {}
 if(data.table)return Object.fromEntries(data.table)
 const names={product:'품목',value:'전망',why:'판단 근거',decision:'판단',refName:'자료',title:'제목',period:'기준 분기',lines:'문단',plan:'계획',actual:'실적',note:'사유',need:'소요',opening:'기초',who:'담당자',origin:'출처',claimed:'청구',expected:'대조액',name:'성명',org:'기관',memo:'기록',met:'면담일',due:'기한',code:'대장',file:'문서',row:'판독',changes:'수정',unit:'단위',id:'업무번호'}
 const obj={}
 for(const [k,v] of Object.entries(data)){
  if(!names[k])continue
  if(Array.isArray(v))v.forEach((x,i)=>obj[names[k]+' '+(i+1)]=String(x))
  else obj[names[k]]=String(v??'')
 }
 return obj
}
export function comparison(j){
 const old=rows(j.history.at(-1)?.data),next=rows(j.data)
 return [...new Set([...Object.keys(old),...Object.keys(next)])].map(k=>[k,old[k]??'—',next[k]??'—',!(k in old)?'신규':!(k in next)?'삭제':old[k]===next[k]?'동일':'변경'])
}
export function buckets(s){
 const a=s.jobs.filter(x=>x.stage!=='종결'),today=new Date(Date.now()+32400000).toISOString().slice(0,10)
 return {'검토 요청':a.filter(x=>x.reviewers.includes(s.user)&&x.stage==='검토 요청'),'회신 대기':a.filter(x=>x.owner===s.user&&x.stage==='검토 요청'&&!approved(x)),'반려·회수':a.filter(x=>['반려','회수'].includes(x.stage)),'기한 경과':a.filter(x=>x.due&&x.due<today),'상위 미수신':s.jobs.filter(x=>basis(s,x)==='미수신'),'변경 영향':impact(s),'의견 미해결':a.filter(x=>missing(x).length),'인수·처리':a.filter(x=>x.worker===s.user),'결과 확인':a.filter(x=>x.owner===s.user&&x.stage==='검토 요청'&&approved(x)),'전체 완료':s.jobs.filter(x=>x.kind==='구매'&&complete(s,x))}
}
export const personal=(s)=>Object.entries(buckets(s)).map(([name,list])=>'<button data-filter="'+name+'">'+name+' '+list.length+'</button>').join('')
export function inbox(root,ctx){
 const {s,card,actions,btn,table}=ctx,items=sourceList(s)
 const jobs=[...s.jobs].reverse(),options=a=>a.map(x=>'<option>'+e(x)+'</option>').join('')
 root.innerHTML='<h1>업무 인계 · 공동 검토</h1>'+card('내 PC 기준',actions('<button data-filter="">전체</button>'+personal(s))+'<p>요청 → 의견·인수 회신 → 작성자 병합 → 갱신본 재전달 → 승인 및 결과 제출 → 종결. 각 단계에서 파일을 전달해야 다른 PC에 반영됩니다.</p>'+passwordBox+actions(btn('import','업무·회신 가져오기','',true)+btn('safeImport','암호 파일 가져오기')))+
 card('발신 및 정정','<label>전달할 판본<select id="pick">'+items.map(x=>'<option value="'+e(x.key)+'" '+(s.draft.pick===x.key?'selected':'')+'>'+e([x.kind,x.key,x.title].join(' · '))+'</option>').join('')+'</select></label>'+
 '<div class="upGrid"><label>필수 검토자 · 쉼표 구분<input id="peers"></label><label>검토 순서<select id="order"><option>병렬</option><option>순차</option></select></label><label>처리 담당자 · 선택<input id="worker"></label><label>참조자 · 쉼표 구분<input id="cc"></label><label>회신 기한<input type="date" id="due"></label><label>필수 대장 번호 (쉼표 구분)<input id="codes"></label><label>구매에 연결할 필수 대장 수<input id="expected" min="0" type="number" value="0"></label></div><label>인계·검토 사유 / 답변 / 처리 결과<input id="note" maxlength="500"></label>'+btn('jobStart','새 요청 저장')+'<small> 정정은 새 판본과 사유를 입력한 뒤 아래 기존 업무에서 진행하세요.</small>')+
 jobs.map((j,i)=>{
 const owner=j.owner===s.user,reviewer=j.reviewers.includes(s.user),worker=s.user===j.worker,open=j.stage==='검토 요청',change=basis(s,j),list=children(s,j),issue=j.issues||[],needs=missing(j),fields=comparison(j)
 const actBtn=(op,t)=>btn('job'+op,t,j.id)
 let controls=''
 if(j.data.category==='cycle'&&j.data.review){
  const r=j.data.review
  controls+='<details open><summary>행정 확인 · '+obligations(j).length+'건 남음</summary>'+r.pending.map(k=>'<p>'+e(k+' — '+(r.answers[k]||'미결'))+'</p>').join('')
  if(open&&owner&&!j.votes.length&&r.pending.length)controls+='<label>처리 대상 · 상단 사유란에 확인 근거 입력<select id="dispo'+e(j.id)+'">'+r.pending.map((k,i)=>'<option value="'+i+'">'+e(k)+'</option>').join('')+'</select></label>'+actBtn('Disposition','근거 기록 후 최신본 전달')
  controls+='</details>'
 }
 if(evidenceList(j).length)controls+='<p>근거 '+evidenceList(j).length+'건 · 미수신 '+absent(s,j).length+'건 '+e(absent(s,j).map(t=>t.name).join(', '))+'</p>'
 if(superseded(s,j))controls+='<p class="upPreview">후속 판본 등록됨 · 정정 후 재검토하세요.</p>'
 if(owner){
  if(open)controls+=actBtn('Close','검토 확인 후 종결')+actBtn('Recall','요청 회수')+'<label>새 담당자<input id="to'+e(j.id)+'"></label>'+actBtn('Assign','재배정·새 판본')
  if(j.stage==='회수')controls+=actBtn('Resend','동일 문서 재발신 · 위 검토자·기한 적용')
  if(!open||change==='변경')controls+=actBtn('Revise','선택한 새 판본으로 정정·재개')
 }else if(open&&(reviewer||worker)){
  if(worker){
   const steps={'수신 대기':['Receive','인수 확인'],'인수 완료':['Begin','처리 시작'],'처리 중':['Finish','결과 제출']}
   if(steps[j.processing])controls+=actBtn(...steps[j.processing])
  }
  if(j.unsent)controls+=actBtn('Retry','보존된 회신 다시 적용')
  if(reviewer&&!j.votes.some(x=>x.by===s.user))controls+=actBtn('Yes','승인')+actBtn('No','반려')
  controls+='<label>의견 항목<select id="subject'+e(j.id)+'">'+options(fields.map(t=>t[0]))+'</select></label>'+actBtn('Comment','필수 의견 등록')
 }
 if(open&&needs.length&&(owner||worker||reviewer))controls+='<label>미해결 의견<select id="issue'+e(j.id)+'">'+issue.map((x,i)=>x.confirmed?'':'<option value="'+i+'">'+e(x.by+' · '+x.subject)+'</option>').join('')+'</select></label>'+actBtn(owner?'Answer':'Resolve',owner?'답변 등록':'해결 확인')
 if(!owner&&open)controls+=btn('ack','수신증 저장',j.id)
 if(owner&&complete(s,j))controls+=btn('seal','종결 증빙 ZIP',j.id)
 const task=card(j.kind+' · '+j.title+' · V'+j.rev+' / 요청 '+(j.requestNo||1),'<b>'+e(j.stage)+'</b>　'+e(j.owner)+' → '+e(j.order||'병렬')+' · '+j.reviewers.map(n=>e(n)+' ('+(j.votes.some(v=>v.by===n&&v.ok)?'승인':j.votes.some(v=>v.by===n)?'반려':'대기')+')').join(', ')+
 '<p>'+e(j.id)+' · '+e(j.key)+' / 기한 '+e(j.due||'미지정')+' · 담당 '+e(j.worker||'직접 처리')+' '+e(j.worker?j.processing:'')+' · 참조 '+e(j.cc?.join(', '))+'</p>'+
 '<p>최신 요청 수신 · '+e([...j.reviewers,...j.cc||[],j.worker].filter(Boolean).map(n=>n+' '+(j.acks?.includes(n)||j.votes.some(v=>v.by===n)?'확인':'미확인')).join(' / '))+'</p>'+
 (j.parent?'<p class="upPreview">상위 '+e(j.parentInfo?.key||j.parent)+' · '+e(j.parentInfo?.volume||'')+'　'+(change==='미수신'?'관련 구매본 미수신 · 포함된 기준만 확인':change==='변경'?'재검토 필요 · 새 대장으로 정정하세요.':'수신 기준 일치')+'</p>':'')+
 (owner&&j.kind==='구매'?'<p class="upPreview">'+e((j.requiredCodes||[]).map(k=>k+' '+ledgerStatus(s,j,k)).join(' / '))+' 연결 대장 '+list.length+'건 · 필수 '+(j.expected||0)+'건 · 미해소 '+(list.filter(x=>!complete(s,x)).length+Math.max(outstanding(s,j).length,(j.expected||0)-list.length))+'건 · '+(complete(s,j)?'수신 기준 전체 완료':'완료 대기')+'</p>':'')+
 '<details><summary>검토 대상 · 변경 전후 비교</summary>'+table(['항목','이전','현재','판정'],fields)+j.history.map(h=>'<details><summary>V'+h.rev+' · '+e(h.key)+'</summary>'+table(['항목','기록'],Object.entries(rows(h.data)))+'</details>').join('')+'</details>'+
 issue.map(t=>'<p class="upPreview">'+e([t.carried?'이관':'등록',t.subject,t.by,t.authority||'',t.note,t.answer||'답변 대기',t.confirmed||'미해결'].join(' · '))+'</p>').join('')+
 j.events.map(x=>'<p>'+e([x.at,x.by,'V'+x.rev,x.action,x.note].join(' · '))+'</p>').join('')+
 actions((owner||j.reply?btn('safeSend',owner&&evidenceList(j).length?'근거 포함 암호 파일 저장':'암호 파일 저장',j.id)+btn('send',owner?'업무 파일 저장':'회신 파일 저장',j.id):'')+controls+btn('viewDoc','문서 저장',j.id)))
 return '<div data-case="'+i+'">'+task+'</div>'
 }).join('')
 const filter=name=>{const subset=buckets(s)[name];root.querySelectorAll('[data-case]').forEach(el=>el.hidden=!!subset&&!subset.includes(jobs[el.dataset.case]));root.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('primary',b.dataset.filter===name))}
 filter(sessionStorage.getItem('inboxFilter')||'');sessionStorage.removeItem('inboxFilter')
 root.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>filter(b.dataset.filter))
 root.onclick=async ev=>{const b=ev.target.closest('[data-op=viewDoc],[data-op=ack],[data-op=seal]');if(!b)return
 const x=get(s,b.dataset.id)
 if(b.dataset.op==='ack')return download('수신증.ai4pm',office('package',receipt(s,x)))
 if(b.dataset.op==='seal'){
  if(complete(s,x)&&confirm('근거 원본과 이력이 포함된 평문 ZIP입니다. 승인된 저장소에 저장할까요?'))download('종결-'+x.id.slice(0,8)+'.zip',await sealedRecord(s,x,children(s,x),Object.entries(rows(x.data)).map(t=>t.join(' · '))))
  return
 }
 const j=get(s,b.dataset.id)
 if(j.kind==='구매')download(j.key+'.zip',await buyZip(j.data))
 else download(j.key+'.hwpx',await hwpx(j.title,j.data.lines||Object.entries(rows(j.data)).map(x=>x.join(' · '))))}
}

export function batch(s,packets){
 const status=packets.map(()=>null)
 let queue=packets.map((x,i)=>({x,i}))
 for(let pass=0;pass<=packets.length&&queue.length;pass++){
 const left=[]
 for(const {x,i} of queue){
 const old=get(s,x?.id)
 if(!x||!x.token||!x.id){status[i]='보류';continue}
 if(!old&&(x.vote||x.reply)){left.push({x,i});continue}
 if(old&&(x.reply&&old.receipts?.includes(x.reply.nonce)||!x.reply&&!x.vote&&old.token===x.token&&old.seq===x.seq&&same(old.data,x.data)&&same(old.events,x.events))){status[i]='중복';continue}
 const next={...s,jobs:structuredClone(s.jobs)}
 try{merge(next,structuredClone(x));s.jobs=next.jobs;status[i]=old?'갱신':'신규'}
 catch(err){if(old&&x.token===old.token&&x.reply)left.push({x,i});else status[i]=old?'충돌':'보류'}
 }
 if(left.length===queue.length){for(const {x,i} of left)status[i]=get(s,x.id)?'충돌':'보류';break}
 queue=left
 }
 return status
}

export function ledgerStatus(s,j,code){
 const x=children(s,j).find(t=>t.data.code.toUpperCase()===code)
 if(!x)return s.ledger4.some(r=>r.code.toUpperCase()===code&&r.link&&matching(j,r.link))?'미인계':'미등록'
 if(!current(s,x))return '상위 변경'
 if(outstanding(s,j).some(r=>r.code.toUpperCase()===code))return '신판 미인계'
 return complete(s,x)?'종결':approved(x)?'미종결':x.votes.length?'검토 중':x.receipts?.length||x.acks?.length?'미검토':'수신 미확인'
}

export function receipt(s,j){
 check(j.stage==='검토 요청'&&[...j.reviewers,...j.cc||[],j.worker].filter(Boolean).includes(s.user),'수신 대상자 확인')
 return {id:j.id,token:j.token,rev:j.rev,owner:j.owner,reply:{by:s.user,op:'receipt',note:'요청 '+(j.requestNo||1),nonce:uid()}}
}
