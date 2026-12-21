<?php
declare(strict_types=1);
require_once __DIR__.'/routing.php';
// One row per reserved server request. No prompts, output text, session IDs,
// personal identifiers, PDF hashes or provider credentials are retained.
const COST_TASKS = [
    'research'=>'공개 시장조사', 'pdf'=>'정보지 비교', 'brief'=>'면담 브리핑',
    'parse'=>'면담 메모 정리', 'ask'=>'업무비서 질의', 'team3'=>'3조 후행주기 행정문서'
];
const COST_RATES = [
    // Nanodollars per token: ordinary input, read, write 30m, write 12h, output.
    'gpt-6.1-terra'=>[1000,50,1250,2500,5000],
    'gpt-6-luna'=>[100,10,125,250,500]
];
function cost_schema():void {
    static $ready=false;
    if($ready)return;
    try {query_db('SELECT request_id FROM ai4pm_cost_calls LIMIT 0');}
    catch(PDOException $ex){
        if($ex->getCode()!=='42S02')throw $ex;
        db()->exec("CREATE TABLE IF NOT EXISTS ai4pm_cost_calls (
            request_id CHAR(32) PRIMARY KEY,
            created DATETIME NOT NULL, task VARCHAR(16) NOT NULL,
            run_code VARCHAR(40) NOT NULL, step_name VARCHAR(40) NOT NULL,
            model_name VARCHAR(90) NOT NULL,
            state VARCHAR(16) NOT NULL, restored TINYINT NOT NULL DEFAULT 0,
            input_tokens INT UNSIGNED, output_tokens INT UNSIGNED,
            read_tokens INT UNSIGNED, write_tokens INT UNSIGNED,
            long_writes INT UNSIGNED, lo BIGINT UNSIGNED, hi BIGINT UNSIGNED,
            INDEX (created), INDEX(task,created), INDEX(run_code,created)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }
    $ready=true;
}
function cost_insert(array $info,string $timestamp,?string $historicalId=null):string {
    [$task,$code,$step,$model]=$info;
    require_demo(isset(COST_TASKS[$task])&&preg_match('/^[A-Z0-9-]{4,40}$/D',$code),'집계 업무 형식을 확인하세요.');
    $id=$historicalId??bin2hex(random_bytes(16));
    query_db("INSERT INTO ai4pm_cost_calls(request_id,created,task,run_code,step_name,model_name,state,restored)
             VALUES (?,?,?,?,?,?,'pending',?)".($historicalId?' ON DUPLICATE KEY UPDATE request_id=request_id':''),
             [$id,$timestamp,$task,$code,$step,$model,(int)($historicalId!==null)]);
    return $id;
}
function cost_units(string $model,array $usage):array {
    $input=$usage['prompt_tokens']??$usage['input_tokens']??null;
    $output=$usage['completion_tokens']??$usage['output_tokens']??null;
    $details=$usage['prompt_tokens_details']??$usage['input_tokens_details']??[];
    $read=$details['cached_tokens']??null;
    $write=$details['cache_write_tokens']??null;
    $split=$details['cache_write_tokens_details']??[];
    $long=$split['ttl_12h_tokens']??0;
    $missing=['unknown',null,null,null,null,null,null,null];
    foreach([$input,$output] as $value)if(!is_int($value)||$value<0||$value>100000000)return $missing;
    if($input<1024){$read??=0;$write??=0;}
    if($write===null&&isset($split['ttl_30m_tokens'])&&is_int($split['ttl_30m_tokens'])&&is_int($long))
        $write=$split['ttl_30m_tokens']+$long;
    foreach([$read,$write,$long] as $v)if($v!==null&&(!is_int($v)||$v<0||$v>$input))return $missing;
    if($read+$write>$input||$long>$write)return $missing;
    $rate=COST_RATES[preg_replace('/-\d{4}-\d\d-\d\d$/D','',$model)]??null;
    if(!$rate)return ['unpriced',$input,$output,$read,$write,$long,null,null];
    [$ordinary,$cached,$shortRate,$longRate,$generated]=$rate;
    $rest=$input-$read-$write;
    $base=$output*$generated+$read*$cached+($write-$long)*$shortRate+$long*$longRate;
    // Only default 30m writes are requested on this site. Missing breakdowns
    // are bounded; a missing usage object is never treated as a free call.
    $lo=$base+$rest*($read===null?$cached:$ordinary);
    $hi=$base+$rest*($write===null?$shortRate:$ordinary);
    return [$lo===$hi?'priced':'range',$input,$output,$read,$write,$long,$lo,$hi];
}
function cost_finish(?string $id,array $response):void {
    if(!$id)return;
    $model=$response['model']??'';
    if(!is_string($model)||!preg_match('/^gpt-[a-zA-Z0-9._-]{1,85}$/D',$model))$model='unknown';
    $values=cost_units($model,is_array($response['usage']??null)?$response['usage']:[]);
    query_db("UPDATE ai4pm_cost_calls SET state=?,input_tokens=?,output_tokens=?,read_tokens=?,write_tokens=?,long_writes=?,
            lo=?,hi=?,model_name=? WHERE request_id=? AND state='pending'",[...$values,$model,$id]);
}
function cost_close(?string $id):void{
    if(!$id)return;
    query_db("UPDATE ai4pm_cost_calls SET state='unknown' WHERE request_id=? AND state='pending'",[$id]);
}
function cost_code(string $task,string $id):string{
    return match($task){
        'research'=>'R-'.strtoupper(substr($id,0,7)).'-'.strtoupper(substr($id,7,5)),
        'pdf'=>'PDF-'.strtoupper(substr($id,0,12)),
        default=>strtoupper($task).'-'.strtoupper(bin2hex(random_bytes(6)))
    };
}


// Pass only non-sensitive counters and display codes to the dashboard.
function cost_totals():string {
    return "COUNT(*) calls, COUNT(input_tokens) measured, COUNT(lo) priced,
       SUM(state='range') estimated, SUM(restored) restored,
       SUM(state='pending' AND created>UTC_TIMESTAMP()-INTERVAL 5 MINUTE) pending,
       SUM(state='interrupted' OR (state='pending' AND created<=UTC_TIMESTAMP()-INTERVAL 5 MINUTE)) interrupted,
       SUM(input_tokens) input, SUM(output_tokens) output, SUM(read_tokens) cached,
       SUM(write_tokens) writes, SUM(long_writes) longWrites,
       SUM(input_tokens IS NOT NULL AND read_tokens IS NULL) missingReads,
       SUM(input_tokens IS NOT NULL AND write_tokens IS NULL) missingWrites,
       SUM(lo) lo, SUM(hi) hi";
}
function cost_dashboard(array $d):array {
    cost_schema();
    $routes=routes_state(true);
    $today=gmdate('Y-m-d');
    $months=[];
    for($i=0;$i<3;$i++)$months[]=gmdate('Y-m',strtotime(substr($today,0,7)."-01 UTC -$i month"));
    $month=$d['month']??$months[0];
    $task=$d['task']??'';
    $family=$d['family']??'';
    require_demo(is_string($family)&&($family===''||isset(AI_OPTIONS[$family])||$family==='other'),'모델 필터를 확인하세요.');
    $familySql=model_family_sql();
    $page=$d['page']??1;
    $filter=$d['filter']??'';
    require_demo(in_array($month,$months,true)&&is_string($task)&&($task===''||isset(COST_TASKS[$task]))&&
        is_string($filter)&&preg_match('/^[A-Z0-9-]{0,40}$/D',$filter)&&is_int($page)&&$page>0&&$page<=10000,'조회 조건을 확인하세요.');
    $from=$month.'-01';
    $to=gmdate('Y-m-d',strtotime($from.' UTC +1 month'));
    $group=cost_totals();
    $where='created>=? AND created<?';
    $params=[$from,$to];
    $pdo=db();
    $pdo->beginTransaction();
    try{
        $amount=(int)query_db("SELECT amount FROM ai4pm_usage WHERE quota_day=? AND bucket='all'",[$today])->fetchColumn();
        $daily=query_db("SELECT DATE(created) dayKey,$group FROM ai4pm_cost_calls WHERE $where GROUP BY DATE(created) ORDER BY dayKey",$params)->fetchAll();
        $quotas=query_db("SELECT quota_day dayKey, amount FROM ai4pm_usage WHERE quota_day>=? AND quota_day<? AND bucket='all' ORDER BY quota_day",$params)->fetchAll();
        $tasks=query_db("SELECT task,COUNT(DISTINCT run_code) runs,$group FROM ai4pm_cost_calls WHERE $where GROUP BY task ORDER BY SUM(hi) DESC",$params)->fetchAll();
        $comparison=query_db("SELECT $familySql AS family,task,COUNT(DISTINCT run_code) runs,$group
            FROM ai4pm_cost_calls WHERE $where GROUP BY family,task ORDER BY family,task",$params)->fetchAll();
        $first=query_db("SELECT MIN(DATE(created)) FROM ai4pm_cost_calls")->fetchColumn()?:$today;
        if($family!==''){$where.=" AND ($familySql)=?";$params[]=$family;}
        if($task!==''){$where.=' AND task=?';$params[]=$task;}
        if($filter!==''){$where.=' AND run_code LIKE ?';$params[]='%'.$filter.'%';}
        $total=(int)query_db("SELECT COUNT(DISTINCT run_code) FROM ai4pm_cost_calls WHERE $where",$params)->fetchColumn();
        $limit=20;
        $page=min($page,max(1,(int)ceil($total/$limit)));
        $offset=($page-1)*$limit;
        $unconfirmed=query_db("SELECT run_code ref,task,step_name stage,created stamp,LEFT(request_id,12) trace,
            CASE WHEN state='pending' AND created<=UTC_TIMESTAMP()-INTERVAL 5 MINUTE THEN 'interrupted' ELSE state END state
            FROM ai4pm_cost_calls WHERE created>=? AND created<? AND lo IS NULL ORDER BY created DESC LIMIT 30",[$from,$to])->fetchAll();
        $reports=query_db("SELECT run_code ref,task,MAX(created) stamp,GROUP_CONCAT(DISTINCT model_name ORDER BY model_name) model,$group
            FROM ai4pm_cost_calls WHERE $where GROUP BY run_code,task ORDER BY stamp DESC,ref DESC LIMIT $limit OFFSET $offset",$params)->fetchAll();
        $steps=[];
        if($reports){
            $codes=array_column($reports,'ref');
            $in=implode(',',array_fill(0,count($codes),'?'));
            $steps=query_db("SELECT run_code ref,step_name stage,created stamp,model_name model,LEFT(request_id,12) trace,
                CASE WHEN state='pending' AND created<=UTC_TIMESTAMP()-INTERVAL 5 MINUTE THEN 'interrupted' ELSE state END state,restored,
                input_tokens input,output_tokens output,read_tokens cached,write_tokens writes,long_writes longWrites,lo,hi
                FROM ai4pm_cost_calls WHERE $where AND run_code IN ($in) ORDER BY created,request_id",[...$params,...$codes])->fetchAll();
        }
        $pdo->commit();
    }catch(Throwable $ex){if($pdo->inTransaction())$pdo->rollBack();throw $ex;}
    $cap=(int)(cfg()['calls_day']??300);
    $remaining=max(0,$cap-$amount);
    return compact('unconfirmed','routes','comparison','months','month','today','first','amount','remaining','cap','daily','quotas','tasks','reports','steps','total','page','limit')+
        ['now'=>gmdate('c'),'names'=>COST_TASKS,'rates'=>COST_RATES,'model'=>cfg()['model']??'예시','expires'=>$_SESSION['cost_until']??0];
}
function cost_action(string $op,array $d):array {
    $hash=require __DIR__.'/cost-access.php';
    $open=isset($_SESSION['cost_until'],$_SESSION['cost_key'])&&time()<$_SESSION['cost_until']&&
        hash_equals($hash,$_SESSION['cost_key']);
    if($op==='routes'){
        require_demo($open,'관리자 잠금이 만료됐습니다. 다시 접속하세요.',403);
        return routes_save($d);
    }
    if($op==='status')return ['locked'=>!$open];
    if($op==='lock'){
        unset($_SESSION['cost_until'],$_SESSION['cost_key']);
        return ['locked'=>true];
    }
    if($op==='open'){
        $key=$d['key']??'';
        require_demo(is_string($key)&&strlen($key)<=128&&hash_equals($hash,hash('sha256',trim($key))),'비용 관리자 키를 확인하세요.');
        $_SESSION['cost_until']=time()+900;
        $_SESSION['cost_key']=$hash;
    }elseif($op==='view'){
        if(!$open)return ['locked'=>true];
    }else throw new DemoProblem('지원하지 않는 조회입니다.',404);
    return cost_dashboard($d);
}

