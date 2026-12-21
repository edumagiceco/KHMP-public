import {request,endpoint} from './client.js?v=recover1';
import {previewFile} from './preview.js?v=1';
import {reportPdf} from './t1pdf.js?v=actual1';
const num=x=>x.toLocaleString('ko-KR'),price=x=>(x/100).toFixed(2);
const diff=(x,y)=>((x-y)>0?'+':'')+((x/y-1)*100).toFixed(1)+'%';
const src=i=>`<a class="eaLink" target="_blank" rel="noopener noreferrer" href="https://www.eia.gov/uranium/marketing/table${i}.php">EIA 표 ${i} ↗</a>`;
const cards=a=>`<div class="eaCards">${a.map(([label,value,note])=>`<div><small>${label}</small><b>${value}</b><span>${note}</span></div>`).join('')}</div>`;
function chart(rows,col){
 const top=Math.max(...rows.map(r=>r[col]));
 return `<div class="eaBars">${rows.map(r=>`<div><strong>${col===1?num(r[col]):price(r[col])}</strong><i style="height:${Math.round(104*r[col]/top)}px"></i><span>${r[0]}</span></div>`).join('')}</div>`;
}
export function ribbon(page){
 const labels={labpractice:'합성 지표와 모형을 연습하는 화면입니다.',quarterpractice:'합성 자료로 전망 변경을 검토합니다.',research:'공개 조사와 정보지 입력은 이 화면에서 별도로 처리합니다.',report:'정보지 판독·비교 실습입니다.',2:'가상 입찰 문서 대조 실습입니다.',3:'가상 부서 자료 취합 실습입니다.',changes:'가상 정정 영향 실습입니다.',connect:'면담과 인물 정보는 가상 사례입니다.',desk:'실습 업무와 검토 기록입니다.',docs:'실습 문서함입니다.'};
 const common='<b>교육용 체험판</b> 화면의 수치·문서·인물은 실습 자료이며 실제 계약 조건이 아닙니다. 실자료는 입력하지 마세요.';
 if(page==='library')return '';
 return `<div class="eaRibbon">${common}${labels[page]?' <span>'+labels[page]+'</span> <a href="#actual">미국 구매 실적 검토</a> <a href="#marketlab">분기 업무 시작</a>':page==='actual'?' <span>이 화면은 미국 EIA 공개 통계입니다.</span>':''}</div>`;
}
export function library(root){
 root.innerHTML=`<div class="ea"><small>자료실　/　기기에서만 읽기</small><h1>우리 분기 보고서와 정보지 대조</h1><p>사전 공유 보고서의 전망과 1조의 가격 집계를 비교하세요. 수업 자료의 검토 절차에 따라 발행 시점과 지표 정의부터 확인합니다.</p>
 <div class="eaInfo">자료를 사용할 권한이 있는 기기에서만 전용 JSON을 선택하세요. 원본 HWP·PDF를 올리는 곳이 아닙니다. 아래 격리 화면은 선택한 파일을 메모리에서만 읽고 서버·AI로 보내지 않습니다. 외부 화면 공유 시 주의하세요.</div>
 <p><a href="#actual">공개 실적 화면으로 돌아가기</a> · 파일이 없으면 공개 통계부터 확인하세요.</p>
 <iframe title="사내 자료 전용 열람기" sandbox="allow-scripts" referrerpolicy="no-referrer" src="reader-local.php"></iframe></div>`;
}
export async function actual(root){
 const $=q=>root.querySelector(q);
 const api=(op,inData,binary=false)=>request(endpoint('actual/'+op),inData,binary);
 let y=2025,model,done=0,stage=0,busy=false;
 const steps=['시장 근거','인용값 대조','자료 취합','중복 확인','검산·출력'];
 async function load(){
  busy=true;try{model=await api('read',{year:y});done=0;stage=0;draw()}finally{busy=false}
 }
 const choice=(name,a)=>`<div class="eaChoices">${a.map(([v,t])=>`<label><input type="radio" name="${name}" value="${v}">${t}</label>`).join('')}</div>`;
 const table=(titles,rows)=>`<div class="eaTable"><table><thead><tr>${titles.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
 function numbers(){const {annual,details}=model.d;const [year,total,p]=annual.find(r=>r[0]===y),prev=annual.find(r=>r[0]===y-1);
 const parts=details[year],covered=parts.reduce((n,r)=>n+r[0],0);return {total,p,prev,parts,covered,gap:total-covered}}
 function draw(){
  const {total,p,prev,parts,covered,gap}=numbers();
  const rows=model.d.annual.filter(r=>r[0]<=y);
  let task=[
    ['1조 · 발표 시점과 기준 구분','2026년 공표 자료의 2025년 값은 어느 시점 기준일까요?'.replace('2025',String(y)),choice('answer',[['release','조사 결과가 공표된 해'],['delivery','미국 원전 사업자가 인도받은 해'],['procurement','한수원의 실제 계약 체결 연도']])],
    ['2조 · 구매 검토 문안의 중복 입력 방지','본문과 붙임에 공통으로 넣을 ‘미국 전체 구매량’을 원표에서 선택하세요.',choice('answer',[[total,'표 3 · 전체 구매량 '+num(total)+'천 lb'],['reported','표 5 · 가격 보고 물량 '+num(covered)+'천 lb']])],
    ['3조 · 같은 자료를 두 번 더하지 않기','표 5의 세 가격 결정 방식별 물량을 더해 가격 보고 물량을 계산하세요. 전체 구매량은 합계에 추가하지 않습니다.',`<p>${parts.map(r=>num(r[0])).join(' + ')} = ?</p><input aria-label="가격 보고 물량" name="answer" inputmode="numeric" placeholder="천 lb 단위로 입력">`],
    ['4조 협업 · 같은 항목은 한 번만 반영','표 3과 표 5에 전체 구매량이 각각 표시돼 있습니다. 취합표에 남길 값은 무엇일까요?',choice('answer',[[total,'인도 연도와 정의가 같으므로 '+num(total)+'천 lb만 유효'],['sum','출처가 다르므로 두 표 합산']])],
    ['5조 협업 · 기존 계산과 교차 검산','총량에서 가격 보고 물량을 뺀 차이를 입력하세요. 차이의 원인은 원표 이상으로 단정할 수 없습니다.',`<p>${num(total)} − ${num(covered)} = ?</p><input aria-label="범위 차이" name="answer" inputmode="numeric" placeholder="천 lb 단위로 입력">`]
  ][stage];
  root.innerHTML=`<div class="ea">
  <div class="eaHead"><div><small>시장정보　/　미국 EIA 공개 통계　·　1조 자료 대조</small><h1>미국 원전 사업자 구매 실적</h1></div>
  <label>인도 연도<select id="eaYear">${[2025,2024].map(a=>`<option ${a===y?'selected':''}>${a}</option>`).join('')}</select></label></div>
  <p>${model.scope} · 한수원 구매 실적과 구분해서 보세요.</p>
  ${cards([['전체 구매량 · 천 lb',num(total),diff(total,prev[1])+' 전년 대비'],['가중평균가 · 달러/lb',price(p),diff(p,prev[2])+' 전년 대비'],['가격 보고 물량 · 천 lb',num(covered),'표 5 · 세 방식의 합계'],['범위 차이 · 천 lb',num(gap),gap?'원인 별도 확인':'표시 단위 일치']])}
  <div class="eaDual"><section><h2>인도 기준 구매량 <small>천 lb</small></h2>${chart(rows,1)}</section><section><h2>가중평균 구매가 <small>명목 달러/lb</small></h2>${chart(rows,2)}</section></div>
  <p>2021~${y}년 · ${rows.length}개 연도 비교 · ${src(3)}　1조의 연도별 구매량과 원표 합계 ${rows.length}건 대조 완료. 평균가는 원표에서 보완했습니다.</p>
  <section><h2>원산지별 합계를 더하면 왜 1천 lb가 남을까요?</h2>
  ${table(['인도 연도','미국산','외국산','공표 총량','합계 − 공표'],rows.map(([yr,q],i)=>{const [us,other]=model.d.origin[i];return [yr,num(us),num(other),num(q),us+other-q]}))}
  <p>단위 · 천 lb U₃O₈ 환산. 2021년 구성 합계는 46,737이고 공표값은 46,736입니다. 표 3은 항목별 독립 반올림으로 합계가 다를 수 있다고 설명합니다. 구성 합계로 공표값을 덮어쓰지 않습니다.</p></section>
  <section><h2>가격을 보고한 물량은 어떻게 구성됐나?</h2>
  ${table(['가격 결정 방식','구매량 (천 lb)','가중평균가 (달러/lb)'],parts.map(([q,v],i)=>[['계약 지정 방식','현물 시장 연동','기타 방식'][i],num(q),price(v)]).concat([['가격 보고 물량',num(covered),'—'],['전체 구매량',num(total),price(p)]]))}
  <p>${src(5)}　가격 결정 방식과 계약 기간은 별도 개념입니다. 원표 반올림으로 일부 합계가 다를 수 있습니다.</p>
  <div class="eaInfo">${model.reason}</div></section>
  <div id="eaFlow"><h2>연료실 업무 대조　<small>${done} / 5 확인</small></h2><p>교육·멘토링에서 나온 검토 방법을 공개 통계에 적용한 연습입니다. 실제 입찰·운영 기록은 포함하지 않습니다.</p>
  <div class="eaSteps">${steps.map((x,i)=>`<button data-step="${i}" ${i>done?'disabled':''} class="${i===stage?'chosen':''}">${i<done?'✓':i+1} ${x}</button>`).join('')}</div>
  <section><h2>${task[0]}</h2><p>${task[1]}</p><form id="eaTest">${task[2]}<button class="eaPrimary">확인하고 계속</button></form>
  <p id="eaMsg" role="status"></p></section></div>
  <section id="eaOut"><small>${model.key} · ${done===5?'대조 완료':'검토 전'}</small><h2>부서 보고용 문안</h2>
  <p>${model.result}</p><p>${model.memo}</p>
  <b>확인할 사항</b><p>가중평균가를 현물 시세로 인용하지 않고, 가격 보고 물량과 전체 물량의 범위를 함께 표기합니다.</p>
  ${done===5?['hwpx','xlsx','print'].map((k,i)=>`<button class="eaPrimary" data-save="${k}">${['한글 검토본','Excel 대조표','PDF 보고서'][i]}</button>`).join(' '):'<p>다섯 항목을 확인하면 한글·Excel·PDF를 저장할 수 있습니다.</p>'}
  <p id="eaSaveMsg" role="status"></p></section>
  <p>자료 출처 · <a target="_blank" rel="noopener noreferrer" href="https://www.eia.gov/uranium/marketing/">EIA Uranium Marketing Annual Report 2025</a> · 2026.08.13 재공표본</p>
  <div class="eaEntry"><a href="#marketlab">시장자료에 이어서 검토</a><a href="#research">공개 뉴스 조사</a><a href="#labpractice">합성 자료로 모형 실습</a></div></div>`;
  $('#eaYear').onchange=ev=>{y=Number(ev.target.value);root.innerHTML='연도 변경 중…';load().catch(()=>root.textContent='자료를 다시 열어주세요.')};
  $('#eaTest').onsubmit=async ev=>{
    ev.preventDefault();const ans=String(new FormData(ev.target).get('answer')||'').trim().replaceAll(',','');
    if(ans!==String(['delivery',total,covered,total,gap][stage])){$('#eaMsg').textContent=['발행일과 인도 연도를 구분하세요.','가격 보고 여부와 관계없는 총량을 선택하세요.','세 항목만 합산하세요.','두 표의 전체 물량은 같은 값입니다.','천 lb 단위를 유지해 두 수치를 빼세요.'][stage];return}
    if(busy)return;busy=true;$('#eaYear').disabled=true;$('#eaMsg').textContent='원표와 대조 중입니다…';
    try{
      const checked=await api('check',{year:y,ticket:model.ticket,step:stage,answer:ans});
      done=checked.progress;stage=Math.min(done,4);draw();
      $(done===5?'#eaOut':'#eaFlow').scrollIntoView({block:'start'});
    }catch(err){$('#eaMsg').textContent=err.message}
    finally{busy=false;$('#eaYear').disabled=false}
  };
 }
 root.onclick=async ev=>{
  const b=ev.target.closest('button');if(!b||busy)return;
  if(b.dataset.step!==undefined){stage=+b.dataset.step;draw();return}
  const op=b.dataset.save;if(!op||done!==5)return;
  const {total,covered,gap}=numbers();busy=true;$('#eaYear').disabled=true;
  try{
   const res=await api(op,{year:y,ticket:model.ticket,key:model.key,verified:true,basis:'delivery',transfer:total,aggregate:covered,gap},op!=='print');
   if(op==='print'){
    const blob=await reportPdf(res.lines,true),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=model.key+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
   }else await previewFile(res,model.key+'.'+op);
  }catch(err){$('#eaSaveMsg').textContent=err.message}
  finally{busy=false;$('#eaYear').disabled=false}
 };
 await load();
}
