import {importLedger,reportBody,templateBody,staleLedger} from './control.js?v=df1'
import {timing} from './relay.js?v=df1'
import {examples} from './operations.js?v=df1'
import {request,endpoint} from './client.js?v=recover1'
import {readQuarter} from './reader.js?v=df1'
import {compareChange} from './changes.js?v=p20'
import {zipSync,unzipSync} from './vendor/fflate.js'
const get=(op,body={})=>request(endpoint(op),body)
const num=x=>Number(x).toLocaleString('ko-KR',{maximumFractionDigits:3})
const day=()=>new Date(Date.now()+32400000).toISOString().slice(0,10)
const section=(title,html)=>`<section class="upCard"><h2>${title}</h2>${html}</section>`
export async function checkLink(s,save){
 const r=s.receipt;if(!r)return true
 let valid=false
 try{
  const {job}=await get('qd/load',{ref:r.ref,caseOnly:true})
  valid=job.rev===r.rev&&job.state==='수신 완료'&&job.draft?.ok&&job.ref+'-V'+job.rev===r.id
 }catch{}
 if(s.receipt!==r)return false
 if(!!r.forecastStale===!!valid){r.forecastStale=!valid;save()}
 return valid
}
const fields=['추진 배경','검토 이력','기준과 예외','협의 의견','제출 서류','검토 일정','붙임']
export function clauses(s,items,e){
 const old=s.buy.at(-1)?.sections,r=s.receipt
 const hasMissing=items.some(x=>x.trim().length<4)
 const states=items.map((x,i)=>x.trim().length<4?'누락':x!==(old||examples)[i]?'변경':'동일')
 return `<section id="fvClauses" class="upCard">${r?`<b>${e(r.id)} · ${r.forecastStale?'재인계 필요':'분기 수신본'}</b><p>${e(r.text)}</p><button data-a="detach" type="button">연결 해제 후 기존 시장 근거 사용 · 재승인 필요</button>`:''}
 <details id="crosswalk"><summary>15개 항목 대응 후보 · 본문 대조</summary><p>2조 발표 기준 임시 대응표입니다. 원본 항목 정의서와 대조 전입니다. 국·영문 수량(Quantity + units), 마감일(Deadline), 통화(Currency), 인도일(Delivery date)은 행 단위로 대조합니다. 입력 → 출력 · 예외 처리</p>
 ${['수량','마감일','통화','인도일',...fields,'상위 판본','근거 문안','수정 사유','구매 판본'].map((k,i)=>`<p>${i+1}. ${k} · ${i<4?'구매계획 → 조건표·안내서 / 불일치 보류':i<11?'필수 문안 → '+['추진안·결재','추진안·대비표','추진안·안내서','추진안·결재','추진안·안내서','안내서·결재','추진안·안내서'][i-4]+' / 누락 보류':['분기 → 조건대조표','시장 → 추진안','담당자 → 대비표','검토 저장 → 문서 묶음'][i-11]+' / 변경 시 재검토'}<br>${e([...s.p.PLAN.slice(0,4),...Array(4-s.p.PLAN.length).fill('미등록'),...items,r?.id||s.market.at(-1)?.id,r?.text||s.market.at(-1)?.text,s.reason,s.buy.at(-1)?.id][i]||'미등록')}</p>`).join('')}
 <small>연도별 적용 · ${e(s.p.PLAN[1]?.slice(0,4))}년 제출 / ${e(s.p.PLAN[3]?.slice(0,4)||'미정')}년 인도 · 연도별 예외는 승인 사유에 기록합니다.</small>
 <label>합성 본문 붙여넣기<textarea id="bodyCheck" maxlength="5000" placeholder="수량 100개 · 마감일 2026-12-25 · 통화 USD · 인도일 2027-03-22">${e(s.passage??templateBody(s.p.PLAN))}</textarea></label><button type="button" data-a="inspectBody" >표와 문장 대조</button><div id="bodyResult">${reportBody(s,e)}</div></details>
 <a href="#handover">분기 수신본 연결 →</a>　<a href="#relay">구매본 서버 저장·인계 →</a>${hasMissing?'<p class="alert">누락 문안을 각 4자 이상 작성해야 승인할 수 있습니다.</p>':''}<details><summary>구매 문서 공통 문안 7개 · 누락 ${states.filter(x=>x==='누락').length} · 변경 ${states.filter(x=>x==='변경').length}</summary>
 ${items.map((x,i)=>`<p><b>${fields[i]} · ${states[i]}</b>　<br>교육 표준　${e(examples[i])}<br>${old?'직전 승인　'+e(old[i])+'<br>':''}현재　${e(x)||'미입력'}</p>`).join('')}<small>${old?'직전 승인본':'교육 표준 문안'}과 비교합니다. 계약 적법성은 별도 검토하세요.</small></details></section>`
}
export async function five(root,page,c){
 const {s,save,esc:e,edit,fresh,top,diff}=c
 const $=q=>root.querySelector(q)
 const ok=await checkLink(s,save)
 if(!root.isConnected)return
 const allPass=(await get('relay/list')).rows
 const remote=s.passBuy,shared=remote?allPass.find(r=>r.id===remote.id&&(!r.patch||r.stage==='종결')&&['인수 완료','처리 중','결과 제출','종결'].includes(r.stage)&&r.valid):null
 const buy=remote||top('buy'),current=remote?!!shared:!!buy&&ok&&fresh()
 const book=s.ledger4||[],latest=book.at(-1),scan=s.scan5?.at(-1)
 const delivery=buy?.delivery||'',quarter=delivery?delivery.slice(0,4)+'Q'+Math.ceil(Number(delivery.slice(5,7))/3):''
 const changed=x=>staleLedger(x,allPass,top('buy'),ok&&fresh())
 const impact=book.filter(x=>x.parent).map(x=>[x,allPass.find(r=>r.id===x.parent)?.supersession]).filter(([,v])=>v)

 root.classList.add('fv')
 root.innerHTML='<p role="status"></p>'
 const fill=html=>root.innerHTML=html+'<p class="alert" role="status" hidden></p>'
 const warn=x=>{const p=$('[role=status]');p.hidden=false;p.textContent=x}
 const rerun=()=>{save();five(root,page,c).catch(err=>warn(err.message))}
 const head=t=>`<div class="spread"><h1>${t}</h1><a href="#common">통합 업무함 ↗</a></div><p>합성 실습 · 현재 작업은 브라우저 보관 · <a href="#relay">서버에 판본 저장</a> · 실제 원장에 반영되지 않습니다.</p>`
 if(page==='ledger'){
  fill(head('4조 통합 관리대장')+section('계획과 실적 대조',`<form id="register"><div class="upGrid">
   ${[['code','대장 번호',latest?.code||'B-04'],['period','기준 분기',latest?.period||'2026Q4'],['opening','기초 장부 (개)',latest?.opening??40],['plan','입고 계획 (개)',latest?.plan??100],['actual','확인 실적 (개)',latest?.actual??75],['need','예정 소요 (개)',latest?.need??130]].map(([k,l,v],i)=>`<label>${l}<input name="${k}" value="${e(v)}" required ${i>1?'type=number min=0 max=999999':i?'pattern="20[0-9]{2}Q[1-4]"':'pattern="[A-Za-z0-9_\\-]{1,20}"'}></label>`).join('')}</div>
   <label>대장 단위<select name="unit"><option>개</option><option>상자</option></select></label><p>상위 문서 인도일 ${e(delivery||'미지정')} · ${e(quarter||'연결 보류')} · ${e(buy?.unit||'단위 미확인')}</p>
   <label><input type="checkbox" name="link"  ${current?'':'disabled'}> ${current?e(buy.id)+' 구매 수량 불러오기 · 기간과 단위 확인':'연결 가능한 인수본 없음'}</label>
   <details><summary>정산 대조 · 원본 위치와 금액 (합성 원화)</summary>
   <label>원본 양식·행 번호<input name="originRow" maxlength="92" value="합성 원장 B-04 / 2행"></label>
   <div class="upGrid"><label>대조액<input type="number" min="0" max="999999999999" name="expected" value="0" required></label><label>청구액<input type="number" min="0" max="999999999999" name="claimed" value="0" required></label></div><p id="costGap"></p></details>
   <p id="balance"  class="upPreview"></p><label>정정 근거 또는 차이 사유<input name="note" required minlength="4" maxlength="180"></label>
   <button class="primary" ${edit()?'':'disabled'}>판본 저장</button>　<a href="#changes">기존 변경 대조 ↗</a></form>`)+section('대장 이력 · '+book.length+'건',book.slice().reverse().map(x=>`<p><b>${e(x.key)} V${x.rev} · ${changed(x)?'상위 변경 · 재검토':x.actual===x.plan?'일치':'차이 확인'}</b>　${e(x.origin)}<br>기초 ${x.opening} · 계획 ${x.plan} → 실적 ${x.actual} · 소요 ${x.need} · 차이 ${x.actual-x.plan}개<br>정산 차이 ${num((x.claimed||0)-(x.expected||0))}원 · ${e(x.note)} · ${e(x.date)}</p>`).join('')||'판본을 저장하면 대장별 변경 내역이 남습니다.'))
  root.insertAdjacentHTML('beforeend','<details class="upCard" id="bulk"></details>')
  importLedger(root,book,s,e,edit,rerun)
  const linked=allPass.filter(x=>x.kind==='대장'&&x.parent)
  if(linked.length)root.insertAdjacentHTML('afterbegin',section('연결 대장 · 변경 조치',linked.map(x=>'<p>'+e(x.events.at(-1).data.대장)+' · '+e(x.id)+' / '+e(x.parent)+' · '+e(x.resolution||(!x.valid?'사용 중지':x.stage))+' '+e(x.substitute||'')+'</p>').join('')+'<a href="#relay">인계함에서 재검토 →</a>'))
  if(impact.length)root.insertAdjacentHTML('afterbegin',section('정정 영향 대조',impact.map(([row,link])=>'<p>'+e(row.key)+' V'+row.rev+' · '+e(link.fieldname)+' → '+e(link.child)+' / '+(link.phase==='open'?'검토 중':changed(row)?'상위 판본 변경 · 새 유효본에서 재검토':'기준 유지 · 기존 대장 영향 없음')+'</p>').join('')))
  const f=$('form'),a=f.elements
  if(book.length){
    const list=book.filter(x=>book.findLast(y=>y.key===x.key)===x)
    f.insertAdjacentHTML('beforebegin','<label>공통 값 재사용 · 최신 판본 선택<select id="reuse"><option value="">기준 선택</option>'+list.map((x,i)=>'<option value="'+i+'">'+e(x.key)+' V'+x.rev+'</option>').join('')+'</select></label>')
    $('#reuse').onchange=()=>{
      const v=list[$('#reuse').value];if(!v)return
      a.link.checked=false;a.plan.readOnly=false;delete a.plan.dataset.before
      for(const k of ['code','period','opening','plan','actual','need','originRow','expected','claimed'])if(v[k]!=null)a[k].value=v[k]
      f.oninput()
    }
  }
  if(remote){f.insertAdjacentHTML('beforebegin','<button id="unlink">인수본 연결 해제 · 내 구매본 사용</button>');$('#unlink').onclick=()=>{delete s.passBuy;rerun()}}
  f.oninput=()=>{
   $('#costGap').textContent='청구 차이 '+num(+a.claimed.value-a.expected.value)+'원 · '+(+a.claimed.value!==+a.expected.value?'정산 근거 재확인':'금액 동일')
   const mismatch=a.link.checked&&(!quarter||a.period.value!==quarter||a.unit.value!==buy.unit)
   f.querySelector('button').disabled=!edit()||mismatch||a.unit.value!=='개'
   if(a.link.checked&&!a.plan.readOnly)a.plan.dataset.before=a.plan.value
   a.plan.readOnly=a.link.checked
   if(mismatch||a.unit.value!=='개'){a.plan.value=a.plan.dataset.before||'';$('#balance').textContent='반영 보류 · 인도 분기와 개 단위를 확인하세요. 단위 환산은 지원하지 않습니다.';return}
   if(a.link.checked)a.plan.value=buy.volume
   else if(a.plan.dataset.before!=null){a.plan.value=a.plan.dataset.before;delete a.plan.dataset.before}
   const v=compareChange(1,['opening','plan','actual','need'].map(k=>a[k].value))
   $('#balance').textContent=v?`계획 잔액 ${v.before} → 실적 반영 ${v.after} · 차이 ${v.delta} · ${v.reason}`:'수량을 확인하세요.'
  };f.oninput()
  f.onsubmit=async ev=>{
   ev.preventDefault();if(!edit())return
   const x=Object.fromEntries(new FormData(f));if(x.note.trim().length<4)return warn('사유를 4자 이상 작성하세요.')
   for(const k of ['opening','plan','actual','need'])x[k]=Number(x[k])
   x.link=x.link?buy.id:null;x.parent=x.link&&remote?remote.id:''
   x.origin=(x.link?buy.source+' → '+buy.id:'직접 입력')+' / '+x.originRow
   if(!x.originRow.trim())return warn('원본 위치를 기록하세요.')
   if(x.unit!=='개'||(x.link&&(!quarter||x.period!==quarter||x.unit!==buy.unit)))return warn('기준 분기·단위 불일치')
   if(x.link&&(x.plan!==+buy.volume||(remote?!(await get('relay/list')).rows.some(r=>r.id===remote.id&&(!r.patch||r.stage==='종결')&&r.valid&&['인수 완료','처리 중','결과 제출','종결'].includes(r.stage)):!await checkLink(s,save)||!fresh())))return warn('상위 구매 문서를 재검토하세요.')
   x.key=x.code.toUpperCase()+'-'+x.period
   const last=book.filter(r=>r.key===x.key).at(-1)
   if(last&&['opening','plan','actual','need','link','expected','claimed','originRow'].every(k=>x[k]===last[k]))return warn('동일한 대장 값입니다. 중복 저장하지 않았습니다.')
   s.ledger4=[...book,{...x,rev:(last?.rev||0)+1,date:day()}];rerun()
  };return
 }
 if(page==='scan'){
  const labels=['UNIT','PERIOD','COUNT','DAYS'],base=root.original?.row||scan?.row||['A','2026Q3','10','7']
  const template='assets/samples/five.xlsx'
  const mapKey='df.mapping.'+c.health.storageId
  const layout=JSON.parse(localStorage.getItem(mapKey)||'null')||{mode:'A',order:'UNIT,PERIOD,COUNT,DAYS'}
  fill(head('5조 문서 판독·선택 반영')+section('원본 대조',`<p>합성 4항목 양식만 사용하세요. PDF 지정 쪽·한글 및 영문 이미지 (합성 부서 가팀~라팀은 A~D로 변환, 모호한 영문은 영문 양식에서 확인)·엑셀 첫 시트 A2:B5를 브라우저에서 읽습니다.</p>
  <div class="upActions"><button id="sample">예제 PDF 읽기</button><a href="${template}" download>엑셀 기준 양식 ↓</a></div>
  <details id="mapping"><summary>엑셀 판독 양식 · 항목 대응</summary><p>변경 후보 첫 시트의 표 위치와 위에서 아래로 읽을 순서를 지정합니다. 수정 대상은 기본 A2:B5 또는 지정한 대응표를 사용합니다.</p>
  <select id="layout">${['A','C','E'].map(k=>'<option '+(k===layout.mode?'selected':'')+'>'+k+'</option>').join('')}</select><label>항목 열 시작 A·C·E / 데이터는 바로 오른쪽 열<input id="mapOrder" value="${e(layout.order)}"></label><button id="saveMap">기기 양식 저장</button><small id="mapState"></small></details>
  <label><input type="checkbox" id="targetMap">저장한 열·순서를 수정 대상에도 적용 (원본 열기 전 선택)</label><label>① 수정 대상 원본 XLSX · 먼저 지정하세요<input id="original" type="file" accept=".xlsx"></label>
   <p id="target" class="upPreview">${root.original?e(root.original.file.name)+' · '+e(base.join(' / ')):'기본 양식 사용 · 별도 원본을 지정하면 해당 셀 값을 직접 비교합니다.'}</p>
   <label>② 변경 후보 · PDF 쪽 번호<input type="number" id="scanPage" value="1" min="1" max="1000"></label><label>문자 판독<select id="ocrLang"><option value="eng">영문</option><option value="kor">한글</option></select></label><input id="read" multiple type="file"  accept=".pdf,.png,.jpg,.jpeg,.xlsx"><button id="allScan">대기 문서 일괄 판독</button><div id="allResult"></div><div class="upActions" id="scanList"></div><p id="progress"></p><div class="upGrid"><div id="image"></div><div id="cells"></div></div>`)+section('선택 반영 이력',`<p>결과는 기준 양식의 B2~B5에 누적합니다. 원본 업로드 파일은 변경하지 않습니다.</p>${scan?'<button id="write">검토본 XLSX ↓</button><button id="writeOriginal">대상 원본 복사본 ↓</button>':''}${(s.scan5||[]).slice().reverse().map(x=>`<p>V${x.rev} · ${e(x.file)} · ${e(x.changes.join(' / '))}</p>`).join('')}`))
  const sheet='xl/worksheets/sheet1.xml',text=x=>new TextDecoder().decode(x),xml=x=>new DOMParser().parseFromString(text(x),'application/xml')
  const hash=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('')
  let serial=0
  $('#saveMap').onclick=()=>{
    const order=$('#mapOrder').value.toUpperCase().split(',').map(x=>x.trim())
    if(order.length!==4||!labels.every(k=>order.includes(k)))return warn('네 항목을 중복 없이 쉼표로 구분하세요.')
    layout.mode=$('#layout').value;layout.order=order.join(',');localStorage.setItem(mapKey,JSON.stringify(layout))
    serial++;$('#cells').innerHTML='';$('#mapState').textContent='저장 완료 · 후보 파일을 다시 열어 주세요.'
  }
  const rates='readRates.'+c.health.storageId
  function track(type,ok){
    const log=JSON.parse(sessionStorage.getItem(rates)||'{}')
    const stats=log[type]??=[0,0];stats[ok?0:1]++
    sessionStorage.setItem(rates,JSON.stringify(log))
  }
  async function read(file,target=false){
   if(!file)return
   const id=++serial,pageNo=Number($('#scanPage').value),pdf=/\.pdf$/i.test(file.name)
   $('#image').innerHTML=$('#cells').innerHTML=''
   const progress=x=>{if(id===serial)$('#progress').textContent=x}
   try{
    if(file.size>3*1024*1024)throw Error('3MB 이내의 예제만 사용하세요.')
    let row,view,mode
    if(/\.xlsx$/i.test(file.name)){
     let size=0
     const z=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{if((size+=f.originalSize)>8e6)throw Error('양식 용량 초과');return [sheet,'xl/sharedStrings.xml'].includes(f.name)}})
     const doc=xml(z[sheet]),strings=z['xl/sharedStrings.xml']?[...xml(z['xl/sharedStrings.xml']).querySelectorAll('si')]:[]
     function value(ref){
      const c=doc.querySelector('c[r="'+ref+'"]')
      if(!c||c.querySelector('f'))throw Error('수식이 없는 기준 양식 A2:B5를 확인하세요.')
      return c.getAttribute('t')==='s'?strings[+c.textContent]?.textContent:c.textContent
     }
     const standard=target&&!$('#targetMap').checked,keyCol=standard?'A':layout.mode,valCol=String.fromCharCode(keyCol.charCodeAt(0)+1),order=standard?labels:layout.order.split(',')
     row=labels.map(k=>{const n=order.indexOf(k)+2;if(value(keyCol+n)!==k)throw Error('항목명과 순서를 확인하세요.');return value(valCol+n)})
     mode='XLSX';view=row.map((v,i)=>`<p>${valCol}${order.indexOf(labels[i])+2} · ${labels[i]}　${e(v)}</p>`).join('')
    }else{
     const r=await readQuarter(file,progress,pageNo,$('#ocrLang').value)
     row=r.row;mode=r.mode;view=`<img alt="원본 대조" src="${r.preview}">`
    }
    if(id!==serial)return
    if(!row.every((v,i)=>[/^[A-Z]$/,/^20\d\dQ[1-4]$/,/^\d{1,6}$/, /^\d{1,4}$/][i].test(v)))throw Error('항목 형식 확인 필요')
    if(target){
     if(mode!=='XLSX')throw Error('엑셀 원본만 지정하세요.')
     const digest=await hash(file)
     if(serial!==id)return
     root.original={row,file,digest,keyCol:$('#targetMap').checked?layout.mode:'A',order:$('#targetMap').checked?layout.order.split(','):labels};rerun();return
    }
    progress(mode+' · '+file.name+' · 판독값을 직접 대조한 뒤 선택하세요.')
    $('#image').innerHTML=view
    track(pdf?'PDF':mode==='XLSX'?'XLSX':'이미지',true)
    $('#cells').innerHTML=row.map((v,i)=>`<label><input type="checkbox" value="${i}" ${v===base[i]?'disabled':''}> ${labels[i]}　${e(base[i])} → ${e(v)}</label>`).join('')+`<button id="apply" ${edit()?'':'disabled'}>선택 항목만 반영</button>`
    $('#cells').insertAdjacentHTML('beforeend','<details id="truth"><summary>판독 평가 · 원문 정답과 대조</summary><label>원문 4개 값 (쉼표 구분, 미입력 시 평가 제외)<input id="gold" placeholder="A,2026Q3,10,7"></label><p id="goldStats"></p></details>')
    const quality=()=>{
      if(!$('#gold').value.trim())return null
      const gold=$('#gold').value.split(',').map(x=>x.trim())
      if(gold.length!==4||gold.some((v,i)=>![/^[A-Z]$/,/^20\d\dQ[1-4]$/, /^\d{1,6}$/, /^\d{1,4}$/][i].test(v)))return {error:true}
      const wrong=row.flatMap((v,i)=>gold[i]!==v?[i]:[])
      return {wrong,selectedWrong:wrong.filter(i=>$('#cells input[value="'+i+'"]').checked),mode}
    }
    $('#cells').oninput=()=>{
      const q=quality()
      $('#goldStats').textContent=!q?'평가 제외':q.error?'원문 네 값의 형식을 확인하세요.':'판독 4/4 · 일치 '+(4-q.wrong.length)+'/4 · 오인식 '+(q.wrong.map(i=>labels[i]).join(', ')||'없음')+' · 오반영 후보 '+q.selectedWrong.length+'건'
    }
    const flags=row.flatMap((v,i)=>{
     if(v===base[i])return []
     if(i===1)return ['분기 변경']
     if(i===0&&/[BIOQSZ]/.test(v))return ['코드 혼동 후보 '+v]
     if(i>1&&(Math.abs(+v-base[i])>=Math.max(1,base[i]*0.5)||v.length!==String(base[i]).length))return [labels[i]+' 자릿수 또는 50% 이상 변화']
     return []
    })
    if(flags.length)$('#cells').insertAdjacentHTML('beforeend','<label class="alert"><input type="checkbox" id="checkFlag"> 원문 재확인 · '+e(flags.join(' / '))+'</label>')
    $('#apply').onclick=()=>{
     if(flags.length&&!$('#checkFlag').checked)return progress('의심값을 원문과 대조하고 확인을 선택하세요.')
     const selected=[...root.querySelectorAll('#cells input[value]:checked')].map(x=>+x.value)
     if(!selected.length)return progress('변경된 항목을 선택하세요.')
     const evaluation=quality()
     if(evaluation?.error||evaluation?.selectedWrong.length)return progress('정답과 다른 선택값 또는 정답 형식 오류 · 반영 중지')
     s.scan5=[...(s.scan5||[]),{evaluation,file:file.name+(pdf?' · '+pageNo+'쪽':''),flags,target:root.original?.digest||'',before:[...base],selected,rev:(scan?.rev||0)+1,row:base.map((x,i)=>selected.includes(i)?row[i]:x),changes:selected.map(i=>labels[i]+' '+base[i]+' → '+row[i])}]
     rerun()
    }
   }catch(err){
    if(target||id!==serial)return progress('원본 확인 실패 · '+err.message)
    track(pdf?'PDF':/\.xlsx$/i.test(file.name)?'XLSX':'이미지',false)
    $('#cells').oninput=null
    progress('반영 보류 · '+err.message)
    $('#cells').innerHTML='<details id="correctScan"><summary>판독 실패 · 원본을 확인하고 직접 정정</summary><p>파일을 별도로 열어 네 항목과 쪽 번호를 대조하세요. 직접 입력은 OCR 성공 건수에서 제외합니다.</p>'+labels.map((k,i)=>'<label>'+k+' · 기존 '+e(base[i])+'<input data-manual="'+i+'"></label>').join('')+'<label>정정 이유<input id="manualWhy" maxlength="90"></label><button id="manualConfirm">형식 재검증 후 정정본 저장</button></details>'
    $('#manualConfirm').onclick=()=>{
     if(id!==serial||!edit())return
     const row=[...root.querySelectorAll('[data-manual]')].map(x=>x.value.trim()),why=$('#manualWhy').value.trim()
     if(why.length<4||!row.every((v,i)=>[/^[A-Z]$/,/^20\d\dQ[1-4]$/,/^\d{1,6}$/, /^\d{1,4}$/][i].test(v)))return progress('원본 재확인 · 코드, 분기, 정수와 사유 4자 필요')
     const selected=labels.map((_,i)=>i).filter(i=>base[i]!==row[i])
     if(!selected.length||!confirm('원본과 직접 대조한 항목을 별도 판본으로 저장할까요?'))return
     s.scan5=[...(s.scan5||[]),{file:file.name+(pdf?' · '+pageNo+'쪽':''),manual:true,why,who:c.health.pilot||'방문자',date:day(),target:root.original?.digest||'',before:[...base],selected,rev:(scan?.rev||0)+1,row,changes:['직접 정정 · '+(c.health.pilot||'방문자')+' / '+why,...selected.map(i=>labels[i]+' '+base[i]+' → '+row[i])]}]
     rerun()
    }
   }
  }
  function queue(files,start){
   root.queue=files
   $('#scanList').innerHTML=''
   if(!files.length)return
   $('#scanList').innerHTML=files.map((f,i)=>'<button data-idx="'+i+'">'+e(f.name)+' · 대기</button>').join('')
   $('#scanList').onclick=async ev=>{
    const idx=ev.target.dataset.idx;if(idx==null)return
    await read(files[idx]);ev.target.textContent=files[idx].name+($('#apply')?' · 대조 가능':' · 확인 필요')
   }
   if(start)$('#scanList button')?.click()
  }
  $('#original').onchange=ev=>{const f=ev.target.files[0];if(f){delete root.original;$('#target').textContent='원본 확인 중';read(f,true).then(()=>{if(!root.original){$('#target').textContent='원본 확인 실패 · 다시 지정하세요.';$('#read').disabled=$('#sample').disabled=true}})}}
  $('#read').onchange=ev=>queue([...ev.target.files].slice(0,12),true)
  queue(root.queue||[],false)
  $('#allScan').onclick=async()=>{
    if(!root.queue?.length)return warn('문서를 먼저 선택하세요.')
    const output=$('#allResult'),files=root.queue
    output.innerHTML=''
    const controls=[...root.querySelectorAll('#read,#sample,#original,#scanPage,#allScan,#ocrLang,#scanList button')]
    controls.forEach(x=>x.disabled=true)
    for(const [i,file] of files.entries()){
     if(!root.isConnected)break
     await read(file)
     if($('#apply'))$('#apply').disabled=true
     output.insertAdjacentHTML('beforeend','<p>'+e(file.name)+' · '+e($('#apply')?$('#cells').innerText.replace('선택 항목만 반영',''):$('#progress').textContent)+'</p>')
    }
    controls.forEach(x=>x.disabled=false);$('#cells').innerHTML='';$('#image').innerHTML='';$('#progress').textContent='일괄 판독 완료 · 원본을 다시 열고 변경할 항목만 선택하세요.'
  }
  $('#scanPage').oninput=()=>{serial++;$('#cells').innerHTML='';$('#progress').textContent='문서명을 눌러 지정한 쪽을 확인하세요.'}
  $('#sample').onclick=async()=>read(new File([await(await fetch('assets/samples/B.pdf')).blob()],'B.pdf'))
  async function write(custom){
   const file=custom?root.original?.file:await(await fetch(template)).blob()
   if(!file||file.size>3000000)throw Error('3MB 이하 합성 양식을 지정하세요.')
   if(custom&&(!scan.target||scan.target!==await hash(file)))throw Error('원본이 다릅니다. 변경 전 값을 다시 비교하세요.')
   if(!custom&&scan.target)throw Error('이 판본은 지정한 대상 원본 복사본으로만 저장할 수 있습니다.')
   let total=0
   const z=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:x=>{
     if((total+=x.originalSize)>12e6||/vbaProject|externalLinks|embeddings|\.\.\//i.test(x.name))throw Error('이 형식은 지원하지 않습니다.')
     return true
   }})
   const col=custom?root.original.keyCol||'A':'A',val=String.fromCharCode(col.charCodeAt(0)+1),order=custom?root.original.order||labels:labels
   const dest=labels.map(k=>val+(order.indexOf(k)+2))
   const doc=xml(z[sheet]),ss=z['xl/sharedStrings.xml']?[...xml(z['xl/sharedStrings.xml']).querySelectorAll('si')]:[]
   for(let i=0;i<4;i++){
    const a=doc.querySelector('c[r="'+col+(order.indexOf(labels[i])+2)+'"]')
    if(!a||(a.getAttribute('t')==='s'?ss[+a.textContent]?.textContent:a.textContent)!==labels[i])throw Error('기준 항목 위치가 다릅니다.')
   }
   if(custom&&!scan.selected)throw Error('선택 기록이 있는 새 판본을 만드세요.')
   let xmlText=text(z[sheet])
   scan.row.forEach((v,i)=>{
    const cell=dest[i],el=i<2?'t':'v'
    if(custom&&!scan.selected.includes(i))return
    const source=doc.querySelector('c[r="'+cell+'"]')
    if(!source||source.querySelector('f'))throw Error('대상 셀 누락 또는 수식 포함 · 반영 중지')
    const match=xmlText.match(new RegExp('<c (?=[^>]*r="'+cell+'")([^>]*?)(?:/>|>[\\s\\S]*?</c>)'))
    if(!match)throw Error('지원하지 않는 양식입니다.')
    const attr=match[1].replace(/\bt="[^"]*"/,'')
    if(!/^[0-9A-Z]+$/.test(v))throw Error('값 형식 오류')
    const body=i<2?'t="inlineStr"><is><t>'+v+'</t></is>':'t="n"><v>'+v+'</v>'
    xmlText=xmlText.replace(match[0],'<c '+attr+' '+body+'</c>')
   })
   z[sheet]=new TextEncoder().encode(xmlText)
   const check=xml(z[sheet])
   const formulas=doc.querySelectorAll('f')
   if(formulas.length!==check.querySelectorAll('f').length||[...formulas].some((v,i)=>v.textContent!==check.querySelectorAll('f')[i].textContent))throw Error('수식 변경 감지')
   const parts=Object.keys(z).filter(k=>/^xl\/(charts|drawings|worksheets)\//.test(k)&&k!==sheet)
   const bytes=zipSync(z),outParts=unzipSync(bytes)
   for(const key of parts)if(!outParts[key]||outParts[key].length!==z[key].length||z[key].some((b,i)=>b!==outParts[key][i]))throw Error('차트 또는 시트 변경 감지')

   for(const c of doc.querySelectorAll('c')){
    const ref=c.getAttribute('r'),i=dest.indexOf(ref)
    const after=check.querySelector('c[r="'+ref+'"]')
    if(!after||after.getAttribute('s')!==c.getAttribute('s'))throw Error('서식 변경 · 저장 중지')
    if(i>=0&&(!custom||scan.selected.includes(i))){if(after.textContent!==String(scan.row[i]))throw Error('선택값 불일치')}
    else if(after.textContent!==c.textContent)throw Error('미선택 셀 변경 · 저장 중지')
   }
   $('#progress').textContent='선택값·미선택 셀·서식 대조 완료 · 수식 '+check.querySelectorAll('f').length+'개, 차트 '+Object.keys(z).filter(k=>/^xl\/charts\/chart\d+\.xml$/.test(k)).length+'개. 계산 결과·차트 갱신은 엑셀에서 확인하세요.'
   const a=document.createElement('a');a.download='review-V'+scan.rev+'.xlsx';a.href=URL.createObjectURL(new Blob([bytes]));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  if(scan){$('#write').hidden=!!scan.target;$('#writeOriginal').hidden=!scan.target}
  if(scan)for(const k of ['write','writeOriginal'])$('#'+k).onclick=()=>write(k==='writeOriginal').catch(err=>warn(err.message))
  return
 }
 const [data,t3,stats]=await Promise.all([get('qd/load'),get('t3/list'),get('ux/info')])
 const active=sessionStorage.getItem('qd.active.'+c.health.storageId+'.'+(c.health.pilot||'visit'))
 const j=active&&data.records.some(r=>r.ref===active)&&data.job?.ref!==active?(await get('qd/load',{ref:active,caseOnly:true})).job:data.job
 const jobs=data.records,teams=(t3.rows||[]).map(x=>({...x,...JSON.parse(x.summary)}))
 const late=teams.filter(x=>(x.next?.follow||[]).some(f=>!f.closed&&f.due&&f.due<day())||(!['종료','중단','취소','정상 종료','후속 관리 중'].includes(x.stage)&&[...(x.audit?.dues||[]),x.next?.due].some(d=>d&&d<day())))
 const due=book.filter(x=>x===book.findLast(y=>y.key===x.key)&&changed(x))
 const lanes=[
 ['1조 시장·전망',j?j.ref+' V'+j.rev+' · '+j.state:'시장 근거 선택',j&&['구매 인계','검토 완료','수신 완료'].includes(j.state)?'handover':j?.draft?'reportdesk':j?'forecast':'marketlab',jobs.filter(x=>x.state==='검토 대기').length+'건 검토 대기'],
 ['2조 구매 문서',!ok?'인계본 변경 · 재인계 필요':current?buy.id+(remote?' 인수 완료':' 실습 검토 완료'):diff().length+'곳 불일치 · 대조','2',s.receipt?.id||'분기 수신본 미연결'],
 ['3조 후행주기',teams.length+'건 · 검토 요청 '+teams.filter(x=>x.stage==='검토 요청').length+'건','team3',late.length+'건 기한 경과 · 회신 확인'],
 ['4조 통합 대장',latest?latest.key+' V'+latest.rev:'대장 등록','ledger',due.length+'건 상위 변경 · 재검토'],
 ['5조 문서 판독',scan?'검토본 V'+scan.rev:'예제 판독 시작','scan',scan?.file||'PDF · 이미지 · XLSX']]
 const cards='<div class="teams">'+lanes.map(([name,status,path,hint])=>`<a href="#${path}"><b>${name} ↗</b>${e(status)}<small>${e(hint)}</small></a>`).join('')+'</div>'
 const chain=section('연결한 판본',`<p>분기　${e(s.receipt?.id||'수신 대기')}　·　구매　${e(buy?buy.id+' ← '+buy.source:'승인 대기')}　·　대장　${e(latest?latest.key+' V'+latest.rev+' ← '+latest.origin:'등록 대기')}</p>
 ${due.map(x=>`<p>재검토 · ${e(x.key)} V${x.rev} (${e(x.origin)})</p>`).join('')}
 ${!ok||buy&&!current||due.length?'<p class="alert">현재 인계·구매·장부의 근거를 재확인하세요. 변경된 판본의 재사용이 제한됩니다.</p>':''}
 <div class="upActions"><a href="#results">판단 검색·사후평가·업무성과 →</a><a href="#handover">수신 확인 →</a></div>`)
 if(page==='common'){fill('<div class="spread"><h2>조별 다음 업무</h2><a class="btn" href="#relay">서버 저장·업무 인계 →</a></div>'+cards+chain);return}
 const records=s.measures||[],scores=s.matches||[]
 const past=`<p>판단 당시 확보된 공표본만 대조합니다. 이 실습은 분기표 한 판본만 보유하므로 발표 전에는 이전 분기까지 포함한 해당 표 전체를 제외합니다.</p>
 <label>평가 기준일 (한국시간)<input type="date" id="asDate" max="${e(data.data.asof)}" value="${e(data.data.asof)}"></label><div class="upActions"><button id="beforeQ">분기표 발표 전날</button><button id="onQ">발표 당일</button></div><div id="asResult" role="status"></div>`
 const decision=j?.decisions?.umo
 const lookup=section('판단 검색과 참고 사례',`<p>현재 열람할 수 있는 분기 업무에서 같은 품목과 판단 유형을 우선 표시합니다.</p><div class="upActions"><input id="keyword" placeholder="예: 보류, 정광, 단위"><button id="lookup">사례 찾기</button></div><div id="hits"></div>`)
 const replay=section('1조 합성 분석 재현',`<p>공개 분기표 발표일 ${e(data.data.sources.Q[1])} · 자료 고정일 ${e(data.data.asof)}. 완료된 분기만 기존 관측과 비교합니다. 미래 실적은 집계에서 제외합니다.</p><button id="rerun">원본 분석 12개 조합 다시 검산</button><div id="comparison"></div>`)
 const times=JSON.parse(sessionStorage.getItem(timing(c.health))||'{}')
 const split=JSON.parse(sessionStorage.getItem(timing(c.health)+'.split')||'{}')
 const done=allPass.filter(r=>r.stage==='종결'),allEvents=allPass.flatMap(x=>x.events)
 const costs=new Map(done.filter(x=>x.kind==='구매'&&x.basis&&Number.isFinite(x.nano)).map(x=>[x.basis,x.nano]))
 const elapsed=done.map(x=>(Date.parse(x.events.at(-1).time.replace(' ','T')+'+09:00')-Date.parse(x.events[0].time.replace(' ','T')+'+09:00'))/60000).filter(Number.isFinite)
 const cohortTable=section('업무 유형별 실증 비교', ['실습','시험','현업 실증','구분 전'].map(k=>{
    const list=allPass.filter(r=>(r.cohort||'구분 전')===k),completed=list.filter(r=>r.stage==='종결')
    const overdue=completed.filter(r=>r.due&&r.events.at(-1).time.slice(0,10)>r.due)
    const fees=new Map(completed.filter(x=>x.basis&&Number.isFinite(x.nano)).map(x=>[x.basis,x.nano]))
    return '<p><b>'+k+'</b> · '+list.length+'건 / 종결 '+completed.length+'건 / 지연 종결 '+overdue.length+'건 / 반려·재작업 '+list.flatMap(r=>r.events).filter(v=>['return','disagree','revise'].includes(v.op)).length+'회 / 근거별 중복 제외 비용 '+(fees.size?num([...fees.values()].reduce((x,y)=>x+y,0)*1327.7/1e9)+'원':'미집계')+'</p>'
 }).join('')+'<small>시험용 과거 기한은 현업 실적과 분리합니다. 같은 자료의 비용은 각 구분에서 한 번 집계합니다.</small>')
 const samples=(s.scan5||[]).filter(x=>x.evaluation)
 const accuracy=section('판독 실증 · 원문 정답을 제공한 반영본', [...new Set(samples.map(x=>x.evaluation.mode))].map(mode=>{
   const set=samples.filter(x=>x.evaluation.mode===mode),n=set.length*4,bad=set.reduce((n,x)=>n+x.evaluation.wrong.length,0),errors=set.reduce((n,x)=>n+x.evaluation.selectedWrong.length,0)
   return '<p>'+e(mode)+' · 판독 '+n+'항목 / 일치 '+num(100*(n-bad)/n)+'% · 오인식 '+num(100*bad/n)+'% · 오반영 '+errors+'건</p>'
 }).join('')||'평가한 판독본 없음')
 const closure=section('종결과 영향 해소 · 현재 열람 범위', ['구매','대장','후속','판독'].map(k=>{
   const a=done.filter(x=>x.kind===k),re=a.filter(x=>x.previous),changed=allPass.filter(x=>x.kind===k&&x.impact&&!x.supersession)
   const mins=rows=>rows.length?num(rows.reduce((n,x)=>n+(Date.parse(x.events.at(-1).time.replace(' ','T'))-Date.parse(x.events[0].time.replace(' ','T')))/60000,0)/rows.length)+'분':'표본 없음'
   return '<p>'+k+' · 종결 '+a.length+'건 / 평균 '+mins(a)+' · 재종결 '+re.length+'건 / 평균 '+mins(re)+' · 반려 경험 '+a.filter(x=>x.events.some(t=>['return','disagree','revise'].includes(t.op))).length+'건'+(k==='구매'?' · 전체 완료 '+a.filter(x=>x.chain?.complete).length+'건':'')+(changed.length?' · 대체 종결 '+changed.filter(x=>x.resolution==='대체 종결').length+'/'+changed.length:'')+'</p>'
 }).join('')+'<small>시험 포함 · 대기시간 포함 경과시간이며 실제 근무시간과 다를 수 있습니다.</small>')
 const reads=Object.entries(JSON.parse(sessionStorage.getItem('readRates.'+c.health.storageId)||'{}'))
 const results=closure+section('이 탭의 판독 성공률 · 단일 파일',reads.map(([k,[yes,no]])=>'<p>'+e(k)+' · 4개 값 판독 '+yes+'/'+(yes+no)+'건 ('+num(yes*100/(yes+no))+'%) · 실패 '+no+'건</p>').join('')||'기록 없음')+accuracy+cohortTable+section('전체 인계 기록 · 시험 포함',`<p>종결 ${done.length} / ${allPass.length}건 · 평균 경과 ${elapsed.length?num(elapsed.reduce((a,b)=>a+b,0)/elapsed.length)+'분':'표본 없음'} · 반려 ${allEvents.filter(x=>x.op==='return').length}건 · 보완 ${allEvents.filter(x=>x.op==='revise').length}건</p><p>종결된 구매의 분기 근거당 AI 비용 · ${costs.size?num([...costs.values()].reduce((a,b)=>a+b,0)*1327.7/1e9/costs.size)+'원':'표본 없음'} (같은 근거 중복 제외, 단가 확인 ${costs.size}건)</p>`)
 const comparison=section('동일 과제 전후 비교',records.length?records.map(m=>'<p>'+e(m.case)+' · '+e(m.team)+' · '+num(m.t0-m.t1)+'분 절감 · 수정 '+num(m.r1-m.r0)+'건 / 누락 '+num(m.m1-m.m0)+'건 변화</p>').join(''):'직접 측정값을 등록하세요.')
 const finalAI=done.filter(x=>x.kind==='구매'&&x.sourceAI?.models?.some(m=>m.startsWith('gpt-')))
 const screening=section('유료 근거가 있는 구매 종결본',finalAI.length?`<p>종결본 ${finalAI.length}건 · 재작업 없이 종결 ${num(100*finalAI.filter(x=>!x.events.some(t=>t.op==='resend')&&!x.previous).length/finalAI.length)}% (반려 재제출·정정 없이 종결한 비율) · 최초 보류 후 재검증 ${finalAI.filter(x=>x.sourceAI.first).length}건</p><small>초안 채택률은 아래 담당자 선택 기준입니다.</small>`:'대상 기록 없음')
 const decisions=done.filter(r=>r.kind==='구매'&&r.sourceAI?.adoption&&!r.previous),adoption=section('AI 초안 채택 · 검토자 응답',decisions.length?`<p>채택 ${num(100*decisions.filter(r=>r.sourceAI.adoption==='채택').length/decisions.length)}% · 수정 채택 ${decisions.filter(r=>r.sourceAI.adoption==='수정 채택').length}건 · 응답 ${decisions.length}건</p>`:'응답 없음')
 const measure=adoption+results+comparison+screening+section('실측 · 이 탭의 화면 체류 시간',Object.entries(times).map(([k,v])=>`<p>${e(k)}　${Math.round(v/1000)}초 · 활동 추정 ${Math.round((split[k]||0)/1000)}초 / 비활동 추정 ${Math.max(0,Math.round((v-(split[k]||0))/1000))}초</p>`).join('')+'<small>탭이 보인 시간 중 입력 뒤 최대 30초를 활동으로 추정합니다. 읽는 시간과 서버 대기는 분리되지 않습니다. 수동 비교값과 구분합니다.</small><p>조건 수정 '+(s.counter.fixes||0)+'곳 · 선택 반영 '+(s.scan5||[]).reduce((n,x)=>n+x.changes.length,0)+'칸 · 인계 검토 반려 '+teams.reduce((n,x)=>n+(+x.returns||0),0)+'회</p>')
 const summary=section('부서장 보기 · 현재 열람 범위',`<p>분기 수신 완료 ${jobs.filter(x=>x.state==='수신 완료').length} / ${jobs.length}건 · 후행주기 보완 요청 중 ${teams.filter(x=>x.stage==='보완 요청').length}건 · 누적 반려 ${teams.reduce((n,x)=>n+(+x.returns||0),0)}회 · 구매 불일치 ${diff().length}곳</p><p>일일 잔여 ${stats.remaining}회 · 최근 업무당 평균 추정액 (1달러 1,327.7원)</p>${['quarter','team3'].map((k,i)=>`<p>${i?'후행주기':'분기 보고서'}　${+stats[k]?.n?(stats[k].price*1327.7/1e9).toFixed(2)+'원 / '+stats[k].n+'건 기준':'표본 없음'}</p>`).join('')}<a href="#cost">관리자 비용 상세 ↗</a>`)
 const input=(k,l)=>`<label>${l}<input name="${k}" type="number" min="0" max="100000" required></label>`
 fill(head('업무성과와 판단 기록')+cards+summary+chain+measure+lookup+replay+section('정광 전망 사후평가 · USD/lb',`${past}<small>계산 가정의 검산이며 아래 교육용 사후 기록과 별도입니다.</small>
 ${decision?.value!=null?`<form id="score"><p>${e(j.ref)} V${j.rev} · ${e(data.data.products.umo.target)} 교육 전망 ${decision.value} USD/lb</p><label>대조 실적 (합성 연습)<input type="number" min="0.01" max="99999" step="0.00001" required name="actual"></label><label>근거와 차이 원인<input name="note" minlength="4" required maxlength="140"></label><button>오차 기록</button></form>`:'<a href="#forecast">정광 판단값을 먼저 저장하세요.</a>'}
 ${scores.map(x=>`<p>${e(x.id)} · ${x.plan} → ${x.actual} · 절대 오차 ${num(Math.abs(x.plan-x.actual))} · ${e(x.note)}</p>`).join('')}`)+section('동일 과제 비교 · 직접 측정값',`<form id="measure"><label>대상 업무<select name="team">${lanes.map(x=>'<option>'+x[0]+'</option>').join('')}</select></label><label>사례 번호<input required name="case" maxlength="50"></label><div class="upGrid">${['기존','MVP'].map((l,i)=>'<div>'+input('t'+i,l+' 소요 분')+input('r'+i,'수정 횟수')+input('m'+i,'누락 건수')+'</div>').join('')}</div><button>전후 비교 저장</button></form>${records.map(x=>`<p>${e(x.team)} · ${e(x.case)} · ${x.t0} → ${x.t1}분 (단축률 ${num(100*(1-x.t1/x.t0))}%) · 수정 ${x.r0} → ${x.r1} · 누락 ${x.m0} → ${x.m1}</p>`).join('')}<a href="#field">실증함 자동 계측 보기 ↗</a>`))
 const asDate=$('#asDate'),asResult=$('#asResult')
 let ticket=0
 async function asOf(){
  const t=++ticket;asResult.textContent='기준일 조회 중…'
  try{
   const r=await get('qd/asof',{date:asDate.value})
   if(t!==ticket)return
   asResult.innerHTML=`<p>${e(r.day)} 사용 가능 · ${Object.entries(r.available).map(([k,[n,d]])=>e(k+' '+n+' ('+d+')')).join(' / ')||'없음'}</p><p>미발표 제외 · ${e(Object.keys(r.waiting).join(', ')||'없음')}</p>`+
     (r.history.length?'<b>완료 분기별 절대 오차 · USD/lb</b>'+r.history.map(([q,v,x,y])=>`<p>${e(q)} 관측 ${v} · 직전 분기 유지 ${x} / 추세 반영 ${y}</p>`).join(''):'분기표 미발표 · 관측과 오차 계산 보류')
   asResult.dataset.date=r.day
  }catch(err){if(t===ticket)asResult.textContent=err.message}
 }
 asDate.onchange=asOf
 $('#onQ').onclick=()=>{asDate.value=data.data.sources.Q[1];asOf()}
 $('#beforeQ').onclick=()=>{asDate.value=new Date(Date.parse(data.data.sources.Q[1])-86400000).toISOString().slice(0,10);asOf()}
 asOf()
 $('#rerun').onclick=async()=>{
  try{
   const r=await get('qd/replay')
   $('#comparison').innerHTML=`<h3>원본 지표 일치 ${r.checks.filter(x=>x.ok).length} / ${r.checks.length}</h3><p>1조 합성 표본외 예측열에서 다시 산출한 평균제곱근오차(RMSE)입니다. 방향 평가는 1조 08번 코드의 변동폭 0.005 초과 기준입니다. 제외 항목은 재학습과 실가격 예측입니다.</p>`+
    r.checks.map(x=>`<p>${e(x.name)} · ${x.months}개월 · ${x.n}건 · 기준 ${x.base.toFixed(6)} / 뉴스 반영 ${x.full.toFixed(6)} · 원본 ${x.expected.toFixed(6)} · 변동월 ${x.moved}건 방향 일치 ${(100*x.hit).toFixed(1)}% / 원본 ${(100*x.expectedHit).toFixed(1)}% · ${x.ok?'일치':'재확인'}</p>`).join('')
  }catch(err){warn(err.message)}
 }
 if(!edit())root.querySelectorAll('form button').forEach(b=>b.disabled=true)
 if($('#score'))$('#score').onsubmit=ev=>{
  ev.preventDefault();if(!edit())return
  const f=ev.target.elements
  s.matches=[...scores,{id:j.ref+' V'+j.rev,plan:decision.value,actual:+f.actual.value,note:f.note.value}];rerun()
 }
 $('#measure').onsubmit=ev=>{
  ev.preventDefault();if(!edit())return
  const x=Object.fromEntries(new FormData(ev.target))
  if(+x.t0===0)return warn('기존 소요 시간은 0보다 커야 합니다.')
  s.measures=[...records,x];rerun()
 }
 $('#lookup').onclick=async()=>{
  const key=$('#keyword').value.trim(),hits=$('#hits')
  hits.textContent='조회 중…'
  try{
   const res=await get('qd/history')
   const rows=res.items.filter(x=>Object.values(x).join(' ').includes(key))
   rows.sort((a,b)=>Number(b.mode===decision?.mode)-Number(a.mode===decision?.mode))
   hits.innerHTML=rows.map(x=>`<p><b>${e(x.id)} · ${e(x.product)} · ${e(x.mode)}</b>　${e(x.reason)}<br>반대 근거 · ${e(x.against)}</p>`).join('')||'기록 없음'
  }catch{hits.textContent='조회할 수 없습니다.'}
 }
}
