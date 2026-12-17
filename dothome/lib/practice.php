<?php
declare(strict_types=1);
require_once __DIR__.'/work.php';
function px_key(?string $pilot):string{
    return $pilot?'group-'.$pilot[0]:owner_id();
}
function px_read(?string $pilot):array{
    $key=px_key($pilot);
    try{$r=query_db('SELECT body FROM ai4pm_px WHERE scope=? AND expires>UTC_TIMESTAMP()',[$key])->fetchColumn();}
    catch(PDOException $ex){
        if($ex->getCode()!=='42S02')throw $ex;
        db()->exec('CREATE TABLE IF NOT EXISTS ai4pm_px(scope CHAR(64) PRIMARY KEY, seq INT NOT NULL, body MEDIUMTEXT NOT NULL, expires DATETIME NOT NULL, INDEX(expires))');
        $r=false;
    }
    if($r!==false)return json_decode($r,true,32,JSON_THROW_ON_ERROR);
    query_db('DELETE FROM ai4pm_px WHERE expires<=UTC_TIMESTAMP() LIMIT 100');
    $state=['seq'=>0,'edition'=>0,'releases'=>[['changes'=>[],'at'=>'배포 원본']],'pending'=>null,'reports'=>[],'links'=>[],'audit'=>[]];
    query_db('INSERT INTO ai4pm_px VALUES (?,0,?,UTC_TIMESTAMP()+INTERVAL '.($pilot?'30 DAY':'1 DAY').') ON DUPLICATE KEY UPDATE scope=scope',[$key,encode_data($state)]);
    return $state;
}
function px_save(?string $pilot,array $s):void{
    $old=$s['seq']++;$raw=encode_data($s);
    require_demo(strlen($raw)<1800000,'실증 이력 보관 한도입니다.');
    $ok=query_db('UPDATE ai4pm_px SET seq=seq+1,body=? WHERE scope=? AND seq=? AND expires>UTC_TIMESTAMP()',[$raw,px_key($pilot),$old]);
    require_demo($ok->rowCount()===1,'판본이 바뀌었습니다. 새로고침하세요.',409);
}
function px_clear():void{
    wk_housekeeping(owner_id());
    try{query_db('DELETE FROM ai4pm_px WHERE scope=?',[owner_id()]);}catch(PDOException $e){if($e->getCode()!=='42S02')throw $e;}
}
function px_apply(array &$db,array $changes):array{
    $db['modelStatus']='최신 · 합성 배포 원본';
    if(isset($changes['analysis'])){
        $candidate=wk_candidate();
        require_demo(hash_equals($changes['analysis'],$candidate['digest']),'분석 파일 지문 변경 · 재등록하세요.');
        foreach(['analysis','weeks','pred','models','rates','annual','lags'] as $part)$db[$part]=$candidate[$part];
        $db['modelStatus']='검증 완료 · Python 재처리본';
    }elseif(!empty($changes['weights'])||!empty($changes['prices'])){
        $db['modelStatus']='재계산 필요 · 통계는 배포 원본';
    }
    $delta=[];$counts=[];$signals=[];$old=0;$new=0;
    foreach($changes['weights']??[] as $rule=>$w)$db['rules'][$rule][3]=$w;
    $db['corrections']=$changes['notes']??[];
    // Team 1 02c_score_news: max weight per category, then signed sum.
    foreach($db['news'] as $id=>&$r){
        $cats=[];
        foreach(explode(',',$r[3]) as $rid)if($rid!==''){
            [, $cat,$sign,$weight]=$db['rules'][$rid];
            if(abs($cats[$cat]??0)<$weight)$cats[$cat]=$sign*$weight;
        }
        $v=round(array_sum($cats),3);$old+=$r[2];$new+=$v;
        if(abs($v-$r[2])>.0001){$delta[]=[$id,$r[2],$v];$signals[$r[9]]=($signals[$r[9]]??0)+$v-$r[2];}
        $r[2]=$v;
        $pos=max([0,...array_values($cats)])>0;$neg=min([0,...array_values($cats)])<0;
        foreach($r[6] as $seg){
            $key=$seg.$r[5];$counts[$key]??=[0,0,0];$counts[$key][0]++;
            if($pos&&!$neg)$counts[$key][1]++;
            if(!$pos&&$neg)$counts[$key][2]++;
        }
    }
    unset($r);
    if(!isset($changes['analysis']))foreach($db['weeks'] as &$w)$w[3]=round($w[3]+($signals[$w[0]]??0),3);
    unset($w);
    foreach($db['months'] as $target=>&$series){
        $seg=['정광'=>'u3o8','변환'=>'conv','농축'=>'swu'][mb_substr($target,0,2)];
        $prices=array_column($series,1,0);
        foreach($changes['prices'][$target]??[] as $month=>$v)$prices[$month]=$v;
        ksort($prices);$series=[];
        foreach($prices as $m=>$v)$series[]=[$m,$v,...($counts[$seg.$m]??[0,0,0])];
    }
    unset($series);
    return ['count'=>count($delta),'old'=>round($old,2),'new'=>round($new,2),'examples'=>array_slice($delta,0,12)];
}
function px_edit(array $db,array &$s,string $op,array $in,?string $pilot):void{
    require_demo(($in['seq']??null)===$s['seq'],'새로고침 후 재시도하세요.',409);
    $author=$pilot??'통합 시연';$release=$s['edition'];$changes=$s['releases'][$release]['changes'];
    if($op==='propose'){
        require_demo(!$pilot||$pilot[1]==='W','작성자만 변경 요청할 수 있습니다.',403);
        require_demo(!$s['pending'],'미결 요청을 먼저 처리하세요.');
        $type=$in['type']??'';$id=$in['key']??'';$v=$in['value']??null;
        require_demo(is_string($id)&&is_string($type),'식별자 오류');
        $memo=trim((string)($in['memo']??''));
        require_demo(mb_strlen($memo)>=3&&mb_strlen($memo)<=120&&!preg_match('/[<>\x00-\x1f]/u',$memo),'합성 자료의 변경 사유를 3~120자로 기록하세요.');
        $affected=[];
        if($type==='rule'){
            require_demo(isset($db['rules'][$id])&&is_numeric($v)&&$v>=0&&$v<=5,'규칙 값 오류');
            unset($changes['analysis']);
            $changes['weights'][$id]=round((float)$v,2);
        }elseif($type==='price'){
            $m=$in['month']??'';
            require_demo(isset($db['months'][$id])&&is_numeric($v)&&$v>0&&$v<=99999&&is_string($m),'관측값 오류');
            $ms=array_keys($changes['prices'][$id]??[]);$ms=array_unique([...$ms,...array_column($db['months'][$id],0)]);sort($ms);
            require_demo(in_array($m,$ms,true)||$m===date('Y-m',strtotime(end($ms).'-01 +1 month')),'기존 관측월이나 다음 달을 선택하세요.');
            wk_price($db,$changes,$id,$m,$v,$in);unset($changes['analysis']);
            $changes['prices'][$id][$m]=round((float)$v,2);
            $id.=' '.$m;
        }elseif($type==='event'){
            require_demo(in_array($id,array_column($db['news'],7),true),'사건 번호 오류');
            $changes['notes'][$id]=$memo;
        }elseif($type==='analysis'){
            $candidate=wk_candidate();
            require_demo($id===$candidate['digest'],'등록 대상 지문 오류');
            require_demo(empty($changes['prices'])&&empty(array_diff_key($changes['weights']??[],['R01'=>1])),'다른 가격·가중치 조합은 별도 Python 빌드가 필요합니다.');
            $changes['weights']=['R01'=>3];$changes['analysis']=$id;
        }elseif($type==='restore'){
            require_demo(ctype_digit($id)&&isset($s['releases'][$id]),'복원 판본 오류');
            $changes=$s['releases'][$id]['changes'];
        }else throw new DemoProblem('변경 유형 오류');
        [$diff,$stats]=wk_prepare($db,$s,$changes);
        foreach($s['reports'] as $rid=>$r)if(wk_touch($r,$diff))$affected[]=$rid;
        $s['pending']=compact('diff','type','id','memo','changes','affected','author','stats');
    }else{
        require_demo(!$pilot||$pilot[1]==='R','검토자만 승인 가능합니다.',403);
        $p=$s['pending'];require_demo(is_array($p),'변경 요청이 없습니다.');
        if($op==='approve'){
            $s['releases'][]=$p+['at'=>date('Y-m-d H:i:s'),'reviewer'=>$author];$s['edition']++;
        }
        $s['pending']=null;
    }
    $s['audit'][]=[$op,$author,date('Y-m-d H:i:s'),$s['edition']];
    px_save($pilot,$s);
}
function px_current(array $s,array $job):bool{
    $rev=$job['edition']??0;
    if($rev>$s['edition'])return false;
    foreach(array_slice($s['releases'],$rev+1) as $release){
        if(isset($release['diff'])){if(wk_touch($job,$release['diff']))return false;continue;}
        if($release['type']!=='event'||in_array($release['id'],$job['events']??[],true))return false;
    }
    return true;
}
function px_status(?string $pilot,array $market):bool{
    $s=px_read($pilot);
    $r=$s['reports'][$market['id']]??null;
    return $r&&$r['state']==='대조 완료'&&($market['rev']??-1)===$r['rev']&&px_current($s,$r);
}

