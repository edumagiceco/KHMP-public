// Static template fields only. A free-form passage must be checked against this revision.
const keys=['수량','마감일','통화','인도일']
export const templateBody=a=>a.map((v,i)=>keys[i]+' '+v+(i===0?'개':'')).join(' · ')
export const bodyKey=s=>JSON.stringify([s.p.PLAN,s.passage])
export function compareBody(a,body){
 const normalized=body.replace(/\bQuantity\s*:?\s*([0-9,]+)\s*(?:pcs|units)\b/gi,'수량 $1개').replace(/\bQuantity\b/gi,'수량').replace(/\bDeadline\b/gi,'마감일').replace(/\bDelivery date\b/gi,'인도일').replace(/\bCurrency\b/gi,'통화').replace(/(20\d\d)년\s*(\d{1,2})월\s*(\d{1,2})일/g,'$1-$2-$3')
 const lines=normalized.split('\n'),end='(?=\\s*(?:$|[·;|]|수량|마감|제출|통화|인도일))'
 const patterns=[/수량\s*[:：]?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*개/,/(?:제출\s*)?마감일?\s*[:：]?\s*(20\d\d[-./]\d{1,2}[-./]\d{1,2})/,/통화\s*[:：]?\s*([A-Za-z]{3})/,/인도일\s*[:：]?\s*(20\d\d[-./]\d{1,2}[-./]\d{1,2})/].map(r=>new RegExp(r.source+end,'g'))
 return a.flatMap((v,i)=>{
  const hits=lines.flatMap((line,n)=>[...line.matchAll(patterns[i])].map(m=>{
   const value=m[1].replaceAll(',','').toUpperCase().split(/[-./]/).map((x,j)=>j?x.padStart(2,'0'):x).join('-')
   return {ok:value===v,text:keys[i]+' '+(n+1)+'행 '+m[1]+' · '+(value===v?'일치':'불일치')}
  }))
  if(hits.length!==lines.reduce((n,line)=>n+(line.match([/수량/g,/마감/g,/통화/g,/인도일/g][i])||[]).length,0))return [{ok:false,text:keys[i]+' · 해석 불가 또는 단위 오류'}]
  return hits.length?hits:[{ok:false,text:keys[i]+' · 표기 미확인'}]
 })
}
export const bodyReady=s=>s.passage==null||(s.passageKey===bodyKey(s)&&compareBody(s.p.PLAN,s.passage).every(x=>x.ok))
export function reportBody(s,e){
 if(s.passage==null)return '표준 본문이 구매계획과 함께 생성됩니다. 별도 본문을 입력하면 전 항목을 다시 대조하세요.'
 if(s.passageKey!==bodyKey(s))return '본문 또는 조건 변경 · 대조 전 승인·출력·인계 보류'
 return compareBody(s.p.PLAN,s.passage).map(x=>'<p class="'+(x.ok?'':'alert')+'">'+e(x.text)+'</p>').join('')
}
export function staleLedger(x,rows,local,fresh){
 if(!x.link)return false
 if(!x.parent)return !local||x.link!==local.id||!fresh
 const p=rows.find(r=>r.id===x.parent)
 if(!p||!(p.ledgerCurrent??p.valid)||p.kind!=='구매'||!['인수 완료','처리 중','결과 제출','종결'].includes(p.stage))return true
 const v=p.events.at(-1).data
 return x.period!==v.인도일.slice(0,4)+'Q'+Math.ceil(+v.인도일.slice(5,7)/3)||x.unit!==v.단위||x.plan!==+v.수량
}

export function importLedger(root,book,s,e,edit,rerun){
 const area=root.querySelector('#bulk')
 area.innerHTML=`<summary>합성 원장 여러 행 대조</summary><p>대장, 분기, 기초, 계획, 실적, 소요, 대조액, 청구액 순서로 CSV 또는 탭 구분 자료를 붙여넣으세요. 개·원 기준, 50행까지.</p>
 <textarea id="pasteBook" rows="4">B-21,2026Q4,10,50,45,20,100,100
B-22,2026Q4,10,50,48,20,100,120</textarea><button id="compareBook">변경 미리보기</button><div id="batchRows"></div>`
 const q=k=>area.querySelector(k)
 q('#pasteBook').oninput=()=>q('#batchRows').innerHTML=''
 q('#compareBook').onclick=()=>{
  const seen=new Set(),rows=q('#pasteBook').value.trim().split(/\r?\n/)
  if(rows.length>50){q('#batchRows').textContent='50행까지 가능합니다.';return}
  const items=rows.map((line,i)=>{
   const [code,period,...v]=line.split(/[,\t]/).map(t=>t.trim())
   const key=code.toUpperCase()+'-'+period
   if(!/^[A-Za-z0-9_-]{1,20}$/.test(code)||!/^20\d\dQ[1-4]$/.test(period)||v.length!==6||v.some((x,k)=>!(k<4?/^\d{1,6}$/:/^\d{1,12}$/).test(x)))return {skip:'형식 확인'}
   if(seen.has(key))return {skip:'중복 키'};seen.add(key)
   const prev=book.findLast(x=>x.key===key)
   if(prev?.link)return {skip:'연결 원장은 원 인수본에서 수정'}
   const [opening,plan,actual,need,expected,claimed]=v.map(Number)
   const item={code,period,key,opening,plan,actual,need,expected:String(expected),claimed:String(claimed),originRow:'일괄 '+(i+1)+'행',origin:'직접 입력 / 일괄 '+(i+1)+'행',note:'선택 대조 반영',unit:'개',link:null,rev:(prev?.rev||0)+1,date:new Date(Date.now()+32400000).toISOString().slice(0,10)}
   const diff=['opening','plan','actual','need','expected','claimed'].map((k,j)=>prev&&+prev[k]===+item[k]?'':['기초','계획','실적','소요','대조액','청구액'][j]+' '+(prev?prev[k]+' → ':'')+item[k]).filter(Boolean)
   return diff.length?{item,diff}:{skip:'기존과 동일'}
  })
  q('#batchRows').innerHTML=items.map(({skip,item,diff},i)=>skip?`<p>${i+1}행 · ${skip}</p>`:`<label><input type="checkbox" value="${i}"> ${e(item.key)} · ${e(diff.join(', '))}</label>`).join('')+'<button id="commitRows">선택 행만 반영</button>'
  q('#commitRows').onclick=()=>{
   const list=[...area.querySelectorAll('input:checked')].map(x=>items[x.value].item)
   if(edit()&&list.length){s.ledger4=[...book,...list];rerun()}
  }
 }
}
