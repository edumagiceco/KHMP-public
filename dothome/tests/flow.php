<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
chdir(dirname(__DIR__,2));
require 'dothome/lib/bootstrap.php';
require 'dothome/lib/forecast.php';
error_reporting(E_ALL);
set_error_handler(function($n,$t){throw new Exception($t);});
$_SESSION=[];
function ok($x,$m){echo ($x?'PASS ':'FAIL ').$m.PHP_EOL;if(!$x)exit(1);}
function block($fn,$what){try{$fn();}catch(DemoProblem $e){ok(true,$what.' / '.$e->getMessage());return;}ok(false,$what);}
$base=fq_action('load',[],null);$j=$base['job'];
function act($op,$d=[],$role='통합 시연',$p='cmo'){
 global $j;
 $x=fq_action($op,['role'=>$role,'id'=>$j['id'],'revision'=>$j['revision'],'product'=>$p,'fields'=>$d],null);
 if(isset($x['job']))$j=$x['job'];
 return $x;
}
function ans($id){
 $c=fq_cases()[$id];
 $i=$c['answer']!==null?0:($c['b']['value']===null?1:($c['b']['term']!==$c['a']['term']?2:3));
 return ['judgment'=>$i?'보류':'비교','basis'=>['동일 장기 지표','값 누락','유형 불일치','단위 불일치'][$i],
  'reason'=>['장기 지표가 일치한다','값 누락으로 보류','현물과 장기 유형이 다르다','단위가 다름'][$i],
  'diff'=>$i?'':(string)$c['answer'],'refA'=>$c['a']['table'],'refB'=>$c['b']['table'],'unit'=>$c['b']['unit'],'year'=>'2029'];
}
foreach(fq_cases() as $id=>$case){
 $a=ans($id);ok(flow_grade($case,$a,'test')['pass'],$id);
}
$a=ans('CMO-1A');$a['reason']='현물 가격을 비교했다';
ok(!flow_grade(fq_cases()['CMO-1A'],$a,'test')['pass'],'wrong reason rejected');
$a=ans('CMO-2B');$a['diff']='900';$a['reason']='수요 증가';ok(!flow_grade(fq_cases()['CMO-2B'],$a,'test')['pass'],'wrong hold');
$x=['result'=>'수정 후 채택','use'=>'도구','adopt'=>'32.70','next'=>'2027-02-12','owner'=>'시장담당','reason'=>'공급 근거의 기간 차이를 반영하여 조정함','assumption'=>'동일 기준','risk'=>'불확실성 확인','question'=>'추가 확인','wording'=>'발행처 지수 33.10을 그대로 채택했다.','scale'=>'일부 하향 조정','included'=>'최신호 장기 표','excluded'=>'현물 지표 제외'];
block(fn()=>act('decide',$x),'no draft');
act('profile',['시장 담당'=>'A1','교차 검토'=>'A2','구매 검토'=>'A3','책임자'=>'A4','deadline'=>'2026-12-23']);
act('checked');act('challenge',['finding'=>'변경 사유가 불명확함','ask'=>'배정 조건을 문의함']);act('draft',['text'=>'전망 변화와 납품 일정을 확인합니다.']);
block(fn()=>act('decide',$x),'no tool selected');
$x['use']='발행처';block(fn()=>act('decide',$x),'inconsistent wording');
$x['wording']='검토 결과 32.70을 채택한다.';$bad=$x;$bad['reason']='검토 완료';block(fn()=>act('decide',$bad),'weak reason');
$y=act('startExam',['form'=>'X','order'=>'기존 먼저']);
ok(!$y['tests']&&!isset($j['exam']['responses'],$j['exam']['paper'][0]['kind']),'hidden answers');
block(fn()=>act('check',[]),'during exam');
$sub=['help'=>'도움 없음','rows'=>array_map('ans',FLOW_PAPERS['X'])];
block(fn()=>act('new',['cutoff'=>'2026-12-10']),'no exam bypass');
act('submitExam',$sub);ok(!isset($j['exam']['responses']),'sealed');
block(fn()=>act('submitExam',$sub),'duplicate');
block(fn()=>act('releaseExam',[],'작성자'),'no self release');
act('releaseExam');ok(array_sum(array_column($j['exam']['responses'],'score'))===400,'independent X');
act('startExam');ok($j['exam']['form']==='Y'&&$j['exam']['order']==='도구 먼저','cross assignment');
act('submitExam',['help'=>'도움 받음','rows'=>array_map('ans',FLOW_PAPERS['Y'])]);act('releaseExam');
ok(!$j['exam']['independent']&&$j['papers'][0]['independent'],'assisted retest excluded');
act('decide',$x);
ok($j['workflow']['cmo']['next']===5,'first 5 steps');
try{act('observe',[]);ok(false,'premature observation');}catch(DemoProblem $e){ok(str_contains($e->getMessage(),'구매 검토 완료 후'),'prevent locking before buyer review');}
$trial=$j;$trial['items']['cmo']['obs']=['status'=>'확정','errors'=>['담당자'=>0.6],'direction'=>['담당자'=>true]];
$trial['outcomes']=fq_outcomes($trial);
$trial2=$trial;$trial2['outcomes']['cmo']['error']=0.2;
$older=$trial;$older['cutoff']='2026-09-30';
$periods=fq_scores([$older,$trial,$trial2],$trial)['cmo']['periods'];
ok(array_column($periods,'months')===[36,39]&&array_column($periods,'mae')===[0.4,0.6],'period MAE grouped with exact denominators');
act('send',['due'=>'2026-12-21','memo'=>'교차 검토 결과 확인']);
block(fn()=>act('receipt',['result'=>'검토 완료','memo'=>'확인 완료']),'no skipping receipt');
act('receipt',['result'=>'수신','memo'=>'수신 확인']);act('receipt',['result'=>'보완 요청','memo'=>'근거 보완 요청']);
block(fn()=>act('send',['due'=>'2026-12-21','memo'=>'다시 보냄']),'unchanged resend');
act('decide',array_replace($x,['reason'=>'보완해서 다시 확인한 신규 검토 사유']));act('send',['due'=>'2026-12-21','memo'=>'자료 보완 완료']);act('receipt',['result'=>'수신','memo'=>'수신 확인']);act('receipt',['result'=>'검토 완료','memo'=>'최종 검토 결과']);
ok($j['budget']['completed']===1,'receipt and review');
act('costPlan',['author'=>30,'review'=>15,'rework'=>10,'recovery'=>5,'rate'=>20000,'reviewRate'=>30000,'fixed'=>1000,'fx'=>1400]);
ok($j['budget']['perCase']==26000,'case cost');
foreach(['purchase','summary','review','training','xlsx'] as $t)ok(strlen(flow_documents($j,$t))>1000,'file '.$t);
$s=$j['items']['cmo']['source'];$s['news']='상충 회신';act('source',$s);
ok($j['flow']['handoffs']['cmo']['state']==='사용 중지'&&!$j['budget']['completed'],'stale blocked');
$orig=$j;$restored=act('restore',$orig)['job'];ok(!$restored['items']['cmo']['decision']&&$restored['flow']['policy']['ai']==='차단'&&$orig['id']!==$restored['id'],'restore safe');
ok(flow_baselines()['balanced']===76.2,'balanced recall');

foreach(['CMO-1A'=>'2028년 단기·장기 비교','CMO-2A'=>'값 누락이 아니다','CMO-3A'=>'현물이 아닌 장기','CMO-3B'=>'단위 불일치가 없다'] as $k=>$why){
 $d=ans($k);$d['reason']=$why;ok(!flow_grade(fq_cases()[$k],$d,'test')['pass'],'reject misleading reason '.$why);
}
foreach(['도구 제안값을 그대로 채택한다.','발행처와 같은 31.50.','전망값은 채택하지 않고 보류한다.','하락하는 도구 전망을 채택한다.'] as $word){
 $d=array_replace($x,['result'=>'채택','use'=>'발행처','wording'=>$word]);$i=fq_build('2026-12-15')['items']['cmo'];
 block(fn()=>flow_check_decision($i,$d,fq_decision($i,$d,'2026-12-15','test')),'misleading decision');
}
foreach(['CMO-2A'=>'단위가 누락됐습니다','CMO-1A'=>'장기 지표가 동일하다. 표 999와 표 998을 비교했다.','CMO-1B'=>'장기 비교 999쪽','CMO-4B'=>'최신호 표 31 장기 비교'] as $k=>$text){
 $r=ans($k);$r['reason']=$text;ok(!flow_grade(fq_cases()[$k],$r,'test')['pass'],'wrong citation or omission '.$k);
}
$r=ans('CMO-3B');$r['reason']='단위가 맞지 않음';ok(flow_grade(fq_cases()['CMO-3B'],$r,'test')['pass'],'idiomatic unit mismatch');
$policy=['access'=>'이용 중지','ai'=>'차단','regression'=>'미점검','backup'=>'미점검','owner'=>'책임자','memo'=>'사용 제한 회귀시험'];
$masked=act('policy',$policy);
ok($masked['job']['paused']&&!isset($masked['job']['items']),'masked suspended job');
block(fn()=>act('previous',['other'=>$orig['id']]),'blocked comparison');

