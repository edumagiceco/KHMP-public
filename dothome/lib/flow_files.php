<?php
declare(strict_types=1);
function flow_documents(array $j,string $kind):string {
    $titles=['summary'=>'부서장 분기 검토 요약','purchase'=>'구매 검토 인계서','review'=>'문장과 판단 근거 대조','training'=>'업무 인수인계 기록','xlsx'=>'분기 전망 대조표'];
    $label=fq_choice($kind,array_keys($titles));
    $lines=[$j['id'].' · V'.$j['revision'].' / 기준일 '.$j['cutoff'].' / 합성 자료 · 미승인'];
    $sheet=[['사례','품목','검토 판본','발행호 · 표','권역·유형·연도','단위','이전호','최신호','도구','채택','판정','구매 인계']];
    foreach(FQ_PRODUCTS as $k=>$name){
        $x=$j['items'][$k];$s=$x['source'];$a=$x['result'];$d=$x['decision'];$b=$s['current'];$link=$j['flow']['handoffs'][$k]??null;
        $lines[]='시장 근거  '.$name.' · '.$x['rev'].'차';
        if(($j['flow']['market']['code']??null)===$k)$lines[]='시장분석 업무번호  '.$j['flow']['market']['id'].' · '.$j['flow']['market']['note'];
        if(isset($j['flow']['references'][$k])){
            $r=$j['flow']['references'][$k];
            $lines[]=(str_starts_with($r['version'],'T1-')?'합성 분석  ':'공개 조사  ').$r['version'].' · '.$r['cut'].' / 출처 '.$r['count'].'건 / 판본 '.substr($r['hash'],0,12);
        }
        if($a['hold']){
            $lines[]='검토 의견  자료 보류 · '.implode(' / ',$a['hold']);
            $sheet[]=[$j['id'],$name,(string)$x['rev'],'보류',implode(' / ',$a['hold'])];continue;
        }
        $state=$d['result']??'미결';
        $sheet[]=[$j['id'],$name,(string)$x['rev'],$b['edition'].' · '.$b['table'],$b['region'].' '.$b['term'].' '.$b['year'],$b['unit'],
           fq_num($s['prior']['value']),fq_num($b['value']),fq_num($a['proposal']),fq_num($d['value']??null),$state,$link['state']??'미전달'];
        if($label==='purchase'&&(!isset($d['value'])||!$link||$link['state']!=='검토 완료'||$link['rev']!==$d['adoptedRev'])){
            $lines[]='검토 의견  인용 보류 · '.($link['state']??'수신 및 검토 전');continue;
        }
        $lines[]='판정  '.$state.' / 기준 '.$b['region'].' '.$b['year'].' '.$b['term'].' · 발행처 '.fq_num($b['value']).' / 채택 '.fq_num($d['value']??null);
        if($label==='purchase')$lines[]='검토 번호  '.$link['ref'].' · '.$link['recipient'];
        $lines[]=$d['wording']??$a['summary'];
        if($d)$lines[]='검토 의견  '.$d['reason'].' · '.$d['question'].' / '.$d['owner'].' '.$d['next'];
        if(in_array($label,['review','purchase','training'],true)){
            foreach(['prior','current'] as $f)$lines[]=$s[$f]['edition'].' / '.$s[$f]['page'].'쪽 표 '.$s[$f]['table'].' / '.$s[$f]['scenario'].'행 '.$s[$f]['year'].'열';
            foreach(['included','excluded','scale'] as $field)if(!empty($d[$field]))$lines[]=$d[$field];
            foreach(flow_flags($j,$k) as $flag)$lines[]=$flag;
        }
        if($label==='training')foreach($j['rules'] as $rule)if($rule['product']===$k)
            $lines[]=$rule['condition'].' / 예외 '.$rule['exception'].' / '.(isset($rule['retired'])?'적용 중단':'유효기한 '.$rule['valid']);
    }
    if($label==='xlsx')return office_workbook($sheet);
    $file=office_document($titles[$label],$lines);
    office_archive($file,static function($z)use($lines){
        $s=brief_clean(office_xml($z,'Contents/section0.xml')->textContent);
        foreach($lines as $line)office_require(str_contains($s,brief_clean($line)),'검토 문서 대조 오류');
    });
    return $file;
}
function flow_restore($data,string $actor):array {
    require_demo(is_array($data)&&isset($data['items'])&&is_array($data['items']),'원본 증빙을 확인하세요.');
    $date=fq_date($data['cutoff']??'');
    require_demo($date<=date('Y-m-d')&&$date>='2020-01-01','기준일을 확인하세요.');
    $j=fq_build($date);flow_init($j);
    foreach(FQ_PRODUCTS as $k=>$label){
        $raw=$data['items'][$k]['source']??null;
        require_demo(is_array($raw),'세 품목의 원본이 모두 필요합니다.');
        $src=fq_entry($raw,$k);
        $j['items'][$k]['source']=$src;$j['items'][$k]['result']=fq_assess($src,$date,$k);
    }
    $j['flow']['policy']['ai']='차단';
    $j['flow']['restoredFrom']=fq_text($data['id']??'',20);
    $j['flow']['policy']['backup']='점검 완료';
    flow_event($j,$actor,'restore','all','자료만 복구 · 판정 및 권한 승계 없음');
    return $j;
}

