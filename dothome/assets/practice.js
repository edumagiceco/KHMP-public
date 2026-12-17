export function confidence(m){
 if(!m||m.n_moved<10)return '표본 10건 미만 · 성능 판단 보류';
 const n=m.n_moved,x=m.hit_full,z=1.96,v=1+z**2/n,b=(x+z**2/(2*n))/v,r=z*Math.sqrt(x*(1-x)/n+z**2/(4*n*n))/v;
 return (n<30?'소표본 · 참고용':n<100?'제한적 비교':'비교 가능')+'　뉴스 방향 적중률 95% 참고 구간 '+((b-r)*100).toFixed(1)+'~'+((b+r)*100).toFixed(1)+'% · 윌슨 구간, 중첩 관측의 독립 가정에 주의하세요.';
}
export function practice({d,state,btn,opt,panel,table,cards,e,pct,health}){
 const names=['품질 진단','주간 전체','상세 통계','품목별 상관','변곡점·국면','근거 검증','판본·영향 관리','자동 계측'];
 const sections=['자료 확인','뉴스·사건','정량 분석','AI 검증','작성·인계','실증 관리'];
 const groups=[[0,11,19],[1,2,7,8,9],[12,4,13,14,15,6],[16,20],[3],[5,17,18,10]];
 let start=d.weeks[0][0],end=d.weeks.at(-1)[0],mode='cross_corr',low='2002-01',high='2026-08',point='',needle='',check='';
 const menu=(id,a,v)=>`<select id="${id}">${opt(a,v)}</select>`;
 const input=(id,v,type='date')=>`<input id="${id}" type="${type}" value="${e(v)}">`;
 const num=v=>v==null?'자료 없음':typeof v==='number'&&!Number.isInteger(v)?v.toFixed(5):e(String(v));
 const labels={target:'대상',feature:'신호',direction:'방향',lag:'시차',p:'p값',n:'표본',spec:'조건',rho:'순위 상관',r2:'결정계수',month:'시점',type:'구분',start:'시작',end:'종료',months:'개월',change_pct:'변화율(%)',tp:'전환월',offset:'상대월',ongoing:'진행 중',beta_news:'뉴스 계수',period:'기간',outlook_net_z:'전망 z',event_net_z:'사건 z',peak:'고점',trough:'저점'};
 const grid=(key,rows)=>{
   const header=d.analysis[key][0];
   return `<p>${rows.length}건 · 1조 합성 원본의 고정 분석표</p>`+table(header.map(x=>labels[x]||e(x)),rows.map(r=>r.map(x=>labels[x]||num(x))));
 };
 const reports=()=>Object.values(state.reports);
 const full=()=>d.weeks.filter(r=>r[0]>=start&&r[0]<=end);
 function change(id,v){
  const a={pxStart:()=>start=v,pxEnd:()=>end=v,pxTest:()=>mode=v,pxLow:()=>low=v,pxHigh:()=>high=v,pxPoint:()=>point=v,pxEvent:()=>needle=v,pxCheck:()=>check=v};
  if(!a[id])return false;a[id]();return true;
 }
 function official(id){
  const r=d.news[id],o=d.official[id];
  return `<div class="tmRef"><b>${id} · ${r[8]} / ${r[7]} · ${d.topics[r[1]]}</b><p>${e(d.texts[r[1]][1])}</p><strong>${o?o[0]:'공식 자료 없음'}</strong>${o?o[1]:'독립 자료로 확인 필요'}<p>${e(d.corrections?.[r[7]]||'')}</p></div>`;
 }
 function impact(event){
  const matches=reports().filter(x=>x.events.includes(event));
  return matches.length?table(['영향 문서','기준','분기 사례'],matches.map(r=>[r.id,r.title,(state.links[r.id]||[]).join(', ')||'인계 전'])):'등록된 연관 문서 없음';
 }
 function render(tab,k,h,month,selected){
  if(tab===11){
   const gaps=[];
   for(const [key,rows] of Object.entries(d.months)){
    rows.forEach(([date],i)=>{if(i&&Date.parse(date+'-01')-Date.parse(rows[i-1][0]+'-01')>32*86400000)gaps.push([key,rows[i-1][0],date])});
   }
   const articles=Object.values(d.annual).flat().flatMap(r=>r[3]),broken=articles.filter(id=>!d.news[id]);
   return panel('입력과 분석 결과 대조',cards([['연간 후보 연결',articles.length+' / '+d.quality.annual[0]],['중복 제거',d.quality.duplicates+'건'],['연결 실패',broken.length+'건'],['검산 불일치',d.validation[1]+'건']])+
   '<p>누락 기간을 임의로 보간하지 않습니다. 중복은 원본 링크 기준으로 제거했습니다.</p>'+table(['지표','공백 직전','다음 관측'],gaps)+table(['지표','첫 관측','끝 관측','관련 기사 0건인 월'],Object.entries(d.months).map(([key,r])=>[key,r[0][0],r.at(-1)[0],r.filter(a=>!a[2]).length])));
  }
  if(tab===12){
   const rows=full();
   return panel('정광 주간 전체 자료',`<div class="tmFilters"><label>시작${input('pxStart',start)}</label><label>종료${input('pxEnd',end)}</label></div>`+btn('weeks','전체 기간')+btn('csv','선택 기간 CSV')+
    `<p>${rows.length}주 · 상단 기준월과 별도인 전체 주간 자료입니다. z는 원본 기준입니다.</p>`+table(['마감일','현물 $/lb','기사','점수 합','평균 z'],rows.map(r=>r.map(num))));
  }
  if(tab===13){
   const tabs=[['cross_corr','주간 시차 상관'],['granger','그레인저 선행성'],['regression','HAC 회귀'],['subperiod','기간별 상관'],['quintile','5분위 비교'],['A_u3o8_lead','품목 간 선행'],['B_news_xcorr','월별 뉴스 시차'],['A_granger','월간 품목 선행성'],['B_granger','월간 뉴스 선행성'],['C_russia','정책 뉴스 집단 비교'],['1_regression','장기 예측 회귀'],['monthly_signals','월간 신호 상세']];
   const rows=d.analysis[mode].slice(1),header=d.analysis[mode][0],pi=header.indexOf('p'),ri=header.indexOf('rho');
   const strongest=ri>=0?rows.filter(r=>r[ri]!=null).sort((a,b)=>Math.abs(b[ri])-Math.abs(a[ri]))[0]:null;
   const count=rows.filter(r=>r[pi]!=null&&r[pi]<.05).length;
   const explain=(strongest?'절대 상관이 가장 큰 조합은 '+strongest[0]+' / '+strongest[1]+'이며 계수는 '+num(strongest[ri])+'입니다. ':'')+
    (pi>=0?'보정 전 p값 0.05 미만 '+count+' / '+rows.length+'건입니다. 다중 검정으로 우연한 결과가 포함될 수 있습니다.':
    ({A_granger:'각 열은 시차별 예측 선행성의 p값입니다.',B_granger:'가격→뉴스와 뉴스→가격의 방향을 나눠 보세요.',C_russia:'두 집단의 평균 변화율 차이와 표본 수를 함께 확인하세요.',monthly_signals:'이전 기간 대비 강도입니다. 결측 구간은 중립 신호로 해석하지 마세요.',quintile:'분위별 동주와 다음 주 수익률이 함께 움직이는지 확인하세요.', '1_regression':'뉴스 변수를 추가할 때 설명력이 얼마나 달라지는지 r2_gain에서 확인하세요.'}[mode]||'공통 표본과 분석 기간을 확인하세요.'));
   return panel('분석 상세 · 전체 기간',menu('pxTest',tabs,mode)+'<div class="tmRef">'+e(d.modelStatus)+' · '+e(explain)+'</div><p>spot_ret는 현물, fwd는 선도 수익률입니다. 뉴스 시차가 양수면 뉴스가 먼저입니다. 그레인저는 예측 선행성 검정이며 HAC는 시계열 오차를 보정합니다. 작은 p값도 인과나 재현성을 보장하지 않습니다.</p>'+grid(mode,d.analysis[mode].slice(1)));
  }
  if(tab===14){
   const a=d.rates.filter(r=>r[0]>=low&&r[0]<=high);
   const labels=['변환 장기','변환 현물','농축 장기','농축 현물','정광 장기','정광 현물'];
   function rank(v){
    const z=[...v].sort((a,b)=>a-b);
    return v.map(x=>(z.indexOf(x)+z.lastIndexOf(x))/2-(z.length-1)/2);
   }
   function rho(i,j){
    const r=a.filter(x=>x[i]!=null&&x[j]!=null),n=r.length;
    if(n<10)return '보류 ('+n+')';
    const x=rank(r.map(v=>v[i])),y=rank(r.map(v=>v[j]));
    const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0);
    const z=dot(x,y)/Math.sqrt(dot(x,x)*dot(y,y));
    return Number.isFinite(z)?`<b>${z.toFixed(3)}</b><br>${n}건`:'변동 없음';
   }
   return panel('월별 로그 변화율 · 순위 상관행렬',`<div class="tmFilters"><label>시작월${input('pxLow',low,'month')}</label><label>종료월${input('pxHigh',high,'month')}</label></div>`+
   '<p>별도 기간 선택 · 공통 관측만 사용하며 10건 미만은 보류합니다. 과거 상관은 미래 가격을 보장하지 않습니다.</p>'+table(['지표',...labels],labels.map((x,i)=>[x,...labels.map((_,j)=>rho(i+1,j+1))])));
  }
  if(tab===15){
   const r=d.analysis['2_turning_points'].slice(1).filter(x=>x[0]===k),tp=r.find(x=>x[1]===point)||r[0];
   return panel(k+' · 사후 변곡점', '<p>원본 전체 기간의 사후 분석입니다. 전환 전후 12개월 신호를 비교하며 당시 이용 가능했던 예측치로 해석할 수 없습니다.</p>'+grid('2_turning_points',r)+
    (tp?menu('pxPoint',r.map(x=>[x[1],x[1]+' · '+labels[x[2]]]),tp[1])+grid('2_paths',d.analysis['2_paths'].slice(1).filter(x=>x[0]===k&&x[1]===tp[1])):''))+
    panel('시장 국면',grid('3_phases',d.analysis['3_phases'].slice(1).filter(x=>x[0]===k)));
  }
  if(tab===16){
   const ids=selected.filter(x=>d.news[x]),src=new Set(ids.map(x=>d.news[x][8])),ev=new Set(ids.map(x=>d.news[x][7]));
   return panel('발표문과 기사 비교',cards([['선택 기사',ids.length],['매체',src.size],['사건 후보',ev.size],['불일치',ids.filter(x=>d.official[x]?.[0]==='불일치').length]])+
    '<p>직접·참고 합계입니다. 서로 다른 매체도 같은 발표를 재인용할 수 있습니다. 공지와 대조 결과는 합성 실습용입니다.</p>'+ids.map(official).join('')+btn('tab','근거 추가',1)+' '+btn('tab','보고서 작성',3,'primary'));
  }
  if(tab===17){
    const ids=[...new Set([...selected.map(x=>d.news[x][7]),...reports().flatMap(r=>r.events)])];
    const id=ids.includes(needle)?needle:ids[0];
    const p=state.pending;
    const history=state.releases.map((r,i)=>['V'+i,e(r.at),e(r.type||'배포'),e(r.id||'원본'),e(r.memo||'—'),e(r.reviewer||'—'),btn('restore','복원 요청',i)]);
    return panel('서버 판본 V'+state.edition,`<p>합성 원본 지문 ${d.integrity.base.slice(0,12)} / 승인 자료 지문 ${d.integrity.approved.slice(0,12)}</p><p>방문자 세션과 실증 조별로 분리합니다. 변경안은 승인 후 적용됩니다. 새 통계표는 Python 결과를 등록한 경우에만 교체됩니다. 사용한 근거와 지표에 따라 영향을 판단합니다. 원본 복원도 승인 대상입니다.</p>`+
     (p?`<h3>승인 대기 · ${e(p.type)} / ${e(p.id)}</h3><p>${e(p.memo)} · 요청자 ${e(p.author)} · 영향 문서 ${p.affected.join(', ')||'없음'}</p>`+
     cards([['기사 재계산','9,000건'],['직전까지 누적',p.stats.previous],['이번 점수 변경',p.stats.count],['승인 시 누적',p.stats.cumulative]])+
     table(['기사 예시','직전','제안'],p.stats.examples)+table(['지표','월','직전','제안'],p.stats.prices||[])+`<p>변경 키 · ${e((p.diff||[]).join(', '))}</p>`+btn('approve','판본 승인','','primary')+btn('reject','반려'):'승인 대기 없음')+table(['판본','시각','구분','대상','사유','승인자','복원'],history))+
     panel('Python 분석 등록',`<p>${e(d.modelStatus)} · ${e(d.candidate.recipe)}</p><p>승인용 합성 패키지 SHA-256 · ${d.candidate.digest.slice(0,20)}…</p><p>등록 요청 시 9,000건, 기사 120건과 12개 모형을 검산합니다. 다른 변경 조합은 별도 Python 빌드가 필요합니다.</p>`+btn('register','재분석 결과 등록 요청'))+
     panel('정정 영향 추적',id?menu('pxEvent',ids.map(x=>[x,x]),id)+impact(id)+`<form id="pxNote"><input type="hidden" name="key" value="${id}"><input required maxlength="120" name="memo" placeholder="합성 사건 정정 사유"><button>정정 승인 요청</button></form>`:'기사 선택 후 확인하세요.')+
     panel('보고서와 후속 업무',table(['업무번호','판본','상태','분기 사례'],reports().map(r=>[r.id,'V'+r.edition,r.stale?'재검토 필요':r.state,(state.links[r.id]||[]).join(' ')])));
  }
  const all=reports(),sum=key=>all.reduce((s,r)=>s+(r[key]||0),0),done=all.filter(r=>r.elapsed!=null&&r.state==='대조 완료'&&!r.stale);
  return panel('서버 자동 계측',cards([['생성 문서',all.length],['직접 활동 합계',sum('active')+'초'],['오류 분류 문서율',all.length?pct(all.filter(r=>r.errors).length/all.length):'—'],['유효 검토 완료',done.length],['보완 요청',sum('returns')],['AI 토큰',sum('tokens')],['생성 처리 시간',sum('wait').toFixed(2)+'초'],['평균 검토 경과',done.length?(done.reduce((s,r)=>s+r.elapsed,0)/done.length).toFixed(1)+'초':'—'],['재작업 문서율',all.length?pct(all.filter(r=>r.returns).length/all.length):'—'],['비용 상한',all.some(r=>r.cost==null)?'미확인':'$'+(sum('cost')/1e9).toFixed(6)]])+
  '<p>직접 활동은 30초 이내 조작 간격을 작성·검토 시 합산합니다. 오류율은 검토자가 수치·근거 오류 또는 누락으로 반려한 문서 비율입니다. 경과 시간에는 비활동 시간이 포함됩니다. 반려와 오류는 구분합니다. 전체 과금은 비용 관리에서 확인하세요.</p>'+table(['보고서','대상','상태','보완','토큰','경과 초'],all.map(r=>[r.id,r.title,r.stale?'구판':r.state,r.returns,r.tokens??'—',r.elapsed??'—'])));
 }
 function download(){
   const a=document.createElement('a');a.download='weekly.csv';a.href=URL.createObjectURL(new Blob(['\uFEFF주,현물,기사,점수합,판본 z\n'+full().map(r=>r.join(',')).join('\n')],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 }
 return {render,change,names,sections,groups,download,reset:()=>{start=d.weeks[0][0];end=d.weeks.at(-1)[0]}};
}
