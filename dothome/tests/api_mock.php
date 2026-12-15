<?php
// Only run against an isolated test database with throwaway settings. No real API calls.
declare(strict_types=1);
if (PHP_SAPI!=='cli'||getenv('AI4PM_TEST')!=='yes') exit(1);
$_SERVER['DOCUMENT_ROOT']='/var/www/html';
require __DIR__.'/../lib/bootstrap.php';
require __DIR__.'/../lib/workflow.php';
require __DIR__.'/../lib/analysis.php';
function test_ok(bool $ok,string $hint): void {
    if (!$ok) throw new LogicException('Failure: '.$hint);
}
test_ok(cfg()['mode']==='api' && cfg()['openai_key']==='offline-dummy-api-key','test environment only');
$_SESSION['owner']=bin2hex(random_bytes(32));
$a=bulletin_pdf('MAY');$b=bulletin_pdf('B');
$docs=[bulletin_extract($a,'X'),bulletin_extract($b,'Y')];
$r=['docs'=>$docs,'model'=>cfg()['model'],'id'=>bin2hex(random_bytes(12)),'mode'=>'api','calls'=>0,'state'=>'running','_started'=>microtime(true)];
create_run($r,$a,$b);
$choices=market_facts($docs)['ids']+['status'=>'normal'];
$texts=['summary'=>'정비 연장이 철회돼 출하 지연 우려가 줄었다.','supply'=>'공급자가 정상 출하를 확인했다.',
    'demand'=>'연간 수요는 변하지 않았다.','selection'=>'현물을 제외하고 장기 전망끼리 대조했다.',
    'limits'=>'단기 재고는 충분하나 이후 재고는 불분명하다.','question'=>'다음 납기 이후의 물량은 어떻게 확보합니까?'];
$queue=[['wrong'=>'처음에는 잘못된 응답'],$choices,$texts];
$fake=function($payload)use(&$queue){
    test_ok($payload['response_format']['json_schema']['strict']===true,'JSON schema');
    test_ok(!str_contains(encode_data($payload),'offline-dummy-api-key'),'secret excluded');
    test_ok(str_contains(encode_data($payload),'Correction Notice'),'notice not omitted');
    return ['choices'=>[['finish_reason'=>'stop','message'=>['content'=>encode_data(array_shift($queue))]]]];
};
foreach (['응답 보완','보고서 작성','검토 대기'] as $phase) {
    advance_model($r,$fake);
    save_run($r);
    $r=run_snapshot($r['id']);
    test_ok($r['stage']===$phase,'stage');
}
test_ok($r['calls']===3 && $r['report']['comparison']['delta']==='+1.90','revision and delta');
test_ok(!isset(public_run($r)['_analysis']),'private data hidden');
try{reserve_usage('all',3);throw new Exception('budget exceeded');}
catch(DemoProblem $e){test_ok($e->getCode()===429,'quota');}
try{validate_answer(['choices'=>[['finish_reason'=>'length']]],[]);throw new Exception('incomplete accepted');}
catch(DemoProblem $e){}
try{change_report($r,['revision'=>$r['report']['revision'],'role'=>'작성자','reason'=>'검토','version'=>'M01'],true);throw new Exception('writer approved');}
catch(DemoProblem $e){test_ok($e->getCode()===403,'approval');}
$approved=['revision'=>$r['report']['revision'],'role'=>'검토자','reason'=>'원문 확인','version'=>'M01'];
change_report($r,$approved,true);
save_run($r);
$original=$r['id']; $fields=array_column($r['report']['sections'],'text');
$fields[0]='지수 변동은 77.6이다.';
try{change_report($r,['revision'=>$r['report']['revision'],'role'=>'작성자','reason'=>'임의 수치','texts'=>$fields],false);throw new Exception('number accepted');}
catch(DemoProblem){}
$fields[0]='일정이 정상화돼 출하 지연 우려가 줄었다.';
change_report($r,['revision'=>$r['report']['revision'],'role'=>'작성자','reason'=>'표현 수정','texts'=>$fields],false);
save_run($r);
test_ok($original!==$r['id'] && run_snapshot($original)['state']==='approved' && $r['state']==='ready','preserve snapshot');
$owner=$_SESSION['owner'];
$_SESSION['owner']=bin2hex(random_bytes(32));
try{run_snapshot($original);throw new Exception('cross-session');}catch(DemoProblem){}
$_SESSION['owner']=$owner;
clean_session_data();
echo "PASS · 모의 API 입력·보완·두 단계 처리, 일일 상한, 불완전 응답 보류, 작성자 차단, 임의 수치 거부, 승인본 보존 및 세션 격리 · 실제 외부 호출 0회\n";
