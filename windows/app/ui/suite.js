import {purchaseDocs} from './assets/operations.js'
import {series,classify,carry,candidates,purchasePeriod} from './precision.js'
import {compareBody} from './assets/control.js'
import {marketRows,inspectCells,verifyCells,e,download,sheet,slides,template,hwpx} from './files.js'
import {complete,batch,proofGaps} from './flow.js'
const $=x=>document.querySelector(x)
const append=(root,str)=>root.insertAdjacentHTML('beforeend',str)
const opt=docs=>docs.map(x=>'<option value="'+x.id+'">'+e(x.name)+'</option>').join('')
const raw=x=>Uint8Array.from(atob(x.raw||office('original',x.id)),v=>v.charCodeAt(0))
export function compareFields(a,text){
 const hits=compareBody(a,text)
 return ['수량','마감일','통화','인도일'].map((name,i)=>{
 const found=[...new Set(hits.filter(t=>t.field===i).map(t=>t.value))]
 return {name,expected:a[i],found,status:!found.length?'누락':found.length>1?'혼재':found[0]===a[i]?'일치':'변경'}
 })
}
export function monthClose(s,period){
 const codes=new Map()
 for(const x of s.ledger4)if(x.period===period&&(!codes.has(x.code)||codes.get(x.code).rev<x.rev))codes.set(x.code,x)
 const rows=[...codes.values()]
 const open=rows.filter(x=>!x.origin?.trim()||!s.jobs.some(j=>j.key===x.key+' V'+x.rev&&j.kind==='대장'&&complete(s,j))).length
 const blocked=s.jobs.filter(j=>j.kind==='구매'&&j.owner===s.user&&(j.expected||s.jobs.some(t=>t.parent===j.id))&&
 (!purchasePeriod(j)||purchasePeriod(j)===period||s.jobs.some(t=>t.parent===j.id&&t.data.period===period)||rows.some(r=>r.link&&r.link===j.key))&&!complete(s,j))
 return {rows,blocked,open:open+blocked.length,total:rows.reduce((t,x)=>t+Number(x.actual),0),ready:!!rows.length&&open===0&&!blocked.length}
}
const blockedText=x=>x.blocked.map(j=>'상위 미완료 '+j.key+' 필수 '+j.expected+'건').join(' / ')
export function monthly(root,{s,card,table,save,toast}){
 const view=document.createElement('div')
 root.append(view)
 function draw(){
 const list=[...new Set([...s.ledger4.map(x=>x.period),...s.jobs.filter(j=>j.owner===s.user&&j.kind==='구매'&&j.expected).map(purchasePeriod).filter(Boolean)])].sort().reverse()
 view.innerHTML=card('분기 마감 · 현재 판본',list.map((p,i)=>{
 const x=monthClose(s,p),status=x.ready?'검토 충족':'마감 보류'
 const last=s.closings?.findLast(v=>v.period===p)
 return '<p>'+e(p)+' · '+x.rows.length+'개 원장 / 실적 '+x.total+' · 미확인 '+x.open+'건 · '+e(blockedText(x))+' '+status+' <button data-lock="'+i+'" '+(x.ready?'':'disabled')+'>마감본 저장</button></p>'+table(['원장','기준','실적','직전 마감 대비'],x.rows.map(t=>[t.code,'V'+t.rev,t.actual,last?.rows.find(a=>a.code===t.code)?.rev===t.rev?'동일':'신규·변경']))
 }).join('')+((s.closings||[]).map(x=>'<details><summary>'+e(x.period+' · '+x.at+' · '+x.user)+'</summary>'+table(['원장','판본','실적','출처'],x.rows.map(t=>[t.code,t.rev,t.actual,t.origin]))+'</details>').join('')||'<p>해당 분기 원장별 최신 판본이 종결돼야 마감할 수 있습니다.</p>'))
 view.querySelectorAll('[data-lock]').forEach(b=>b.onclick=()=>{const period=list[b.dataset.lock],x=monthClose(s,period);if(!x.ready)return toast('검토를 먼저 완료하세요.')
 ;(s.closings??=[]).push({period,rows:structuredClone(x.rows),at:new Date().toLocaleString('ko-KR'),user:s.user});save();draw()})
 }
 draw()
 const obs=new MutationObserver(()=>{if(!view.isConnected)return obs.disconnect();draw()})
 obs.observe(root.querySelector('.fv'),{childList:true})
}
export function parseSeries(lines){
 const out=[],errors=[],seen=new Set()
 for(const [i,row] of lines.trim().split(/\r?\n/).entries()){
  const [period,product,value,unit,...extra]=row.split(/[,\t]/).map(v=>v.trim())
  if(i===0&&['분기','period'].includes(period))continue
  const k=period+'|'+product
  if(!/^20\d\dQ[1-4]$/.test(period)||!product||!unit||!value||!Number.isFinite(+value)||extra.length||seen.has(k))errors.push(i+1)
  else {seen.add(k);out.push({period,product,value:+value,unit})}
 }
 return {out,errors}
}
export async function registered(root,{s,card,table,save,toast},ds){
 const eia=await(await fetch('assets/eia.json')).json()
 if(location.hash!=='#market')return
 const anchor=$('#newsHits')?.closest('section')
 if(!anchor)return
 anchor.insertAdjacentHTML('afterend',card('등록자료 분석 · 개인 업무 영역','<p>합성 모형과 별개로 집계합니다. 분기,품목,값,단위 순의 CSV, 첫 시트 A~D열 XLSX 또는 탭 구분 TXT를 선택하세요. 예시 2026Q4,지표A,105,점</p><select id="seriesDoc"><option value="">원문 선택</option>'+opt(s.docs.filter(x=>/\.(csv|txt|xlsx)$/i.test(x.name)))+'</select><button id="seriesCheck">검사 및 등록</button><div id="seriesRows"></div><details><summary>기사 분류사전 · 등록 원문 검색</summary><input id="keywords" value="'+e(s.keywords||'공급,계약,시장')+'"><button id="classify">쉼표 구분 사전 저장 및 분류</button><div id="events"></div></details>')+
 card('연도별 공개 통계와 합성 분석','<details><summary>미국 EIA 원전 사업자 구매 실적 · 2021~2025</summary>'+table(['연도','전체 구매량(천 lb)','평균가(달러/lb)'],eia.annual.map(([y,q,v])=>[y,q,(v/100).toFixed(2)]))+'<p>닷홈에 내장된 EIA 공개 자료의 고정 사본입니다. 전체 물량과 가격 보고 범위가 다를 수 있습니다.</p></details>'+
 Object.entries(ds.annual).map(([k,v])=>'<details><summary>합성 · '+e(k)+'</summary>'+table(['연도','변화율(%)','방향','기사 번호'],v.map(t=>[...t.slice(0,3),t[3].join(', ')]))+'</details>').join('')+
 '<button id="deck">분석 요약 PPTX 저장</button><label>합성 기사번호<input id="articleKey" placeholder="A00001"></label><p id="articleText"></p>'))
 const draw=()=>{
 const all=s.seriesData||[]
 $('#classify').onclick=()=>{s.keywords=$('#keywords').value.trim();save()
 const matches=classify(s.docs,s.keywords)
 $('#events').innerHTML='<p>전체 '+matches.length+'건 · 앞 200건</p>'+table(['자료','위치','분류','빈도','문맥'],matches.slice(0,200))}
 $('#seriesRows').innerHTML=table(['품목','단위','분기 수','최근','최근값','평균','최저','최고'],series(all.filter(x=>s.docs.some(t=>t.id===x.id))))+'<p>같은 분기는 마지막 등록값을 집계합니다.</p>'+table(['분기','품목','수치','단위','전기 대비','근거 상태'],all.map(x=>{
 const y=+x.period.slice(0,4),n=+x.period.at(-1),p=n===1?(y-1)+'Q4':y+'Q'+(n-1)
 const prev=all.findLast(v=>v.period===p&&v.product===x.product&&v.unit===x.unit&&s.docs.some(t=>t.id===v.id))
 return [x.period,x.product,x.value,x.unit,prev&&prev.value?((x.value/prev.value-1)*100).toFixed(2)+'%':'—',s.docs.some(t=>t.id===x.id)?x.name:'원문 누락']
 }))
 }
 $('#seriesCheck').onclick=()=>{const d=s.docs.find(x=>x.id===$('#seriesDoc').value);if(!d)return toast('자료를 지정하세요.')
 const {out,errors}=parseSeries(/\.xlsx$/i.test(d.name)?marketRows(raw(d)):d.lines.join('\n'));if(errors.length||!out.length)return toast('형식 또는 중복 행 확인 · '+errors.join(', '))
 if((s.seriesData||[]).some(x=>x.id===d.id))return toast('이미 등록한 파일입니다.')
 ;(s.seriesData??=[]).push(...out.map(x=>({...x,id:d.id,name:d.name})));save();draw()}
 draw()
 $('#articleKey').oninput=()=>{const row=ds.news[$('#articleKey').value.toUpperCase().trim()];$('#articleText').textContent=row?[row[0],row[8],ds.topics[row[1]],...ds.texts[row[1]]].join(' · '):'번호를 확인하세요.'}
 $('#deck').onclick=async()=>download('시장자료-요약.pptx',await slides(deckRows(eia,ds,s)))
}
export function deckRows(eia,ds,s){
 return [['미국 구매 실적 · EIA 고정 통계','연도 / 천 lb / 달러 per lb',...eia.annual.map(([y,q,v])=>[y,q,(v/100).toFixed(2)].join('   /   '))],['1조 합성 연간 분석',...Object.entries(ds.annual).flatMap(([name,rows])=>rows.slice(-2).map(r=>name+' · '+r[0]+' / '+r[1]+'%'))],['개인 등록자료 · 최근 7행',...(s.seriesData||[]).filter(t=>s.docs.some(d=>d.id===t.id)).slice(-7).map(x=>(x.period+' / '+x.product+' / '+x.value+' '+x.unit).slice(0,58))]]
}
export function documentTools(root,{s,card,table,val,toast}){
 append(root,card('등록 양식과 수정 문서','<p>문서의 한 텍스트 칸에 {{수량}}, {{마감일}}, {{통화}}, {{인도일}}, {{사유}}, {{문안 1}}~{{문안 7}}을 입력한 HWPX·XLSX를 자료함에 등록하세요. 최신 선택 업무의 저장값으로 복사본을 만듭니다.</p><select id="userForm">'+opt(s.docs.filter(x=>/\.(hwpx|xlsx)$/i.test(x.name)))+'</select><div class="upActions"><button id="mapDoc">외부 문서 항목 비교</button><button id="fillDoc">양식 복사본 저장</button></div><div id="mapResult"></div>'))
 const selected=()=>s.docs.find(x=>x.id===$('#userForm').value)
 $('#mapDoc').onclick=()=>{
 const doc=selected();if(!doc)return toast('양식 또는 수정본을 등록하세요.')
 const keys=['volume','limit','money','delivery'],changes=compareFields(keys.map(val),conditionLines(doc).join('\n'))
 $('#mapResult').innerHTML=table(['조건','편집 중','원문 후보','대조'],changes.map(x=>[x.name,x.expected,x.found.join(' / '),x.status]))+changes.map((x,i)=>x.status==='변경'?'<label><input type="checkbox" data-take="'+i+'"> '+e(x.name+' '+x.found[0])+'</label>':'').join('')+'<button id="applyEdit">선택한 값만 편집기에 반영</button>'
 $('#applyEdit').onclick=()=>{if(selected()!==doc)return toast('다시 비교하세요.');for(const el of root.querySelectorAll('[data-take]:checked')){
 const input=$('[data-k='+keys[+el.dataset.take]+']');input.value=changes[+el.dataset.take].found[0];input.dispatchEvent(new Event('input',{bubbles:true}))
 }toast('본문도 확인한 뒤 새 판본으로 저장하세요.')}
 }
 $('#fillDoc').onclick=async()=>{
 const doc=selected(),buy=s.buy.findLast(x=>x.series===val('buySeries'));if(!doc||!buy)return toast('저장된 구매 업무와 양식을 선택하세요.')
 const result=await template(raw(doc),doc.name.split('.').pop().toLowerCase(),Object.fromEntries(buy.table))
 if(confirm('적용 필드 · '+result.used.join(', ')+' / 원본의 다른 문구를 확인한 뒤 사용하세요.'))download(buy.id+'-'+doc.name,result.raw)
 }
}
export function carryTasks(s,series){
 const latest=s.reports.findLast(x=>x.category==='admin'&&x.series===series)
 return (latest?.tasks||[]).filter(t=>!t.who||!t.due||!t.note||t.stage!=='확인 완료').map(t=>({...t,from:t.from||latest.id}))
}
export function followPanel(root,{s,card,input,table,save,render,toast}){
 const list=s.reports.filter(x=>x.category==='admin'&&x.tasks?.length)
 const pending=list.filter(x=>!list.some(y=>y.follows===x.id))
 append(root,card('미결 이월 · 원본 이력 유지','<p>원본 행정 기록의 미처리 항목을 후속 판본으로 가져옵니다. 확인한 항목도 원본에 남습니다.</p>'+pending.map((r,i)=>'<details><summary>'+e(r.series+' / '+(r.period||'기간 미지정')+' · '+r.id)+'</summary>'+r.tasks.map((t,j)=>'<p>'+e((j+1)+' · '+(t.where||'기록')+' / '+t.stage+' · '+t.note)+'</p><div class="upGrid"><label>담당<input id="owner'+i+'-'+j+'" value="'+e(t.who)+'"></label><label>기한<input type="date" id="date'+i+'-'+j+'" value="'+e(t.due)+'"></label><label>상태<select id="step'+i+'-'+j+'">'+['미확인','요청','회신 접수','확인 완료'].map(a=>'<option '+(a===t.stage?'selected':'')+'>'+a+'</option>').join('')+'</select></label><label>회신·확인 근거<input id="proof'+i+'-'+j+'" value="'+e(t.note)+'"></label></div>').join('')+'<label>후속 확인 분기<input id="next'+i+'" placeholder="2027Q1"></label><button data-follow="'+i+'">후속 판본 저장</button></details>').join('')))
 root.querySelectorAll('[data-follow]').forEach(b=>b.onclick=()=>{
 const i=b.dataset.follow,r=pending[i],next=$('#next'+i).value
 if(!/^20\d\dQ[1-4]$/.test(next))return toast('확인 분기를 입력하세요.')
 const read=(tag,j)=>$('#'+tag+i+'-'+j).value.trim()
 const tasks=carry(r,next,r.tasks.map((t,j)=>({...t,who:read('owner',j),due:read('date',j),stage:read('step',j),note:read('proof',j),from:r.id})))
 if(tasks.some(t=>!t.who||!t.due||!t.note))return toast('담당·기한·근거가 필요합니다.')
 s.reports.push({...r,id:'R-'+crypto.randomUUID(),follows:r.id,title:r.series+' · 후속 확인 '+next,tasks,checkPeriod:next,lines:['원본　'+r.id,'기준 분기　'+r.period,'후속 분기　'+next,...tasks.map(t=>[t.where,'이전 '+t.priorStage+' '+t.previous,t.who,t.due,t.stage,t.note].join(' / '))]})
 save();render()})
}
export function customFields(s){
 const names=new Set(),cells=new Set()
 return s.trim().split('\n').map(row=>{
 const [name,type,cell,min='',max='',tab='']=row.split('|').map(t=>t.trim())
 if(!name||names.has(name)||!['문자','숫자','날짜','코드'].includes(type)||!/^([A-Z]{1,3})[1-9]\d{0,5}$/.test(cell)||cells.has(tab+'!'+cell)||[min,max].some(t=>t&&!Number.isFinite(+t))||min&&max&&+min>+max)throw Error('항목명·유형·범위와 중복 셀을 확인하세요.')
 names.add(name);cells.add(tab+'!'+cell);return {name,type,cell,min,max,tab}
 })
}
export function accepts(f,v){
 v=String(v??'').trim()
 if(!v)return false
 if(f.type==='숫자')return /^-?\d+(\.\d+)?$/.test(v)&&Number.isFinite(+v)&&(!f.min||+v>=+f.min)&&(!f.max||+v<=+f.max)
 if(f.type==='날짜')return /^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().startsWith(v)
 if(f.type==='코드')return /^[A-Z0-9_-]{1,40}$/.test(v)
 return v.length<=220
}
export function customPanel(root,{s,card,table,save,toast}){
 append(root,card('사용자 정의 판독 양식 · 자료함 연결','<p>한 행에 항목명 | 유형(문자·숫자·날짜·코드) | 셀 | 최솟값 | 최댓값 | 시트명 (생략 시 첫 시트). 원문에서 항목명 뒤 공백 또는 등호, 콜론 다음의 첫 값을 찾아 제안합니다. 여러 값이 있으면 직접 확인하세요.</p><input id="customName" placeholder="양식 이름"><textarea id="customSpec">담당부서|문자|B2\n확인일|날짜|B3\n건수|숫자|B4|0|99999</textarea><button id="storeMap">양식 저장</button><div id="stored"></div><div class="upGrid"><label>등록 원문<select id="mapSource">'+opt(s.docs)+'</select></label><label>대상 엑셀<select id="mapTarget">'+opt(s.docs.filter(x=>/\.xlsx$/i.test(x.name)))+'</select></label></div><button id="verifyMap">원문 XLSX와 대상 저장값 비교</button><button id="readMap">후보 대조</button><div id="customResults"></div>'))
 const stored=()=>{$('#stored').innerHTML=(s.custom||[]).map((t,i)=>'<button data-custom="'+i+'">'+e(t.name)+'</button>').join('');root.querySelectorAll('[data-custom]').forEach(b=>b.onclick=()=>{const t=s.custom[b.dataset.custom];$('#customName').value=t.name;$('#customSpec').value=t.spec;$('#customResults').innerHTML=''})}
 stored()
 $('#storeMap').onclick=()=>{const name=$('#customName').value.trim(),spec=$('#customSpec').value;customFields(spec);if(!name)return toast('양식명 입력')
 s.custom=[...(s.custom||[]).filter(x=>x.name!==name),{name,spec}];save();stored()}
 $('#verifyMap').onclick=()=>{
 const docs=['#mapSource','#mapTarget'].map(k=>s.docs.find(t=>t.id===$(k).value))
 if(docs.some(x=>!x?.name.toLowerCase().endsWith('.xlsx')))return toast('기준 엑셀과 대상 엑셀을 지정하세요.')
 const rows=verifyCells(raw(docs[1]),raw(docs[0]),customFields($('#customSpec').value))
 $('#customResults').innerHTML='<p>수식 재계산 전의 저장값입니다.</p>'+table(['시트','셀','대상','기준','형식','비교'],rows)
 }
 $('#readMap').onclick=()=>{
 const source=s.docs.find(t=>t.id===$('#mapSource').value),target=s.docs.find(t=>t.id===$('#mapTarget').value),spec=$('#customSpec').value
 if(!source||!target)return toast('원문과 대상 엑셀을 자료함에 등록하세요.')
 const list=customFields(spec),old=inspectCells(raw(target),list)
 $('#customResults').innerHTML=list.map((f,i)=>{
 const matches=candidates(source.lines,f)
 const hit=matches.length===1?matches[0]:null
 return '<label><input type="checkbox" id="sel'+i+'"> '+e(f.name+' → '+old[i].tab+'!'+f.cell+' 기존 '+old[i].value+' · '+(hit?hit.unit+'번째 원문 단위 · 원문 '+hit.raw:matches.length+'개 후보 · 직접 확인'))+'<input id="val'+i+'" value="'+e(hit?.value||'')+'"></label>'
 }).join('')+'<details><summary>원문 열기</summary><pre>'+e(source.lines.join('\n'))+'</pre></details><button id="applyMap">선택값 검증 후 복사본 저장</button>'
 $('#applyMap').onclick=async()=>{
 if($('#mapSource').value!==source.id||$('#mapTarget').value!==target.id||spec!==$('#customSpec').value)throw Error('다시 대조하세요.')
 const pairs=list.flatMap((f,i)=>$('#sel'+i).checked?[[f,$('#val'+i).value.trim()]]:[])
 if(!pairs.length||pairs.some(([f,v])=>!accepts(f,v)))return toast('선택 항목의 값과 형식을 확인하세요.')
 const {patchCells}=await import('./files.js')
 const bytes=patchCells(raw(target),pairs)
 if(confirm(pairs.map(([f,v])=>f.name+' '+old[list.indexOf(f)].value+' → '+v).join('\n')+'\n원문과 대조했습니까? 수식은 엑셀에서 재계산하세요.')){
 ;(s.customLog??=[]).push({at:new Date().toISOString(),source:source.id,target:target.id,pairs});save();download('검토-'+target.name,bytes)}
 }
 }
}
export function receivePanel(root,{s,card,table,toast,render}){
 const node=document.createElement('div')
 node.innerHTML=card('일괄 수신 · 새 요청과 회신','<label>전달받은 .ai4pm 파일 · 최대 100개<input type="file" id="inFiles" multiple accept=".ai4pm"></label><div id="batchView"></div>')
 root.firstElementChild.after(node)
 $('#inFiles').onchange=async ev=>{
  const files=[...ev.target.files]
  if(files.length>100||files.reduce((n,f)=>n+f.size,0)>64*1024*1024)return toast('100개 또는 총 64MB 이내로 나누세요.')
  const docs=[]
  for(const f of files){try{docs.push(office('open',await f.text()))}catch{docs.push(null)}}
  const current=office('read'),copy=JSON.parse(current)
  const result=batch(copy,docs)
  $('#batchView').innerHTML=table(['파일','판정','후속'],files.map((f,i)=>[f.name,result[i],['신규','갱신'].includes(result[i])?'적용 대상':result[i]==='중복'?'건너뜀':'원본·수신자·판본 확인']))+'<button id="acceptBatch">신규·갱신만 병합</button>'
  $('#acceptBatch').onclick=()=>{
   if(current!==office('read'))return toast('변경 사항이 있습니다. 다시 선택하세요.')
   office('write',JSON.stringify(copy));location.reload()
  }
 }
}
export function personId(list,name,org,explicit){
 if(explicit?.trim())return explicit.trim()
 const matches=list.filter(x=>x.name===name)
 if(matches.length)throw Error('동일 이름이 있습니다. 기존 인물번호 또는 구분할 새 번호를 입력하세요.')
 return 'C-'+crypto.randomUUID().slice(0,12)
}
export function trip(list,id){
 const entries=list.filter(x=>(x.contactId||x.name)===id).sort((a,b)=>a.met.localeCompare(b.met))
 if(!entries.length)throw Error('인물번호를 확인하세요.')
 const active=entries.filter(x=>x.due&&!x.done)
 return ['1. 면담 대상　'+entries.at(-1).name+' / '+entries.at(-1).org,'2. 인물번호　'+id,'3. 면담 이력　'+entries.length+'회',...entries.map(x=>[x.met,x.org,x.memo].join(' · ')),'4. 후속 조치　'+active.length+'건',...active.map(x=>x.due+' · '+x.memo)]
}
export function travelPanel(root,{s,card,save,render}){
 const ids=[...new Set(s.people.map(x=>x.contactId||x.name))]
 append(root,card('약속 이행과 출장보고서','<p>신규 인물은 자동 번호를 부여합니다. 기존 인물은 브리핑의 번호를 재사용하세요.</p>'+ids.map((k,i)=>'<button data-trip="'+i+'">'+e(k)+' 보고서</button>').join(' ')+s.people.map((p,i)=>p.due?'<p>'+e(p.name+' · '+p.due+' · '+p.memo)+' <button data-fulfil="'+i+'">'+(p.done?'다시 열기':'약속 완료')+'</button></p>':'').join('')))
 root.querySelectorAll('[data-fulfil]').forEach(b=>b.onclick=()=>{const x=s.people[b.dataset.fulfil];x.done=x.done?null:new Date().toISOString();save();render()})
 root.querySelectorAll('[data-trip]').forEach(b=>b.onclick=async()=>{const id=ids[b.dataset.trip];download('출장보고서-'+id+'.hwpx',await hwpx('출장 면담 보고서',trip(s.people,id)))})
}
export function indicators(s){
 const jobs=s.jobs.filter(x=>x.owner===s.user)
 const done=jobs.filter(x=>x.stage==='종결')
 const times=jobs.flatMap(j=>{
 const t=j.events[0],reply=j.events.find(x=>x.by!==j.owner)
 const diff=Date.parse(reply?.iso)-Date.parse(t?.iso)
 return diff>=0?[diff/60000]:[]
 })
 const duration=done.map(j=>(Date.parse(j.events.at(-1)?.iso)-Date.parse(j.events[0]?.iso))/60000).filter(x=>x>=0)
 const mean=a=>a.length?(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1)+'분':'측정 전'
 const rate=(n,d)=>d?(100*n/d).toFixed(1)+'%':'표본 없음'
 const accuracy=s.scan5.filter(x=>x.evaluation)
 return [['내 발신 업무',jobs.length],['종결률',rate(done.length,jobs.length)],['반려 경험',rate(jobs.filter(x=>x.events.some(v=>v.action==='반려')).length,jobs.length)],['재종결 경험',rate(done.filter(x=>x.events.some(v=>v.action==='재종결')).length,done.length)],['첫 회신 평균',mean(times)],['종결 경과 평균',mean(duration)],['오인식률 · 정답 표본',rate(accuracy.reduce((v,x)=>v+x.evaluation.wrong.length,0),accuracy.length*4)],['실측 절감(분)',(s.times||[]).reduce((n,t)=>n+t.before-t.after,0)]]
}
export function overview(root,{s,card,table}){
 root.insertAdjacentHTML('afterbegin',card('관리자용 지표 · 현재 PC에 병합된 발신 업무',table(['지표','결과'],indicators(s))+'<p>회신은 파일 병합 시각 기준입니다. 경과시간에는 대기가 포함되며 과거 시각이 없는 기록은 제외합니다.</p><button id="saveStats">현황 XLSX</button>'))
 $('#saveStats').onclick=async()=>download('업무성과.xlsx',await sheet([['지표','값'],...indicators(s)]))
}

// Validate the condition, current clauses and body separately from archived wording.
export function purchaseAudit(b){
 const a=b.table.slice(0,4).map(t=>t[1])
 const current=purchaseDocs({...b,lines:b.lines.slice(0,5)})
 return current.map(rows=>{
  const live=rows.slice(2).filter(t=>t&&!t.startsWith('제출 전 확인　')&&!t.startsWith('변경 이력　'))
  const part=live.concat(b.body).map(t=>compareFields(a,t))
  return a.map((v,i)=>{
   const hits=[...new Set(part.flatMap(r=>r[i].found))]
   if(hits.length>1)return '혼재 '+hits.join(' / ')
   if([part[0],part.at(-1)].some(r=>!r[i].found.length))return '누락'
   return hits[0]===v?'일치':'변경 '+hits[0]
  })
 })
}

export function conditionLines(doc){
 if(!/\.xlsx$/i.test(doc.name))return doc.lines
 return doc.lines.flatMap(x=>x.split(/\s+[A-Z]{1,3}\d+ /).slice(1).flatMap((t,i,a)=>{
  const k=t.trim(),v=a[i+1]?.trim()
  if(v&&/^(수량|Quantity|마감일|Deadline|Currency|통화|인도일|Delivery date)$/i.test(k)){
   const suffix=/^[\d,]+$/.test(v)?k==='수량'?'개':/^quantity$/i.test(k)?' units':'':''
   return [k+' '+v+suffix]
  }
  return [t]
 }))
}
