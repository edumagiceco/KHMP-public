<?php
declare(strict_types=1);
require_once __DIR__.'/lib/bootstrap.php';
headers_demo();
demo_session();
if (!authenticated() || (!secure_request() && !loopback_request())) {
    http_response_code(401);
    exit;
}
session_write_close();
header('Content-Type: text/html; charset=utf-8');
header('X-Frame-Options: SAMEORIGIN');
header("Content-Security-Policy: sandbox allow-scripts allow-downloads allow-modals; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'");
$html=gzdecode(file_get_contents(__DIR__.'/lib/team3.gz'));
$samples=gzdecode(file_get_contents(__DIR__.'/lib/team3samples.gz'));
// Chrome may defer idle canvas callbacks for a sandboxed subframe during a large export.
$html=str_replace("c.toBlob(b => b ? b.arrayBuffer().then(a => ok(new Uint8Array(a))) : bad(new Error('PNG 변환 실패')), 'image/png');",
    "try { ok(Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch=>ch.charCodeAt(0))); } catch(err) { bad(err); }",$html);
$replies=gzdecode(file_get_contents(__DIR__.'/lib/t3replies.gz'));
$extras=<<<'HTML'
<style>
body>header{display:none}main{padding:8px!important}
#sampleBar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}
#sampleBar select{max-width:min(75vw,300px)}
#sampleBar button{background:#09635b;color:white}
#original summary{cursor:pointer;padding:7px;color:#475569}
@media(max-width:760px){.top-tabs,.sub-tabs{overflow:auto;flex-wrap:nowrap!important}.top-tabs button,.sub-tabs button{flex:none}.panel,.tabbody{overflow:auto}body{min-width:0!important}}
</style>
<div id="sampleBar" class="no-print"><button id="batch">회신 12건 다시 취합</button><button id="revision1">1차 정정본 대조</button><button id="revision2">2차 정정본 대조</button><button id="rebuild">전망 다시 계산</button>
<select id="sample" aria-label="제출된 합성 양식"></select><button id="useSample">선택 자료 적용</button><button id="getSample">양식 내려받기</button></div>
<div class="no-print" style="margin:6px 0;color:#40546a">회신 12건은 내장 전망과 별도의 취합 실습입니다. 누락·불일치 경고는 <button id="seeIssues">검증 결과 보기</button>에서 확인하세요.</div>
<details id="original" class="no-print"><summary>파일로 다시 실습하기 · 합성 파일만 사용하세요</summary>
HTML;
$bridge=<<<'HTML'
<script>
const samples=__SAMPLES__,replies=__REPLIES__;
let edition="내장 예시";
const sampleFile=name=>new File([Uint8Array.from(atob(samples[name]),c=>c.charCodeAt(0))],name);
for(const name of Object.keys(samples)) $('sample').add(new Option(name.endsWith('_양식.xlsx')?'[작성용] '+name:name,name));
$('sample').onchange=()=>{
 const blank=$('sample').value.endsWith('_양식.xlsx');
 $('useSample').disabled=blank;
 $('useSample').textContent=blank?'작성 후 파일로 실습':'선택 자료 적용';
};
$('getSample').onclick=()=>downloadBlob(sampleFile($('sample').value),$('sample').value);
$('seeIssues').onclick=()=>{curTab='issues';render()};
$('useSample').onclick=async()=>{
  const oldResult=result;
  const file=sampleFile($('sample').value);
  $('useSample').disabled=true;
  try{
    if(file.name.includes('발생량 작성양식')){
      pickedFiles=[];setFiles([file]);await run();if(oldResult!==result)edition='개별 실습';curTab='status';render();
    }else if(file.name.includes('주기계획')){
      curTab='fcst';render();dropTo('fcFile',[file]);
    }else if(file.name.includes('취합결과')){
      await loadResult(file);if(oldResult!==result)edition='개별 실습';curTab='main';render();
    }else{
      await drop.ondrop({preventDefault(){},dataTransfer:{files:[file]}});
    }
  }catch(e){$('log').textContent='양식을 적용하지 못했습니다. 내장 사례를 복원해 주세요.'}
  finally{$('useSample').disabled=false}
};
$('demoBtn').onclick=async()=>{
  const old=result;
  $('batch').disabled=true;
  try{await loadDemo();if(old!==result)edition='내장 예시';pickedFiles=[];setFiles([])}
  finally{$('batch').disabled=false;queue3()}
};
async function collectEdition(n){
  signal({reading:true});
  const controls=['batch','revision1','revision2','rebuild'];
  controls.forEach(k=>$(k).disabled=true);
  try{
    const list=Object.keys(samples).filter(k=>k.includes('발생량 작성양식')).map(k=>{
      if(!replies[k]||!n||(n===1&&!k.endsWith('_마루1발전소.xlsx')))return sampleFile(k);
      return new File([Uint8Array.from(atob(replies[k]),c=>c.charCodeAt(0))],k);
    });
    pickedFiles=[];setFiles(list);await run();
    if($('log').textContent.startsWith('취합을 마쳤습니다')){
      edition=['원본 회신','1차 합성 정정','2차 합성 정정'][n];
      $('log').textContent+=' · '+edition;curTab='status';render();
    }
  }finally{controls.forEach(k=>$(k).disabled=false);publish();signal({reading:false})}
}
['batch','revision1','revision2'].forEach((id,i)=>$(id).onclick=()=>collectEdition(i));
$('rebuild').onclick=()=>{
  try{recalcAll();curTab='fcst';render();$('log').textContent='현재 실습 자료로 원본 전망 계산을 갱신했습니다.'}
  catch(err){fc.out=null;tp.out=null;$('log').textContent='재계산 오류 · 주기계획과 원자료를 확인하세요.'}
  queue3()
};
// Only the supplied synthetic case can cross the frame boundary.
let privateRun=false, snapshot='', timer3, restoring=false;
const signal=(obj)=>parent.postMessage({type:'t3-case',...obj},'*');
const version3='r61.20261220';
let computed=null, packed='', previousOutput=null, generation=0;
for(const type of ['keydown','pointerdown','wheel'])document.addEventListener(type,ev=>{
  if(ev.isTrusted)signal({activity:true})
},{passive:true,capture:true});
function toJSON3(k,v){
 const o=this[k];
 if(o instanceof Date)return {t3date:o.toISOString()};
 if(o instanceof Map)return {t3map:[...o]};
 if(o instanceof Set)return {t3set:[...o]};
 return v;
}
const unpackValue=(k,v)=>v?.t3date?new Date(v.t3date):v?.t3map?new Map(v.t3map):v?.t3set?new Set(v.t3set):v;
const inputs=()=>({source:'r61',engine:version3,edition,result,settings,fc:{...fc,out:null},tp:{...tp,out:null},rq});
const basis=()=>JSON.stringify(inputs(),toJSON3);
const serialize=()=>JSON.stringify({...inputs(),calculated:!!fc.out,transferred:!!tp.out,
  archive:computed===basis()?packed:''},toJSON3);
async function pack3(o){
 const str=JSON.stringify(o,toJSON3);
 const bytes=new Uint8Array(await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
 let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(binary);
}
async function publish(){
 if(!result||privateRun||restoring||$('batch').disabled)return;
 const seq=++generation;
 if(tp.out&&fc.out&&previousOutput!==tp.out){
   const current=basis();
   try{
     const blob=await pack3({inputs:inputs(),forecast:fc.out,plan:tp.out});
     if(seq!==generation||privateRun||restoring)return;
     computed=current;previousOutput=tp.out;packed=blob;
   }catch{computed=null;packed=''}
 }else if(!tp.out||!fc.out){previousOutput=null;computed=null;packed=''}
 const raw=serialize();
 if(raw!==snapshot){snapshot=raw;signal({raw,tab:curTab})}
}
function queue3(){clearTimeout(timer3);timer3=setTimeout(publish,180)}
for(const kind of ['click','input','change','drop','paste'])document.addEventListener(kind,e=>{
 if(e.isTrusted&&(kind==='drop'||kind==='paste'||e.target.type==='file'&&kind==='change')){
   privateRun=true;signal({privateRun:true});return;
 }
 queue3();
},true);
new MutationObserver(queue3).observe($('tabs'),{childList:true});
window.addEventListener('message',async e=>{
 if(e.source!==parent||e.data?.type!=='t3-load')return;
 if(e.data.batch){await collectEdition(0);return}
 if(e.data.tab&&TABS.some(([k])=>k===e.data.tab)){curTab=e.data.tab;render();window.scrollTo(0,0);return}
 if(!e.data.raw||privateRun)return;
 try{
  restoring=true;
  ++generation;
  const d=JSON.parse(e.data.raw,unpackValue);
  edition=d.edition||'기존 자료';settings=d.settings;result=d.result;fc=d.fc;tp=d.tp;rq=d.rq;
  pickedFiles=[];setFiles([]);fixMode=false;fixFocus='';
  previousOutput=null;computed=null;packed='';
  if(d.archive){
   const data=Uint8Array.from(atob(d.archive),c=>c.charCodeAt(0));
   const text=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
   const saved=JSON.parse(text,unpackValue);
   fc.out=saved.forecast;tp.out=saved.plan;previousOutput=tp.out;computed=basis();packed=d.archive;
  }
  curTab='dash';render();snapshot=serialize();
  $('log').textContent='저장된 합성 판본을 열었습니다. 원본 회신 파일은 보관하지 않습니다.';
  signal({restored:true});
 }catch(err){signal({failed:true})}finally{restoring=false}
});
publish();
</script>
HTML;
$bridge=str_replace('__REPLIES__',$replies,$bridge);
echo str_replace(['<div class="drop" id="drop">','<span style="flex:1"></span>'."\n".'      <button id="xlsxBtn"','</body>'],
    [$extras.'<div class="drop" id="drop">','</div></details><div class="row" style="margin-top:8px"><button id="xlsxBtn"',str_replace('__SAMPLES__',str_replace('<','\\u003c',$samples),$bridge).'</body>'],$html);
