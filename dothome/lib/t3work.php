<?php
declare(strict_types=1);
require_once __DIR__.'/t3quality.php';
require_once __DIR__.'/t3pilot.php';
require_once __DIR__.'/t3history.php';
require_once __DIR__.'/t3next.php';
function t3db():void{
    db()->exec("CREATE TABLE IF NOT EXISTS ai4pm_t3v (
      job CHAR(15) PRIMARY KEY,owner CHAR(64) NOT NULL,team CHAR(1) NOT NULL,period CHAR(6) NOT NULL,
      version INT NOT NULL,stage VARCHAR(12) NOT NULL,summary TEXT NOT NULL,payload MEDIUMBLOB NOT NULL,
      stamp DATETIME NOT NULL, INDEX(owner,stamp),INDEX(team,stamp)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    query_db("DELETE FROM ai4pm_t3v WHERE stamp < UTC_TIMESTAMP() - INTERVAL 30 DAY OR (team='-' AND stamp < UTC_TIMESTAMP() - INTERVAL 1 DAY) LIMIT 50");
}
function t3line($x,$max=300):string{
    require_demo(is_string($x)&&mb_strlen($x)<=$max,'입력 길이를 줄이세요.');
    return trim($x);
}
function t3state($data):array{
    $s=$data['state']??null;
    require_demo(is_array($s)&&is_string($s['raw']??null)&&strlen($s['raw'])<=620000,'내장 합성 자료를 다시 선택하세요.');
    $raw=json_decode($s['raw'],true,40);
    $r=$raw['result']??[];
    require_demo(($raw['source']??'')==='r61'&&is_array($r['issues']??null)&&is_array($r['units']??null)&&count($r['units'])<=100&&count($r['issues'])<=200,'합성 자료 범위를 확인하세요.');
    $tickets=[];
    foreach($r['issues'] as $i=>$issue){
        $t=$s['tickets'][$i]??[];
        $stage=$t['stage']??'미확인';
        require_demo(in_array($stage,['미확인','정정 요청','회신 접수','대조 완료'],true),'경고 상태 오류');
        $note=t3line($t['note']??'');
        $sent=pilotDate($t['sent']??'');$due=pilotDate($t['due']??'');
        require_demo(!$sent||!$due||$due>=$sent,'회신 기한은 요청일 이후로 설정하세요.');
        $tickets[]=['sent'=>$sent,'due'=>$due,'stage'=>$stage,'who'=>t3line($t['who']??'',24),'note'=>$note];
    }
    return ['reviewDue'=>pilotDate($s['reviewDue']??''),'department'=>t3line($s['department']??'연료실 실습',40),'distribution'=>t3line($s['distribution']??'교육용',40),'satisfaction'=>max(0,min(5,(int)($s['satisfaction']??0))),'reason'=>t3line($s['reason']??'',180),'scope'=>($s['scope']??'')==='종합'?'종합':'행정',
        'exception'=>t3line($s['exception']??'',250),'rating'=>in_array($s['rating']??'',['적절','수정 필요','오판'],true)?$s['rating']:'',
        'edit'=>t3line($s['edit']??'',300),'raw'=>$s['raw'],'tickets'=>$tickets,'memo'=>t3line($s['memo']??'',600),
        'baseline'=>max(0,min(10000,(int)($s['baseline']??0))),'seconds'=>max(0,min(999999,(int)($s['seconds']??0)))];
}
function t3summary($s):array{
    $r=json_decode($s['raw'],true,40)['result'];
    return ['units'=>count($r['units']),'files'=>(int)($r['nSub']??0),'flags'=>count($s['tickets']),
        'open'=>count(array_filter($s['tickets'],fn($t)=>$t['stage']!=='대조 완료'||!$t['who']||mb_strlen($t['note'])<4)),
        'sec'=>$s['seconds'],'baseline'=>$s['baseline']];
}
function t3action($op,$in,$pilot){
    t3db();
    $uid=$pilot??owner_id();$team=$pilot===null?'-':$pilot[0];$review=$pilot!==null&&$pilot[1]==='R';
    $where=$review?"team=? AND (stage IN ('검토 요청','보완 요청','검토 완료') OR (stage IN ('종료','후속 관리 중','정상 종료') AND JSON_UNQUOTE(JSON_EXTRACT(summary,'$.reviewArchive'))='yes'))":'owner=?';
    $key=$review?$team:$uid;
    $list=fn()=>query_db("SELECT job,period,version,stage,summary,stamp FROM ai4pm_t3v WHERE $where ORDER BY stamp DESC,job LIMIT 60",[$key])->fetchAll();
    if($op==='list')return ['rows'=>$list(),'review'=>$review,'pilot'=>$pilot];
    $id=$in['id']??'';
    if($op==='new'){
        require_demo(!$review&&count($list())<30,'작성자별 30건까지 가능합니다.');
        $period=t3line($in['period']??'',6);
        require_demo((bool)preg_match('/^20[0-9]{2}Q[1-4]$/D',$period),'분기 형식은 2026Q4입니다.');
        $id='T3-'.strtoupper(bin2hex(random_bytes(6)));$version=0;$stage='작성 중';$history=[];$state=pilotRecord(t3state($in),null,$period);$feedback='';$stats=['returns'=>0,'tokens'=>0,'nano'=>0,'calls'=>0,'unknown'=>0];$event='새 업무';
        $state+=nextSetup($in,$uid,$pilot);$state['followups']=[];$state['comments']=[];$state['created']=date('Y-m-d H:i:s');
        if(!empty($in['copyFrom'])){
            $origin=query_db('SELECT job FROM ai4pm_t3v WHERE job=? AND owner=?',[$in['copyFrom'],$uid])->fetchColumn();
            require_demo((bool)$origin,'본인의 업무만 복제하세요.',403);
            $state=t3Reset($state,($in['copyMode']??'')==='owners');
            $state['parent']=$origin;$event='복제 · '.$origin;
        }
    }else{
        require_demo(is_string($id)&&strlen($id)===15,'업무를 선택하세요.');
        $row=query_db("SELECT * FROM ai4pm_t3v WHERE job=? AND $where",[$id,$key])->fetch();
        require_demo((bool)$row,'열람 권한 또는 보관 기간을 확인하세요.',403);
        $version=(int)$row['version'];$stage=$row['stage'];$period=$row['period'];
        $history=json_decode(gzuncompress($row['payload']),true,40,JSON_THROW_ON_ERROR);
        $last=end($history);$state=$last['state'];$feedback=$last['feedback'];$stats=$last['stats'];
        if(in_array($op,['open','hwpx','bundle','brief'],true)){
            if($review)$history=t3ReviewHistory($history);
            $pick=$in['pick']??array_key_last($history);
            require_demo(isset($history[$pick]),'보관된 판본을 선택하세요.');
            if($op!=='open'){
                require_once __DIR__.'/t3export.php';
                pilotExport($op,$id,$period,$history[$pick],$history);
            }
            $view=array_diff_key($history[$pick],['frozen'=>1]);
            $view['currentFollow']=$state['followups']??[];
            return ['item'=>$view,'version'=>$version,'rows'=>$list(),'history'=>t3SummaryHistory($history)];
        }
        require_demo(($in['version']??0)===$version,'다른 화면에서 변경됐습니다. 목록에서 다시 여세요.',409);
        $event=$op;
        if(isset($state['accepted'],$state['follow'])&&empty($state['followups']))$state['followups']=[['id'=>'F'.$version,'due'=>$state['follow'],'owner'=>'기존 담당','reason'=>$state['exception']??'','decision'=>$feedback,'by'=>$state['reviewer']??'','kind'=>'예외 재확인','closed'=>'','note'=>'']];
        $oldTimes=nextTime($state['times']??[]);$started=microtime(true);
        if($op==='follow'){
            require_demo(!$review,'작성자가 후속 결과를 기록합니다.',403);
            $note=t3line($in['note']??'',300);$found=false;
            require_demo(mb_strlen($note)>=6,'확인 결과를 6자 이상 기록하세요.');
            foreach($state['followups']??[] as $i=>$f)if($f['id']===($in['case']??'')&&empty($f['closed'])){
                $state['followups'][$i]['closed']=date('Y-m-d H:i');$state['followups'][$i]['note']=$note;
                $state['followups'][$i]['closedBy']=$pilot??'통합 시연';$found=true;
            }
            require_demo($found&&in_array($stage,['검토 완료','후속 관리 중','작성 중','보완 요청'],true),'후속 확인 대상을 다시 선택하세요.');
            $event='후속 확인';
            if($stage==='후속 관리 중'&&!array_filter($state['followups'],fn($f)=>empty($f['closed']))){
                $stage=$state['requestedEnd']??'중단';
                if($stage==='정상 종료'&&($state['archivedFrom']??'')!=='검토 완료')$stage='중단';
            }
        }elseif($op==='reopen'){
            require_demo(!$review&&in_array($stage,['종료','정상 종료','중단','취소','후속 관리 중'],true),'종료한 본인 업무만 재개할 수 있습니다.',403);
            $why=t3line($in['why']??'',160);require_demo(mb_strlen($why)>=6,'재개 사유 6자 이상이 필요합니다.');
            $state=nextCarry($state,$in,$why);$feedback='';$stage='작성 중';$event='재개 · '.$why;
            $state['changes']=[$event];
        }elseif($op==='review'){
            require_demo(($review||!$pilot)&&$stage==='검토 요청','검토 대기 중인 업무만 판정할 수 있습니다.',403);
            $feedback=t3line($in['feedback']??'');$stage=$in['decision']??'';
            require_demo(mb_strlen($feedback)>=4&&in_array($stage,['검토 완료','보완 요청'],true),'검토 사유를 네 글자 이상 입력하세요.');
            if($stage==='검토 완료'){
                $check=pilotMeta($state,$period);
                require_demo(!$check['block'],'제출 자료를 다시 확인하세요. '.implode(' · ',$check['block']));
                if($check['total']){
                    require_demo(($in['accept']??false)===true&&mb_strlen($feedback)>=8,'잔여 경고의 예외 인정과 사유 8자 이상이 필요합니다.');
                    $follow=pilotDate($in['follow']??'');
                    require_demo($follow>=date('Y-m-d'),'예외 후속 확인일은 오늘 이후로 선택하세요.');
                    $state['followups'][]=['id'=>'F'.($version+1),'due'=>$follow,'owner'=>t3line($in['followOwner']??'',24)?:($pilot?$row['owner']:'실습 담당자'),'reason'=>$state['exception'],'decision'=>$feedback,'by'=>$pilot??'통합 시연','at'=>date('Y-m-d H:i'),'kind'=>'예외 재확인','closed'=>'','note'=>''];
                    $state['accepted']=true;$state['follow']=$follow;
                    $state['reviewer']=$pilot??'통합 시연';$state['acceptedAt']=date('Y-m-d H:i');
                }
                foreach($state['comments']??[] as $i=>$c){
                    require_demo(mb_strlen($c['answer'])>=4,'검토 의견별 답변이 필요합니다.');
                    $state['comments'][$i]['confirmed']=true;
                }
            }else{
                foreach(array_filter(array_map('trim',preg_split('/\R/u',$feedback)),'strlen') as $line){
                    $state['comments'][]=['id'=>'C'.(count($state['comments']??[])+1),'v'=>$version+1,'text'=>$line,'answer'=>'','confirmed'=>false];
                }
                $stats['returns']++;
            }
            $event=$stage;
        }elseif($op==='close'){
            require_demo(!$review&&in_array($stage,['검토 완료','작성 중','보완 요청'],true),'현재 종료할 수 없습니다.');
            $state['archivedFrom']=$stage;
            $finish=$in['finish']??($stage==='검토 완료'?'정상 종료':'중단');
            require_demo(in_array($finish,['정상 종료','중단','취소'],true),'종료 유형을 확인하세요.');
            if($finish==='정상 종료')require_demo($stage==='검토 완료','검토 완료 후 정상 종료할 수 있습니다.');
            $state['endNote']=t3line($in['why']??'',160);
            if($finish!=='정상 종료')require_demo(mb_strlen($state['endNote'])>=4,'중단·취소 사유가 필요합니다.');
            $state['requestedEnd']=$finish;
            $event=$stage=array_filter($state['followups']??[],fn($f)=>empty($f['closed']))?'후속 관리 중':$finish;
        }else{
            require_demo(!$review&&in_array($stage,['작성 중','보완 요청'],true),'검토 중이거나 잠긴 판본입니다.',403);
            if($op==='restore'){
                $pick=$in['pick']??0;
                require_demo(isset($history[$pick]),'복원 대상을 선택하세요.');
                $snapshot=$history[$pick]['state'];$state=nextUpdate($snapshot,$state,[]);unset($state['accepted'],$state['archivedFrom'],$state['reviewer'],$state['follow'],$state['acceptedAt']);$stage="작성 중";$event="v$pick 복원";
            }elseif($op==='ai'){
                $state['rating']='';$state['edit']='';[$state['ai'],$usage]=t3quality($state,$id,$in);
                $state['ai']['version']=$version+1;
                if(!empty($in['consent'])&&function_exists('ux_stats'))ux_stats('team3',$usage['unknown']?null:$usage['nano'],microtime(true)-$started);
                foreach($usage as $k=>$v)$stats[$k]+=$v;
                $stage='작성 중';$event='문안 검증';
            }else{
                require_demo(in_array($op,['save','submit'],true),'잘못된 작업입니다.');
                $old=$state;$state=nextUpdate(pilotRecord(t3state($in),$old,$period),$old,$in['state']);
                if(isset($old['parent']))$state['parent']=$old['parent'];
                if(($old['comments']??[])===($state['comments']??[])&&$old['raw']===$state['raw']&&$old['tickets']===$state['tickets']&&isset($old['ai']))$state['ai']=$old['ai'];
                else{$state['rating']='';$state['edit']='';}
                $stage='작성 중';$event='작업 저장';
                if($op==='submit'){
                    require_demo(mb_strlen($state['memo'])>=4,'제출 의견을 네 글자 이상 입력하세요.');
                    require_demo(!t3summary($state)['open'],'미처리 경고의 담당·대조 결과를 확인하세요.');
                    if(isset($state['ai']))require_demo(($state['ai']['format']??0)===2,'이전 문안입니다. 새 양식으로 다시 작성하세요.');
                    require_demo(($state['ai']['result']??'ok')==='ok','보류된 문안을 다시 검토하세요.');
                    $check=pilotMeta($state,$period);
                    require_demo(!$check['block'],'제출 전 확인 · '.implode(' · ',$check['block']));
                    if($check['total'])require_demo(mb_strlen($state['exception'])>=8,'예외 검토 요청 사유를 8자 이상 기록하세요.');
                    if($state['rating']==='오판'||($state['rating']==='수정 필요'&&mb_strlen($state['edit'])<6))throw new DemoProblem('문안 오판 또는 수정 요청을 먼저 검토하세요.',422);
                    foreach($state['comments']??[] as $c)require_demo(mb_strlen($c['answer'])>=4,'각 검토 의견에 답변을 4자 이상 기록하세요.');
                    $state['reviewDue']=pilotDate($in['reviewDue']??$state['reviewDue']);
                    $state['delta']=t3Delta($state,($sub=t3ReviewHistory($history))?end($sub)['state']:null);
                    $event=$stage='검토 요청';
                }
            }
        }
    }
    if($op==='review'&&$stage==='검토 완료'&&($in['reference']??false)===true){
        require_demo(!empty($state['ai'])&&$state['ai']['result']==='ok','검증 통과 문안만 사례로 등록할 수 있습니다.');
        $state['benchmark']=['id'=>$id,'version'=>$version+1,'label'=>$state['ai']['facts']['process'],'approved'=>$pilot??'통합 시연','date'=>date('Y-m-d')];
    }
    if(isset($oldTimes)){
        $times=nextTime($in['times']??[]);
        foreach($oldTimes as $k=>$val)$state['times'][$k]=max($times[$k],$val);
        $state['times']['ai']=$oldTimes['ai']+($op==='ai'&&!empty($in['consent'])?(int)round(microtime(true)-$started):0);
    }
    $v=$version+1;
    $state['incidents']=nextThread($last['state']??null,$state,$v,$event);
    $summary=t3summary($state)+$stats;
    $summary['audit']=pilotMeta($state,$period);
    $summary['satisfaction']=$state['satisfaction']??0;
    $summary['reviewArchive']=in_array($stage,['종료','정상 종료','후속 관리 중'],true)&&in_array($state['archivedFrom']??'',['검토 완료','보완 요청'],true)?'yes':'no';
    $summary=nextCaseMeta($state,$summary,$stage,$pilot);
    $summary['benchmark']=$state['benchmark']??null;
    $summary['follow']=$state['follow']??'';
    $summary['changed']=$state['changes']??[];
    $summary['rating']=$state['rating']??'';
    if(isset($state['ai']['quality']))$summary+=['quality'=>$state['ai']['quality'],'judgment'=>$state['ai']['result'],'audience'=>$state['ai']['audience']];
    require_demo(strlen(encode_data($history))<13500000,'이 작업은 새 업무로 복제한 후 계속하세요.');
    $history[$v]=compact('state','feedback','stage','event','stats','summary','v')+['date'=>date('Y-m-d'),'time'=>date('m/d H:i:s'),'actor'=>$pilot??'통합 시연'];
    $summary['trends']=t3Trends($history);
    $history[$v]['summary']=$summary;
    if($event==='검토 완료'){
        require_once __DIR__.'/t3export.php';
        $history[$v]['frozen']=pilotFreeze($id,$period,$history[$v],t3ReviewHistory($history));
    }
    if(count($history)>35){foreach($history as $n=>$h)if($n!==$v&&$h['event']==='작업 저장'){unset($history[$n]);break;}}
    $payload=gzcompress(encode_data($history),5);
    require_demo(strlen($payload)<2500000,'저장 용량에 도달했습니다. 새 업무로 복제하세요.');
    if(!$version)query_db("INSERT INTO ai4pm_t3v VALUES(?,?,?,?,?,?,?,?,UTC_TIMESTAMP())",[$id,$uid,$team,$period,$v,$stage,encode_data($summary),$payload]);
    else require_demo(query_db('UPDATE ai4pm_t3v SET version=?,stage=?,summary=?,payload=?,stamp=UTC_TIMESTAMP() WHERE job=? AND version=?',[$v,$stage,encode_data($summary),$payload,$id,$version])->rowCount()===1,'새 판본을 다시 여세요.',409);
    if($review)$history=t3ReviewHistory($history);
    return ['id'=>$id,'item'=>array_diff_key($history[$v],['frozen'=>1]),'version'=>$v,'rows'=>$list(),'history'=>t3SummaryHistory($history)];
}
