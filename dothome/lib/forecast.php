<?php
declare(strict_types=1);
require_once __DIR__.'/forecast_engine.php';
require_once __DIR__.'/flow.php';
require_once __DIR__.'/flow_files.php';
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
        JSON_UNQUOTE(JSON_EXTRACT(snapshot,'$.exam.state')) AS examState,
        JSON_UNQUOTE(JSON_EXTRACT(snapshot,'$.flow.policy.access')) AS accessState,
        JSON_KEYS(JSON_EXTRACT(snapshot,'$.tests')) AS exposure,
        JSON_UNQUOTE(JSON_EXTRACT(snapshot,'$.exam.form')) AS examForm,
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
        $n=$done=$hit=0;$sum=0.0;$groups=[];
        foreach($jobs as $row){
            if(($row['accessState']??$row['flow']['policy']['access']??'')==='이용 중지')continue;
            $m=$row['outcomes'][$k]??null;
            if(!$m||$m['axis']!=$axis)continue;
            ++$n;
            if($m['error']===null||$m['status']!=='확정')continue;
            ++$done;$sum+=$m['error'];$hit+=(int)$m['hit'];
            $months=flow_horizon($axis['year'],$row['cutoff']);
            $groups[$months][]=$m['error'];
        }
        ksort($groups,SORT_NUMERIC);
        $byPeriod=[];
        foreach($groups as $months=>$errors){
            $byPeriod[]=['months'=>$months,'n'=>count($errors),'mae'=>round(array_sum($errors)/count($errors),2)];
        }
        $out[$k]=['periods'=>$byPeriod,'eligible'=>$n,'scored'=>$done,'mae'=>$done?round($sum/$done,2):null,'hits'=>$hit];
    }
    return $out;
}
function fq_view(array $jobs,?array $current,?string $pilot):array {
    $list=[];
    foreach($jobs as $item)$list[]=array_intersect_key($item,array_flip(['id','cutoff','author','created','expires','revision','period']));
    if(($current['flow']['policy']['access']??'')==='이용 중지'){
        $current=array_intersect_key($current,array_flip(['id','period','revision','cutoff','author','expires']))+['paused'=>true];
        return ['cases'=>$list,'job'=>$current,'pilot'=>$pilot,'products'=>FQ_PRODUCTS];
    }
    $cases=fq_cases();
    foreach($cases as $id=>&$case)if(!isset($current['tests'][$id]))unset($case['answer'],$case['calc']);
    unset($case);
    if($current){
        flow_init($current);
        $current['workflow']=array_map(fn($k)=>flow_status($current,$k),array_combine(array_keys(FQ_PRODUCTS),array_keys(FQ_PRODUCTS)));
        flow_exam_view($current,$cases);
    }
    if($current){
        $current['budget']=flow_cost($current);
        foreach(FQ_PRODUCTS as $k=>$label)$current['periodScores'][$k]=flow_period_score($current['items'][$k],$current['cutoff']);
    }
    return ['baselines'=>flow_baselines(),'cases'=>$list,'scores'=>fq_scores($jobs,$current),'job'=>$current,'pilot'=>$pilot,'products'=>FQ_PRODUCTS,'history'=>fq_history(),'tests'=>$cases,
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
function fq_action(string $action,array $data,?string $pilot,?array $market=null):array {
    $role=$pilot?($pilot[1]==='R'?'검토자':'작성자'):fq_choice($data['role']??'통합 시연',['통합 시연','작성자','검토자']);
    $actor=$pilot??$role;
    $write=$role!=='검토자';$review=$role!=='작성자';
    require_demo(!isset($data['id'])||is_string($data['id']),'사례 번호 오류');
    $jobs=fq_scope($pilot,$data['id']??null);$id=$data['id']??array_key_first($jobs);
    require_demo($id===null||is_string($id),'사례 번호 오류');
    if(!$pilot||$write)foreach($jobs as $other){
        if(!in_array($other['examState']??$other['exam']['state']??'', ['응시 중','제출 잠금'],true))continue;
        if($action==='load'&&$id!==$other['id']){
            $id=$other['id'];$jobs=fq_scope($pilot,$id);
        }
        require_demo($id===$other['id']&&!in_array($action,['new','restore'],true),'진행 중인 독립 평가를 먼저 마치세요.',409);
    }
    if(in_array($action,['new','restore'],true)||(!$jobs&&$action==='load'&&!$pilot)){
        require_demo($write||$action==='load','검토자는 기존 사례를 선택하세요.',403);
        require_demo(count($jobs)<($pilot?12:6),'사례 한도에 도달했습니다. 증빙을 내려받으세요.');
        $cut=fq_date($data['cutoff']??'2026-12-15');
        require_demo($cut<=date('Y-m-d')&&$cut>='2020-01-01','오늘까지의 기준일을 선택하세요.');
        $j=$action==='restore'?flow_restore($data['fields']??null,$actor):fq_build($cut);$j['author']=$pilot??'방문자';
        $j['expires']=$pilot?date('Y-m-d H:i:s',time()+30*86400):null;
        flow_init($j);
        if($action!=='restore')flow_event($j,$actor,'new','all');$j['flow']['audit'][0]['n']=1;
        if($market){
            $code=$market['code'];
            $j['flow']['market']=$market;
            $j['flow']['references'][$code]=['version'=>$market['id'],'state'=>'대조 완료','cut'=>$market['month'],'count'=>count($market['ids']),'hash'=>hash('sha256',encode_data($market))];
            flow_event($j,$actor,'market',$code,$market['id']);
        }
        fq_put($j,$pilot,true);$jobs[$j['id']]=$j;
        return fq_view($jobs,$j,$pilot);
    }
    if(!$jobs&&$action==='load'&&$id===null)return fq_view([],null,$pilot);
    require_demo(isset($jobs[$id]),'이 사례에 접근할 수 없거나 기간이 만료되었습니다.',404);
    $j=$jobs[$id];flow_init($j);
    if(isset($j['flow']['market'])){
        require_once __DIR__.'/practice.php';
        if(!px_status($pilot,$j['flow']['market'])){
            $j['marketStale']=true;
            flow_refresh($j,$j['flow']['market']['code'],'인계 원본 판본 변경');
            require_demo(in_array($action,['load','policy','new','submitExam','cancelExam','releaseExam'],true),'구판 자료 · 시장분석에서 재검토 후 다시 인계하세요.',409);
        }
    }
    if($action==='load')return fq_view($jobs,$j,$pilot);
    require_demo($j['revision']===($data['revision']??null),'변경된 사례입니다. 최신 기록을 불러오세요.',409);
    if(isset($j['exam'])&&$j['exam']['state']!=='해설 공개')
        require_demo(in_array($action,['submitExam','releaseExam','cancelExam'],true),'독립 평가를 마치기 전에는 다른 업무를 사용할 수 없습니다.',409);
    if($j['flow']['policy']['access']==='이용 중지'&&$action!=='policy')throw new DemoProblem('자료 이용 중지 상태입니다.',403);
    if($action==='regress'){
        $cases=fq_cases();
        return ['passed'=>count(array_filter($cases,fn($c)=>$c['calc']['delta']===$c['answer'])),'at'=>date('Y-m-d H:i:s')];
    }
    if($action==='previous'){
        $old=$data['fields']['other']??'';
        require_demo(is_string($old)&&isset($jobs[$old])&&$jobs[$old]['cutoff']<$j['cutoff'],'현재 기준일보다 이른 사례만 대조할 수 있습니다.');
        $prior=fq_scope($pilot,$old)[$old];
        require_demo(($prior['flow']['policy']['access']??'')!=='이용 중지','중지된 사례입니다.',403);
        if(isset($prior['flow']['market'])){
            require_once __DIR__.'/practice.php';
            require_demo(px_status($pilot,$prior['flow']['market']),'이전 시장분석이 구판입니다.',409);
        }
        return ['prior'=>$old,'cutoff'=>$prior['cutoff'],'rows'=>flow_diff($j,$prior)];
    }
    if($j['flow']['policy']['access']==='이용 중지'&&in_array($action,['document','export','archive','previous'],true))throw new DemoProblem('자료 이용 중지 상태입니다.',403);
    if($action==='document'){
        $type=$data['fields']['type']??'';
        $bytes=flow_documents($j,$type);
        header('X-AI4PM-Verified: '.hash('sha256',$bytes));
        binary_response($bytes,$type==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/hwp+zip');
    }
    if(in_array($action,['export','archive'],true)){
        $bytes=fq_export($j,$action==='archive');
        header('X-AI4PM-Verified: '.hash('sha256',$bytes));
        binary_response($bytes,$action==='archive'?'application/zip':'application/hwp+zip');
    }
    if($action!=='meter'&&in_array($action,['decide','observe','reuse','gate','releaseExam','cancelExam','receipt','policy','retire','costPlan'],true))require_demo($review,'검토자 역할에서만 판정할 수 있습니다.',403);
    elseif($action!=='meter')require_demo($write,'작성자 역할에서만 변경할 수 있습니다.',403);
    $k=fq_choice($data['product']??'cmo',array_keys(FQ_PRODUCTS));
    $it=&$j['items'][$k];$d=$data['fields']??[];require_demo(is_array($d),'양식 오류');
    $policy=$j['flow']['policy'];
    if($policy['access']==='이용 중지'&&!in_array($action,['policy','retire'],true))throw new DemoProblem('운영 설정에서 사용 중인 사례입니다. 이용 범위를 다시 확인하세요.',403);
    if($action==='ai')require_demo($policy['ai']==='내장 예시만 허용','운영 전환에서 가상 자료 전송을 먼저 허용하세요.',403);
    if(isset($data['meter'])&&is_array($data['meter']))flow_meter($j,$data['meter'],$actor);
    switch($action){
        case 'startExam':
            flow_start_exam($j,$d,$actor);
            foreach($jobs as $other){
                if($other['id']===$id)continue;
                $used=isset($other['exposure'])?json_decode($other['exposure'],true):array_keys($other['tests']??[]);
                if(($other['examForm']??$other['exam']['form']??null)||array_intersect($used??[],FLOW_PAPERS[$j['exam']['form']]))$j['exam']['exposed']=true;
            }
            break;
        case 'submitExam':flow_submit_exam($j,$d,$actor);break;
        case 'releaseExam':
            require_demo(($j['exam']['state']??'')==='제출 잠금','최초 답을 제출하세요.');
            $j['exam']['state']='해설 공개';$j['exam']['reviewer']=$actor;$j['exam']['released']=date('Y-m-d H:i:s');break;
        case 'cancelExam':
            require_demo(($j['exam']['state']??'')==='응시 중','응시 중에만 중단할 수 있습니다.');
            $j['exam']['state']='해설 공개';$j['exam']['help']='중단';$j['exam']['independent']=false;break;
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
            require_demo(($it['result']['hold']&&($d['result']??'')==='보류')||isset($j['flow']['profile'],$j['flow']['checked'][$k],$j['flow']['challenges'][$k],$j['flow']['drafts'][$k]),'먼저 업무함에서 담당자 지정, 원문 대조, 반례와 문안 제출을 완료하세요.');
            $value=flow_check_decision($it,$d,fq_decision($it,$d,$j['cutoff'],$actor));
            if(($j['flow']['handoffs'][$k]['state']??'')==='보완 요청'){
                require_demo($value['wording']!==$it['decision']['wording']||$value['reason']!==$it['decision']['reason'],'문안이나 사유에 보완 내용을 반영하세요.');
            }
            fq_change($it,'검토 전',$actor);$it['decision']=$value+['adoptedRev'=>$it['rev']];
            break;
        case 'observe':
            $handoff=$j['flow']['handoffs'][$k]??null;
            require_demo(($handoff['state']??'')==='검토 완료'&&$handoff['rev']===$it['decision']['adoptedRev'],
                '구매 검토 완료 후 최신 판본에 관측을 기록하세요.',409);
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
            $tries=$j['tests'][$n]['tries']??[];
            require_demo(count($tries)<12,'사본별 재시험 한도입니다.');
            $record=flow_grade($tests[$n],$d,$actor);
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
            require_demo(empty($rule['retired'])&&$rule['valid']>=date('Y-m-d'),'기한이 지났거나 중단한 기준입니다.');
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
        default:flow_action($j,$action,$k,$d,$actor);
    }
    if(in_array($action,['source','decide','ai'],true))flow_refresh($j,$k,$action);
    flow_event($j,$actor,$action,$k);
    fq_put($j,$pilot);$jobs[$id]=$j;
    return fq_view($jobs,$j,$pilot);
}

