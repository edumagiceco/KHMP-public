(()=>{
 'use strict';
 const el=id=>document.getElementById(id),body=el('body');
 const esc=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
 const num=x=>Number.isFinite(x)?x.toLocaleString('ko-KR',{maximumFractionDigits:4}):'—';
 const change=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?(a>b?'+':'')+num(Math.round((a-b)*10000)/10000):'대조 보류';
 const grid=rows=>'<div class="strip">'+rows.map(([a,b])=>`<div>${esc(a)}<strong>${esc(b)}</strong></div>`).join('')+'</div>';
 const table=(head,rows)=>'<div class="sc"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const select=(id,l,rows,value)=>`<label>${l}<select id="${id}">${rows.map(([x,n])=>`<option value="${esc(x)}" ${String(x)===String(value)?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`;
 let d=null,tab=0,values={},ticket=0;
 const names=['사전 공유본','월별 가격','분기 전망 대조','주간 뉴스','모형 검산','발행호 목록'];
 function reset(){
   d=null;ticket++;tab=0;values={};el('file').value='';el('open').hidden=false;body.replaceChildren();el('status').textContent='자료 선택 전 · 이 화면은 기록을 저장하지 않습니다.';
 }
 function field(id,label,opts){const value=values[id]??opts[0]?.[0];return select(id,label,opts,value)}
 function inventory(){
   const pdf=d.inventory['시장정보지 01']+d.inventory['시장정보지 02'];
   const rows=d.reports.map(([id,q,m,unit,r,nt,nc])=>[id,q,m,unit,r.length,nt,nc]);
   return grid([['시장분석 보고서',d.reports.length+'개'],['정보지 PDF',pdf+'개'],['분류 기사',num(d.scored)+'건'],['표본외 평가',d.evaluation.length+'조합']])+
    '<h2>기존에 작성한 보고서에는 어떤 판단이 있었나?</h2><p>보고서 원본과 추출본 지문을 대조한 목록입니다. 자료실에는 수치와 분류만 포함했습니다. 보고서 행 수는 숫자를 인식한 전망행 기준입니다. 0건인 문서는 목록만 제공하며 수치 대조에서 제외됩니다.</p>'+
    table(['보고 ID','기준','품목','단위','전망행','표','점검 항목'],rows)+'<p>정보지 01 '+num(d.inventory['시장정보지 01'])+'개 · 정보지 02 '+num(d.inventory['시장정보지 02'])+'개. PDF 수는 파일 수이며 서로 다른 발행호의 수를 의미하지 않습니다.</p>';
 }
 function monthly(){
   const market=values.market||'정광',m=d.monthly[market],i=Number(values.column||0)+1;
   const rows=m.rows.filter(r=>Number.isFinite(r[i])),idx=values.month?rows.findIndex(r=>r[0]===values.month):rows.length-1;
   const a=rows[idx],b=rows[idx-1],ly=rows.find(r=>r[0]===(Number(a[0].slice(0,4))-1)+a[0].slice(4));
   const shown=rows.slice(0,idx+1).slice(-12),hi=Math.max(...shown.map(x=>Math.abs(x[i])),.01);
   return '<h2>월간 가격표 · 지표와 단위를 먼저 확인하세요</h2><div class="row">'+field('market','품목',Object.keys(d.monthly).map(x=>[x,x]))+field('column','1조 원본 열',m.columns.map((x,j)=>[j,x]))+field('month','기준월',rows.map(x=>[x[0],x[0]]).reverse())+'</div>'+
   grid([[a[0],num(a[i])],[(b?.[0]||'이전')+' 대비',change(a[i],b?.[i])],['전년 동월 대비',change(a[i],ly?.[i])],['연평균 검산 불일치',d.monthlyQC+'건']])+
   '<p class="warn">검토 문안 · '+esc(a[0])+' '+esc(m.columns[i-1])+'의 값은 '+num(a[i])+'이며 '+esc(b?.[0]||'이전 관측')+' 대비 차이는 '+change(a[i],b?.[i])+'입니다. 전년 동월 기준은 '+change(a[i],ly?.[i])+'입니다. 원인은 별도 확인이 필요합니다.</p>'+
   '<p>1조 월별 가격표 · '+esc(m.columns[i-1])+' · 최근 12개 관측 · 결측은 건너뜁니다.</p><div class="sc"><div class="bars">'+shown.map(x=>`<div>${num(x[i])}<i style="height:${Math.round(Math.abs(x[i])/hi*108)}px"></i>${esc(x[0].slice(2))}</div>`).join('')+'</div></div>'+
   table(['관측월','원본 값','이전 관측 대비'],shown.map((r,n)=>[r[0],num(r[i]),change(r[i],shown[n-1]?.[i])]).reverse());
 }
 function quarter(){
   const reports=d.reports.filter(x=>x[4].length),r=reports.find(x=>x[0]===values.report)||reports[0],rows=r[4];
   const years=[...new Set(rows.flatMap(x=>Object.keys(x[3])))].sort(),yr=values.year||years[0];
   const a=rows.filter(x=>x[1]==='담당자 전망'&&Number.isFinite(x[3][yr])),b=rows.filter(x=>x[1]==='UxC Mid'&&Number.isFinite(x[3][yr]));
   return '<h2>외부 전망과 담당자 판단을 분리해 대조</h2><div class="row">'+field('report','사전 보고서',reports.map(x=>[x[0],x[1]+' · '+x[2]+' · '+x[0]]))+field('year','전망 대상 연도',years.map(x=>[x,x]))+'</div><p>'+esc(r[0]+' / '+r[3])+' · 같은 문서와 같은 대상 연도의 값만 표시합니다.</p>'+
   table(['추출 순번','출처','원본 구분','대상 연도','전망값'],rows.map(x=>[x[0],x[1],x[2],yr,num(x[3][yr])]))+
   '<p class="warn">자료의 지역, 계약 유형, 발행일과 표 제목은 해당 보고서 원본에서 확인하세요. 전망 차이는 실현 가격의 오차를 뜻하지 않습니다.</p>'+
   (r[3]&&r[3]!=='단위 미확인'&&a.length===1&&b.length===1?'<label><input id="same" type="checkbox">원본에서 지역과 조건이 같음을 대조했습니다.</label><div id="verdict" hidden>'+grid([['담당자 − UxC Mid',change(a[0][3][yr],b[0][3][yr])],['단위',r[3]]])+'</div>':'<p>단위·공통값이 불명확하거나 출처가 중복되어 차이 계산을 보류합니다.</p>');
 }
 function weekly(){
   const years=[...new Set(d.weekly.map(r=>r[0].slice(0,4)))].reverse(),year=values.week||years[0],r=d.weekly.filter(x=>x[0].startsWith(year));
   return '<h2>1조 주간 가격과 뉴스 분류 결과</h2>'+field('week','마감 연도',years.map(x=>[x,x]))+
    grid([['전체 분류',num(d.scored)+'건'],['가격 결합',num(d.count)+'건'],['결합 제외',num(d.scored-d.count)+'건'],['선택 연도',r.length+'주']])+
    '<p class="warn">가격표에 연결되지 않은 주 · '+esc(d.unjoined.map(x=>x[0]+' / '+x[1]+'건').join(' · ')||'없음')+' · 이 주의 뉴스는 0건으로 대체하지 않습니다.</p>'+
    table(['주 마감','정광 현물 $/lb','기사','양의 신호','음의 신호','점수 합'],r.map(x=>[x[0],...x.slice(1).map(num)]).reverse());
 }
 function score(){
   const pct=x=>Number.isFinite(x)?(x*100).toFixed(1)+'%':'—';
   const errorOK=x=>Number.isFinite(x[4])&&Number.isFinite(x[6]);
   const dirOK=x=>Number.isFinite(x[5])&&Number.isFinite(x[7]);
   const valid=d.evaluation.filter(x=>errorOK(x)&&dirOK(x));
   const both=valid.filter(r=>r[6]<r[4]&&r[7]>r[5]).length;
   return '<h2>뉴스를 넣었을 때 오차와 방향이 함께 개선됐나?</h2>'+grid([['두 조건 모두 개선',both+' / '+valid.length],['오차 감소',d.evaluation.filter(x=>errorOK(x)&&x[6]<x[4]).length+'건'],['방향 개선',d.evaluation.filter(x=>dirOK(x)&&x[7]>x[5]).length+'건']])+
    '<p>1조 표본외 평가표 · 오차는 로그 변화의 평균제곱근오차로 작을수록 좋습니다. 방향은 변동 표본에서만 평가하므로 분모를 구분하세요.</p>'+
    table(['대상','개월','전체 / 변동','기준 오차','뉴스 오차','기준 방향','뉴스 방향','항상 상승'],d.evaluation.map(([k,h,n,m,a,b,c,v,w])=>[k,h,n+' / '+m,num(a),num(c),pct(b),pct(v),pct(w)]));
 }
 function issues(){
    const all=d.issues||[],type=values.series||'전체',year=values.pubYear||'전체';
    const rows=all.filter(x=>(type==='전체'||x[0]===type)&&(year==='전체'||x[2].startsWith(year)));
    return '<h2>발행호 목록 · '+rows.length+'개</h2><div class="row">'+field('series','품목',['전체','정광','변환','농축'].map(x=>[x,x]))+field('pubYear','발행 연도',['전체',...new Set(all.map(x=>x[2].slice(0,4)))].map(x=>[x,x]))+'</div><p>자료 폴더와 파일 지문 앞 12자리로 같은 발행호의 서로 다른 사본을 구분합니다. 실제 열람 가능 시점과 개정 여부는 원문을 확인하세요.</p>'+table(['품목','종류','발행호','폴더','구분','지문'],rows);
 }
 function render(){
  body.innerHTML='<nav>'+names.map((n,i)=>`<button class="${i===tab?'on':''}" data-page="${i}">${n}</button>`).join('')+'</nav><section>'+[inventory,monthly,quarter,weekly,score,issues][tab]()+'</section>';
 }
 function accept(obj){
  if(obj.schema!=='private-numeric-1'||!Array.isArray(obj.reports)||!obj.weekly?.length||!obj.monthly||!obj.evaluation?.length)throw Error();
  d=obj;values={};tab=0;el('open').hidden=true;el('status').textContent='기기 전용 · 원자료 재배포 금지 · 사용 후 화면을 비우세요.';render();
 }
 function fail(){reset();el('status').textContent='전용 자료 형식을 확인하세요. 손상되었거나 다른 종류의 파일입니다.'}
 el('clear').onclick=reset;
 body.onclick=ev=>{if(ev.target.dataset.page!==undefined){tab=Number(ev.target.dataset.page);try{render()}catch{fail()}}};
 body.onchange=ev=>{
  const {id,value,checked}=ev.target;
  if(id==='same'){el('verdict').hidden=!checked;return}
  values[id]=value;
  if(id==='market')delete values.column;
  if(['market','column'].includes(id))delete values.month;
  if(id==='report')delete values.year;
  try{render()}catch{fail()}
 };
 el('file').onchange=async ev=>{
  const f=ev.target.files[0];if(!f)return;
  const version=++ticket;
  try{if(f.size>5000000)throw Error();const j=JSON.parse(await f.text());if(version===ticket)accept(j)}catch{if(version===ticket)fail()}
 };
 window.addEventListener('pagehide',reset);reset();
 const embedded=el('onDevice');
 if(embedded){try{accept(JSON.parse(embedded.textContent));embedded.remove();el('status').textContent='사내 전용 파일 · 화면을 비워도 원본 파일에 값이 남습니다. 외부 전달 금지.'}catch{fail()}}
})();
