<?php
declare(strict_types=1);
require_once __DIR__.'/briefing_export.php';

function fq_export(array $j,bool $archive):string {
    $pages=[];$expected=[];$add=function($title,$rows)use(&$pages,&$expected){
        $pages[]=$sheet=new BriefingSheet($title);
        foreach($rows as $line){
            $line[3]??='body';
            if(!$sheet->add($line)){
                $pages[]=$sheet=new BriefingSheet($title.' (계속)');
                office_require($sheet->add($line),'항목의 길이를 줄여 주세요.');
            }
            $expected[]=brief_clean($line[1].' '.$line[2]);
        }
    };
    $head='분기 시장분석과 가격전망';
    $summary=[['검토 범위','기준일',$j['cutoff'].' · '.$j['period'].' · 정광, 변환, 농축 / 교육용 합성 지표'],
        ['검토 범위','판정 기준','동일 지표의 발행호 간 차이와 담당자 채택값을 구분합니다. 실거래 가격과 구매 지시로 사용할 수 없습니다.','warn']];
    $detail=[];
    foreach(FQ_PRODUCTS as $k=>$name){
        $x=$j['items'][$k];$s=$x['source'];$a=$x['result'];$d=$x['decision'];$b=$s['current'];
        $blocked=(bool)$a['hold'];$status=$blocked?'자료 보류':($d['result']??'미검토');
        $summary[]=['품목별 요약',$name.' · '.$status,$blocked?implode(' / ',$a['hold']):'발행처 '.fq_num($b['value']).' · 발행호 차이 '.sprintf('%+.2f',$a['delta']).' · 도구 '.fq_num($a['proposal']).' · 채택 '.fq_num($d['value']??null),$blocked?'warn':'body'];
        $rows=[['전망 검토','판본',strtoupper($k).' · '.$x['rev'].'차 · '.$status]];
        if($blocked){
            $rows[]=['전망 검토','산출 제외',implode(' / ',$a['hold']),'warn'];
        }else{
            $rows[]=['전망 검토','비교 조건',implode(' · ',[$b['region'],$b['term'],$b['unit'],$b['scenario'],$b['year'].'년'])];
            foreach(['prior'=>'이전호','current'=>'최신호'] as $f=>$label){
                $r=$s[$f];
                $rows[]=['원문 근거',$label,$r['edition'].' · 발행 '.$r['date'].' · 열람 '.$r['seen'].' · '.$r['page'].'쪽 표 '.$r['table'].' · '.$r['scenario'].'행 '.$r['year'].'년 열 · '.fq_num($r['value'])];
                if($r['hash'])$rows[]=['원문 근거',$label.' SHA-256',$r['hash'],'link'];
            }
            $rows[]=['원문 근거','근거 메모',$s['evidence']];
            foreach(FQ_GROUPS as $i=>$g)$rows[]=['시장 요인',$g,$s['factors'][$i]];
            $rows[]=['전망 해석','분석',$a['summary']];
            $rows[]=['전망 해석','도구 기준',$a['basis'].' · '.fq_num($a['proposal'])];
            $rows[]=['전망 해석','반대 근거',$s['opposition']];
            if($x['ai'])foreach(['reason'=>'해석','risk'=>'한계','ask'=>'질문'] as $f=>$label)$rows[]=['AI · '.$x['ai']['model'],$label,$x['ai'][$f]];
        }
        if($d){
            $rows[]=['담당자 검토','결론',$d['result'].' · '.$d['direction'].' · '.$d['actor'].' · '.$d['at']];
            if(!$blocked){
                $rows[]=['담당자 검토','검토 문안',$d['wording']];
                foreach(['decisionLine'=>'기준값','included'=>'채택 근거','excluded'=>'제외 근거','scale'=>'조정 폭'] as $field=>$title)
                    if(!empty($d[$field]))$rows[]=['담당자 검토',$title,$d[$field]];
                $ref=$j['flow']['references'][$k]??null;
                if($ref)$rows[]=['담당자 검토','연결 조사',$ref['version'].' · '.$ref['cut']];
            }
            foreach(['reason'=>'판단 사유','assumption'=>'주요 가정','risk'=>'불확실성','question'=>'재검토 조건'] as $f=>$label)$rows[]=['담당자 검토',$label,$d[$f]];
            $rows[]=['담당자 검토','후속 확인',$d['owner'].' · '.$d['next']];
        }
        $detail[$name]=$rows;
    }
    $summary[]=['후속 조치','사후평가','전망 시점 이후의 관측은 별도 평가 기록으로만 보존합니다. 외부 전망 재현과 실제 가격 적중률은 구분합니다.'];
    $add($head,$summary);
    foreach($detail as $name=>$rows)$add($name.'시장 검토',$rows);
    $seq=1040000000;$body='';$version=$j['id'].' · V'.$j['revision'];
    foreach($pages as $i=>$p){
        $title='연료실 / '.$version.' · 검토본 · '.($i+1).' / '.count($pages);$identity??=$title;
        $body.=$p->render($seq,$title,$i===0,'시연용 · '.$j['period'].' / 기준일 '.$j['cutoff'],$version.' · 합성 자료 · 업무 승인 전 사용 금지');
    }
    $bytes=office_hwpx('briefing.hwpx',['IDENTITY'=>$identity,'META_TITLE'=>$head.' '.$version],['<!--BODY-->'=>$body],$head."\n".$version);
    office_archive($bytes,static function($z)use($expected,$pages){
        $found=[];$count=1;
        foreach(office_xml($z,'Contents/section0.xml')->getElementsByTagNameNS('*','p') as $para){
            $found[]=brief_clean($para->textContent);
            if($para->getAttribute('pageBreak')==='1')++$count;
        }
        office_require($count===count($pages),'페이지 검산 실패');
        $hist=array_count_values($found);
        foreach(array_count_values($expected) as $value=>$n)office_require(($hist[$value]??0)>=$n,'전망 기록 대조 실패');
    });
    if(!$archive)return $bytes;
    $csv=fopen('php://memory','r+');
    fputcsv($csv,['사례','품목','판본','조치','담당','기준일','판정','채택 지표','관측 상태','오차'],',','"','');
    foreach($j['items'] as $k=>$item){
        foreach([...$item['log'],$item] as $v)fputcsv($csv,[$j['id'],FQ_PRODUCTS[$k],$v['rev'],$v['action']??'현행',$v['actor']??$j['author']??'실습',$j['cutoff'],$v['decision']['result']??'미검토',$v['decision']['value']??'',$v['obs']['status']??'미등록',$v['obs']['errors']['담당자']??''],',','"','');
    }
    rewind($csv);$rows=stream_get_contents($csv);fclose($csv);
    return office_archive('',static function($z)use($bytes,$j,$rows){
        $manifest='';
        foreach(['quarter.hwpx'=>$bytes,'forecast.xlsx'=>flow_documents($j,'xlsx'),'versions.csv'=>"\xef\xbb\xbf".$rows,'evidence.json'=>json_encode($j,JSON_THROW_ON_ERROR|JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE)] as $name=>$data){
            office_add($z,$name,$data);$manifest.=hash('sha256',$data).'  '.$name."\n";
        }
        office_add($z,'SHA256SUMS.txt',$manifest);
    },true);
}

