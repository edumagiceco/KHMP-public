<?php
declare(strict_types=1);
function t3OfficeTable(array $rows,int &$seq):string{
    $n=count($rows);$cols=count($rows[0]);$width=intdiv(44000,$cols);$height=2550*$n;
    $table='<hp:tbl id="'.(++$seq).'" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="'.$n.'" colCnt="'.$cols.'" cellSpacing="0" borderFillIDRef="4" noAdjust="0"><hp:sz width="'.($width*$cols).'" widthRelTo="ABSOLUTE" height="'.$height.'" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="141" right="141" top="141" bottom="141"/><hp:inMargin left="141" right="141" top="141" bottom="141"/>';
    foreach($rows as $i=>$row){
        $table.='<hp:tr>';
        foreach($row as $k=>$v){
            $table.='<hp:tc name="" header="'.($i?0:1).'" hasMargin="1" protect="0" editable="1" dirty="1" borderFillIDRef="4"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">'.office_para($seq,16,[[$i?7:8,(string)$v]]).'</hp:subList><hp:cellAddr colAddr="'.$k.'" rowAddr="'.$i.'"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="'.$width.'" height="2550"/><hp:cellMargin left="200" right="200" top="140" bottom="140"/></hp:tc>';
        }
        $table.='</hp:tr>';
    }
    return '<hp:p id="'.(++$seq).'" paraPrIDRef="16" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="7">'.$table.'</hp:tbl><hp:t/></hp:run></hp:p>';
}
function t3Paper($name,$period,$stage,$s,$a,$lines,$short=false){
    $seq=1101000000;$title='후행주기 분기 업무 보고';$initial=empty($s['unbased'])?$a['total']+$a['fixed']:'미확인';
    $scope=$s['scope']??'행정';
    $label=$s['accepted']??false?'예외 인정':($a['open']?'확인 필요':($a['total']?'예외 검토 필요':($a['fixed']?'정정 후 해소':'경고 없음')));
    if(!empty($s['unbased']))$label='비교 기준 미확인';
    $outstanding=array_values(array_filter($s['followups']??[],fn($f)=>empty($f['closed'])));
    $followInfo=isset($outstanding[0])?$outstanding[0]['due']:(!empty($s['followups'])?'후속 확인 완료':($s['follow']??''));
    $summary=["$name  /  $period  /  $stage","기준 자료  ".$a['range']." · ".$a['edition']." · ".$a['periodType'],
        "검토 범위  $scope · $label","원자료 대조  ".($a['fresh']?'계산 결과 보관':'재계산 필요').' · 기술 승인 제외',
        "후속 확인  ".($followInfo?:($a['open']?'경고별 대조 근거 확인':($a['total']?'예외 사유 확인':'검증 이력 보관'))),
        '담당 의견  '.mb_strimwidth(preg_replace('/\s+/u',' ',$s['memo']),0,110,'…'),
        '보고 권고  '.(!empty($s['accepted'])?($outstanding?'예외 인정 완료 · 후속 확인일에 기록 대조':'예외 후속 기록 확인'):mb_strimwidth($s['ai']['focus']??'문안 미작성',0,110,'…'))];
    $xml=office_para($seq,58,[[115,$title]]);
    foreach($summary as $i=>$line){
        $xml.=office_para($seq,$i===0?65:60,[[$i?118:125,$line]]);
        if($i===1)$xml.=t3OfficeTable([['최초 경고','정정 해소','잔여 경고','대조 미완료'],[$initial,$a['fixed'],$a['total'],$a['open']]],$seq);
    }
    $xml.=office_para($seq,63,[[120,'합성 자료 · 부서장 요약 / '.$a['hash'].' / '.$a['engine']]]);
    if(!$short){
        $xml.=str_replace('pageBreak="0"','pageBreak="1"',office_para($seq,58,[[115,'붙임 1   취합 및 행정 검토 내역']]));
        foreach($lines as $line){
            $heading=preg_match('/^\d\. /u',$line);
            if(str_starts_with($line,'4. 행정'))$xml.=str_replace('pageBreak="0"','pageBreak="1"',office_para($seq,58,[[115,'붙임 2   문안 검증과 판본 이력']]));
            foreach(preg_split('/\R/u',$line) as $v)$xml.=office_para($seq,$heading?61:60,[[$heading?121:118,$v]]);
        }
    }
    return office_hwpx('briefing.hwpx',['META_TITLE'=>$title,'IDENTITY'=>'연료실 · AI4PM / 합성 실증'],['<!--BODY-->'=>$xml],implode("\n",$summary));
}
