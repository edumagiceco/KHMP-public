<?php
declare(strict_types=1);
require_once __DIR__.'/research.php';
require_once __DIR__.'/t1_evidence.php';

// Import only the version embedded in this release. The endpoint accepts no data uploads.
function t1_database():array {
    $file=__DIR__.'/team1.json.gz';
    $version=hash_file('sha256',$file);
    $select='SELECT dataset FROM ai4pm_t1_data WHERE version=?';
    try{$raw=query_db($select,[$version])->fetchColumn();}
    catch(PDOException $e){
        if($e->getCode()!=='42S02')throw $e;
        db()->exec('CREATE TABLE IF NOT EXISTS ai4pm_t1_data(version CHAR(64) PRIMARY KEY, dataset MEDIUMBLOB NOT NULL)');
        $raw=false;
    }
    if($raw===false){
        $raw=file_get_contents($file);
        query_db('INSERT INTO ai4pm_t1_data VALUES (?,?) ON DUPLICATE KEY UPDATE version=version',[$version,$raw]);
        $raw=query_db($select,[$version])->fetchColumn();
    }
    require_demo(hash('sha256',$raw)===$version,'자료 지문 불일치');
    $db=json_decode(gzdecode($raw),true,18,JSON_THROW_ON_ERROR);
    require_demo($db['schema']==='T1-S7'&&count($db['news'])===9000,'합성 자료 판본 오류');
    $db['version']=substr($version,0,16);
    return $db;
}
function t1_facts(array $db,array $in):array {
    $k=$in['target']??'';$h=$in['h']??0;
    require_demo(is_string($k)&&is_int($h)&&isset($db['models'][$k][$h]),'지표와 근거를 선택하세요.');
    $series=$db['months'][$k];
    $i=array_search($in['month']??'',array_column($series,0),true);
    require_demo($i!==false&&$i>0,'기준월까지 발행한 기사만 연결 가능합니다.');
    [$month,$price,$num,$pos,$neg]=$series[$i];
    $old=$series[$i-1];
    $unit=str_starts_with($k,'정광')?'$/lb':(str_starts_with($k,'변환')?'$/kgU':'$/SWU');
    $seg=['정광'=>'u3o8','변환'=>'conv','농축'=>'swu'][mb_substr($k,0,2)];
    [$id,$items]=t1_evidence($db,$in,$seg,$month);
    $kind=$in['kind']??'종합';
    require_demo(in_array($kind,['가격','뉴스','원인','모형','종합'],true),'유형을 선택하세요.');
    $p=t1_score($db,$k,$h,$month);
    if($kind==='모형')require_demo($p!==null,'예측 표본 부족');
    $facts=['유형'=>$kind.' · '.$k.' · '.$month,'자료 판본'=>$db['schema'].' / '.$db['version'].' / V'.($db['edition']??0)];
    if($db['edition']??0)$facts['변경 범위']=$db['modelStatus'];
    if($kind!=='뉴스'){
        $facts['월별 자료']=sprintf('%s %s · %s %.2f → %s %.2f (%+.2f)',$k,$unit,$old[0],$old[1],$month,$price,$price-$old[1]);
        $facts['기준 검산']='원본 월별 표 '.$db['validation'][0].'건 · 불일치 '.$db['validation'][1].'건';
    }
    if(!in_array($kind,['가격','모형'],true)){
        $facts['뉴스 집계']="$month 관련 기사 {$num}건 · 양의 신호 {$pos}건 / 음의 신호 {$neg}건";
        $facts+=$items;
        foreach($in['articles']??[] as $aid){
            $event=$db['news'][$aid][7];
            if(isset($db['corrections'][$event]))$facts['정정 '.$event]=$db['corrections'][$event];
            $official=$db['official'][$aid]??null;
            if($official)$facts['공식 대조 '.$aid]=$official[0].' · '.$official[1];
        }
    }
    if(in_array($kind,['모형','종합'],true)){
        if(!$p)$facts['평가']='관측 표본 부족 · 모형 평가만 보류';
        else{
            $facts['평가 종료월 범위']=$p['begin'].' ~ '.$p['end'];
            $facts['추정 성능']=sprintf('%d개월 · 기준월까지 표본외 평가 %d건 · 로그 변화 RMSE 기준 %.6f / 뉴스 포함 %.6f',$h,$p['n_oos'],$p['rmse_base'],$p['rmse_full']);
            $facts['방향 적중']=t1_interval($p);
        }
    }
    return $facts;
}
function t1_interval(array $p):string {
    $n=$p['n_moved'];$x=$p['hit_full'];$z=1.96;$v=1+$z**2/$n;
    if($n<10)return "변동 {$n}건 · 10건 미만 판단 보류";
    $mid=($x+$z**2/(2*$n))/$v;$rad=$z*sqrt($x*(1-$x)/$n+$z**2/(4*$n**2))/$v;
    return sprintf('변동 %d건 · %s · 기준 %.1f%% / 뉴스 %.1f%% (참고 95%% 구간 %.1f~%.1f%%) · 중첩 표본 주의',$n,$n<30?'표본 부족':($n<100?'제한적 비교':'비교 가능'),100*$p['hit_base'],100*$x,100*($mid-$rad),100*($mid+$rad));
}
require_once __DIR__.'/practice.php';
require_once __DIR__.'/px_ai.php';
function t1_action(string $action,array $in,?string $pilot):array {
    $data=t1_database();
    $key=owner_id();
    wk_schema();
    $px=px_read($pilot);
    if($action==='load')wk_housekeeping();
    if($action==='deactivate'){
        require_demo(!$pilot||$pilot[1]==='R','검토 권한 필요',403);
        $idx=$in['idx']??null;require_demo(is_int($idx)&&isset($px['lessons'][$idx]),'기준 선택 오류');
        $px['lessons'][$idx]['active']=false;
        px_save($pilot,$px);return ['saved'=>true];
    }
    if($action==='recover'){
        $snapshot=wk_restore($in,$pilot);
        $in=$snapshot['fields']+['edition'=>$px['edition'],'restored'=>$snapshot['id']];
        $action='draft';
    }
    if(in_array($action,['propose','approve','reject'],true)){
        px_edit($data,$px,$action,$in,$pilot);
        return ['saved'=>true];
    }
    $data['edition']=$px['edition'];
    if($px['edition'])px_apply($data,$px['releases'][$px['edition']]['changes']);
    $data['modelStatus']??='최신 · 합성 배포 원본';
    $started=microtime(true);
    $job=$_SESSION['t1'][$key]??null;
    if($pilot){
        db()->exec('CREATE TABLE IF NOT EXISTS ai4pm_t1_review (id CHAR(13) PRIMARY KEY, author CHAR(4) NOT NULL, rev INT NOT NULL, body MEDIUMTEXT NOT NULL, created DATETIME NOT NULL, INDEX(author,created))');
        query_db('DELETE FROM ai4pm_t1_review WHERE created<UTC_TIMESTAMP()-INTERVAL 30 DAY LIMIT 50');
        $scope=$pilot[1]==='R'?$pilot[0].'W%':$pilot;
        $list=query_db('SELECT id,author FROM ai4pm_t1_review WHERE author LIKE ? AND created>=UTC_TIMESTAMP()-INTERVAL 30 DAY ORDER BY created DESC,id DESC LIMIT 100',[$scope])->fetchAll(PDO::FETCH_ASSOC);
        $selected=$in['id']??($list[0]['id']??'');
        $raw=query_db('SELECT body FROM ai4pm_t1_review WHERE author LIKE ? AND id=? AND created>=UTC_TIMESTAMP()-INTERVAL 30 DAY',[$scope,$selected])->fetchColumn();
        $job=$raw?json_decode($raw,true):null;
    }
    if(!$pilot){
        $list=query_db("SELECT id,author FROM ai4pm_wk_doc WHERE scope=? AND expires>UTC_TIMESTAMP() ORDER BY stamp DESC,id LIMIT 100",[$key])->fetchAll(PDO::FETCH_ASSOC);
        if(isset($in['id'])&&is_string($in['id'])){
            $body=query_db('SELECT body FROM ai4pm_wk_doc WHERE scope=? AND id=? AND expires>UTC_TIMESTAMP()',[$key,$in['id']])->fetchColumn();
            $job=$body?json_decode($body,true):null;
        }
    }
    if(($job['version']??'')!==$data['version'])$job=null;
    if($action==='load'){
        foreach($px['reports'] as &$record)$record['stale']=!px_current($px,$record);
        unset($record);
        if($job)$job['stale']=!px_current($px,$job);
        $data['candidate']=wk_candidate(true);
        $seed=json_decode(file_get_contents(__DIR__.'/connect.json'),true);
        foreach($seed['companies'] as $i=>$firm){
            $m=[];
            foreach($seed['meetings'] as $row){
                $person=$seed['people'][$row['person']];
                if($person['company']===$i)$m[]=[$row['day'],$person['name'],$row['note'],$row['task'],$row['due']];
            }
            $data['directory'][]=['name'=>$firm['en'],'region'=>$firm['region'],'meetings'=>$m];
        }
        $data['integrity']=['base'=>hash_file('sha256',__DIR__.'/team1.json.gz'),'approved'=>hash('sha256',encode_data($px['releases'][$px['edition']]['changes']))];
        return ['data'=>$data,'job'=>$job,'list'=>$list??[],'practice'=>$px];
    }
    if($action==='draft'){
        require_demo(($in['edition']??0)===$px['edition'],'분석 중 자료가 변경됐습니다. 새로고침하세요.',409);
        require_demo(!$pilot||$pilot[1]!=='R','검토자는 새 초안을 만들 수 없습니다.',403);
        $fields=array_intersect_key($in,array_flip(['target','h','month','articles','audience','kind']));
        $fields['kind']??='종합';
        $fields['articles']??=isset($in['article'])?[$in['article']]:[];
        if(in_array($fields['kind'],['가격','모형'],true))$fields['articles']=[];
        $facts=t1_facts($data,$fields);
        $id='T1-'.strtoupper(bin2hex(random_bytes(5)));
        $m=t1_score($data,$fields['target'],$fields['h'],$fields['month']);$upper=0;
        $way=$m?($m['rmse_full']<=>$m['rmse_base']):0;
        $note=['뉴스 포함 모형의 오차가 더 작습니다.','두 모형의 오차가 같습니다.','뉴스 포함 모형의 오차가 더 큽니다.'][$way+1];
        if(!in_array($fields['kind'],['모형','종합'],true))$note='선택한 자료의 사실관계만 검토합니다.';
        elseif(!$m||$m['n_moved']<10)$note='평가 표본 부족 · 성능 판단 보류';
        $model='규칙 예시';$tokens=null;
        $lines=['직접 기사와 참고 자료의 시점 및 분류 규칙을 대조하세요.','합성 표본의 결과이며 개별 사건이 가격을 바꾸었다고 단정할 수 없습니다.','기사의 시점과 지표의 관계를 확인했습니까?'];
        $verification='규칙 검산';
        $usage=wk_usage($data,$fields);[$scopeInfo,$digest]=wk_source($data,$fields);
        $verify='규칙 대조';$mode=$scopeInfo['mode'];$restored=$snapshot['id']??null;
        if(($in['live']??false)===true)[$model,$lines,$tokens,$upper,$verification,$usage,$verify,$digest]=t1_ai($facts,$id,$in,$data,$fields);
        else{
            $lines[0]=$fields['articles']?'선택한 기사별 발표 범위와 시점을 확인하세요.':'가격표의 기준월과 단위를 확인하세요.';
            $lines[2]=$fields['articles']?'동일 발표를 독립 사건으로 중복 집계하지 않았습니까?':'전월과 동일한 지표입니까?';
        }
        $team=$pilot?substr($pilot,0,1):(['1조','2조','3조','4조'][(int)($in['team']??0)]??'1조');
        $lessons=array_values(array_filter(wk_memory_rules($px),fn($v)=>$v['target']===$fields['target']));
        $edits=[];
        $events=array_values(array_unique(array_map(fn($aid)=>$data['news'][$aid][7],$fields['articles'])));
        $edition=$px['edition'];
        $fields['articles']=array_values(array_unique($fields['articles']));
        $fields['audience']=($fields['audience']??'')==='부서장'?'부서장':'실무자';
        $deps=wk_deps($data,$fields);
        $job=compact('team','lessons','edits','usage','mode','verify','digest','restored','deps','id','fields','facts','model','lines','tokens','note','upper','verification','events','edition')+['version'=>$data['version'],'history'=>[],'state'=>'미확인'];
    }else{
        require_demo($job&&$job['id']===($in['id']??null)&&count($job['history'])===($in['rev']??null),'최신 초안을 다시 여세요.',409);
        require_demo(px_current($px,$job),'자료 변경 · 새 초안 재검토가 필요합니다.',409);
        if($data['edition']!==$job['edition']){
            $data=t1_database();
            if($job['edition'])px_apply($data,$px['releases'][$job['edition']]['changes']);
        }
        $data['edition']=$job['edition'];
        if(isset($job['facts']['변경 범위']))$data['modelStatus']=$job['facts']['변경 범위'];
        require_demo(t1_facts($data,$job['fields'])===$job['facts'],'근거가 변경되었습니다.');
        if($action==='handoff'){
            require_demo($job['state']==='대조 완료'&&(!$pilot||$pilot[1]==='W'),'검토 완료 후 작성자가 인계하세요.',403);
            require_once __DIR__.'/forecast.php';
            $f=$job['fields'];
            $code=['정광'=>'umo','변환'=>'cmo','농축'=>'emo'][mb_substr($f['target'],0,2)];
            $snapshot=['rev'=>count($job['history']),'code'=>$code,'id'=>$job['id'],'month'=>$f['month'],'ids'=>$f['articles'],'facts'=>$job['facts'],
                'judgment'=>$job['lines'],'note'=>$job['note'],'history'=>$job['history'],'model'=>$job['model'],'h'=>$f['h']];
            if($pilot)fq_db();
            db()->beginTransaction();
            try{
            $fq=fq_action('new',['cutoff'=>date('Y-m-d'),'role'=>'작성자'],$pilot,$snapshot);
            $px['links'][$job['id']][]=$fq['job']['id'];
            px_save($pilot,$px);
            db()->commit();
            }catch(Throwable $ex){
                if(db()->inTransaction())db()->rollBack();
                if(!$pilot&&isset($fq))unset($_SESSION['outlooks'][$fq['job']['id']]);
                throw $ex;
            }
            return ['case'=>$fq['job']['id']];
        }
        if($action==='revise'){
            require_demo(!$pilot||$pilot[1]==='W','작성 권한 필요',403);
            $i=$in['line']??-1;$new=trim((string)($in['text']??''));$reason=trim((string)($in['reason']??''));
            require_demo(in_array($i,[0,1,2],true)&&mb_strlen($new)>=6&&wk_safe_line($new)&&mb_strlen($reason)>=4&&mb_strlen($reason)<=120&&!preg_match('/[<>\x00-\x1f]/u',$reason),'변경 문장과 사유를 확인하세요. 수치·모형 판단은 직접 바꿀 수 없습니다.');
            $old=$job['lines'][$i];preg_match('/^\[[^\]]+\] /u',$old,$m);
            $updated=($m[0]??'').$new;
            require_demo($updated!==$old&&count($job['history'])<29,'변경할 문장을 확인하세요.');
            $job['edits'][]=['line'=>$i,'old'=>$old,'new'=>$updated,'reason'=>$reason,'by'=>$pilot??'방문자','approved'=>false];
            $job['lines'][$i]=$updated;$job['state']='재검토 필요';
            if($job['verification']!=='검증 보류')$job['verification']='수정본 · 원래 검증은 수정 전 문장 기준';
            $job['history'][]=['수정',$reason,date('Y-m-d H:i:s'),$pilot??'방문자'];
        }elseif($action==='review'){
            require_demo(!$pilot||$pilot[1]==='R','작성자는 직접 검토할 수 없습니다.',403);
            $state=$in['state']??'';$memo=trim((string)($in['memo']??''));
            require_demo(in_array($state,['보완 필요','대조 완료'],true)&&mb_strlen($memo)>=5&&mb_strlen($memo)<=140&&!preg_match('/[\x00-\x1f<>]/u',$memo),'검토 의견을 5~140자로 입력하세요.');
            require_demo($state!=='대조 완료'||($in['checked']??false)===true,'자료 및 추정치 대조를 확인하세요.');
            require_demo(count($job['history'])<30,'새 초안을 작성하세요.');
            require_demo($state!=='대조 완료'||$job['verification']!=='검증 보류','독립 검증 보류 · 다른 근거로 다시 작성하세요.');
            if($state==='대조 완료'&&!empty($job['edits'])){
                $idx=array_key_last($job['edits']);
                if(!empty($in['reuse'])&&!$job['edits'][$idx]['approved']){
                    $px['lessons'][]=$job['edits'][$idx]+['target'=>$job['fields']['target'],'id'=>$job['id'],'reviewer'=>$pilot??'방문자','active'=>true];
                }
                $job['edits'][$idx]['approved']=true;
            }
            $job['state']=$state;$job['history'][]=[$state,$memo,date('Y-m-d H:i:s'),$pilot??'방문자'];
        }elseif(in_array($action,['export','xlsx','bundle','print'],true)){
            require_demo($job['state']==='대조 완료','검토 후 다운로드하세요.');
            $lines=[$job['id'].' · 합성 자료 / 교육용 · 구매 결정 사용 금지','분석 방식  '.$job['model']];
            $exec=$job['fields']['audience']==='부서장';
            $lines[]='보고 대상  '.$job['fields']['audience'].' / '.$job['state'];
            if($exec)$lines[]='요약  '.$job['note'].' '.$job['lines'][2];
            foreach($job['facts'] as $name=>$val)if(!$exec||in_array($name,['월별 자료','신호 대조','근거 구성','방향 적중'],true))$lines[]=$name.'  '.$val;
            $lines[]='오차 비교  '.$job['note'];
            $lines[]='시장 근거  '.$job['verification'].' / 검토 판본 V'.$job['edition'];
            foreach($job['lines'] as $i=>$text)$lines[]=['판단','반대 근거와 한계','검토 질문','독립 검증'][$i].'  '.$text;
            $series=array_slice(array_values(array_filter($data['months'][$job['fields']['target']],fn($row)=>$row[0]<=$job['fields']['month'])),-6);
            if($job['fields']['kind']!=='뉴스'){
                $lines[]='시장 근거  월별 비교표 · 합성 가격 / 기사 수 · 막대는 구간 최고가 대비';
                $high=max(array_column($series,1));
                foreach($series as $row)$lines[]=sprintf('%s    %.2f    %d건    %s',$row[0],$row[1],$row[2],str_repeat('■',max(1,(int)round($row[1]/$high*16))));
            }

            foreach($job['usage'] as $key=>$purpose)$lines[]='선택 근거  '.$key.' · '.$purpose;
            $lines[]='분석 유형  '.$job['mode'].' / 검증 방식 '.$job['verify'];
            foreach($job['edits'] as $edit)$lines[]='수정 이력  '.$edit['old'].' → '.$edit['new'].' / '.$edit['reason'];
            foreach($job['lessons'] as $lesson)$lines[]='이전 검토 기준  '.$lesson['id'].' / '.$lesson['reason'];
            $lines[]='검증 부록  ·  직접 근거와 참고 기사를 구분합니다.';
            if($exec)foreach($job['facts'] as $name=>$val)if(!in_array($name,['월별 자료','신호 대조','근거 구성','방향 적중'],true))$lines[]=$name.'  '.$val;
            foreach($job['fields']['articles'] as $aid){
                $item=$data['news'][$aid];
                $lines[]=$aid.' · '.($job['usage'][$aid]??'참고').'  '.$data['topics'][$item[1]].' / '.$item[8].' / '.$item[7];
                if(!$exec)$lines[]=implode(' · ',$data['texts'][$item[1]]);
            }
            foreach($job['history'] as $row)$lines[]=implode(' / ',$row);
            if($action==='print')return ['lines'=>$lines];
            if(in_array($action,['xlsx','bundle'],true)){
                $rows=[['시장정보 통합 분석',$job['id'],'합성 자료','검토 완료']];
                foreach($job['facts'] as $name=>$v)$rows[]=[$name,$v];
                if($job['fields']['kind']==='뉴스'){
                    $rows[]=['기사','발표일','매체','분류'];
                    foreach($job['fields']['articles'] as $aid)$rows[]=[$aid,$data['news'][$aid][0],$data['news'][$aid][8],$job['usage'][$aid]??'참고'];
                }else{
                $rows[]=['월','합성 가격','기사 수','양의 신호','음의 신호'];
                foreach($data['months'][$job['fields']['target']] as $r)if($r[0]<=$job['fields']['month'])$rows[]=$r;
                }
                $xlsx=office_workbook($rows);
                if($action==='xlsx')binary_response($xlsx,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            }
            $file=office_document('시장정보 통합 분석 검토본',$lines);
            office_archive($file,static function($z)use($lines){
                $s=brief_clean(office_xml($z,'Contents/section0.xml')->textContent);
                foreach($lines as $line)office_require(str_contains($s,brief_clean($line)),'본문 대조 실패');
            });
            if($action==='bundle'){
                $archive=office_archive('',static function($zip)use($file,$xlsx,$job){
                    $hashes=[];
                    foreach(['brief.hwpx'=>$file,'analysis.xlsx'=>$xlsx,'evidence.json'=>encode_data($job)] as $n=>$v){
                        office_add($zip,$n,$v);$hashes[]=hash('sha256',$v).'  '.$n;
                    }
                    office_add($zip,'SHA256SUMS.txt',implode("\n",$hashes));
                },true);
                binary_response($archive,'application/zip');
            }
            header('X-AI4PM-Verified: '.hash('sha256',$file));
            binary_response($file,'application/hwp+zip');
        }else throw new DemoProblem('업무 오류',404);
    }
    $metric=$px['reports'][$job['id']]??['id'=>$job['id'],'deps'=>$job['deps'],'events'=>$job['events'],'edition'=>$job['edition'],
      'team'=>$job['team'],'actor'=>$pilot??'방문자','title'=>$job['fields']['target'].' '.$job['fields']['month'].' '.$job['fields']['kind'],'tokens'=>$job['tokens'],'cost'=>$job['upper'],
      'created'=>time(),'wait'=>round(microtime(true)-$started,2),'elapsed'=>null,'returns'=>0];
    $metric['active']=($metric['active']??0)+min(14400,max(0,(int)($in['active']??0)));
    $metric['errors']??=0;
    if($action==='review'&&$job['state']==='보완 필요'&&in_array($in['issue']??'',['수치 오류','근거 오류','누락'],true))$metric['errors']++;
    $metric['rev']=count($job['history']);$metric['state']=$job['state'];
    if($action==='review'){
        if($job['state']==='보완 필요')$metric['returns']++;
        else $metric['elapsed']=time()-$metric['created'];
    }
    $px['reports'][$job['id']]=$metric;
    db()->beginTransaction();
    try{
    wk_index($pilot,$job,$data,$pilot??'방문자');
    if($pilot&&$action==='draft')query_db('INSERT INTO ai4pm_t1_review VALUES (?,?,0,?,UTC_TIMESTAMP())',[$job['id'],$pilot,encode_data($job)]);
    elseif($pilot){
        $updated=query_db('UPDATE ai4pm_t1_review SET rev=rev+1,body=? WHERE id=? AND rev=? AND author LIKE ?',[encode_data($job),$job['id'],$in['rev'],$scope]);
        require_demo($updated->rowCount()===1,'이미 변경된 문서입니다.',409);
    }
    px_save($pilot,$px);db()->commit();
    }catch(Throwable $ex){if(db()->inTransaction())db()->rollBack();throw $ex;}
    if(!$pilot)$_SESSION['t1'][$key]=$job;
    $px['seq']++;
    foreach($px['reports'] as &$record)$record['stale']=!px_current($px,$record);
    unset($record);return ['job'=>$job,'practice'=>$px];
}
