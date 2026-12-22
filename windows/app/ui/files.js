import {zipSync,unzipSync,strFromU8 as txt,strToU8 as bytes} from './assets/vendor/fflate.js'
import {purchaseDocs} from './assets/operations.js'
import {ocr} from './assets/reader.js'
const clean=v=>String(v??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1f]/g,'')
export const e=x=>clean(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
export const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')
export function download(name,blob){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([blob]));a.download=name.replace(/[\\/:*?"<>|]/g,'-');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
const asset=async n=>new Uint8Array(await(await fetch('./assets/'+n)).arrayBuffer())
function parse(s){
 if(/<!DOCTYPE/i.test(s))throw Error('지원하지 않는 XML입니다.')
 const doc=new DOMParser().parseFromString(s,'application/xml')
 if(doc.querySelector('parsererror'))throw Error('문서 XML 확인 필요')
 return doc
}
export async function hwpx(title,lines){
 const z=unzipSync(await asset('office/briefing.hwpx'))
 const rows=[title,...lines.flatMap(v=>String(v).split(/\r?\n/)),new Date().toLocaleDateString('ko-KR')+' · 연료실 업무 검토용']
 if(rows.length>800)throw Error('800줄 이내로 나누어 저장하세요.')
 let body=rows.map((x,i)=>'<hp:p id="'+(1010000001+i)+'" paraPrIDRef="'+(i?60:58)+'" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="'+(i?118:115)+'"><hp:t>'+e(x)+'</hp:t></hp:run></hp:p>').join('')
 if(rows.some(t=>/^1\. 보고 개요/.test(t))){
  const forms=JSON.parse(txt(await asset('office/blocks.json')))
  let n=1250000000
  const block=arr=>forms[arr.length+'x'+arr[0].length].replace(/id="13\d{8}"/g,()=> 'id="'+(++n)+'"').replace(/CELL(\d+)_(\d+)Z/g,(_,r,c)=>e(arr[r][c]))
  const pairs=rows.filter(t=>/^(전분기|금분기)　│/.test(t)).map(t=>t.split('│').map(v=>v.trim()))
  let tables=block([['자동 목차','수록 항목'],['1 · 2','보고 개요 / 지표 비교'],['3 · 4','전망 판단 / 검토 의견'],['5 · 부록','검증 / 근거자료']].map(r=>[...r,r[0]==='자동 목차'?'절 번호':r[0].slice(0,1)]))
  if(pairs.length===2){
   tables+=block([['기준','입력값','단위'],...pairs.map(x=>x.slice(0,3))])
   tables+=block(pairs.map(x=>Array.from({length:20},(_,i)=>i<x[3].length?'■':'')))
  }
  body=body.replace('</hp:p>',()=>'</hp:p>'+tables)
 }
 for(const key of ['Contents/content.hpf','Contents/section0.xml']){
  const s=txt(z[key]).replace(/{{(META_TITLE|IDENTITY|STAMP)}}/g,(_,k)=>e({META_TITLE:title,IDENTITY:'연료실    /    업무 검토 자료',STAMP:new Date().toISOString()}[k])).replace('<!--BODY-->',()=>body)
  const doc=parse(s)
  if(key.endsWith('xml')&&!rows.every(x=>doc.documentElement.textContent.includes(clean(x))))throw Error('한글 본문 검산 실패')
  z[key]=bytes(s)
 }
 z['Preview/PrvText.txt']=bytes(rows.join('\n').slice(0,1024))
 return zipSync(z,{level:0})
}
export async function sheet(rows){
 const z=unzipSync(await asset('office/table.xlsx')),k='xl/worksheets/sheet1.xml'
 const xml=txt(z[k]).replace(/<dimension [^>]*\/>/,'').replace(/<sheetData>[\s\S]*?<\/sheetData>/,()=>'<sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+e(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData>').replace(/<mergeCells[\s\S]*?<\/mergeCells>/g,'')
 parse(xml);z[k]=bytes(xml);return zipSync(z)
}
export async function buyZip(b){
 const files={},docs=purchaseDocs(b)
 for(const [i,n] of ['구매계약 추진안','입찰안내서','신구조문대비표','결재 요약본'].entries())files[n+'.hwpx']=await hwpx(n,[...docs[i],b.body])
 files['조건대조표.xlsx']=await sheet([['항목','검토값'],...b.table])
 files['검증목록.txt']=bytes((await Promise.all(Object.entries(files).map(async([n,x])=>n+'  '+await hash(x)))).join('\n'))
 return zipSync(files)
}
export async function extract(f,prog=()=>{},lang='kor'){
 if(f.size>32*1024**2)throw Error('파일당 32MB 이내로 나눠 주세요.')
 const raw=new Uint8Array(await f.arrayBuffer()),digest=await hash(raw);let lines=[]
 const ext=f.name.split('.').pop().toLowerCase()
 if(['txt','csv'].includes(ext))lines=[txt(raw)]
 else if(['hwpx','xlsx','docx'].includes(ext)){
  let total=0
  const z=unzipSync(raw,{filter:x=>{if((total+=x.originalSize)>60e6||/vbaProject|externalLinks|embeddings/i.test(x.name))throw Error('압축 크기 또는 외부 참조 확인 필요');return /^(Contents\/section\d+|word\/document|xl\/(sharedStrings|worksheets\/sheet\d+))\.xml$/.test(x.name)}})
  const ss=z['xl/sharedStrings.xml']?[...parse(txt(z['xl/sharedStrings.xml'])).getElementsByTagNameNS('*','si')].map(c=>c.textContent):[]
  for(const [k,v] of Object.entries(z)){
   if(k.includes('sharedStrings'))continue
   const d=parse(txt(v)),cells=[...d.getElementsByTagNameNS('*',ext==='xlsx'?'c':'t')]
   lines.push(k+'\n'+cells.map(c=>ext==='xlsx'?c.getAttribute('r')+' '+(c.getAttribute('t')==='s'?ss[+c.textContent]:c.textContent):c.textContent).join(' '))
  }
 }else if(ext==='pdf'){
  const pdf=await import('./assets/vendor/pdf/pdf.min.js')
  pdf.GlobalWorkerOptions.workerSrc=new URL('./assets/vendor/pdf/pdf.worker.min.js',import.meta.url).href
  const task=pdf.getDocument({data:raw.slice(),isEvalSupported:false,enableXfa:false,maxImageSize:14000000,standardFontDataUrl:new URL('./assets/vendor/pdf/standard_fonts/',import.meta.url).href})
  try{
   const d=await task.promise
   if(d.numPages>100)throw Error('100쪽 단위로 분리하세요.')
   for(let n=1;n<=d.numPages;n++){
    prog(f.name+' · '+n+' / '+d.numPages+'쪽')
    const page=await d.getPage(n),text=(await page.getTextContent()).items.map(i=>i.str).join(' ').trim()
    if(text)lines.push('['+n+'쪽] '+text)
    else{
     const canvas=document.createElement('canvas'),size=page.getViewport({scale:1}),viewport=page.getViewport({scale:1600/Math.max(size.width,size.height)})
     canvas.width=viewport.width;canvas.height=viewport.height
     await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
     lines.push('['+n+'쪽 OCR · 원문 확인] '+(await ocr(canvas,prog,lang)||'판독 실패'))
    }
   }
  }finally{await task.destroy()}
 }else if(['png','jpg','jpeg'].includes(ext)){
  const bitmap=await createImageBitmap(f),canvas=document.createElement('canvas')
  if(bitmap.width*bitmap.height>18000000)throw Error('이미지 크기를 줄여주세요.')
  canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close()
  lines=['[OCR · 원문 확인] '+(await ocr(canvas,prog,lang)||'판독 실패')]
 }else throw Error('지원하지 않는 파일 형식')
 if(!lines.length||!lines.join('').trim())throw Error('추출 자료 없음')
 const url=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result.split(',')[1]);r.onerror=rej;r.readAsDataURL(f)})
 return {id:digest,name:f.name,at:new Date().toLocaleDateString('ko-KR'),lines,raw:url}
}
export async function slides(pages){
 const z=unzipSync(await asset('office/brief.pptx'))
 pages.forEach(([title,...items],i)=>{
  const k='ppt/slides/slide'+(i+1)+'.xml'
  const xml=txt(z[k]).replace(/TITLE\d|ITEM\d_\d/g,m=>e(m.startsWith('TITLE')?title:items[+m.at(-1)]||''))
  parse(xml);z[k]=bytes(xml)
 })
 return zipSync(z)
}
export async function template(raw,kind,values){
 let total=0
 const z=unzipSync(raw,{filter:f=>{
  if((total+=f.originalSize)>50e6||/vbaProject|embedding|externalLinks|\.\.\/|^\/|\.exe$|scripts\//i.test(f.name))throw Error('지원하지 않는 서식입니다.')
  return true
 }})
 if(!z[kind==='hwpx'?'Contents/section0.xml':'xl/workbook.xml'])throw Error('양식 종류가 다릅니다.')
 const used=new Set()
 for(const k of Object.keys(z)){
  if(!/\.xml$|\.rels$/.test(k))continue
  let s=txt(z[k]);if(/TargetMode="External"/i.test(s))throw Error('외부 연결이 있는 양식입니다.')
  if(!/^(Contents\/section|xl\/(sharedStrings|worksheets\/sheet))/.test(k))continue
  const doc=parse(s)
  for(const t of doc.getElementsByTagNameNS('*','t')){
   t.textContent=t.textContent.replace(/\{\{([^{}]+)\}\}/g,(_,key)=>{
    if(!Object.hasOwn(values,key)||!String(values[key]).trim())throw Error('누락된 필드 '+key)
    used.add(key);return clean(values[key])
   })
  }
  z[k]=bytes(new XMLSerializer().serializeToString(doc))
 }
 if(!used.size)throw Error('한 텍스트 칸에 {{항목명}}을 넣어 주세요.')
 if(kind==='hwpx')z['Preview/PrvText.txt']=bytes([...used].map(k=>k+' '+values[k]).join('\n'))
 return {raw:zipSync(z),used:[...used]}
}
function workbook(raw){
 let size=0
 const z=unzipSync(raw,{filter:f=>{if((size+=f.originalSize)>60e6||/vbaProject|externalLinks|embeddings|\.\.\//i.test(f.name))throw Error('외부 연결·매크로·용량을 확인하세요.');return true}})
 const nodes=(file,tag)=>Array.from(parse(txt(z[file])).getElementsByTagNameNS('*',tag))
 const rel=nodes('xl/_rels/workbook.xml.rels','Relationship')
 const list=nodes('xl/workbook.xml','sheet').map(x=>{
  const r=rel.find(t=>t.getAttribute('Id')===x.getAttribute('r:id'))
  const path=r?.getAttribute('Target')||'',key=path.startsWith('/')?path.slice(1):'xl/'+path.replace(/^\.\//,'')
  return {key,name:x.getAttribute('name'),hidden:!['visible',null].includes(x.getAttribute('state'))}
 })
 const ss=z['xl/sharedStrings.xml']?nodes('xl/sharedStrings.xml','si').map(x=>x.textContent):[]
 const cache=new Map()
 function read(f){
  const tab=f.tab?list.find(t=>t.name===f.tab):list[0]
  if(!tab||tab.hidden||!/^xl\/worksheets\/[^/]+\.xml$/.test(tab.key)||!z[tab.key])throw Error('시트명 또는 숨김 상태 확인')
  if(!cache.has(tab.key))cache.set(tab.key,parse(txt(z[tab.key])))
  const doc=cache.get(tab.key)
  if(!/^[A-Z]{1,3}[1-9]\d*$/.test(f.cell))throw Error('셀 주소 오류')
  const c=doc.querySelector('c[r="'+f.cell+'"]')
  if(!c)throw Error('없는 셀 · '+f.cell)
  const value=c.getAttribute('t')==='s'?ss[+c.textContent]:c.querySelector('v, is')?.textContent||''
  return {tab:tab.name,value,error:c.getAttribute('t')==='e',formula:!!c.querySelector('f'),c,doc}
 }
 return {z,list,read,cache,ss}
}
export function inspectCells(raw,fields){
 const w=workbook(raw)
 return fields.map(f=>{const {tab,value,formula,error}=w.read(f);return {tab,value,formula,error}})
}
export function patchCells(raw,pairs){
 const {z,read,cache}=workbook(raw),seen=new Set()
 for(const [f,v] of pairs){
  const {c,doc,formula}=read(f)
  if(seen.has(c)||formula||doc.querySelector('sheetProtection'))throw Error('중복 또는 보호된 셀 · '+f.cell)
  seen.add(c)
  const ns=c.namespaceURI,number=f.type==='숫자',node=doc.createElementNS(ns,number?'v':'is')
  c.setAttribute('t',number?'n':'inlineStr')
  if(number)node.textContent=v
  else{const t=doc.createElementNS(ns,'t');t.textContent=v;node.append(t)}
  c.replaceChildren(node)
 }
 for(const [key,doc] of cache)z[key]=bytes(new XMLSerializer().serializeToString(doc))
 return zipSync(z)
}
export function verifyCells(raw,expected,fields){
 const a=inspectCells(raw,fields),b=inspectCells(expected,fields)
 return a.map((v,i)=>[v.tab===b[i].tab?v.tab:v.tab+' / '+b[i].tab,fields[i].cell,v.value,b[i].value,v.formula?'수식 저장값':'일반',v.error||b[i].error||v.tab!==b[i].tab||!v.value||!b[i].value?'검산 보류':v.value===b[i].value?'일치':'불일치'])
}
export function finalLines(x){
 return x.category==='cycle'&&x.review?[...x.lines,'항목별 행정 확인',...x.review.pending.map(k=>k+' · '+(x.review.answers[k]||'미결'))]:x.lines
}
export async function sealedRecord(s,j,linked,lines){
 const files={'record.json':bytes(JSON.stringify({job:j,linked},null,2))}
 if(j.kind==='구매')files['구매.zip']=await buyZip(j.data)
 else files['최종.hwpx']=await hwpx(j.title,finalLines(j.data)||lines||[JSON.stringify(j.data)])
 if(j.data.category==='cycle'){
  files['변경검토표.xlsx']=await sheet(finalLines(j.data).map((t,i)=>[i+1,t]))
  files['의견과 인계.txt']=bytes(j.events.map(x=>[x.at,x.by,x.action,x.note].join(' · ')).join('\n'))
 }
 const source=s.reports.find(x=>x.id===j.data.source)
 if(source)files['source.json']=bytes(JSON.stringify(source))
 const refs=[...source?.refs||[],...source?.forecastRefs||[],...[j,...linked].flatMap(t=>[...t.data.refs||[],...t.data.forecastRefs||[],...t.mustAttach?[t.mustAttach]:[]])]
 for(const ref of refs){
  if(!/^[0-9a-f]{64}$/.test(ref.id))throw Error('원본 ID 확인')
  const raw=Uint8Array.from(atob(office('original',ref.id)),c=>c.charCodeAt(0))
  if(await hash(raw)!==ref.id)throw Error('근거 파일 불일치')
  files['sources/'+ref.id+'-'+ref.name.replace(/[^\w가-힣.-]/g,'_').slice(-60)]=raw
 }
 files['SHA256.txt']=bytes((await Promise.all(Object.entries(files).map(async([n,x])=>await hash(x)+'  '+n))).join('\n'))
 return zipSync(files)
}

export function marketRows(raw){
 const {list,z,ss}=workbook(raw)
 const key=list[0]?.key
 if(!key||list[0].hidden||!z[key])throw Error('첫 시트 상태를 확인하세요.')
 const doc=parse(txt(z[key]))
 return [...doc.querySelectorAll('sheetData row')].map(row=>{
 const a=['','','','']
 for(const c of row.querySelectorAll('c')){
 const col=c.getAttribute('r').replace(/\d+$/,'')
 if(!/^[A-D]$/.test(col)||c.querySelector('f'))throw Error('값만 포함된 A~D열을 사용하세요.')
 const v=c.getAttribute('t')==='s'?ss[+c.textContent]:c.querySelector('v,is')?.textContent||''
 if(/[\n\t,]/.test(v))throw Error('개행·탭·쉼표를 제거하세요.')
 a[col.charCodeAt(0)-65]=v
 }
 return a.join('\t')
 }).join('\n')
}
