<?php
declare(strict_types=1);
function pilotScope(array $r):bool{
    $expected=["가람#1", "가람#2", "가람#3", "가람#4", "나래#1", "나래#2", "라온#1", "라온#2", "라온#3", "라온#4", "라온#5", "라온#6", "마루#1", "마루#2", "마루#3", "마루#4", "마루#5", "마루#6", "신가람#1", "신가람#2", "신다솜#1", "신다솜#2", "신마루#1", "신마루#2"];
    $names=array_column($r['units']??[],'unit');sort($names,SORT_STRING);
    return $names===$expected&&count($r['units'])===24&&($r['nSub']??0)===12&&($r['nPlants']??0)===12;
}
function pilotPeriod(string $range):array {
    $invalid=['q'=>'','type'=>'기간 형식 오류','valid'=>false];
    $range=preg_replace('/\s+/u','',str_replace(['년','월','일','부터','까지'],['.','.','','~',''],$range));
    $date='(\d{4}|\d{2})[.\/-](\d{1,2})[.\/-](\d{1,2})\.?';
    if(!preg_match('/^'.$date.'\s*[~∼〜–—-]\s*'.$date.'$/uD',trim($range),$m))return $invalid;
    $dates=[];
    foreach([1,4] as $i){
        $y=(int)$m[$i]+(strlen($m[$i])===2?2000:0);$mo=(int)$m[$i+1];$day=(int)$m[$i+2];
        if(!checkdate($mo,$day,$y))return array_replace($invalid,['type'=>'유효하지 않은 날짜']);
        $dates[]=new DateTimeImmutable(sprintf('%04d-%02d-%02d',$y,$mo,$day));
    }
    [$a,$b]=$dates;
    if($a>$b)return array_replace($invalid,['type'=>'시작일·종료일 역전']);
    $quarter=fn($d)=>$d->format('Y').'Q'.ceil((int)$d->format('n')/3);
    $q=$quarter($a);
    if($q!==$quarter($b))return ['q'=>$q.' ~ '.$quarter($b),'type'=>'복수 분기','valid'=>false];
    $full=(int)$a->format('j')===1&&((int)$a->format('n')%3)===1&&((int)$b->format('n')%3)===0&&$b->format('j')===$b->format('t');
    return ['normalized'=>$a->format('Y-m-d').' ~ '.$b->format('Y-m-d'),'q'=>$q,'type'=>$full?'전체 분기':'부분 기간','valid'=>true];
}
function pilotQuarter(string $range):string{return pilotPeriod($range)['q'];}
function pilotInputs($d){
    return array_intersect_key($d,array_flip(['source','engine','edition','result','settings','fc','tp','rq']));
}
function pilotSnapshot(array $d):bool{
    if(empty($d['archive'])||($d['engine']??'')!=='r61.20261220')return false;
    $bin=base64_decode($d['archive'],true);
    if(!$bin)return false;
    $snapshot=json_decode(@gzdecode($bin,10000000)?:'{}',true,90);
    return ($snapshot['inputs']??null)===pilotInputs($d)&&!empty($snapshot['forecast']['rows'])&&isset($snapshot['plan']['adj'],$snapshot['plan']['fuel']);
}
function pilotKey(array $issue,string $period):string {
    $type=preg_replace('/[\d,]+/u','',explode('(',$issue['msg']??'')[0]);
    return 'R-'.strtoupper(substr(hash('sha256',encode_data([pilotPeriod($period)['normalized']??$period,$issue['who']??'',$issue['where']??'',$issue['sheet']??'',$type])),0,10));
}
function pilotDate($v):string{
    if($v===''||$v===null)return '';
    require_demo(is_string($v)&&preg_match('/^(\d{4})-(\d\d)-(\d\d)$/D',$v,$m)&&checkdate((int)$m[2],(int)$m[3],(int)$m[1]),'요청일과 회신 기한을 확인하세요.');
    return $v;
}
function pilotMeta(array $s,$period):array{
    $d=json_decode($s['raw'],true,40,JSON_THROW_ON_ERROR);$r=$d['result'];$range=(string)($r['period']??'');
    $span=pilotPeriod($range);$q=$span['q'];$periodType=$span['type'];
    $mismatch=$period!==$q||$periodType!=='전체 분기';
    $periods=nextPeriods($d);
    $mixed=(bool)$periods['errors'];
    $dues=[];$open=0;$late=0;$missing=0;$waiting=0;
    foreach($s['tickets'] as $t){
        $done=$t['stage']==='대조 완료'&&trim($t['who'])!==''&&mb_strlen(trim($t['note']))>=4;
        if(!$done)$open++;
        if($t['stage']==='정정 요청')$waiting++;
        if(!$done&&($t['due']??'')!==''){$dues[]=$t['due'];if($t['due']<date('Y-m-d'))$late++;}
        if(!$done&&empty($t['who']))$missing++;
    }
    $edition=$d['edition']??'기존 자료';
    $fresh=($d['calculated']??false)&&($d['transferred']??false)&&pilotSnapshot($d);
    $complete=pilotScope($r);
    $total=count($s['tickets']);$fixed=count($s['resolved']??[]);
    $block=[];
    if(!$span['valid'])$block[]=$periodType.' · 한 분기의 정상 자료 필요';
    if($mixed)$block[]=implode(' / ',$periods['errors']);
    if(!empty($s['unbased']))$block[]='비교 기준 미확인 · 원본 12건을 먼저 취합하세요';
    if(!$complete)$block[]='기준 범위 불일치 · 12곳 및 24개 호기 확인';
    if($mismatch&&mb_strlen($s['reason']??'')<6)$block[]='자료 기간 차이 사유 6자 이상';
    if($open)$block[]='미처리 경고의 담당·대조 결과';
    if(($s['scope']??'행정')==='종합'&&!$fresh)$block[]='전망 다시 계산';
    if(($s['ai']['result']??'ok')!=='ok')$block[]='보류 문안 재검토';
    if($total&&empty($s['exception']))$block[]='잔여 경고 예외 검토 요청';
    $parts=[];foreach(pilotInputs($d) as $key=>$val)$parts[$key]=substr(hash('sha256',encode_data($val)),0,16);
    $hash=substr(hash('sha256',encode_data(pilotInputs($d))),0,16);
    $engine=$d['engine']??'이전 버전';
    $effects=$fresh?'결과 고정':'입력 변경 또는 이전 판본 · 재계산 필요';
    return compact('q','range','periods','periodType','mixed','mismatch','open','late','dues','missing','waiting','edition','fresh','complete','total','fixed','block','hash','parts','engine','effects');
}
function pilotRecord(array $s,?array $prior,string $period):array{
    $d=json_decode($s['raw'],true,40);$r=$d['result'];$range=(string)($r['period']??'');
    $old=$prior?json_decode($prior['raw'],true,40):null;
    $before=$old['result']??[];$oldMap=[];$newKeys=[];
    foreach($before['issues']??[] as $i=>$x)$oldMap[pilotKey($x,$before['period']??'')]=[$x,$prior['tickets'][$i]];
    $same=(pilotPeriod($before['period']??'')['normalized']??null)===(pilotPeriod($range)['normalized']??$range);
    $rank=['원본 회신'=>0,'1차 합성 정정'=>1,'2차 합성 정정'=>2];
    $from=$rank[$old['edition']??'']??-1;$to=$rank[$d['edition']??'']??-1;
    $revision=$from>=0&&$to>=$from&&$same&&pilotScope($r)&&pilotScope($before);
    $s['unbased']=$to>0&&(!$revision||($prior['unbased']??false));
    $s['resolved']=$revision?($prior['resolved']??[]):[];
    foreach($r['issues'] as $i=>$x){
        $code=pilotKey($x,$range);$newKeys[$code]=true;
        $s['tickets'][$i]['code']=$code;
        $s['tickets'][$i]['ref']=$oldMap[$code][1]['ref']??('W'.(1+array_search($code,array_values(array_unique(array_merge($prior['register']??[],array_keys($newKeys)))),true)));
        unset($s['resolved'][$code]);
    }
    $s['register']=array_values(array_unique(array_merge($prior['register']??[],array_keys($newKeys))));
    $changes=[];
    foreach($oldMap as $code=>[$x,$ticket]){
        if(isset($newKeys[$code]))continue;
        if($revision&&$to>$from){
            $s['resolved'][$code]=['issue'=>$x,'ticket'=>$ticket,'edition'=>$d['edition']];
            $changes[]="$code 오류 해소";
        }else $changes[]="$code 비교 범위 변경";
    }
    foreach($s['tickets'] as $t){
        $k=$t['code'];$prev=$oldMap[$k][1]??null;
        if(!$prev)$changes[]="$k 신규 경고";
        elseif($prev!=$t)$changes[]="$k ".$prev['stage'].' → '.$t['stage'].' (담당·기한·근거 포함)';
    }
    if($prior){
        $a=pilotInputs($old);$b=pilotInputs($d);
        foreach(['fc'=>'주기계획·전망','tp'=>'일정 설정','settings'=>'환경설정','rq'=>'회신 조건','result'=>'취합자료'] as $k=>$label)
            if(($a[$k]??null)!==($b[$k]??null))$changes[]=$label.' 변경 · 기존 문안 재확인';
    }
    if(($old['edition']??'')!==($d['edition']??''))$changes[]='자료 '.($old['edition']??'시작').' → '.($d['edition']??'기존 자료');
    if(($old['settings']['unitFix']??[])!=($d['settings']['unitFix']??[]))$changes[]='원표 수동 수정';
    if(($prior['memo']??'')!==$s['memo'])$changes[]='담당 의견 변경';
    if(($prior['reason']??'')!==$s['reason'])$changes[]='기간 사유 변경';
    if(($prior['scope']??'')!==$s['scope'])$changes[]='검토 범위 '.$s['scope'];
    $s['changes']=$changes;
    return $s;
}
