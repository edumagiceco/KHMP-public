import {register,saveDraft,integrate,overview150} from './work150.js'
import {cyclePanel} from './cycle140.js'
import {passwordBox,secret} from './precision.js'
import {purchaseAudit,registered,documentTools,followPanel,monthly,customPanel,receivePanel,personId,travelPanel,overview} from './suite.js'
import {finalLines,e,hwpx,sheet,buyZip,extract,download} from './files.js'
import {icon} from './assets/icons.js'
import {five} from './assets/five.js'
import {templateBody,compareBody} from './assets/control.js'
import {purchaseForm,examples} from './assets/operations.js'
import {browse,forecast,reportTools,cite,reportLines,selection,evidence} from './analysis.js'
import {purchasePanel,ledgerPanel,scanPanel,peoplePanel,stats} from './tools.js'
import {proofGaps,inbox,create,merge,send,impact,personal} from './flow.js'
const $=x=>document.querySelector(x),root=$('article'),id=()=>crypto.randomUUID().slice(0,12),now=()=>new Date().toLocaleString('ko-KR')
let s=JSON.parse(office('read'))||{schema:1,device:id(),docs:[],jobs:[],ledger4:[],scan5:[],buy:[],reports:[],people:[],draft:{},t3:[]}
const save=()=>{try{office('write',JSON.stringify(s));$('#save').textContent='저장됨 · '+new Date().toLocaleTimeString('ko-KR')}catch(err){$('#save').textContent='저장 실패';throw err}}
let timer
function toast(x){$('#toast').textContent=x;$('#toast').className='active';clearTimeout(timer);timer=setTimeout(()=>$('#toast').className='',5500)}
window.onunhandledrejection=ev=>toast(ev.reason.message||ev.reason)
window.onerror=msg=>toast(String(msg))
const nav=[['home','업무 홈','home'],'자료와 보고서',['library','자료 등록·검색','search'],['market','01 시장정보 분석','graph'],['forecast','02 분기 가격전망','graph'],['report','03 보고서 작성','paper'],'조별 업무',['buy','구매·계약','buy'],['team3','후행주기 종합관리','data'],['ledger','통합 관리대장','data'],['scan','문서 판독·주기계획','card'],['people','출장·면담','person'],'업무 관리',['relay','인계·공동 검토','change'],['results','보고서·업무성과','docs'],['settings','환경설정·백업','desk']]
const card=(title,html)=>'<section class="upCard"><h2>'+e(title)+'</h2>'+html+'</section>'
const btn=(key,label,value='',primary=false)=>'<button type="button" data-op="'+key+'" data-id="'+e(value)+'" class="'+(primary?'primary':'')+'">'+e(label)+'</button>'
const table=(head,rows)=>'<table><thead><tr>'+head.map(x=>'<th>'+e(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+e(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const input=(key,label,def='',type='text')=>'<label>'+label+(type==='area'?'<textarea data-k="'+key+'">'+e(s.draft[key]??def)+'</textarea>':'<input type="'+type+'" data-k="'+key+'" value="'+e(s.draft[key]??def)+'">')+'</label>'
const val=k=>$('[data-k="'+k+'"]').value.trim()
const actions=html=>'<div class="upActions">'+html+'</div>'
const top=k=>k==='buy'&&s.selectedPurchase?s.buy.find(x=>x.id===s.selectedPurchase)||s.buy.at(-1):s[k].at(-1),form={card,btn,table,input,val,actions,save,toast,render}
const state=()=>({s,save,edit:()=>true,esc:e,top,fresh:()=>true,diff:()=>[],health:{storageId:s.device,pilot:s.user}})
const ctx=()=>({...form,s})
const opt=()=>s.docs.map(x=>'<option value="'+x.id+'" '+(s.draft.source===x.id?'selected':'')+'>'+e(x.name)+'</option>').join('')
const mark=()=>s.jobs.filter(j=>j.stage!=='종결').length
let page,ds
async function render(){
 page=s.user?location.hash.slice(1)||'home':'settings'
 if(!nav.some(x=>Array.isArray(x)&&x[0]===page))page='home'
 const title=nav.find(x=>x[0]===page)?.[1]||'업무 홈'
 $('nav').innerHTML=nav.map(x=>typeof x==='string'?'<p class="ux-navsep">'+x+'</p>':'<a class="'+(x[0]===page?'on':'')+'" href="#'+x[0]+'">'+icon(x[2])+x[1]+'</a>').join('')
 document.querySelector('nav a.on')?.setAttribute('aria-current','page')
 $('header').innerHTML='<b>연료실 업무지원　/　'+title+'</b><small id="save">개인 PC 저장소</small><span class="pill">● 오프라인</span><b>'+e(s.user?s.team+' · '+s.user:'처음 사용')+'</b>'
 root.className='';root.innerHTML='';root.onclick=null
 window.scrollTo(0,0)
 const head='<h1>'+title+'</h1>'
 if(page==='settings'){
 const env=office('info')
 root.innerHTML=head+card('개인 업무 프로필','<p>처음 한 번만 등록합니다. 검토 파일을 주고받을 때 동료와 구분되는 이름을 사용하세요.</p><div class="upGrid">'+input('user','사용자 이름 또는 인계 ID',s.user)+input('team','소속 부서',s.team||'연료실')+'</div>'+(s.jobs.length?'':'<button type="button" id="makeIdentity">이름에 고유 식별번호 붙이기</button>')+'<p>개인 프로필 번호 · '+e(s.device)+'</p>'+btn('profile',s.user?'프로필 저장':'등록하고 시작','',true))+
 card('저장 위치와 복원','<p>'+e(env.data)+'</p>프로그램 교체 전 백업하세요. 일반 백업·대용량 백업·로컬 저장소는 평문입니다. 승인된 저장소를 사용하세요.'+passwordBox+actions((s.user?btn('safeBackup','암호 백업'):'')+btn('safeRestore','암호 복원'))+actions(btn('folder','저장 폴더 열기')+(s.user?btn('backup','전체 백업 저장'):'')+btn('restore','기존 백업 복원')+(s.user?btn('archive','대용량 전체 백업'):'' )+btn('unarchive','대용량 복원'))+env.dates.map(x=>btn('undo',x.day+' 복원',x.day)).join(' '))+
 card('FuelOffice 1.5.0 · 오프라인','등록자료와 업무 이력을 이 PC에만 보관합니다. 서버 동기화 및 외부 자동 발송은 없습니다. 원본을 분리 저장합니다. 자료함 삭제 후에도 복구를 위해 원본이 남을 수 있습니다. 저장 전 하루 한 번 직전 상태를 보관하며 복원 직전 기록을 포함해 최근 7개를 유지합니다. 프로필은 사내 인증이나 전자결재를 대체하지 않습니다.')
 return
 }
 if(page==='home'){
 root.innerHTML='<h1>'+e(s.user)+' 님의 업무</h1><div class="counts">'+[['진행 업무',mark(),'relay'],['정정 영향',impact(s).length,'relay'],['등록 자료',s.docs.length,'library'],['저장한 보고서',s.reports.length,'results']].map(([k,n,h])=>'<a href="#'+h+'">'+k+'<b>'+n+'건</b>상세 보기 →</a>').join('')+'</div>'+
 card('내 업무함 · 받은 파일 기준',actions(personal(s)))+card('오늘 시작할 업무',actions(btn('go','자료 등록','library',true)+btn('go','시장보고서 작성','report')+btn('import','받은 업무 열기')+btn('go','문서 판독','scan')))+
 card('최근 진행 상황',s.jobs.length?table(['업무','판본','상태','마지막 기록'],[...s.jobs].reverse().slice(0,6).map(j=>[j.title,j.rev,j.stage,j.events.at(-1).at])):'아직 인계한 업무가 없습니다. 보고서·구매·대장에서 검토할 판본을 만든 뒤 인계함에서 검토자를 지정하세요.')+
 '<div class="upGrid">'+card('개인 자료함',s.docs.slice(-4).map(x=>'<p>'+e(x.name)+'</p>').join('')||'PDF, 이미지, 엑셀, HWPX 등을 등록할 수 있습니다.')+card('파일로 협업하기','검토 요청 파일 전달 → 동료의 회신 가져오기 → 의견 확인 → 종결. 변경된 구매 건의 연결 대장은 별도로 재검토합니다.')+'</div>'
 }else if(page==='library'){
 root.innerHTML=head+card('내 PC에서 자료 가져오기','원본과 추출한 텍스트를 함께 저장합니다. 파일당 32MB, PDF 최대 100쪽, 업무 상태 128MB, 추출문 포함 총 384MB 이내입니다.<div class="upGrid"><label>여러 파일<input id="docs" type="file" multiple accept=".pdf,.txt,.csv,.hwpx,.xlsx,.docx,.png,.jpg,.jpeg"></label><label>폴더 선택<input id="folder" type="file" webkitdirectory multiple></label></div><label>이미지·스캔 문서<select id="lang"><option value="kor">한글</option><option value="eng">영문</option></select></label><p id="progress">캡처한 이미지도 Ctrl+V로 등록할 수 있습니다.</p>')+
 card('파일명·본문 통합 검색','<input id="search" type="search" placeholder="검색어 입력"><div id="hits"></div>')
 const search=()=>{const q=$('#search').value.toLowerCase().trim(),hits=office('search',q)
 $('#hits').innerHTML=s.docs.filter(x=>x.name.toLowerCase().includes(q)||hits.some(h=>h.id===x.id)).map(x=>'<details><summary>'+e(x.name)+' · '+x.at+' · '+x.id.slice(0,10)+(q?' · 일치 위치 '+hits.filter(h=>h.id===x.id).map(y=>y.page).slice(0,20).join(', '):'')+'</summary>'+actions(btn('source','보고서에 사용',x.id)+btn('original','원본 저장',x.id)+btn('remove','자료 삭제',x.id))+'<pre>'+e(x.lines.join('\n'))+'</pre></details>').join('')||'등록 자료 또는 검색 결과가 없습니다.'}
 $('#search').oninput=search;search()
 const info=office('usage')
 root.insertAdjacentHTML('beforeend',card('저장소 현황',info.pages+'개 검색 단위 · '+(info.fts?'SQLite 전문 색인':'SQLite 문자열 검색')+' · 보존 원본 '+info.originals+'건 / '+(info.bytes/1048576).toFixed(2)+' MiB (복원용 포함)<p>자료함에서 삭제해도 보관된 원본이 남습니다. 아래 작업은 현재 자료와 복원 기록에 없는 원본만 정리합니다.</p><button id="purge">미참조 원본 정리</button>'))
 $('#purge').onclick=()=>{if(confirm('복원 기록과 현재 업무에서 참조하지 않는 보관용 원본을 삭제할까요?')){const n=office('purge');render();toast(n+'개 정리')}}
 $('#docs').onchange=$('#folder').onchange=ev=>addFiles([...ev.target.files])
 }else if(page==='ledger'||page==='scan'){
 if(page==='ledger'&&s.buy.length){
 const pick=document.createElement('section')
 pick.className='upCard'
 pick.innerHTML='<label>연결 구매 판본<select id="linkedBuy">'+[...s.buy].reverse().map(x=>'<option value="'+e(x.id)+'" '+(top('buy')?.id===x.id?'selected':'')+'>'+e((x.series||'기존 구매')+' · '+x.id+' · '+x.body)+'</option>').join('')+'</select></label>'
 root.append(pick);pick.querySelector('select').onchange=ev=>{s.selectedPurchase=ev.target.value;save();render()}
 }
 if(page==='scan')cyclePanel(root,(x,lines)=>register(s,x,lines),{drafts:s.cycleDrafts||[],backup:value=>saveDraft(s,value)})
 const box=document.createElement('div');root.append(box);await five(box,page,state());if(box.isConnected)(page==='scan'?scanPanel:ledgerPanel)(root,ctx())
 if(box.isConnected)(page==='ledger'?monthly:customPanel)(root,ctx())
 }else if(page==='relay'){inbox(root,ctx());receivePanel(root,ctx())}
 else if(page==='market'||page==='forecast'){
 ds??=await(await fetch('./assets/analysis.json')).json()
 if(location.hash!=='#'+page)return
 if(page==='forecast')return forecast(root,ds,ctx())
 const keys=Object.keys(ds.months)
 root.innerHTML=head+card('1조 합성 분석 · 교육용','<p>기존 분석 출력의 재검산입니다. 실제 시장가격 및 미래 실적과 구분하세요.</p><select id="product">'+keys.map(e).map(k=>'<option>'+k+'</option>').join('')+'</select><div id="history"></div>')+
 card('분기 지표 직접 비교', '<div class="upGrid">'+input('prev','전분기 지표','','number')+input('curr','금분기 지표','','number')+input('unit','단위')+input('period','보고 기준일 또는 분기')+'</div>'+btn('go','보고서에서 비교·작성','report',true))+
 card('원본 모형 검산 · 변동폭 0.005 초과 월의 방향 적중률','<div id="scores"></div>')+
 card('합성 사건·시설 기록 검색','<input id="find" placeholder="시설 코드 또는 키워드"><div id="archive"></div>')
 const refresh=()=>{const k=$('#product').value,rows=ds.months[k].slice(-12),vals=rows.map(x=>x[1])
 $('#history').innerHTML='<svg viewBox="0 0 720 145"><polyline fill="none" stroke="#00786c" stroke-width="3" points="'+vals.map((v,i)=>(10+i*63)+','+(130-110*(v-Math.min(...vals))/(Math.max(...vals)-Math.min(...vals)||1))).join(' ')+'"/></svg>'+table(['월','합성 지표','기사 수','긍정','부정'],rows.slice(-4))+'<p>다음 분기 단순 기준선 · 최근 3개 월평균 '+(vals.slice(-3).reduce((a,b)=>a+b,0)/3).toFixed(3)+' / 최근 관측 유지 '+vals.at(-1)+'</p>'}
 $('#product').onchange=refresh;refresh()
 const results=[]
 for(const [k,runs] of Object.entries(ds.pred))for(const [h,rows] of Object.entries(runs)){
 const m=ds.models[k][h],move=rows.filter(x=>Math.abs(x[1])>.005),pair=[2,3].map(i=>[Math.sqrt(rows.reduce((a,x)=>a+(x[1]-x[i])**2,0)/rows.length),move.filter(x=>Math.sign(x[1])===Math.sign(x[i])).length/move.length])
 results.push([k,h,rows.length,...pair.map(a=>a[0].toFixed(4)+' / '+(a[1]*100).toFixed(1)+'%'),pair.every(([x,y],i)=>Math.abs(x-m['rmse_'+(i?'full':'base')])<1e-8&&Math.abs(y-m['hit_'+(i?'full':'base')])<1e-8)?'일치':'재확인'])
 }
 $('#scores').innerHTML=table(['항목','개월','표본','기준 오차 / 적중','뉴스 반영 / 적중','원본'],results)
 $('#find').oninput=()=>$('#archive').innerHTML=table(['ID','분류','사건'],Object.entries(ds.archive).filter(x=>JSON.stringify(x).includes($('#find').value)).slice(0,40).map(([k,v])=>[k,v[0],v[1].slice(-3).map(a=>a[0]+' '+a[1]).join(' · ')]))
 $('#find').oninput();browse(root,ds,ctx());await registered(root,ctx(),ds)
 }else renderForms(head)
}
async function addFiles(files){
 const p=$('#progress'),lang=$('#lang').value
 const notes=[]
 for(const f of files){
 try{
 p.textContent=f.name
 const x=await extract(f,t=>p.textContent=t,lang)
 if(s.docs.some(d=>d.id===x.id)){notes.push(f.name+' · 중복 제외');continue}
 office('ingest',{id:x.id,raw:x.raw});delete x.raw; s.docs.push(x);try{save()}catch(err){s.docs.pop();throw err}
 notes.push(f.name+' · 등록')
 }catch(err){notes.push(f.name+' · '+err.message)}
 }
 await render();if($('#progress'))$('#progress').textContent=notes.join(' / ')
}
document.onpaste=ev=>{if(page==='library'&&ev.clipboardData.files.length)addFiles([...ev.clipboardData.files])}
function renderForms(head){
 if(page==='report'){
 root.innerHTML=head+card('보고서 근거 선택','<label>등록한 원문<select id="src"><option value="">자료 선택</option>'+opt()+'</select></label><pre id="sample"></pre>'+input('citation','발췌문 · 원문에서 선택하여 붙여넣기','','area')+input('opinion','담당자 의견','','area')+btn('createReport','근거 대조 후 작성','',true))+
 card('저장한 보고서',reports())
 const update=()=>{$('#sample').textContent=s.docs.find(x=>x.id===$('#src').value)?.lines.join('\n')||'먼저 자료함에 보고서 원문을 등록하세요.'}
 $('#src').onchange=()=>{s.draft.source=$('#src').value;s.draft.citation='';$('[data-k=citation]').value='';save();update()};update();reportTools(root,ctx(),opt)
 }else if(page==='buy'){
 const eligible=s.reports.filter(x=>x.category==='market'||(!x.category&&x.title.endsWith('시장동향 검토보고서')))
 const refs='<label>구매 근거 · 시장보고서만 선택<select id="purchaseSource" data-k="purchaseSource"><option value="">직접 작성</option>'+eligible.map(x=>'<option value="'+e(x.id)+'" '+(s.draft.purchaseSource===x.id?'selected':'')+'>'+e(x.title+' · '+x.id)+'</option>').join('')+'</select></label>'
 root.innerHTML=head+card('공통 조건',refs+'<div class="upGrid">'+input('volume','수량 (개)','','number')+input('limit','마감일','','date')+input('money','통화','USD')+input('delivery','인도일','','date')+'</div>'+btn('template','공통 조건을 본문에 넣기')+input('body','조건 본문 · 수치와 단위 대조','','area')+purchaseForm(s,e,true,true)+input('reason','작성·정정 사유')+actions(btn('blank','다음 문안 비우기')+btn('purchase','조건 검증 및 판본 저장','',true)))+
 card('구매 검토 판본',[...s.buy].reverse().map(b=>'<p>'+e(b.id)+' · '+e(b.body)+'</p>'+actions(btn('buyZip','HWPX 4종 + XLSX',b.id)+btn('handover','검토 요청 준비',b.id))).join('')||'판본 저장 후 생성합니다.')
 const b=s.buy.at(-1)
 if(b){
 const a=b.table.slice(0,4).map(t=>t[1])
 const docs=purchaseAudit(b)
 root.insertAdjacentHTML('beforeend',card('최근 구매본 공통 조건 대조 · '+e(b.id),table(['생성 대상','수량','마감일','통화','인도일'],docs.map((text,i)=>[['추진안','안내서','대비표','결재 요약'][i],...text]).concat([['조건표 기준',...a]]))+'<p>현재 조건행·문안·본문 기준 (과거 이력 제외) · 저장 후 외부 편집본은 다시 대조하세요.</p>'))
 }
 purchasePanel(root,ctx());documentTools(root,ctx())
 }else if(page==='team3'){
 root.innerHTML=head+'<p>3조 공개판 r61 · 합성 시험용. 원본 화면에서 직접 연 파일은 이 탭을 떠나기 전 내보내세요.</p><div id="admin"></div><iframe title="3조 공개판" sandbox="allow-scripts allow-downloads allow-modals" src="team3.html"></iframe>'
 const frame=$('iframe'),saved=s.snapshot
 frame.dataset.loading=saved?'1':'0'
 frame.onload=()=>{if(saved)frame.contentWindow.postMessage({type:'t3-load',raw:saved},'*');else frame.dataset.ready='1'}
 admin();adminLink()
 }else if(page==='people'){
 root.innerHTML=head+card('면담 기록','<div class="upGrid">'+input('name','이름')+input('org','소속')+input('met','면담일','','date')+input('due','후속 확인일','','date')+'</div>'+input('memo','면담 내용·약속','','area')+btn('person','기록 저장','',true))+
 card('출장 전 브리핑','<input type="search" id="personSearch" placeholder="이름·소속·이슈"><div id="matches"></div>')
 $('#personSearch').oninput=()=>{$('#matches').innerHTML=s.people.filter(x=>JSON.stringify(x).toLowerCase().includes($('#personSearch').value.toLowerCase())).sort((a,b)=>b.met.localeCompare(a.met)).map(x=>'<h3>'+e(x.name)+' · '+e(x.org)+'</h3><p>'+e(x.met)+'　'+e(x.memo)+'　후속 '+e(x.due||'미지정')+'</p>'+btn('handover','후속 인계',x.id)).join('')};$('#personSearch').oninput()
 peoplePanel(root,ctx());travelPanel(root,ctx())
 }else if(page==='results'){
 root.innerHTML=head+card('업무 처리 현황',table(['업무','판본','상태','담당자','기록 수'],s.jobs.map(x=>[x.title,x.rev,x.stage,x.owner,x.events.length]))+'<p>미해소 대장 '+impact(s).length+'건 · 반려 의견 '+s.jobs.flatMap(x=>x.events).filter(x=>x.action==='반려').length+'건</p>')+card('보고서 보관함',reports())+card('판독·대장 판본','판독 '+s.scan5.length+'건 · 대장 '+s.ledger4.length+'건'+actions(btn('ledgerExcel','대장 내려받기')))
 stats(root,ctx());followPanel(root,ctx());overview(root,ctx());overview150(root,ctx())
 }
}
function reports(){return [...s.reports].reverse().map(x=>'<details><summary>'+e(x.title)+' · '+e(x.id)+' '+e(proofGaps(s,{kind:'보고서',data:x}).join(' / '))+'</summary><pre>'+e(x.lines.join('\n'))+'</pre>'+actions(btn('hw','한글 저장',x.id)+btn('reportSheet','엑셀 근거표',x.id)+btn('handover','검토 요청 준비',x.id))+'</details>').join('')||'저장한 보고서가 없습니다.'}
function admin(){
 const a=$('#admin');if(!a)return
 const data=JSON.parse(s.snapshot||'null'),issues=data?.result?.issues||[]
 a.innerHTML=card('행정 검토 · '+(data?data.edition:'합성 자료를 선택하세요'),data?'<p>원본 경고 '+issues.length+'건 · 담당자 의견을 포함한 현황표를 생성합니다.</p>'+issues.map((x,i)=>'<p>'+e(x.where)+' · '+e(x.msg)+'</p>'+input('who'+i,'담당자')+input('due'+i,'후속 기한','','date')+'<label>진행 상태<select data-k="status'+i+'">'+['미확인','요청','회신 접수','확인 완료'].map(k=>'<option '+(s.draft['status'+i]===k?'selected':'')+'>'+k+'</option>').join('')+'</select></label>'+input('issue'+i,'담당·확인 결과')).join('')+input('adminSeries','행정 업무번호','행정-정기')+input('adminPeriod','해당 분기','2026Q3')+input('t3note','검토 의견')+btn('admin','현황 보고서 저장'):'아래 원본 화면에서 회신을 취합하세요.')
}
window.addEventListener('message',ev=>{
 if(page!=='team3'||ev.source!==$('iframe')?.contentWindow||ev.data?.type!=='t3-case')return
 const frame=$('iframe')
 if(ev.data.restored){frame.dataset.loading='0';frame.dataset.ready='1';admin();return}
 if(ev.data.failed){toast('합성 기록 복원 실패 · 기존 저장본은 유지됩니다.');return}
 if(frame.dataset.loading==='1')return
 if(ev.data.privateRun){
 $('#admin').innerHTML=card('직접 불러온 자료 · 승인된 시험자료만 연계','<p>원본 화면에서 결과를 내보낸 뒤 자료함에 등록하세요. 행정 검토에는 선택한 결과 파일과 담당자 기록만 남습니다.</p>')
 adminLink();return}
 if(!ev.data.raw||ev.data.raw===s.snapshot)return
 const j=JSON.parse(ev.data.raw)
 if(!j.result?.issues)return
 if(s.snapshot&&JSON.stringify(JSON.parse(s.snapshot).result.issues)!==JSON.stringify(j.result.issues))for(const k of Object.keys(s.draft))if(/^(issue|who|due|status)\d+$/.test(k)||k==='t3note')delete s.draft[k]
 s.snapshot=ev.data.raw;save();admin()
})
function required(v){if(!v)throw Error('필수 입력값을 확인하세요.');return v}
function conditions(){return ['volume','limit','money','delivery'].map(k=>required(val(k)))}
function go(k){if(location.hash==='#'+k)render();else location.hash=k}
function addReport(title,lines,meta={}){s.reports.push({...meta,id:'R-'+id(),category:page==='report'?'market':'admin',title,lines:[...lines,'작성자　'+s.team+' '+s.user,'작성일　'+now()]});save();go('results')}
function choose(ext,callback){
 const f=document.createElement('input');f.type='file';f.accept=ext;f.onchange=async()=>{if(f.files[0].size>180*1024**2)throw Error('파일이 너무 큽니다.');callback(await f.files[0].text())};f.click()
}
document.addEventListener('input',ev=>{
 const el=ev.target
 if(el.hasAttribute('data-k')){s.draft[el.dataset.k]=el.value;save()}
 if(el.hasAttribute('data-section')){s.sections??=Array(7).fill('');s.sections[+el.dataset.section]=el.value;save()}
})
document.addEventListener('click',async ev=>{
 if(ev.target.id==='makeIdentity'){
 const el=$('[data-k=user]');if(!el.value.trim())return toast('사용자 이름을 먼저 입력하세요.')
 el.value=el.value.split('#')[0].trim()+'#'+s.device;el.dispatchEvent(new Event('input',{bubbles:true}));return
 }
 if(ev.target.id==='fillPreset'){
 const k=$('#buyPreset').value
 if(!k)return
 const source=k==='직전 문안 재사용'?top('buy').sections:k==='정정 공고'?['변경 사유 검토','직전 공고 확인','변경 적용 기준','검토 의견 확인','변경 문의처 확인','재검토 일정 확인','대비표 첨부']:examples
 document.querySelectorAll('[data-section]').forEach((el,i)=>{if(!el.value.trim()){el.value=source[i];el.dispatchEvent(new Event('input',{bubbles:true}))}});return
 }
 const filter=ev.target.closest('[data-filter]');if(filter&&page==='home'){sessionStorage.setItem('inboxFilter',filter.dataset.filter);go('relay');return}
 const b=ev.target.closest('[data-op]');if(!b)return
 const {op,id:key}=b.dataset
 const doc=s.docs.find(x=>x.id===key)
 if(op==='profile'){
 const name=required(val('user'));if(/[,，]/.test(name))throw Error('이름에는 쉼표를 사용할 수 없습니다.');if(s.user&&s.user!==name&&s.jobs.length)throw Error('진행 이력이 있는 프로필의 이름은 유지하세요.')
 s.user=name;s.team=required(val('team'));save();go('home')
 }else if(op==='go')go(key)
 else if(op==='folder')office('folder')
 else if(op==='original')download(doc.name,Uint8Array.from(atob(doc.raw||office('original',doc.id)),x=>x.charCodeAt(0)))
 else if(op==='remove'&&confirm('저장한 원문을 삭제할까요? 기존 보고서의 발췌문은 유지됩니다.')){s.docs=s.docs.filter(x=>x!==doc);save();render()}
 else if(op==='source'){s.draft.source=key;s.draft.citation='';save();go('report')}
 else if(op==='createReport'){
 const x=s.docs.find(d=>d.id===$('#src').value),quote=val('citation')
 const refs=[...s.clips||[]]
 if(quote){const hit=selection(x,quote);if(!refs.some(t=>t.id===hit.id&&t.unit===hit.unit&&t.start===hit.start&&t.quote===hit.quote))refs.push(hit)}
 const lines=reportLines(s,refs,val('opinion')),period=val('period')
 const series=required(val('reportSeries'));s.clips=[];addReport((period||'')+' 시장동향 검토보고서',lines,{series,period,refs,forecastRefs:evidence(s,period)})
 }else if(op==='template'){s.draft.body=templateBody(conditions());save();render()}
 else if(op==='blank'&&confirm('작성 중인 문안만 비울까요?')){s.sections=Array(7).fill('');save();render()}
 else if(op==='purchase'){
 const a=conditions(),body=required(val('body')),reason=required(val('reason')),sections=[...document.querySelectorAll('[data-section]')].map(x=>x.value.trim())
 if(!/^[1-9]\d{0,5}$/.test(a[0])||!(/^[A-Z]{3}$/.test(a[2]))||a[1]>a[3]||sections.some(x=>x.length<4)||!compareBody(a,body).every(x=>x.ok))throw Error('수량·기한·통화·본문과 필수 문안 7개를 대조하세요.')
 const series=required(val('buySeries')),prev=s.buy.findLast(x=>(x.series||'기존 구매')===series),k='P-'+id(),report=s.reports.find(x=>x.id===$('#purchaseSource').value&&(x.category==='market'||(!x.category&&x.title.endsWith('시장동향 검토보고서')))),source=report?.id||'직접 작성'
 const rows=[...['수량','마감일','통화','인도일'].map((x,i)=>[x,a[i]]),...sections.map((v,i)=>['문안 '+(i+1),v]),['본문',body],['사유',reason]]
 const diff=prev?rows.flatMap(([k,v],i)=>prev.table[i][1]!==v?[k+'　'+prev.table[i][1]+' → '+v]:[]):[]
 s.selectedPurchase=k;s.buy.push({id:k,series,source,volume:a[0],unit:'개',delivery:a[3],sections,body,table:rows,lines:[k,templateBody(a),reason,'출처　'+source,'검토 근거　'+(report?.title||reason),...diff]});save();render()
 }else if(op==='buyZip')download(key+'.zip',await buyZip(s.buy.find(x=>x.id===key)))
 else if(['hw','reportSheet'].includes(op)&&proofGaps(s,{kind:'보고서',data:s.reports.find(x=>x.id===key)}).length)throw Error('미결 또는 근거자료 변경 · 검토 보관함에서 원문과 상태를 다시 확인하세요.')
 else if(op==='reportSheet'){
 const x=s.reports.find(x=>x.id===key)
 download(x.id+'.xlsx',await sheet([['보고서',x.title],['번호',x.id],...finalLines(x).map((t,i)=>[i+1,t]),['원문','위치','식별값'],...(x.refs||[]).map(r=>[r.name,r.where,r.id])]))
 }
 else if(op==='hw'){const x=s.reports.find(x=>x.id===key);download(x.id+'.hwpx',await hwpx(x.title,finalLines(x)))}
 else if(op==='admin'){
 const x=JSON.parse(s.snapshot),issues=x.result.issues
 addReport('후행주기 행정 검토 현황',[x.edition,'원문 경고 '+issues.length+'건',...issues.map((t,i)=>t.where+' · '+t.msg+' / '+[val('who'+i),val('due'+i),val('status'+i),required(val('issue'+i))].join(' · ')),required(val('t3note')),'행정 검토용 · 기술적 검증 제외'],{series:required(val('adminSeries')),period:val('adminPeriod'),tasks:issues.map((t,i)=>({where:t.where,who:val('who'+i),due:val('due'+i),stage:val('status'+i),note:val('issue'+i)}))})
 }else if(op==='person'){
 s.people.push({id:'M-'+id(),contactId:personId(s.people,val('name'),val('org'),val('contactId')),name:required(val('name')),org:required(val('org')),met:required(val('met')),memo:required(val('memo')),due:val('due')});save();render()
 }else if(op==='ledgerExcel')download('관리대장.xlsx',await sheet([['번호','분기','판본','계획','실적','소요','원본','사유'],...s.ledger4.map(x=>[x.code,x.period,x.rev,x.plan,x.actual,x.need,x.origin,x.note])]))
 else if(op==='archive'){if(office('archive'))toast('전체 백업을 저장했습니다.')}
 else if(op==='unarchive'){if(confirm('선택한 백업으로 자료를 복원할까요?')&&office('unarchive'))location.reload()}
 else if(op==='safeBackup')download('백업.foenc',office('protect',{password:secret(),text:office('backup')}))
 else if(op==='safeRestore')choose('.foenc',raw=>{const text=office('unlock',{password:secret(),text:raw});if(confirm('보호한 백업으로 복원할까요?')){office('restore',text);location.reload()}})
 else if(op==='backup')download('FuelOffice-'+new Date().toISOString().slice(0,10)+'.fuelbackup',office('backup'))
 else if(op==='restore')choose('.fuelbackup',raw=>{if(confirm('현재 업무 전체를 백업 시점으로 복원할까요?')){office('restore',raw);location.reload()}})
 else if(op==='undo'&&confirm('해당 시점의 자료 전체로 복원할까요?')){office('undo',key);location.reload()}
 else if(op==='handover'){s.draft.pick=key;save();go('relay')}
 else if(op==='import'||op==='safeImport')choose(op==='import'?'.ai4pm':'.foenc',async raw=>{if(op==='safeImport')raw=office('unlock',{password:secret(),text:raw});const next=await integrate(s,office('open',raw),merge);office('write',JSON.stringify(next));s=next;go('relay');toast('판본 및 검토 기록 확인 완료')})
 else if(op==='send'||op==='safeSend')send(s,key,op==='safeSend')
 else if(op.startsWith('job'))create(ctx(),op,key)
})
window.onhashchange=render
render()
export function syncRestored(){s=JSON.parse(office('read'));return render()}

function adminLink(){
 document.querySelector('#adminLink')?.remove()
 $('#admin').insertAdjacentHTML('afterend','<div id="adminLink">'+card('등록한 r61 결과 · 행정 확인 이력','<details><summary>결과 파일과 후속 업무 연결</summary><select id="recordSource">'+opt()+'</select>'+input('case3','업무번호')+input('q3','기준 분기 2026Q4')+input('loc3','원문 위치·확인 항목')+input('who3a','담당')+input('deadline3','기한','','date')+input('note3','확인 근거')+'<button id="register3">미결 등록</button></details>')+'</div>')
 $('#register3').onclick=()=>{
 const doc=s.docs.find(t=>t.id===$('#recordSource').value),series=required(val('case3')),period=val('q3')
 if(!doc||!/^20\d\dQ[1-4]$/.test(period))return toast('자료와 분기를 확인하세요.')
 const task={where:required(val('loc3')),who:required(val('who3a')),due:required(val('deadline3')),note:required(val('note3')),stage:'미확인'}
 const prior=s.reports.findLast(x=>x.category==='admin'&&x.series===series)
 if(prior?.tasks?.some(t=>t.stage!=='확인 완료'))return toast('업무성과에서 기존 미결을 이월하세요.')
 addReport('r61 행정 확인 · '+series,[doc.name,doc.id,period,...Object.values(task)],{series,period,refs:[{id:doc.id,name:doc.name}],tasks:[task]})
 }
}
