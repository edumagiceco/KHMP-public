<?php
declare(strict_types=1);

function wk_source(array $db,array $fields):array{
    // No comments, manual values, attachments or free-form client fields are copied to the provider.
    require_demo($db['schema']==='T1-S7'&&isset($db['version']),'합성 판본 확인 실패');
    $k=$fields['target'];$month=$fields['month'];$seg=['정광'=>'u3o8','농축'=>'swu','변환'=>'conv'][mb_substr($k,0,2)];
    $src=[];$events=[];$press=[];$signals=[];
    foreach(array_unique($fields['articles']) as $id){
        $r=$db['news'][$id];
        require_demo($r[5]<=$month,'기준월 이후 기사');
        $direct=$r[5]===$month&&in_array($seg,$r[6],true);
        $src[$id]=['role'=>$direct?'직접':'참고','date'=>$r[0],'press'=>$r[8],'event'=>$r[7],'text'=>$db['texts'][$r[1]],'notice'=>$db['official'][$id]??null,'corrected'=>isset($db['corrections'][$r[7]])];
        if($direct){
            $events[$r[7]]=1;$press[$r[8]]=1;
            if($r[2]!=0)$signals[$r[2]>0?'pos':'neg']=1;
        }
    }
    $n=count(array_filter($src,fn($x)=>$x['role']==='직접'));
    $mode=match(true){
      !$src=>'가격 사실 요약',!$n=>'참고 기사 요약', $n===1=>'단일 사건 요약', count($events)===1=>'동일 사건 대조',
      count($press)===1=>'단일 매체 비교',count($signals)>1=>'상반 신호 검토',default=>'복수 사건 분석'};
    $scope=['mode'=>$mode,'target'=>$k,'period'=>$month,'articles'=>$src];
    return [$scope,hash('sha256',encode_data($scope))];
}
function wk_deps(array $d,array $fields):array{
    $k=$fields['target'];$month=$fields['month'];$deps=[];$kind=$fields['kind'];
    if($kind!=='뉴스'){
        foreach($d['months'][$k] as $r)if($r[0]<=$month)$deps[]='price:'.$k.' '.$r[0];
    }
    foreach($fields['articles'] as $aid){
        $row=$d['news'][$aid];$deps[]='event:'.$row[7];
        foreach(explode(',',$row[3]) as $rule)if($rule)$deps[]='rule:'.$rule;
    }
    $seg=['정광'=>'u3o8','농축'=>'swu','변환'=>'conv'][mb_substr($k,0,2)];
    foreach($d['news'] as $r){
        if(!in_array($seg,$r[6],true)||$r[5]>$month||($kind==='뉴스'&&$r[5]!==$month))continue;
        foreach(explode(',',$r[3]) as $rule)if($rule)$deps[]='rule:'.$rule;
    }
    if(in_array($kind,['모형','종합'],true))$deps[]='analysis:'.$k;
    return array_values(array_unique($deps));
}
function wk_touch(array $r,array $diff):bool{
    if(!isset($r['deps']))return true;
    return (bool)array_intersect($diff,$r['deps']);
}
function wk_compare(array $raw,array $before,array $after):array{
    $stats=px_apply($after,$after['_patch']??[]);
    $diff=[];$count=0;$examples=[];$sum=0;$fields=[];
    foreach($before['news'] as $id=>$row){
        $sum+=$row[2];$v=$after['news'][$id][2];
        if(abs($v-$row[2])>.00001){++$count;if($count<=12)$examples[]=[$id,$row[2],$v];}
    }
    foreach($after['rules'] as $id=>$rule)if(abs($rule[3]-$before['rules'][$id][3])>.00001)$diff[]='rule:'.$id;
    foreach($after['months'] as $k=>$rows){
        $old=array_column($before['months'][$k],1,0);$new=array_column($rows,1,0);
        foreach(array_unique([...array_keys($old),...array_keys($new)]) as $m)if(($old[$m]??null)!=($new[$m]??null)){
            $diff[]="price:$k $m";$fields[]=[$k,$m,$old[$m]??'신규',$new[$m]??'삭제'];
        }
    }
    $a=$before['corrections']??[];$b=$after['corrections']??[];
    foreach(array_unique([...array_keys($a),...array_keys($b)]) as $ev)if(($a[$ev]??null)!==($b[$ev]??null))$diff[]='event:'.$ev;
    if(($before['_analysis']??'')!==($after['_patch']['analysis']??''))foreach(array_keys($raw['models']) as $k)$diff[]='analysis:'.$k;
    return [$diff,['count'=>$count,'old'=>round($sum,2),'new'=>$stats['new'],'examples'=>$examples,'prices'=>$fields,'cumulative'=>$stats['count']]];
}
function wk_prepare(array $db,array $s,array $changes):array{
    $before=$db;$oldPatch=$s['releases'][$s['edition']]['changes'];$prev=px_apply($before,$oldPatch);
    $before['_analysis']=$oldPatch['analysis']??'';
    $after=$db;$after['_patch']=$changes;
    [$diff,$stats]=wk_compare($db,$before,$after);
    $stats['previous']=$prev['count'];
    require_demo(count($diff)>0,'현재 승인본과 변경 내용이 같습니다.');
    return [$diff,$stats];
}
function wk_price(array $db,array $changes,string $k,string $month,mixed $v,array $in):void{
    $unit=str_starts_with($k,'정광')?'$/lb':(str_starts_with($k,'변환')?'$/kgU':'$/SWU');
    require_demo(($in['unit']??null)===$unit&&($in['currency']??null)==='USD','지표 단위 또는 통화 불일치');
    require_demo(is_numeric($v)&&is_finite((float)$v)&&$v>=.01&&abs(round((float)$v,2)-$v)<1e-8,'소수 둘째 자리까지 유효한 가격을 입력하세요.');
    $current=array_replace(array_column($db['months'][$k],1,0),$changes['prices'][$k]??[]);
    ksort($current);$prior=$current[$month]??end($current);
    require_demo($month<=date('Y-m')&&preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D',$month),'기준월 오류');
    require_demo(abs($v/$prior-1)<=.3||($in['large']??false)===true,'30% 초과 변화 · 이상값 확인 후 요청하세요.');
}


function wk_candidate(bool $brief=false):array{
    $file=__DIR__.'/recomputed.json.gz';$digest=hash_file('sha256',$file);
    if($brief)return ['digest'=>$digest,'recipe'=>'R01 × 3 · 1조 02c, 03, 06, 07, 08'];
    $v=json_decode(gzdecode(file_get_contents($file)),true,18,JSON_THROW_ON_ERROR);
    require_demo($v['schema']==='T1-S7'&&$v['validation']===[292,0]&&count($v['news'])===9000&&$v['quality']['annual']===[120,120]&&$v['rules']['R01'][3]==3,'Python 결과 검산 오류');
    foreach($v['models'] as $k=>$models)foreach($models as $h=>$m){
        $z=t1_score($v,$k,$h,'2100-12');
        require_demo($z&&abs($z['rmse_full']-$m['rmse_full'])<1e-8&&$z['n_oos']===$m['n_oos'],'모형 검증 오류');
    }
    $v['digest']=$digest;return $v;
}
function wk_safeguard(array $db):void{
    $file=__DIR__.'/team1.json.gz';
    require_demo(hash_equals($db['version'],substr(hash_file('sha256',$file),0,16)),'배포 판본이 달라졌습니다.');
    $trusted=json_decode(gzdecode(file_get_contents($file)),true,18,JSON_THROW_ON_ERROR);
    foreach(['texts','official','topics'] as $k)require_demo($trusted[$k]===$db[$k],'외부 전송 대상 지문 불일치');
}
function wk_memory_rules(array $state):array{
    return array_slice(array_values(array_filter($state['lessons']??[],fn($r)=>$r['active'])), -10);
}


function wk_schema():void{
    static $ready=false;if($ready)return;
    try{query_db('SELECT id FROM ai4pm_wk_backup LIMIT 0');}
    catch(PDOException $x){
        if($x->getCode()!=='42S02')throw $x;
        foreach([
          'doc(scope CHAR(64),id CHAR(13),author VARCHAR(12),target VARCHAR(30),status VARCHAR(30),edition INT,rev INT,body MEDIUMTEXT,stamp DATETIME,expires DATETIME,PRIMARY KEY(scope,id),INDEX(expires))',
          'source(scope CHAR(64),id CHAR(13),article CHAR(6),event VARCHAR(16),purpose VARCHAR(50),PRIMARY KEY(scope,id,article),INDEX(scope,event))',
          'edit(scope CHAR(64),id CHAR(13),rev INT,actor VARCHAR(12),body TEXT,PRIMARY KEY(scope,id,rev))',
          'backup(scope CHAR(64),id CHAR(13),rev INT,digest CHAR(64),body MEDIUMTEXT,expires DATETIME,PRIMARY KEY(scope,id,rev),INDEX(expires))'
        ] as $def)db()->exec('CREATE TABLE IF NOT EXISTS ai4pm_wk_'.$def.' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    }
    $ready=true;
}
function wk_housekeeping(?string $key=null):void{
    wk_schema();
    $test=$key===null?'expires<=UTC_TIMESTAMP()':'scope=?';
    $args=$key===null?[]:[$key];
    foreach(['source','edit'] as $t)query_db("DELETE a FROM ai4pm_wk_$t a JOIN ai4pm_wk_doc b ON a.scope=b.scope AND a.id=b.id WHERE b.$test",$args);
    foreach(['doc','backup'] as $t)query_db("DELETE FROM ai4pm_wk_$t WHERE $test",$args);
}
function wk_index(?string $pilot,array $job,array $data,string $actor):void{
    $scope=px_key($pilot);$id=$job['id'];$rev=count($job['history']);$body=encode_data($job);
    $days=$pilot?30:1;
    if(!$rev){
        query_db("INSERT INTO ai4pm_wk_doc VALUES(?,?,?,?,?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP()+INTERVAL $days DAY)",[$scope,$id,$actor,$job['fields']['target'],$job['state'],$job['edition'],0,$body]);
        foreach($job['fields']['articles'] as $aid){
            query_db('INSERT INTO ai4pm_wk_source VALUES(?,?,?,?,?)',[$scope,$id,$aid,$data['news'][$aid][7],$job['usage'][$aid]??'참고']);
        }
    }else{
        $n=query_db('UPDATE ai4pm_wk_doc SET rev=?,status=?,body=?,stamp=UTC_TIMESTAMP() WHERE scope=? AND id=? AND rev=?',[$rev,$job['state'],$body,$scope,$id,$rev-1]);
        require_demo($n->rowCount()===1,'보고서 판본 충돌',409);
        query_db('INSERT INTO ai4pm_wk_edit VALUES(?,?,?,?,?)',[$scope,$id,$rev,$actor,encode_data(end($job['history']))]);
    }
    query_db("INSERT INTO ai4pm_wk_backup VALUES(?,?,?,?,?,UTC_TIMESTAMP()+INTERVAL $days DAY)",[$scope,$id,$rev,hash('sha256',$body),$body]);
}
function wk_restore(array $in,?string $pilot):array{
    $id=$in['backup']??'';
    require_demo(is_string($id)&&(!$pilot||$pilot[1]==='W'),'본인 작성본만 복원할 수 있습니다.',403);
    $row=query_db('SELECT b.body,b.digest FROM ai4pm_wk_backup b JOIN ai4pm_wk_doc d ON b.scope=d.scope AND b.id=d.id WHERE b.scope=? AND b.id=? AND d.author=? AND b.expires>UTC_TIMESTAMP() ORDER BY b.rev DESC LIMIT 1',[px_key($pilot),$id,$pilot??'방문자'])->fetch();
    require_demo($row&&hash_equals($row['digest'],hash('sha256',$row['body'])),'백업 없음 또는 지문 불일치');
    return json_decode($row['body'],true,30,JSON_THROW_ON_ERROR);
}
function wk_usage(array $db,array $fields):array{
    $out=[];$seen=[];
    foreach($fields['articles'] as $id){
        $r=$db['news'][$id];$k=$fields['target'];
        $direct=$r[5]===$fields['month']&&in_array(['정광'=>'u3o8','농축'=>'swu','변환'=>'conv'][mb_substr($k,0,2)],$r[6],true);
        $out[$id]=isset($seen[$r[7]])?'동일 사건':($direct?'직접 근거':'참고 자료');$seen[$r[7]]=true;
    }
    return $out;
}

