<?php
declare(strict_types=1);
// Both requests are limited to the published synthetic snapshot. Exclude human corrections and comments.
function px_ai_call(string $id,string $model,array $props,string $prompt,array $input,string $step,string $task='research'):array{
    $payload=['model'=>$model,'store'=>false,'max_completion_tokens'=>950,'messages'=>[
        ['role'=>'system','content'=>$task==='team3'?$prompt:$prompt.' 한국어로 필드마다 한 문장, 백 자 이내. 기사 번호는 전용 필드만 사용. 문장에 숫자, 영문 약어, 가격 예측, 성능 비교와 구매 권고를 쓰지 마세요.'],
        ['role'=>'user','content'=>encode_data($input)]],
        'response_format'=>['type'=>'json_schema','json_schema'=>['name'=>$task==='team3'?'team3_admin':'market_brief','strict'=>true,'schema'=>[
        'type'=>'object','additionalProperties'=>false,'properties'=>$props,'required'=>array_keys($props)]]]];
    $receipt=reserve_usage('all',cfg()['calls_day'],[$task,$id,$step,$model]);
    ignore_user_abort(true);
    try{
        $res=research_transport('chat/completions',$payload,$receipt,$model);
        $choice=$res['choices'][0]??[];
        require_demo(($choice['finish_reason']??'')==='stop','AI 결과 미완료. 비용 내역을 확인하세요.');
        $v=json_decode($choice['message']['content']??'',true);
        require_demo(is_array($v)&&count($v)===count($props),'AI 응답 형식 오류');
        foreach($props as $key=>$spec){
            $x=$v[$key]??null;
            if(($spec['type']??'')==='array'){
                require_demo(is_array($x)&&array_is_list($x)&&($task==='team3'||count($x)>0)&&count($x)<=($task==='team3'?200:8),'근거 목록 형식을 확인하세요.');
                foreach($x as $ref)require_demo(is_string($ref)&&in_array($ref,$spec['items']['enum'],true),'근거 밖의 출처입니다.');
                continue;
            }
            require_demo(is_string($x)&&(!isset($spec['enum'])||in_array($x,$spec['enum'],true)),'출처 또는 판정 오류');
        }
        [,,,,,,, $upper]=cost_units($res['model']??$model,$res['usage']??[]);
        return [$v,$res['usage']['total_tokens']??null,$upper];
    }finally{cost_close($receipt);}
}
function t1_ai(array $facts,string $id,array $in,array $db,array $fields):array{
    $cfg=cfg();require_demo($cfg['mode']==='api'&&($in['consent']??false)===true&&($in['calls']??0)===2,'작성 및 검증 2회 동의 필요');
    wk_safeguard($db);
    [$scope,$digest]=wk_source($db,$fields);
    $model=assigned_model('research',$in);
    $verify=$model==='gpt-6.1-terra'?'gpt-6-luna':'gpt-6.1-terra';
    $ids=array_keys($scope['articles']);
    if(!$ids){
        // Use original synthetic prices only. Never export a human-entered price.
        $orig=t1_database();$k=$fields['target'];$month=$fields['month'];
        $series=array_values(array_filter($orig['months'][$k],fn($r)=>$r[0]<=$month));
        $current=array_values(array_filter($db['months'][$k],fn($r)=>$r[0]<=$month));
        $scope['prices']=array_map(fn($r)=>[$r[0],$r[1]],array_slice($series,-2));
        $match=array_map(fn($r)=>[$r[0],$r[1]],array_slice($current,-2));
        if($scope['prices']!=$match){
            unset($scope['prices']);
            $scope['direction']=$match[1][1]<=>$match[0][1];
            $scope['mode']='승인 합성값의 방향만 설명. direction 양수는 상승, 음수는 하락, 영은 보합. 수치와 원인은 보류.';
        }
        if(isset($scope['prices']))$scope['mode']='내장 합성 원본 가격 요약';
        $ids=['PRICE'];
    }
    $digest=hash('sha256',encode_data($scope));
    reserve_usage('visitor-'.owner_id(),$cfg['runs_session']);
    $ref=['type'=>'string','enum'=>$ids];$txt=['type'=>'string'];
    $schema=['summary'=>$txt,'counter'=>$txt,'question'=>$txt,'main'=>$ref,'opposing'=>$ref,'ask'=>$ref];
    foreach($ids as $key)$schema['use_'.$key]=['type'=>'string','enum'=>['핵심','보조','반대','동일 사건','시점 차이','관련성 부족']];
    [$a,$tk,$cost]=px_ai_call($id,$model,$schema,
      '합성 시장자료 검토자다. mode에 맞춰 summary에 사실 요약, counter에 반대 근거 또는 한계, question에 확인 질문을 쓴다. 각각의 대표 출처는 main, opposing, ask에 고른다. 모든 자료의 사용 이유를 use_ 항목에 분류한다. 가능한 경우 서로 다른 직접 근거를 우선한다. 기사 없는 경우 가격 방향만 요약하고 변동 원인은 보류한다. 참고 자료를 당월 발생으로 쓰지 않는다. 예정과 확정, 정정 공지를 엄격히 구별한다.', $scope,'1조 사건 분석');
    [$b,$tk2,$cost2]=px_ai_call($id,$verify,['result'=>['type'=>'string','enum'=>['ok','hold']],'reason'=>$txt,'ref'=>$ref],
      '별도 검토자다. 문장별 출처가 원문을 지지하는지 확인한다. 범위 확대, 예정의 확정, 반대 내용 누락이나 근거 없는 인과는 hold로 보류한다. 자료 범위 안의 신중한 해석은 ok. reason에는 핵심 검증 사유, ref에는 관련 출처를 고른다.', ['sources'=>$scope,'candidate'=>$a],'1조 독립 검증');
    $ok=$b['result']==='ok';$lines=[];
    foreach([[$a['summary'],$a['main']],[$a['counter'],$a['opposing']],[$a['question'],$a['ask']],[$b['reason'],$b['ref']]] as [$v,$ref]){
        if(!wk_safe_line($v)){$v='수치나 단정적 표현을 다시 확인하세요.';$ok=false;}
        $lines[]='['.$ref.'] '.$v;
    }
    if(isset($scope['direction'])&&preg_match($scope['direction']>0?'/하락|감소/u':($scope['direction']<0?'/상승|증가/u':'/상승|하락/u'),$a['summary']))$ok=false;
    $usage=[];
    foreach($ids as $key)$usage[$key]=$a['use_'.$key];
    foreach([$a['main'],$a['opposing'],$a['ask']] as $key)if(in_array($usage[$key],['시점 차이','관련성 부족'],true))$ok=false;
    return [$model,$lines,$tk!==null&&$tk2!==null?$tk+$tk2:null,$cost===null||$cost2===null?null:$cost+$cost2,$ok?'검증 통과':'검증 보류',$usage,$verify,$digest];
}
function wk_safe_line(string $v):bool{
    return preg_match('/[가-힣]/u',$v)&&mb_strlen($v)<=175&&!preg_match('/[\p{N}%$<>\x00-\x1f]|모형|모델|적중|오차|더 잘 맞|성능|매수|매도|구매해야|반드시 상승|확실히 하락/u',$v);
}

