export function candidates(lines,f){
 const key=f.name.replace(/[.*+?^$()|[\]\\]/g,'\\$&')
 const re=new RegExp('(?:^|[;|·\\t])\\s*'+key+'(?:\\s*[:：=]\\s*|\\s+)([^;|·\\t]+)','giu')
 return lines.flatMap((unit,i)=>unit.split(/\r?\n/).flatMap(line=>Array.from(line.matchAll(re),m=>{
  const raw=m[1].trim()
  const valid=/^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(raw)
  const value=f.type==='숫자'?(valid?raw.replaceAll(',',''):''):raw
  return {unit:i+1,raw,value}
 })))
}
export const waiting=f=>f.review==='검토 대기'||!!f.independent&&(!f.checkedBy||f.checkedBy===f.author)
export function purchasePeriod(j){
 const day=j.data.delivery||j.data.table?.[3]?.[1]
 return j.data.period||(day?day.slice(0,4)+'Q'+Math.ceil(+day.slice(5,7)/3):'')
}
export function series(rows){
 const groups=new Map()
 for(const r of rows){
  const k=JSON.stringify([r.product,r.unit])
  if(!groups.has(k))groups.set(k,new Map())
  groups.get(k).set(r.period,r)
 }
 return [...groups.values()].map(g=>{
  const a=[...g.values()].sort((x,y)=>x.period.localeCompare(y.period)),r=a.at(-1),v=a.map(t=>t.value)
  return [r.product,r.unit,a.length,r.period,r.value,+(v.reduce((s,n)=>s+n,0)/v.length).toFixed(4),Math.min(...v),Math.max(...v)]
 })
}
export function classify(docs,words){
 const keys=[...new Set(words.split(',').map(t=>t.trim().toLowerCase()).filter(Boolean))]
 return docs.flatMap(d=>d.lines.flatMap((p,i)=>keys.flatMap(k=>{
  const a=p.toLowerCase().split(k)
  return a.length>1?[[d.name,i+1,k,a.length-1,p.slice(Math.max(0,a[0].length-24),a[0].length+44)]]:[]
 })))
}
export function accuracy(list){
 const g=new Map()
 for(const x of list){
  if(x.value==null||!x.actual?.length)continue
  const k=JSON.stringify([x.product,x.unit]),v=x.actual.at(-1).v
  const prev=list.filter(y=>y.period<x.period&&y.product===x.product&&y.unit===x.unit&&y.actual?.length).sort((a,b)=>a.period.localeCompare(b.period)).at(-1)?.actual.at(-1).v
  if(!g.has(k))g.set(k,[])
  g.get(k).push({err:x.value-v,dir:prev==null?null:Number(Math.sign(x.value-prev)===Math.sign(v-prev))})
 }
 return [...g].map(([k,a])=>{
  const d=a.filter(t=>t.dir!=null)
  return [...JSON.parse(k),a.length,...[x=>Math.abs(x.err),x=>x.err].map(fn=>+(a.reduce((s,t)=>s+fn(t),0)/a.length).toFixed(4)),d.length?Math.round(100*d.reduce((s,t)=>s+t.dir,0)/d.length)+'%':'—']
 })
}
export function gaps(d,refs,note){
 const r=[]
 if(!d.period?.trim())r.push('기준일')
 if(!refs.length)r.push('근거')
 if(!note?.trim())r.push('담당 의견')
 if(d.prev||d.curr){
  if(!d.unit?.trim())r.push('단위')
  if(!(+d.prev>0)||!d.curr||!(+d.curr>=0)||![+d.prev,+d.curr].every(Number.isFinite))r.push('비교값')
 }
 return r
}
export function carry(r,next,tasks){
 if(!/^20\d\dQ[1-4]$/.test(next)||next<=(r.checkPeriod||r.period))throw Error('기준보다 이후 분기를 선택하세요.')
 if(tasks.length!==r.tasks.length||tasks.some((x,i)=>x.where!==r.tasks[i].where||!x.who||!x.due||!x.note))throw Error('누락된 담당·기한·근거를 확인하세요.')
 return tasks.map((t,i)=>({...t,from:r.id,previous:r.tasks[i].note,priorStage:r.tasks[i].stage}))
}
export function secret(){
 const x=document.querySelector('#secret')
 const p=x?.value
 if(x)x.value=''
 return p
}
export const passwordBox='<label>보호 파일 암호 (12자 이상 · 분실 시 복구 불가)<input id="secret" type="password" maxlength="256" autocomplete="off"></label>'
