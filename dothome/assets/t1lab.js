export function evaluate(rows,cut,from=''){
 const data=rows.filter(r=>r[0]<=cut&&r[0]>=from),mv=data.filter(r=>Math.abs(r[1])>.005);
 if(!mv.length)return null;
 const rmse=i=>Math.sqrt(data.reduce((n,r)=>n+(r[1]-r[i])**2,0)/data.length);
 const rate=i=>mv.filter(r=>r[1]*(i?r[i]:1)>0).length/mv.length;
 return {begin:data[0][0],end:data.at(-1)[0],n_oos:data.length,n_moved:mv.length,hit_base:rate(2),hit_full:rate(3),always_up_hit:rate(0),rmse_base:rmse(2),rmse_full:rmse(3)};
}
export function lab({d,state,btn,opt,table,panel,cards,e,pct,storage,readonly}){
 const saved=JSON.parse(sessionStorage.getItem(storage)||'{}');
 let {bindings={},observations={},rules={},notes={},edits=[],metrics=[],tasks=[]}=saved;
 let rule='R01',company='C001',reg=0,project=Object.keys(d.projects).find(x=>x[0]==='N'),year='',signal=d.lags[0][0],from='',weekly='',filter='',issue='';
 const store=()=>sessionStorage.setItem(storage,JSON.stringify({bindings,observations,rules,notes,edits,metrics,tasks}));
 const sel=(id,list,val)=>`<select id="${id}" aria-label="${id}">${opt(list,val)}</select>`;
 const pick=(id,l,v)=>sel(id,l.map(x=>[x,x]),v);
 const ids=Object.keys(d.archive),news=Object.entries(d.news).reverse();
 const zones=['청록','하늘','산호','보라','황금'],zone=c=>(Number(c.slice(1))+(c.startsWith('F')?0:2))%5;
 const link=id=>btn('inspect',id,id);
 const fmt=v=>v==null?'—':Number(v).toFixed(3);
 const names=['주간·시차','분류 사전','기간·연도','기업·권역','사건·일정','무역통계','갱신·실증'];
 function text(id){
  const r=d.news[id],src=d.texts[r[1]];
  return `<div class="tmRef"><b>${id} · ${r[0]} · ${r[8]} · ${r[7]}</b><p>${d.topics[r[1]]} · 신호 ${r[2]} · ${r[3]||'규칙 미분류'}</p><details><summary>합성 원문과 분류 근거</summary><p lang="en">${e(src[0])}<br>${e(src[1])}</p>${r[3].split(',').filter(Boolean).map(x=>btn('rule',x+' '+(d.rules[x]?.[0]||''),x)).join(' ')}<p>${e(notes[r[7]]||'실명과 연도 일부를 치환한 합성 문안입니다.')}</p></details></div>`;
 }
 function render(i,k,h,month){
   const last=new Date(Date.parse(month+'-01T00:00:00Z')+32*86400000);
   last.setUTCDate(0);last.setUTCDate(last.getUTCDate()-(last.getUTCDay()+6)%7);
   const cutoff=last.toISOString().slice(0,10),allowed=id=>d.news[id][5]<=month;
   if(i===4){
     const series=d.weeks.filter(r=>r[0]<=cutoff&&(!weekly||r[0].startsWith(weekly))).slice(-26).reverse();
     const chart=series.slice().reverse();
     const vals=chart.map(r=>r[1]),low=Math.min(...vals),high=Math.max(...vals),peak=Math.max(1,...chart.map(r=>Math.abs(r[3])));
     const graph=chart.length>1?`<p>선 · 정광 현물 / 막대 · 뉴스 점수 합 (청록 양수, 주황 음수) · ${chart[0][0]} ~ ${chart.at(-1)[0]}</p><div class="tmScroll"><svg viewBox="0 0 960 222" role="img" aria-label="주간 가격과 수급 점수"><path d="M20 158 H940" stroke="#9cb8c5"/>${chart.map(([dt,v,n,s],j)=>`<rect x="${23+900*j/(chart.length-1)}" width="16" y="${158-Math.max(0,s)*50/peak}" height="${Math.abs(s)*50/peak}" fill="${s>=0?'#008775':'#d78029'}"><title>${dt} · ${v} · ${s}</title></rect>`).join('')}<polyline fill="none" stroke="#185e88" stroke-width="4" points="${vals.map((v,j)=>[31+900*j/(vals.length-1),95-74*(v-low)/(high-low||1)]).join(' ')}"/></svg></div>`:'';
     return panel('정광 현물 · 최근 26주',pick('mxWeek',['',...new Set(d.weeks.map(r=>r[0].slice(0,4)).filter(y=>y<=month.slice(0,4)))],weekly)+graph+
       table(['주 마감','합성 $/lb','기사','점수 합','분석본 평균 점수 z'],series.map(([date,v,n,s,z])=>[date,v,n,s,fmt(z)])))+
       panel('뉴스 신호와 주간 수익률 · 시차 상관',pick('mxSignal',[...new Set(d.lags.map(r=>r[0]))],signal)+
       '<p>1조 원본 전체 주간 표본의 고정 통계입니다. 양수 시차는 뉴스가 먼저입니다. 상관은 인과를 입증하지 않습니다. 여러 시차를 동시에 비교할 때 우연한 결과에 주의하세요.</p>'+
       table(['시차(주)','순위 상관','p값','표본'],d.lags.filter(r=>r[0]===signal).map(([,lag,r,p,n])=>[lag,fmt(r),fmt(p),n])));
   }
   if(i===5){
     const a=d.rules[rule],hits=news.filter(([id,r])=>allowed(id)&&r[3].split(',').includes(rule)),v=rules[rule]||{weight:a[3],memo:''};
     return panel('뉴스 분류 사전 · 38개 규칙',sel('mxRule',Object.entries(d.rules).map(([id,r])=>[id,id+' · '+r[0]]),rule)+
      `<p>${a[1]} · 방향 ${a[2]} · 원래 가중치 ${a[3]} · 일치 ${hits.length}건</p>
      <form id="ruleEdit"><label>시험 가중치 (0이면 비활성)<input name="weight" type="number" required step=".1" min="0" max="5" value="${v.weight}"></label><input required name="memo" placeholder="오분류 검토 및 변경 사유" maxlength="100" value="${e(v.memo)}"><button class="primary">규칙 변경 시험</button><button data-submit=server>9,000건 재처리 요청</button></form>
      <p>현재 탭에서 해당 규칙의 기여도를 재계산합니다. 원본 규칙과 검증 모형은 유지됩니다.</p>`+
      table(['기사','기존 기여','시험 기여','주제'],hits.slice(0,30).map(([id,r])=>[link(id),a[2]*a[3],a[2]*v.weight,d.topics[r[1]]])));
   }
   if(i===6){
     const product=k.split(' ')[0],all=d.annual[product].filter(x=>x[0].includes('YTD')?month>='2026-08':x[0]+'-12'<=month),ar=all.find(r=>r[0]===year)||all.at(-1);
     const years=[...new Set(d.pred[k][h].filter(r=>r[0]<=month).map(r=>r[0].slice(0,4)))];
     if(!years.includes(from))from='';
     return panel('실제값 확인 시점별 성능 비교',sel('mxFrom',[['','전체 시작 연도'],...years.map(y=>[y,y+'년부터'])],from)+
      '<p>선택한 연도부터 기준월까지 결과가 확인된 표본입니다. 오차는 작을수록 좋고 방향 적중률은 움직인 달만 셉니다.</p>'+
      table(['기간','평가 범위','건수 / 변동','기준 오차','뉴스 오차','방향 기준 / 뉴스'],[3,6,12].map(n=>{let z=evaluate(d.pred[k][n],month,from);return z&&z.n_moved>=10?[n+'개월',z.begin+' ~ '+z.end,z.n_oos+' / '+z.n_moved,z.rmse_base.toFixed(6),z.rmse_full.toFixed(6),pct(z.hit_base)+' / '+pct(z.hit_full)]:[n+'개월','표본 부족']})))+
      panel(product+' 연간 현물 변동 원인 후보',ar?pick('mxYear',all.map(x=>x[0]),ar[0])+`<p>${ar[0]} 기준 · ${ar[0].includes('YTD')?'원본 누적 분석 (기준월 이후 자료 포함 가능) · 과거 판단에서 제외 · ':''} ${ar[2]} · 연말 대비 ${ar[1]??'—'}% · 1조 선별 후보이며 인과 미확정</p>`+ar[3].map(id=>(allowed(id)?link(id)+text(id):'<details class="pxLater"><summary>'+id+' · 기준월 이후 원본 선별 기사 · 열람 전용</summary>'+text(id)+'</details>')).join(''):'종료된 연도 없음');
   }
   if(i===7){
    const binding=bindings[company]??'';
    const partner=d.directory[binding];
    const events=d.companies[company].filter(([id])=>allowed(id)).reverse();
    const articles=events.map(x=>x[0]),facilities=[...new Set(articles.flatMap(a=>d.news[a][4]))];
    const linked=Object.values(state.reports).filter(r=>r.events.some(ev=>articles.some(id=>d.news[id][7]===ev)));
    const nodes=ids.filter(x=>zone(x)===reg);
    return panel('기업 프로필 · 면담 연결',pick('mxCompany',Object.keys(d.companies),company)+
      '<p>현재 탭에서 가상 기업과 연결할 면담 교육 사례를 선택하세요. 실제 회사 관계를 나타내지 않습니다.</p>'+
      sel('wkMeeting',[['','면담 사례 선택'],...d.directory.map((f,i)=>[String(i),f.name+' · '+f.region])],binding)+
      (partner?'<p>출장·면담 교육 원본 · 시장 기준월과 별도 · <a href="#connect">후속 업무 관리</a></p>'+table(['면담일','가상 인물','기록','후속 조치','기한'],partner.meetings.map(r=>r.map(x=>e(x)))):'')+
      '<p>관련 프로젝트</p>'+facilities.map(c=>btn('project',c+' · '+(d.projects[c]?.length||0)+'건',c)).join(' '))+
     panel('가상 기업별 발표 이력',
     cards([['가상 기업',company],['발표',events.length],['관련 시설',facilities.length],['관련 문서',linked.length]])+
     linked.map(x=>e(x.id+' · '+x.title)).join(' / ')+facilities.map(c=>btn('archive',c,c)).join('')+
     `<p>${events.length}건 · 기업 코드로 후속 검토를 등록할 수 있습니다.</p>`+btn('task','후속 검토 등록',company)+
     table(['기사','날짜','분류','가상 시설'],events.map(([id,x])=>[link(id),d.news[id][0],x,d.news[id][4].map(c=>btn('archive',c,c)).join('')])) )+
     panel('가상 권역 지도',`<p>지리적 위치와 무관하게 코드를 가상 권역에 배정한 모식도입니다.</p><div class="tmMap">${zones.map((x,j)=>btn('region',x+' · '+ids.filter(c=>zone(c)===j).length,j,j===reg?'primary':'')).join('')}</div><h3>${zones[reg]} 권역</h3>`+nodes.map(c=>btn('archive',c+' '+d.archive[c][0],c)).join(' '));
   }
   if(i===8){
     const events={};
     for(const [id,r] of news)if(allowed(id))(events[r[7]]??=[]).push(id);
     const groups=Object.entries(events).filter(([x,v])=>v.length>1||notes[x]);
     const group=groups.find(x=>x[0]===issue)||groups[0];
     const plans=d.projects[project].filter(([id])=>allowed(id)).sort(([a],[b])=>d.news[a][0].localeCompare(d.news[b][0]));
     return panel('동일 사건 묶음과 정정 기록',group?sel('mxGroup',groups.map(([id,v])=>[id,id+' · '+v.length+'건']),group[0])+group[1].map(id=>link(id)+text(id)).join('')+`<form id="correction"><input name="memo" required maxlength="120" placeholder="후속 발표나 정정 내용"><button value="${group[0]}">정정 기록</button></form>`:'이 시점의 묶음 없음')+
     panel('목표 연도 변경 이력',pick('mxPlan',Object.keys(d.projects).sort(),project)+table(['기사','발표일','유형','목표연도','변경'],plans.map(([id,evt,yr,change])=>[link(id),d.news[id][0],evt,yr,change])));
   }
   if(i===9){
    const rows=d.trade.filter(r=>String(r[0])+'-12'<=month&&(!filter||[r[1],r[2]].map(String).includes(filter)));
    const flow=d.tradeHistory.filter(r=>r[0]+'-12'<=month&&(!filter||[r[1],r[2]].map(String).includes(filter)));
    const missing=flow.filter(r=>r[5]==null).length;
    return panel('다년도 모의 신고 대조',`<p>가상국 모의 통계 · 제3자료는 별도 단위로 생성한 훈련값으로 0.92로 나눠 비교합니다. 누락 ${missing} / ${flow.length}건 (${flow.length?pct(missing/flow.length):'—'}). 누락은 0으로 바꾸지 않습니다.</p>`+
     table(['연도','수출국 / 수입국','수출 / 수입','제3자료 환산','검사'],flow.map(([y,a,b,x,z,v])=>[y,zones[a]+' / '+zones[b],x+' / '+z,v==null?'누락':(v/.92).toFixed(1),x!==z?'불일치':v==null?'대조 보류':'일치'])))+
     panel('가상국 간 무역통계 · 단위는 모의 물량',sel('mxTrade',[['','모든 가상국'],...zones.map((x,j)=>[String(j),x+'국'])],filter)+
     '<p>수출국과 수입국 신고량을 대조합니다. 교육용 생성값이며 실제 물량이나 경로를 나타내지 않습니다.</p>'+
     cards([['수출 합계',rows.reduce((s,r)=>s+r[3],0)],['수입 합계',rows.reduce((s,r)=>s+r[4],0)],['불일치',rows.filter(r=>r[3]!==r[4]).length]])+
     table(['연도','수출국','수입국','수출 / 수입','차이'],rows.map(([y,a,b,x,z])=>[y,zones[a],zones[b],x+' / '+z,x===z?'일치':'확인 필요 +'+(z-x)])));
   }
   const trial=trialSeries(k);
   const total=x=>metrics.reduce((v,r)=>v+Number(r[x]),0),pctOf=x=>total('cases')?pct(total(x)/total('cases')):'—';
   return panel('합성 관측 등록과 재처리',`<p>${k} · ${month} · 선택한 월의 합성 가격을 바꾸거나 다음 달을 추가해 차이를 시험합니다. 등록 및 재계산은 이 탭의 실습입니다. 서버 판본을 요청하면 검토자의 승인 후 보고서에 반영됩니다.</p><form id="newValue"><select name="mode"><option>정정</option><option>다음 달 추가</option></select><input name="price" type="number" min="0.01" max="99999" step="0.01" placeholder="신규 합성값" required><label>통화<select name="currency"><option>USD</option><option>EUR</option></select></label><label>단위<select name="unit">${opt(['$/lb','$/kgU','$/SWU'].map(t=>[t,t]),k.startsWith('정광')?'$/lb':k.startsWith('변환')?'$/kgU':'$/SWU')}</select></label><label><input type="checkbox" name="large">30% 초과 변동 사유 확인</label><button>등록 및 재계산</button><button data-submit=server>서버 판본 요청</button></form>`+
    '<h3>시험 판본 · 최근 6개 관측 재계산</h3>'+table(['월','원본','시험값','이전 관측 대비','3개월 평균'],trial.slice(-6))+
    btn('reprocess','판본 재처리',k)+btn('resetTrial','이 지표의 원본 복원',k)+
    table(['시각','변경','기존 → 변경'],edits.map(r=>r.map(x=>e(String(x))))))+
    panel('실증 성과 · 이 탭의 누적값',`<form id="metric">${[['cases','검토 건수'],['before','기존 소요(분)'],['after','도구 소요(분)'],['errors','오류 건수'],['redo','재작업 건수']].map(([name,l])=>`<label>${l}<input type="number" name="${name}" min="${name==='cases'?1:0}" max="100000" required></label>`).join('')}<button>실증 결과 등록</button></form>`+
     cards([['누적 검토',total('cases')+'건'],['절감 시간',total('before')-total('after')+'분'],['오류율',pctOf('errors')],['재작업률',pctOf('redo')]])+
     '<h3>기업 후속 업무</h3>'+tasks.map(x=>btn('done',x+' · 완료',x)).join(' '));
 }
 function trialSeries(k){
  const base=Object.fromEntries(d.months[k].map(r=>[r[0],r[1]])),values={...base,...(observations[k]||{})},keys=Object.keys(values).sort();
  return keys.map((key,i)=>{
   const vs=keys.slice(i-2,i+1).map(x=>values[x]);
   return [e(key),base[key]??'신규',e(values[key]),i?(values[key]-values[keys[i-1]]).toFixed(2):'—',vs.length===3?(vs.reduce((a,b)=>a+b,0)/3).toFixed(2):'—'];
  });
 }
 function change(id,v){
  const map={wkMeeting:()=>{bindings[company]=v;store()},mxRule:()=>rule=v,mxWeek:()=>weekly=v,mxSignal:()=>signal=v,mxCompany:()=>company=v,mxYear:()=>year=v,mxFrom:()=>from=v,mxTrade:()=>filter=v,mxGroup:()=>issue=v,mxPlan:()=>project=v};
  if(!map[id])return false;map[id]();return true;
 }
 function action(act,v){
   if(act==='reprocess'||act==='resetTrial'){
     if(act==='resetTrial')delete observations[v];
     const last=trialSeries(v).at(-1);
     edits.unshift([new Date().toLocaleString('ko-KR'),v+(act==='resetTrial'?' 복원':' 재처리'),last[0]+' 평균 '+last[4]]);
   }
   if(act==='project')project=v;
   if(act==='region')reg=Number(v);
   if(act==='task'&&!tasks.includes(v))tasks.push(v);
   if(act==='done')tasks=tasks.filter(x=>x!==v);
   if(act==='rule')rule=v;
   store();
 }
 function submit(f,button,k,month){
  const r=Object.fromEntries(new FormData(f)),time=new Date().toLocaleString('ko-KR');
  let event;
  if(f.id==='ruleEdit'){
    rules[rule]=r;event=[time,rule+' · '+r.memo,'가중치 '+r.weight];
  }else if(f.id==='correction'){
    notes[button.value]=r.memo;event=[time,button.value+' 정정',r.memo];
  }else if(f.id==='newValue'){
    const series=d.months[k],point=series.find(x=>x[0]===month);
    const add=r.mode==='다음 달 추가';
    if(add&&point!==series.at(-1))return '마지막 관측월에서 추가하세요.';
    const when=add?new Date(Date.parse(month+'-01T00:00:00Z')+32*86400000).toISOString().slice(0,7):month;
    observations[k]??={};
    const old=observations[k][when]??point[1],v=Number(r.price);
    observations[k][when]=v;
    event=[time,k+' '+when+' '+r.mode,old+' → '+v+' (차이 '+(v-old).toFixed(2)+')'];
  }else if(f.id==='metric'){
    if(+r.errors>+r.cases||+r.redo>+r.cases)return '오류와 재작업은 검토 건수를 넘을 수 없습니다.';
    metrics.push(r);
  }else return '';
  if(event)edits.unshift(event);store();return '이 탭의 실증 기록에 저장했습니다.';
 }
 return {names,render,text,change,action,submit};
}
