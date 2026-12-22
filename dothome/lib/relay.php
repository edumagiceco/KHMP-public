<?php
declare(strict_types=1);
require_once __DIR__.'/quarterdesk.php';
require_once __DIR__.'/cycle.php';
require_once __DIR__.'/docflow.php';

function relay_text(mixed $v,int $n=180,int $min=1):string {
    require_demo(is_string($v)&&mb_strlen(trim($v))>=$min&&mb_strlen($v)<=$n&&!preg_match('/[<>\x00-\x08]/u',$v),'값·사유 길이와 특수문자를 확인하세요.');
    return trim($v);
}
function relay_fields(array $a,array $fields):array{
    $out=[];
    foreach($fields as $k){
        $v=$a[$k]??null;
        require_demo(is_string($v)||is_int($v),'필수 항목 누락 · '.$k);
        $out[$k]=relay_text((string)$v,240);
    }
    return $out;
}
function relay_source(string $ref,string $uid,bool $owner):?array{
    if(!preg_match('/^(QD-[A-F0-9]{10})-V(\d+)$/D',$ref,$m))return null;
    $scope=strlen($uid)===4?$uid:null;
    qd_start($scope);
    $row=query_db('SELECT body FROM ai4pm_qdesk WHERE ref=? AND owner=? AND expires>UTC_TIMESTAMP()',[$m[1],qd_scope($scope)])->fetchColumn();
    if(!$row)return null;
    $j=json_decode($row,true);
    if(($owner&&$scope&&$j['writer']!==$uid)||$j['rev']!==(int)$m[2]||$j['state']!=='수신 완료'||!$j['draft']['ok'])return null;
    return $j;
}
function relay_body(array $v,string $text):void{
    $text=preg_replace(['~\bQuantity\s*:?\s*([0-9,]+)\s*(?:pcs|units)\b~i','~\bQuantity\b~i','~\bDeadline\b~i','~\bDelivery date\b~i','~\bCurrency\b~i','~(20\d\d)년\s*(\d{1,2})월\s*(\d{1,2})일~u'],['수량 $1개','수량','마감일','인도일','통화','$1-$2-$3'],$text);
    $patterns=['수량'=>'수량\s*[:：]?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*개','통화'=>'통화\s*[:：]?\s*([A-Za-z]{3})','마감일'=>'(?:제출\s*)?마감일?\s*[:：]?\s*(20\d\d[-./]\d{1,2}[-./]\d{1,2})','인도일'=>'인도일\s*[:：]?\s*(20\d\d[-./]\d{1,2}[-./]\d{1,2})'];
    foreach($patterns as $key=>$re){
        $count=preg_match_all('~'.$re.'(?=\s*(?:$|[·;|]|수량|마감|제출|통화|인도일))~um',$text,$matches);
        require_demo($count>0&&$count===substr_count($text,$key==='마감일'?'마감':$key),'본문 표기 미확인 · '.$key);
        foreach($matches[1] as $a){
            $value=$key==='통화'?strtoupper($a):($key==='수량'?str_replace(',','',$a):vsprintf('%04d-%02d-%02d',preg_split('~[-./]~',$a)));
            require_demo($value===$v[$key],'본문 불일치 · '.$key);
        }
    }
}
function pass_date($v):string{
    require_demo(is_string($v)&&preg_match('/^20\d\d-\d\d-\d\d$/D',$v)&&date('Y-m-d',strtotime($v)?:0)===$v,'기한을 확인하세요.');
    return $v;
}
function complete_stage($stage):bool{return in_array($stage,['인수 완료','처리 중','결과 제출','종결'],true);}
function relay_payload(string $kind,array $a,string $uid):array{
    if($kind==='주기검토'){
        $v=relay_fields($a,['업무번호','판본','일정','조건','연계행','차이','점검','검토의견']);
        require_demo(preg_match('/^[a-f0-9-]{36}$/D',$v['업무번호'])===1,'합성 업무 번호 확인');
        foreach(['일정','조건','연계행','차이','점검'] as $key)require_demo(preg_match('/^[0-9]{1,6}$/D',$v[$key])===1,'합성 건수 확인');
        require_demo((int)$v['연계행']>0,'연계 자료 확인');
        $v['검토의견']=relay_text($v['검토의견'],180,4);
        $v['미결목록']=['3조 인수본과 연계 '.$v['연계행'].'행 대조'];
        if((int)$v['차이'])$v['미결목록'][]='반영 차이 '.$v['차이'].'건 처리 근거';
        if((int)$v['점검'])$v['미결목록'][]='점검 '.$v['점검'].'건 대조 근거';
        return $v;
    }
    if($kind==='시장근거'){
        require_once __DIR__.'/research.php';
        $catalog=research_examples();$items=$a['items']??[];
        require_demo(is_array($items)&&array_is_list($items)&&count($items)>=1&&count($items)<=4,'공개 발췌 1~4건을 선택하세요.');
        $v=['공개출처'=>[]];
        foreach($items as $i){
            require_demo(is_int($i)&&isset($catalog[$i])&&!in_array($i,$v['공개출처'],true),'자료번호 또는 중복 확인');
            $src=$catalog[$i];$v['공개출처'][]=$i;
            $v['자료 '.($i+1)]=$src['date'].' / '.$src['org'].' / '.$src['text'].' / '.$src['url'];
        }
        return $v;
    }
    if($kind==='구매'){
        $v=relay_fields($a,['수량','통화','마감일','인도일','단위','사유']);
        foreach(['마감일','인도일'] as $k)require_demo((bool)preg_match('/^20\d\d-\d\d-\d\d$/D',$v[$k])&&date('Y-m-d',strtotime($v[$k])?:0)===$v[$k],'날짜 오류');
        require_demo($v['마감일']<=$v['인도일']&&preg_match('/^[1-9]\d{0,5}$/D',$v['수량'])&&preg_match('/^[A-Z]{3}$/D',$v['통화'])&&$v['단위']==='개','구매 조건·단위 오류');
        require_demo(is_array($a['문안']??null)&&array_is_list($a['문안'])&&count($a['문안'])===7,'필수 문안 7개 필요');
        $v['본문']=relay_text($a['본문']??'',5000);relay_body($v,$v['본문']);
        $v['문안']=array_map(fn($x)=>relay_text($x,220,4),$a['문안']);
        return $v;
    }
    if($kind==='묶음'){
        $items=$a['rows']??null;
        require_demo(is_array($items)&&array_is_list($items)&&count($items)>=2&&count($items)<=10,'2~10개 대장을 선택하세요.');
        $v=['미결목록'=>[]];
        foreach($items as $item){
            $row=relay_payload('대장',$item,$uid);
            require_demo(str_starts_with($row['원본'],'직접 입력 / '),'연결 대장은 원 인수본을 유지해 별도 인계하세요.');
            $key=$row['대장'].' / '.$row['분기'].' V'.$row['판본'];
            require_demo(!isset($v[$key]),'중복 대장입니다.');
            $v[$key]=implode(' · ',array_map(fn($k)=>$k.' '.$row[$k],array_keys($row)));
            $v['미결목록'][]=$key;
        }
        return $v;
    }
    if($kind==='대장'){
        $v=relay_fields($a,['대장','판본','분기','단위','기초','계획','실적','소요','원본','사유','대조액','청구액']);
        require_demo((bool)preg_match('/^20\d\dQ[1-4]$/D',$v['분기'])&&$v['단위']==='개','일치하는 분기와 단위를 확인하세요.');
        foreach(['기초','소요','판본','계획','실적','대조액','청구액'] as $k)require_demo((bool)preg_match('/^\d{1,12}$/D',$v[$k]),'대장 수치 확인');
        return $v;
    }
    if($kind==='판독')return relay_fields($a,['UNIT','PERIOD','COUNT','DAYS','변경','출처']);
    if($kind==='면담'){
        require_demo(($a['공유']??'')==='승인','공유를 먼저 승인하세요.');
        return relay_fields($a,['공유','인물','근거','질문','답변','조치']);
    }
    if($kind==='성과')return relay_fields($a,['업무','사례','기존분','개선분','수정','누락']);
    if($kind==='후속'){
        $v=relay_fields($a,['업무번호','판본','다음분기','후속','기한']);
        $row=query_db('SELECT version,period,payload FROM ai4pm_t3v WHERE job=? AND owner=?',[$v['업무번호'],$uid])->fetch();
        require_demo($row&&(int)$row['version']===(int)$v['판본']&&preg_match('/^20\d\dQ[1-4]$/D',$v['다음분기'])&&$v['다음분기']>$row['period'],'본인 최신 업무와 다음 분기를 확인하세요.');
        $yr=(int)substr($row['period'],0,4);$qt=(int)substr($row['period'],-1);
        $next=($yr+($qt===4?1:0)).'Q'.($qt%4+1);
        require_demo($v['다음분기']===$next&&preg_match('/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/D',$v['기한'])&&date('Y-m-d',strtotime($v['기한'])?:0)===$v['기한']&&$v['기한']>=date('Y-m-d'),'다음 분기와 유효 기한을 확인하세요.');
        $history=json_decode(gzuncompress($row['payload']),true,40,JSON_THROW_ON_ERROR);
        $state=end($history)['state'];$pending=[];
        foreach($state['tickets'] as $i=>$t)if($t['stage']!=='대조 완료'||trim($t['who'])===''||mb_strlen(trim($t['note']))<4)$pending[]=($t['ref']??'W'.($i+1)).' '.$t['stage'].' '.($t['due']??'');
        foreach($state['comments']??[] as $c)if(empty($c['answer']))$pending[]=$c['id'].' 미답변';
        foreach($state['followups']??[] as $f)if(empty($f['closed']))$pending[]=$f['id'].' 미종결 예외 '.($f['due']??'');
        $v['미결목록']=$pending;
        $v['후속']=count($pending).'건 · '.implode(' / ',$pending);
        return $v;
    }
    throw new DemoProblem('업무 구분 오류',422);
}
function relay_valid(array $r,string $uid,bool $existingLink=false):bool{
    $sup=df_version($r['id']);
    if($sup&&$sup['phase']==='final'&&(!$existingLink||df_impacted($r['id'])))return false;
    if($r['parent']&&df_impacted($r['parent']))return false;
    if($r['basis']!==''&&!relay_source($r['basis'],$uid,false))return false;
    if($r['kind']==='후속'){
        $v=end($r['events'])['data'];
        $now=query_db('SELECT version FROM ai4pm_t3v WHERE job=? AND owner=?',[$v['업무번호'],$r['writer']])->fetchColumn();
        if((int)$now!==(int)$v['판본'])return false;
    }
    if($r['parent']){
        $p=query_db('SELECT rev,stage,snapshot FROM ai4pm_pass WHERE id=? AND expires>UTC_TIMESTAMP()',[$r['parent']])->fetch();
        if(!$p||!complete_stage($p['stage'])||(json_decode($p['snapshot'],true)['acceptedRev']??(int)$p['rev'])!==$r['parentRev'])return false;
    }
    return true;
}
function relay_action(string $op,array $in,?string $pilot):array{
    $uid=$pilot??owner_id();
    $ids=array_values(require __DIR__.'/field_ids.php');
    $peers=$pilot?array_values(array_filter($ids,fn($p)=>$p!==$uid&&$p[0]===$uid[0])):[];
    db()->exec("CREATE TABLE IF NOT EXISTS ai4pm_pass(id CHAR(15) PRIMARY KEY,writer CHAR(64),receiver CHAR(64),rev INT,stage VARCHAR(18),snapshot MEDIUMTEXT,stamp DATETIME,expires DATETIME,INDEX(writer),INDEX(receiver),INDEX(expires)) ENGINE=InnoDB");
    query_db('DELETE FROM ai4pm_pass WHERE expires<=UTC_TIMESTAMP() LIMIT 50');
    if($pilot){
        db()->exec("CREATE TABLE IF NOT EXISTS ai4pm_pass_archive(id CHAR(15) PRIMARY KEY,writer CHAR(4),snapshot MEDIUMTEXT,expires DATETIME,INDEX(expires)) ENGINE=InnoDB");
        query_db('DELETE FROM ai4pm_pass_archive WHERE expires<=UTC_TIMESTAMP() LIMIT 60');
    }
    df_schema();
    $scope='(writer=? OR receiver=?) AND expires>UTC_TIMESTAMP()';
    $visible=$scope;$args=[$uid,$uid];
    if($pilot){
        $visible="(writer=? OR receiver=? OR JSON_CONTAINS(snapshot,JSON_QUOTE(?),'$.required') OR JSON_CONTAINS(snapshot,JSON_QUOTE(?),'$.cc')) AND expires>UTC_TIMESTAMP()";
        $args=[$uid,$uid,$uid,$uid];
    }
    if($op==='list'){
        $rows=[];
        $q=query_db("SELECT snapshot,expires FROM ai4pm_pass WHERE $visible ORDER BY stamp DESC,id",$args);
        while($entry=$q->fetch()){
            $r=json_decode($entry['snapshot'],true);$r['valid']=!in_array($r['stage'],['사유 종결','대체 종결','취소'],true)&&relay_valid($r,$uid);
            $r['ledgerCurrent']=$r['kind']==='구매'&&(!isset($r['patch'])||$r['stage']==='종결')&&relay_valid($r,$uid,true);
            $r['supersession']=df_version($r['id'])?:null;
            $r['impact']=$r['parent']?df_impacted($r['parent']):null;
            $r['editable']=df_options($r['kind'],end($r['events'])['data']);
            $r['condition']=cy_req($r['kind']);
            $r['unread']=($r['events'][count($r['events'])-1]['who']!==($pilot??'방문 실습')&&df_seen($uid,$pilot,$r['id'])<$r['rev']);
            $r['until']=date('Y-m-d H:i',strtotime($entry['expires'].' UTC'));
            $rows[]=$r;
        }
        $backups=$pilot?query_db('SELECT id,expires FROM ai4pm_pass_archive WHERE writer=? ORDER BY expires DESC',[$uid])->fetchAll():[];
        df_overview($rows);$rows=cy_related($rows);
        require_once __DIR__.'/research.php';
        $catalog=$pilot?research_examples():[];
        return compact('rows','peers','backups','catalog');
    }
    if($op==='restoreArchive'){
        require_demo((bool)$pilot,'실증 전용',403);
        $b=query_db('SELECT snapshot FROM ai4pm_pass_archive WHERE writer=? AND id=? AND expires>UTC_TIMESTAMP()',[$uid,relay_text($in['id'],15)])->fetchColumn();
        require_demo((bool)$b,'접근할 보관본이 없습니다.',403);
        return ['restored'=>json_decode($b,true)];
    }
    if($op==='package'){
        $blob=query_db("SELECT snapshot FROM ai4pm_pass WHERE id=? AND $visible",[relay_text($in['id']??'',15),...$args])->fetchColumn();
        require_demo((bool)$blob,'열람 권한이 없습니다.',403);
        $doc=json_decode($blob,true);
        require_demo($doc['rev']===($in['rev']??null)&&in_array($doc['stage'],['종결','결과 제출'],true),'판본 확인 필요',409);
        $doc['supersession']=df_version($doc['id'])?:null;
        df_download($doc);
    }
    if($op==='seenAll'){
        foreach(array_slice($in['items']??[],0,150) as $row){
            $n=query_db("SELECT rev FROM ai4pm_pass WHERE id=? AND $visible",[$row['id'],...$args])->fetchColumn();
            if($n&&(int)$n===($row['rev']??0))df_mark($uid,$pilot,$row['id'],(int)$n);
        }
        return ['ok'=>true];
    }
    if($op==='seen'){
        $id=relay_text($in['id']??'',15);
        $num=query_db("SELECT rev FROM ai4pm_pass WHERE id=? AND $visible",[$id,...$args])->fetchColumn();
        require_demo($num&&(int)$num===($in['rev']??0),'알림이 변경됐습니다.',409);
        df_mark($uid,$pilot,$id,(int)$num);return ['id'=>$id,'rev'=>(int)$num,'stage'=>'읽음'];
    }
    $memo=relay_text($in['memo']??'',180,4);
    db()->beginTransaction();
    try{
    $create=$op==='send';$custom=null;
    if($create){
        $to=$in['to']??'';
        require_demo(!$pilot||($uid[1]==='W'&&in_array($to,$peers,true)),'수신자를 확인하세요.',403);
        require_demo((int)query_db('SELECT COUNT(*) FROM ai4pm_pass WHERE writer=? AND expires>UTC_TIMESTAMP()',[$uid])->fetchColumn()<60,'최대 60건입니다.');
        $id='PX-'.strtoupper(bin2hex(random_bytes(6)));$rev=0;
        $r=['id'=>$id,'kind'=>relay_text($in['kind']??'',10),'writer'=>$uid,'receiver'=>$pilot?$to:$uid,'basis'=>'','parent'=>'','parentRev'=>0,'events'=>[]];
        if($r['kind']==='시장근거')require_demo($pilot&&$to[1]==='R','검토자에게 보내세요.',403);
        cy_start($r,$in,$peers,$pilot);
    }else{
        $id=relay_text($in['id']??'',15);
        $raw=query_db("SELECT snapshot FROM ai4pm_pass WHERE id=? AND $visible FOR UPDATE",[$id,...$args])->fetchColumn();
        require_demo((bool)$raw,'열람 권한이 없습니다.',403);
        $r=json_decode($raw,true);$rev=$r['rev'];
        require_demo(($in['rev']??null)===$rev,'최신 판본을 열어 주세요.',409);
        if($op==='settle'){
            require_demo($r['writer']===$uid&&$r['kind']==='후속'&&$r['stage']==='종결'&&!isset($r['settled'])&&relay_valid($r,$uid),'현재 유효한 후속 종결본의 원 담당자만 해소 확인할 수 있습니다.',403);
            $r['settled']=['by'=>$pilot??'방문자','time'=>date('Y-m-d H:i:s'),'memo'=>$memo];
            $r['rev']++;
            query_db('UPDATE ai4pm_pass SET rev=?,snapshot=?,stamp=UTC_TIMESTAMP() WHERE id=? AND rev=?',[$r['rev'],encode_data($r),$id,$rev]);
            db()->commit();return ['id'=>$id,'rev'=>$r['rev'],'stage'=>'해소 확인'];
        }
        if($op==='follow'){
            require_demo((int)query_db('SELECT COUNT(*) FROM ai4pm_pass WHERE writer=? AND expires>UTC_TIMESTAMP()',[$uid])->fetchColumn()<60,'최대 60건입니다.');
            [$parentDoc,$v]=df_follow($r,$uid,true);
            require_demo(($in['target']??'')===$parentDoc['id'],'상위 판본 변경 · 다시 확인하세요.',409);
            $keep=array_intersect_key($r,array_flip(['writer','receiver','kind','required','cc','order','cohort','checksBy']));
            $id='PX-'.strtoupper(bin2hex(random_bytes(6)));
            $r=$keep+['id'=>$id,'replacesLedger'=>$r['id'],'basis'=>$parentDoc['basis'],'parent'=>$parentDoc['id'],'parentRev'=>$parentDoc['acceptedRev']??$parentDoc['rev'],'due'=>date('Y-m-d',strtotime('+7 days')),'events'=>[],'votes'=>[]];
            $create=true;$rev=0;$custom='수신 대기';
        }
        if($op==='reopen'){
            require_demo((int)query_db('SELECT COUNT(*) FROM ai4pm_pass WHERE writer=? AND expires>UTC_TIMESTAMP()',[$uid])->fetchColumn()<60,'최대 60건입니다.');
            require_demo($uid===$r['writer']&&$r['stage']==='종결'&&relay_valid($r,$uid),'유효한 종결본의 발신자만 정정 가능합니다.',403);
            require_demo($r['kind']!=='면담'||($in['consentTo']??'')===($pilot?$r['receiver']:'본인'),'면담 공유 재동의가 필요합니다.',403);
            $newId='PX-'.strtoupper(bin2hex(random_bytes(6)));
            require_demo(!df_version($id),'이미 정정 중이거나 대체된 판본입니다.',409);
            [$v,$patch]=df_patch($r,$in);
            $v['정정내용']=relay_text($in['correction']??'',180,4);
            $priorId=$id;$previousRev=$rev;
            $keep=array_intersect_key($r,array_flip(['writer','receiver','basis','parent','parentRev','kind','required','cc','order','cohort','parents','sourceAI','checksBy']));
            $r=$keep+['id'=>$newId,'previous'=>$priorId,'priorRev'=>$previousRev,'due'=>pass_date($in['due']??date('Y-m-d',strtotime('+7 days'))),'patch'=>$patch,'correction'=>$v['정정내용'],'events'=>[],'votes'=>[]];
            query_db("INSERT INTO ai4pm_doc_versions VALUES(?,?,'open',?,UTC_TIMESTAMP()+INTERVAL 91 DAY)",[$priorId,$newId,$patch['impactKey']??$patch['field']]);
            $id=$newId;$create=true;$rev=0;$custom='수신 대기';
        }
        if($op==='archive'){
            require_demo($pilot&&$r['writer']===$uid&&$r['stage']==='종결','종결된 본인 기록만 보관 가능합니다.',403);
            $r['archiveNote']=$memo;
            query_db('INSERT INTO ai4pm_pass_archive VALUES(?,?,?,UTC_TIMESTAMP()+INTERVAL 90 DAY)',[$id,$uid,encode_data($r)]);
            query_db('UPDATE ai4pm_doc_files SET expires=UTC_TIMESTAMP()+INTERVAL 90 DAY WHERE job=?',[$id]);
            db()->commit();return compact('id','rev')+['stage'=>'90일 보관 완료'];
        }
        require_demo($rev<60,'새 업무로 등록하세요.');

    }
    $event=['who'=>$pilot??'방문 실습','time'=>date('Y-m-d H:i:s'),'memo'=>$memo];
    if(!$create){
        if(in_array($op,['accept','finish','close','agree'],true))
            foreach($r['issues']??[] as $issue)require_demo(isset($issue['confirmed']),'미해결 의견을 먼저 확인하세요.',409);
        if(in_array($op,['comment','answer','confirmIssue'],true)){
            require_demo($r['stage']==='검토 중'&&relay_valid($r,$uid),'검토 중인 유효본만 가능합니다.',409);
            $n=(int)($in['issue']??-1);
            if($op==='comment'){
                require_demo($uid===$r['receiver']||in_array($uid,$r['required']??[],true),'검토자 전용',403);
                $field=fq_choice($in['subject']??'',array_keys(df_values(end($r['events'])['data'])));
                $r['issues'][]=['by'=>$uid,'field'=>$field,'text'=>$memo,'rev'=>$rev];
                unset($r['votes'][$uid]);
            }else{
                require_demo(isset($r['issues'][$n])&&!isset($r['issues'][$n]['confirmed']),'이미 해결된 의견입니다.',409);
                if($op==='answer'){
                    require_demo($r['writer']===$uid,'작성자 전용',403);
                    $r['issues'][$n]['answer']=$memo;
                }else{
                    require_demo($r['issues'][$n]['by']===$uid&&isset($r['issues'][$n]['answer']),'답변을 확인한 검토자 전용',403);
                    $r['issues'][$n]['confirmed']=$memo;
                }
            }
            $event['issue']=$op==='comment'?count($r['issues'])-1:$n;
            $custom=$r['stage'];$v=end($r['events'])['data'];
        }
        if($op==='agree'){
            $check=$r['checksBy'][$uid]??cy_req($r['kind']);
            require_demo(($in['checkItem']??null)===$check,'지정된 검토 항목을 확인하세요.');
            $event['checkItem']=$check;
        }
        if($op==='close'){
            df_fetch($r);
            if(!empty($r['previous'])&&isset($r['patch'])){
                require_demo(query_db("UPDATE ai4pm_doc_versions SET phase='final' WHERE origin=? AND child=? AND phase='open'",[$r['previous'],$id])->rowCount()===1,'정정 계보 충돌',409);
            }
        }
        if(in_array($op,['retire','replace','cancel'],true))query_db("DELETE FROM ai4pm_doc_versions WHERE child=? AND phase='open'",[$id]);
        if($custom!==null){}elseif($op==='resend'&&isset($r['patch'])){
            require_demo($r['kind']!=='면담'||($in['consentTo']??'')===($pilot?$r['receiver']:'본인'),'보완한 면담의 공유 동의가 필요합니다.',403);
            require_demo($r['stage']==='반려'&&$r['writer']===$uid&&relay_valid($r,$uid),'반려된 정정본의 발신자만 재제출할 수 있습니다.',403);
            $base=query_db('SELECT snapshot FROM ai4pm_pass WHERE id=? AND writer=? AND expires>UTC_TIMESTAMP() FOR UPDATE',[$r['previous'],$uid])->fetchColumn();
            require_demo((bool)$base,'원 판본이 만료됐습니다.');
            $source=json_decode($base,true);
            require_demo(df_version($source['id'])['child']===$id&&relay_valid($source,$uid),'원본 상태 변경',409);
            [$v,$r['patch']]=df_patch($source,['field'=>$r['patch']['field'],'newValue'=>$in['newValue']??null,'body'=>$in['body']??null,'extra'=>$in['extra']??($r['patch']['extra']??[])]);
            query_db("UPDATE ai4pm_doc_versions SET fieldname=? WHERE origin=? AND child=? AND phase='open'",[$r['patch']['impactKey'],$r['previous'],$id]);
            $r['votes']=[];$v['정정내용']=$r['correction']=$memo;
            $custom='수신 대기';
        }else{
        $custom=cy_event($r,$event,$op,$in,$uid,$peers);
        $v=end($r['events'])['data'];
        }
    }
    if($custom!==null){$stage=$custom;}
    elseif($create||$op==='resend'){
        $r['votes']=[];
        require_demo($create||($uid===$r['writer']&&$r['stage']==='반려'),'작성자만 반려본을 다시 제출할 수 있습니다.',403);
        require_demo(is_array($in['data']??null),'전달할 업무가 없습니다.');
        if($r['kind']==='면담')require_demo(($in['consentTo']??'')===($pilot?$r['receiver']:'본인'),'공유 대상이 달라졌습니다.',403);
        $v=relay_payload($r['kind'],$in['data'],$uid);
        if($r['kind']==='묶음'){
            $r['references']=array_map(fn($x)=>$x['대장'].'-'.$x['분기'].'-V'.$x['판본'],$in['data']['rows']);
        }
        if(!$create&&$r['kind']==='후속'){
            $prior=end($r['events'])['data'];
            require_demo($prior['업무번호']===$v['업무번호']&&$prior['판본']===$v['판본'],'같은 판본만 재제출하세요.');
        }
        if(!$create&&$r['kind']==='구매')require_demo(($in['basis']??'')===$r['basis'],'상위 판본 변경 시 새 업무로 보내세요.');
        if(!$create&&$r['kind']==='대장')require_demo(($in['parent']??'')===$r['parent'],'인수 판본이 달라졌습니다.');
        if($r['kind']==='구매'&&!empty($in['basis'])){
            $ref=relay_text($in['basis'],28);
            $j=relay_source($ref,$uid,true);
            require_demo($j!==null,'연결한 분기 수신본을 확인하세요.',409);
            $r['sourceAI']=['id'=>$ref,'adoption'=>$j['adoption']??null,'models'=>$j['draft']['models'],'checks'=>$j['draft']['checks']??[],'reason'=>$j['draft']['text'][3],'refs'=>$j['draft']['refs'],'first'=>$j['draft']['firstCheck']??null];
            $r['nano']=$j['draft']['cost']??null;
            $r['basis']=$ref;$v['시장요약']=$j['draft']['text'][0];$v['검토한계']=$j['draft']['text'][1];
        }
        if($r['kind']==='대장'&&empty($in['parent']))require_demo(str_starts_with($v['원본'],'직접 입력 / '),'인수 완료된 구매본을 연결하세요.');
        if($r['kind']==='대장'&&!empty($in['parent'])){
            $parent=relay_text($in['parent'],15);
            $p=query_db("SELECT snapshot FROM ai4pm_pass WHERE id=? AND $scope",[$parent,$uid,$uid])->fetchColumn();
            $p=$p?json_decode($p,true):null;
            require_demo($p&&$p['kind']==='구매'&&complete_stage($p['stage'])&&(!isset($p['patch'])||$p['stage']==='종결')&&relay_valid($p,$uid),'구매 인수본이 필요합니다.',409);
            $a=end($p['events'])['data'];$q=substr($a['인도일'],0,4).'Q'.ceil((int)substr($a['인도일'],5,2)/3);
            require_demo($v['분기']===$q&&$v['단위']===$a['단위']&&$v['계획']===$a['수량'],'기간·단위·계획 불일치',422);
            $r['parent']=$parent;$r['parentRev']=$p['acceptedRev']??$p['rev'];$r['basis']=$p['basis'];
        }
        if(isset($r['patch'])){
            $values=df_values($v);
            require_demo(($values[$r['patch']['field']]??null)===$r['patch']['after'],'지정한 정정값이 누락됐습니다.');
            foreach($r['patch']['diff'] as [$key,$prior,$expected])require_demo(($values[$key]??null)===$expected,'다른 항목이 변경됐습니다. 새 정정으로 분리하세요.');
        }
        if(isset($r['correction']))$v['정정내용']=$r['correction'];
        if(!$create)require_demo($v!==end($r['events'])['data'],'변경된 내용을 확인하세요.');
        if($create)$r['due']=pass_date($v['기한']??$in['due']??date('Y-m-d',strtotime('+7 days')));
        $stage='수신 대기';
    }else{
        $v=end($r['events'])['data'];
        $stage=$r['stage'];$owner=$uid===$r['writer'];$recv=$uid===$r['receiver'];
        if(complete_stage($stage))$r['acceptedRev']??=$rev;
        if(in_array($op,['assign','due','remind'],true)){
            require_demo($owner&&$stage!=='종결','작성자만 진행 중인 업무를 관리할 수 있습니다.',403);
            if($op==='assign'){
                foreach($r['issues']??[] as $item)require_demo(isset($item['confirmed']),'미해결 의견 확인 후 재배정하세요.');
                $to=$in['to']??'';
                require_demo($r['kind']!=='면담'&&($r['kind']!=='시장근거'||($to[1]??'')==='R')&&$pilot&&in_array($to,$peers,true)&&$to!==$r['receiver']&&in_array($stage,['수신 대기','검토 중','처리 중'],true),'담당자 또는 단계 확인',403);
                $event['from']=$r['receiver'];$r['receiver']=$event['to']=$to;
                if($stage!=='처리 중')$stage='수신 대기';
            }elseif($op==='due')$r['due']=pass_date($in['due']??'');
        }elseif($op==='close'||$op==='revise'){
            require_demo($owner&&$stage==='결과 제출','발신자의 결과 검토가 필요합니다.',403);
            $stage=$op==='close'?'종결':'처리 중';
            if($op==='close')$r['closedAt']=$event['time'];
        }else{
            require_demo($recv,'지정 수신자만 처리할 수 있습니다.',403);
            $stage=match($op.'-'.$stage){
                'read-수신 대기'=>'검토 중','return-검토 중'=>'반려','accept-검토 중'=>'인수 완료',
                'begin-인수 완료'=>'처리 중','finish-처리 중'=>'결과 제출',
                default=>throw new DemoProblem('처리 순서를 확인하세요.',409)};
            if($op==='accept')$r['acceptedRev']=$rev+1;
            if($op==='begin'){
                $r['task']=$id.'-01';
                $r['title']=$memo;
            }
            if($op==='finish'){
                $r['result']=$memo;
                if(in_array($r['kind'],['후속','묶음','주기검토'],true)){
                    require_demo(is_array($in['answers']??null)&&count($in['answers'])===count($v['미결목록']??[]),'모든 미결 항목을 확인하세요.');
                    $event['answers']=array_map(fn($x)=>relay_text($x,180,4),array_values($in['answers']));
                }
            }
        }
    }
    $event['op']=$op;$event['due']=$r['due']??'';
    $r['rev']=$rev+1;$r['stage']=$stage;$r['events'][]=$event+['stage'=>$stage,'data'=>$v];
    if($op==='finish')df_store($r);
    if($create)query_db('INSERT INTO ai4pm_pass VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP()+INTERVAL '.($pilot?'30 DAY':'1 DAY').')',[$id,$uid,$r['receiver'],1,$stage,encode_data($r)]);
    else require_demo(query_db('UPDATE ai4pm_pass SET receiver=?,rev=?,stage=?,snapshot=?,stamp=UTC_TIMESTAMP() WHERE id=? AND rev=? AND expires>UTC_TIMESTAMP()',[$r['receiver'],$rev+1,$stage,encode_data($r),$id,$rev])->rowCount()===1,'동시 변경 · 다시 열어 주세요.',409);
    db()->commit();return ['id'=>$id,'stage'=>$stage,'rev'=>$r['rev']];
    }catch(Throwable $ex){if(db()->inTransaction())db()->rollBack();throw $ex;}
}
