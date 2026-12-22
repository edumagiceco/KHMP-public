import {hash,e,extract} from './files.js'
import {evidenceList,obligations,superseded} from './review150.js'
export function validBackup(value){
 try{
  const x=JSON.parse(value)
  return x.app==='cycleplan'&&/^[a-f0-9-]{36}$/i.test(x.caseId)&&!!x.wb&&!!x.opts&&Array.isArray(x.log)&&Array.isArray(x.documents)&&!!x.orig?.b64
 }catch{return false}
}
export function saveDraft(s,value){
 if(!validBackup(value))throw Error('작업파일 형식 확인 필요')
 const x=JSON.parse(value)
 const row={key:x.caseId,name:x.source,at:x.saved,value}
 const drafts=[row,...(s.cycleDrafts||[]).filter(t=>t.key!==row.key)].slice(0,3)
 office('write',JSON.stringify({...s,cycleDrafts:drafts}));s.cycleDrafts=drafts
}
export async function register(s,x,lines){
 if(!x.originals?.length||!x.caseId)throw Error('원본 엑셀과 업무번호가 필요합니다.')
 const next={...s,docs:s.docs.slice(),reports:s.reports.slice()}
 const refs=[]
 const inputs=[...x.originals,{name:'주기계획-'+x.day+'.xlsx',bytes:x.bytes}]
 for(const [i,t] of inputs.entries()){
  const bytes=t.bytes||Uint8Array.from(atob(t.b64),c=>c.charCodeAt(0))
  if(bytes.length>33554432||!bytes.length)throw Error('원본은 각 32MB 이하로 등록하세요.')
  const id=await hash(bytes),name=t.name
  if(!next.docs.some(d=>d.id===id)){
   const f=new File([bytes],name)
   let doc
   if(i===inputs.length-1)doc=await extract(f)
   else{
    const raw=t.b64
    doc={name,id,raw,at:new Date().toLocaleDateString('ko-KR'),lines:['5조 보관 원본 · '+name+' · 자료함에서 원본 열기']}
   }
   office('ingest',{id,raw:doc.raw});delete doc.raw;next.docs.push(doc)
  }
  refs.push({id,name,role:i===0?'최초 원본':i===inputs.length-1?'연계 결과':'대조 자료'})
 }
 const series='5조-'+x.caseId,last=s.reports.findLast(r=>r.series===series)
 if(last&&JSON.stringify(last.lines.slice(0,lines.length))===JSON.stringify(lines)&&JSON.stringify(last.refs)===JSON.stringify(refs))throw Error('이미 등록된 판본입니다.')
 const rev=(last?.rev||0)+1
 const report={id:'R-'+crypto.randomUUID(),title:'5조 → 3조 주기계획 검토 V'+rev+' · '+x.day+' · 행정용'+(x.exceptions.length?' · 기술 재확인 '+x.exceptions.length+'건':''),series,rev,period:x.day,category:'cycle',refs,exceptions:x.exceptions,review:{pending:x.pending,answers:{},expected:x.rows,received:x.received,missing:x.missing,sourceCount:refs.length},lines:[...lines,'기록자　'+s.user,'근거 원본 목록',...refs.map(t=>t.role+' · '+t.name+' · '+t.id)]}
 next.reports.push(report)
 office('write',JSON.stringify(next));s.docs=next.docs;s.reports=next.reports
 return report
}
export function withProof(s,j){
 const refs=[...new Map(evidenceList(j).map(r=>[r.id,r])).values()]
 const bundle=refs.map(r=>{
  const d=s.docs.find(x=>x.id===r.id)
  if(!d)throw Error('근거 미등록 · '+r.name)
  return {...d,raw:office('original',r.id)}
 })
 return {...j,bundle}
}
export async function integrate(s,msg,merge){
 const copy={...s,jobs:structuredClone(s.jobs),docs:s.docs.slice()}
 const {bundle=[],...j}=msg
 const old=copy.jobs.find(t=>t.id===j.id)
 const same=old&&old.token===j.token&&old.rev===j.rev&&old.seq===j.seq&&old.owner===j.owner&&old.kind===j.kind&&old.key===j.key&&JSON.stringify(old.data)===JSON.stringify(j.data)
 const supplement=same&&bundle.some(d=>!copy.docs.some(t=>t.id===d.id))&&[...old.reviewers,...old.cc||[],old.worker].includes(s.user)&&JSON.stringify(evidenceList(old))===JSON.stringify(evidenceList(j))
 if(!supplement)merge(copy,j)
 for(const d of bundle){
  if(!evidenceList(j).some(r=>r.id===d.id)||!Array.isArray(d.lines)||!d.lines.every(v=>typeof v==='string')||typeof d.name!=='string')throw Error('첨부 목록 확인')
  if(await hash(Uint8Array.from(atob(d.raw),c=>c.charCodeAt(0)))!==d.id)throw Error('첨부 파일 손상')
 }
 for(const {raw,...d} of bundle){
  if(copy.docs.some(x=>x.id===d.id))continue
  office('ingest',{id:d.id,raw});copy.docs.push(d)
 }
 return copy
}
export function quality(total,bad){
 if(!Number.isSafeInteger(total)||!Number.isSafeInteger(bad)||total<=0||bad<0||bad>total)throw Error('표본 수와 오인식 수 확인')
 return Math.round(1000*(total-bad)/total)/10
}
export function productivity(rows){
 const sums=rows.reduce((a,x)=>[a[0]+x.before,a[1]+x.after,a[2]+x.count,a[3]+x.rework],[0,0,0,0])
 return {saved:sums[0]-sums[1],density:sums[1]?+(60*sums[2]/sums[1]).toFixed(2):null,rework:sums[3]}
}
export function overview150(root,{s,card,table,save,render}){
 const rows=s.jobs.filter(t=>t.data.category==='cycle')
 const history=s.measured5||[],m=productivity(history)
 root.insertAdjacentHTML('beforeend',card('5조 · 검토와 후속 인수 현황',table(['업무','발신','인수 담당','검토자','기한','상태','미결','영향'],rows.map(t=>[t.title,t.owner,t.worker||'직접',t.reviewers.join(', '),t.due||'미지정',t.stage,obligations(t).length,superseded(s,t)?'정정·재전달 필요':'수신 기준']))+
 '<p>발신자와 수신자의 파일 교환 기준입니다. 3조 인수자는 처리 담당자로 지정하세요.</p>')+
 card('판독 품질과 직접 작업시간 · 실측','<form id="measure5"><div class="upGrid">'+['과제·표본명','원문 대조 항목 수','수정 전 오인식 수','기존 시간(분)','개선 시간(분)','검토 완료 건수','재작업 건수','수정 근거'].map((t,i)=>'<label>'+t+'<input required name="m'+i+'" '+(i>0&&i<7?'type="number" min="'+([1,3,4].includes(i)?1:0)+'" max="1000000"':'maxlength="120"')+'></label>').join('')+'</div><button>실측 기록 추가</button></form><p>'+e(history.length?'절감 '+m.saved+'분 · 시간당 검토 완료 '+m.density+'건 · 재작업 '+m.rework+'건':'실측 자료 없음')+'</p>'+table(['표본','담당','대조','오인식','정확도','기존/개선(분)','근거'],history.map(x=>[x.name,x.user,x.total,x.bad,quality(x.total,x.bad)+'%',x.before+' / '+x.after,x.note]))))
 root.querySelector('#measure5').onsubmit=ev=>{
  ev.preventDefault()
  const [name,total,bad,before,after,count,rework,note]=Array.from(new FormData(ev.target).values(),(v,i)=>i>0&&i<7?Number(v):v.trim())
  quality(total,bad)
  if(!name||!note)throw Error('표본과 근거를 입력하세요.')
  s.measured5=[...history,{name,total,bad,before,after,count,rework,note,user:s.user,at:new Date().toISOString()}];save();render()
 }
}
