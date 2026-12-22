<?php
declare(strict_types=1);
const DF_PARTS=['추진 배경과 목적','직전 검토 이력','적용 기준과 예외','협의 부서와 의견','제출 서류·문의 창구','검토 일정과 후속 조치','붙임 목록'];
const DF_MAP=['구매계약 추진안'=>[0,1,2,3,4,5,6],'입찰안내서'=>[4,2,5,6],'신구조문대비표'=>[1,2,3],'결재 요약본'=>[0,3,5,6]];
function df_schema():void{
    db()->exec('CREATE TABLE IF NOT EXISTS ai4pm_doc_versions (origin CHAR(15) PRIMARY KEY,child CHAR(15) UNIQUE,phase VARCHAR(16),fieldname VARCHAR(64),expires DATETIME,INDEX(expires)) ENGINE=InnoDB');
    db()->exec('CREATE TABLE IF NOT EXISTS ai4pm_doc_files (job CHAR(15) PRIMARY KEY,ver INT,digest CHAR(64),bytes MEDIUMBLOB,expires DATETIME,INDEX(expires)) ENGINE=InnoDB');
    db()->exec('CREATE TABLE IF NOT EXISTS ai4pm_reads (actor CHAR(4),job CHAR(15),ver INT,stamp DATETIME,PRIMARY KEY(actor,job)) ENGINE=InnoDB');
    foreach(['ai4pm_doc_files','ai4pm_doc_versions'] as $table)query_db("DELETE FROM $table WHERE expires<=UTC_TIMESTAMP() LIMIT 40");
    query_db('DELETE FROM ai4pm_reads WHERE stamp<UTC_TIMESTAMP()-INTERVAL 90 DAY LIMIT 40');
}
function df_version($id){
    return query_db('SELECT child,phase,fieldname FROM ai4pm_doc_versions WHERE origin=? AND expires>UTC_TIMESTAMP()',[$id])->fetch();
}
function df_values($v){
    $data=[];
    foreach($v as $k=>$val){
        if($k==='문안'){foreach($val as $i=>$x)$data[DF_PARTS[$i]]=$x;}
        elseif($k!=='정정내용')$data[$k]=is_array($val)?implode(' / ',$val):(string)$val;
    }
    return $data;
}
function df_options($kind,$v){
    return match($kind){
        '구매'=>array_merge(DF_PARTS,['수량','마감일','통화','인도일','사유']),
        '대장'=>['실적','청구액','사유'],
        '성과'=>['기존분','개선분','수정','누락'],
        '면담'=>['답변','조치'],
        '판독'=>['UNIT','PERIOD','COUNT','DAYS'],
        '후속'=>['기한'],'주기검토'=>['검토의견'],
        default=>[]
    };
}
function df_patch($r,$in){
    $old=end($r['events'])['data'];$v=$old;
    $key=fq_choice($in['field']??'',df_options($r['kind'],$old));
    $before=df_values($old);$value=relay_text($in['newValue']??'',220);
    require_demo($before[$key]!==$value,'기존과 다른 정정값이 필요합니다.');
    $i=array_search($key,DF_PARTS,true);
    if($i!==false)$v['문안'][$i]=$value;else $v[$key]=$value;
    $extra=$in['extra']??[];
    require_demo(is_array($extra)&&array_is_list($extra)&&count($extra)<=10&&(!$extra||$r['kind']==='구매'),'구매 정정 항목 확인');
    $keys=[$key];
    foreach($extra as $part){
        $k=fq_choice($part['field']??'',df_options($r['kind'],$old));
        $val=relay_text($part['value']??'',220);
        require_demo(!in_array($k,$keys,true)&&$before[$k]!==$val,'중복 또는 미변경 항목');
        $keys[]=$k;$ix=array_search($k,DF_PARTS,true);
        if($ix!==false)$v['문안'][$ix]=$val;else $v[$k]=$val;
    }
    $affected=array_values(array_intersect($keys,['수량','마감일','통화','인도일']));
    if($affected){
        $v['본문']=relay_text($in['body']??'',5000);
        require_demo($v['본문']!==$old['본문'],'조건이 바뀐 본문도 함께 대조하세요.');
    }
    if($r['kind']==='판독'){
        require_demo((bool)preg_match(['UNIT'=>'/^[A-Z]$/D','PERIOD'=>'/^20\d\dQ[1-4]$/D','COUNT'=>'/^\d{1,6}$/D','DAYS'=>'/^\d{1,4}$/D'][$key],$value),'판독값 형식 오류');
        $v['변경']=$key.' '.$before[$key].' → '.$value;
    }
    if(in_array($key,['기존분','개선분'],true))require_demo(is_numeric($value)&&(float)$value>0,'시간은 양수로 입력하세요.');
    if($r['kind']==='후속')pass_date($value);
    else relay_payload($r['kind'],$v,$r['writer']);
    $after=df_values($v);$diff=[];
    foreach($before as $k=>$x)$diff[]=[$k,$x,$after[$k],$x!==$after[$k]?'변경':'유지'];
    return [$v,['field'=>$key,'before'=>$before[$key],'after'=>$value,'diff'=>$diff,'extra'=>$extra,'impactKey'=>$affected[0]??$key,'impact'=>$affected?'연결 대장 재검토':'대장 기준값 유지']];
}
function df_items($r){
    $v=end($r['events'])['data'];$fields=df_values($v);$docs=[];
    if($r['kind']==='구매'){
        foreach(DF_MAP as $name=>$indices){
            $keys=array_merge(['수량','마감일','통화','인도일','단위','본문'],array_map(fn($i)=>DF_PARTS[$i],$indices));
            if($name!=='입찰안내서')$keys=array_merge($keys,['사유','시장요약','검토한계']);
            $docs[$name.'.hwpx']=array_intersect_key($fields,array_flip($keys));
        }
    }else $docs['행정 검토 결과.hwpx']=$fields;
    $docs['조건대조표.xlsx']=$fields;
    return $docs;
}
function df_read($bytes,$sheet){
    return office_archive($bytes,static function($z)use($sheet){
        $doc=office_xml($z,$sheet?'xl/worksheets/sheet1.xml':'Contents/section0.xml');
        $xp=new DOMXPath($doc);
        $nodes=$xp->query($sheet?'//*[local-name()="c"]':'//*[local-name()="p"]');
        $texts=[];
        foreach($nodes as $n)$texts[]=$n->textContent;
        return $texts;
    });
}
function df_check($r,$bytes){
    $docs=df_items($r);
    $patch=$r['patch']??null;
    if($patch){
        $now=df_values(end($r['events'])['data']);
        require_demo($patch['after']!==$patch['before']&&($now[$patch['field']]??null)===$patch['after'],'정정 미반영',409);
        foreach($patch['diff'] as [$key,$old,$new,$state])require_demo(($now[$key]??null)===$new,'검토본과 제출값 불일치',409);
    }
    return office_archive($bytes,static function($z)use($r,$docs,$patch){
        $verified=[];$hits=[];
        foreach($docs as $file=>$fields){
            $raw=office_part($z,$file);$sheet=str_ends_with($file,'.xlsx');$text=df_read($raw,$sheet);
            $clean=fn($v)=>preg_replace('/\s+/u','',(string)$v);
            $text=array_map($clean,$text);
            require_demo(in_array($r['id'],$text,true),'결과물 식별번호 불일치',409);
            $index=6;
            foreach($fields as $k=>$value){
                if($sheet){
                    $ok=($text[$index]??null)===$clean($k)&&($text[$index+1]??null)===$clean($value);$index+=2;
                }else{
                    $ok=in_array($clean($k.'  '.$value),$text,true);
                }
                require_demo($ok,'산출 문서 대조 실패 · '.$file.' / '.$k,409);
                $hits[$k]=($hits[$k]??0)+1;
            }
            $verified[$file]=hash('sha256',$raw);
        }
        if($patch)foreach(array_merge([$patch['field']],array_column($patch['extra']??[],'field')) as $key)require_demo(($hits[$key]??0)>=2,'정정 대상 문서 반영 부족',409);
        return $verified;
    });
}
function df_build($r){
    $items=df_items($r);
    $stamp=$r['id'].' · V'.$r['rev'].' · '.($r['basis']?:'합성 업무');
    return office_archive('',static function($z)use($items,$stamp,$r){
        foreach($items as $name=>$fields){
            $lines=[$r['id'],$stamp];$rows=[['항목','확인값'],['제출 업무번호',$r['id']],['제출 판본',$stamp]];
            foreach($fields as $key=>$value){
                $lines[]=$key.'  '.preg_replace('/\R/u',' ',$value);$rows[]=[$key,$value];
            }
            office_add($z,$name,str_ends_with($name,'.xlsx')?office_workbook($rows):office_document(str_replace('.hwpx','',$name),$lines));
        }
        if(isset($r['patch']))office_add($z,'변경전후.xlsx',office_workbook(array_merge([['항목','이전','현재','판정']],$r['patch']['diff'])));
        office_add($z,'source.json',encode_data(['id'=>$r['id'],'version'=>$r['rev'],'basis'=>$r['basis'],'data'=>end($r['events'])['data'],'patch'=>$r['patch']??null,'ai'=>$r['sourceAI']??null]));
    },true);
}
function df_store(&$r){
    $bytes=df_build($r);$files=df_check($r,$bytes);
    $digest=hash('sha256',$bytes);
    $r['artifact']=['version'=>$r['rev'],'digest'=>$digest,'files'=>$files];
    query_db('REPLACE INTO ai4pm_doc_files VALUES(?,?,?,?,(SELECT expires FROM ai4pm_pass WHERE id=?))',[$r['id'],$r['rev'],$digest,$bytes,$r['id']]);
}
function df_fetch($r){
    $f=query_db('SELECT * FROM ai4pm_doc_files WHERE job=? AND expires>UTC_TIMESTAMP()',[$r['id']])->fetch();
    require_demo($f&&isset($r['artifact'])&&$r['artifact']['version']===(int)$f['ver']&&hash('sha256',$f['bytes'])===$r['artifact']['digest']&&df_check($r,$f['bytes'])===$r['artifact']['files'],'실제 산출물 누락 또는 불일치 · 재제출 필요',409);
    return $f['bytes'];
}
function df_download($r){
    $bytes=df_fetch($r);
    $zip=office_archive($bytes,static function($z)use($r){
        office_add($z,'record.json',json_encode($r,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE));
        $lines=[$r['id'].' V'.$r['rev'].' · '.$r['stage'],'제출 파일 SHA-256 '.$r['artifact']['digest']];
        foreach($r['events'] as $n=>$event)$lines[]='V'.($n+1).' '.$event['time'].' '.$event['who'].' '.$event['stage'].' / '.$event['memo'];
        office_add($z,'검토기록.txt',implode("\n",$lines));
    },true);
    binary_response($zip,'application/zip',$r['id'].'-V'.$r['rev'].'.zip');
}
function df_impacted($id){
    $last=null;
    for($i=0;$i<60;$i++){
        $v=df_version($id);
        if(!$v||$v['phase']!=='final')break;
        if(in_array($v['fieldname'],['수량','인도일','마감일','통화'],true))$last=$v;
        $id=$v['child'];
    }
    if($last)$last['child']=$id;return $last;
}
function df_seen($uid,$pilot,$id):int{
    if(!$pilot)return $_SESSION['seen'][$uid][$id]??0;
    return (int)query_db("SELECT ver FROM ai4pm_reads WHERE actor=? AND job=?",[$uid,$id])->fetchColumn();
}
function df_mark($uid,$pilot,$id,$rev):void{
    if(!$pilot){$_SESSION['seen'][$uid][$id]=$rev;return;}
    query_db("INSERT INTO ai4pm_reads VALUES(?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE ver=GREATEST(ver,?),stamp=UTC_TIMESTAMP()",[$uid,$id,$rev,$rev]);
}

// A follow-up is derived from the immutable source ledger, once per active lineage.
function df_follow($old,$uid,$lock=false){
    $target=df_impacted($old['parent']);
    require_demo($old['kind']==='대장'&&$old['stage']==='종결'&&$old['writer']===$uid&&$target&&$target['phase']==='final'&&!df_version($old['id']),'재검토할 종결 대장이 아닙니다.',409);
    $id=$target['child'];
    while($next=df_version($id)){
        require_demo($next['phase']==='final','정정 검토가 끝난 뒤 진행하세요.',409);
        $id=$next['child'];
    }
    $raw=query_db("SELECT snapshot FROM ai4pm_pass WHERE id=? AND expires>UTC_TIMESTAMP()".($lock?' FOR UPDATE':''),[$id])->fetchColumn();
    $p=$raw?json_decode($raw,true):null;
    require_demo($p&&$p['stage']==='종결'&&$p['kind']==='구매'&&in_array($uid,[$p['writer'],$p['receiver']],true)&&relay_valid($p,$uid),'정정 구매본의 접근권한과 유효성을 확인하세요.',409);
    $dup=query_db("SELECT id FROM ai4pm_pass WHERE writer=? AND expires>UTC_TIMESTAMP() AND JSON_UNQUOTE(JSON_EXTRACT(snapshot,'$.replacesLedger'))=? AND stage NOT IN ('취소','사유 종결','대체 종결') FOR UPDATE",[$uid,$old['id']])->fetchColumn();
    require_demo(!$dup,'이미 대체 업무가 생성됐습니다.',409);
    $v=end($old['events'])['data'];$a=end($p['events'])['data'];
    $v['판본']=(string)((int)$v['판본']+1);
    $v['계획']=$a['수량'];$v['단위']=$a['단위'];
    $v['분기']=substr($a['인도일'],0,4).'Q'.ceil((int)substr($a['인도일'],5,2)/3);
    $v['원본']=$id.' / 이전 대장 '.$old['id'];$v['사유']='상위 변경 대조 · '.$target['fieldname'];
    return [$p,relay_payload('대장',$v,$uid)];
}
function df_overview(&$rows){
    $idx=[];$families=[];$replacements=[];
    foreach($rows as $i=>$r){
        $idx[$r['id']]=$i;
        if(isset($r['replacesLedger'])&&!in_array($r['stage'],['취소','대체 종결','사유 종결'],true))$replacements[$r['replacesLedger']]=$r['id'];
    }
    foreach($rows as &$r){
        $line=[$r['id']];$x=$r;
        while(isset($x['previous'],$idx[$x['previous']])&&!in_array($x['previous'],$line,true)){
            $x=$rows[$idx[$x['previous']]];array_unshift($line,$x['id']);
        }
        $r['lineage']=$line;
        if($r['kind']==='구매')$families[$r['id']]=$line[0];
    }unset($r);
    // Include ledgers invisible to a co-reviewer in totals, never in the response.
    $visibleCount=count($rows);
    if($families){
        $keys=array_keys($families);$marks=implode(',',array_fill(0,count($keys),'?'));
        $q=query_db("SELECT id,snapshot FROM ai4pm_pass WHERE expires>UTC_TIMESTAMP() AND JSON_UNQUOTE(JSON_EXTRACT(snapshot,'$.parent')) IN ($marks)",$keys);
        while($entry=$q->fetch()){
            if(isset($idx[$entry['id']]))continue;
            $x=json_decode($entry['snapshot'],true);
            if($x['kind']!=='대장')continue;
            $x['supersession']=df_version($x['id'])?:null;
            $x['impact']=df_impacted($x['parent']);
            $x['valid']=relay_valid($x,$x['writer']);
            if(isset($x['replacesLedger'])&&!in_array($x['stage'],['취소','대체 종결','사유 종결'],true))$replacements[$x['replacesLedger']]=$x['id'];
            $idx[$x['id']]=count($rows);$rows[]=$x;
        }
    }
    $stats=[];
    foreach($rows as &$r){
        if($r['kind']!=='대장'||!$r['parent']||in_array($r['stage'],['취소','사유 종결','대체 종결'],true))continue;
        $family=$families[$r['parent']]??$r['parent'];
        $next=$replacements[$r['id']]??null;
        $r['substitute']=$next&&$idx[$next]<$visibleCount?$next:null;
        if($r['supersession']&&$r['supersession']['phase']==='final')continue;
        if($next){
            $child=$rows[$idx[$next]];
            $r['resolution']=$child['stage']==='종결'?'대체 종결':'대체 검토 중';
            continue;
        }
        $r['needsReview']=(bool)$r['impact'];
        if($r['needsReview'])$r['resolution']='재검토 필요';
        $stats[$family]??=['total'=>0,'open'=>0];
        $stats[$family]['total']++;
        if(!$r['valid']||$r['stage']!=='종결'||$r['supersession'])$stats[$family]['open']++;
    }unset($r);
    $rows=array_slice($rows,0,$visibleCount);
    foreach($rows as &$r)if($r['kind']==='구매'){
        $r['chain']=$stats[$families[$r['id']]]??['total'=>0,'open'=>0];
        $r['chain']['complete']=$r['valid']&&$r['stage']==='종결'&&!$r['supersession']&&!$r['chain']['open'];
    }
}
