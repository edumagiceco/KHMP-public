// Runs inside the sandboxed 5조 public application. All messages stay in the parent window.
const samples=__SAMPLES__,hosted=__HOSTED__
const toParent=payload=>parent.postMessage({type:'cycle-review',...payload},'*')
const byId=id=>document.getElementById(id)
let captureLink=false
function captureReview(name,bytes){
 const link=linkRows()
 toParent({name,bytes:new Uint8Array(bytes),rows:link.rows.length,rev:S.opts.rev||'초판',day:E.fmtDate(S.opts.base),source:S.fileName,
 units:S.units.length,verify:S.verify?.total,diffs:S.verify?.diffs?.length,
 caseId:S.caseId,checkCount:Number($('ckBadge').textContent)||0,calcErrors:S.calcErrors?.length||0,
 originals:hosted?[]:[...(S.orig?[{name:S.orig.name,b64:b64enc(S.orig.u8)}]:[]),...S.documents],
 log:S.log.filter(l=>l.kind!=='rev').map(l=>l.kind==='condition'?'주기 조건 · '+l.memo:[l.at,l.unit,l.cyc,l.loc,l.a0?E.fmtDate(l.a0)+' ~ '+E.fmtDate(l.b0)+' → '+(l.a1?E.fmtDate(l.a1)+' ~ '+E.fmtDate(l.b1):'미확인'):'',l.memo].filter(Boolean).join(' · ')),
 exceptions:S.reviewWarnings||[],conditions:S.log.filter(l=>l.kind==='condition').length})
}
function examples(){
 if(!S.wb||!window.CP_DEMO||S.orig?.name!==window.CP_DEMO.name)return status('가상 계획을 연 상태에서만 사용하세요.','warn')
 loadSources(samples.map(([name,data])=>new File([b64dec(data)],name)))
}
document.addEventListener('DOMContentLoaded',()=>{
 const bar=document.createElement('div')
 bar.style.cssText='padding:7px 12px;background:#e3f4ef;color:#064943;display:flex;align-items:center;gap:8px;flex-wrap:wrap'
 bar.innerHTML='<strong>5조 · '+(hosted?'합성 자료 전용':'공개판 v1.0')+'</strong><button id="cycleSamples">예제 문서 3종 대조</button><button id="cycleReview">3조 수신 형식 검사</button><span id="cycleNote">먼저 변경 후보와 원문을 대조하세요. 다른 메뉴로 이동하기 전에 작업을 저장하세요.</span>'
 document.body.prepend(bar)
 byId('cycleSamples').onclick=examples
 byId('cycleReview').onclick=()=>{if(!S.wb)return;captureLink=true;try{exportLink()}finally{captureLink=false}}
 if(hosted){
  for(const id of ['btnPi','btnOpen','btnOpen2','btnSrc','btnSave'])byId(id).style.display='none'
  for(const input of document.querySelectorAll('input[type=file]'))input.disabled=true
  for(const t of ['drop','paste'])document.addEventListener(t,e=>{e.stopImmediatePropagation();e.preventDefault()},true)
 }
 const signal=()=>{if(S.wb&&S.units.length){toParent({ready:true,units:S.units.length,formulas:S.verify?.total,diffs:S.verify?.diffs?.length});return}setTimeout(signal,300)}
 signal()
})
if(!hosted)window.addEventListener('message',async e=>{
 if(e.source!==parent||e.data?.type!=='qa-cycle'||location.hash!=='#test'||!window.CP_DEMO)return
 try{
  const checks={}
  const assert=(name,val)=>{if(!val)throw Error(name);checks[name]=true}
  assert('합성 34개 호기',S.units.length===34)
  assert('초기 수식 1211개',S.verify.total===1211&&!S.verify.diffs.length)
  assert('그래프 5쪽',byId('pages').children.length>=5)
  assert('오프라인 문자 인식 구성',byId('hw-model').textContent.length>100000&&byId('ocr-kor').textContent.length>100000)
  const cv=document.createElement('canvas');cv.width=180;cv.height=56
  const cx=cv.getContext('2d');cx.fillStyle='white';cx.fillRect(0,0,180,56);cx.fillStyle='black';cx.font='40px Arial';cx.fillText('12345',16,43)
  const png=await createImageBitmap(await new Promise(resolve=>cv.toBlob(resolve,'image/png')))
  const digits=await hwRec(await getHw(),png,12,6,123,40);png.close()
  assert('내장 OCR 합성 PNG 숫자 일치 '+digits,digits.trim()==='12345')
  const rev=v=>{byId('optRev').value=v;byId('optRev').dispatchEvent(new Event('change'))}
  rev('R00')
  examples()
  for(let i=0;i<400&&!byId('impApply');i++)await new Promise(r=>setTimeout(r,100))
  assert('문서 비교 화면',!!byId('impApply'))
  assert('기본 선택 24건',document.querySelectorAll('#msgBody input:checked').length===24)
  byId('impApply').click()
  assert('원문 대조 전 반영 금지',!S.log.length)
  byId('cycleChecked').checked=true
  byId('impApply').click()
  assert('주기 조건 상세 9건',S.log.filter(l=>l.kind==='condition').length===9)
  assert('일정 이력 15건',S.log.filter(l=>l.kind!=='condition').length===15)
  assert('반영 차이 보존',S.reviewWarnings.length===1)
  rev('R01')
  assert('개정 이력',S.log.at(-1).kind==='rev')
  byId('btnRevDiff').click()
  assert('개정 보고 표',!!document.querySelector('#revPreview table'))
  const diff=buildRevDiff(S.log.length-1)
  const audit={lineCount:S.log.length,schedules:diff.rows.length,conditions:diff.conditions.length,combined:diff.count,htmlRows:document.querySelectorAll('#revPreview tbody tr').length,prev:diff.rev0,next:diff.rev1,graph:byId('pages').children.length}
  byId('msgClose').click()
  assert('연계 행 82개',linkRows().rows.length===82)
  byId('cycleReview').click()
  S.dirty=false;toParent({qa:true,checks,audit})
 }catch(err){toParent({qa:true,error:err.message+' '+byId('status').innerText.slice(0,160)})}
})
