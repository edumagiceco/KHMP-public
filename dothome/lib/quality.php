<?php
declare(strict_types=1);

// Separate status cues from evidence of performance. These are review aids,
// not an assertion that the entire document is verified.
function quality_phase(string $s):string {
    $s=preg_replace('/(?:당초\s*)?계획대로|as planned/iu','',$s);
    if(preg_match('/(?:발표|공개|제시|확인)되지\s*않|미발표|미공개/u',$s))return '미확인 · 범위 점검';
    $s=preg_replace('/(?:완료|체결|확정|인도).{0,8}(?:아니|않|없|미확인)|미확정|미체결|미승인/u','대기 중',$s);
    $s=preg_replace('/(?:완료|체결|확정|시작|착수|승인|인도)\s*(?:할\s*)?(?:예정|계획)/u','예정',$s);
    $statuses=[];
    foreach([
        '정정·철회'=>'정정|철회|취소|withdrawn|correction',
        '미확정·대기'=>'회신 대기|승인 대기|승인(?:을)? 기다리|대기 중|awaits final approval|pending',
        '공급 확정'=>'공급.{0,12}확정|confirmed the supply',
        '이행 완료'=>'인도(?:를)? 완료|납품 완료|delivered in full',
        '계약 체결'=>'계약.{0,8}체결|signed (?:a |the )?(?:contract|agreement)',
        '초기 착수'=>'초기.{0,22}(시작|가동|운영|개시)|initial (?:operations|extraction)|commenced|operations have begun',
        '계획·예정'=>'목표|계획|예정|가능성|expected to|plans? to|targeting',
    ] as $phase=>$re)if(preg_match('~'.$re.'~iu',$s))$statuses[]=$phase;
    if($statuses)return implode(' / ',$statuses);
    if(preg_match('/확인해야|확인한다|여부|확인 필요/u',$s))return '후속 확인';
    return preg_match('/발표|확정|승인|announced|approved/iu',$s)?'발표·확인':'상태 직접 확인';
}
function quality_measures(string $s):array {
    $text=str_ireplace(['six cycles','twelve cycles'],['6 cycles','12 cycles'],$s);
    return array_values(array_unique(array_filter(research_numbers($text),fn($v)=>preg_match('/주기|기|개|톤|%|건|달러|유로|kg|lb|MW|GW/u',$v))));
}
function quality_compare(array $job):array {
    $map=array_column($job['sources'],null,'id');
    $result=[];
    foreach($job['events']??[] as $event){
        $docs=[];$common=null;$titles=0;
        foreach($event['refs'] as $id){
            $s=$map[$id];
            $only=($s['basis']??'')==='발표 제목';
            if($only)$titles++;
            $values=$only?[]:quality_measures($s['text']);
            $common=$common===null?$values:array_values(array_intersect($common,$values));
            $docs[]=['ref'=>$id,'phase'=>$only?'제목만 확인':quality_phase($s['text']),
                'date'=>$s['date'],'eventDate'=>$s['eventDate']??'','values'=>$values];
        }
        $label=$titles?'본문 미확보 · 추가 조사':(count($docs)===1?'단일 자료':
            ($common?'공통 수치 확인 · 대상 대조 필요':'복수 본문 · 수치와 시점 대조 필요'));
        $result[]=['event'=>$event['id'],'title'=>$event['title'],'label'=>$label,'docs'=>$docs,'common'=>count($docs)>1?($common??[]):[]];
    }
    return $result;
}
function quality_attributes(string $part,array $refs,array $map):array {
    $names=[];
    foreach($refs as $id){
        $org=$map[$id]['org']??'';
        if($org!==''&&mb_stripos($part,$org)!==false)$names[]=$org;
    }
    preg_match_all('/[a-z]*[A-Z][A-Za-z0-9-]+(?: [A-Z][A-Za-z0-9-]+)*|[가-힣]{2,}(?=\s+(?:원전|사업|프로젝트|추가 공급))/u',$part,$m);
    $names=array_merge($names,$m[0]);
    preg_match_all('/(?:20\d\d년\s*)?\d{1,2}월(?:\s*(?:\d{1,2}일|첫 주|초|중순|말))?|20\d\d년(?:까지)?|\d+년\s*앞당김/u',$part,$times);
    preg_match_all('/승인\s*(?:대기|여부|조건)|미확정|가능성|예정|초기|목표|조건부|계획|대기|기다리|확인해야|미확인|확인 필요|인도와 구분|추정|최종 승인/u',$part,$conditions);
    return ['subjects'=>array_values(array_unique($names)),'dates'=>$times[0],'conditions'=>array_values(array_unique($conditions[0]))];
}
function quality_units(array $c,array $map):array {
    $parts=preg_split('/(?<=[.?!。])\s+|[;；]|\s+(?:그러나|반면|또한)\s+|(?:(?<=했으나)|(?<=됐으나)|(?<=지만)|(?<=으며)|(?<=이며)|(?<=했고)|(?<=됐고)|(?<=하고)|(?<=하며)),?\s+/u',$c['text'],-1,PREG_SPLIT_NO_EMPTY);
    $rows=[];
    foreach($parts as $part){
        $numbers=quality_measures($part);
        $refs=[];$compatible=[];
        foreach($c['refs'] as $id){
            if(!isset($map[$id]))continue;
            $s=$map[$id];$raw=$s['text'];
            if(array_diff($numbers,quality_measures($raw)))continue;
            $compatible[]=$id;
            $tokens=preg_split('/[^\p{L}\d]+/u',mb_strtolower($part));
            foreach($tokens as $word){
                $word=preg_replace('/(?:에서|으로|와|과|을|를|은|는|이|가|의)$/u','',$word);
                if(mb_strlen($word)>=3&&mb_stripos($raw,$word)!==false){$refs[]=$id;break;}
            }
        }
        $rows[]=quality_attributes($part,$c['refs'],$map)+['text'=>$part,'phase'=>quality_phase($part),'values'=>$numbers,'refs'=>$refs?:$compatible,
            'match'=>$refs?'용어 대조':($numbers&&!$compatible?'수치 귀속 확인':'문맥 확인')];
    }
    return $rows;
}
function quality_enrich(array &$j,array &$checks):void {
    $j['cross']=quality_compare($j);
    $map=array_column($j['sources'],null,'id');
    $j['units']=[];$used=[];
    foreach($j['claims'] as $c){
        $j['units'][$c['id']]=quality_units($c,$map);
        $used=array_merge($used,$c['refs']);
    }
    foreach($j['events']??[] as $event){
        if(!array_intersect($event['refs'],$used)){
            $checks[]=['id'=>sprintf('V%02d',count($checks)+1),'state'=>'warn','label'=>'사건 미인용','detail'=>$event['id'].' · 보고 문장에 없어 본문의 추가 조사 항목으로 보존합니다.','refs'=>$event['refs'],'claim'=>''];
        }
    }
    $j['markers']=quality_markers($j);
    foreach($j['markers'] as $marker)if(!$marker['covered']){
        $checks[]=['id'=>sprintf('V%02d',count($checks)+1),'state'=>'warn','label'=>'수량·시점 원문 대조',
            'detail'=>$marker['id'].' '.$marker['text'].' / 인용 문장의 대응 수치를 확인하지 못해 본문에 원문 단서를 보존했습니다. 대상과 조건을 확인하세요.','refs'=>$marker['refs'],'claim'=>''];
    }
    $j['unresolved']=[];
    foreach($checks as &$v){
        $level=match($v['state']){
            'fail'=>'승인 보류','pass'=>'규칙 통과',
            default=>match($v['label']){
                '검색 결과의 한계','판단과 사실의 구분','영문 표기 대조','편집 후 재검토'=>'참고',
                '제목만 확인','조사 범위 확인','단일 발행처','사건 미인용'=>'추가 조사',
                default=>'담당자 필수'
            }
        };
        $v['level']=$level;
        if((($j['decisions'][$v['id']]['state']??'')==='추가 조사'||in_array($level,['담당자 필수','추가 조사'],true))&&
            !in_array($j['decisions'][$v['id']]['state']??'', ['확인 완료','오탐 확인'],true))$j['unresolved'][]=$v['id'];
    }
    unset($v);
}


// Detect high-value source markers before pagination. Preserve the exact source
// spelling of quantities and deadlines instead of inferring a delivery date.
function quality_markers(array $j):array {
    if(($j['mode']??'')!=='api')return [];
    $entries=[];
    foreach($j['sources'] as $s){
        if($s['kind']!=='web'||($s['basis']??'')==='발표 제목')continue;
        $refs=$s['id'];
        $body=implode(' ',array_column(array_filter($j['claims'],fn($c)=>in_array($refs,$c['refs'],true)),'text'));
        $event='';
        foreach($j['events'] as $ev)if(in_array($refs,$ev['refs'],true))$event=$ev['id'];
        $patterns=[
            '추가 규모'=>'/(?:추가(?:로|분)?\s*[\d,.]+\s*(?:개\s*)?(?:주기|기|톤|kg|MW|GW)|\d+\s*(?:개\s*)?주기(?:분(?:량)?)?(?:의|을|를)?\s*추가\s*공급|additional\s+(?:[\d,.]+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(?:cycles?|reactors?|tonnes?|MW|GW))/iu',
            '기한·목표 단서'=>'/\bby\s+20\d\d\b|20\d\d년(?:까지|을?\s*목표)/iu',
            '변경 폭'=>'/\b\d+\s+years?\s+(?:ahead of|earlier than|later than)|\d+년\s*(?:앞당|연기|단축)/iu'
        ];
        foreach($patterns as $tag=>$pattern){
            preg_match_all($pattern,$s['text'],$matches);
            foreach(array_unique($matches[0]) as $value){
                $localized=str_ireplace(['six cycles','twelve cycles'],['6 cycles','12 cycles'],$value);
                $n=research_numbers($localized)[0]??'';
                $present=$n!==''&&in_array($n,research_numbers($body),true);
                if($tag==='기한·목표 단서'&&preg_match('/20\d\d/',$value,$year))$present=str_contains($body,$year[0].'년');
                $key=$event.'-'.$tag.'-'.($n?:$value);
                if(!isset($entries[$key]))$entries[$key]=['id'=>sprintf('K%02d',count($entries)+1),
                    'event'=>$event,'text'=>$event.' · '.$tag.' · '.preg_replace(
                        ['/^by (20\d\d)$/i','/^(\d+) years? (?:ahead of|earlier than)$/i','/^(\d+) years? later than$/i'],
                        ['$1년까지 ($0)','$1년 앞당김 ($0)','$1년 늦춤 ($0)'],$value),'covered'=>false,'refs'=>[]];
                $entries[$key]['covered']=$entries[$key]['covered']||$present;
                $entries[$key]['refs'][]=$refs;
            }
        }
    }
    return array_values($entries);
}

