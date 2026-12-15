<?php
declare(strict_types=1);
require_once __DIR__.'/forecast_engine.php';
require_once __DIR__.'/forecast_export.php';

function fq_db():void {
    try{query_db('SELECT id FROM ai4pm_outlook LIMIT 0');}
    catch(PDOException $e){
        if($e->getCode()!=='42S02')throw $e;
        db()->exec("CREATE TABLE IF NOT EXISTS ai4pm_outlook (
          id CHAR(10) PRIMARY KEY, author CHAR(4) NOT NULL, rev INT UNSIGNED NOT NULL,
          snapshot MEDIUMTEXT NOT NULL, until_day DATETIME NOT NULL, INDEX(author,until_day), INDEX(until_day)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }
    query_db("DELETE FROM ai4pm_outlook WHERE until_day<=UTC_TIMESTAMP() LIMIT 50");
}
function fq_put(array &$j,?string $pilot,bool $new=false):void {
    $old=$j['revision'];if(!$new)++$j['revision'];
    $j['outcomes']=fq_outcomes($j);
    $blob=encode_data($j);
    require_demo(strlen($blob)<800000,'기록이 많습니다. 증빙을 저장하고 다음 분기를 시작하세요.');
    if(!$pilot){$_SESSION['outlooks'][$j['id']]=$j;return;}
    if($new){
        query_db("INSERT INTO ai4pm_outlook(id,author,rev,snapshot,until_day) VALUES(?,?,?,?,UTC_TIMESTAMP()+INTERVAL 30 DAY)",
            [$j['id'],$pilot,$j['revision'],$blob]);
    }else{
        $op=query_db("UPDATE ai4pm_outlook SET rev=?,snapshot=? WHERE id=? AND rev=? AND until_day>UTC_TIMESTAMP()",
            [$j['revision'],$blob,$j['id'],$old]);
        require_demo($op->rowCount()===1,'다른 사용자가 먼저 변경했습니다. 새로고침하세요.',409);
    }
}
function fq_scope(?string $pilot,?string $select):array {
    if(!$pilot)return $_SESSION['outlooks']??[];
    fq_db();
    $author=$pilot[1]==='R'?$pilot[0].'W%':$pilot;
    $records=query_db("SELECT id,author,rev AS revision,until_day AS expiresUtc, JSON_EXTRACT(snapshot,'$.outcomes') AS summary,
        JSON_UNQUOTE(JSON_EXTRACT(snapshot,'$.cutoff')) AS cutoff FROM ai4pm_outlook
        WHERE until_day>UTC_TIMESTAMP() AND author LIKE ? ORDER BY until_day DESC,id",[$author]);
    $out=[];
    while($item=$records->fetch(PDO::FETCH_ASSOC)){
        $item['outcomes']=json_decode($item['summary']??'[]',true)??[];
        $item['period']=fq_period($item['cutoff']);$item['expires']=date('Y-m-d H:i:s',strtotime($item['expiresUtc'].' UTC'));
        $out[$item['id']]=$item;
    }
    $select??=array_key_first($out);
    if($select&&isset($out[$select])){
        $raw=query_db("SELECT snapshot FROM ai4pm_outlook WHERE id=? AND author LIKE ? AND until_day>UTC_TIMESTAMP()",[$select,$author])->fetchColumn();
        require_demo(is_string($raw),'만료된 사례입니다.',404);
        $out[$select]=json_decode($raw,true,30,JSON_THROW_ON_ERROR);
    }
    return $out;
}
// Count each case once. Only score the same product, period, region, type,
// unit and scenario. Measurement data never feeds the draft or AI prompt.
function fq_outcomes(array $j):array {
    $out=[];
    foreach($j['items'] as $k=>$item){
        if(!isset($item['decision']['value']))continue;
        $out[$k]=['axis'=>array_intersect_key($item['source']['current'],FQ_AXES),
          'status'=>$item['obs']['status']??'미등록','error'=>$item['obs']['errors']['담당자']??null,
          'hit'=>$item['obs']['direction']['담당자']??null];
    }
    return $out;
}
function fq_scores(array $jobs,?array $current):array {
    $out=[];
    if(!$current)return [];
    foreach($current['items'] as $k=>$item){
        $axis=array_intersect_key($item['source']['current'],FQ_AXES);
        $n=$done=$hit=0;$sum=0.0;
        foreach($jobs as $row){
            $m=$row['outcomes'][$k]??null;
            if(!$m||$m['axis']!=$axis)continue;
            ++$n;
            if($m['error']===null||$m['status']!=='확정')continue;
            ++$done;$sum+=$m['error'];$hit+=(int)$m['hit'];
        }
        $out[$k]=['eligible'=>$n,'scored'=>$done,'mae'=>$done?round($sum/$done,2):null,'hits'=>$hit];
    }
    return $out;
}
function fq_view(array $jobs,?array $current,?string $pilot):array {
    $list=[];
    foreach($jobs as $item)$list[]=array_intersect_key($item,array_flip(['id','cutoff','author','created','expires','revision','period']));
    $cases=fq_cases();
    foreach($cases as $id=>&$case)if(!isset($current['tests'][$id]))unset($case['answer'],$case['calc']);
    unset($case);
    return ['cases'=>$list,'scores'=>fq_scores($jobs,$current),'job'=>$current,'pilot'=>$pilot,'products'=>FQ_PRODUCTS,'history'=>fq_history(),'tests'=>$cases,
        'sample'=>fq_build('2026-12-15')['items'],'axes'=>FQ_AXES,'phases'=>FQ_STAGES];
}
function fq_ai(array &$j,string $key,array $data,?string $pilot):void {
    $cfg=cfg();$it=$j['items'][$key];$s=$it['source'];
    require_demo($cfg['mode']==='api'&&($data['consent']??false)===true,'실시간 분석은 비용 동의가 필요합니다.');
    require_demo(!$it['decision']&&!$it['result']['hold']&&!$it['obs'],'채택·보류·관측 전의 비교 가능한 지표만 분석합니다.');
    require_demo(!in_array($key,array_column($j['api'],'key'),true),'같은 사례의 품목당 1회만 요청합니다. 비용 내역을 확인하세요.',409);
    require_demo(count($it['log'])<45&&strlen(encode_data($j))<760000,'저장 공간을 확인한 뒤 새 사례에서 실행하세요.');
    $seed=fq_seed($key);$seed['method']=$s['method'];$seed['news']=$s['news'];
    require_demo(encode_data($seed)===encode_data($s)||$s==$seed,'외부 전송은 내장 가상 자료만 허용합니다. 사용자 입력은 규칙 검토만 지원합니다.');
    $model=assigned_model('research',$data);
    $payload=fq_ai_payload($model,['product'=>FQ_PRODUCTS[$key],'prior'=>$seed['prior']['value'],'current'=>$seed['current']['value'],
        'base'=>[$seed['previous'],$seed['last']],'factors'=>$seed['factors'],'assumption'=>$seed['news']]);
    reserve_usage('visitor-'.owner_id(),$cfg['runs_session']);
    $event=['at'=>date('Y-m-d H:i:s'),'key'=>$key,'model'=>$model,'status'=>'응답 미확인'];
    $j['api'][]=$event;
    $receipt=reserve_usage('all',$cfg['calls_day'],['research',$j['id'],'분기 전망 · '.FQ_PRODUCTS[$key],$model],
        static function($receipt)use(&$j,$pilot){fq_put($j,$pilot);});
    ignore_user_abort(true);
    try{
        $res=research_transport('chat/completions',$payload,$receipt,$model);
        [$state,$input,$output,$read,$write,$long,$lo,$hi]=cost_units($res['model']??$model,$res['usage']??[]);
        $event+=['lo'=>$lo,'hi'=>$hi];
        $j['api'][array_key_last($j['api'])]=$event;
        $ai=fq_read_ai($res);
        $event['status']='검토용';$event['tokens']=(int)($res['usage']['total_tokens']??0);
        $j['api'][array_key_last($j['api'])]=$event;
        $old=&$j['items'][$key];fq_change($old,'AI 해석 전',$pilot??'방문자');
        $old['source']['method']=$ai['method'];
        $old['result']=fq_assess($old['source'],$j['cutoff'],$key);
        $old['ai']=$ai+$event;
    }catch(Throwable $e){
        $j['api'][array_key_last($j['api'])]['status']='분석 보류';
        $j['api'][array_key_last($j['api'])]['message']='생성 결과를 검증하지 못했습니다. 기존 분석을 유지합니다. 비용 관리에서 요청을 확인하세요.';
    }finally{cost_close($receipt);}
}
function fq_action(string $action,array $data,?string $pilot):array {
    $role=$pilot?($pilot[1]==='R'?'검토자':'작성자'):fq_choice($data['role']??'통합 시연',['통합 시연','작성자','검토자']);
    $actor=$pilot??$role;
    $write=$role!=='검토자';$review=$role!=='작성자';
    require_demo(!isset($data['id'])||is_string($data['id']),'사례 번호 오류');
    $jobs=fq_scope($pilot,$data['id']??null);$id=$data['id']??array_key_first($jobs);
    require_demo($id===null||is_string($id),'사례 번호 오류');
    if($action==='new'||(!$jobs&&$action==='load'&&!$pilot)){
        require_demo($write||$action==='load','검토자는 기존 사례를 선택하세요.',403);
        require_demo(count($jobs)<($pilot?12:6),'사례 한도에 도달했습니다. 증빙을 내려받으세요.');
        $cut=fq_date($data['cutoff']??'2026-12-15');
        require_demo($cut<=date('Y-m-d')&&$cut>='2020-01-01','오늘까지의 기준일을 선택하세요.');
        $j=fq_build($cut);$j['author']=$pilot??'방문자';
        $j['expires']=$pilot?date('Y-m-d H:i:s',time()+30*86400):null;
        fq_put($j,$pilot,true);$jobs[$j['id']]=$j;
        return fq_view($jobs,$j,$pilot);
    }
    if(!$jobs&&$action==='load'&&$id===null)return fq_view([],null,$pilot);
    require_demo(isset($jobs[$id]),'이 사례에 접근할 수 없거나 기간이 만료되었습니다.',404);
    $j=$jobs[$id];
    if($action==='load')return fq_view($jobs,$j,$pilot);
    require_demo($j['revision']===($data['revision']??null),'변경된 사례입니다. 최신 기록을 불러오세요.',409);
    if(in_array($action,['export','archive'],true)){
        $bytes=fq_export($j,$action==='archive');
        header('X-AI4PM-Verified: '.hash('sha256',$bytes));
        binary_response($bytes,$action==='archive'?'application/zip':'application/hwp+zip');
    }
    if(in_array($action,['decide','observe','reuse','gate'],true))require_demo($review,'검토자 역할에서만 판정할 수 있습니다.',403);
    else require_demo($write,'작성자 역할에서만 변경할 수 있습니다.',403);
    $k=fq_choice($data['product']??'cmo',array_keys(FQ_PRODUCTS));
    $it=&$j['items'][$k];$d=$data['fields']??[];require_demo(is_array($d),'양식 오류');
    switch($action){
        case 'source':
            $src=fq_entry($d,$k);
            require_demo(!$it['obs'],'관측 기록은 잠겨 있습니다. 새 기준일로 사례를 만드세요.');
            require_demo($src!=$it['source'],'변경된 자료나 전제를 입력하세요.');
            fq_change($it,'자료·전제 변경 전',$actor);
            $it['source']=$src;$it['result']=fq_assess($src,$j['cutoff'],$k);
            $it['decision']=null;$it['ai']=null;
            break;
        case 'ai':
            fq_ai($j,$k,$data,$pilot);
            break;
        case 'decide':
            require_demo(!$it['obs'],'관측 이후에는 채택값을 바꿀 수 없습니다.');
            $value=fq_decision($it,$d,$j['cutoff'],$actor);
            fq_change($it,'검토 전',$actor);$it['decision']=$value+['adoptedRev'=>$it['rev']];
            break;
        case 'observe':
            require_demo(($it['obs']['status']??'')!=='확정','확정된 관측값입니다.');
            $obs=fq_observe($j,$it,$d);
            fq_change($it,'관측 등록 전',$actor);$it['obs']=$obs;
            break;
        case 'cause':
            $valid=[];
            foreach(fq_history()['rows'] as $row){
                $n=$row['pairs']===null?1:$row['pairs']-$row['same'];
                for($i=1;$i<=$n;$i++)$valid[]=$row['id'].'-'.$i;
            }
            $no=fq_choice($d['no']??'',$valid);
            $j['reasons'][$no]=['class'=>fq_choice($d['class']??'',['단위·연도','자료 누락','원문 전사','가정 차이','담당자 해석','기타·확인 중']),
                'reason'=>fq_text($d['reason']??'',160,4),'by'=>$actor,'at'=>date('Y-m-d H:i')];
            break;
        case 'check':
            $tests=fq_cases();$n=fq_choice($d['no']??'',array_keys($tests));
            $answer=fq_choice($d['judgment']??'',['보류','비교'])==='보류'?null:($d['diff']??'');
            require_demo($answer===null||(is_numeric($answer)&&abs((float)$answer)<100000),'판단한 차이를 입력하세요.');
            $ans=$tests[$n]['answer'];
            $tries=$j['tests'][$n]['tries']??[];
            require_demo(count($tries)<12,'사본별 재시험 한도입니다.');
            $record=['answer'=>$answer,'pass'=>$ans===null?$answer===null:$answer!==null&&abs((float)$answer-$ans)<0.00001,
                'reason'=>fq_text($d['reason']??'',150,2),'by'=>$actor,'at'=>date('Y-m-d H:i:s')];
            $tries[]=$record;
            $j['tests'][$n]=$record+['tries'=>$tries];
            break;
        case 'measure':
            $n=fq_choice($d['no']??'',array_keys(fq_cases()));
            $m=['no'=>$n,'order'=>fq_choice($d['order']??'',['기존 먼저','도구 먼저']),'kind'=>fq_choice($d['kind']??'',['동일 사례','유사 사본']),
                'outcome'=>fq_choice($d['outcome']??'',['완료','중단','재시험']),'notes'=>fq_text($d['notes']??'',150,2),'by'=>$actor,'at'=>date('Y-m-d H:i')];
            foreach(['manual','tool','manualCount','toolCount'] as $f){
                $values=$d[$f]??[];
                require_demo(is_array($values)&&array_is_list($values)&&count($values)===5,'구간 5개를 확인하세요.');
                foreach($values as $v){
                    require_demo($v===''||preg_match('/^\d{1,4}$/D',(string)$v),'시간과 건수는 0 이상 정수입니다.');
                    $m[$f][]=$v===''?null:(int)$v;
                }
            }
            require_demo(count($j['measures'])<96,'측정 기록 한도입니다.');
            $j['measures'][]=$m;break;
        case 'rule':
            require_demo(count($j['rules'])<30&&$it['decision'],'판단을 기록한 품목에서 최대 30건까지 등록합니다.');
            $rule=['product'=>$k,'rev'=>$it['rev'],'author'=>$actor,'decision'=>$it['decision'],'tests'=>[]];
            foreach(['condition','exception','stop','normal'] as $name)$rule[$name]=fq_text($d[$name]??'',150,4);
            $rule['valid']=fq_date($d['valid']??'');
            require_demo($rule['valid']>$j['cutoff'],'기준일 이후의 유효기간을 입력하세요.');
            $j['rules'][]=$rule;break;
        case 'reuse':
            $idx=filter_var($d['index']??'',FILTER_VALIDATE_INT);
            require_demo($idx!==false&&isset($j['rules'][$idx]),'기준을 선택하세요.');
            $rule=&$j['rules'][$idx];
            $trial=['reviewer'=>$actor,'at'=>date('Y-m-d H:i:s'),'name'=>fq_text($d['name']??'',32,2),
                'status'=>fq_choice($d['status']??'',['독립 재현','안내 보완','등록 보류','적용 중단'])];
            foreach(['normal','missing','revision'] as $name)$trial[$name]=fq_text($d[$name]??'',120,3);
            require_demo(count($rule['tests'])<20,'기준별 인계 시험 한도입니다.');
            $rule['tests'][]=$trial;break;
        case 'gate':
            $week=fq_choice($d['week']??'',['2','5','8','11','12']);
            $j['gates'][$week]=['action'=>fq_choice($d['action']??'',['유지','보완','중단']),
                'owner'=>fq_text($d['owner']??'',32,2),'evidence'=>fq_text($d['evidence']??'',200,4),
                'next'=>fq_date($d['next']??''),'reviewer'=>$actor,'at'=>date('Y-m-d H:i')];
            break;
        default:throw new DemoProblem('알 수 없는 분기 업무입니다.',404);
    }
    fq_put($j,$pilot);$jobs[$id]=$j;
    return fq_view($jobs,$j,$pilot);
}

