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
        '후속'=>['기한'],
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
    if(in_array($key,['수량','마감일','통화','인도일'],true)){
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
    return [$v,['field'=>$key,'before'=>$before[$key],'after'=>$value,'diff'=>$diff,'impact'=>in_array($key,['수량','인도일','통화','마감일'],true)?'연결 대장 재검토':'대장 기준값 유지']];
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
        $verified=[];$hits=0;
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
                if($patch&&$patch['field']===$k)$hits++;
            }
            $verified[$file]=hash('sha256',$raw);
        }
        if($patch)require_demo($hits>=2,'정정 대상 문서 반영 부족',409);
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
    return $last;
}
function df_seen($uid,$pilot,$id):int{
    if(!$pilot)return $_SESSION['seen'][$uid][$id]??0;
    return (int)query_db("SELECT ver FROM ai4pm_reads WHERE actor=? AND job=?",[$uid,$id])->fetchColumn();
}
function df_mark($uid,$pilot,$id,$rev):void{
    if(!$pilot){$_SESSION['seen'][$uid][$id]=$rev;return;}
    query_db("INSERT INTO ai4pm_reads VALUES(?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE ver=GREATEST(ver,?),stamp=UTC_TIMESTAMP()",[$uid,$id,$rev,$rev]);
}
