<?php
declare(strict_types=1);

function t1_evidence(array $db,array $in,string $seg,string $month):array {
    $ids=$in['articles']??[$in['article']??''];
    require_demo(is_array($ids)&&array_is_list($ids)&&count($ids)<=8,'근거는 최대 8건입니다.');
    $items=[];$direct=[];$signs=[];$clusters=[];$sources=[];
    foreach($ids as $id)require_demo(is_string($id),'기사 번호 오류');
    foreach(array_unique($ids) as $id){
        require_demo(is_string($id)&&isset($db['news'][$id]),'등록한 합성 기사만 선택하세요.');
        $r=$db['news'][$id];
        require_demo($r[5]<=$month,'기준월 이후 자료입니다.');
        $hit=$r[5]===$month&&in_array($seg,$r[6],true);
        if($hit){
            $direct[]=$id;
            if($r[2]!=0)$signs[$r[2]>0?'양':'음']=1;
        }
        $clusters[$r[7]]=true;$sources[$r[8]]=true;
        $items['근거 '.$id]=($hit?'직접':'참고').' · '.$r[0].' / '.$r[8].' / '.$db['topics'][$r[1]].' · 점수 '.$r[2].' · '.($r[3]?:'미분류').' · '.$r[7];
    }
    $kind=$in['kind']??'종합';
    if($kind==='원인')require_demo(count($direct)>0,'직접 관련 기사 없음 · 원인 분석과 보고서를 보류합니다.');
    if($kind==='뉴스')require_demo(count($items)>0,'기사를 하나 이상 선택하세요.');
    $per=[];
    foreach(array_unique($ids) as $id){
        $r=$db['news'][$id];$per[$r[7]][$r[8]]=1;
    }
    $cross=count(array_filter($per,fn($v)=>count($v)>1));
    return [$direct[0]??null,['출처 대조'=>'복수 매체 사건 '.$cross.'건 · 동일 통신 원본의 재인용 여부는 별도 확인',
        '근거 구성'=>'직접 '.count($direct).'건 / 참고 '.(count($items)-count($direct)).'건 / 사건 후보 '.count($clusters).'개 / 매체 '.count($sources).'개',
        '신호 대조'=>!$direct?'직접 근거 없음 · 원인 판단 보류':(count($signs)>1?'상반 신호 · 양쪽 근거를 확인하세요.':'상반 신호 미발견 · 표본 한정')]+$items];
}

// The AI may prioritise evidence and review questions. Only server code states numerical results.
function t1_options(array $facts):array {
    $choices=[];
    foreach($facts as $key=>$text)if(str_starts_with($key,'근거 A')&&str_starts_with($text,'직접'))$choices[substr($key,-6)]=$text;
    return ['focus'=>$choices,'risk'=>['timing'=>'발표 시점과 실제 사건 발생 시점이 다를 수 있습니다.','scope'=>'선택 기사만으로 전체 시장의 방향을 설명할 수 없습니다.','overlap'=>'같은 사건의 반복 보도로 신호가 과대 집계될 수 있습니다.'],
      'question'=>['opposite'=>'반대 방향의 자료와 비교해도 해석이 유지됩니까?','correction'=>'후속 발표에서 기존 내용이 수정됐는지 확인했습니까?','source'=>'독립된 다른 매체에서 동일한 사건을 확인했습니까?']];
}
function t1_interpret(array $facts,array $answers):array {
    $options=t1_options($facts);
    foreach($options as $key=>$allowed)require_demo(is_string($answers[$key]??null)&&isset($allowed[$answers[$key]]),'근거 밖의 AI 판단입니다. 내보내기를 보류합니다.');
    require_demo(count($answers)===3,'예상하지 않은 문장이 포함되었습니다.');
    $id=$answers['focus'];
    return ['우선 대조할 기사 '.$id.' · '.$options['focus'][$id],$options['risk'][$answers['risk']],$options['question'][$answers['question']]];
}
function t1_score(array $db,string $target,int $h,string $cut):?array {
    $rows=array_values(array_filter($db['pred'][$target][$h],fn($x)=>$x[0]<=$cut));
    if(!$rows)return null;
    $n=count($rows);$m=$up=$a=$b=$aa=$bb=0;
    foreach($rows as [$end,$actual,$base,$full]){
        $aa+=($actual-$base)**2;$bb+=($actual-$full)**2;
        if(abs($actual)<=.005)continue;
        $m++;$up+=(int)($actual>0);$a+=(int)($actual*$base>0);$b+=(int)($actual*$full>0);
    }
    if(!$m)return null;
    return ['rmse_base'=>sqrt($aa/$n),'rmse_full'=>sqrt($bb/$n),'n_oos'=>$n,'n_moved'=>$m,
      'hit_base'=>$a/$m,'hit_full'=>$b/$m,'always_up_hit'=>$up/$m,'begin'=>$rows[0][0],'end'=>$rows[$n-1][0]];
}
