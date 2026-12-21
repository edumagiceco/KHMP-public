import {request,endpoint} from './client.js?v=recover1';
import {previewFile} from './preview.js?v=1';
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const titles={marketlab:'시장정보 분석',forecast:'분기 가격전망',reportdesk:'AI 보고서 작성',handover:'구매 검토 인계',team3:'후행주기 종합관리',desk:'개인 업무비서',connect:'해외 출장·면담',2:'구매·계약',3:'부서 자료',research:'시장동향 조사',docs:'내 문서함',common:'통합 업무함',showroom:'결과물 전시',tour3:'3분 무료 체험'};
const link=(path,title=titles[path])=>`<a href="#${path}">${escape(title)} →</a>`;
const date=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
const key=h=>'up.home.'+(h.pilot||h.storageId);
function prefs(h){
 try{const p=JSON.parse(sessionStorage.getItem(key(h)))||{};return {recent:(p.recent||[]).filter(x=>Object.hasOwn(titles,x)),pins:(p.pins||[]).filter(x=>Object.hasOwn(titles,x))}}catch{return {recent:[],pins:[]}}
}
let current='0',identity;
export function remember(page,h){
 lastHash=location.hash||'#0';current=String(page);identity=h;
 if(!Object.hasOwn(titles,current))return;
 const p=prefs(h);p.recent=[current,...p.recent.filter(x=>x!==current)].slice(0,4);
 sessionStorage.setItem(key(h),JSON.stringify(p));
}
function personal(h,role){
 const p=prefs(h);
 const lead=role==='검토자'?['common','reportdesk','team3']:role==='작성자'?['marketlab','forecast','team3']:['tour3','showroom','common'];
 return `<section class="upCard"><div class="spread"><h2>${escape(role)} · 바로가기</h2>${link('helpdesk','사용 안내·용어')}</div>
 <div class="upActions">${lead.map(x=>link(x)).join('')}</div>
 <p>최근 방문　${p.recent.map(x=>link(x)).join('　')||'업무를 열면 이 탭에 표시됩니다.'}</p>
 <details><summary>즐겨찾기 편집 · 이 탭에만 저장</summary><div class="upActions">${Object.entries(titles).map(([k,v])=>`<button data-pin="${k}" aria-pressed="${p.pins.includes(k)}">${p.pins.includes(k)?'★':'☆'} ${v}</button>`).join('')}</div></details>
 <div id="upPins" class="upActions">${p.pins.map(x=>link(x)).join('')}</div></section>`
}
function destination(j){
 if(['검토 완료','구매 인계','수신 완료'].includes(j.state))return ['handover',j.state==='검토 완료'?'검토본 다운로드·구매 인계':'구매 인계 현황'];
 if(j.draft)return ['reportdesk','작성하던 보고서 열기'];
 return Object.entries(j.checks||{}).length&&Object.entries(j.checks).every(([,v])=>v)?['reportdesk','보고서 초안 작성']:['forecast','품목 판단 이어하기'];
}
function qdJob(d,h){
 let j=d.job;
 const ref=sessionStorage.getItem('qd.active.'+h.storageId+'.'+(h.pilot||'visit'));
 if(ref&&d.records.some(x=>x.ref===ref)&&ref!==j?.ref)return request(endpoint('qd/load'),{ref}).then(v=>qdJob({...v,records:[]},h))
 if(!j)return null;
 return {...j,checks:Object.fromEntries(Object.entries(d.data.products).filter(([,x])=>j.sources[x.refs[0]]).map(([k])=>[k,!!j.decisions[k]]))}
}
export function home(article,h,role){
 const resume=article.querySelector('#uxResume'),quarter=article.querySelector('#upQuarter'),team=article.querySelector('#upTeam');
 article.querySelector('#upPersonal').innerHTML=personal(h,role);
 article.querySelector('#upClock').textContent='오늘 '+date()+' 한국시간 · 시장자료 2026-12-17 기준 · 실습 분기 2026년 4분기';
 request(endpoint('qd/load'),{}).then(d=>qdJob(d,h)).then(j=>{
  if(!quarter.isConnected)return;
  if(!j){quarter.textContent='저장된 분기 업무 없음 · 예시로 결과를 먼저 확인하세요.';return}
  const [path,title]=destination(j);resume.href='#'+path;resume.textContent=title+' →';
  quarter.textContent='최근 분기 업무 '+j.ref+' · '+j.state;
 }).catch(()=>quarter.textContent='분기 업무 조회 실패 · 시장정보 분석에서 다시 확인하세요.');
 request(endpoint('t3/list'),{}).then(d=>{
  if(!team.isConnected)return;
  const rows=d.rows||[];
  if(rows.length)team.textContent='열람 '+rows.length+'건 · 검토 대기 '+rows.filter(x=>x.stage==='검토 요청').length+'건 · 최근 '+rows[0].period;
 }).catch(()=>team.textContent='후행주기에서 다시 확인하세요.');
}
const glossary=[
 ['판본','저장 시점별 업무 사본입니다. 검토를 마친 판본은 이후 수정본과 구분됩니다.'],
 ['대조와 해소','대조는 담당자가 확인한 기록입니다. 정정자료를 다시 검사해 경고가 사라져야 해소로 기록됩니다.'],
 ['정정호','기존 발표 내용을 수정해 다시 발행한 자료입니다. 같은 기간과 단위인지 먼저 확인하세요.'],
 ['USD/lb','파운드당 미국 달러입니다. 교육용 지수와 합산하지 않습니다.'],
 ['부분 관측','분기 중 일부 월만 관측된 상태입니다. 분기 확정값과 구분하세요.'],
 ['근거 연결률','필수 근거 번호를 문안에 연결한 비율입니다. 원자료나 판단의 정확도 점수가 아닙니다.'],
 ['인계와 수신','작성자의 전달 기록과 받는 사람의 확인 기록은 별도입니다. 외부로 실제 발송되지 않습니다.'],
 ['역할','작성자는 입력과 제출, 검토자는 제출본 확인과 보완 요청을 맡습니다. 통합 시연은 두 역할을 연습합니다. 비용 관리는 별도 관리자 인증이 필요합니다.']
];
const examples=[['brief','한글 · 3조 부서장 요약','가상 자료 접수부터 검토까지 한 페이지'],['hwpx','한글 · 분기 보고서','공개 통계와 합성 지표로 작성한 검토본'],['xlsx','Excel · 분기 대조표','계산 기준과 담당자 판단 비교'],['pptx','PPT · 본부별 보고','3조 가상 본부 자료로 생성한 편집용 슬라이드']];
function gallery(){return `<h1>완성된 결과물</h1><div class="upPreview"><strong>예시 전용 · 기존 시험에서 생성한 문서</strong><p>현재 업무와 무관합니다. 파일 열람은 무료이며 원본 업무에 반영되지 않습니다.</p></div>
 <div class="upGrid">${examples.map(([id,title,info])=>`<section class="upCard"><h2>${title}</h2><p>${info}</p><div class="upActions"><button data-art="${id}">미리보기</button><a href="uxsample.php?kind=${id}" download>내려받기 ↓</a></div></section>`).join('')}</div>
 <div class="upActions">${link('marketlab','내 업무 시작')} ${link('tour3')} ${link('docs')}</div>`}
const course=[
 ['0:00–0:40','시장의 변화 읽기','3분기 평균 70.93 USD/lb와 10월 월평균 72.89를 비교합니다. 10월만으로 4분기 가격을 확정할 수 있을까요?','11월과 12월을 포함하지 않아 4분기는 부분 관측입니다.'],
 ['0:40–1:20','판단과 근거 남기기','예시 대조표에서 계산 기준과 채택값, 판단 보류를 구분해 보세요.','담당자가 판단 이유와 반대 근거, 다시 검토할 조건을 기록합니다.'],
 ['1:20–2:10','검토 문안 확인','무료 보고서 예시의 근거와 한계를 확인하세요.','AI 문안 검증 후에도 업무 판단과 최종 확인은 담당자가 맡습니다.'],
 ['2:10–3:00','검토 결과 인계','검토 완료 후 전달할 판본을 고르고 구매 담당자가 수신 의견을 남깁니다.','검토 이후 근거가 바뀌면 새 판본으로 다시 확인합니다.']
];
function walk(i){
 const x=course[i];
 return `<h1>3분 무료 체험</h1><div class="upPreview">예시 전용 · 업무 생성, 저장, 유료 AI 호출 없음</div><section class="upCard"><small>${i+1} / 4 · ${x[0]}</small><h2>${x[1]}</h2><p>${x[2]}</p>
 <details><summary>확인 포인트 보기</summary><p>${x[3]}</p></details><div class="upActions">${i?'<button data-step="'+(i-1)+'">이전</button>':''}<button data-art="${i<2?'xlsx':'hwpx'}">예시 자료 보기</button>${i<3?'<button class="primary" data-step="'+(i+1)+'">다음 단계 →</button>':link('marketlab','체험 완료 · 시장자료 선택하기')}</div></section>${link('learn','다른 실습 과정 보기')}`
}
export async function mount(article,page,h,role,summary){
 article.innerHTML='<div id="upRoot"></div>';const target=article.firstChild;
 if(page==='tour3'){target.innerHTML=walk(0);return}
 if(page==='showroom'){target.innerHTML=gallery();return}
 if(page==='helpdesk'){
  target.innerHTML=`<h1>업무 도움말과 용어</h1><p>현재 역할 · ${escape(role)}　${link('tour3')}</p><section class="upCard">${glossary.map(([term,meaning])=>`<details><summary>${term}</summary><p>${meaning}</p></details>`).join('')}</section>${link('0','업무 홈')}`;return
 }
 target.innerHTML=`<h1>연료실 통합 업무함</h1><p>${date()} 한국시간 · ${escape(role)} · 현재 열람 범위</p>
 <div class="upGrid"><section class="upCard" id="upQ">분기 업무 조회 중…</section>
 <section class="upCard"><h2>구매·자료 취합</h2><p>구매 · ${escape(summary.purchase)}</p><p>취합 · ${escape(summary.depart)}</p><div class="upActions">${link('2')} ${link('3')}</div></section>
 <section id="upC" class="upCard">면담 조회 중…</section><section id="upT" class="upCard">후행주기 조회 중…</section></div>`;
 const fill=async(id,title,task,render)=>{
  const node=target.querySelector(id);try{const res=await task;node.innerHTML='<h2>'+title+'</h2>'+render(res)}catch{node.textContent=title+' 조회 실패 · 다시 열어 주세요.'}
 };
 await Promise.all([
 fill('#upQ','시장·분기 업무',request(endpoint('qd/load'),{}),r=>r.records.map(x=>`<p><a href="#${['검토 완료','구매 인계','수신 완료'].includes(x.state)?'handover':x.state==='전망 검토 중'||x.state.startsWith('근거')?'forecast':'reportdesk'}" data-qjob="${escape(x.ref)}">${escape(x.ref)} · ${escape(x.state)} ↗</a></p>`).join('')||link('marketlab','새 분기 업무 시작')),
 fill('#upC','해외 면담',request(endpoint('connect/summary'),{staff:summary.staff}),d=>`<p>${escape(d.staff)} · 기한 경과 ${d.overdue} / 오늘 ${d.today} / 예정 ${d.upcoming}</p>${d.mine.map(x=>'<p>'+escape(x)+'</p>').join('')}${link('desk','개인 업무비서에서 확인')}`),
 fill('#upT','후행주기',request(endpoint('t3/list'),{}),d=>(d.rows||[]).map(x=>`<p><a href="#team3" data-tjob="${escape(x.job)}">${escape(x.period)} · ${escape(x.job)} · ${escape(x.stage)} ↗</a></p>`).join('')||link('team3','후행주기 시작'))])
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-pin],[data-step],[data-art],[data-qjob],[data-tjob]');if(!b)return;
 const d=b.dataset,h=identity;
 if(d.qjob)sessionStorage.setItem('qd.active.'+h.storageId+'.'+(h.pilot||'visit'),d.qjob);
 if(d.tjob)localStorage.setItem('t3work:'+(h.pilot||h.storageId),d.tjob);
 if(d.step!==undefined)document.querySelector('#upRoot').innerHTML=walk(+d.step);
 if(d.pin){
  const p=prefs(h);p.pins=p.pins.includes(d.pin)?p.pins.filter(x=>x!==d.pin):[...p.pins,d.pin];
  sessionStorage.setItem(key(h),JSON.stringify(p));b.setAttribute('aria-pressed',String(p.pins.includes(d.pin)));b.textContent=(p.pins.includes(d.pin)?'★ ':'☆ ')+titles[d.pin];
  document.querySelector('#upPins').innerHTML=p.pins.map(x=>link(x)).join('　')
 }
 if(d.art){
   const name=d.art,url='uxsample.php?kind='+name;
   b.disabled=true;
   try{
    const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error();
    if(name==='pptx'){
      const {unzipSync}=await import('./vendor/fflate.js');
      const files=unzipSync(new Uint8Array(await r.arrayBuffer())),slides=Object.keys(files).filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
      if(!slides.length)throw Error();
      const modal=document.createElement('dialog');modal.className='upSlides';
      modal.innerHTML='<div class="spread"><h2>가상 본부 보고 · 슬라이드 텍스트 미리보기</h2><button>닫기</button></div><a href="'+url+'">PPT 원본 다운로드</a>';
      for(const [idx,k] of slides.entries()){
       const xml=new DOMParser().parseFromString(new TextDecoder().decode(files[k]),'application/xml');
       const p=document.createElement('p');p.textContent=(idx+1)+'쪽 · '+Array.from(xml.getElementsByTagNameNS('*','t'),v=>v.textContent).join('  ');modal.append(p)
      }
      modal.querySelector('button').onclick=()=>modal.close();modal.onclose=()=>modal.remove();document.body.append(modal);modal.showModal()
    }else await previewFile(await r.blob(),'교육용 예시.'+(name==='brief'?'hwpx':name))
   }catch{alert('예시를 열지 못했습니다. 접속 상태를 확인하세요.')}finally{b.disabled=false}
 }
});

let estimateCache=null,expiry=0;
export async function estimate(root,health){
 const node=root.querySelector('[data-estimate]');if(!node)return;
 if(health.reportMode!=='api'){node.textContent='이 환경에서는 무료 예시만 이용할 수 있습니다.';return}
 try{
   if(!estimateCache||Date.now()>expiry){estimateCache=request(endpoint('ux/info'),{});expiry=Date.now()+30000}
   const x=await estimateCache,d=x[node.dataset.estimate],model=node.dataset.estimate==='team3'?health.models.team3:health.models.research;
   node.textContent=(model||'지정 모델')+' · '+(d?.n?'최근 '+d.n+'건 평균 약 '+(+d.price*1327.7/1e9).toFixed(2)+'원'+(d.ms!=null?' / '+(d.ms/1000).toFixed(1)+'초':' / 시간 집계 중'):'동일 업무 표본 수집 중')+' · 서버 잔여 '+x.remaining+'회';
   const cap=document.createElement('small');cap.textContent='최근 30일 최대 20건 · 1달러 1,327.7원 가정 · 실제 청구액과 다를 수 있습니다.';node.append(cap)
 }catch{estimateCache=null;node.textContent='예상 비용 조회 불가 · 실행하면 유료 요청이 발생합니다.'}
}
let running=false,changedNode=null;
export function aiProgress(root,label){
 running=true;
 const box=document.createElement('div');box.className='upRun';box.setAttribute('role','status');
 const start=Date.now();document.body.append(box);
 const paint=()=>{box.innerHTML=`<b>${escape(label)} · ${Math.floor((Date.now()-start)/1000)}초</b><p>입력 확인 ✓　→　AI 작성 및 독립 검증 중　→　결과 대기</p><progress aria-label="AI 응답 대기"></progress>`};
 paint();const timer=setInterval(paint,1000);
 return result=>{
   running=false;expiry=0;clearInterval(timer);
   const accepted=result?.ok??(result?.result==='ok'),rounds=result?.trail?.length||1;
   box.textContent=!result?'처리 중단 · 재시도 전에 사용 내역을 확인하세요.':label+' · 작성 완료 → '+(rounds===2?'자동 보완 → 재검증':'독립 검증')+(accepted?' 통과':' 보류')+' · '+((Date.now()-start)/1000).toFixed(1)+'초';
   setTimeout(()=>box.remove(),5500)
 }
}
let lastHash=location.hash||'#0';
export function previous(){return lastHash}
function unsaved(){
 const q=document.querySelector('#qdRoot');
 if(running||q?.upUnsaved?.()==='busy')return 'busy';
 if(document.querySelector('#t3')?.upManual?.()||q?.upUnsaved?.()==='dirty'||changedNode?.isConnected)return 'dirty'
}
export function canLeave(){
 const state=unsaved();if(!state)return true;
 if(state==='busy'){alert('처리 중입니다. 결과를 확인한 후 이동하세요.');return false}
 if(!confirm('저장하지 않은 입력이 있습니다. 내용을 버리고 이동할까요?'))return false;
 changedNode=null;document.querySelector('#t3')?.upClear?.();document.querySelector('#qdRoot')?.upDiscard?.();return true
}
window.addEventListener('beforeunload',ev=>{if(unsaved()){ev.preventDefault();ev.returnValue=true}});
document.addEventListener('input',ev=>{
 const x=ev.target;
 if(!x.closest('article')||x.closest('#t3,#qdRoot,#upRoot,#uxSearch,#costDesk')||x.matches('input[type=search],input[type=password],input[type=file]'))return;
 if(x.matches('textarea,input[type=text],input:not([type]),input[type=number],input[type=date]')&&!x.readOnly)changedNode=x
},true);
document.addEventListener('click',ev=>{
 const a=ev.target.closest('a[href^="#"],button[data-jump],#logout,[data-a=reset]');
 if(!a||a.target||a.hash===location.hash||['menu','close'].includes(a.dataset.jump))return;
 if(!canLeave()){ev.preventDefault();ev.stopImmediatePropagation()}
},true);
