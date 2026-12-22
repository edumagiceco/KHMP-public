import {e,extract,download,sheet,hwpx} from './files.js'
import {impact,complete} from './flow.js'
const $=k=>document.querySelector(k)
const append=(root,html)=>root.insertAdjacentHTML('beforeend',html)
export function purchasePanel(root,{s,card,input,table,val,toast}){
 $('article [data-k=volume]').closest('.upGrid').insertAdjacentHTML('beforebegin',input('buySeries','구매 업무번호 · 새 건은 새 번호로 등록',s.buy.at(-1)?.series||'기존 구매'))
 const keys=['수량','마감일','통화','인도일','추진 배경','검토 이력','기준과 예외','협의 의견','제출 서류','검토 일정','붙임','상위 판본','근거 문안','수정 사유','구매 판본']
 const targets=['추진안·안내서·조건표','추진안·안내서·조건표','추진안·안내서·조건표','추진안·안내서·조건표','추진안·결재','추진안·대비표','추진안·안내서','추진안·결재','추진안·안내서','안내서·결재','추진안·안내서','원본 보고서','시장 근거','대비표','문서 묶음']
 append(root,card('2조 · 15개 대응 항목', '<p>발표 기준 예시입니다. 사내 양식별 적용 여부는 별도 확인하세요.</p><button id="cross">현재 입력 대조</button><div id="crossRows"></div><label>수정 문서 대조 · 등록 자료<select id="external"><option value="">HWPX 등 선택</option>'+s.docs.map(x=>'<option value="'+x.id+'">'+e(x.name)+'</option>').join('')+'</select></label><div id="externalResult"></div>'))
 const values=()=>{const b=s.buy.findLast(x=>x.series===val('buySeries')),r=s.reports.find(x=>x.id===$('#purchaseSource').value)
 return [...['volume','limit','money','delivery'].map(val),...Array.from(document.querySelectorAll('[data-section]'),x=>x.value),r?.id,r?.title,val('reason'),b?.id]}
 $('#cross').onclick=()=>{$('#crossRows').innerHTML=table(['항목','입력','문서'],values().map((v,i)=>[keys[i],v||'미입력',targets[i]]))}
 $('#external').onchange=()=>{
 const doc=s.docs.find(x=>x.id===$('#external').value)
 if(!doc)return
 const chunks=doc.lines.join('\n').replace(/\s+/g,' ')
 const diffs=values().slice(0,11).map((v,i)=>[keys[i],v||'미입력',v&&chunks.includes(v)?'문자열 존재':'원문 재확인'])
 $('#externalResult').innerHTML='<p>단순 문자열 포함 검사입니다. 단위·문맥은 직접 확인하세요.</p>'+table(['항목','대조값','등록 문서'],diffs)+'<pre>'+e(chunks)+'</pre>'
 }
}
export function ledgerPanel(root,{s,table,card}){
 const hist=s.ledger4,changes=hist.map((x,i)=>{
 const prev=hist.slice(0,i).findLast(v=>v.key===x.key)
 return [x.code,x.period,x.rev,x.origin,x.link||'직접 입력',prev?['plan','actual','need','opening','claimed','expected'].map((k,j)=>prev[k]!==x[k]?['계획','실적','소요','기초','청구','대조액'][j]+' '+prev[k]+'→'+x[k]:'').filter(Boolean).join(', ')||'기준·사유 변경':'최초']
 })
 const box=document.createElement('div');root.append(box)
 const update=()=>{box.innerHTML=card('원장별 변경 이력과 회신',table(['번호','분기','판본','위치','구매','변경'],changes.map((x,i)=>x.concat([])))+table(['업무','상위','진행','영향'],s.jobs.filter(x=>x.kind==='대장').map(x=>[x.key,x.parentInfo?.key||'직접',x.stage,impact(s).includes(x)?'재검토':'인계함 확인']))+'<a href="#results">전체 대장 엑셀 저장 →</a>')}
 update()
 const obs=new MutationObserver(()=>{if(!box.isConnected)return obs.disconnect();if(s.ledger4!==hist){obs.disconnect();box.remove();ledgerPanel(root,{s,table,card})}})
 obs.observe(root.querySelector('.fv'),{childList:true})
}
export function scanPanel(root,{s,card,table,save,toast}){
 const panel=document.createElement('div');root.append(panel)
 const draw=()=>{
 const samples=s.scan5.filter(x=>x.evaluation)
 panel.innerHTML=card('4항목 양식 보관함 · UNIT / PERIOD / COUNT / DAYS','<p>위 항목 대응에서 열과 순서를 설정한 후 저장하세요. 선택한 양식은 다음 판독부터 적용합니다.</p><input id="layoutName" placeholder="양식명"><button id="keepLayout">현재 양식 저장</button>'+ (s.layouts||[]).map((x,i)=>'<button data-layout="'+i+'">'+e(x.name)+' 불러오기</button>').join(''))+card('정답을 제공한 판독본',table(['판본','문서','일치','오인식','오반영'],samples.map(x=>[x.rev,x.file,(4-x.evaluation.wrong.length)+'/4',x.evaluation.wrong.length,x.evaluation.selectedWrong.length]))+'<p>수동 정정 '+s.scan5.filter(x=>x.manual).length+'건 · 정답 미입력 자료는 정확도 집계에서 제외</p>')
 $('#keepLayout').onclick=()=>{
 const name=$('#layoutName').value.trim(),order=$('#mapOrder').value.toUpperCase().split(',').map(v=>v.trim())
 if(!name||order.slice().sort().join()!=='COUNT,DAYS,PERIOD,UNIT')return toast('양식명과 네 항목을 확인하세요.')
 s.layouts=[...(s.layouts||[]).filter(x=>x.name!==name),{name,order:order.join(),col:$('#layout').value}];save();draw()}
 panel.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{const item=s.layouts[b.dataset.layout];$('#layout').value=item.col;$('#mapOrder').value=item.order;$('#saveMap').click();toast('대응표를 적용했습니다. 원본을 다시 불러오세요.')})
 }
 draw()
 let prev=s.scan5;const obs=new MutationObserver(()=>{if(!panel.isConnected)return obs.disconnect();if(prev!==s.scan5){prev=s.scan5;draw()}})
 obs.observe(root.querySelector('.fv'),{childList:true})
}
export function peoplePanel(root,{s,card,input,save,toast,table}){
 const box=$('[data-k=name]').closest('.upGrid')
 box.insertAdjacentHTML('beforebegin',input('contactId','인물 식별번호 · 동명이인은 별도 번호','')+'<label>명함 판독 · 이름과 연락처는 직접 대조하세요<input id="businessCard" type="file" accept=".jpg,.png,.jpeg,.pdf"></label><select id="contactLang"><option value="eng">영문</option><option value="kor">한글</option></select><pre id="contactText"></pre><p id="duplicates"></p>')
 $('#businessCard').onchange=async ev=>{
 const t=$('#contactText'),f=ev.target.files[0];if(!f)return
 t.textContent='판독 중';const result=await extract(f,m=>t.textContent=m,$('#contactLang').value);t.textContent=result.lines.join('\n')
 const candidates=s.people.filter(x=>t.textContent.toLowerCase().includes(x.name.toLowerCase())||t.textContent.toLowerCase().includes(x.org.toLowerCase()))
 $('#duplicates').textContent='기존 면담 일치 후보 · '+(candidates.map(x=>[x.name,x.org,x.met,x.contactId].join(' / ')).join(', ')||'없음')
 }
 const name=$('[data-k=name]')
 name.oninput=()=>{$('#duplicates').textContent='이름 유사 후보 · '+s.people.filter(x=>name.value.trim()&&x.name.toLowerCase().includes(name.value.trim().toLowerCase())).map(x=>x.name+' / '+x.org+' / '+(x.contactId||x.name)).join(', ')}
 const ids=[...new Set(s.people.map(x=>x.contactId||x.name))]
 append(root,card('인물별 브리핑 · 소속 이력',ids.map(id=>{
 const list=s.people.filter(x=>(x.contactId||x.name)===id).sort((a,b)=>b.met.localeCompare(a.met))
 return '<details><summary>'+e(id+' · '+list[0].name+' / '+list[0].org+' · '+list.length+'회')+'</summary>'+table(['면담일','소속','주요 기록','후속일'],list.map(x=>[x.met,x.org,x.memo,x.due]))+'</details>'
 }).join('')||'이력이 없습니다.'))
}
export function stats(root,{s,card,table,save,render,input,val,toast}){
 const t=s.jobs,groups=[...new Set(t.map(x=>x.kind))]
 const tasks=s.reports.filter(x=>x.tasks?.length)
 append(root,card('업무별 성과 · 내 PC 기준',table(['업무','발신·수신','종결','반려 경험','미회신','완료 확인'],groups.map(k=>{
 const a=t.filter(j=>j.kind===k)
 return [k,a.length,a.filter(j=>j.stage==='종결').length,a.filter(j=>j.events.some(t=>t.action==='반려')).length,a.filter(j=>j.owner===s.user&&j.stage==='검토 요청').reduce((n,j)=>n+j.reviewers.length-j.votes.length,0),a.filter(j=>complete(s,j)).length]}))+
 '<div class="upGrid">'+input('metricName','비교 과제')+input('manual','기존 작업 시간(분)','','number')+input('assisted','사용 후 시간(분)','','number')+'</div><button id="metrics">동일 과제 실측 등록</button>'+table(['과제','기존','사용 후','단축률'],(s.times||[]).map(x=>[x.name,x.before,x.after,((1-x.after/x.before)*100).toFixed(1)+'%'])))+
 card('3조 행정 기록 · 보고 당시 상태',table(['분기','업무번호','담당','진행','기한','회신 메모'],tasks.flatMap(x=>x.tasks.map(t=>[x.period,x.series,t.who,t.stage,t.due,t.note])))))
 $('#metrics').onclick=()=>{if(!val('metricName')||!val('assisted')||!(+val('manual')>0&&+val('assisted')>=0))return toast('시간과 비교 과제를 확인하세요.')
 ;(s.times??=[]).push({name:val('metricName'),before:+val('manual'),after:+val('assisted')});save();render()}
}
