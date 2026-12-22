<?php
declare(strict_types=1);
function cy_end($stage):bool{return in_array($stage,['종결','대체 종결','사유 종결','취소'],true);}
function cy_req($kind):string{
    return ['시장근거'=>'발표 주체·기사별 발췌·재인용 확인','구매'=>'조건표·문안 대조 결과','대장'=>'행별 원장·정산 확인','판독'=>'원본과 변경 셀 대조','성과'=>'측정 기준 확인','면담'=>'회신 또는 후속 조치','주기검토'=>'합성 주기계획 인수 및 예외 대조','후속'=>'미결 항목별 회신 확인','묶음'=>'선택 대장별 확인'][$kind]??'결과 확인';
}
function cy_persons($ids,$allowed):array{
    require_demo(is_array($ids)&&array_is_list($ids)&&count($ids)<=12,'참여자 선택 오류');
    foreach($ids as $id)require_demo(is_string($id)&&in_array($id,$allowed,true),'권한 그룹과 참여자 확인',403);
    return array_values(array_unique($ids));
}
function cy_ready($r):bool{return !array_diff($r['required']??[],array_keys($r['votes']??[]));}
function cy_visible($r,$uid):bool{
    return $uid===$r['writer']||$uid===$r['receiver']||in_array($uid,$r['required']??[],true)||in_array($uid,$r['cc']??[],true);
}
function cy_related($rows){
    $map=[];
    foreach($rows as $a){
        $v=end($a['events']);
        foreach(array_unique(array_filter(array_merge([$a['parent'],$a['previous']??'',$a['replacedBy']??''],$a['parents']??[]))) as $id)
            $map[$id][]=['id'=>$a['id'],'kind'=>$a['kind'],'stage'=>$a['stage'],'result'=>$a['result']??'','why'=>$a['correction']??(cy_end($a['stage'])?$v['memo']:''),'time'=>$v['time'],'valid'=>$a['valid']];
    }
    foreach($rows as &$r)$r['related']=$map[$r['id']]??[];
    return $rows;
}
function cy_event(array &$r,array &$event,string $op,array $in,string $uid,array $peers):?string{
    $owner=$uid===$r['writer'];$stage=$r['stage'];$valid=relay_valid($r,$uid);
    if(in_array($op,['cancel','retire','replace'],true)){
        require_demo($owner&&!cy_end($stage),'담당 발신자만 정리 가능합니다.',403);
        if($op==='cancel')return '취소';
        require_demo(!$valid,'유효한 업무는 정상 처리하거나 취소하세요.');
        if($op==='retire')return '사유 종결';
        $target=relay_text($in['target']??'',15);
        $raw=query_db('SELECT snapshot FROM ai4pm_pass WHERE id=? AND writer=? AND expires>UTC_TIMESTAMP()',[$target,$uid])->fetchColumn();
        $new=$raw?json_decode($raw,true):null;
        require_demo($new&&$target!==$r['id']&&$new['kind']===$r['kind']&&relay_valid($new,$uid)&&!in_array($new['stage'],['취소','사유 종결','대체 종결'],true),'동일 유형의 유효한 대체 업무를 지정하세요.');
        $event['target']=$r['replacedBy']=$target;return '대체 종결';
    }
    require_demo($valid&&!cy_end($stage),'상위 변경·만료 또는 종결된 업무입니다.',409);
    if(in_array($op,['agree','disagree'],true)){
        require_demo(in_array($uid,$r['required']??[],true)&&$stage==='검토 중'&&!isset($r['votes'][$uid]),'미응답 필수 검토자만 판정 가능합니다.',403);
        if($r['order']==='순차'){
            $pending=array_values(array_diff($r['required'],array_keys($r['votes'])));
            require_demo($pending[0]===$uid,'앞선 검토가 남았습니다.',409);
        }
        if($op==='disagree')return '반려';
        $r['votes'][$uid]=$event['memo'];return $stage;
    }
    if(in_array($op,['accept','finish','close'],true))require_demo(cy_ready($r),'필수 검토가 남아 있습니다.',409);
    if($op==='assign')require_demo(!in_array($in['to']??'',array_merge($r['required']??[],$r['cc']??[]),true),'참조·필수 검토자는 담당자를 겸할 수 없습니다.');
    if($op==='finish'){
        require_demo(($in['checked']??false)===true,'유형별 처리 항목을 확인하세요.');
        $event['proof']=relay_text($in['proof']??'',180,4);
        $event['condition']=cy_req($r['kind']);
    }
    if($op==='close'){
        $prior=array_values(array_filter($r['events'],fn($x)=>($x['op']??'')==='finish'));
        require_demo(!empty(end($prior)['proof'])&&($in['verified']??false)===true,'최종 결과물과 근거 확인이 필요합니다.');
    }
    return null;
}
function cy_start(&$r,$in,$peers,$pilot){
    $rest=array_diff($peers,[$r['receiver']]);
    if($r['kind']==='면담')$rest=[];
    $r['required']=cy_persons($in['reviewers']??[],$rest);
    $r['checksBy']=[];
    foreach($r['required'] as $who)$r['checksBy'][$who]=relay_text($in['checksBy'][$who]??cy_req($r['kind']),100,4);
    $r['cc']=cy_persons($in['cc']??[],array_diff($rest,$r['required']));
    $r['order']=fq_choice($in['order']??'병렬',['순차','병렬']);$r['votes']=[];
    $r['cohort']=$pilot&&$pilot[0]==='T'?'시험':fq_choice($in['cohort']??($pilot?'시험':'실습'),$pilot?['실습','시험','현업 실증']:['실습']);
}
