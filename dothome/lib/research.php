<?php
declare(strict_types=1);
require_once __DIR__.'/analysis.php';
require_once __DIR__.'/research_engine.php';
require_once __DIR__.'/research_news.php';
require_once __DIR__.'/briefing_export.php';

function research_db():void {
    try {query_db('SELECT id FROM ai4pm_research LIMIT 0');}
    catch (PDOException $e) {
        if ($e->getCode()!=='42S02')throw $e;
        db()->exec(file_get_contents(__DIR__.'/research.sql'));
    }
}
function research_read(string $id):array {
    require_demo((bool)preg_match('/^[0-9a-f]{24}$/D',$id),'보고서 번호를 확인하세요.');
    $v=query_db('SELECT snapshot FROM ai4pm_research WHERE id=? AND owner_id=? AND updated>NOW()-INTERVAL 1 DAY',[$id,owner_id()])->fetchColumn();
    require_demo(is_string($v),'이 세션에서 읽을 수 없는 조사 기록입니다.',404);
    $job=json_decode($v,true,32,JSON_THROW_ON_ERROR);
    if($job['state']==='ready'&&!isset($job['markers'])){
        research_check($job);
    }
    return $job;
}
function research_save(array $j,bool $create=false):void {
    if(in_array($j['state'],['ready','approved'],true)){
        $j['stats']=research_public($j)['stats'];
    }
    $params=[$j['state'],encode_data($j),$j['id'],owner_id()];
    if($create) {
        require_demo(query_db('SELECT COUNT(*) FROM ai4pm_research WHERE owner_id=?',[owner_id()])->fetchColumn()<80,
            '보고서함이 가득 찼습니다. 필요한 파일을 내려받고 초기화하세요.');
        query_db('INSERT INTO ai4pm_research(state,snapshot,id,owner_id) VALUES(?,?,?,?)',$params);
    } else {
        query_db('UPDATE ai4pm_research SET state=?,snapshot=?,updated=NOW() WHERE id=? AND owner_id=?',$params);
    }
}
function research_public(array $j):array {
    if(in_array($j['state'],['ready','approved'],true)){
        $warningCopy=brief_can_hold($j);
        if(!$warningCopy&&in_array('fail',array_column($j['checks'],'state'),true)){
            $j['proof']=['error'=>'근거 검사 보류 · 본문을 수정한 뒤 파일을 다시 검사하세요.'];
        }else{
            try{
                briefing_hwpx($j,$proof,$warningCopy);
                $j['proof']=$proof;
            }catch(BriefingMismatch $e){
                $j['proof']=['error'=>$e->getMessage(),'missing'=>$e->missing];
            }catch(Throwable $e){
                $j['proof']=['error'=>$e instanceof InvalidArgumentException?$e->getMessage():'문서 검사에 실패했습니다. 다시 확인하세요.'];
            }
        }
    }
    if(isset($j['proof'])){
        $original=array_column($j['originalClaims']??$j['claims'],'text','id');
        $reviewed=array_column($j['decisions']??[],'state');
        $j['stats']=[
            'autoTotal'=>$j['review']['initial']??0,'autoResolved'=>$j['review']['resolved']??0,
            'autoChanged'=>count($j['review']['changes']??[]),'reviewCalls'=>$j['review']['calls']??0,
            'checked'=>isset($j['proof']['missing'])?count($j['claims']):0,
            'lost'=>count(array_intersect($j['proof']['missing']??[],array_column($j['claims'],'id'))),
            'total'=>count($j['claims']),
            'changed'=>count(array_filter($j['claims'],fn($c)=>($original[$c['id']]??null)!==$c['text'])),
            'reviewed'=>count(array_intersect($reviewed,['확인 완료','오탐 확인'])),
            'false'=>count(array_keys($reviewed,'오탐 확인',true))
        ];
    }
    return array_filter($j,static fn($k)=>!str_starts_with((string)$k,'_'),ARRAY_FILTER_USE_KEY);
}
function research_identity(array &$j):void {
    $j['id']=bin2hex(random_bytes(12));
    $j['version']='R-'.strtoupper(substr($j['id'],0,7));
    $j['created']=date('Y-m-d H:i:s');
}
function research_start(array $data):array {
    $isApi=($data['mode']??'')==='api';
    require_demo(in_array($data['mode']??'',['api','examples'],true),'실행 모드를 확인하세요.');
    $c=cfg();
    if ($isApi)require_demo($c['mode']==='api' && ($data['consent']??false)===true,'유료 조사 동의 및 서버 설정을 확인하세요.',403);
    require_demo(in_array($data['audience']??'', ['실무자','부서장','경영진'],true) && in_array($data['pages']??0,[1,2,5],true),'대상과 분량을 확인하세요.');
    $j=['mode'=>$data['mode'],'audience'=>$data['audience'],'pages'=>$data['pages'],
        'state'=>'running','stage'=>0,'calls'=>0,'excluded'=>0,'removed'=>0,'rejected'=>0,'reason'=>'','revision'=>'','summary'=>'',
        'sources'=>[],'claims'=>[],'checks'=>[],'events'=>[],'analysis'=>[],'impact'=>[],'diff'=>[],'steps'=>[],
        'model'=>$isApi?assigned_model('research',$data):'공개 사례','retryable'=>false];
    research_identity($j);
    if ($isApi) {
        $j['topic']=research_string($data['topic']??'',200,3);
        $j['region']=research_string($data['region']??'',32);
        $j['field']=research_string($data['field']??'',32);
        $j['from']=$data['from']??''; $j['to']=$data['to']??'';
        require_demo(research_date($j['from'])&&research_date($j['to']) && $j['from']<=$j['to'] && $j['to']<=date('Y-m-d') &&
            strtotime($j['to'])-strtotime($j['from'])<90*86400,'오늘까지 최대 90일 범위로 지정하세요.');
        require_demo(!preg_match('/https?:|sk-[a-z0-9_-]{15,}|[\w.-]+@[\w.-]+/i',$j['topic'].$j['field'].$j['region']),'공개 조사 주제만 입력하세요. 주소와 비밀 정보는 제외하세요.');
    } else $j+=['topic'=>'글로벌 원자력 연료시장 주요 동향','field'=>'원자력 연료시장','region'=>'글로벌','from'=>'2026-11-30','to'=>'2026-12-13'];
    if (!empty($data['uxc'])) {
        $u=$data['uxc'];
        $j['_pdf']=research_pdf($u,$j['to']);
        $j['uxc']=array_intersect_key($u,array_flip(['title','date','hash']));
    }
    if (!empty($data['previous'])) {
        $previous=research_read($data['previous']);
        require_demo($previous['state']==='approved','이전 승인본을 선택하세요.');
        $j['previous']=$previous['id'];$j['previousTitle']=$previous['version'].' · '.$previous['topic'];
        $j['_priorIndex']=research_index($previous);
    }
    $engines=$isApi?['AI 검색','규칙','AI','AI','AI','규칙']:['공개 사례','규칙','예시','예시','예시','규칙'];
    foreach(['자료 조사','정보 정리','시장 분석','업무 영향','보고서 작성','근거 검증'] as $i=>$name)
        $j['steps'][]=['name'=>$name,'engine'=>$engines[$i],'state'=>$i===0?'running':'pending','summary'=>'','seconds'=>0];
    if($isApi&&in_array($data['reviewMode']??'',['standard','deep','case'],true)){
        $j['reviewMode']=$data['reviewMode'];
        if($j['reviewMode']==='case'){
            require_demo(empty($data['uxc'])&&empty($data['previous']),'사례 검증은 공개 자료만 사용합니다.');
            $case=require __DIR__.'/review_case.php';
            $j=array_replace($j,$case);
            foreach($j['steps'] as $i=>&$step){
                $step['engine']='기존 검토본';$step['state']=$i===5?'running':'done';$step['summary']='기존 공개 검토본에서 불러왔습니다.';
            }
            unset($step);
            $j['stage']=5;
        }
    }
    if(isset($data['startToken']))$j['cursor']=bin2hex(random_bytes(12));
    if ($isApi) reserve_usage('visitor-'.owner_id(),$c['runs_session']);
    research_save($j,true);
    return $j;
}
// The quota, receipt and in-flight state must be committed together.
function research_reserve(array &$j,string $label,string $model,bool $real,bool $review=false):?string {
    $saved=$j;
    try{
        return reserve_usage('all',cfg()['calls_day'],$real?
            ['research',cost_code('research',$j['id']),$label,$model]:null,
            static function($receipt)use(&$j,$review,$label){
                ++$j['calls'];
                if($review)++$j['review']['calls'];
                $j['_busy']=true;$j['_receipt']=$receipt;$j['_lastStep']=$label;
                research_save($j);
            });
    }catch(Throwable $e){$j=$saved;throw $e;}
}
function research_advance(array &$j,array $data,?callable $transport=null,?array $indexes=null):void {
    $idx=$j['stage'];$live=$j['mode']==='api';
    if($idx===6&&$j['state']==='running'&&isset($j['review'])){
        review_step($j,$transport,$indexes);return;
    }
    require_demo($j['state']==='running' && $idx<6,'종료된 조사입니다.');
    $start=microtime(true);
    $step=&$j['steps'][$idx];
    $combined=$idx===3 && !empty($j['_combined']);
    $assembling=$idx===4 && isset($j['_draft']);
    $external=$live && !$assembling && in_array($idx,[0,2,3,4],true);
    if($idx===1){
        $ids=$data['excludedIds']??[];
        require_demo(is_array($ids) && array_is_list($ids) && count($ids)<=11 && !array_diff($ids,array_column($j['sources'],'id')),'선택한 출처를 확인하세요.');
        require_demo(is_array($data['includeIds']??[]),'기사 목록을 확인하세요.');
        research_include($j,$data['includeIds']??[],$ids);
        $j['_removedUrls']=array_column(array_filter($j['sources'],fn($s)=>in_array($s['id'],$ids,true)),'url');
        research_group($j,$ids);
    }
    try {
        if($external) {
            $c=cfg();
            $c['model']=run_model($j['model']);
            require_demo($c['mode']==='api' && $j['calls']<5,'서버 설정 또는 실행 한도를 확인하세요.');
            require_demo(empty($j['_busy']),'직전 요청이 중단됐습니다. 재시도하려면 상태를 확인하세요.');
            $pool=[];
            if($idx===0) {
                $bodies=$indexes??research_download_indexes();
                $pool=research_candidates($j,$bodies);
                $j['coverage']=[];$j['collectedAt']=date('Y-m-d H:i:s');
                foreach(RESEARCH_NEWS as $key=>$url){
                    $org=research_url($url)[1]??$key;
                    $count=count(array_filter($pool,fn($row)=>$row['org']===$org));
                    $j['coverage'][$org]=empty($bodies[$key])?'목록 조회 실패':($count?'후보 '.$count.'건':'기간 내 후보 미확인 · 목록 형식 확인');
                }
                $j['candidateCount']=count($pool);
                require_demo((bool)$pool,'지정 발행처에서 기간 내 발표를 확인하지 못했습니다. AI 요청 전 멈췄습니다. 기간을 넓히거나 잠시 뒤 다시 시도하세요.');
            }
            $task=$combined?array_replace($j,['stage'=>4]):$j;
            $payload=$idx===0?research_select_payload($j,$pool):research_prompt($task);
            $receipt=research_reserve($j,$combined?'업무 영향·초안':$step['name'],$c['model'],$transport===null);
            try{
                $response=$transport===null?research_transport('chat/completions',$payload,$receipt,$j['model']):$transport('chat/completions',$payload);
            }finally{cost_close($receipt);}
            unset($j['_busy']);
        }
        if ($idx===0) {
            if ($live) {
                $found=research_selected($pool,$response,$j['candidates']);
                foreach ($found as &$record)$record['basis']='발표 제목';
                unset($record);
                $step['engine']='웹 조회 + AI 선별';
                $j['method']='newsroom';
            }
            else $found=research_examples();
            foreach ($found as $i=>$row) $j['sources'][]=$row+['id'=>sprintf('S%02d',$i+1)];
            $pdf=$j['_pdf']??[];
            array_push($j['sources'],...$pdf);unset($j['_pdf']);
            $summary=(!empty($pool)?'발표 목록 '.count($pool).'건 중 ':'').'공개 자료 '.count($found).'건 · PDF 발췌 '.count($pdf).'건'.($j['rejected']?' · 기간·출처 등 제외 '.$j['rejected'].'건':'');
        } elseif ($idx===1) {
            if (($j['method']??'')==='newsroom' && $transport===null) research_enrich($j['sources']);
            $summary='사건·문단 '.count($j['events']).'개 · 중복 '.$j['excluded'].'건 통합 · 직접 제외 '.$j['removed'].'건';
        } elseif ($idx<5) {
            $rows=$assembling?$j['_draft']:($live?research_rows($response,$task):research_sample_rows($j));
            if ($combined){
                $j['_draft']=$rows;
                $rows=array_values(array_filter($rows,static fn($row)=>$row['type']==='확인사항'));
                require_demo(count($rows)>0,'업무 확인사항이 없어 검토가 필요합니다.');
                $step['engine']='AI 공동 생성';
                $j['steps'][4]['engine']='공동 초안 조립';
            }
            if($assembling)unset($j['_draft']);
            $key=[2=>'analysis',3=>'impact',4=>'claims'][$idx];
            if($idx===4) {
                foreach($rows as $i=>&$row)$row['id']=sprintf('C%02d',$i+1);
                unset($row);
            }
            $j[$key]=$rows;
            $summary=[2=>'시장 변화',3=>'업무 확인사항',4=>'출처가 연결된 문장'][$idx].' '.count($rows).'건';
        } else {
            if(($j['reviewMode']??'')==='case')research_enrich($j['sources']);
            $j['state']='ready';
            research_check($j);
            if(isset($j['reviewMode'])&&empty($j['recovery'])){
                review_begin($j);
                if($j['review']['phase']!=='done')$j['state']='running';
            }
            $failed=count(array_filter($j['checks'],fn($v)=>$v['state']==='fail'));
            $summary='검사 '.count($j['checks']).'건 · 보류 '.$failed.'건 · 원문 검토 필요';
        }
        $step['state']='done';$step['summary']=$summary;
        ++$j['stage'];
        if($j['stage']!==6) $j['steps'][$j['stage']]['state']='running';
    } catch (Throwable $ex) {
        unset($j['_busy']);
        $j['state']='held';
        $j['error']=$ex instanceof DemoProblem?$ex->getMessage():'이 단계의 응답을 해석하지 못했습니다.';
        $step['state']='held';$step['summary']=$j['error'];
        $j['retryable']=$external && $j['calls']+(int)($idx===0?4:5-$idx)<=5 && $ex->getCode()!==429;
    }
    $step['seconds']=round(microtime(true)-$start,3);
    research_save($j);
}
function research_action(string $action,array $data):array {
    research_db();
    $role=$data['role']??'';
    if ($action==='list'){
        $res=query_db('SELECT snapshot FROM ai4pm_research WHERE owner_id=? AND updated>NOW()-INTERVAL 1 DAY ORDER BY updated DESC,id LIMIT 80',[owner_id()]);
        $items=[];
        while ($raw=$res->fetchColumn()){
            $row=json_decode($raw,true);
            $meta=[];
            if(($data['desk']??false)===true&&!isset($row['uxc'])){
                $meta['index']=mb_substr(implode(' ',array_column($row['claims'],'text')),0,2000);
                $meta['publishers']=array_values(array_unique(array_column($row['sources'],'org')));
            }
            $items[]=$meta+array_intersect_key($row,array_flip(['id','topic','created','state','version','mode','stage','audience','summary','from','to','stats']))
                +['canHold'=>brief_can_hold($row),'blocked'=>in_array('fail',array_column($row['checks'],'state'),true)];
        }
        return ['items'=>$items];
    }
    if (in_array($action,['start','retry','revise'],true))
        require_demo(in_array($role,['통합 시연','작성자'],true),'작성자 역할을 확인하세요.',403);
    if($action==='start'){
        $token=$data['startToken']??null;
        if($token!==null){
            require_demo(is_string($token)&&preg_match('/^[a-f0-9]{32}$/D',$token),'작업 번호를 확인하세요.');
            if(isset($_SESSION['researchStart'][$token]))return research_public(research_read($_SESSION['researchStart'][$token]));
        }
        $created=research_start($data);
        if($token!==null){
            $_SESSION['researchStart'][$token]=$created['id'];
            $_SESSION['researchStart']=array_slice($_SESSION['researchStart'],-80,null,true);
        }
        return research_public($created);
    }
    $j=research_read($data['id']??'');
    if($action==='compare')return ['pairs'=>research_pairs(research_index(research_read($data['previous']??'')),research_index($j))];
    if ($action==='recover'){
        require_demo(in_array($role,['통합 시연','작성자'],true) && $j['state']==='held' && $j['mode']==='api' && $j['analysis'] && in_array($j['stage'],[3,4],true),'복구할 분석본이 없습니다.');
        if(($data['combined']??false)===true){
            require_demo($j['stage']===3 && $j['calls']<5,'남은 호출이 없습니다.');
            $j['_combined']=true;
            $j['recovery']='업무 영향과 초안을 한 번의 AI 요청으로 함께 작성했습니다. 출처와 확인할 질문을 대조하세요.';
        }else{
            $j['recovery']='기존 AI 시장 분석과 확인 항목만 정리한 부분 보고서입니다. 미완료 단계는 직접 확인하세요.';
            $j['_draft']=[];
            foreach(['analysis'=>'판단','impact'=>'확인사항'] as $field=>$type)foreach($j[$field] as $row)
                if(count($j['_draft'])<12)$j['_draft'][]=['type'=>$type,'text'=>$row['text'],'refs'=>$row['refs']];
            if($j['stage']===3){
                $j['steps'][3]['engine']='생략 · 미완료';
                $j['steps'][3]['state']='held';
                $j['stage']=4;
            }
            $j['steps'][4]['engine']='분석본 조립';
        }
        if(isset($j['cursor']))$j['cursor']=bin2hex(random_bytes(12));
        $j['retryable']=false;$j['error']='';$j['state']='running';$j['steps'][$j['stage']]['state']='running';
        $j['steps'][$j['stage']]['summary']='';
        research_save($j);return research_public($j);
    }
    if ($action==='status') {
        if(!empty($j['_busy'])&&$j['state']==='running'){
            if(!empty($j['_receipt'])){
                query_db("UPDATE ai4pm_cost_calls SET state='interrupted' WHERE request_id=? AND state='pending'",[$j['_receipt']]);
            }
            $j['interruption']=['step'=>$j['_lastStep']??'AI 요청','calls'=>$j['calls'],'time'=>date('Y-m-d H:i:s')];
        }
        if(!empty($j['_busy'])&&isset($j['review'])&&$j['stage']===6&&$j['state']==='running'){
            unset($j['_busy'],$j['_proposals']);
            $j['state']='ready';$j['review']['phase']='done';
            $j['review']['note']='검증 연결이 끊겼습니다. 자동 해소 없이 직접 검토하세요.';
            research_check($j);research_save($j);
        }
        if (!empty($j['_busy']) && $j['state']==='running') {
            unset($j['_busy']);
            $j['state']='held';$j['error']='이전 연결이 중단되었습니다. 저장된 단계에서 다시 시도하세요.';
            $j['steps'][$j['stage']]['state']='held';$j['steps'][$j['stage']]['summary']=$j['error'];
            $j['retryable']=$j['calls']+($j['stage']===0?4:5-$j['stage'])<=5;
            research_save($j);
        }
        return research_public($j);
    }
    if ($action==='step'){
        // Session lock serializes status/step. A late duplicate never advances
        // the next stage or reserves a second charge for this cursor.
        if(isset($j['cursor'])){
            require_demo(isset($data['cursor'])&&is_string($data['cursor']),'최신 화면에서 재개하세요.',409);
            if(!hash_equals($j['cursor'],$data['cursor']))return research_public($j);
            require_demo(empty($j['_busy']),'요청 처리 상태를 다시 확인하세요.',409);
            $j['cursor']=bin2hex(random_bytes(12));
        }
        ignore_user_abort(true);
        research_advance($j,$data);
        return research_public($j);
    }
    if ($action==='retry'){
        require_demo($j['state']==='held' && $j['retryable'],'새 조사를 시작하세요.');
        $j['retryable']=false;$j['error']='';$j['state']='running';$j['steps'][$j['stage']]['state']='running';
        $j['steps'][$j['stage']]['summary']='';
        research_save($j);
        return research_public($j);
    }
    require_demo(in_array($j['state'],['ready','approved'],true),'먼저 조사를 완료하세요.');
    if(in_array($action,['layout','decision'],true)){
        require_demo($j['state']==='ready'&&$j['revision']===($data['revision']??''),'최신 검토본을 다시 여세요.');
        if($action==='layout'){
            require_demo(in_array($role,['통합 시연','작성자'],true),'작성자 역할을 확인하세요.',403);
            $pins=$data['pins']??null;
            require_demo(is_array($pins)&&array_is_list($pins)&&count($pins)<=count($j['claims'])&&
                count(array_filter($pins,'is_string'))===count($pins)&&!array_diff($pins,array_column($j['claims'],'id')),'고정할 문장을 확인하세요.');
            require_demo(in_array($data['pages']??0,[1,2,5],true)&&in_array($data['audience']??'',['부서장','경영진','실무자'],true),'분량과 대상을 확인하세요.');
            $before=research_public($j)['proof'];
            $j['initialIndex']??=$before['index']??[];
            $j['pins']=array_values(array_unique($pins));
            $j['pages']=$data['pages'];$j['audience']=$data['audience'];
        }else{
            require_demo(in_array($role,['통합 시연','검토자'],true),'검토자 역할을 확인하세요.',403);
            research_check($j);
            $id=$data['checkId']??'';
            $state=$data['verdict']??'';
            require_demo(is_string($id)&&(array_column($j['checks'],'state','id')[$id]??'')==='warn'
                &&in_array($state,['추가 조사','확인 완료','오탐 확인'],true),'주의 항목과 조치 상태를 확인하세요.');
            require_demo(count($j['reviewTrail']??[])<100,'검토 이력 한도에 도달했습니다. 새 판본을 만드세요.');
            $item=['id'=>$id,'state'=>$state,'note'=>research_string($data['note']??'',180,4),'role'=>$role,'at'=>date('Y-m-d H:i:s')];
            $j['decisions'][$id]=$item;
            $j['reviewTrail'][]=$item;
        }
        research_check($j);
        research_save($j);
        return research_public($j);
    }
    if ($action==='revise'){
        $j['originalClaims']??=$j['claims'];
        $j['initialIndex']??=research_public($j)['proof']['index']??[];
        if(isset($j['review'])){
            $j['previousReview']=['version'=>$j['version'],'changes'=>$j['review']['changes'],'resolved'=>$j['review']['resolved']];
            unset($j['review']);
        }
        $j['decisions']=[];$j['reviewTrail']=[];
        $texts=$data['texts']??[];
        require_demo(is_array($texts) && array_is_list($texts) && count($texts)===count($j['claims']) && $texts!==array_column($j['claims'],'text'),'수정 사항을 확인하세요.');
        $j['parent']=$j['id'];$j['previous']=$j['id'];$j['previousTitle']=$j['version'].' · '.$j['topic'];
        $j['_priorIndex']=research_index($j);
        $j['reason']=research_string($data['reason']??'',240);
        $j['state']='ready';unset($j['approvedAt']);
        research_identity($j);
        foreach ($texts as $i=>$t)$j['claims'][$i]['text']=research_string($t,300,6);
        research_check($j);
        $j['steps'][5]['summary']='수정 후 재검증 · 보류 '.count(array_filter($j['checks'],fn($c)=>$c['state']==='fail')).'건';
        research_save($j,true);
        return research_public($j);
    }
    require_demo($j['revision']===($data['revision']??''),'최신 판본을 확인하세요.');
    research_check($j);
    $warningCopy=$action==='export'&&($data['warningCopy']??false)===true&&brief_can_hold($j);
    require_demo($warningCopy||!in_array('fail',array_column($j['checks'],'state'),true),'보류 문장을 수정하거나 경고 검토본을 선택하세요.');
    if ($action==='approve'){
        require_demo(!$j['unresolved'],'미결 주의 항목을 검토하세요. '.implode(', ',$j['unresolved']));
        require_demo($j['state']==='ready' && in_array($role,['통합 시연','검토자'],true) && ($data['ack']??false)===true,'검토자 원문 확인이 필요합니다.',403);
        $j['reason']=research_string($data['reason']??'',240);
        $j['state']='approved';$j['approvedAt']=date('Y-m-d H:i:s');
        research_check($j);
        briefing_hwpx($j);
        research_save($j);
        return research_public($j);
    }
    if ($action==='export'){
        require_once __DIR__.'/briefing_export.php';
        $bytes=briefing_hwpx($j,$verified,$warningCopy);
        header('X-AI4PM-Review: '.($warningCopy?'held':'normal'));
        header('X-AI4PM-Verified: '.$verified['sha256']);
        header('X-AI4PM-Pages: '.$verified['pages']);
        binary_response($bytes,'application/hwp+zip');
    }
    throw new DemoProblem('지원하지 않는 조사 요청입니다.',404);
}
