import {estimate,aiProgress} from './uxplus.js?v=u4';
import {request,endpoint} from './client.js?v=recover1';
import {previewFile} from './preview.js?v=1';
import {reportPdf} from './t1pdf.js?v=qd1';
const paths=['marketlab','forecast','reportdesk','handover'];
const names=['시장정보 분석','분기 가격전망','AI 보고서 작성','구매 검토 인계'];
const fmt=(n,d=2)=>n==null?'보류':Number(n).toLocaleString('ko-KR',{minimumFractionDigits:d,maximumFractionDigits:d});
const plus=n=>(n>0?'+':'')+fmt(n);
export function quarterHome(){
 return `<div class="qdHome"><section><small>연료실　/　2026년 4분기 시장 검토</small>
 <h1>10월 가격만으로 분기 전망을 바꿀까요?</h1>
 <p>IMF 세계 우라늄 기준가격　·　USD/lb　·　12월 17일 검토 자료</p>
 <div><span>3분기 평균<b>70.93</b></span><span>전분기 대비<b>+2.52%</b></span><span>10월 월평균<b>72.89</b></span></div>
 <a class="qdGo" href="#marketlab">시장자료 대조 시작 →</a>　<a href="#showroom" id="uxResume">완성된 예시 보고서 보기</a></section>
 <section class="qdIntro"><small>자료가 준비되어 있습니다</small><h2>이번 분기 검토 순서</h2>
 ${paths.map((p,i)=>`<a href="#${p}"><b>0${i+1}</b> ${names[i]} <span>→</span></a>`).join('')}
 <p>정광은 공개 관측값을, 변환·농축은 내장된 교육용 표를 사용합니다.</p></section></div>`;
}
export async function mount(root,e,health,page,role,transfer){
 const $=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)],store='qd.active.'+health.storageId+'.'+(health.pilot||'visit');
 const api=async(op,body={},file=false)=>{
   const res=await request(endpoint('qd/'+op,file?{}:{feedback:1}),body,file);
   if(res.ok===false)throw Object.assign(new Error(res.validation),{status:res.status});
   return res;
 };
 let loaded=await api('load'),{data:d,records,writer,reviewer}=loaded,j=loaded.job;
 const active=sessionStorage.getItem(store);
 if(active&&active!==j?.ref&&records.some(r=>r.ref===active))j=(await api('load',{ref:active})).job;
 let stage=paths.indexOf(page),product='umo',busy=false,notice='',dirty=false;
 root.upUnsaved=()=>busy?'busy':dirty?'dirty':'';
 root.upDiscard=()=>{dirty=false};
 if(!health.pilot){writer=writer&&role!=='검토자';reviewer=reviewer&&role!=='작성자'}
 const owned=()=>writer&&(!j||j.writer===(health.pilot||'통합 시연'));
 const todo=()=>j?Object.entries(d.products).filter(([k,p])=>j.sources[p.refs[0]]&&!j.decisions[k]).map(([,p])=>p.name):[];
 const closed=()=>['검토 완료','구매 인계','수신 완료'].includes(j?.state);
 const steps=()=>!j?['진행 중','대기','대기','대기']:['완료',todo().length?'남은 품목 '+todo().length+'개':'완료',
   todo().length?'대기':!j.draft?'작성 전':closed()?'완료':j.state,
   !closed()?'대기':j.state==='수신 완료'?'완료':j.state==='구매 인계'?'수신 대기':'인계 전'];
 const sample=(saved,text)=>saved===undefined||saved===text;
 const hint=(on)=>`<em class="qdHint" ${on?'':'hidden'}>예시 문구입니다 · 고치지 않으면 예시 그대로 저장됩니다</em>`;
 const link=(idx,txt)=>`<a class="qdGo" href="#${paths[idx]}">${txt||names[idx]+' →'}</a>`;
 const button=(op,label,disabled=false)=>`<button type="button" data-q="${op}" ${disabled?'disabled':''}>${label}</button>`;
 const card=(title,html)=>`<section class="qdCard"><h2>${title}</h2>${html}</section>`;
 const note=x=>`<div class="qdNote">${x}</div>`;
 const tab=(headers,rows)=>`<div class="qdScroll"><table><thead><tr>${headers.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
 const tiles=rows=>`<div class="qdTiles">${rows.map(([l,x,t])=>`<div><small>${l}</small><strong>${x}</strong><span>${t}</span></div>`).join('')}</div>`;
 const option=(s,v)=>`<option ${s===v?'selected':''}>${e(s)}</option>`;
 const modes={'기준 채택':'계산값 그대로 채택','수정 채택':'담당자 조정값으로 채택','판단 보류':'판단 보류'},modeName=m=>modes[m]||m;
 const source=(id,choose=false)=>{
  // R numbers are scoped to the saved job, not the current list of available sources.
  if(/^R[1-4]$/.test(id)){
   const clip=j?.clips?.[Number(id.slice(1))-1];
   if(!clip?.approved||!clip.excerpt)return note('['+e(id)+'] 승인된 기사 발췌를 찾을 수 없습니다. 근거를 다시 확인하세요.');
   const link=/^https:\/\//i.test(clip.url||'')?`<a href="${e(clip.url)}" target="_blank" rel="noopener noreferrer">공개 기사 원문 열기 ↗</a>`:'';
   return `<div class="qdSrc" data-article="${id}"><div><b>[${id}] ${e(clip.label)}</b>　<small>${e(clip.date)} · 승인 공개 기사</small></div><p>${e(clip.excerpt)}</p>${link}</div>`;
  }
  if(!Object.hasOwn(d.sources,id))return note('근거 번호를 확인하세요.');
  const [name,date,url,body,type]=d.sources[id];
  return `<div class="qdSrc"><div>${choose?`<input aria-label="${name}" type="checkbox" name="ref" value="${id}" ${!j||j.sources[id]?'checked':''}>`:''}<b>[${id}] ${name}</b>　<small>${date} · ${type}</small></div><p>${body}</p><a href="${url}" target="_blank" rel="noopener noreferrer">원표 열기 ↗</a></div>`;
 };
 const freshness=items=>'승인 후보 '+items.filter(x=>x.approved).length+'건 · 중복/정정 후보 '+items.filter(x=>/중복|정정/.test(x.update||'')).length+'건 · 고정 통계 기준 '+d.asof+' · 시장분석 화면에서 5분마다 새 후보 확인'
 const watch=setInterval(async()=>{
   if(!root.isConnected||stage!==0){clearInterval(watch);return}
   if(document.hidden)return
   try{
     const next=await api('load')
     if(!root.isConnected)return
     const changed=(next.choices||[]).filter(x=>!loaded.choices.some(v=>x.key===v.key))
     $('#freshness').textContent=freshness(next.choices||[])+' / 신규 '+changed.length+'건 · '+new Date().toLocaleTimeString('ko-KR')+(changed.length?' · 갱신 버튼으로 반영하세요.':'')
   }catch{if(root.isConnected&&$('#freshness'))$('#freshness').textContent='갱신 확인 실패 · 다시 시도하세요.'}
 },300000)
 function market(){
  const values=Object.values(d.q),last=values.at(-1),prev=values.at(-2);
  const chart=`<svg role="img" aria-label="5개 분기 기준가격" viewBox="0 0 800 222"><path d="M38 45H765 M38 103H765 M38 162H765" stroke="#d6e3e6" stroke-dasharray="6 5"/>
   <polyline fill="none" stroke="#007968" stroke-width="4" points="${values.map((x,i)=>[74+i*162,162-(x-60)*10]).join(' ')}"/>
   ${values.map((v,i)=>`<g transform="translate(${74+i*162} 0)"><circle cy="${162-(v-60)*10}" r="7" fill="#007968"/><text y="${140-(v-60)*10}">${fmt(v)}</text><text y="204">${Object.keys(d.q)[i]}</text></g>`).join('')}</svg>`;
  return tiles([['완료 분기 · 2026 Q3',fmt(last),'IMF 세계 기준가 · USD/lb'],['전분기 대비',plus((last/prev-1)*100)+'%',plus(last-prev)+' USD/lb'],['4분기 부분 관측',fmt(d.monthly['2026-10']),'10월만 포함 · 확정 보류'],['미국 연간 구매가','58.46','2025년 EIA · 직접 비교 제외']])+
  `<div class="qdNext"><span>${j?'이 업무의 근거는 이미 선택돼 있습니다.':'수치를 확인했으면 아래에서 보고서에 넣을 근거를 고르고 전망 검토를 시작하세요.'}</span>${j?link(1,'분기 가격전망 이어서 하기 →'):button('jump','근거 선택으로 이동 ↓')}</div>
  <div class="qdPair">${card('세계 우라늄 기준가격 · 분기 평균',chart+'<p>IMF Primary Commodity Prices · FRED 제공 · 명목 USD/lb. 그래프는 60달러 부근부터 표시합니다.</p>')}
  ${card('원표 재계산',tab(['월','월평균'],Object.entries(d.monthly).map(([m,v])=>[m,fmt(v,5)]))+note('7~9월 평균과 공표 분기 평균의 차이는 반올림 허용 범위 안입니다. 10월은 다음 분기로 분리합니다.'))}</div>`+
  card('보고서에 포함할 자료',`<p id="qdPick">1조 시장자료 집계 방식과 사전 공유 보고서의 발행호 비교 절차를 적용했습니다. 처음에는 전체 자료가 선택됩니다. 정광만 검토하려면 변환·농축 두 쌍을 해제하세요.</p>
    <div class="qdActions">${button('core','정광과 미국 통계만')}${button('all','세 품목 모두')}<a href="#actual">1조 EIA 원표 검산 ↗</a></div>
    <div class="qdSources">${Object.keys(d.sources).map(id=>source(id,true)).join('')}</div>
    <div class="qdActions"><label>다음 점검일<input id="cadence" type="date" value="${e(localStorage.getItem('cycle.next.'+health.storageId)||'')}"></label><small id="cadenceState">${(localStorage.getItem('cycle.next.'+health.storageId)||'9999')<=new Date(Date.now()+32400000).toISOString().slice(0,10)?'갱신 점검 필요':'점검일을 지정하세요'}</small><button type="button" data-q="refresh">최신 승인 자료·정정 후보 갱신</button><label>판본 구분<select id="edition"><option>신규</option><option>추가</option><option>정정</option></select></label></div>
    <label>정정·복수 출처 대조 의견<input id="editionNote" maxlength="180" placeholder="발표 주체와 정정 근거, 인용 차이를 기록하세요."></label><div id="sourceCompare" class="qdNote"></div>
    <div class="upPreview" id="freshness">${freshness(loaded.choices||[])} · 조회 ${new Date().toLocaleString('ko-KR')}</div>
    <details><summary>기준일과 과거 전망 오차 · ${d.history.length}개 분기</summary><p>승인 후보만 다시 조회합니다. 고정 통계는 별도 갱신이 필요합니다. 이전 분기 검산이며 미래 실적은 제외했습니다.</p>${tab(['분기','실제','유지 오차','변화폭 반복 오차'],d.history.map(([q,...x])=>[q,...x.map(v=>fmt(v,3))]))}<p>평균 절대오차 · ${[2,3].map((i)=>fmt(d.history.reduce((t,x)=>t+Math.abs(x[i]),0)/d.history.length,3)).join(' / ')} USD/lb</p></details>
    <details><summary>시장조사·정보지 근거 추가 · 최대 4건</summary><p>승인 자료만 선택할 수 있습니다. 기준일 이내 공개 기사 발췌는 동의 후 AI가 활용합니다. 정보지는 담당자 대조용입니다.</p>${[...new Map([...(j?.clips||[]),...(loaded.choices||[])].map(x=>[x.key,x])).values()].map(x=>`<label><input type="checkbox" name="clip" ${x.approved?'':'disabled'} value="${e(x.key)}" ${j?.clips?.some(c=>c.key===x.key)?'checked':''}>[${e((x.update||'기존 판본')+' · '+(x.freshness||x.date))}] ${e(x.label)} · ${e(x.line)}</label>`).join('')||'<a href="#research">시장조사 보고서부터 작성하기</a>'}</details>
    <div class="qdActions">${button('start',j?'새 업무로 시작':'선택 근거로 전망 검토 →',!writer)}${j&&owned()?button('sources','선택 변경 후 다시 검토'):''}${j?link(1,'기존 업무 이어서 보기'):''}</div>`)+
   note('정광은 실제 관측값을 활용한 교육용 판단입니다. 변환·농축은 구독 원문을 대체한 가상 발행호이며 세 지표를 합산하지 않습니다. <a href="#labpractice">1조 합성 통계와 모형 실습 열기</a>');
 }
 function summary(){
  return tab(['품목','범위','계산 기준값','채택값','판단'],Object.entries(d.products).map(([k,p])=>{
   const v=j.decisions[k];return [p.name,p.target+' · '+p.unit,v?fmt(v.base):'—',v?fmt(v.value):'—',v?modeName(v.mode):j.sources[p.refs[0]]?'미작성':'범위 외']
  }));
 }
 function forecast(){
  const p=d.products[product],v=j.decisions[product],m=v?.method||Object.keys(p.methods)[0],a=product==='umo';
  const why=a?'완료 분기를 기준으로 두고 10월 관측은 별도로 확인합니다.':'같은 지역과 대상 연도의 장기 지표를 비교하고 정정호를 우선합니다.';
  return card('검토 현황',summary()+`<div class="qdActions">${Object.entries(d.products).map(([k,x])=>`<button data-p="${k}" class="${product===k?'picked':''}" ${!j.sources[x.refs[0]]?'disabled':''}>${x.name} · ${j.decisions[k]?modeName(j.decisions[k].mode):x.unit}</button>`).join('')}</div>`)+
  card(p.name+' · '+p.target,`<small>${p.basis} / ${p.unit}</small>`+
   tiles([[a?'2026 Q2':'5월호',fmt(p.prior),p.unit],[a?'2026 Q3':'12월 정정호',fmt(p.current),p.unit],[a?'전분기 대비':'동일 연도 전망 차이',plus(p.current-p.prior),a?'완료 관측끼리 비교':'실현 변동 아님']])+
   `<div class="qdSources">${p.refs.map(id=>source(id)).join('')}</div>`+
   (a?`<details><summary>이전 세 분기에서 계산 방식을 비교하면?</summary>${tab(['분기','관측','유지 오차','변화폭 반복 오차'],d.history.map(([t,...vals])=>[t,...vals.map(x=>fmt(x,3))]))}<p>실제 관측과의 절대 차이 · 3건의 모의 비교로 예측력을 확정할 수 없습니다.</p></details>`:'')+
   `<p class="qdNote">사유·조정값은 닷홈에 저장되며 외부 AI로 전송되지 않습니다. 방문자는 최대 1일, 실증키는 같은 조 검토자와 30일간 공유합니다.</p><form id="qdDecision" novalidate><fieldset ${owned()?'':'disabled'}>
   <div class="qdFields"><label>계산 기준<select name="method">${Object.keys(p.methods).map(x=>option(x,m)).join('')}</select></label>
   <label>검토 판단<select name="mode">${Object.keys(modes).map(x=>`<option value="${x}" ${x===v?.mode?'selected':''}>${modes[x]}</option>`).join('')}</select></label>
   <label>조정값 · ${p.unit}<input type="number" min=".01" max="999999" step=".01" name="value" value="${v?.value??''}"></label></div>
   <div class="qdNote" id="qdCalc"></div><p>${a?'유지는 3분기 평균, 3개 분기 평균은 1~3분기 산술평균, 변화폭 반복은 3분기 값에 직전 증감폭을 한 번 더합니다.':'정정호와 이전호의 전망 차이를 확인하세요. 정정호 수치와 담당자 판단값을 따로 기록합니다.'}</p>
   <label>판단 사유${hint(sample(v?.why,why))}<textarea name="why" class="${sample(v?.why,why)?'qdSample':''}" data-sample="${e(why)}" required minlength="8" maxlength="180">${e(v?.why||why)}</textarea></label>
   <label>반대 근거와 한계${hint(sample(v?.against,p.risk))}<textarea name="against" class="${sample(v?.against,p.risk)?'qdSample':''}" data-sample="${e(p.risk)}" required minlength="6" maxlength="180">${e(v?.against||p.risk)}</textarea></label>
   <label>다시 검토할 조건${hint(sample(v?.recheck,p.question))}<textarea name="recheck" class="${sample(v?.recheck,p.question)?'qdSample':''}" data-sample="${e(p.question)}" required minlength="6" maxlength="180">${e(v?.recheck||p.question)}</textarea></label>
   <label><input type="checkbox" name="checked" required>원표·단위와 문안을 대조했습니다. 변경하면 이전 검토와 인계가 중지됩니다.</label>
   <button class="picked">${todo().filter(x=>x!==p.name).length?'판단 저장 후 다음 품목 →':'판단 저장 후 보고서 작성 →'}</button></fieldset></form>`)+
   `<div class="qdActions">${todo().length?`<span class="qdWait">남은 품목 · ${todo().map(e).join(', ')} — 모두 저장하면 보고서를 작성할 수 있습니다.</span>`:link(2)}<a href="#quarterpractice">기존 분기 실증·사후평가 열기</a></div>`;
 }
 function calc(){
  const form=$('#qdDecision');if(!form)return;
  const {mode,value,method}=form.elements,p=d.products[product];
  const base=Number(p.methods[method.value].toFixed(2)),edit=mode.value==='수정 채택';
  value.disabled=!edit;value.required=edit;
  $('#qdCalc').textContent='계산 기준 '+fmt(base)+' '+p.unit+'　/　'+(mode.value==='판단 보류'?'미채택 · 보고서에 보류로 기록':edit?(value.value?'기준 대비 '+plus(+value.value-base):'담당자 조정값을 입력하세요.'):'채택 예정 '+fmt(base));
 }
 function report(){
  const ready=!todo().length;
  const a=j.draft;
  return card('분기 보고서 구성',summary()+(j.editions||[]).filter(v=>v.lines.length).map(v=>'<p>'+e(v.kind+' · '+v.at+' · '+v.memo)+'</p>'+v.lines.map(x=>'<p>'+e(x)+'</p>').join('')+(v.prior?.length?'<small>이전 자료 '+e(v.prior.join(' / '))+'</small>':'')).join('')+(j.clips||[]).map((x,i)=>`<p>R${i+1} · ${e(x.label)} · ${e(x.date)} · ${x.excerpt?'공개 발췌 전송 대상':'담당자 대조'}<br>${e(x.excerpt||x.line)}</p>`).join('')+(ready?`<div class="qdActions"><label>보고 대상 <select id="qdAudience">${['실무자','부서장'].map(x=>option(x,j.audience)).join('')}</select></label>
  ${button('example',a?'무료 예시로 다시 작성':'무료 예시로 작성',!owned())}${a?button('todraft','작성된 보고서 보기 ↓'):''}</div>
  ${health.reportMode==='api'?`<div class="qdPaid"><div><div class="upEstimate" data-estimate="quarter">최근 생성 기록 조회 중…</div><b>유료 AI 작성 · 선택 사항</b><span>외부 AI를 최대 2회 호출하며 비용이 발생합니다. 누르면 전송 범위를 한 번 더 확인합니다.</span></div>${button('live','AI 작성·검증 · 유료 최대 2회',!owned())}</div>`:''}
  <p>예시는 서버 계산과 고정 해설을 사용합니다. AI에는 공개 원표와 가상 발행호, 방법과 판정 유형, 동의한 공개 발췌를 전달합니다. 메모와 조정값은 닷홈에 저장되며 외부 AI에는 보내지 않습니다.</p>`:note('선택한 품목마다 채택 또는 판단 보류를 기록하세요. '+link(1,'미완료 품목 검토'))))+
  (a?(a.firstCheck?note('최초 보류 · '+e(a.firstCheck.reason)+' / 보류 항목 재검증 '+e(a.retryAt)):'')+(owned()&&j.state==='검증 보류'&&a.mode==='live'&&!a.rules?.length&&!a.retryAt&&Object.values(a.checks||{}).filter(x=>x==='hold').length===1?button('recheck','보류된 한 문장만 독립 재검증 · 유료 1회'):'')+'<div id="qdDraft" tabindex="-1"></div>'+card('검증 범위',`${a.modelChecks?.ask?'<p>AI 판정 (요약·한계·사실)　'+e(Object.values(a.modelChecks).join(' / '))+'</p><p>시스템 규칙　'+e(a.rules?.join(', ')||'통과')+'　·　담당자 단계　'+e(j.state)+'</p>':''}${a.checks?.ask?['summary','limits','ask'].map((k,i)=>'<b>'+['요약','한계',a.articleFact?'기사 사실':a.standardQuestion?'통계 사실':'질문'][i]+' · '+(a.checks[k]==='ok'?'통과':'보류')+' ['+e(a.refs[i].join(', '))+']</b>　').join(''):''}<p>수치·단위　기준 원표와 서버 계산값 표시 · 조정값은 담당자 확인</p><p>출처　${new Set(a.refs.flat()).size}개 참조 · 선택 근거 중 문안에서 직접 인용하지 않은 항목 ${e(Object.keys(j.sources).filter(k=>!a.refs.flat().includes(k)).join(', ')||'없음')}</p><p>누락·상충　판단 보류 ${Object.values(j.decisions).filter(x=>x.value==null).length}건 · 반대 근거는 아래에서 대조하세요.</p><p>${a.mode==='live'?(a.ok?'독립 문안 검증 통과':'검증 보류'):'예시 · AI 미실행'} · 공개 근거 직접 인용 ${e(a.refs[3].filter(k=>k.startsWith('R')).join(', ')||'없음')} · 미인용 자료와 미래 정확도는 미검증</p><a href="#results">사후평가·판단 검색 →</a>`)+card('발행호와 실적 대조',Object.keys(j.sources).map(id=>`<p>[${id}] ${e(j.sources[id][3])}</p>`).join(''))+card(j.audience+'용 · '+j.state,`<small>${e(a.models.join(' → '))} · ${a.tokens??'미확인'} 토큰</small>`+
   a.text.map((s,i)=>`<small class="upSource">${a.mode==='live'?(i===3?'AI 독립 검증':i===2&&(a.standardQuestion||a.articleFact)?'AI 근거 요약 · 표준 확인 질문':'AI 작성'):'교육용 예시'}</small><h3>${['핵심 요약','분석 한계','구매 확인 질문','별도 검증'][i]}</h3><p>${e(s)}</p><details><summary>근거 대조 · ${a.refs[i].join(' / ')}</summary>${a.refs[i].map(id=>source(id)).join('')}</details>`).join('')+
   Object.entries(j.decisions).map(([k,v])=>`<div class="qdNote"><b>${d.products[k].name} · ${modeName(v.mode)} · ${fmt(v.value)} ${d.products[k].unit}</b><p>${['why','against','recheck'].map((k,i)=>`<span class="upSource">${e(v.origins?.[k]||'이전 기록')}</span> ${['판단 사유','반대 근거','다음 확인'][i]}　${e(v[k])}`).join('<br>')}</p></div>`).join('')+
   (j.state==='검토 대기'&&reviewer?`<form id="qdReview" novalidate><h3>검토 결과 기록</h3>${a.mode==='live'?'<label>AI 문안 활용<select name="adoption"><option>미응답</option><option>채택</option><option>수정 채택</option></select></label>':''}<select aria-label="검토 결과" name="state"><option>검토 완료</option><option>보완 요청</option></select>
   <textarea name="memo" required minlength="5" maxlength="150" placeholder="확인한 근거 또는 보완 사유"></textarea>
   <label><input name="checked" type="checkbox">검토 완료 전에 핵심 수치와 출처를 확인했습니다.</label><button class="picked">검토 결과 저장</button></form>`:'')+
   (j.state==='검토 대기'&&!reviewer?note('검토자 확인을 기다리고 있습니다. 검토자 권한으로 이 화면에서 검토 결과를 저장하면 출력과 인계가 열립니다.'):'')+
   (j.state==='검증 보류'||j.state==='보완 요청'?note('문안을 보완하고 다시 작성하세요. '+link(1,'판단 다시 보기')):'')+
   downloads()):'');
 }
 function downloads(){
  if(!['검토 완료','구매 인계','수신 완료'].includes(j.state))return note('검토가 끝난 현재 판본만 출력할 수 있습니다.');
  return `<div class="qdActions">${button('hwpx','한글 보고서')}${button('xlsx','Excel 대조표')}${button('print','PDF 보고서')}${stage!==3?link(3):''}</div>`;
 }
 function handover(){
  const left=todo().length?['품목 판단이 남았습니다 · '+todo().join(', '),1,'분기 가격전망으로 →']:!j.draft?['보고서 초안이 아직 없습니다.',2,'AI 보고서 작성으로 →']:
   j.state==='검토 대기'?['검토자가 보고서 화면에서 검토 결과를 저장해야 인계할 수 있습니다.',2,'보고서 검토하러 가기 →']:
   ['검증 보류','보완 요청'].includes(j.state)?['보고서 보완이 필요합니다. 다시 작성한 뒤 검토를 받으세요.',2,'보고서 보완하러 가기 →']:null;
  return (left?`<div class="qdNext qdStop"><span><b>인계 전 남은 일</b>　${e(left[0])}</span>${link(left[1],left[2])}</div>`:'')+card('구매팀에 전달할 검토본',summary()+note('시장분석 근거만 전달합니다. 실제 계약 조건으로 적용하거나 외부로 발송하지 않습니다.')+
   (j.draft?`<h3>확인할 질문</h3><p>${e(j.draft.text[2])}</p>`:'')+
   (j.state==='검토 완료'&&owned()?button('send','검토본 인계 기록'):j.state==='구매 인계'&&reviewer?`<form id="qdReceive" novalidate><textarea name="memo" required minlength="5" placeholder="수신 의견 · 추가 확인 담당과 기한" maxlength="150"></textarea><button>수신 기록</button></form>`:'')+downloads()+
   `<div class="qdActions">${link(2,'보고서 확인')}${j.state==='수신 완료'&&writer?button('transfer','이 판본으로 구매 문서 작성'):''}<a href="#2">구매 문서 열기</a></div>`);
 }
 function emptyStage(n){
  const [title,intro,example,item]=[
   [],['분기 가격전망을 시작하려면','시장자료를 먼저 고른 뒤 품목별 계산값을 채택하거나 보류합니다.','정광 · 3분기 평균 70.93 USD/lb / 10월은 부분 관측으로 분리','xlsx'],
   ['보고서 초안을 준비하려면','자료 선택과 품목별 판단을 저장하면 무료 예시 또는 유료 AI로 작성할 수 있습니다.','핵심 요약 → 반대 근거 → 구매팀 질문 → 출처별 검증','hwpx'],
   ['구매팀에 인계하려면','검토를 마친 판본을 전달하고 구매 담당자가 수신 의견을 기록합니다.','검토 완료 → 인계 기록 → 수신 및 후속 확인','hwpx']
  ][n];
  return card(title,`<p>${intro}</p><div class="upPreview"><b>예시 미리보기 · 미등록</b><p>${example}</p></div><div class="qdActions">${link(0,'시장자료 선택부터 시작 →')}<button type="button" data-art="${item}">결과물 미리보기</button><a href="#tour3">3분 무료 체험</a></div>`);
 }
 function paint(){
  const content=stage===0?market():!j?emptyStage(stage):stage===1?forecast():stage===2?report():handover();
  root.innerHTML=`<div class="qdHeader"><div><small>연료실 · 분기 업무　/　${d.asof} 기준</small><h1>${names[stage]}</h1></div>
  <div>${records.length?`<select aria-label="저장 업무" id="qdOpen">${records.map(x=>`<option value="${x.ref}" ${x.ref===j?.ref?'selected':''}>${x.ref} · ${x.state}</option>`).join('')}</select>`:''}
  <small>${j?'업무번호 '+e(j.ref)+' · '+j.rev+'번째 판본(V'+j.rev+') · '+j.state+' · '+e(j.writer):'새 업무'} · ${health.pilot?'같은 조에서 30일':'방문 세션 전용'}</small></div></div>
  <div class="qdPath">${steps().map((st,i)=>`<a class="${stage===i?'here':''} ${st==='완료'?'done':st==='대기'?'wait':'now'}" ${stage===i?'aria-current="step"':''} href="#${paths[i]}"><span>0${i+1}　${names[i]}</span><em>${st==='완료'?'✓ 완료':e(st)}</em></a>`).join('')}</div>
  <p class="upRole">${e(role)} · ${writer&&reviewer?'작성과 검토를 함께 연습합니다.':writer?'근거와 판단을 작성합니다. 확인은 검토자가 합니다.':'제출된 문안과 수신 내용을 확인하세요.'} <a href="#helpdesk">용어 보기</a></p>
  <div id="qdNotice" role="status">${e(notice)}</div>${content}
  ${j?card('처리 이력 · 저장할 때마다 판본(V)이 올라갑니다',tab(['상태','처리자','시각','의견'],j.trail.slice().reverse().map(row=>[...row.map(x=>e(x)),...(row.length<4?['—']:[])]))):''}`;
  calc();dirty=false;estimate(root,health);
 }
 function msg(s){const box=$('#qdNotice');if(box){box.textContent=s;box.scrollIntoView({block:'center'})}}
 function showDraft(){const t=$('#qdDraft');if(t){t.scrollIntoView({block:'start',behavior:'smooth'});t.focus({preventScroll:true})}}
 function invalid(f){
  if(f.id==='qdReview')f.elements.checked.required=f.elements.state.value==='검토 완료';
  all('.qdErr').forEach(x=>x.remove());
  const x=[...f.elements].find(el=>!el.disabled&&!el.validity.valid);if(!x)return false;
  const need=x.minLength>0?x.minLength:0;
  const text=x.type==='checkbox'?'저장하려면 이 확인란을 선택하세요. 원표·단위와 문안을 대조했다는 기록입니다.':
   x.type==='number'?'조정값을 0.01 이상의 숫자로 입력하세요.':
   x.value.trim()?'조금 더 구체적으로 적어 주세요. 최소 '+need+'자입니다.':'내용을 입력하세요.'+(need?' 최소 '+need+'자입니다.':'');
  const tip=document.createElement('p');tip.className='qdErr';tip.setAttribute('role','alert');tip.textContent=text;
  (x.closest('label')||x).after(tip);x.focus();tip.scrollIntoView({block:'center'});return true;
 }
 async function run(op,data={}){
  if(busy)return;const finish=op==='draft'&&data.mode==='live'?aiProgress(root,'분기 보고서'):null;busy=true;root.inert=true;
  try{
   const binary=['hwpx','xlsx'].includes(op);
   const res=await api(op,{ref:j?.ref,rev:j?.rev,...data},binary);
   if(finish)finish(res.job?.draft);
   if(!root.isConnected)return;
   if(binary)return await previewFile(res,j.ref+'-V'+j.rev+'.'+op);
   if(op==='print'){
     const file=await reportPdf(res.lines,'quarter'),a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=j.ref+'-V'+j.rev+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);return;
   }
   j=res.job;sessionStorage.setItem(store,j.ref);
   records=[j,...records.filter(x=>x.ref!==j.ref)];
   notice=j.ref+' · V'+j.rev+' · '+j.state;dirty=false;
   if(['start','sources'].includes(op)){location.hash='forecast';return}
   if(op==='decide'){
    const next=Object.entries(d.products).find(([k,p])=>j.sources[p.refs[0]]&&!j.decisions[k]);
    if(next)product=next[0];else{location.hash='reportdesk';return}
   }
   paint();
   if(op==='draft'){notice='보고서 초안이 작성됐습니다 · '+notice;$('#qdNotice').textContent=notice;showDraft()}else msg(notice);
  }catch(err){if(finish)finish(null);msg(err.message+(err.status===422&&op!=='draft'?'':' · 새로고침해 저장된 상태를 확인하세요. 유료 요청은 비용 내역을 먼저 확인하세요.'));}finally{busy=false;root.inert=false}
 }
 root.oninput=ev=>{
  if(ev.target.closest('form')||ev.target.matches('[name=ref],#qdAudience'))dirty=true;
  const x=ev.target;
  if(x.dataset?.sample!==undefined){if(!x.value.trim())x.dataset.direct='1';const same=x.value===x.dataset.sample;x.classList.toggle('qdSample',same);const h=x.closest('label')?.querySelector('.qdHint');if(h)h.hidden=!same}
  x.closest?.('label')?.nextElementSibling?.classList.contains('qdErr')&&x.closest('label').nextElementSibling.remove();
  calc()};
 root.onchange=ev=>{
   if(ev.target.name==='clip'){
     dirty=true
     const items=all('[name=clip]:checked').map(t=>loaded.choices.find(x=>x.key===t.value)).filter(Boolean)
     $('#sourceCompare').innerHTML=items.map((x,i)=>'<p>R'+(i+1)+' · '+e(x.date)+' · '+e(x.topic)+' · '+e(x.status)+' · '+e(x.excerpt||x.line)+'</p>').join('')+(items.length>1?'<b>동일 사건 재인용과 발표 상태 차이를 확인하고 의견을 남기세요.</b>':'')
   }
   if(ev.target.id==='cadence'){localStorage.setItem('cycle.next.'+health.storageId,ev.target.value);$('#cadenceState').textContent=ev.target.value&&ev.target.value<=new Date(Date.now()+32400000).toISOString().slice(0,10)?'갱신 점검 필요':'점검일 저장됨'}
   if(ev.target.id==='qdOpen'){
    if(dirty&&!confirm('미저장 문안을 버리고 이동할까요?')){ev.target.value=j.ref;return}
    dirty=false;sessionStorage.setItem(store,ev.target.value);location.reload()
   }
 };
 root.onsubmit=ev=>{
  ev.preventDefault();const f=ev.target,v=Object.fromEntries(new FormData(f));
  if(invalid(f))return;
  if(f.id==='qdDecision')run('decide',{...v,product,checked:!!v.checked,edited:Array.from(f.querySelectorAll('[data-sample]')).filter(x=>x.dataset.direct==='1').map(x=>x.name)});
  if(f.id==='qdReview')run('review',{...v,checked:!!v.checked});
  if(f.id==='qdReceive')run('receive',v);
 };
 root.onclick=ev=>{
  const b=ev.target.closest('button,a');if(!b)return;
  if(dirty&&b.dataset.p&&!confirm('미저장 문안을 버리고 이동할까요?')){ev.preventDefault();return}
  if(b.dataset.p){product=b.dataset.p;paint();return}
  const op=b.dataset.q;if(!op)return;
  if(op==='transfer')return transfer(j);
  if(op==='refresh'){if(!dirty||confirm('미저장 입력을 지우고 최신 승인 자료를 불러올까요?')){dirty=false;location.reload()}return}
  if(op==='jump'){$('#qdPick')?.scrollIntoView({block:'start',behavior:'smooth'});return}
  if(op==='todraft'){showDraft();return}
  if(op==='all'||op==='core'){dirty=true;for(const x of all('[name=ref]'))x.checked=op==='all'||['Q','M','A','B'].includes(x.value);return}
  if(op==='start'||op==='sources'){
   if(op==='sources'&&!confirm('근거 변경 시 기존 판단·초안·인계가 무효화됩니다. 계속할까요?'))return;
   return run(op,{edition:$('#edition').value,editionNote:$('#editionNote').value,clips:all('[name=clip]:checked').map(x=>x.value),refs:all('[name=ref]:checked').map(x=>x.value)})
  }
  if(op==='recheck'){
    if(confirm('보류 문장과 해당 근거만 다시 대조합니다. 유료 요청 1회, 최초 판정도 보존됩니다.'))return run(op,{consent:true})
    return
  }
  if(op==='example'||op==='live'){
    if(dirty&&!confirm('검토 중 입력을 버리고 다시 작성할까요?'))return;
    const live=op==='live';
    if(j.draft&&!confirm('현재 검토·인계 상태를 해제하고 초안을 새로 만들까요?'))return;
    if(live&&!confirm('공개 통계와 교육용 표 및 선택한 승인 공개 기사의 발췌를 전송합니다. 정보지와 메모는 제외합니다. 유료 AI 분석과 검증 최대 2회를 실행할까요?'))return;
    if(live)msg('분석과 별도 검증을 진행합니다. 중복 요청하지 마세요.');
    return run('draft',{mode:op,audience:$('#qdAudience').value,consent:live,publicConsent:live,expectedModel:health.models?.research})
  }
  run(op);
 };
 paint();
}
