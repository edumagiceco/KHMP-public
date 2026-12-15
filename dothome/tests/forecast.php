<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__.'/../lib/bootstrap.php';
require __DIR__.'/../lib/forecast.php';
function ok($x,$l){echo ($x?'PASS ':'FAIL ').$l.PHP_EOL;if(!$x)exit(2);}
function blocked($f,$l){try{$f();}catch(DemoProblem $e){ok(true,$l.' · '.$e->getMessage());return;}ok(false,$l);}
$day='2026-12-15';
$j=fq_build($day);
ok(count($j['items'])===3,'three');
$s=$j['items']['cmo']['source'];
ok(fq_assess($s,$day,'cmo')['delta']===1.9,'table 31 to 33');
ok(fq_assess($s,'2026-12-02','cmo')['delta']===null,'late data excluded');
foreach(['year'=>'2030','term'=>'현물','market'=>'umo','region'=>'타 권역','scenario'=>'상방','unit'=>'원','value'=>null,'seen'=>'2026-12-20'] as $field=>$value){
 $copy=$s;$copy['current'][$field]=$value;ok(fq_assess($copy,$day,'cmo')['delta']===null,'hold '.$field);
}
$copy=$s;$copy['news']='상충 회신';ok(fq_assess($copy,$day,'cmo')['delta']===null,'conflict');
$copy=$s;$copy['current']['table']='48';$copy['current']['value']=34.10;ok(fq_assess($copy,$day,'cmo')['delta']===2.9,'correction');
ok(fq_assess($s,$day,'cmo')['proposal']===null,'no independent value');
$copy['method']='trend';ok(fq_assess($copy,$day,'cmo')['proposal']===32.2,'independent trend');
$mock=['choices'=>[['finish_reason'=>'stop','message'=>['content'=>json_encode(['method'=>'carry','reason'=>'이전 관측 유지','risk'=>'공급 일정 미확인','ask'=>'다음 자료 확인'])]]]];
ok(fq_read_ai($mock)['method']==='carry','simulated model response');
blocked(fn()=>fq_read_ai(['choices'=>[]]),'AI incomplete');
$test=fq_cases();ok(count($test)===24,'matrix');
foreach($test as $id=>$r)ok($r['calc']['delta']===$r['answer'],'matrix '.$id);
$h=fq_history()['total'];
ok($h===['reports'=>20,'eligible'=>15,'pairs'=>181,'same'=>146,'perfect'=>5,'mean'=>80.3],'history 15/20 146/181 5/15');
$resp=fq_action('load',[],null);$j=$resp['job'];
$payload=['id'=>$j['id'],'revision'=>1,'role'=>'작성자','fields'=>$copy,'product'=>'cmo'];
$resp=fq_action('source',$payload,null);$v=$resp['job'];
blocked(fn()=>fq_action('source',$payload,null),'stale revision');
$payload['revision']=2;
$payload['fields']=['result'=>'수정 후 채택','use'=>'도구','adopt'=>'32.70','priorApproved'=>'31','next'=>'2027-01-15','owner'=>'담당','reason'=>'승인 근거','assumption'=>'시험 전제','risk'=>'상충 확인','question'=>'후속 확인','wording'=>'검토한 문장'];
blocked(fn()=>fq_action('decide',$payload,null),'self review');
$payload['role']='검토자';$v=fq_action('decide',$payload,null)['job'];
$payload['revision']=3;
$payload['fields']=['status'=>'확정','when'=>'2029-11-21','observedSource'=>'가상 연보','actual'=>'33.00']+$copy['current'];
blocked(fn()=>fq_action('observe',$payload,null),'observation too early');
$payload['fields']['when']='2030-01-01';$payload['fields']['unit']='원';
blocked(fn()=>fq_action('observe',$payload,null),'unit mismatch');
$payload['fields']['unit']='지수';
$v=fq_action('observe',$payload,null)['job'];ok($v['items']['cmo']['obs']['gain']===0.5,'gain');
$payload['revision']=4;
blocked(fn()=>fq_action('observe',$payload,null),'frozen');
$bytes=fq_export($v,true);

ok(strlen($bytes)>10000,'archive');
$scores=fq_scores([$v],$v);
ok($scores['cmo']['scored']===1&&$scores['cmo']['hits']===1&&$scores['cmo']['mae']===0.3,'same-unit MAE and direction');
$other=$v;$other['outcomes']['cmo']['axis']['region']='다른 권역';
ok(fq_scores([$v,$other],$v)===$scores,'exclude different region');
$other=$v;$other['outcomes']['cmo']['status']='관측 대기';
$scores=fq_scores([$v,$other],$v);
ok($scores['cmo']['eligible']===2&&$scores['cmo']['scored']===1&&$scores['cmo']['mae']===0.3,'pending not zero');
