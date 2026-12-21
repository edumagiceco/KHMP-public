<?php
declare(strict_types=1);
require_once __DIR__.'/office.php';
function actual_action(string $op,array $in):array {
    $d=json_decode(file_get_contents(__DIR__.'/../assets/eia.json'),true,10,JSON_THROW_ON_ERROR);
    $yr=$in['year']??2025;
    require_demo(in_array($yr,[2024,2025],true),'상세 대조는 2024·2025년만 지원합니다.');
    $all=array_column($d['annual'],null,0);
    [$year,$total,$price]=$all[$yr];
    [, $prev,$prior]=$all[$yr-1];
    $parts=$d['details'][$yr];$covered=array_sum(array_column($parts,0));$diff=$total-$covered;
    $amount=fn(int $n)=>number_format($n);
    $money=fn(int $n)=>number_format($n/100,2);
    $result=sprintf('%d년 미국 원전 사업자의 인도 기준 구매량은 %s천 lb로 전년 대비 %+.1f%%, 가중평균 구매가는 %s달러/lb로 %+.1f%% 변동했다.',$yr,$amount($total),100*($total/$prev-1),$money($price),100*($price/$prior-1));
    $scope='미국 민수 원전 소유·운영사 / U3O8 환산 / 명목 달러 / 인도 연도 기준';
    $reason=$diff?'가격이 보고된 물량과 전체 구매량의 집계 범위가 다르다. 물량 차이의 원인과 개별 계약 조건은 이 표만으로 확인할 수 없다.':'표시 단위에서 두 합계가 일치한다. 다른 연도에도 일치한다고 가정하지 않는다.';
    $key='EIA-'.$yr.'-'.strtoupper(substr(hash('sha256',encode_data($d)),0,8));
    $memo='전체 구매량 '.$amount($total).'천 lb / 가격 보고 물량 '.$amount($covered).'천 lb / 차이 '.$amount($diff).'천 lb';
    $owner=owner_id();
    if($op==='read'){
        $ticket=bin2hex(random_bytes(12));
        $pool=&$_SESSION['eia'][$owner];$pool??=[];
        if(count($pool)>=12)array_shift($pool);
        $pool[$ticket]=['key'=>$key,'progress'=>0];
        return compact('ticket','d','key','result','scope','memo','reason');
    }
    $ticket=$in['ticket']??null;
    require_demo(is_string($ticket)&&($_SESSION['eia'][$owner][$ticket]['key']??null)===$key,'자료가 변경되었습니다. 검토를 다시 시작하세요.',409);
    $state=&$_SESSION['eia'][$owner][$ticket];
    if($op==='check'){
        $i=$in['step']??null;
        require_demo(is_int($i)&&$i>=0&&$i<=min(4,$state['progress']),'앞 단계부터 확인하세요.',409);
        $answers=['delivery',(string)$total,(string)$covered,(string)$total,(string)$diff];
        require_demo(($in['answer']??null)===$answers[$i],'원표를 확인하세요.');
        $state['progress']=max($state['progress'],$i+1);
        return ['progress'=>$state['progress']];
    }
    require_demo($state['progress']===5,'다섯 단계를 모두 완료하세요.',409);
    require_demo(($in['key']??'')===$key&&($in['verified']??false)===true,'연도와 원표를 다시 확인하세요.');
    require_demo(($in['basis']??'')==='delivery'&&($in['transfer']??null)===$total&&($in['aggregate']??null)===$covered&&($in['gap']??null)===$diff,'인도 기준, 전체 구매량과 가격 보고 물량의 범위를 대조하세요.');
    $lines=[$key.' · 공개 통계 검토용 / 사내 결재 전 · 2021~'.$yr.'년',$scope,'시장 근거  미국 원전 사업자 구매 실적',$result,
        '검토 의견  전체 물량과 가격 보고 물량을 구분한다.',$memo,$reason,
        '한수원 구매 단가나 계약 실적을 나타내지 않는다. 현물 시세와 직접 비교하거나 총 계약금액을 역산하지 않는다.',
        '시장 근거  인도 연도 / 구매량(천 lb) / 가중평균가(달러/lb)'];
    $rows=[['미국 원전 사업자 구매 통계',$key],[$scope],['인도 연도','구매량(천 lb)','가중평균가(USD/lb)','미국산(천 lb)','외국산(천 lb)','합계-공표(천 lb)']];
    foreach($d['annual'] as [$y,$q,$v]){
        if($y>$yr)break;
        $lines[]=$y.'년     '.$amount($q).'     '.$money($v);
        [$us,$other]=$d['origin'][$y-2021];
        $rows[]=[$y,$q,$v/100,$us,$other,$us+$other-$q];
    }
    [$us,$other]=$d['origin'][$yr-2021];
    $lines[]='원산지 구분  미국산 '.$amount($us).'천 lb / 외국산 '.$amount($other).'천 lb';
    $lines[]='시장 근거  가격 결정 방식별 보고 물량과 가중평균가';
    $rows[]=['결정 방식','가격 보고 물량(천 lb)','USD/lb'];
    foreach(['계약 지정 방식','현물 시장 연동','기타 방식'] as $i=>$name){
        [$q,$v]=$parts[$i];$rows[]=[$name,$q,$v/100];$lines[]=$name.'     '.$amount($q).'천 lb     '.$money($v).'달러/lb';
    }
    $rows[]=['대조 결과',$memo];$rows[]=['검토 의견',$reason];
    $lines[]='후속 확인  시장 담당자는 발행본을 확인하고, 구매 검토자는 인용 범위와 단위를 확인한다. 정정 시 기존 검토본과 변경된 항목을 대조한다.';
    $lines[]='검증 부록  EIA Uranium Marketing Annual Report 2025 · 2026-08-13 재공표본';
    foreach([3=>'원산지별 전체 구매량 및 가중평균가',5=>'가격 결정 방식별 보고량과 총량'] as $i=>$label){
        $url='https://www.eia.gov/uranium/marketing/table'.$i.'.php';
        $lines[]='표 '.$i.' · '.$label;$lines[]=$url;$rows[]=['EIA 표 '.$i,$label,$url];
    }
    $lines[]='1조 무역통계의 연도별 합계와 표 3 대조. 원표의 반올림으로 구성 합계에 차이가 있을 수 있다.';
    if($op==='print')return ['lines'=>$lines];
    require_demo(in_array($op,['hwpx','xlsx'],true),'출력 형식 오류');
    $bytes=$op==='hwpx'?office_document('미국 원전 사업자 구매 실적 검토',$lines,true):office_workbook($rows);
    header('X-AI4PM-Verified: '.hash('sha256',$bytes));
    binary_response($bytes,$op==='hwpx'?'application/hwp+zip':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
