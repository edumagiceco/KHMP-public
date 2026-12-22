import {accuracy,gaps,waiting} from './precision.js'
import {e,download,sheet} from './files.js'
const $=q=>document.querySelector(q)
export function news(d,key='',rule='',overrides={}){
 const term=key.trim().toLowerCase()
 return Object.entries(d.news).reverse().flatMap(([id,a])=>{
  const codes=a[3].split(','),line=[id,a[0],a[8],d.topics[a[1]],a[3],a[4].join(' ')]
  if(rule&&!codes.includes(rule)||term&&!(line.join(' ')+' '+d.texts[a[1]]?.join(' ')).toLowerCase().includes(term))return []
  const score=codes.reduce((n,k)=>n+(d.rules[k]?.[2]||0)*Number(overrides[k]??d.rules[k]?.[3]??0),0)
  return [[...line,a[2],Number(score.toFixed(3))]]
 })
}
export function browse(root,d,{s,table,card,save}){
 root.insertAdjacentHTML('afterbegin',card('뉴스 아카이브 · 1조 합성 자료',`<div class="upGrid"><input type="search" id="newsQuery" placeholder="기사번호, 주제, 매체, 시설 ID"><select id="rule"><option value="">분류 규칙 전체</option>${Object.entries(d.rules).map(([id,a])=>'<option value="'+id+'">'+id+' · '+e(a[0])+'</option>').join('')}</select></div>
 <details><summary>규칙별 가중치 시험 · 원본 모형 유지</summary><p id="ruleInfo"></p><input type="number" step=".1" min="0" max="5" id="weight"><button id="applyRule">선택 규칙 반영</button></details>
 <div id="newsHits"></div><div class="upActions"><button id="priorNews">이전</button><button id="nextNews">다음</button><button id="newsOut">검색 결과 XLSX</button></div>`)+
 card('시차 및 무역통계 · 합성', '<details><summary>기존 시차 분석 36행 · 인과관계 추정 제외</summary>'+table(['항목','시차','상관','유의확률','표본'],d.lags.map(([k,h,v,p,n])=>[k,h,v.toFixed(3),p.toFixed(4),n]))+'</details><details><summary>가상국별 운송 통계</summary>'+table(['연도','출발 코드','도착 코드','수출 집계','수입 집계'],d.trade)+'</details>'))
 let list=[],offset=0
 const cols=['기사','날짜','출처','주제','규칙','시설','원점수','규칙 단순합']
 const show=()=>{$('#newsHits').innerHTML='<p>'+list.length+'건 · '+(list.length?offset+1:0)+'–'+Math.min(offset+10,list.length)+'</p>'+table(cols,list.slice(offset,offset+10));$('#priorNews').disabled=!offset;$('#nextNews').disabled=offset+10>=list.length}
 const search=()=>{const id=$('#rule').value;list=news(d,$('#newsQuery').value,id,s.weights);offset=0;show()
 $('#applyRule').disabled=!id;$('#weight').value=s.weights?.[id]??d.rules[id]?.[3]??'';$('#ruleInfo').textContent=id?'분류 '+d.rules[id][1]+' · 방향 '+d.rules[id][2]+' · 원 가중치 '+d.rules[id][3]:'분류를 선택하세요.'}
 $('#newsQuery').oninput=search;$('#rule').onchange=search;search()
 $('#applyRule').onclick=()=>{const x=$('#weight');if(x.value&&x.checkValidity()){(s.weights??={})[$('#rule').value]=+x.value;save();search()}}
 $('#priorNews').onclick=()=>{offset-=10;show()};$('#nextNews').onclick=()=>{offset+=10;show()}
 $('#newsOut').onclick=async()=>download('뉴스-검색결과.xlsx',await sheet([cols,...list]))
}
export const validQuarter=t=>/^20\d\dQ[1-4]$/.test(t)
export function forecast(root,d,{s,card,input,table,save,render,toast}){
 const list=s.forecasts||[]
 root.innerHTML='<h1>02 분기 가격전망</h1>'+card('품목별 판단과 사후평가','<p>공개·합성 실습용입니다. 모형 검산 및 합성 통계는 시장정보 분석에 있습니다.</p><div class="upGrid">'+input('qPeriod','기준 분기 (2026Q4)',s.draft.period||'')+'<label>품목<select data-k="productQ" id="productQ">'+Object.keys(d.months).map(k=>'<option '+(s.draft.productQ===k?'selected':'')+'>'+e(k)+'</option>').join('')+'</select></label>'+input('qValue','담당자 전망값','','number')+input('qUnit','단위')+'<label>처리<select id="decision"><option>채택</option><option>수정 채택</option><option>보류</option></select></label><label>근거<select id="qRef"><option value="">자료 선택</option>'+s.docs.map(x=>'<option value="'+x.id+'">'+e(x.name)+'</option>').join('')+'</select></label></div>'+input('qWhy','판단 근거 및 한계','','area')+'<button class="primary" id="saveQ">전망 판본 저장</button>')+
 card('판본별 기록 · 절대오차',list.map((x,i)=>'<details><summary>'+e(x.period+' '+x.product+' V'+x.rev+' · '+x.decision+' · '+(x.value??'—')+' '+x.unit)+'</summary><p>'+e(x.refName+' / '+x.why)+'</p>'+(x.value==null?'보류 항목은 보고서 수치에서 제외':table(['등록일','실제','절대오차'],x.actual.map(a=>[a.at,a.v,Math.abs(a.v-x.value).toFixed(3)]))+'<input type="number" placeholder="실적 입력" id="act'+i+'"><button data-actual="'+i+'">사후평가 추가</button>')+'</details>').reverse().join('')||'저장된 전망이 없습니다.')
 $('#saveQ').insertAdjacentHTML('beforebegin','<details><summary>추가 근거와 검토 상태</summary>'+s.docs.map(x=>'<label><input type="checkbox" data-refq="'+x.id+'"> '+e(x.name)+'</label>').join('')+'<label><input id="independent" type="checkbox"> 독립 검토 필수 (인계함) </label><label><input type="checkbox" id="qPending"> 검토 대기 · 보고서 반영 보류</label></details>')
 root.insertAdjacentHTML('beforeend',card('분기 업무판',table(['분기','품목','판본','판단','검토','실적 오차'],list.map(x=>[x.period,x.product,x.rev,x.decision,(x.refs||[{id:x.ref}]).every(t=>present(s,t.id))?x.review||'기존 기록':'근거 누락',x.actual.length?Math.abs(x.actual.at(-1).v-x.value).toFixed(3):'실적 없음']))+list.map((x,i)=>x.review==='검토 대기'?'<button data-qdone="'+i+'">'+e(x.period+' '+x.product+' V'+x.rev)+' 검토 기록</button>':'').join('')))
 root.insertAdjacentHTML('beforeend',card('실적 등록 판본별 사후평가',table(['품목','단위','건수','평균 절대오차','편향(전망−실적)','직전 실적 대비 방향 적중'],accuracy(list))))
 root.querySelectorAll('[data-qdone]').forEach(b=>b.onclick=()=>{const f=list[b.dataset.qdone];if(f.independent)return toast('인계함에서 다른 검토자에게 요청하고 종결하세요.');if(f.refs.some(r=>!present(s,r.id)))return toast('근거 누락');f.review='직접 확인';f.checkedBy=s.user;f.checkedAt=new Date().toISOString();save();render()})
 $('#saveQ').onclick=()=>{
 const v=k=>$('[data-k='+k+']').value.trim(),period=v('qPeriod'),product=v('productQ'),decision=$('#decision').value,ref=s.docs.find(x=>x.id===$('#qRef').value)
 if(!validQuarter(period)||!ref||!v('qWhy')||!v('qUnit')||decision!=='보류'&&!(+v('qValue')>0))return toast('분기·품목·값·단위·근거와 의견을 확인하세요.')
 const ids=[ref.id,...Array.from(root.querySelectorAll('[data-refq]:checked'),b=>b.dataset.refq)]
 list.push({period,product,decision,id:crypto.randomUUID(),author:s.user,independent:$('#independent').checked,review:$('#independent').checked||$('#qPending').checked?'검토 대기':'담당자 기록',refs:s.docs.filter(t=>ids.includes(t.id)).map(({id,name})=>({id,name})),value:decision==='보류'?null:+v('qValue'),unit:v('qUnit'),why:v('qWhy'),ref:ref.id,refName:ref.name,actual:[],rev:1+list.filter(x=>x.period===period&&x.product===product).length})
 s.forecasts=list;save();render()}
 root.querySelectorAll('[data-actual]').forEach(b=>b.onclick=()=>{const i=+b.dataset.actual,x=$('#act'+i);if(x.value&&+x.value>=0){list[i].actual.push({v:+x.value,at:new Date().toLocaleString('ko-KR')});save();render()}})
}
export function compare(a,b){
 const split=d=>d.lines.flatMap((v,i)=>v.split(/\r?\n|(?<=\.)\s+/).map(t=>[i+1,t.trim()]).filter(t=>t[1]))
 const x=split(a),y=split(b)
 function diff(from,to,state){
 const n=new Map();for(const [,txt] of to)n.set(txt,(n.get(txt)||0)+1)
 return from.flatMap(([i,v])=>{if(n.get(v)){n.set(v,n.get(v)-1);return []}return [[state,i,v]]})}
 return [...diff(x,y,'이전만'),...diff(y,x,'신규만')]
}
export function locations(doc,quote){
 const out=[];if(!quote)return out
 for(const [i,text] of doc.lines.entries()){
  for(let start=text.indexOf(quote);start>=0;start=text.indexOf(quote,start+1)){
   const before=text.slice(0,start),cell=/\.xlsx$/i.test(doc.name)?[...before.matchAll(/(?:^|\s)([A-Z]{1,3}\d+) /g)].at(-1)?.[1]:''
   const where=(/\.pdf$/i.test(doc.name)?(i+1)+'쪽':text.match(/^(?:xl\/|Contents\/)[^\n]+/)?.[0]||'문서 '+(i+1))
   out.push({unit:i+1,start,end:start+quote.length,where,cell:cell||'',context:text.slice(Math.max(0,start-24),start+quote.length+24)})
   if(out.length>=500)return out
  }
 }
 return out
}
export function present(s,id){return s.docs.some(t=>t.id===id)}
export const latest=(s,period)=>(s.forecasts||[]).filter((x,i,a)=>x.period===period&&i===a.findLastIndex(o=>o.period===period&&o.product===x.product))
export function evidence(s,period){
 const selected=latest(s,period)
 return selected.flatMap(x=>{const refs=x.refs||[{id:x.ref,name:x.refName}]
 if(!refs.length||refs.some(v=>!present(s,v.id)))throw Error('전망 원문 누락 · '+x.product)
 if(waiting(x))throw Error('전망 검토 대기 · '+x.product)
 return refs.map(r=>({...r,product:x.product,rev:x.rev,period:x.period}))})
}
export function cite(doc,quote,pos){
 quote=quote?.trim()
 const hits=doc?locations(doc,quote):[];const i=hits.length-1
 if(!doc||!quote||quote.length<4||i<0)throw Error('자료별 같은 쪽 또는 시트 안에 있는 발췌문을 4자 이상 입력하세요.')
 const hit=pos?hits.find(t=>t.unit===pos.unit&&(pos.start==null||t.start===pos.start)):hits.length===1?hits[0]:null
 if(!hit)throw Error('원문 위치가 여러 곳이거나 변경됐습니다. 위치를 선택하세요.')
 return {id:doc.id,name:doc.name,quote,...hit}
}
export function selection(doc,quote){
 const option=$('#position')?.selectedOptions[0]
 return cite(doc,quote,option?.value?JSON.parse(option.value):null)
}
export function reportTools(root,{s,card,btn,actions,table,save,toast,input},opt){
 root.insertAdjacentHTML('beforeend',card('정보지 두 호 비교 · 문장 단위','<div class="upGrid"><label>이전<select id="oldDoc">'+opt()+'</select></label><label>신규<select id="newDoc">'+opt()+'</select></label></div><button id="compare">원문 차이 찾기</button><div id="delta"></div>'))
 if(s.docs.length>1)$('#newDoc').selectedIndex=1
 $('#compare').onclick=async()=>{
 const [x,y]=['#oldDoc','#newDoc'].map(k=>s.docs.find(t=>t.id===$(k).value))
 if(!x||!y||x===y)return toast('서로 다른 두 자료를 선택하세요.')
 const delta=compare(x,y),changed=edits(x,y)
 $('#delta').innerHTML='<p>'+delta.length+'건 · 수정은 이전과 신규 양쪽에 표시합니다. 첫 100행 미리보기</p>'+table(['위치','변경 후보','이전','신규'],changed.slice(0,80))+table(['구분','쪽·시트 순번','발췌'],delta.slice(0,100))+'<button id="diffbook">전체 비교표 저장</button>'
 $('#diffbook').onclick=async()=>download('정보지-대조.xlsx',await sheet([['이전',x.name,x.id],['신규',y.name,y.id],...changed,...delta]))
 }
 $('[data-k=opinion]').closest('label').insertAdjacentHTML('beforebegin','<button id="clip">현재 발췌를 근거 목록에 추가</button><div id="references"></div>'+input('reportSeries','보고 업무번호 · 동일 업무의 정정 시 유지','시장-정기')+input('period','보고 분기 또는 기준일'))
 const field=$('[data-k=citation]')
 field.insertAdjacentHTML('afterend','<select aria-label="발췌 위치" id="position"></select>')
 function choose(){
  const doc=s.docs.find(x=>x.id===$('#src').value),hits=doc&&field.value.trim().length>=4?locations(doc,field.value.trim()):[]
  $('#position').innerHTML='<option value="">'+(hits.length?'일치 '+hits.length+'곳 · '+(hits.length===1?'자동 선택':'위치 선택 필수'):'원문에서 문장을 선택하거나 입력하세요.')+'</option>'+hits.map(t=>'<option value="'+e(JSON.stringify({unit:t.unit,start:t.start}))+'">'+e([t.where,t.cell,t.start+1+'자',t.context].join(' '))+'</option>').join('')
 }
 field.oninput=choose;$('#src').addEventListener('change',choose);choose()
 function clips(){$('#references').innerHTML=(s.clips||[]).map((x,i)=>'<p>'+e(x.name+' · '+x.where+' / '+x.quote)+' <button data-unclip="'+i+'">제외</button></p>').join('')
 root.querySelectorAll('[data-unclip]').forEach(b=>b.onclick=()=>{s.clips.splice(+b.dataset.unclip,1);save();clips()})}
 clips()
 $('#clip').onclick=()=>{const x=selection(s.docs.find(v=>v.id===$('#src').value),$('[data-k=citation]').value)
 if((s.clips||[]).some(t=>t.id===x.id&&t.quote===x.quote&&t.unit===x.unit&&t.start===x.start))return toast('이미 등록한 근거입니다.')
 ;(s.clips??=[]).push(x);s.draft.citation='';$('[data-k=citation]').value='';save();clips()}
}
export function reportLines(s,refs,opinion){
 const missing=gaps(s.draft,refs,opinion);if(missing.length)throw Error('보고서 보완 · '+missing.join(', '))
 const {prev,curr,unit,period}=s.draft
 const out=['1. 보고 개요　'+(period||'기준일 미입력'),'2. 주요 지표 비교']
 if(prev||curr){
 if(!prev||!curr||!unit||!period||!(+prev>0&&+curr>=0))throw Error('시장정보 분석에서 지표·단위·기준일을 확인하세요.')
 const max=Math.max(prev,curr),bar=n=>'■'.repeat(Math.round(20*n/max))
 out.push('구분　│ 수치　│ 단위　│ 상대 크기','전분기　│ '+prev+'　│ '+unit+'　│ '+bar(prev),'금분기　│ '+curr+'　│ '+unit+'　│ '+bar(curr),'담당자 입력 지표 · 전분기 대비 '+((curr/prev-1)*100).toFixed(2)+'%')
 }else out.push('담당자 입력 지표 없음')
 out.push('3. 전망 판단')
 const list=latest(s,period);evidence(s,period)
 for(const x of list.filter(x=>x===list.findLast(t=>t.product===x.product)))out.push(x.product+' V'+x.rev+' · '+x.decision+' / '+(x.value==null?'수치 제외':x.value+' '+x.unit)+' · '+x.why+' / '+x.refName+' '+x.ref)
 if(!list.length)out.push('해당 분기 기록 없음')
 for(const f of evidence(s,period))out.push('전망 근거　'+f.product+' V'+f.rev+' · '+f.name+' '+f.id)
 out.push('4. 담당자 판단　'+opinion,'5. 검증　발췌문 일치 및 계산만 확인. 해석은 별도 검토','부록　근거자료')
 for(const [i,x] of refs.entries()){
 const doc=s.docs.find(t=>t.id===x.id),v=cite(doc,x.quote,x)
 out.push('['+(i+1)+'] '+v.name+' · '+v.where+' '+v.cell+' '+(v.start+1)+'~'+v.end+'자 · '+v.id,'원문 발췌　'+v.quote)
 }
 return out
}

export function edits(a,b){
 const out=[]
 for(const [i,page] of a.lines.entries()){
  const next=b.lines[i]
  if(!next||page===next)continue
  const split=t=>t.split(/\n|(?<=\.)\s+/)
  const from=split(page),to=split(next)
  from.forEach((v,n)=>{
   const w=to[n];if(!w||v===w)return
   const kind=/20\d{2}[./-]\d|기준일/.test(v+w)?'기준일 확인':/\d/.test(v+w)?'표·수치 대조':'문장 대조'
   out.push([(i+1)+'쪽·단위 '+(n+1)+'행',kind,v,w])
  })
 }
 return out
}
