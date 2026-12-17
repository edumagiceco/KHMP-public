import {request,endpoint} from './client.js?v=recover1';
export function gradeFields(ui,p='',blind=false){
 const {input,select,grid,area}=ui;
 const opts=v=>Object.fromEntries(['',...v].map(s=>[s,s||'선택하세요']));
 return grid(input(p+'refA','이전 표 번호','','text','required')+input(p+'refB','최신 표 번호','','text','required')+
  input(p+'year','대상 연도','','text','required')+input(p+'unit','최신호 단위','','text','required'))+
  grid(select(p+'judgment','판정',opts(['비교','보류']),'','required')+input(p+'diff','차이 · 보류 시 공란'))+
  select(p+'basis','선택 근거',opts(['동일 장기 지표','값 누락','유형 불일치','단위 불일치','기타']),'','required')+
  area(p+'reason',blind?'판단 사유와 보완 요청':'두 표의 공통점이나 비교할 수 없는 이유를 적으세요.');
}
export function scoring(ui){
 const {card,table,dom,msg,stats}=ui,m=dom.baselines.matrix;
 const sum=r=>r.reduce((a,b)=>a+b),fmt=(x,n)=>(100*x/n).toFixed(1)+'%';
 return card('단순 기준과 비교',stats([['작성기 전체',fmt(146,181)],['모두 상승 가정',fmt(149,181)],['세 방향 평균',dom.baselines.balanced+'%'],['모두 상승 평균','33.3%']])+
 msg('담당자의 판단은 상승에 편중됐습니다. 작성기는 전체 일치율에서 단순 기준보다 1.7%p 낮았으나 하락 26쌍 중 21쌍을 구별했습니다. 미래 가격 적중률이 아닙니다.')+
 table(['담당자 방향','작성기 상승','유지','하락','재현율','직전값 유지 가정'],m.map((r,i)=>[['상승','유지','하락'][i],...r,fmt(r[i],sum(r)),i===1?'6/6':'0/'+sum(r)]))+
 '<p>모두 유지 가정은 전체 6/181쌍입니다. 유지 표본 수가 작으므로 일반화에 주의하세요.</p>'+
 table(['작성 연도','일치','작성기','모두 상승'],dom.baselines.years.map(([y,n,t,u])=>[y,n+' / '+t,fmt(n,t),fmt(u,t)])));
}
export function exam(ui){
 const {j,dom,button,card,table,e,form,msg,select,pick,review,writer,grid}=ui;
 const ex=j.exam;
 if(ex?.state==='응시 중'){
  const doc=r=>[e(dom.products[r.market]),e(r.region),r.edition,r.page,r.table,r.year,e(r.term+' · '+r.unit),r.value??'—'];
  return card('독립 평가 · '+ex.form+'형',msg('판단과 사유를 모두 입력하세요. 제출 후 최초 답변은 잠기며 해설은 검토자가 공개합니다. 시연용이며 이미 접한 문항은 독립 점수에서 제외합니다.')+
   form('submitExam',ex.paper.map((z,i)=>`<div class="fl-ex"><h3>${ex.form}${i+1}　두 발행호 비교</h3>${table(['품목','권역','발행호','쪽','표','대상','유형 · 단위','값'],[doc(z.a),doc(z.b)])}${gradeFields(ui,i+'_',true)}</div>`).join('')+
   pick('help','지원 여부',['도움 없음','도움 받음','기존 노출']),'네 문항 최종 제출',writer)+
   (review?button('cancelExam','시험 중단'):'') ,e(ex.order)+' · '+ex.at);
 }
 if(ex?.state==='제출 잠금')return card('응답이 잠겼습니다',msg('제출 시각 '+e(ex.submitted)+' · 도움 여부와 시험 순서를 기록했습니다. 검토자가 공개한 뒤에만 해설을 확인할 수 있습니다.')+
    button('releaseExam','채점 결과와 해설 공개','','primary',review));
 return card('독립 평가 · X / Y',`<p>교육 모드와 분리해 사본 4개를 한 번에 제출합니다. 선택한 사례에서는 평가가 끝날 때까지 다른 화면과 자료 내보내기가 잠깁니다. 재시험은 유형과 순서를 바꿉니다.</p>`+
    (ex?`<p>이번 재시험은 다른 유형과 수행 순서로 배정됩니다.</p>`:'')+
    form('startExam',ex?'':grid(pick('form','유형',['자동','X','Y'])+pick('order','시행 순서',['기존 먼저','도구 먼저'])),'도움말 없이 시작',writer))+
   [...(j.papers||[]),...(ex?[ex]:[])].map(a=>card(a.form+'형 · '+a.at,`<p>${e(a.order)} / ${e(a.help)} / ${a.independent?'최초 독립 응답 후보':'재시험·지원·노출 또는 중단'} · ${e(a.released||'중단됨')}</p>`+
   table(['문항','제출 답','근거','총점','보완 항목'],a.responses.map((r,i)=>[a.form+(i+1),e(r.answer??'보류'),e(r.expected),r.score+'/100',e(Object.keys(r.parts).filter(k=>!r.parts[k]).join(' / ')||'통과')]))+
   a.responses.map((r,i)=>`<details><summary>${a.form}${i+1} 최초 입력</summary><p>${e([r.basis,r.reason,...Object.values(r.submission)].join(' / '))}</p></details>`).join(''))).join('');
}
export function flowView(ui,p){
 const {j,k,x,dom,go,button,select,input,pick,form,grid,area,card,table,msg,tag,money,stats,e,writer,review,taken,persona}=ui;
 const f=j.flow,w=j.workflow[k],names=dom.products,profile=f.profile||{};
 const path=()=>`<div class="fl-path">${w.steps.map(([title,role,page,done],i)=>button('tab',(done?'✓ ':String(i+1)+' ')+title,page,i===w.next?'selected':done?'done':'')).join('')}</div>`;
 if(p===8){
   const tasks=Object.entries(j.workflow).map(([id,v])=>({id,...v,step:v.steps[v.next]})).sort((a,b)=>Number(b.late)-Number(a.late)||a.due.localeCompare(b.due));
   const roles=['전체','시장 담당','교차 검토','구매 검토','책임자'];
   const filtered=tasks.filter(t=>persona==='전체'||persona==='책임자'||t.step?.[1]===persona);
   return card('내 업무함',`<div class="fq-actions">${roles.map(r=>button('persona',r,r,persona===r?'selected':'')).join('')}</div>
    <p>담당 관점 필터입니다. 계정의 실제 편집 권한은 유지됩니다.</p>`+
    stats([['남은 업무',filtered.filter(t=>t.step).length],['기한 초과',filtered.filter(t=>t.late).length],['보완 요청',Object.values(f.handoffs).filter(x=>x.state==='보완 요청').length],['근거 변경',Object.values(f.handoffs).filter(x=>x.state==='사용 중지').length]])+
    table(['품목','다음 작업','담당','기한','인계',''],filtered.map(t=>[names[t.id],e(t.step?.[0]||'완료'),e(t.owner),tag(t.due||'미지정',!t.late),e(f.handoffs[t.id]?.state||'미전달'),button('next','이동',t.id)]))+
    path()+msg('현재 '+names[k]+' · '+w.next+'/8 단계 완료. 체크는 판본별 기록을 기준으로 자동 갱신합니다.')+
    (w.steps[w.next]?button('next','다음 작업 · '+w.steps[w.next][0],k,'primary'):'')+
    `<details ${!f.profile?'open':''}><summary>업무번호 ${j.id} · 담당자와 기한 설정</summary>${form('profile',grid(roles.slice(1).map((s,i)=>input(s,s+' 코드',profile[s]||['M01','C01','B01','L01'][i])).join(''))+input('deadline','검토 기한',profile.deadline||'2027-01-15','date','required'),'업무 배정',writer)}</details>`)+
    card('시장조사와 분기 연결',msg('이 세션의 공개 시장조사에서 기준일 이전의 보고서 번호와 판본만 연결합니다. 구독 PDF가 들어간 보고서는 제외합니다.')+
    `<a href="#research">시장동향 조사 열기 ↗</a>　${button('find','공개 조사 목록','','',writer)}<div id="flReports"></div>${f.references[k]?`<p>${e(f.references[k].version)} · ${f.references[k].count}개 출처 / ${e(f.references[k].state)}</p>`:''}`)+
    card('이전 분기 변경 대조',`<p>현재보다 이른 기준일을 가진 사례와 비교합니다. 판정이 보류된 값은 대조에서 제외합니다.</p>`+
    (dom.cases.some(c=>c.cutoff<j.cutoff)?form('previous',select('other','이전 기준일',Object.fromEntries(dom.cases.filter(c=>c.cutoff<j.cutoff).map(c=>[c.id,c.cutoff+' · '+c.id]))),'변경 항목 대조'):go(0,'더 이른 기준일로 사례 추가'))+'<div id="flDiff"></div>');
 }
 if(p===9){
   return card(names[k]+' · 반대 근거 검토',path()+msg('가정이 깨지면 바뀔 문장과 유지할 사실을 구분하세요. '+(x.ai?'유료 AI 해석 + 규칙 대조':'무료 규칙 점검 · AI 해석 미실행'))+
   w.flags.map(s=>`<p class="fl-flag">${e(s)}</p>`).join('')+
   (x.ai?`<p>${e(x.ai.ask)}</p>`:go(1,'자료와 분석 열기'))+
   form('challenge',area('finding','반대 자료가 판단에 미칠 영향',f.challenges[k]?.finding||'')+area('ask','추가로 확인할 질문',f.challenges[k]?.ask||''),'반례 검토 기록',writer&&!!f.checked?.[k]&&!x.decision))+
   card('교차 검토용 문안',form('draft',area('text','근거와 한계를 검토하고 문안을 제출하세요.',f.drafts?.[k]?.text||x.result.summary,240),'교차 검토 요청',writer&&!!f.challenges[k]&&!taken(x))+go(2,'전망 검토 이동'));
 }
 if(p===10){
   const link=f.handoffs[k],state=link?.state||'미전달';
   const receive=state==='전달',decide=state==='수신';
   return card(names[k]+' · 구매 인계',path()+
   msg('시장 판단과 구매 의사결정을 분리합니다. 전달은 발송 기록, 수신은 확인 기록이며 검토 완료는 별도 판정입니다.')+
   `<h3>${e(link?.ref||j.id)} · ${e(state)}</h3><p>${e(x.decision?.wording||'채택 문안이 없습니다.')}</p>
   <p>${e(x.decision?.decisionLine||'')} · 담당 ${e(profile['구매 검토']||'미지정')}</p>`+
   (receive||decide?form('receipt',pick('result','구매 검토 단계',receive?['수신']:['보완 요청','검토 완료'])+area('memo','원문 대조 결과와 회신 내용'),'구매 측 판정 저장',review):
    state==='검토 완료'?msg('현재 판본의 구매 검토가 끝났습니다. 근거 변경 시 사용을 중단합니다.'):
    state==='보완 요청'?msg('이전 판본은 다시 보낼 수 없습니다. 문안이나 판단 사유를 보완한 뒤 재검토하세요.'): 
    form('send',input('due','수신 확인 기한',x.decision?.next||profile.deadline||'','date','required')+area('memo','전달·보완 내용과 근거 위치'),'최신 판본 전달',writer&&taken(x)&&!!f.drafts?.[k]&&['미전달','사용 중지'].includes(state)))+
   (link?table(['시각','상태','처리자','판본','사유'],link.history.map(r=>[e(r.at),e(r.state),e(r.actor),e(r.ref||'—'),e(r.note)])):'')+go(2,'판정과 문안 재검토'));
 }
 if(p===11)return exam(ui);
 return controls(ui);
}


function controls(ui){
 const {j,form,pick,button,msg,input,area,grid,card,table,stats,e,review,writer,money,go}=ui;
 const f=j.flow,b=j.budget,m=f.cost||{},p=f.policy;
 const sums=Object.values(f.telemetry).reduce((a,v)=>{for(const [key,n] of Object.entries(v))a[key]=(a[key]||0)+n;return a},{});
 const n=(key,title,def=0)=>`<label>${title}<input type="number" name="${key}" required min="0" step="0.01" value="${e(String(m[key]??def))}"></label>`;
 const links=Object.values(f.handoffs).flatMap(x=>x.history);
 return card('실행 기록과 완료 비용',stats([['원문 열기 / 재열기',(sums.open||0)+' / '+(sums.reopen||0)],['수치 재입력',(sums.repeat||0)+'회'],['문장 편집',(sums.edit||0)+'회'],['보완 요청',links.filter(x=>x.state==='보완 요청').length+'건']])+
 msg('이 업무의 활동 추정 '+(sums.active||0)+'초 · 요청 대기 '+(sums.wait||0)+'초 · 복구 '+(sums.recovery||0)+'초. 최근 30초 이내 조작 구간을 저장 시 합산합니다. 노동시간은 담당자가 따로 확정하세요.')+
 button('meter','최근 활동 집계')+
 form('costPlan',grid(n('author','작성 시간(분)')+n('review','검토 시간(분)')+n('rework','재작업(분)')+n('recovery','복구(분)')+n('rate','작성 시급(원)')+n('reviewRate','검토·재작업 시급(원)')+n('fixed','사례 배분 운영비(원)')+n('fx','원/달러',1327.7)),'비용 가정 저장',review)+
 stats([['추정 인건비',money(b.labor)],['총비용 상한',money(b.total)],['구매 검토 완료',b.completed+'건'],['완료 건당 원가',money(b.perCase)]])+
 '<small>이 사례의 작성·검토·재작업·복구 인건비와 배분 운영비, 분기 분석 API 상한을 합산합니다. 완료된 품목별 인계로 나누며 중단된 판본은 제외합니다. 미확인 API 비용이 남으면 총액을 보류합니다.</small>')+
 card('문서 출력과 복구',`<div class="fq-actions">${Object.entries({summary:'부서장 요약',review:'실무 근거',purchase:'구매 인계서',training:'인수인계',xlsx:'Excel 대조표'}).map(([v,label])=>button('document',label,v)).join('')}${button('archive','증빙 ZIP','','primary')}</div>
 <p>구매 인계서에는 수신 후 검토 완료한 최신 문장만 인용할 수 있습니다. 업무 결재를 대신하지 않습니다.</p>
 <details><summary>백업에서 자료만 복구</summary><p>이 버전의 증빙 ZIP 내부 SHA-256을 대조하고 3개 품목의 입력만 새 사례로 가져옵니다. 서명 인증은 별도이며 기존 채택, 권한, 평가와 판정은 복원하지 않습니다.</p><input id="flowRestore" type="file" accept=".zip" ${writer?'':'disabled'}></details>`)+
 card('자료 이용과 변경 관리',msg('실제 업무자료는 등록하지 마세요. 역할 코드는 실습용입니다. 사내 인증·결재·운영 승인은 별도입니다.')+
 form('policy',grid(pick('access','자료 범위',['합성 전용','이용 중지'],p.access)+pick('ai','외부 전송',['차단','내장 예시만 허용'],p.ai)+
 pick('backup','백업·복구 점검',['미점검','점검 완료','복구 실패'],p.backup)+pick('regression','버전 변경 후 판정',['미점검','재시험 통과','보완 필요'],p.regression)+input('owner','운영 책임 코드',p.owner||'')+input('memo','버전·점검 근거',p.memo||'')),'운영 기준 저장',review)+
 `<div class="fq-actions">${button('regress','합성 사본 24개 재계산')}${go(5,'병행 시험 열기')}</div>
 <div id="flRetest"></div><details><summary>감사 이력 ${f.audit.length}건</summary>${table(['판본','시각','담당','작업','품목'],[...f.audit].reverse().map(t=>[t.n,e(t.at),e(t.actor),e(t.action),e(t.product)]))}</details>`);
}
export async function restoreFlow(file){
 if(!file||file.size>4000000)throw Error('4MB 이내 증빙 ZIP을 선택하세요.');
 const {unzipSync}=await import('./vendor/fflate.js');
 let size=0;
 const allowed=['quarter.hwpx','versions.csv','forecast.xlsx','evidence.json','SHA256SUMS.txt'];
 const data=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{
    if(!allowed.includes(f.name)||(size+=f.originalSize)>5000000)throw Error('지원하지 않는 증빙 구성입니다.');
    return true;
 }});
 const dec=new TextDecoder();
 const hash=async content=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',content))].map(n=>n.toString(16).padStart(2,'0')).join('');
 const manifest=dec.decode(data['SHA256SUMS.txt']).split('\n');
 for(const name of allowed.slice(0,-1))if(!data[name]||!manifest.includes((await hash(data[name]))+'  '+name))throw Error('파일 지문이 일치하지 않습니다.');
 const j=JSON.parse(dec.decode(data['evidence.json']));
 return {id:j.id,cutoff:j.cutoff,items:Object.fromEntries(['umo','cmo','emo'].map(k=>[k,{source:j.items[k].source}]))};
}
export async function linkReports(box,cut,button){
 const res=await request(endpoint('research/list'),{});
 const items=res.items.filter(x=>!x.blocked&&x.to<=cut&&['ready','approved'].includes(x.state));
 box.innerHTML=items.map(x=>button('reference',x.version+' · '+x.topic,x.id)).join(' ')||'연결 가능한 공개 조사 기록이 없습니다.';
}

