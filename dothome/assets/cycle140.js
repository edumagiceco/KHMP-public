export function cyclePanel(root,save,storage={}){
 if(root.querySelector('#cycle140'))return
 const local=!!save,host=document.createElement('section')
 host.id='cycle140';host.className='upCard'
 host.innerHTML='<h2>5조 · 주기계획 변경 검토</h2><p>문서 3종을 현재 계획과 대조하고 선택한 변경만 기록합니다. '+(local?'공개판 예제로 시작합니다. 승인된 사본만 사용하세요.':'합성 자료 전용 · 개인 파일을 받지 않습니다.')+'</p><button class="primary" id="openCycle">주기계획 열기</button><div id="cycleBox" hidden><p role="status" id="cycleStatus">5조 원본 화면을 여는 중입니다.</p><div id="cycleCheck"></div></div>'
 host.insertAdjacentHTML('afterbegin','<p>① 원본 열기 → ② 문서 대조 → ③ 변경 반영 → ④ 3조 형식 검사 → ⑤ 미결 확인 및 인계</p>')
 const restore=document.createElement('div')
 host.append(restore)
 if(local){
  restore.textContent='최근 자동 저장 · 최대 3개 업무'
  for(const d of storage.drafts){
   const b=document.createElement('button');b.textContent=d.name+' · '+d.at.slice(0,16)+' 복원';b.className='cycleRestore'
   b.onclick=()=>{
    if(frame&&!confirm('현재 화면을 저장본으로 전환할까요?'))return
    if(!frame)launch.click()
    box.hidden=false
    const load=()=>frame.contentWindow.postMessage({type:'cycle-restore',value:d.value},'*')
    if(frame.dataset.ready)load();else frame.addEventListener('cycle-ready',load,{once:true})
   }
   restore.append(b)
  }
 }
 root.prepend(host)
 const box=host.querySelector('#cycleBox'),status=host.querySelector('#cycleStatus'),result=host.querySelector('#cycleCheck')
 const launch=host.querySelector('button')
 let frame,check,revision=0
 function sandbox(src,title){
  const f=document.createElement('iframe');f.title=title
  f.setAttribute('sandbox','allow-scripts allow-downloads allow-modals')
  f.src=src;f.style='width:100%;height:83vh;border:1px solid #bfceda;display:block'
  return f
 }
 launch.onclick=()=>{
  box.hidden=!box.hidden;launch.textContent=box.hidden?'주기계획 펼치기':'주기계획 접기'
  if(frame)return
  frame=sandbox(local?'team5.html':'cycle140.php','5조 주기계획');frame.id='cycleFrame';box.append(frame)
  window.addEventListener('message',receive)
  const obs=new MutationObserver(()=>{if(!host.isConnected){window.removeEventListener('message',receive);obs.disconnect()}})
  obs.observe(document.body,{childList:true,subtree:true})
 }
 function receive(ev){
  if(!host.isConnected||ev.source!==frame.contentWindow||ev.data?.type!=='cycle-review')return
  const x=ev.data
  if(x.ready){
   status.textContent='합성 예제 · '+x.units+'개 호기 · 수식 '+x.formulas+'개 중 차이 '+x.diffs+'개. 예제 문서 3종 대조 → 선택 반영 → 3조 수신 형식 검사'
   frame.dataset.ready='1';frame.dispatchEvent(new Event('cycle-ready'));return
  }
  if(local&&x.backup){
   try{storage.backup(x.backup);restore.dataset.saved='1';restore.title='자동 저장 완료';if(!restore.querySelector('small'))restore.append(document.createElement('small'));restore.querySelector('small').textContent=' · 자동 저장 '+new Date().toLocaleTimeString('ko-KR')}
   catch(err){restore.dataset.saved='0';status.textContent='저장 실패 · '+err.message}return
  }
  if(x.qa){frame.dataset.qa=JSON.stringify(x);return}
  if(x.restored){frame.dataset.restored='1';return}
  if(x.change){revision++;result.replaceChildren();status.textContent='계획이 변경됐습니다. 최신 내용으로 3조 수신 형식을 다시 검사하세요.';return}
  if(!(x.bytes instanceof Uint8Array)||x.bytes.length>8e6||!Array.isArray(x.log)||!Array.isArray(x.exceptions))return
  const version=++revision
  check?.remove();result.replaceChildren()
  status.textContent='3조 r61에서 연계 파일을 읽고 있습니다.'
  check=sandbox(local?'cycleReader.html':'cycle140.php?reader=1','3조 연계 파일 검사')
  check.style.display='none'
  const reader=check
  function done(e){
   if(e.source!==reader.contentWindow||e.data?.type!=='cycle-receipt')return
   clearTimeout(timer);cleanup()
   if(version!==revision||!host.isConnected)return
   const {rows,missing}=e.data
   if(!rows||rows!==x.rows||missing)return status.textContent='검사 보류 · 5조 출력과 3조 입력 건수 또는 필수 열을 확인하세요.'
   const label='3조 형식 확인 · '+rows+'건 / 필수값 누락 '+missing+'건'
   status.textContent=label+' · 실제 전송이나 업무 승인이 아닙니다.'
   x.received=rows;x.missing=missing
   x.pending=[...(x.verify==null?['최초 검산 재확인']:[]),...x.exceptions.map(t=>'반영 차이 · '+t),...(x.checkCount?['점검 탭 '+x.checkCount+'건 대조']:[]),...(x.calcErrors?['수식 처리 오류 '+x.calcErrors+'건']:[]),...(x.diffs?['초기 수식 차이 '+x.diffs+'건']:[])]
   const lines=['5조 주기계획 변경 검토',x.source+' · 기준일 '+x.day+' · '+x.rev,'기록 '+x.log.length+'건 · 일정 및 개정 '+(x.log.length-(x.conditions||0))+'건 / 주기 조건 '+(x.conditions||0)+'건','초기 수식 '+(x.verify??'재확인 필요')+' · 수식 차이 '+(x.diffs??'미확인')+' · 점검 탭 '+x.checkCount+'건 · 계산 오류 '+x.calcErrors+'건',label,'재확인 항목 · '+(x.exceptions.join(', ')||'반영 차이 경고 없음'),'행정 검토용 · 종결 후에도 기술 경고는 별도 확인이 필요합니다.',...x.log]
   const info=document.createElement('p')
   info.className='upPreview'
   info.textContent='업무 '+x.caseId+' · 변경 '+x.log.length+'건 · 반영 차이 '+x.exceptions.length+'건 · 점검 '+x.checkCount+'건 · '+(x.pending.length?'미결 '+x.pending.length+'항목의 검토 근거가 필요합니다.':'행정 검토 대기')
   result.append(info)
   const p=document.createElement('pre');p.style='white-space:pre-wrap;max-height:180px;overflow:auto';p.textContent=lines.join('\n');result.append(p)
   const dl=document.createElement('button');dl.textContent='연계 엑셀 저장';dl.id='saveCycleLink';result.append(dl)
   dl.onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([x.bytes]));a.download='5조-3조-연계.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
   const memo=document.createElement('input');memo.placeholder='검토 의견 또는 차이 확인 근거';memo.id='cycleMemo';memo.maxLength=500
   const add=document.createElement('button');add.textContent=local?'자료함과 검토보고서에 등록':'검토 기록 저장';add.id='commitCycle'
   result.append(memo,add)
   add.onclick=async()=>{
    if(version!==revision)return
    if(memo.value.trim().length<4)return status.textContent='검토 의견을 4자 이상 입력하세요.'
    const doc=[...lines,'담당 의견 · '+memo.value.trim()]
    add.disabled=true
    try{
     if(local)await save(x,doc)
     else{const a=document.createElement('a');a.download='5조-변경검토.txt';a.href=URL.createObjectURL(new Blob(['\ufeff'+doc.join('\r\n')]));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
     status.textContent=local?'등록 완료 · 보고서·업무성과에서 인계를 시작하세요. 원본 작업파일도 별도 저장하세요.':'기록 저장 요청 완료 · 3조에서 연계 엑셀을 직접 불러오세요.'
    }catch(err){status.textContent=err.message;add.disabled=false}
   }
   if(!local){
    const transfer=document.createElement('button');transfer.id='cycleRelay';transfer.textContent='합성 업무 인계 준비'
    transfer.onclick=()=>{
     if(version!==revision)return
     const note=memo.value.trim()
     if(note.length<4||note.length>180||/[<>]/.test(note))return status.textContent='합성 검토 의견 4~180자를 입력하세요.'
     if(!confirm('합성 요약과 검토 의견을 업무함 발신 화면으로 보냅니다. 내부 자료와 개인정보를 포함하지 않았습니까?'))return
     window.__cycleRelay={업무번호:x.caseId,판본:x.rev,일정:x.log.length-x.conditions,조건:x.conditions,연계행:rows,차이:x.exceptions.length,점검:x.checkCount,검토의견:note}
     location.hash='relay'
    }
    result.append(transfer)
    const link=document.createElement('a');link.href='#team3';link.textContent=' 3조 후행주기 열기';result.append(link)}
  }
  function cleanup(){window.removeEventListener('message',done);reader.remove()}
  const timer=setTimeout(()=>{cleanup();if(version===revision)status.textContent='수신 확인 시간 초과 · 다시 검사하세요.'},30000)
  window.addEventListener('message',done)
  reader.onload=()=>reader.contentWindow.postMessage({type:'read-cycle',bytes:x.bytes},'*')
  box.append(reader)
 }
}
if(location.protocol==='https:'||location.protocol==='http:'){
 const mount=()=>{const root=document.querySelector('article');if(root&&location.hash==='#scan'&&root.querySelector('#five'))cyclePanel(root)}
 new MutationObserver(mount).observe(document.querySelector('article'),{childList:true});mount()
}
