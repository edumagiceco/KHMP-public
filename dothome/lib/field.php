<?php
declare(strict_types=1);
// Individual pilot identities are independent of the self-selected demo role.
function field_action(string $op,array $d):array {
    $ids=require __DIR__.'/field_ids.php';
    if($op==='leave'){
        unset($_SESSION['field']);$_SESSION['csrf']=bin2hex(random_bytes(24));
        return ['ok'=>true];
    }
    if($op==='enter'){
        require_demo(!isset($_SESSION['field']),'실증함 잠금 후 다시 접속하세요.',409);
        $key=hash('sha256',trim((string)($d['key']??'')));
        require_demo(isset($ids[$key]),'개인 실증키를 확인하세요.');
        $_SESSION['field']=$key;$_SESSION['csrf']=bin2hex(random_bytes(24));
    }
    $uid=$ids[$_SESSION['field']??'']??null;
    if(!$uid&&$op==='list')return ['uid'=>null];
    require_demo($uid!==null,'개인 실증키로 접속하세요.',403);
    $review=$uid[1]==='R';
    $team=$uid[0];
    if(!in_array($op,['list','enter'],true))
        require_demo($uid===($d['uid']??null),'다른 탭에서 사용자가 바뀌었습니다. 다시 접속하세요.',409);
    $where='created_at > UTC_TIMESTAMP() - INTERVAL 30 DAY';
    try {query_db('SELECT id FROM ai4pm_field LIMIT 0');}
    catch(PDOException $err){
        if($err->getCode()!=='42S02')throw $err;
        db()->exec("CREATE TABLE IF NOT EXISTS ai4pm_field (
          id CHAR(32) PRIMARY KEY, team CHAR(1) NOT NULL, author CHAR(4) NOT NULL,
          content TEXT NOT NULL, created_at DATETIME NOT NULL, reviewer CHAR(4),
          decision VARCHAR(12), memo VARCHAR(250), reviewed_at DATETIME,
          INDEX(team,created_at), INDEX(author,created_at), INDEX(created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }
    query_db("DELETE FROM ai4pm_field WHERE created_at <= UTC_TIMESTAMP() - INTERVAL 30 DAY LIMIT 500");
    if($op==='submit'){
        require_demo(!$review,'작성자만 제출할 수 있습니다.',403);
        $r=$d['record']??[];
        require_demo(is_array($r)&&in_array($r['kind']??'', ['시장','구매','면담','취합','3조','4조','5조','후행주기'],true),'업무를 선택하세요.');
        foreach(['case','note','evidence'] as $k){
            require_demo(is_string($r[$k]??null)&&mb_strlen(trim($r[$k]))>=($k==='case'?2:4)
                &&mb_strlen($r[$k])<=(['case'=>40,'note'=>500,'evidence'=>8000][$k]),'사례명, 근거와 의견 길이를 확인하세요.');
        }
        $out=array_intersect_key($r,array_flip(['kind','case','note','evidence']));
        $edition=$r['edition']??'';
        require_demo(is_string($edition)&&preg_match('/^[A-Z0-9-]{2,50}$/D',$edition),'검토본 식별번호가 필요합니다.');
        $out['edition']=$edition;
        $out['gap']=($r['gap']??false)===true;
        if($out['kind']==='구매'){
            require_demo(preg_match('/^M[0-9]+$/D',$r['market']??'')&&$r['market']!=='M00'
               &&!str_contains($out['evidence'],'교육용 선승인 문장')&&!str_contains($out['evidence'],'추진안 원본과 대조'),'교육용 근거를 교체하세요.');
            $out['market']=$r['market'];
        }
        if(isset($r['trace'])){
            $t=$r['trace'];require_demo(is_array($t),'관찰 기록을 확인하세요.');
            foreach(['start','ms','files','changes','edits','firstEdit','lastEdit'] as $k){
                require_demo(is_int($t[$k]??null)&&$t[$k]>=0&&$t[$k]<=(in_array($k,['start','firstEdit','lastEdit'])?4102444800000:2592000000),'관찰값을 확인하세요.');
                $out['trace'][$k]=$t[$k];
            }
        }
        if(isset($r['measure']))$out['measure']=field_measure($r['measure']);
        $id=$d['id']??'';
        require_demo(is_string($id)&&preg_match('/^[a-f0-9]{32}$/D',$id)===1,'제출 번호 오류');
        if(isset($r['parent'])){
            $pid=$r['parent'];
            require_demo(is_string($pid)&&preg_match('/^[a-f0-9]{32}$/D',$pid),'이전 제출번호 오류');
            $prior=query_db("SELECT content,memo FROM ai4pm_field WHERE id=? AND author=? AND decision='재검토' AND $where",[$pid,$uid])->fetch();
            require_demo((bool)$prior,'수정 가능한 원본을 찾지 못했습니다.',409);
            $old=json_decode($prior['content'],true);
            require_demo($old['kind']===$out['kind']&&$old['case']===$out['case']&&($old['note']!==$out['note']||$old['evidence']!==$out['evidence']),'기존 사례의 변경 내용을 확인하세요.');
            $out['parent']=$pid;
            $out['feedback']=$prior['memo'];
            // Single successor per revision, enforced by the existing primary key.
            $id=substr(hash('sha256','revision-'.$pid),0,32);
        }
        require_demo((int)query_db("SELECT COUNT(*) FROM ai4pm_field WHERE author=? AND $where",[$uid])->fetchColumn()<60,'작성자당 30일 이내 최대 60건입니다.');
        query_db('INSERT INTO ai4pm_field (id,team,author,content,created_at) VALUES(?,?,?,?,UTC_TIMESTAMP())',[$id,$team,$uid,encode_data($out)]);
    }elseif($op==='review'){
        require_demo($review,'검토자만 판정할 수 있습니다.',403);
        require_demo(in_array($d['decision']??null,['확인','재검토','예외 승인'],true)&&is_string($d['memo']??null)
          &&mb_strlen(trim($d['memo']))>=4&&mb_strlen($d['memo'])<=250&&is_string($d['id']??null),'판정과 검토 사유를 확인하세요.');
        $current=query_db("SELECT content FROM ai4pm_field WHERE id=? AND team=? AND reviewer IS NULL AND $where",[$d['id'],$team])->fetchColumn();
        require_demo(is_string($current),'이미 판정했거나 찾을 수 없습니다.',409);
        $pending=json_decode($current,true);
        if($d['decision']!=='재검토')require_demo($d['decision']===(!empty($pending['gap'])?'예외 승인':'확인'),'미해결 건은 예외 판정 사유를 남겨 주세요.');
        $q=query_db("UPDATE ai4pm_field SET reviewer=?,decision=?,memo=?,reviewed_at=UTC_TIMESTAMP()
          WHERE id=? AND team=? AND reviewer IS NULL AND $where",[$uid,$d['decision'],$d['memo'],$d['id'],$team]);
        require_demo($q->rowCount()===1,'이미 검토했거나 접근할 수 없는 기록입니다.',409);
    }else require_demo(in_array($op,['enter','list'],true),'지원하지 않는 요청입니다.');
    $rows=query_db("SELECT * FROM ai4pm_field WHERE $where AND ".($review?'team=?':'author=?')." ORDER BY created_at DESC,id DESC",[$review?$team:$uid])->fetchAll();
    foreach($rows as &$r)$r['content']=json_decode($r['content'],true);
    return compact('uid','review','rows');
}
function field_measure(mixed $m):array{
    require_demo(is_array($m),'측정값을 확인하세요.');
    $out=[];
    foreach(['manual','assisted','manualFix','assistedFix','total','manualErrors','assistedErrors'] as $k){
        $min=in_array($k,['manual','assisted','total'],true)?1:0;
        $max=match($k){'total'=>10000,'manualErrors','assistedErrors'=>$out['total'],default=>86400};
        require_demo(is_int($m[$k]??null)&&$m[$k]>=$min&&$m[$k]<=$max,'시간, 검사 수와 오류 수를 확인하세요.');
        $out[$k]=$m[$k];
    }
    return $out;
}
