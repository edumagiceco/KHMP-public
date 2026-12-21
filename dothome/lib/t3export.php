<?php
declare(strict_types=1);
require_once __DIR__.'/office.php';
require_once __DIR__.'/t3paper.php';
function pilotExport($kind,$id,$period,$h,$history):never{
    $name=$id.'-v'.$h['v'];
    $record=$h['frozen']??pilotFreeze($id,$period,$h,$history);
    $zip=base64_decode($record,true);
    if($kind==='bundle')binary_response($zip,'application/zip',$name.'.zip');
    $file=$kind==='brief'?'brief.hwpx':$name.'.hwpx';
    $doc=office_archive($zip,fn($z)=>office_part($z,$file));
    binary_response($doc,'application/hwp+zip',$file);
}
function pilotFreeze($id,$period,$h,$history):string{
    $s=$h['state'];$a=pilotMeta($s,$period);$d=json_decode($s['raw'],true,40);
    $r=$d['result'];$v=$h['v'];$ai=$s['ai']??null;
    $name=$id.'-v'.$v;
    $stage=$h['stage'].(!empty($s['accepted'])?' · 예외 인정':'');
    $scope=$s['scope']??'행정';
    $lines=["$name   /   $period   /   $stage   /   $scope 검토",
      '문서번호 '.$name.' · 작성부서 '.($s['department']??'연료실 실습').' · 배포 범위 '.($s['distribution']??'교육용'),
      '실습 서식 A-02 · 작성일 '.($h['date']??'이전 기록').' · 판정 기록 '.$h['actor'].' · 사내 결재용 아님',
      '1. 기준 자료 및 검토 범위',
      "원자료 {$a['range']} · {$a['edition']} · 자료판 {$a['hash']}",
      '기간 대조 · '.($a['mismatch']?'차이 있음':'일치').' / 사유 '.(($s['reason']??'')?:'해당 없음'),
      "접수 {$r['nSub']} / {$r['nPlants']}곳 · 호기 ".count($r['units']).'개 · 주기계획 '.count($d['fc']['plan']['rows']??[]).'건',
      '전망 '.($a['fresh']?'계산됨':'재계산 필요').' · 본 문서는 합성 자료 행정 기록이며 기술 승인을 포함하지 않습니다.',
      '2. 원본 취합 및 변경 내역'];
    foreach($r['hubRows']??[] as $x)if(!empty($x['label'])&&empty($x['sub']))$lines[]=$x['label'].' · 원표 저장량 '.($x['cur']??'—').' / 용량 '.($x['cap']??'—').' (다발)';
    foreach($d['settings']['unitFix']??[] as $k=>$x)$lines[]='담당자 수정 '.$k.' · '.encode_data($x);
    $lines[]='3. 자료 대조 및 정정';
    $lines[]="잔여 경고 {$a['total']}건 · 대조 미완료 {$a['open']}건 · 정정 후 해소 {$a['fixed']}건";
    foreach($r['issues'] as $i=>$x){
        $t=$s['tickets'][$i];$lines[]=($t['ref']??'W'.($i+1)).' '.($t['code']??'').' · '.$x['where'].' / '.$x['msg'];
        $lines[]=$t['stage'].' · '.$t['who'].' / '.$t['note'].' / 요청 '.(($t['sent']??'')?:'-').' · 기한 '.(($t['due']??'')?:'-');
    }
    foreach($s['resolved']??[] as $key=>$x)$lines[]=($x['ticket']['ref']??'').' '.$key.' 해소 · '.$x['edition'].' / '.$x['issue']['where'].' / '.$x['issue']['msg'];
    $lines[]='판본 기준 · '.$a['engine'].' / '.$a['hash'];
    if(!empty($s['accepted']))$lines[]='예외 인정 · '.($s['reviewer']??'-').' / '.($s['acceptedAt']??'-').' / 후속 확인 '.($s['follow']??'-');
    $lines[]='4. 행정 문안 및 검증';
    if(!empty($s['accepted']))$lines[]='현재 판정 · 예외 인정 완료 / 원자료 경고 유지 / 후속일 '.$s['follow'];
    if($ai){
        $lines[]='작성 당시 문안 · 제'.($ai['version']??'-').'판 / 이후의 검토 판정은 위 기록을 따릅니다.';
        $lines[]=$ai['mode'].' · '.($ai['audience']??'').' / '.($ai['result']==='ok'?'문안 통과':'문안 보류');
        foreach(['summary'=>'요약','letter'=>'정정 요청','handoff'=>'인계','focus'=>'권고','request'=>'요청 문안','transfer'=>'인계 문안','reason'=>'검증 근거'] as $k=>$label)
            if(!empty($ai[$k]))$lines[]=$label.' · '.$ai[$k];
        foreach($ai['trail']??[] as $i=>$t)$lines[]='검증 '.($i+1).'차 · '.$t['decision'].' / '.$t['judge']['reason'];
        $lines[]='담당자 평가 · '.(($s['rating']??'')?:'미평가').' / 수정 의견 '.($s['edit']??'');
    }else $lines[]='문안 생성 미실행';
    $lines[]='5. 검토 의견과 인계 기록';
    $lines[]='작성 의견 · '.$s['memo'];$lines[]='예외 사유 · '.(($s['exception']??'')?:'해당 없음');
    $lines[]='검토 의견 · '.($h['feedback']?:'대기');
    foreach($s['comments']??[] as $c)$lines[]=$c['id'].' '.$c['text'].' / 답변 '.($c['answer']?:'미답변').' / '.($c['confirmed']?'검토 확인':'확인 전');
    foreach($s['followups']??[] as $f)$lines[]=$f['id'].' 후속 확인 · '.$f['owner'].' · '.$f['due'].' / '.($f['closed']?:'대기').' / '.$f['note'];
    $lines[]='붙임 목록 · 1. 취합 및 행정 검토 내역   2. 문안 검증과 판본 이력';
    $log=[];
    foreach($history as $x)if($x['v']<=$v)$log[]='v'.$x['v'].' · '.$x['time'].' · '.$x['actor'].' · '.$x['event'].' · '.implode(' / ',$x['summary']['changed']??[]);
    foreach(array_slice($log,-5) as $line)$lines[]=$line;
    $doc=t3Paper($name,$period,$stage,$s,$a,$lines);
    $brief=t3Paper($name,$period,$stage,$s,$a,$lines,true);
    $zip=office_archive('',function($zip)use($doc,$brief,$d,$lines,$name,$log,$r,$s,$a,$ai,$period){
        office_add($zip,$name.'.hwpx',$doc);
        office_add($zip,'brief.hwpx',$brief);
        // Preserve nested JSON objects, including empty maps, in the exported input copy.
        $typed=pilotInputs((array)json_decode($s['raw'],false,40,JSON_THROW_ON_ERROR));
        office_add($zip,'input.json',encode_data($typed));
        if($a['fresh'])office_add($zip,'result.json.gz',base64_decode($d['archive']));
        office_add($zip,'README.txt',"합성 업무 $name\nbrief.hwpx 부서장 요약 / $name.hwpx 상세 보고서\ninput.json 입력판 / result.json.gz 계산 시점의 입력과 결과(계산된 경우)\nversions.txt 이력 / evidence.json 근거 / verification.json 문안 대조");
        office_add($zip,'report.txt',implode("\n",$lines));
        office_add($zip,'followup.json',encode_data(['후속'=>($s['followups']??[]),'지적'=>($s['comments']??[]),'사건'=>($s['incidents']??[]),'이관'=>($s['carry']??[])]));
        office_add($zip,'versions.txt',implode("\n",$log));
        office_add($zip,'evidence.json',encode_data(['period'=>$period,'audit'=>$a,'sources'=>$r['status']??[],'units'=>$r['units'],'issues'=>$r['issues'],'tickets'=>$s['tickets'],'resolved'=>$s['resolved']??[]]));
        office_add($zip,'verification.json',encode_data($ai??['mode'=>'미실행']));
        $samples=json_decode(gzdecode(file_get_contents(__DIR__.'/team3samples.gz')),true);
        $corrected=json_decode(gzdecode(file_get_contents(__DIR__.'/t3replies.gz')),true);
        if(in_array($a['edition'],['원본 회신','1차 합성 정정','2차 합성 정정'],true)){
           foreach($samples as $file=>$b)if(str_contains($file,'발생량 작성양식')){
              office_add($zip,'original/'.$file,base64_decode($b));
              if(isset($corrected[$file])&&($a['edition']==='2차 합성 정정'||($a['edition']==='1차 합성 정정'&&str_ends_with($file,'_마루1발전소.xlsx'))))
                office_add($zip,'corrections/'.$file,base64_decode($corrected[$file]));
           }
        }
    },true);
    return base64_encode($zip);
}
