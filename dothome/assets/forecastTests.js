import {gradeFields,scoring} from './flow.js?v=m1';
export function experimentViews(ui,page){
 const {j,k,x,dom,go,button,select,input,pick,form,grid,area,card,table,msg,tag,money,stats,plusMonths,e,test,writer,review,taken}=ui;
 const sum=(arr,f=n=>n)=>arr.reduce((s,v)=>s+Number(f(v)||0),0);
 const pct=(a,b)=>b?(100*a/b).toFixed(1)+'%':'미측정';
 const entries=Object.entries(dom.products),labels=Object.fromEntries(Object.values(dom.tests).map(t=>[t.id,dom.products[t.key]+' · '+t.kind+' '+t.copy]));
 const results=Object.values(j.tests),passed=results.filter(t=>t.pass).length;
 if(page===4){
   const {rows,total:t}=dom.history,diffs={};
   const panels=entries.map(([key,label])=>{
     const all=rows.filter(r=>r.key===key),ok=all.filter(r=>r.pairs);
     const right=sum(ok,r=>r.same),pairs=sum(ok,r=>r.pairs);
     for(const row of all){
        const n=row.pairs===null?1:row.pairs-row.same;
        for(let i=1;i<=n;i++)diffs[row.id+'-'+i]=row.id+' · '+(row.pairs===null?'비교 제외':'불일치 '+i+'/'+n);
     }
     return `<div class="fq-series"><b>${label}</b><strong>${pct(right,pairs)}</strong><progress value="${right}" max="${pairs}"></progress><small>${ok.length}/${all.length}건 비교 · ${right}/${pairs}쌍 일치</small>
     <details><summary>보고서별 분모 보기</summary>${table(['익명 번호','일치 / 비교','제외·차이'],all.map(r=>[r.id,r.pairs?r.same+' / '+r.pairs:'—',r.pairs?(r.pairs-r.same)+'쌍':'비교 제외']))}</details></div>`
   }).join('');
   return card('담당자 전망 방향 재현',`<p>실행전략 보고서 부록 69~70쪽 · 11월 선행 작성기의 평가입니다. 이번 조사의 성과와 구분합니다.</p>
   ${stats([['비교 가능',t.eligible+' / '+t.reports+'건'],['연도 쌍 일치',pct(t.same,t.pairs)],['보고서별 평균',t.mean+'%'],['전부 일치',t.perfect+' / '+t.eligible+'건']])}
   ${msg('146/181은 담당자와 도구가 연속 연도의 등락 방향에 동의한 횟수입니다. 실제 미래 가격의 적중 여부는 아직 평가하지 않았습니다.')}
   ${grid(panels,3)}
   <details><summary>별도 재채점 지표와 해석</summary>
   ${table(['문장 속 수치','계산표 셀','정보지 전망표'],[['275/561 · 49.0%','161/228 · 70.6%','대응 행 평균 86.3%']])}
   <p>같은 숫자의 중복 배정과 연도·위치를 함께 검사한 별도 결과입니다. 평가 단위가 달라 합산하지 않습니다.</p></details>`,tag('선행 평가 집계'))+
   scoring(ui)+card('불일치 35쌍 · 비교 제외 5건',`<p>비식별 집계에서 보고서별 건수로 만든 검토 번호입니다. 원래 문서의 연도와 실제 원인은 제공되지 않습니다. 가설과 확인할 자료를 기록하세요.</p>
   ${form('cause',grid(select('no','검토 대상',diffs)+pick('class','원인 후보',['기타·확인 중','단위·연도','자료 누락','원문 전사','가정 차이','담당자 해석']))+area('reason','검토 의견과 다음 확인 자료'),'원인 가설 저장',writer)}
   ${Object.entries(j.reasons).map(([no,v])=>`<p><b>${e(diffs[no])} · ${e(v.class)}</b>　${e(v.reason)} · ${e(v.by)}</p>`).join('')}`,tag(Object.keys(j.reasons).length+' / 40 기록'));
 }
 if(page===5){
   const z=dom.tests[test],v=j.tests[test],metrics=['원문 재검색','요인 누락','문장 재작성','반려·보완','지원 문의'];
   const line=r=>[e(r.edition),r.date,e(r.region+' / '+r.term+' / '+r.unit),r.year+' · '+r.scenario,r.table,money(r.value)];
   const explain=z.calc?.hold.length?z.calc.hold.join(' · '):'같은 대상 연도·권역·유형의 장기 지표';
   return card('합성 사본 24개 시험',`<p>품목별로 정상·누락·조건 충돌·정정 상황을 두 사본씩 시험합니다. 같은 조건이면 최신호에서 이전호를 뺀 값을 입력합니다.</p>
   ${stats([['채점한 사본',results.length+' / 24'],['첫 시도 일치',results.filter(v=>v.tries[0].pass).length+'건'],['재시도 포함 일치',passed+'건'],['아직 미실행',24-results.length+'건']])}
   <div class="fq-cases">${Object.values(dom.tests).map(t=>button('notice',t.id+' '+(j.tests[t.id]?(j.tests[t.id].pass?'✓':'!'):''),t.id,t.id===test?'selected':j.tests[t.id]?.pass?'done':'')).join('')}</div>
   ${select('testNumber','선택한 사본',labels,test)}
   ${table(['발행호','발행일','비교 조건','연도·행','표','지수'],[line(z.a),line(z.b)])}
   ${form('check',`<input type="hidden" name="no" value="${test}">`+gradeFields(ui),'독립 정답과 채점',writer)}
   ${v?msg(`<b>${v.pass?'정답 일치':'다시 검토'} · 내 답 ${e(String(v.answer??'보류'))} / 기준 ${z.answer==null?'보류':money(z.answer)}</b><br>규칙 판정 ${z.calc.delta==null?'보류':money(z.calc.delta)} · ${e(explain)}<br>${v.score??'—'}점 · ${e(Object.entries(v.parts||{}).map(([n,s])=>n+' '+s).join(' / '))}<br>${v.tries.length}회 응시 · 첫 판단 ${v.tries[0].pass?'일치':'불일치'} · 검토 의견 ${e(v.reason)}`):''}`)+
   card('기존 방식과 도구 병행 측정',`<p>기록지 16 · 시간은 분, 건수는 횟수입니다. 미측정은 공란으로 남기세요.</p>`+
   form('measure',grid(select('no','사례',labels,test)+pick('kind','자료 조건',['동일 사례','유사 사본'])+pick('order','수행 순서',['기존 먼저','도구 먼저'])+pick('outcome','결과',['완료','중단','재시험']))+
    table(['구간','기존 분','도구 분','측정 대상','기존 건','도구 건'],dom.phases.map((s,i)=>{
       const cell=(name,title)=>`<input aria-label="${s} ${title}" type="number" min="0" step="1" max="9999" name="${name+i}">`;
       return [s,cell('manual','기존 분'),cell('tool','도구 분'),metrics[i],cell('manualCount','기존 횟수'),cell('toolCount','도구 횟수')]
    }))+area('notes','부담·재작업·중단 원인과 증빙 위치'),'측정 기록',writer)+go(7,'운영 관리에서 비교'));
 }

 if(page===6){
   const d=x.decision;
   const options=Object.fromEntries(j.rules.map((r,i)=>[i,dom.products[r.product]+' · 기준 '+(i+1)+' · '+r.rev+'차']).filter(([i])=>j.rules[i].product===k));
   return card('판단 기준 후보 등록',`<p>기록지 18 · 정정 사례와 반례를 남겨 후임자가 같은 기준을 독립적으로 적용할 수 있는지 확인합니다.</p>`+
     (d?msg(e(d.wording+' / '+d.reason))+form('rule',grid(area('condition','적용 범위와 조건')+area('normal','정상 사례와 근거 위치')+area('exception','반례·전문가 검토가 필요한 경우')+area('stop','중단 조건'))+input('valid','유효기한',plusMonths(j.cutoff,12),'date','required'),'판단 기준 등록',writer):go(2,'먼저 전망 판단 기록')))+
    card('후임자 독립 재현',Object.keys(options).length?
    form('reuse',grid(select('index','대상 기준',options)+input('name','후임자 코드','','text','required'))+
      area('normal','정상 자료 판단과 근거')+area('missing','표·단위 누락 시 판단과 도움 여부')+area('revision','정정호 확인 결과와 기존 판단과의 차이')+
      pick('status','교차 검토 결과',['등록 보류','독립 재현','안내 보완','적용 중단']),'인계 시험 기록',review)+
    Object.keys(options).map(i=>{
        const r=j.rules[i];return `<details><summary>${e(options[i])} · ${e(r.tests.at(-1)?.status||'검토 전')} · ${e(r.valid)}까지</summary>
        <p>${e(r.condition)} / ${e(r.normal)}</p><p>예외 · ${e(r.exception)} / 중단 · ${e(r.stop)}</p>
        ${r.retired?msg('폐기 · '+e(r.retired.memo)):`${form('applyRule','<input name="number" type="hidden" value="'+i+'">'+select('target','재사용 사본',Object.fromEntries(Object.entries(labels).filter(([id])=>dom.tests[id].key===k)))+input('memo','근거와 판정 비교'),'응답한 사본에 적용 기록',writer)}
        ${form('retire','<input name="number" type="hidden" value="'+i+'">'+input('memo','기준 중단 사유'),'기준 폐기',review)}`}
        ${(r.applied||[]).map(v=>`<p>${e(v.target+' · '+v.memo+' · '+(v.correct?'일치':'추가 확인'))}</p>`).join('')}
        ${r.tests.map(t=>`<p>${e([t.at,t.name,t.reviewer,t.status,t.normal,t.missing,t.revision].join(' / '))}</p>`).join('')}</details>`;
    }).join(''):'<p>기준 후보를 먼저 등록하세요. 이 화면의 판정은 다른 업무에 자동 적용되지 않습니다.</p>');
 }
 const complete=j.measures.filter(m=>m.outcome==='완료'&&![...m.manual,...m.tool].includes(null));
 const saving=m=>sum(m.manual)-sum(m.tool),accepted=Object.values(j.items).filter(taken);
 const gateRows=[['2','1~2주','정답표와 동료 원문 재현',16],['5','3~5주','누락·충돌 검출 및 이용 범위',24],['8','6~8주','기존 양식과 승인본 복구',24],['11','9~11주','재작업과 동료 독립 수행',24],['12','12주','인수·유지·보완·중단',8]];
 const obs=accepted.filter(x=>x.obs?.status==='확정');
 const costed=j.api.filter(a=>a.hi!=null),missing=j.api.length-costed.length;
 const price=(n)=>money(n*1327.7/1e9)+'원';
 return card('분기 운영 현황',stats([['채택 품목',accepted.length+' / 3'],['사본 첫 시도 일치',pct(results.filter(v=>v.tries[0].pass).length,results.length)],['관측 비교 가능',pct(obs.length,accepted.length)],['기존 대비 작업시간',complete.length?sum(complete,saving)+'분 절감':'미측정']])+
    msg('이 사례의 실습 기록만 집계합니다. 공란·중단·재시험은 시간 합계에서 제외합니다. 음수는 작업 증가입니다.')+
    table(['품목','판정','채택값','담당자 오차','비교 방향','후속 기한'],entries.map(([code,n])=>{const m=j.items[code],v=m.obs?.direction['담당자'];return [n,e(m.decision?.result||'대기'),money(m.decision?.value),money(m.obs?.errors['담당자']),v==null?'미측정':v?'일치':'불일치',e(m.decision?.next||'미지정')]}))+
    `<h3>모의 사후평가 · 품목별 누적</h3><p>현재 선택한 품목별 권역·계약 유형·단위·대상 연도·시나리오와 같은 사례만 모았습니다. 관측 대기와 정의 불일치는 오차 계산에서 제외합니다.</p>
    ${table(['품목','관측 확정 / 채택','평균 절대오차','방향 적중률'],entries.map(([code,n])=>{
      const v=dom.scores[code];return [n,v.scored+' / '+v.eligible,money(v.mae),pct(v.hits,v.scored)]
    }))}
    <h3>AI 요청과 품질</h3><p>유료 요청 ${j.api.length}회 · 비용 미확인 ${missing}회 · 확인분 ${price(sum(costed,t=>t.lo))} ~ ${price(sum(costed,t=>t.hi))} · 완료 1건당 ${accepted.length===3&&!missing?price(sum(costed,t=>t.hi)):'미집계'}</p>
    <small>세 품목 채택 시 한 건으로 계산한 API 추정 상한입니다. 환율 1,327.70원 가정. 인건비·고정비는 제외합니다.</small> <a href="#cost">관리자 비용 내역 ↗</a>
    ${j.api.map(r=>`<p>${e([r.at,dom.products[r.key],r.model,r.status,(r.tokens??'미확인')+' 토큰'].join(' · '))}</p>`).join('')}
    <h3>단계별 부담 · 입력한 건수</h3>
    ${j.measures.length?table(['구간','측정 항목','기존 건','도구 건','비교 사본 수'],dom.phases.map((label,i)=>{
      const valid=j.measures.filter(m=>m.outcome==='완료'&&m.manualCount[i]!=null&&m.toolCount[i]!=null);
      return [label,['재검색','누락','재작성','보완','문의'][i],valid.length?sum(valid,m=>m.manualCount[i]):'—',valid.length?sum(valid,m=>m.toolCount[i]):'—',valid.length]
    })):''}
    <h3>병행 측정 ${j.measures.length}회</h3>${j.measures.length?table(['사본','순서','결과','기존 분','도구 분','판정 메모'],j.measures.map(m=>[m.no,e(m.order),e(m.outcome),m.manual.includes(null)?'미측정':sum(m.manual),m.tool.includes(null)?'미측정':sum(m.tool),e(m.notes)])):go(5,'병행 측정 시작')}`)+
    card('12주 실증과 기능별 결정',`<p>품목 담당 3명과 검토자 1명의 제안 시간입니다. 96시간은 실제 투입 실적이 아닙니다.</p>`+
    table(['시점','확인할 증거','계획','판정','담당·다음 확인'],gateRows.map(([week,p,label,h])=>{const g=j.gates[week];return [p,label,h+'시간',e(g?.action||'미판정'),g?e(g.owner+' · '+g.next):'—']}))+
    form('gate',grid(select('week','결정 시점',Object.fromEntries(gateRows.map(([w])=>[w,w+'주차'])))+pick('action','결정',['보완','유지','중단'])+input('owner','인수 담당 코드','','text','required')+input('next','다음 확인일',plusMonths(j.cutoff,1),'date','required'))+area('evidence','기능명, 판단 근거 및 지원 부담'),'점검 결과 저장',review)+
    `<h3>증빙과 운영 계획</h3><p>${j.expires?'개인 실증은 사례 생성 후 30일 동안 보관합니다.':'방문자 자료는 세션에서만 보관합니다.'} 매주 증빙 ZIP을 허용된 위치에 내려받아 보관하세요. ZIP은 검토본, 판본 CSV, 전체 기록 JSON과 해시를 포함합니다.</p>
    ${dom.cases.filter(r=>r.expires&&new Date(r.expires.replace(' ','T')+'+09:00').getTime()-Date.now()<7*86400000).map(r=>msg('7일 이내 만료 · '+e(r.id+' / '+r.expires))).join('')}
    ${button('archive','이번 주 증빙 보관','','primary')}<h3>개발 로드맵</h3>
    <p>첫 12주 · 사본 대조와 복구　→　4~12개월 · 추가 품목과 승인 환경 검증　→　2년차 · 관측 오차 추적　→　3년차 · 기능별 유지와 인수 결정</p>`);
}

