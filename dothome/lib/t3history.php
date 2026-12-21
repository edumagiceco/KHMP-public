<?php
declare(strict_types=1);
function t3Reset(array $s,bool $owners=false):array{
    foreach($s['tickets'] as &$t)$t=['who'=>$owners?$t['who']:'','stage'=>'미확인','note'=>'','sent'=>'','due'=>'']+array_intersect_key($t,['code'=>1,'ref'=>1]);
    unset($t,$s['benchmark'],$s['requestedEnd'],$s['endNote'],$s['ai'],$s['accepted'],$s['archivedFrom'],$s['frozen']);
    foreach(['memo','rating','edit','reason','exception','follow','reviewer','acceptedAt'] as $key)$s[$key]='';
    $s['seconds']=$s['baseline']=$s['satisfaction']=0;$s['scope']='행정';
    return $s;
}
function t3Delta(array $s,?array $old):array{
    if(!$old)return ['최초 제출'];
    $prior=array_column($old['tickets'],null,'code');$current=array_column($s['tickets'],null,'code');$diff=[];
    foreach($current as $code=>$x){
        if(!isset($prior[$code])){$diff[]="$code 신규";continue;}
        foreach(['stage'=>'처리','who'=>'담당','sent'=>'요청일','due'=>'기한','note'=>'근거'] as $k=>$label)
            if(($x[$k]??'')!==($prior[$code][$k]??''))$diff[]="$code $label ".($prior[$code][$k]??'-').' → '.($x[$k]??'-');
    }
    foreach(array_diff_key($prior,$current) as $key=>$x)$diff[]=$key.(isset($s['resolved'][$key])?' 정정 해소':' 범위 변경');
    foreach(['scope'=>'검토 범위','exception'=>'예외 사유','memo'=>'작성 의견','reason'=>'기간 사유','edit'=>'수정 의견'] as $k=>$name)
        if(($old[$k]??'')!==($s[$k]??''))$diff[]=$name.' 변경';
    if(($old['raw']??'')!==$s['raw'])$diff[]='자료판 변경';
    return $diff?:['직전 제출과 차이 없음'];
}
function t3Ledger(array $history,array $s):array{
    $records=[];$prior=null;$drafts=[];$seen=[];
    foreach($history as $h){
        if($h['event']==='검토 요청')$prior=$h['state'];
        foreach($h['state']['tickets'] as $t){
            if(!isset($t['code']))continue;
            $line=$t['stage'].' / '.($t['who']?:'미지정').' / '.($t['note']?:'근거 대기');
            if(($seen[$t['code']]??'')!==$line)$records[]='v'.$h['v'].' '.$t['code'].' '.$line;
            $seen[$t['code']]=$line;
        }
        foreach($h['state']['resolved']??[] as $k=>$x)if(($seen[$k]??'')!=='해소'){
            $records[]='v'.$h['v'].' '.$k.' '.$x['edition'].' 해소';$seen[$k]='해소';
        }
    }
    return ['events'=>$records,'delta'=>t3Delta($s,$prior)];
}
function t3ReviewHistory(array $history):array{
    return array_filter($history,fn($h)=>in_array($h['event'],['검토 요청','검토 완료','보완 요청'],true));
}
function t3SummaryHistory(array $h):array{
    return array_values(array_map(fn($x)=>array_diff_key($x,['state'=>1,'frozen'=>1]),$h));
}
function t3Trends(array $history):array{
    $series=[];
    foreach($history as $h){
        $a=$h['state']['ai']??null;
        if(!$a||empty($a['usage']['calls']))continue;
        $k=$a['version']??$h['v'];
        $series[$k]=['period'=>substr($history[$k]['date']??'이전 기록',0,7),'model'=>$a['mode'],'judgment'=>$a['result'],'retry'=>(int)($a['quality']['revised']??false),'rating'=>$h['state']['rating']??''];
    }
    return array_values($series);
}
