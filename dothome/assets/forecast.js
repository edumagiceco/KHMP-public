import {flowView,exam,restoreFlow,linkReports} from './flow.js?v=m2';
import {scanTables,showCandidates} from './flowPdf.js?v=m2';
import {request,endpoint} from './client.js?v=recover1';
import {previewFile} from './preview.js?v=1';
import {pdfImage} from './reader.js';
import {experimentViews} from './forecastTests.js?v=m2';

export async function forecastDesk(root,{esc:e,health,role,toast,publish,latest,save}){
 const $=q=>root.querySelector(q);
 let meter={},lastAction=Date.now(),opened=new Set(),typed=new Set();
 const bump=(key,n=1)=>meter[key]=Math.min(86400,(meter[key]||0)+n);
 function tick(){
    const now=Date.now(),gap=(now-lastAction)/1000;
    if(gap>0&&gap<30&&!busy&&!document.hidden)bump('active',gap);
    lastAction=now;
 }
 const draftKey=()=>['flow',health.storageId,j?.id,j?.revision,k,page].join('.');
 function restoreDraft(){
    if(page===11||!j)return;
    try{
      const saved=JSON.parse(sessionStorage.getItem(draftKey())||'null');
      if(!saved)return;
      const form=$('form[data-do="'+saved.op+'"]');
      if(!form)return;
      for(const [name,value] of Object.entries(saved.fields)){
        const el=form.elements.namedItem(name);
        if(el&&['text','textarea','number','date','select-one'].includes(el.type))el.value=value;
      }
      if(saved.op==='source')pdfReady(form);
      dirty=true;const n=$('#fqNotice');n.hidden=false;n.textContent='미저장 입력을 이 탭에서 복원했습니다. PDF는 다시 선택하세요.';
    }catch{}
 }
 const money=n=>n==null?'—':Number(n).toLocaleString('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const signed=n=>n==null?'보류':(n>0?'+':'')+money(n);
 const names=['분기 현황','자료와 분석','전망 검토','사후평가','선행 실증','병행 시험','기준 인계','운영 관리','내 업무함','반대 근거','구매 인계','독립 평가','운영 전환'];
 const codes=['umo','cmo','emo'];
 let dom,j,k='cmo',page=0,persona='전체',busy=false,notice='',test='CMO-1A',dirty=false;
 const roleName=role(),writer=roleName!=='검토자',review=roleName!=='작성자';
 const button=(action,label,val='',style='',ok=true)=>`<button type="button" data-fq="${action}" data-v="${e(String(val))}" class="${style}" ${ok?'':'disabled'}>${e(label)}</button>`;
 const go=(n,text=names[n],style='')=>button('tab',text,n,style);
 const select=(name,label,opts,value,extra='')=>`<label>${e(label)}<select name="${name}" ${extra}>${Object.entries(opts).map(([v,t])=>`<option value="${e(String(v))}" ${String(value)===v?'selected':''}>${e(String(t))}</option>`).join('')}</select></label>`;
 const pick=(name,label,options,value,extra='')=>select(name,label,Object.fromEntries(options.map(s=>[s,s])),value,extra);
 const input=(name,label,v='',type='text',extra='')=>`<label>${e(label)}<input name="${name}" type="${type}" value="${e(String(v??''))}" ${type==='number'?'step=".01" min=".01" max="999999.99"':'maxlength="150"'} ${extra}></label>`;
 const area=(name,label,v='',n=150)=>`<label>${e(label)}<textarea name="${name}" maxlength="${n}" rows="2" required>${e(v)}</textarea></label>`;
 const submit=(text,allowed=true)=>`<button type="submit" class="primary" ${allowed?'':'disabled'}>${text}</button>`;
 const form=(name,content,caption,allowed=true)=>`<form data-do="${name}"><fieldset ${allowed?'':'disabled'}>${content}<div class="fq-actions">${submit(caption,allowed)}${allowed?'':'<small>현재 역할 또는 판본은 조회만 가능합니다.</small>'}</div></fieldset></form>`;
 const card=(title,body,meta='')=>`<section class="fq-card"><div class="fq-head"><h2>${title}</h2>${meta}</div>${body}</section>`;
 const grid=(s,n=2)=>`<div class="fq-grid col-${n}">${s}</div>`;
 const table=(heads,rows)=>`<div class="fq-scroll"><table><thead><tr>${heads.map(t=>`<th>${e(t)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 const tag=(text,ok=false)=>`<span class="fq-tag ${ok?'ok':''}">${e(text)}</span>`;
 const msg=s=>`<p class="fq-msg">${s}</p>`;
 const stats=arr=>`<div class="fq-stats">${arr.map(([x,y])=>`<div>${e(x)}<b>${e(String(y))}</b></div>`).join('')}</div>`;
 const plusMonths=(d,n)=>{const v=new Date(d+'T00:00:00Z'),day=v.getUTCDate();v.setUTCDate(1);v.setUTCMonth(v.getUTCMonth()+n);v.setUTCDate(Math.min(day,new Date(Date.UTC(v.getUTCFullYear(),v.getUTCMonth()+1,0)).getUTCDate()));return v.toISOString().slice(0,10)};
 const status=x=>x.result.hold.length?'자료 보류':x.decision?.result||'미검토';
 const taken=x=>['채택','수정 후 채택'].includes(status(x));
 function summary(){
   const list=Object.values(j.items),count=list.filter(taken).length;
   return `<div class="fl-intro"><b>통합 업무 ${e(j.id)}</b>${go(8,'내 업무와 다음 단계 →','primary')}${go(11,'X·Y 독립 평가')}${go(12,'문서·운영 관리')}</div>
   <div class="fq-overview"><div><small>${e(j.period)}　 /　분기 마감 현황</small><h2>${count===3?'세 품목의 검토가 끝났습니다':(3-count)+'개 품목에 판단이 필요합니다'}</h2>
   <p>기준일 ${j.cutoff} · 비교 가능 ${list.filter(x=>!x.result.hold.length).length}건 · 관측 등록 ${list.filter(x=>x.obs?.status==='확정').length}건</p>
   ${go(1,'발행호 대조하기 →','fq-light')}</div><div class="fq-meter" aria-label="채택 진행률"><b>${count}<small> / 3</small></b><div>${list.map(x=>`<i class="${taken(x)?'filled':''}"></i>`).join('')}</div>시연 채택 완료</div></div>
   ${card('품목별 전망 비교',`<p>품목별 가상 지수입니다. 두 발행호의 전망 차이를 실제 가격 변동과 구분하세요.</p>
   ${table(['품목','이전호','최신호','발행호 차이','도구 제안','담당자 채택','상태',''],codes.map(code=>{
      const x=j.items[code],a=x.result,ok=!a.hold.length;
      return [`<b>${dom.products[code]}</b><small>${code.toUpperCase()} · ${x.source.current.year}년</small>`,ok?money(x.source.prior.value):'—',ok?money(x.source.current.value):'—',`<strong class="fq-num">${signed(a.delta)}</strong>`,a.proposal===null?'미실행':money(a.proposal),money(x.decision?.value),tag(status(x),taken(x)),button('product','열기',code)];
   }))}`,tag('실습 전용'))}
   ${grid(card('이번 분기 확인 순서',codes.map(code=>{
     const x=j.items[code],d=x.decision;
     return `<div class="fq-line"><b>${dom.products[code]}</b><div>${e(x.result.hold.join(' · ')||d?.question||x.source.opposition)}<small>${d?e(d.owner+' · '+d.next):'담당자 검토 전'}</small></div>${button('judge','검토',code)}</div>`;
   }).join(''))+card('근거부터 사후평가까지',`<ol><li>두 호의 표·단위·연도와 적용일을 확인합니다.</li><li>도구의 제안과 담당자 의견을 나눠 저장합니다.</li><li>평가 때 같은 조건의 관측값을 입력합니다.</li></ol><div class="fq-actions">${go(4,'선행 실증 20건 보기')}${go(5,'시험 사본 24개')}</div>`))}`;
 }
 function documentForm(id,title,x,allow){
   const f=x.source[id],n=name=>id+'.'+name;
   return `<div class="fq-doc" data-doc="${id}"><h3>${title}</h3>
    ${grid(input(n('edition'),'발행호·판본',f.edition)+select(n('market'),'자료 품목',dom.products,f.market)+input(n('date'),'발행일',f.date,'date','required')+input(n('seen'),'열람 가능일',f.seen,'date','required')+
    input(n('region'),'권역',f.region)+pick(n('term'),'유형',['장기','현물'],f.term)+input(n('unit'),'단위',f.unit)+input(n('year'),'대상 연도',f.year,'text','pattern="20[0-9]{2}" required')+
    input(n('page'),'PDF 쪽',f.page)+input(n('table'),'표 번호',f.table)+pick(n('scenario'),'시나리오 행',['기본','상방','하방'],f.scenario)+input(n('value'),'전망값 · 누락 시 공란',f.value,'number'))}
    <input type="hidden" data-pagefor="${id}" value="${e(f.page)}">
    <input type="hidden" name="${n('hash')}"  value="${e(f.hash)}">
    <details class="fq-pdf"><summary>${f.hash?'기존 파일 지문 확인 · PDF 재선택':'PDF 등록과 해당 쪽 확인'}</summary>
    <p>텍스트형 교육용 표를 최대 12쪽까지 탐색합니다. 가상 PDF만 선택하세요. 원문은 기기에서 열고 지문과 입력한 표 위치·수치만 기록합니다. 쪽 번호를 먼저 입력하세요.</p>
    <input type="file" aria-label="${title} PDF" accept="application/pdf" data-fqfile="${id}" ${allow?'':'disabled'}>
    <div data-fqread="${id}">${f.hash?'저장한 지문 '+e(f.hash.slice(0,14))+'…':''}</div></details></div>`;
 }
 function analysis(x){
   const a=x.result,s=x.source,allow=writer&&!x.obs;
   const ai=x.ai;
   const plain=['prior','current'].every(side=>Object.entries(dom.sample[k].source[side]).every(([f,v])=>s[side][f]===v))&&
     ['previous','last','closing','evidence','opposition','factors'].every(f=>JSON.stringify(s[f])===JSON.stringify(dom.sample[k].source[f]));
   return card('발행호 대조와 전망 초안',a.hold.length?msg('계산 보류 · '+e(a.hold.join(' / '))):`
     ${stats([['이전호',money(s.prior.value)],['최신호',money(s.current.value)],['같은 연도 전망 차이',signed(a.delta)],['별도 기준선',money(a.proposal)]])}
     <b>${e(a.summary)}</b><p>${e(a.basis)} · ${ai?'AI가 계산 방식을 선택했습니다.':'규칙 계산 · AI 독립 제안 미실행'}</p>
     ${ai?msg(e(ai.model+' · '+ai.reason+' / '+ai.risk+' / '+ai.ask)):''}
     <div class="fq-actions">${go(2,'담당자 검토','primary')}${button('ai','AI 해석 요청 · 유료 1회','','',allow&&plain&&j.flow.policy.ai==='내장 예시만 허용'&&!x.decision&&!j.api.some(r=>r.key===k)&&health.reportMode==='api'&&!document.body.classList.contains('guided'))}</div>
     ${go(12,'자료 이용·AI 전송 설정')}<small>${!plain?'사용자 자료는 외부로 보내지 않습니다. ':''}품목당 1회로 제한합니다. 실시간 분석은 기본 가상 자료와 선택한 시나리오만 사용합니다. 가격 제안 방식은 AI가 선택하고 계산은 서버가 수행합니다. 유료 요청은 공개 시장조사로 집계됩니다.</small>`,tag(status(x),taken(x)))+
    card('자료와 가정 변경',`<p>${e(j.cutoff)} 이후에 발행되거나 열람한 자료는 제외합니다. 값을 바꾸면 이 품목의 기존 판단이 이력으로 이동합니다.</p>
     <div class="fq-actions">${button('checked','원문 대조 완료','','primary',allow&&!a.hold.length&&!x.decision)}${go(9,'반대 근거 검토')}${go(8,'업무 흐름 확인')}</div>
     ${k==='cmo'?'<p><a href="assets/bulletins/MAY.pdf" target="_blank" rel="noopener">5월호 PDF</a>　<a href="assets/bulletins/B.pdf" target="_blank" rel="noopener">12월 정정호 PDF</a>　<a href="#report">두 PDF 자동 비교 ↗</a></p>':`<p><a href="assets/bulletins/${k}-prior.pdf" target="_blank" rel="noopener">가상 5월호 PDF</a>　<a href="assets/bulletins/${k}-current.pdf" target="_blank" rel="noopener">가상 12월호 PDF</a> · 자료 아래에서 파일을 선택해 표와 수치 후보를 확인하세요.</p>`}
     ${allow?button('reset-source','내장 예제로 복원'):''}
     ${form('source',grid(documentForm('prior','이전호',x,allow)+documentForm('current','최신호',x,allow))+
     `<h3>분석 조건과 독립 기준선</h3>${grid(input('closing','최근 관측 기준일',s.closing,'date','required')+input('previous','직전의 이전 관측',s.previous,'number','required')+input('last','직전 관측',s.last,'number','required'),3)}
     ${grid(pick('news','시나리오 전제',['없음','상승 압력','하락 압력','상충 회신'],s.news)+select('method','수치 산출 방식',{none:'독립 제안 미실행',carry:'직전값 유지',trend:'최근 두 값의 차이를 한 번 반영'},s.method))}
     <h3>시장 변동 요인</h3>${grid(dom.phases.slice(0,4).map((_,i)=>input('factor'+i,['공급','수요','재고','정책'][i],s.factors[i])).join(''))}
     ${grid(area('opposition','반대 근거와 불확실성',s.opposition,120)+area('evidence','근거 위치·변경 사유',s.evidence,120))}
     ${msg('상승·하락 압력은 재검토할 전제입니다. 수치에 임의의 변동률을 더하지 않습니다. 상충 회신을 선택하면 채택이 보류됩니다.') }`,
     '저장하고 다시 계산',allow)}`);
 }


 function decision(x){
   const d=x.decision||{},a=x.result,s=x.source,hold=!!a.hold.length,allow=review&&!x.obs;
   if(!hold&&!x.decision&&(!j.flow.profile||!j.flow.drafts?.[k]))return card('교차 검토 준비',msg('담당자를 지정하고 원문 대조와 반례 검토 문안을 제출한 뒤 판정할 수 있습니다.')+go(8,'업무함 열기','primary'));
   return card('전망 검토 의견',`<p>기록지 17 · 발행처의 전망과 담당자 채택값을 구분합니다.</p>
   ${hold?msg('자료 보류 · '+e(a.hold.join(' / '))):stats([['발행처 전망',money(s.current.value)],['독립 기준선',money(a.proposal)],['직전 관측',money(s.last)],['담당자 채택',money(d.value)]])}
   <p>${e(a.summary)}</p>${d.decisionLine?msg(e(d.decisionLine)):''}${x.ai?msg(e(x.ai.reason+' / '+x.ai.risk)):''}
   ${form('decide',grid(pick('result','판정',hold?['보류']:['채택','수정 후 채택','보류'],d.result)+pick('use','검토 기준',a.proposal==null?['발행처']:['발행처','도구'],d.use)+input('adopt','수정 후 채택할 값',d.value,'number')+input('priorApproved','직전 승인 전망 · 선택',d.priorApproved,'number'))+
   `<div id="flAsk" class="fq-msg" role="status"></div>`+
   area('wording','검토 문안',d.wording||j.flow.drafts?.[k]?.text||a.summary,240)+
   `<div id="flGround" ${d.result==='수정 후 채택'?'':'hidden'}>${grid(input('included','채택한 자료와 위치',d.included||'')+input('excluded','제외한 자료와 이유',d.excluded||''))}${input('scale','조정 방향과 폭을 정한 이유',d.scale||'')}</div>`+grid(area('reason','채택·수정·보류 사유',d.reason||'')+
   area('assumption','주요 가정',d.assumption||'동일한 장기 지표와 기본 시나리오가 유지된다.')+area('risk','상충 정보와 빠진 요인',d.risk||s.opposition)+
   area('question','추가 질문과 재검토 조건',d.question||'새 정정호 또는 회신이 오면 근거를 다시 확인한다.')+
   input('owner','후속 담당 코드',d.owner||dom.products[k]+' 담당')+input('next','회신 기한',d.next||plusMonths(j.cutoff,1),'date','required')),
   '판정과 근거 기록',allow)}
   ${x.decision?msg('판정 '+e(d.result)+' · '+e(d.actor)+' · 직전 관측 대비 '+e(d.direction)+' · '+e(d.at)):''}
   <div class="fq-actions">${x.decision&&!x.obs?button('restartReview','판정 재검토','','',writer):''}${go(3,'사후평가로 이동')}${go(6,'판단 기준으로 인계')}${go(10,'구매 검토 요청')}${k==='cmo'&&!health.pilot&&taken(x)&&review&&j.flow.handoffs.cmo?.state==='검토 완료'?button('handoff','기존 구매안 연습에 복사'):''}</div>`,tag(status(x),taken(x)))+
   card('판본별 변경 이력',table(['판본','시점','변경','외부','도구','채택','판정'],[...x.log,x].map(v=>[v.rev,e(v.at||'현재'),e(v.action||'현행'),v.result.hold.length?'—':money(v.source.current.value),money(v.result.proposal),money(v.decision?.value),e(status(v))]))+
   x.log.map(v=>`<details><summary>${v.rev}차 · ${e(v.actor)}의 변경 전 근거</summary><p>${e(v.decision?.wording||v.result.summary)}</p><p>${e(v.decision?.reason||v.source.evidence)}</p></details>`).join(''));
 }
 function observe(x){
   const b=x.source.current,d=x.decision,o=x.obs;
   const history=codes.map(code=>{const m=j.items[code],obs=m.obs;return [dom.products[code],e(obs?.status||'미등록'),money(m.decision?.value),money(obs?.actual),money(obs?.errors['담당자']),signed(obs?.gain) ]});
   const head=card('관측값과 전망 오차',`<p>기록지 5 · 미래를 가정한 모의 사후평가입니다. 기준일 뒤의 관측값은 원래 전망에 반영하지 않습니다.</p>${table(['품목','상태','채택','관측','절대오차','수정 개선폭'],history)}
   <p>점검 일정　${[3,6,12].map((n,i)=>[1,2,4][i]+'분기 후 '+plusMonths(j.cutoff,n)).join('　')}</p>`);
   if(!taken(x))return head+card('전망을 먼저 고정하세요',go(2,'검토 의견 기록'));
   if(!o&&j.flow.handoffs[k]?.state!=='검토 완료')return head+card('구매 검토를 먼저 마치세요',msg('관측을 등록하면 전망 문안을 수정할 수 없습니다. 구매 측의 보완 요청을 처리하고 최신 판본의 검토를 마친 뒤 등록하세요.')+go(10,'구매 인계 확인'));
   const score=o?card(e(dom.products[k])+' · 비교 결과',table(['비교 기준','전망값','절대오차','방향 일치'],Object.entries(o.errors).map(([key,error],i)=>[key,money([x.source.last,d.priorApproved,b.value,x.result.proposal,d.value][i]),money(error),error==null?'평가 대기':o.direction[key]?'일치':'불일치']))+
     msg('수정 개선폭 '+(o.gain===null?'평가 대기 · 제안 또는 관측값 없음':signed(o.gain))+' · 도구 오차에서 담당자 오차를 뺀 값입니다. 음수는 악화입니다. 방향은 직전 관측값과 비교합니다.')+`<p>${e(o.source+' · '+o.when)}</p>`):'';
   const locked=!!o&&o.status==='확정';
   const sc=j.periodScores[k];
   const periods=dom.scores[k].periods;
   const byPeriod=periods.length?card('기간별 평균 절대오차',msg('같은 지표와 대상 연도에 대해 확정된 사례만 기준일에서 대상 연도 말까지 남은 개월 수로 묶었습니다.')+
     table(['남은 기간','확정 사례','평균 절대오차'],periods.map(r=>[r.months+'개월',r.n+'건',money(r.mae)]))):'';
   return head+score+byPeriod+card('기준별 수정 효과',`<p>대상 연도 말까지 ${sc.horizon}개월 · 양수는 담당자 수정으로 오차가 감소한 경우입니다.</p>`+
     table(['비교 기준','절대오차 개선폭','결과'],Object.entries(sc.gain).map(([n,v])=>[e(n),money(v),v===null?'미평가':v===0?'동일':v>0?'개선':'악화'])))+card('모의 관측 등록',msg('관측을 기록하면 원래 전망과 채택값이 잠깁니다. 연간 관측은 대상 연도 종료 후의 가상 날짜를 사용하세요. 미확정은 금액과 평가에서 제외합니다.')+
    form('observe',grid(pick('status','관측 상태',['관측 대기','정의 불일치','확정'],o?.status)+input('when','확정일 또는 다음 확인일',o?.when||(Number(b.year)+1)+'-01-15','date','required')+
    input('actual','가상 관측값',o?.actual,'number')+input('observedSource','출처와 위치 · 대기 사유',o?.source||'','text','required'))+
    `<details open><summary>같은 지표인지 확인</summary>${grid(Object.entries(dom.axes).map(([key,label])=>key==='market'?select(key,label,dom.products,b.market):input(key,label,b[key])).join(''),3)}</details>`,'관측 상태 저장과 평가',review&&!locked&&j.flow.handoffs[k]?.state==='검토 완료'));
 }
 function render(){
   if(!root.isConnected)return;
   const c=dom.cases.map(r=>[r.id,r.period+' · '+r.author+' · '+r.id]);
   const editor=`<details id="fqNew"><summary>기준일을 고정해 새 분기 시작</summary>${form('new',input('cutoff','자료 기준일','2026-12-15','date','required')+'<p>12월 2일을 선택하면 이후 발행한 12월 8일 자료는 계산에서 제외됩니다. 기존 판본은 보존됩니다.</p>','새 사례 만들기',writer)}</details>`;
   const title=`<div class="fq-head"><div><small>연료실　/　합성 자료 연습</small><h1>분기 시장분석·가격전망</h1></div><div class="fq-actions">${c.length?select('case','사례 선택',Object.fromEntries(c),j?.id):''}${j?button('export','종합 한글 보고서','','primary'):''}</div></div>`;
   if(!j){root.innerHTML=title+msg('작성자가 분기 사례를 만들면 같은 조 검토자가 확인할 수 있습니다. 개인 실증 자료는 같은 실증 그룹에 보이며 생성 후 30일간 조회됩니다.')+editor;bind();return;}
   if(j.paused){
      root.innerHTML=title+msg('자료 이용이 중지되어 이 사례를 열거나 내보낼 수 없습니다.')+'<div id="fqNotice"></div>'+
      form('policy',pick('access','이용 재개',['합성 전용'])+pick('ai','AI 전송',['차단'])+pick('backup','복구',['미점검'])+pick('regression','재시험',['미점검'])+input('owner','책임자')+input('memo','재개 근거'),'이용 재개',review);
      root.querySelector('[data-fq=export]')?.remove();bind();return;
   }
   const x=j.items[k];
   const lib={j,k,x,persona,dom,go,button,select,input,pick,form,grid,area,card,table,msg,tag,money,stats,plusMonths,e,test,writer,review,taken};
   if(j.exam&&j.exam.state!=='해설 공개'){
      page=11;root.innerHTML=`<h1>${j.id} · ${e(roleName)}</h1><div id="fqNotice" role="status" hidden></div>`+exam(lib);bind();return;
   }
   const body=page>=8?flowView(lib,page):page===0?summary():page===1?analysis(x):page===2?decision(x):page===3?observe(x):experimentViews(lib,page);
   const market=j.flow.market;
   const previous=market?`<details class="fq-card" open><summary>시장분석 인계 · ${e(market.id)} · ${e(dom.products[market.code])} / ${market.month}</summary><p>검토 시점의 고정 사본입니다. 모의 지수와 단위가 달라 수치는 자동 채택하지 않습니다.</p><p>${e(market.note)} · ${e(market.model)}</p>${Object.entries(market.facts).map(([a,b])=>`<p>${e(a)} · ${e(b)}</p>`).join('')}<p>${e(market.judgment.join(' '))}</p>${market.history.map(h=>`<p>${e(h.join(' / '))}</p>`).join('')}</details>`:'';
   root.innerHTML=title+(j.marketStale?msg('구판 사용 중지 · 시장분석에서 새로 작성하고 재인계하세요.'):'' )+(page===0?previous:market?msg('시장분석 업무번호 '+e(market.id)+' · '+e(dom.products[market.code])+' · 검토 당시 사본'):'' )+`<div class="fq-context"><span>${e(j.cutoff)} 기준　·　V${j.revision}　·　${e(roleName)}　·　${j.expires?'실증 그룹 공유 · '+e(j.expires)+' 만료':'세션 보관 · 로그아웃 전 증빙을 저장하세요'}</span>${button('archive','증빙 ZIP 보관')}</div>
   ${page===0&&writer?editor:''}
   <div class="fq-tabs">${names.slice(0,8).map((label,i)=>go(i,label,page===i?'selected':'')).join('')}</div>
   <div class="fl-nav">${names.slice(8).map((label,i)=>go(i+8,label,page===i+8?'selected':'')).join('')}</div>
   <div id="fqNotice" role="status" ${notice?'':'hidden'}>${e(notice)}</div>
   ${[1,2,3,6,8,9,10].includes(page)?`<div class="fq-products">${codes.map(c=>button('switch',dom.products[c]+' · '+status(j.items[c]),c,c===k?'selected':'')).join('')}</div>`:''}
   ${body}`;bind();restoreDraft();ask();
 }
 function ask(){
   const f=$('form[data-do="decide"]');if(!f)return;
   const edited=f.elements.result.value==='수정 후 채택',s=j.items[k];
   $('#flGround').hidden=!edited;const val=Number(f.elements.adopt.value);
   const diff=v=>v==null?'미실행':signed(val-v);
   $('#flAsk').textContent=edited?((val?'발행처 대비 '+diff(s.source.current.value)+' / 도구 대비 '+diff(s.result.proposal)+' · ':'')+
     '어떤 자료를 왜 제외했으며 얼마만큼 조정했습니까? 가정이 바뀌면 다시 볼 조건은 무엇입니까? '+(s.ai?.ask||'')):'채택값과 문안의 숫자가 일치해야 합니다. 수정 후 채택을 선택하면 조정 근거를 기록할 수 있습니다.';
 }
 function bind(){
   root.oninput=ev=>{
      tick();const input=ev.target,form=input.closest('form');if(form)dirty=true;
      if(form&&page!==11){
        const fields=Object.fromEntries(new FormData(form));
        for(const n in fields)if(n.endsWith('.hash')||typeof fields[n]!=='string')delete fields[n];
        try{sessionStorage.setItem(draftKey(),JSON.stringify({op:form.dataset.do,fields}));}catch{}
        ask();
      }
      if(form?.dataset.do==='source'&&ev.target.name.endsWith('.page')&&!pdfReady(form))toast('쪽 번호가 바뀌었습니다. PDF를 다시 선택하세요.');
   };
   root.onsubmit=ev=>{ev.preventDefault();ev.stopPropagation();const el=ev.target;
      const fields=Object.fromEntries(new FormData(el));
      if(el.dataset.do==='source'&&!pdfReady(el)){toast('판독 중이거나 쪽 번호가 다릅니다. PDF를 다시 확인하세요.');return;}
      if(el.dataset.do==='submitExam'){
        fields.rows=[0,1,2,3].map(i=>Object.fromEntries(Object.entries(fields).filter(([key])=>key.startsWith(i+'_')).map(([key,value])=>[key.slice(2),value])));
      }
      if(el.dataset.do==='source'){
        for(const key of ['prior','current']){
          fields[key]={};
          for(const name of Object.keys(fields))if(name.startsWith(key+'.')){
            fields[key][name.split('.')[1]]=fields[name];delete fields[name];
          }
        }
        fields.factors=[0,1,2,3].map(i=>fields['factor'+i]);
      }
      if(el.dataset.do==='measure')for(const k of ['manual','tool','manualCount','toolCount'])fields[k]=[0,1,2,3,4].map(i=>fields[k+i]);
      call(el.dataset.do,fields);
   };
   root.onchange=ev=>{
      tick();const x=ev.target;
      if(x.id==='flowRestore'&&x.files?.length){
        const t=Date.now();
        restoreFlow(x.files[0]).then(v=>{bump('recovery',(Date.now()-t)/1000);call('restore',v)}).catch(()=>toast('증빙 ZIP의 구성과 지문을 확인하세요.'));return;
      }
      if(x.type==='number'){const ref=k+x.name;if(typed.has(ref))bump('repeat');typed.add(ref);bump('input');}
      if(x.tagName==='TEXTAREA')bump('edit');
      if(x.dataset.fqfile){readPDF(x);return;}
      if(x.name==='case'){if(leave())call('load',{},x.value);else x.value=j.id;}
      if(x.name==='testNumber'){test=x.value;render();}
   };
   root.onclick=ev=>{
      tick();const b=ev.target.closest('[data-fq]');if(!b||busy)return;
      ev.preventDefault();ev.stopPropagation();
      const action=b.dataset.fq,v=b.dataset.v;
      if(['export','archive','document'].includes(action)){
        if(dirty){toast('작성 중인 항목을 먼저 저장하세요.');return;}
        return call(action,{type:v});
      }
      if(action==='find'){linkReports($('#flReports'),j.cutoff,button).catch(ex=>toast(ex.message));return;}
      if(action==='reference'){if(dirty)return toast('입력을 먼저 저장하세요.');return call('reference',{ref:v});}
      if(action==='regress')return call('regress');
      if(['checked','restartReview','cancelExam','releaseExam','meter'].includes(action)){
         if(dirty){toast('입력을 먼저 저장하세요.');return;}
         return call(action);
      }
      if(action==='ai'&&dirty){toast('작성 중인 자료를 먼저 저장하세요.');return;}
      if(action==='handoff'&&dirty){toast('변경사항을 먼저 저장하세요.');return;}
      if(!leave())return;
      if(action==='ai'){
        if(document.body.classList.contains('guided'))return;
        if(confirm('내장 가상 지표와 요인만 외부 AI에 전송합니다. 유료 요청 1회에 동의하십니까?'))call('ai');
        return;
      }
      if(action==='handoff'){
        const item=j.items.cmo,d=item.decision;
        if(!review||health.pilot||k!=='cmo'||!taken(item)||j.flow.handoffs.cmo?.state!=='검토 완료')return;
        const ref=j.id+' · 변환 '+d.adoptedRev+'차';
        if(latest()?.forecastRef===ref){location.hash='2';return;}
        if(!confirm('변환시장 채택 문장을 새 시장 근거로 넘깁니다. 기존 구매안은 재검토가 필요합니다. 변경된 판본은 다시 인계하세요.'))return;
        publish(d.wording,d.reason,[ref,'기준일 '+j.cutoff,'담당자 채택 '+money(d.value)+' '+item.source.current.unit,'구매 일정은 따로 검토합니다.'],{forecastRef:ref,forecastId:j.id,forecastRevision:d.adoptedRev});
        save();location.hash='2';return;
      }
      if(action==='next'){k=v;const w=j.workflow[k];page=w.steps[w.next]?.[2]??3;}
      if(action==='persona')persona=v;
      if(action==='notice'){test=v;page=5;}
      if(action==='tab')page=+v;
      if(action==='switch')k=v;
      if(action==='product'||action==='judge'){page=action==='product'?1:2;k=v;}
      if(action==='reset-source'){
        const x=j.items[k];const seed=dom.sample[k].source;
        if(confirm('가상 예제 자료로 새 판본을 만드시겠습니까?'))call('source',seed);
        return;
      }
      notice='';render();root.scrollIntoView({block:'start'});
   };
 }
 function leave(){if(dirty&&!confirm('미저장 입력을 버리고 이동하시겠습니까?'))return false;
    try{sessionStorage.removeItem(draftKey())}catch{}dirty=false;return true;}
 function pdfReady(form){
   const valid=['prior','current'].every(id=>{
      const input=form.querySelector('[data-fqfile="'+id+'"]');
      if(input.dataset.pending)return false;
      return !form.elements[id+'.hash'].value||form.elements[id+'.page'].value===form.querySelector('[data-pagefor="'+id+'"]').value;
   });
   form.querySelector('button[type=submit]').disabled=!valid;
   return valid;
 }
 async function readPDF(fileEl){
   const file=fileEl.files[0];if(!file)return;
   const side=fileEl.dataset.fqfile,box=$(`[data-fqread="${side}"]`),hash=$(`[name="${side}.hash"]`),num=Number($(`[name="${side}.page"]`).value);
   const form=fileEl.closest('form'),save=form.querySelector('button[type=submit]');
   try{
      fileEl.dataset.pending='true';save.disabled=true;fileEl.disabled=true;
      if(file.size>6000000||!file.name.toLowerCase().endsWith('.pdf')||!Number.isInteger(num)||num<1)throw Error('6MB 이내 PDF와 유효한 쪽을 선택하세요.');
      box.textContent='원본 지문과 페이지를 확인하고 있습니다.';
      const fp=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');
      const url=await pdfImage(file,num);
      if(file!==fileEl.files[0])return;
      const verdict=hash.value?hash.value===fp?'기존 지문 일치':'다른 판본 · 저장하면 지문이 교체됩니다.':'지문 확인';
      hash.value=fp;form.querySelector('[data-pagefor="'+side+'"]').value=String(num);
      delete fileEl.dataset.pending;box.textContent=verdict+' · '+num+'쪽 · '+fp.slice(0,12)+'…';
      const image=document.createElement('img');image.alt='선택한 원문 '+num+'쪽';image.src=url;box.append(image);
      const candidates=await scanTables(file);
      if(opened.has(fp))bump('reopen');opened.add(fp);bump('open');
      if(candidates.length&&!candidates.some(c=>c.market===k)){
        fileEl.dataset.pending='mismatch';fileEl.value='';
        box.textContent='품목 불일치 · 다른 시장의 지표가 확인됐습니다. 해당 품목의 PDF를 선택하세요.';return;
      }
      if(candidates.some(c=>c.market===k)){
        fileEl.dataset.pending='select';
        await showCandidates({box,form,file,side,k,candidates,fp,render:pdfImage,dirty:()=>{
          dirty=true;delete fileEl.dataset.pending;pdfReady(form);
        }});
      }else{
        box.insertAdjacentText('afterbegin','표 자동 인식 불가 · 원문을 보고 직접 입력하세요. ');
      }
      dirty=true;
   }catch(err){fileEl.dataset.pending='error';box.textContent='판독 보류 · PDF와 페이지를 확인하세요. 다시 선택하거나 사례를 다시 여세요.';fileEl.value='';}
   finally{fileEl.disabled=false;pdfReady(form);}
 }
 async function call(op,fields={},id=j?.id){
   if(busy)return;
   busy=true;root.setAttribute('aria-busy','true');
   const started=Date.now();
   const binary=['export','archive','document'].includes(op);
   const activity=Object.fromEntries(Object.entries(meter).map(([key,v])=>[key,Math.round(v*1000)/1000]));
   try{
      const data=await request(endpoint('forecast/'+op),{id,meter:activity,revision:j?.revision,role:roleName,product:k,cutoff:fields.cutoff,fields,consent:op==='ai',expectedModel:health.models?.research},binary);
      if(!root.isConnected)return;
      if(binary){
         const name='분기전망_'+j.id+'_V'+j.revision+(op==='document'?'_'+fields.type:'');
         if(op==='archive'){
           const link=document.createElement('a');link.href=URL.createObjectURL(data);link.download=name+'.zip';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),15000);
         }else await previewFile(data,name+(fields.type==='xlsx'?'.xlsx':'.hwpx'));
         return;
      }
      if(op==='previous'){
        $('#flDiff').innerHTML=msg(e(data.cutoff)+' → '+e(j.cutoff)+' · '+data.rows.filter(r=>r.kind!=='유지').length+'개 차이')+
           table(['품목','항목','이전','현재','결과'],data.rows.map(r=>[e(r.name),e(r.field),e(String(r.before??'—')),e(String(r.after??'—')),tag(r.kind,r.kind==='유지')]));
        dirty=false;return;
      }
      if(op==='regress'){
        $('#flRetest').innerHTML=msg('24개 판정 중 '+data.passed+'건 일치 · '+e(data.at));return;
      }
      if(!['load','new'].includes(op)){try{sessionStorage.removeItem(draftKey())}catch{}}
      meter={};if(op!=='load')bump('wait',(Date.now()-started)/1000);
      dom=data;j=data.job;dirty=false;
      try{if(j)sessionStorage.setItem('fq-current-'+health.storageId,j.id);}catch{}
      if(j&&latest()?.forecastId===j.id&&(j.paused||j.items.cmo.decision?.adoptedRev!==latest().forecastRevision||j.flow.handoffs.cmo?.state!=='검토 완료')&&!latest().forecastStale){
        latest().forecastStale=true;save();
      }
      notice=op==='load'?'':op==='ai'?(j.api.at(-1).message||'AI가 작성한 해석을 확인하세요.'):'저장했습니다. '+j.id+' · V'+j.revision;
      if(['new','load','restore'].includes(op)){page=0;if(j?.flow?.market)k=j.flow.market.code;}
      if(op==='checked')page=9;
      if(op==='draft')page=2;
      if(op==='profile')page=8;
      if(op==='send'||op==='receipt')page=10;
      if(op==='restore')notice='자료 3개를 새 사례에 복구했습니다. 원문 대조와 승인을 다시 진행하세요.';
      if(op==='decide'&&j.items[k].decision?.result==='보류')notice='판단 보류 · 근거 확인 전에는 구매 인계를 할 수 없습니다.';
      render();
      if(op!=='load')$('#fqNotice')?.scrollIntoView({block:'center'});
   }catch(ex){
      const box=$('#fqNotice');if(box){box.textContent=ex.message;box.hidden=false;box.scrollIntoView({block:'center'});}
      else {root.textContent=ex.message;toast(ex.message);}
   }finally{lastAction=Date.now();busy=false;root.setAttribute('aria-busy','false');}
 }
 root.textContent='분기 자료를 확인하고 있습니다.';
 let last;try{last=sessionStorage.getItem('fq-current-'+health.storageId);}catch{}
 await call('load',{},last||undefined);
 if(!dom&&last&&root.isConnected)await call('load');
}

