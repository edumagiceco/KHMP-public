<?php
declare(strict_types=1);
function nextPeriods(array $d):array{
    $r=$d['result'];$span=pilotPeriod($r['period']??'');$seen=[];$rows=[];$errors=[];
    foreach($r['status']??[] as $src){
        $name=trim($src['plant']??'');$raw=trim($src['period']??'');$p=pilotPeriod($raw);
        $norm=$p['normalized']??'';
        $why=[];
        if($name===''||$name==='-')$why[]='제출처 누락';
        elseif(isset($seen[$name]))$why[]='중복 제출처';
        $seen[$name]=1;
        if($raw===''||$raw==='-')$why[]='기간 누락';
        elseif(!$p['valid'])$why[]=$p['type'];
        elseif($norm!==($span['normalized']??''))$why[]='기간 불일치';
        if($why)$errors[]=$name.' '.implode(', ',$why);
        $rows[]=['name'=>$name,'raw'=>$raw,'standard'=>$norm,'status'=>$why?implode(', ',$why):$p['type']];
    }
    if(in_array($d['edition']??'',['원본 회신','1차 합성 정정','2차 합성 정정'],true)&&count($rows)!==12)$errors[]='제출처 12곳 대조 필요';
    return compact('rows','errors');
}
function nextFollow($state,$when,$pilot):array{
    $end=gmdate('Y-m-d',strtotime($when.' UTC')+($pilot?30:1)*86400+32400);
    $list=[];
    foreach($state['followups']??[] as $f){
        $left=(int)round((strtotime($f['due'])-strtotime(date('Y-m-d')))/86400);
        $f['status']=!empty($f['closed'])?'확인 완료':($left<0?'기한 경과':($left===0?'오늘 도래':($left<=7?'7일 이내':'예정')));
        $f['collision']=empty($f['closed'])&&$f['due']>=$end;
        $list[]=$f;
    }
    return ['until'=>$end,'list'=>$list];
}
function nextPublicFollow(array $list):array{
    return array_map(fn($x)=>array_intersect_key($x,array_flip(['id','due','owner','closed','kind','status','collision'])),$list);
}
function nextThread($prior,$s,$v,$event):array{
    $log=$prior['incidents']??[];
    $after=array_column($s['tickets'],null,'code');$before=array_column($prior['tickets']??[],null,'code');
    foreach(array_unique(array_merge(array_keys($before),array_keys($after))) as $key){
        $a=$after[$key]??null;$b=$before[$key]??null;
        if($a===$b&&empty($s['accepted']))continue;
        $label=match(true){
            !$a=>isset($s['resolved'][$key])?'정정 해소':'비교 범위 이탈',
            !$b&&isset($log[$key])=>'재발·재등장',
            !$b=>'최초 발견',
            !empty($s['accepted'])=>'예외 인정',
            default=>$a['stage']
        };
        $log[$key][]=['v'=>$v,'at'=>date('Y-m-d H:i'),'stage'=>$label,'owner'=>$a['who']??$b['who']??'','event'=>$event];
    }
    return $log;
}
function nextUpdate($s,$old,$data){
    foreach(['comments','followups','cohort','taskName','person','carry','parent','incidents','times','created'] as $k)if(isset($old[$k]))$s[$k]=$old[$k];
    foreach($s['comments']??[] as $i=>$c)if(empty($c['confirmed'])){
        $s['comments'][$i]['answer']=t3line($data['answers'][$c['id']]??$c['answer'],350);
    }
    return $s;
}
function nextCaseMeta($s,$summary,$stage,$pilot){
    $follow=nextFollow($s,gmdate('Y-m-d H:i:s'),$pilot);
    $summary['next']=['follow'=>nextPublicFollow($follow['list']),'until'=>$follow['until'],
        'unanswered'=>count(array_filter($s['comments']??[],fn($c)=>empty($c['answer']))),
        'owners'=>array_values(array_unique(array_filter(array_column($s['tickets'],'who')))),
        'cohort'=>$s['cohort']??'이전 실습','taskName'=>$s['taskName']??'기존 사례','person'=>$s['person']??'미분류',
        'times'=>$s['times']??[],'due'=>$s['reviewDue']??'','reviewWait'=>$stage==='검토 요청',
        'initial'=>count($s['tickets'])+count($s['resolved']??[]),'seen'=>count($s['incidents']??[]),
        'failures'=>$s['ai']['failures']??[],'created'=>$s['created']??''];
    return $summary;
}
function nextCarry($state,$in,$why){
    $pending=array_values(array_filter($state['tickets'],fn($t)=>$t['stage']!=='대조 완료'||empty($t['who'])||mb_strlen($t['note'])<4));
    $new=t3Reset($state,true);
    unset($new['delta'],$new['reviewDue']);
    $new['carry']=['why'=>$why,'memo'=>$state['memo']??'','priorException'=>$state['exception']??'',
      'choice'=>$in['carry']??'reference','pending'=>array_column($pending,'ref'),
      'previousFollow'=>$state['follow']??''];
    if(($in['carry']??'')==='tasks')foreach($state['tickets'] as $i=>$t)
        if(in_array($t,$pending,true))$new['tickets'][$i]=$t;
    $new['changes']=['재개 · '.$why];$new['times']=[];
    return $new;
}
function nextPolicy(array $f):string{
    if(!$f['o'])return !empty($f['n'])?'예외 사유 검토·기록 보관':'기록 보관·인계';
    $actions=[];
    foreach($f['items'] as [$type,$step]){
        if($step==='대조 완료')continue;
        $actions[]=match($step){'회신 접수'=>'회신 대조','정정 요청'=>'회신 여부 확인','근거 부족'=>'근거 보완',default=>'제출자료 확인'};
    }
    return implode('·',array_unique($actions));
}
function nextReviewFacts(array $s):array{
    $classes=[];$answered=0;$confirmed=0;
    foreach($s['comments']??[] as $c){
        $classes[]=match(true){
            (bool)preg_match('/기한|일자|기간/u',$c['text'])=>'기간 확인',
            (bool)preg_match('/근거|출처|자료/u',$c['text'])=>'근거 확인',
            (bool)preg_match('/누락|오류/u',$c['text'])=>'누락 대조',
            default=>'기타 보완'
        };
        $answered+=(int)(mb_strlen(trim($c['answer']))>=4);$confirmed+=(int)!empty($c['confirmed']);
    }
    return ['유형'=>array_count_values($classes),'지적'=>count($classes),'답변'=>$answered,'검토자확인'=>$confirmed];
}
function nextFailure($trail):array{
    $errors=[];
    foreach($trail as $v){
        foreach($v['rules'] as $field=>$msg)$errors[]=match($field){'refs'=>'근거 부족','judge'=>'검증 형식 오류',default=>'작성 규칙 위반'};
        if($v['cross'])$errors[]='규칙·모델 불일치';
        if($v['judge']['result']==='hold')$errors[]='독립 검증 보류';
    }
    return array_count_values($errors);
}
function nextTime($x){
    $t=[];foreach(['active','wait','review','edit','ai'] as $key)$t[$key]=max(0,min(31536000,(int)($x[$key]??0)));
    return $t;
}
function nextSetup($in,$uid,$pilot){
    $mode=$in['cohort']??'교육 실습';
    require_demo(in_array($mode,['교육 실습','자동시험','현업 실증'],true)&&($mode!=='현업 실증'||($pilot&&$pilot[0]!=='T')),'현업 실증은 참여자 전용 키가 필요합니다.');
    if($pilot&&$pilot[0]==='T')$mode='자동시험';
    $task=$in['taskName']??'분기 취합';
    require_demo(in_array($task,['분기 취합','정정 대조','보고 작성','검토 인계'],true),'비교 과제를 확인하세요.');
    return ['cohort'=>$mode,'taskName'=>$task,'person'=>$pilot??('방문-'.substr($uid,0,6)),'times'=>nextTime([])];
}
