import {workspace} from './work.js?v=w1';
import {practice,confidence} from './practice.js?v=w1';
import {lab,evaluate} from './t1lab.js?v=w1';
import {reportPdf} from './t1pdf.js?v=w1';
import {request,endpoint} from './client.js?v=recover1';
import {previewFile} from './preview.js?v=1';

export async function mount(root,e,health){
 let last=performance.now(),active=0;
 const tick=()=>{const now=performance.now(),gap=now-last;if(!document.hidden&&!root.inert&&gap<30000)active+=gap;last=now};
 for(const type of ['pointerdown','input','wheel','keydown'])root.addEventListener(type,tick,{passive:true});
 const api=(op,fields={},binary=false)=>request(endpoint('t1/'+op),fields,binary);
 const {data:d,job:initial,list,practice:state}=await api('load');
 const targets=Object.keys(d.months),news=Object.entries(d.news).reverse(),codes=Object.keys(d.archive);
 const $=s=>root.querySelector(s);
 const title=r=>d.topics[r[1]],pct=x=>(100*x).toFixed(1)+'%',n=x=>x.toLocaleString('ko-KR');
 const opt=(arr,v)=>arr.map(([x,l])=>`<option value="${e(String(x))}" ${x===v?'selected':''}>${e(String(l))}</option>`).join('');
 const btn=(act,text,v='',cls='')=>`<button data-act="${act}" data-v="${e(String(v))}" class="${cls}">${e(text)}</button>`;
 const panel=(s,body)=>`<section><h2>${s}</h2>${body}</section>`;
 const table=(head,rows)=>`<div class="tmScroll"><table><thead><tr>${head.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
 const cards=rows=>`<div class="tmCards">${rows.map(([l,v])=>`<div>${l}<strong>${v}</strong></div>`).join('')}</div>`;
 let job=initial,k=job?.fields.target||targets[0],h=job?.fields.h||6,month=job?.fields.month||d.months[k].at(-1)[0];
 let reportKind=job?.fields.kind||'종합',tab=0,archive='',kind='F',q='',offset=0,notice='',busy=false;
 let scope='cut';
 const eligible=r=>r[5]<=month;
 const related=r=>r[5]===month&&r[6].includes(({정광:'u3o8',변환:'conv',농축:'swu'})[k.slice(0,2)]);
 const px=practice({d,state,btn,opt,panel,table,cards,e,pct,health});
 const work=workspace({d,state,btn,opt,panel,table,cards,e,pct,health});let team=0;
 const extra=lab({d,state,btn,opt,table,panel,cards,e,pct,storage:'market20.'+health.storageId+'.'+(health.pilot||'visit')+'.'+d.version});
 const latest=()=>news.find(([,r])=>related(r))?.[0]||'';
 let selected=job?.fields.articles?.slice()||[latest()].filter(Boolean),audience=job?.fields.audience||'실무자';
 const direct=()=>selected.filter(id=>related(d.news[id]));
 const pickArchive=()=>codes.filter(c=>c.startsWith(kind)).sort((a,b)=>d.archive[b][1].length-d.archive[a][1].length);
 archive=pickArchive()[0];
 const tabs=['지표와 예측 성능','뉴스 검색','공급망·원전 이력','보고서와 검증',...extra.names,...px.names,'내 업무함','검증 연습'];
 function stats(){
   const s=d.months[k],idx=s.findIndex(x=>x[0]===month),rows=s.slice(Math.max(0,idx-11),idx+1),cur=s[idx],prev=s[idx-1];
   const unit=k.startsWith('정광')?'$/lb':k.startsWith('변환')?'$/kgU':'$/SWU';
   const prices=rows.map(r=>r[1]),lo=Math.min(...prices),hi=Math.max(...prices),max=Math.max(1,...rows.map(r=>r[2]));
   const points=rows.map((r,i)=>[50+i*900/(rows.length-1),148-(r[1]-lo)*109/(hi-lo||1)]);
   const chart=`<div class="tmScroll"><svg viewBox="0 0 1000 270" role="img" aria-label="${k} 월별 합성 가격과 기사 수"><path d="M30 159H970 M30 226H970" stroke="#d3e3e8"/>
   ${rows.map((r,i)=>{const [x,y]=points[i],bar=61*r[2]/max;return `<g><title>${r[0]} · ${r[1]} · ${r[2]}건</title><rect x="${x-16}" y="${226-bar}" width="32" height="${bar}" fill="#9ccce1"/><text x="${x}" y="254">${r[0].slice(2)}</text><text x="${x}" y="${y-14}">${r[1]}</text></g>`}).join('')}
   <polyline points="${points.map((p,i)=>i&&Date.parse(rows[i][0]+'-01')-Date.parse(rows[i-1][0]+'-01')>32*86400000?'"/><polyline fill="none" stroke="#007967" stroke-width="4" points="'+p:p).join(' ')}" fill="none" stroke="#007967" stroke-width="4"/>${points.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5" fill="#007967"/>`).join('')}</svg></div>`;
   const m=evaluate(d.pred[k][h],month);
   const missing=s.filter((r,i)=>i>0&&r[0]<=month&&Date.parse(r[0]+'-01')-Date.parse(s[i-1][0]+'-01')>32*86400000).map(r=>s[s.indexOf(r)-1][0]+' → '+r[0]);
   const info=`<p>${e(d.modelStatus)} · 자료 종료 ${s.at(-1)[0]} · 이전 관측 ${prev[0]} · 누락 구간 ${missing.join(', ')||'없음'} · 그래프는 최근 관측 순서입니다.</p>`;

   return info+cards([['합성 가격 · '+unit,cur[1].toFixed(2)],['이전 관측월 대비',(cur[1]>prev[1]?'+':'')+(cur[1]-prev[1]).toFixed(2)],['관련 뉴스',cur[2]+'건'],['양의 신호 / 음의 신호',cur[3]+' / '+cur[4]]])+
    panel(k+'　<span>선 · 합성 가격　막대 · 관련 뉴스 건수</span>',chart+`<p>1조 월별 분석 · 월말 월요일 기준 · 막대는 기간 내 최대 ${max}건 기준. 뉴스 검색에서 집계 기사를 확인하세요. ${k==='변환 LT'?'북미 장기 지표를 사용합니다.':''}</p>`)+
    (!m?panel('표본 부족','이 시점에 평가 가능한 예측이 없습니다.'):panel('가격만 쓸 때와 뉴스를 더할 때',`<p>${h}개월 후 · ${m.begin} ~ ${m.end} 결과 확인 · 표본외 평가 ${m.n_oos}건 · 방향은 로그 변화 절댓값이 0.005를 넘은 ${m.n_moved}건만 평가합니다. 미래 관측을 제외한 모의 평가입니다.</p>`+
    table(['비교 모형','로그 변화 오차 (RMSE)','방향 적중률'],[['가격 기준',m.rmse_base.toFixed(6),m.n_moved<10?'보류':pct(m.hit_base)],['가격 + 뉴스',m.rmse_full.toFixed(6),m.n_moved<10?'보류':pct(m.hit_full)],['항상 상승 가정','해당 없음',m.n_moved<10?'보류':pct(m.always_up_hit)]])+
    `<p>${confidence(m)}</p>`+(m.n_moved<10?`<p>성능 판단 보류</p>`:`<p class="tmRef">뉴스를 추가한 뒤 오차가 ${m.rmse_full<m.rmse_base?'줄었습니다':m.rmse_full===m.rmse_base?'같습니다':'늘었습니다'}. 합성 자료의 결과로 실제 예측력을 판단할 수 없습니다.</p>`)+btn('tab','근거 기사 찾기 →',1,'primary')));
 }
 function search(){
   const hits=news.filter(([id,r])=>(scope==='all'||(scope==='month'?related(r):eligible(r)))&&[id,r[0],title(r),r[3],...r[4]].join(' ').toLowerCase().includes(q.toLowerCase()));
   return panel('통합 뉴스 검색',`<select id="tmScope" aria-label="검색 범위">${opt([['cut','기준월까지 전체 품목'],['month','현재 월 · 선택 지표 집계 기사'],['all','전체 기간 · 이후 기사는 조회 전용']],scope)}</select><form id="tmFind"><input aria-label="뉴스 검색어" placeholder="주제, YYYY-MM, 기사·시설 번호, 규칙" value="${e(q)}" maxlength="60"><button class="primary">검색</button></form>
    <p>검색 결과 ${n(hits.length)}건 · 합성 기사 주제를 한글로 요약했습니다. 선택한 기사의 관련성은 직접 확인하세요.</p>`+
    table(['날짜 / 기사','주제','점수 / 규칙','연결 이력','근거'],hits.slice(offset,offset+10).map(([id,r])=>[r[0]+'<br>'+id,title(r)+extra.text(id),r[2]+' / '+(r[3]||'—'),r[4].map(c=>btn('archive',c,c)).join(' '),eligible(r)?btn('select','검토본에 추가',id)+' '+btn('toggle',selected.includes(id)?'해제':'추가',id):'이후 기사']))+
    (offset?btn('prev','이전'):'')+' '+(hits.length?Math.floor(offset/10)+1+' / '+Math.ceil(hits.length/10):'검색 결과가 없습니다.')+' '+(hits.length>offset+10?btn('next','다음'):''));
 }
 function timeline(){
  const all=pickArchive(),r=d.archive[archive],events=r[1].filter(([id])=>eligible(d.news[id])).sort(([a],[b])=>b.localeCompare(a));
  return panel('글로벌 이력 아카이브',btn('kind','공급망 시설','F',kind==='F'?'primary':'')+' '+btn('kind','원전·건설','N',kind==='N'?'primary':'')+
   `<p>전체 ${all.length}개 · 실제 지명과 좌표를 제외한 가상 코드입니다. 자동 연결은 확인이 필요합니다.</p>
   <select aria-label="조회 대상" id="tmArchive">${opt(all.map(c=>[c,c+' · '+d.archive[c][0]+' · 기준월까지 '+d.archive[c][1].filter(([id])=>eligible(d.news[id])).length+'건']),archive)}</select>
   <h3>${archive}　${r[0]} · ${events.length}건</h3>`+
   (events.length?table(['발표일','자동 분류','합성 뉴스 주제','기사 선택'],events.map(([id,evt,plan])=>[d.news[id][0],evt+(plan?' · 예정':''),title(d.news[id]),btn('select',id,id)])):'이 기간에 연결된 기사가 없습니다.'));
 }
 function report(){
   const writer=health.pilot?.[1]!=='R',review=health.pilot?.[1]!=='W';
   const ready=reportKind==='모형'?evaluate(d.pred[k][h],month):reportKind==='뉴스'?selected.length:reportKind==='원인'?direct().length:true;
   const allowAI=!!ready;
   const mode=['모형','가격'].includes(reportKind)||!selected.length?'합성 가격 요약':!direct().length?'참고 자료 요약':direct().length===1?'단일 사건 요약':new Set(direct().map(id=>d.news[id][7])).size===1?'동일 사건 비교':new Set(direct().map(id=>d.news[id][8])).size===1?'동일 매체 비교':'복수 사건 분석';
   let html=panel('검토본 작성',(health.pilot?'':`<label>실증 조<select id="wkTeam">${opt([0,1,2,3].map(x=>[x,(x+1)+'조']),team)}</select></label>`)+`<div class="tmFilters"><label>보고 유형<select id="pxKind">${opt(['종합','가격','뉴스','원인','모형'].map(x=>[x,x]),reportKind)}</select></label><label>보고 대상<select id="tmAudience">${opt(['실무자','부서장'].map(a=>[a,a]),audience)}</select></label></div><p>종합은 미확인 항목만 보류합니다. 가격·모형 보고서는 기사를 제외합니다. AI 방식 · ${mode}. 담당자 입력값과 메모는 전송하지 않습니다. 가격 정정 시 직접 입력한 가격 대신 서버가 계산한 변화 방향만 사용합니다.</p><p>직접 근거 ${direct().length}건 · 참고 ${selected.length-direct().length}건 · 같은 사건 번호는 한 건으로 집계합니다.</p>`+
    selected.map(id=>extra.text(id)+btn('toggle','근거에서 제외',id)+(related(d.news[id])?' 직접 근거':' 참고 전용')).join('')+btn('search','기사 추가')+
    (!ready?`<p class="alert">분석 보류 · ${reportKind==='모형'?'평가 표본 없음':reportKind==='뉴스'?'기사 선택 필요':'직접 근거 없음'}</p>`:'')+`<p>${k} · ${month} · ${h}개월 성능 비교. 기사 선택은 검토용이며 가격 변동의 원인으로 확정하지 않습니다.</p>`+
    (writer&&ready?btn('draft','예시 초안 작성','sample','primary')+(allowAI&&health.reportMode==='api'?' '+btn('draft','AI 분석과 별도 검증 · 유료 2회','live'):''):writer?'':'작성자가 만든 검토본을 선택하세요.')+
    (health.pilot?'<p>같은 조의 작성자와 검토자가 30일간 공유합니다.</p>':'<p>방문자 기록은 로그아웃·초기화 전까지 보관됩니다.</p>'));
   if(list.length)html+=panel('실증 검토함',list.map(x=>btn('load',x.id+' · '+x.author,x.id)).join(' '));
   if(!job)return html;
   if(job.stale)return html+panel('구판 · 재검토 필요',e(job.id)+' · 연결 근거가 변경되었습니다. 새 보고서를 작성하고 분기에 다시 인계하세요.');
   if(job.fields.kind!==reportKind||job.fields.target!==k||job.fields.h!==h||job.fields.month!==month||job.fields.audience!==audience||JSON.stringify(job.fields.articles)!==JSON.stringify(['가격','모형'].includes(reportKind)?[]:selected))
     return html+panel('선택한 근거가 달라졌습니다',btn('load','저장본 기준으로 복원',job.id));
   return html+panel('저장된 검토본 · '+job.id,`<b>${e(job.model)}　${job.tokens?job.tokens+' 토큰':''}　${job.state} · ${job.verification}</b><p>새 선택 사항은 초안을 다시 작성해야 반영됩니다.</p>`+
    table(['근거 구분','저장된 근거'],Object.entries(job.facts).map(([x,y])=>[x,e(y)]))+
    `<div class="tmRef"><b>계산 결과 · ${job.note}</b></div>`+work.evidence(job,writer)+
    (review?`<form id="tmReview"><label><input type="checkbox" name="checked">기사·수치와 해석을 대조했습니다.</label><label><input type="checkbox" name="reuse">마지막 수정 사유를 이후 검토 기준으로 승인</label><label>보완 분류<select name="issue"><option>추가 설명</option><option>수치 오류</option><option>근거 오류</option><option>누락</option></select></label><textarea required name="memo"  minlength="5" maxlength="140" placeholder="검토 사유와 보완 사항을 기록하세요" aria-label="검토 의견"></textarea><button>보완 필요</button> <button class="primary">대조 완료</button></form>`:'')+
    job.history.map(row=>'<p>'+e(row.join(' · '))+'</p>').join('')+(job.state==='대조 완료'?btn('export','한글 검토본 다운로드','','primary')+btn('xlsx','Excel')+btn('print','PDF')+btn('bundle','증빙 ZIP')+(writer?btn('handoff','분기 전망에 새 사례로 인계'):''):'<p>담당자 대조 완료 후 다운로드할 수 있습니다.</p>'));
 }
 function paint(){
  const group=px.groups.findIndex(g=>g.includes(tab));
  root.innerHTML=`<div class="tmHero"><small>1조　/　합성 데이터 전용 · V${state.edition}</small><h1>시장정보 통합 분석</h1><p>뉴스 ${n(news.length)}건 · 이력 대상 ${codes.length}개 · 검산 ${d.validation[0]}건 중 불일치 ${d.validation[1]}건</p><a href="#quarterpractice">분기 가격전망 열기 ↗</a></div>
  <div class="tmFilters"><label>지표<select id="tmTarget">${opt(targets.map(t=>[t,t]),k)}</select></label><label>기준월<select id="tmMonth">${opt(d.months[k].slice(1).reverse().map(r=>[r[0],r[0]]),month)}</select></label><label>예측 기간<select id="tmH">${opt([3,6,12].map(t=>[t,t+'개월']),h)}</select></label></div>
  <div class="tmSteps">${px.sections.map((t,i)=>btn('group',(i+1)+'  '+t,i,i===group?'primary':'')).join('')}</div>
  <div class="tmTabs">${px.groups[group].map(i=>btn('tab',tabs[i],i,i===tab?'primary':'')).join('')}</div>
  ${tab===0?'<div class="pxGo">추천 시연　'+btn('case','가격 현황','가격')+btn('case','기사 원인 대조','원인')+btn('case','모형 검토','모형')+'</div>':''}
  <div role="status" id="tmStatus">${e(notice)}</div>${tab===0?work.summary():''}${tab===18?work.metrics():''}${tab===19?work.desk():tab===20?work.cases():tab>=11?px.render(tab,k,h,month,selected):tab>=4?extra.render(tab,k,h,month):[stats,search,timeline,report][tab]()}${tab===10?cards([['최근 보고서 요청',job?.tokens?job.tokens+' 토큰':'실호출 없음'],['API 비용 상한',job?.upper==null?'미확인':'$'+(job.upper/1e9).toFixed(6)],['최근 검토 기록',job?job.history.length+'건':'없음']]):''}`;
 }
 async function run(op,fields){
   if(busy)return;
   busy=true;root.inert=true;$('#tmStatus').textContent='처리 중입니다…';
   try{
    const res=await api(op,{...fields,active:Math.round(active/1000)},['export','xlsx','bundle'].includes(op));
    if(!root.isConnected)return;
    if(['propose','approve','reject','deactivate'].includes(op)){
      sessionStorage.setItem('pxFocus','17');location.reload();return;
    }
    if(op==='draft'||op==='review'||op==='revise')active=0;
    last=performance.now();
    if(res.practice)Object.assign(state,res.practice);
    if(op==='handoff'){
      sessionStorage.setItem('fq-current-'+health.storageId,res.case);
      location.hash='quarterpractice';return;
    }
    if(['bundle','print','xlsx'].includes(op)){
      const a=document.createElement('a');a.href=URL.createObjectURL(op==='print'?await reportPdf(res.lines):res);
      a.download=job.id+'.'+({bundle:'zip',print:'pdf',xlsx:'xlsx'})[op];a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),20000);$('#tmStatus').textContent='파일 생성 완료';return;
    }
    if(op==='export'){await previewFile(res,job.id+'.hwpx');$('#tmStatus').textContent='파일과 본문을 대조했습니다.';return}
    job=res.job;
    if(['load','recover'].includes(op)){
      if(!job){paint();throw Error('보관 기간이 만료되었거나 자료 판본이 바뀌었습니다.')}
      reportKind=job.fields.kind;({target:k,h,month,audience}=job.fields);selected=job.fields.articles.slice();
    }
    if(['draft','recover'].includes(op))list.unshift({id:job.id,author:health.pilot||'방문자'});
    notice=job.id+' · '+job.state;paint();$('#tmStatus').scrollIntoView({block:'center'});
   }catch(err){$('#tmStatus').textContent=err.message;$('#tmStatus').scrollIntoView({block:'center'})}
   finally{root.inert=false;busy=false}
 }
 const rev=()=>({id:job.id,rev:job.history.length});
 root.onchange=ev=>{
   const {id,value}=ev.target;
   if(id==='tmTarget'){k=value;month=d.months[k].at(-1)[0]}
   else if(id==='tmMonth')month=value;
   else if(id==='tmH')h=Number(value);
   else if(id==='tmScope')scope=value;
   else if(id==='tmArchive')archive=value;
   else if(id==='tmAudience')audience=value;
   else if(id==='wkFilter')work.filter(value);
   else if(id==='wkTeam')team=Number(value);
   else if(id==='pxKind')reportKind=value;
   else if(!px.change(id,value)&&!extra.change(id,value))return;
   if(id==='tmMonth'||id==='tmTarget')selected=[latest()].filter(Boolean);
   notice='';offset=0;paint();
 };
 root.onsubmit=ev=>{
   ev.preventDefault();const f=ev.target;
   const values=Object.fromEntries(new FormData(f));
   const propose=patch=>run('propose',{seq:state.seq,...patch});
   if(f.id==='wkRevise')return run('revise',{...rev(),...values,line:Number(values.line)});
   if(f.id==='pxNote')return propose({type:'event',...values});
   if(ev.submitter?.dataset.submit==='server'){
     if(f.id==='ruleEdit')return propose({type:'rule',key:$('#mxRule').value,value:values.weight,memo:values.memo});
     if(f.id==='newValue'){
       const next=values.mode==='다음 달 추가'?new Date(Date.parse(month+'-01')+32*86400000).toISOString().slice(0,7):month;
       return propose({type:'price',key:k,month:next,value:values.price,currency:values.currency,unit:values.unit,large:!!values.large,memo:'합성 관측 '+values.mode});
     }
   }
   if(f.id==='tmFind'){q=f.querySelector('input').value.trim();offset=0;paint()}
   else if(f.id!=='tmReview'){notice=extra.submit(f,ev.submitter,k,month);paint()}
   else run('review',{...rev(),reuse:f.elements.reuse.checked,issue:f.elements.issue.value,checked:f.elements.checked.checked,memo:f.elements.memo.value,state:ev.submitter.textContent});
 };
 if(sessionStorage.getItem('pxFocus')){tab=17;sessionStorage.removeItem('pxFocus')}
 root.onclick=ev=>{
   const b=ev.target.closest('[data-act]');if(!b||busy)return;
   const {act,v}=b.dataset;notice='';
   if(act==='openDoc'||act==='recover'){
     tab=3;return act==='openDoc'?run('load',{id:v}):run('recover',{backup:v});
   }
   if(act==='deactivate')return run('deactivate',{idx:Number(v)});
   if(act==='project'){if(d.projects[v]){tab=8;extra.action(act,v)}else{tab=2;kind=v[0];archive=v}}
   if(act==='quiz'){$('#wkAnswer').textContent=work.answer(v);return}
   if(act==='nextCase')work.shift();
   if(act==='register')return run('propose',{seq:state.seq,type:'analysis',key:d.candidate.digest,memo:'Python 재계산본 검산 및 등록'});
   if(act==='case'){
     reportKind=v;tab=v==='원인'?1:v==='모형'?6:3;
     if(tab===1){scope='month';offset=0;q=''}
     notice=v==='원인'?'직접 근거를 선택하고 AI 검증에서 모의 공지와 비교하세요.':v==='모형'?'기간별 비교 후 작성·인계에서 모형 보고서를 만드세요.':'가격 자료만으로 작성할 수 있습니다.';
   }
   if(act==='csv')return px.download();
   if(act==='weeks')px.reset();
   if(act==='group')tab=px.groups[Number(v)][0];
   if(act==='restore')return run('propose',{type:'restore',key:v,seq:state.seq,memo:'기존 판본 복원'});
   if(['approve','reject'].includes(act))return run(act,{seq:state.seq});
   if(act==='draft'){
     const live=v==='live';
     if(live&&!confirm('검증된 합성 기사 또는 내장 가격·정정 방향과 AI 초안을 외부로 전송합니다. 작성과 별도 검증에 유료 요청 최대 2회를 진행할까요?'))return;
     return run('draft',{target:k,h,month,team,edition:state.edition,articles:selected,audience,kind:reportKind,live,calls:2,consent:live,expectedModel:health.models?.research});
   }
   if(['export','xlsx','print','bundle','handoff'].includes(act))return run(act,rev());
   if(act==='load')return run('load',{id:v});
   if(act==='tab')tab=Number(v);
   if(act==='kind'){kind=v;archive=pickArchive()[0]}
   if(act==='archive'){tab=2;kind=v[0];archive=v}
   if(act==='search'){tab=1;q='';offset=0;scope='month'}
   if(act==='select'||act==='inspect'){
     if(['가격','모형'].includes(reportKind))reportKind='종합';
     if(!eligible(d.news[v])){notice='기준월 이후 기사';paint();return}
     if(!selected.includes(v)&&selected.length<8)selected=[...selected,v];
     tab=3;notice=selected.includes(v)?'기사 '+v+' 선택 · 새 초안을 작성하세요.':'최대 8건입니다.';
   }
   if(act==='toggle'){
     if(selected.includes(v))selected=selected.filter(x=>x!==v);
     else if(selected.length<8)selected=[...selected,v];
     notice='선택한 기사 '+selected.length+' / 8건';
   }
   if(act==='rule')tab=5;
   if(['region','task','done','rule','reprocess','resetTrial'].includes(act)){extra.action(act,v);notice='가상 자료 · 현재 탭에서만 저장됩니다.'}
   if(act==='prev')offset-=10;
   if(act==='next')offset+=10;
   paint();$('.tmTabs').scrollIntoView({block:'nearest'});
 };
 paint();
}
