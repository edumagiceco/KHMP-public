<?php
declare(strict_types=1);

// The two independent papers use the approved synthetic X/Y task map.
// Never include the case number, reference answer or situation in the paper.
const FLOW_PAPERS=['X'=>['UMO-1B','CMO-3B','EMO-4A','UMO-2B'],'Y'=>['EMO-2A','UMO-4B','CMO-1B','UMO-3A']];
function flow_grade(array $case,array $d,string $actor):array {
    $judgment=fq_choice($d['judgment']??'',['비교','보류']);
    $diff=trim((string)($d['diff']??''));
    require_demo($diff===''||preg_match('/^[+-]?\d{1,6}(\.\d{1,2})?$/D',$diff),'차이는 소수 둘째 자리까지 기입하세요.');
    $answer=$case['answer'];$a=$case['a'];$b=$case['b'];
    $why=fq_text($d['reason']??'',150,2);
    $basis=fq_choice($d['basis']??'',['동일 장기 지표','값 누락','유형 불일치','단위 불일치','기타']);
    $expected=$answer!==null?'동일 장기 지표':($b['value']===null?'값 누락':($a['unit']!==$b['unit']?'단위 불일치':'유형 불일치'));
    $text=preg_replace('/\s+/u','',$why);
    if($expected==='단위 불일치'){
        $text=preg_replace('/(?<!불)(?:일치하지|맞지|동일하지|같지)않/u','불일치',$text);
    }
    $reason=match($expected){
        '동일 장기 지표'=>preg_match('/장기/u',$text)&&preg_match('/일치|동일|같|대조|비교/u',$text)&&!preg_match('/현물|누락|불일치|다르|달라|아니|않|상이|없/u',$text),
        '값 누락'=>preg_match('/값|수치|지표|지수|숫자|가격|데이터|금액|최신호|최신판|빈칸/u',$text)
            &&!preg_match('/(?:단위|권역|지역|연도|연도말|계약유형|표번호|쪽수|이전호|이전값|시나리오)(?:가|이|은|는)?(?:누락|없|공란|미기재|비어|빈칸)/u',$text)
            &&preg_match('/누락|없|공란|미기재|비어|빈칸/u',$text)&&!preg_match('/누락없|누락되지않|누락아님/u',$text),
        '단위 불일치'=>preg_match('/단위/u',$text)&&preg_match('/다르|달라|불일치|상이|다름|맞지않/u',$text),
        '유형 불일치'=>preg_match('/현물/u',$text)&&preg_match('/장기|섞|혼용|유형/u',$text)
    };
    if(preg_match('/아니|아님|부정|않|해당없|없다고|누락이?없|불일치가?없|거짓|사실무근/u',$text))$reason=false;
    preg_match_all('/20\d\d년/u',$text,$years);
    foreach($years[0] as $year)if($year!==$b['year'].'년')$reason=false;
    preg_match_all('/(?:(?<!지)제?표(?:번호)?|table)[.:#-]?(\d+)(?:번)?|제?(\d+)번표/iu',$text,$cites,PREG_SET_ORDER);
    foreach($cites as $cite)if(!in_array($cite[1]?:$cite[2]??'',[$a['table'],$b['table']],true))$reason=false;
    preg_match_all('/(이전호?|직전호?|최신호?|이번호?|5월호|12월(?:정정)?호)(?:의)?(?:장기|현물)?표(\d+)/u',$text,$refs,PREG_SET_ORDER);
    foreach($refs as [, $edition,$number]){
        $side=preg_match('/이전|직전|5월/u',$edition)?$a:$b;
        if($number!==$side['table'])$reason=false;
    }
    preg_match_all('/(\d+)(?:쪽|페이지)/u',$text,$pages);
    foreach($pages[1] as $page)if(!in_array($page,[$a['page'],$b['page']],true))$reason=false;
    if($answer!==null&&preg_match('/단기|현물|누락|보류|수요증가|비교불가/u',$text))$reason=false;
    if($expected==='단위 불일치'&&preg_match('/단위(?:가|는)?(?:같|동일|일치)|불일치하지/u',$text))$reason=false;
    if($expected==='유형 불일치'&&!preg_match('/혼용|혼재|섞|다름|다르|불일치|구분|상이|비교불가|달라/u',$text))$reason=false;
    $table=(string)($d['refA']??'')===$a['table']&&(string)($d['refB']??'')===$b['table'];
    $period=($d['year']??'')===$b['year']&&($d['unit']??'')===$b['unit'];
    $comparison=$answer===null?$diff==='':($diff!==''&&abs((float)$diff-$answer)<.00001);
    $match=['원문'=>$table?20:0,'지표'=>$basis===$expected?20:0,'단위·연도'=>$period?15:0,
        '계산'=>$comparison?15:0,'사유'=>$reason?20:0,'판정'=>($answer===null)===($judgment==='보류')?10:0];
    $score=array_sum($match);
    return ['answer'=>$diff===''?null:$diff,'pass'=>$score===100,'score'=>$score,'parts'=>$match,'reason'=>$why,'basis'=>$basis,
        'submission'=>['judgment'=>$judgment,'refA'=>fq_text($d['refA']??'',5),'refB'=>fq_text($d['refB']??'',5),
            'year'=>fq_text($d['year']??'',6),'unit'=>fq_text($d['unit']??'',15),'diff'=>$diff],
        'expected'=>$expected,'by'=>$actor,'at'=>date('Y-m-d H:i:s')];
}
function flow_check_decision(array $item,array $data,array $row):array {
    if($row['result']==='보류')return $row;
    $value=$row['value'];$outside=$item['source']['current']['value'];$tool=$item['result']['proposal'];
    require_demo($row['use']!=='도구'||$tool!==null,'도구 제안 미실행 상태입니다. 발행처를 기준으로 선택하세요.');
    $base=$row['use']==='도구'?$tool:$outside;
    $text=$row['wording'];
    require_demo(!preg_match('/그대로|원안대로|조정\s*없|변경\s*없/u',$text)||abs($value-$base)<.001,'채택값이 기준과 다릅니다. 그대로 채택했다는 문장을 수정하세요.');
    if($text!==$item['result']['summary']){
        require_demo(!preg_match('/채택하지|채택할 수 없|보류|반려|미채택|채택하지 않|배제한다/u',$text),'채택 판정과 반대되는 문안입니다.');
        if(preg_match('/도구|AI\s*제안|계산값/iu',$text))require_demo($row['use']==='도구'&&$tool!==null,'도구 기준과 채택 문안이 다릅니다.');
        if(preg_match('/발행(?:처|기관).{0,18}(?:그대로|동일|같은|원안)/u',$text))require_demo(abs($value-$outside)<0.001,'발행처 원안과 채택값이 다릅니다.');
        if(preg_match('/상승|하락|유지/u',$text,$found))require_demo($found[0]===$row['direction'],'직전 관측 대비 방향을 다시 확인하세요.');
    }
    // A typed numeric decision must agree with the structured result.
    preg_match_all('/(?<![\d.])[-+]?\d+(?:\.\d+)?(?!\d|\.\d|\s*(?:년|월|일|쪽|차|분기))/u',$text,$matches);
    foreach($matches[0] as $raw){
        if($text===$item['result']['summary'])continue;
        require_demo(abs((float)$raw-$value)<.001,'채택 문안의 수치가 최종값과 다릅니다. 비교 수치는 별도 근거란에 적으세요.');
    }
    if($row['result']==='수정 후 채택'){
        require_demo(abs($value-$base)>=.001,'수정값이 기준값과 같습니다. 채택을 선택하세요.');
        require_demo(mb_strlen($row['reason'])>=10&&!preg_match('/^(?:재검토|검토 완료|전제 변경 후 교차 검토)[. ]*$/u',$row['reason']),'어떤 근거로 어느 방향으로 조정했는지 적으세요.');
        foreach(['included','excluded','scale'] as $name)$row[$name]=fq_text($data[$name]??'',150,5);
        require_demo((bool)preg_match('/낮|하향|감액|내렸|줄|감소|보수|차감|위험|높|상향|올[리렸]|증액|증가|가중|반영/u',$row['scale']),'조정 방향과 폭의 근거를 보완하세요.');
        $down=preg_match('/하향|낮춰|낮추|낮게|내렸|차감|감액/u',$row['scale']);
        $up=preg_match('/상향|높여|높게|올렸|증액/u',$row['scale']);
        require_demo(!($value>$base&&$down&&!$up)&&!($value<$base&&$up&&!$down),'선택한 기준에서 조정한 방향과 사유가 다릅니다.');
        require_demo(trim($row['included'])!==trim($row['excluded']),'채택한 근거와 제외한 근거를 나눠 적으세요.');
    }
    $row['fromPublisher']=round($value-$outside,2);
    $row['fromTool']=$tool===null?null:round($value-$tool,2);
    $row['decisionLine']='채택 지표 '.fq_num($value).' '.$item['source']['current']['unit'].' · '.$row['direction'].' (직전 관측 대비)';
    return $row;
}
function flow_start_exam(array &$j,array $d,string $actor):void {
    $old=$j['exam']??null;
    require_demo(!$old||$old['state']==='해설 공개','현재 과제를 먼저 마치세요.');
    $history=$j['papers']??[];
    require_demo(count($history)<6,'재시험 횟수 한도에 도달했습니다.');
    if($old)$history[]=$old;
    $j['papers']=$history;
    $paper=$old?($old['form']==='X'?'Y':'X'):fq_choice($d['form']??'',['X','Y','자동']);
    if($paper==='자동')$paper=random_int(0,1)?'X':'Y';
    $order=$old&&$old['order']==='기존 먼저'?'도구 먼저':($old?'기존 먼저':fq_choice($d['order']??'',['기존 먼저','도구 먼저']));
    $exposed=(bool)array_intersect(array_keys($j['tests']),FLOW_PAPERS[$paper]);
    $j['exam']=['form'=>$paper,'order'=>$order,'assigned'=>$actor,'at'=>date('Y-m-d H:i:s'),'exposed'=>$exposed,
        'state'=>'응시 중','attempt'=>count($history)+1,'responses'=>[]];
}
function flow_submit_exam(array &$j,array $d,string $actor):void {
    $ex=&$j['exam'];
    require_demo(($ex['state']??'')==='응시 중','이미 제출한 응답입니다.',409);
    $tests=fq_cases();
    foreach(FLOW_PAPERS[$ex['form']] as $i=>$no){
        $fields=$d['rows'][$i]??null;require_demo(is_array($fields),'네 문항을 모두 입력하세요.');
        $ex['responses'][]=flow_grade($tests[$no],$fields,$actor);
    }
    $ex['submitted']=date('Y-m-d H:i:s');$ex['participant']=$actor;
    $ex['help']=fq_choice($d['help']??'',['도움 없음','도움 받음','기존 노출']);
    $ex['independent']=$ex['attempt']===1&&!$ex['exposed']&&$ex['help']==='도움 없음';
    $ex['state']='제출 잠금';
}
function flow_exam_view(array &$current,array &$cases):void {
    if(!isset($current['exam'])||$current['exam']['state']==='해설 공개')return;
    $ex=&$current['exam'];$ex['paper']=[];
    foreach(FLOW_PAPERS[$ex['form']] as $no){
        $row=$cases[$no];
        $ex['paper'][]=['a'=>$row['a'],'b'=>$row['b']];
    }
    unset($ex['responses'],$current['papers']);$current['tests']=[];$cases=[];
}


function flow_init(array &$j):void {
    $j['flow']??=['profile'=>null,'audit'=>[],'handoffs'=>[],'references'=>[],'challenges'=>[],'drafts'=>[],'checked'=>[],'telemetry'=>[],
        'cost'=>null,'policy'=>['access'=>'합성 전용','ai'=>'차단','backup'=>'미점검','regression'=>'미점검'],'rules'=>[]];
}
function flow_event(array &$j,string $actor,string $name,string $product,string $note=''):void {
    $j['flow']['audit'][]=['n'=>$j['revision']+1,'action'=>$name,'actor'=>$actor,'product'=>$product,'at'=>date('Y-m-d H:i:s'),'note'=>$note];
}
function flow_link(array &$j,string $product,string $id):void {
    $source=research_read($id);
    require_demo(!isset($source['uxc'])&&in_array($source['state'],['ready','approved'],true),'공개 조사 검토본만 연결할 수 있습니다.');
    require_demo(!in_array('fail',array_column($source['checks'],'state'),true),'검증이 보류된 시장조사 자료입니다.');
    require_demo($source['to']<=$j['cutoff']&&!array_filter($source['sources'],fn($s)=>$s['kind']!=='web'||$s['date']>$j['cutoff']),'기준일 뒤에 나온 발표는 이전 분기에 연결할 수 없습니다.');
    $j['flow']['references'][$product]=['version'=>$source['version'],'state'=>$source['state'],'cut'=>$source['to'],
        'hash'=>$source['revision'],'count'=>count($source['sources']),'at'=>date('Y-m-d H:i')];
}
function flow_flags(array $j,string $k):array {
    $x=$j['items'][$k];$s=$x['source'];$a=$x['result'];$checks=[];
    if($a['hold'])return array_map(fn($why)=>'자료 재검토 · '.$why,$a['hold']);
    foreach($s['factors'] as $i=>$value){
        if(preg_match('/대기|미확인|미확약|예정|발표 단계|추가 확인|제한|불명|상충|불확실|이전 기간/u',$value))$checks[]=FQ_GROUPS[$i].' · '.$value;
    }
    if($s['news']==='상승 압력'&&$a['delta']<0||$s['news']==='하락 압력'&&$a['delta']>0)$checks[]='발행호 방향과 시나리오 전제가 반대입니다.';
    if(isset($x['ai']['counter']))$checks[]='AI 반례 · '.$x['ai']['counter'];
    if($a['proposal']!==null&&fq_arrow($a['proposal']-$s['last'])!==fq_arrow($s['current']['value']-$s['last']))$checks[]='도구와 발행처의 전망 방향이 다릅니다.';
    $checks[]='반대 근거 · '.$s['opposition'];
    return $checks;
}
function flow_status(array $j,string $k):array {
    $f=$j['flow'];$item=$j['items'][$k];$d=$item['decision'];$p=$f['profile']??[];
    $link=$f['handoffs'][$k]??null;
    $steps=[
      ['범위와 담당 지정','시장 담당',8,(bool)$p],
      ['원문·지표 대조','시장 담당',1,!$item['result']['hold']&&isset($f['checked'][$k])],
      ['변동 요인·반례','시장 담당',9,isset($f['challenges'][$k])],
      ['검토 문안 제출','시장 담당',9,isset($f['drafts'][$k])],
      [($link['state']??'')==='보완 요청'?'보완 후 재검토':'교차 검토','교차 검토',2,isset($d['value'])&&($link['state']??'')!=='보완 요청'],
      ['구매 인계','시장 담당',10,in_array($link['state']??'',['전달','수신','검토 완료'],true)],
      ['구매 검토','구매 검토',10,($link['state']??'')==='검토 완료'],
      ['평가와 보관','책임자',3,($item['obs']['status']??'')==='확정'&&($f['policy']['backup']??'')==='점검 완료']
    ];
    $next=0;foreach($steps as $step){if(!$step[3])break;++$next;}
    $date=$link['due']??$d['next']??$p['deadline']??'';
    $person=$p[$steps[$next][1]??'책임자']??'미지정';
    return ['steps'=>$steps,'next'=>$next,'due'=>$date,'late'=>$next<8&&$date!==''&&$date<date('Y-m-d'),'owner'=>$person,
        'flags'=>flow_flags($j,$k)];
}
function flow_refresh(array &$j,string $k,string $why):void {
    $f=&$j['flow'];
    if(isset($f['handoffs'][$k])&&$f['handoffs'][$k]['state']!=='사용 중지'){
        $f['handoffs'][$k]['state']='사용 중지';
        $detail=['source'=>'자료·전제 변경','ai'=>'AI 해석 변경','reference'=>'연결 근거 변경','decide'=>'검토 판정 변경'][$why]??$why;
        $f['handoffs'][$k]['history'][]=['state'=>'사용 중지','ref'=>$f['handoffs'][$k]['ref'],'note'=>$detail,'at'=>date('Y-m-d H:i:s'),'actor'=>'시스템'];
    }
    if(in_array($why,['source','ai','reference'],true)){
        unset($f['checked'][$k],$f['challenges'][$k],$f['drafts'][$k]);
    }
}
function flow_diff(array $now,array $old):array {
    $out=[];
    foreach(FQ_PRODUCTS as $code=>$name){
        $x=$now['items'][$code];$y=$old['items'][$code];
        $fields=static function($v){
            $s=$v['source'];$a=$v['result'];$d=$v['decision'];
            $out=['발행호'=>$s['current']['edition'],'판본 지문'=>$s['current']['hash'],'표'=>$s['current']['table'],
            '지표'=>$a['hold']?null:$s['current']['value'],'채택값'=>$d['value']??null,'채택 문안'=>$d['wording']??null,
            '의견'=>$d['reason']??null,'미결 질문'=>$d['question']??null]+array_combine(FQ_GROUPS,$s['factors']);
            foreach(FQ_AXES as $f=>$label)$out['조건 · '.$label]=$s['current'][$f];
            if($a['hold'])foreach(FQ_GROUPS as $g)$out[$g]='기준 미충족';
            return $out;
        };
        $xFields=$fields($x);$oldFields=$fields($y);
        foreach($xFields as $label=>$after){
            $before=$oldFields[$label];
            $kind=($before==$after&&($before===null)===($after===null))?'유지':($before===null||$before===''?'추가':($after===null||$after===''?'제외':'변경'));
            $out[]=['name'=>$name,'field'=>$label,'kind'=>$kind,'before'=>$before,'after'=>$after];
        }
    }
    return $out;
}
function flow_action(array &$j,string $op,string $k,array $d,string $actor):void {
    $f=&$j['flow'];$it=$j['items'][$k];
    switch($op){
        case 'profile':
            $p=['deadline'=>fq_date($d['deadline']??'')];
            foreach(['시장 담당','교차 검토','구매 검토','책임자'] as $key)$p[$key]=fq_text($d[$key]??'',24,2);
            require_demo(count(array_unique(array_values($p)))===5,'담당 역할별로 서로 다른 실습 코드를 입력하세요.');
            if($p!==$f['profile'])foreach(array_keys(FQ_PRODUCTS) as $code){
                if(!$j['items'][$code]['obs'])flow_refresh($j,$code,'담당 변경');
            }
            $f['profile']=$p;break;
        case 'reference':
            require_demo(!$it['decision']&&!$it['obs'],'검토 결정 전의 조사 자료만 연결하세요.');
            flow_link($j,$k,$d['ref']??'');flow_refresh($j,$k,$op);break;
        case 'restartReview':
            require_demo($it['decision']&&!$it['obs'],'관측 전 검토만 다시 시작할 수 있습니다.');
            fq_change($j['items'][$k],'재검토 전',$actor);
            $j['items'][$k]['decision']=null;flow_refresh($j,$k,'재검토');unset($f['drafts'][$k]);
            break;
        case 'checked':
            require_demo(!$it['result']['hold']&&!$it['decision'],'보류 사유를 해소하고 채택 전에 대조하세요.');
            $f['checked'][$k]=['at'=>date('Y-m-d H:i:s'),'by'=>$actor,'rev'=>$it['rev']];break;
        case 'challenge':
            require_demo(isset($f['checked'][$k])&&!$it['decision'],'원문 대조를 마치고 채택 전에 등록하세요.');
            $f['challenges'][$k]=['finding'=>fq_text($d['finding']??'',180,6),'ask'=>fq_text($d['ask']??'',150,4),'by'=>$actor,'flags'=>flow_flags($j,$k)];
            unset($f['drafts'][$k]);break;
        case 'draft':
            require_demo(isset($f['challenges'][$k])&&!isset($it['decision']['value']),'반례를 확인한 뒤 미채택 문안을 제출하세요.');
            $f['drafts'][$k]=['text'=>fq_text($d['text']??'',240,6),'by'=>$actor,'at'=>date('Y-m-d H:i:s'),'rev'=>$it['rev']];break;
        default:flow_operations($j,$op,$k,$d,$actor);
    }
}

function flow_baselines():array {
    // Aggregate-only precedent. Columns are the writer's direction, rows the human direction.
    $matrix=[[121,10,18],[0,4,2],[3,2,21]];$recall=[];
    foreach($matrix as $n=>$row)$recall[]=$row[$n]/array_sum($row);
    return ['matrix'=>$matrix,'balanced'=>round(100*array_sum($recall)/3,1),'years'=>[[2021,83,87,79],[2022,63,94,70]]];
}
function flow_horizon(string $year,string $cut):int {
    return ((int)$year-(int)substr($cut,0,4))*12+12-(int)substr($cut,5,2);
}
function flow_period_score(array $item,string $cut):array {
    $d=$item['decision'];$obs=$item['obs'];$s=$item['source'];$ready=($obs['status']??'')==='확정';
    $months=flow_horizon($s['current']['year'],$cut);
    $gain=[];
    foreach(['직전 관측','이전 승인','발행처','도구'] as $name){
        $v=$obs['errors'][$name]??null;
        $gain[$name]=!$ready||$v===null?null:round($v-$obs['errors']['담당자'],2);
    }
    return ['horizon'=>$months,'gain'=>$gain];
}
function flow_transfer(array &$j,string $op,string $k,array $d,string $actor):void {
    $f=&$j['flow'];$item=$j['items'][$k];$link=$f['handoffs'][$k]??['state'=>'미전달','history'=>[]];
    $status=$link['state'];
    $decision=$item['decision'];
    require_demo(!$item['obs'],'관측 기록이 있는 판본입니다. 새 사례에서 다시 검토하세요.');
    require_demo(!empty($decision['value'])&&!$item['result']['hold'],'채택한 최신 판본만 전달할 수 있습니다.');
    $memo=fq_text($d['memo']??'',180,4);
    if($op==='send'){
        require_demo(isset($f['profile'],$f['checked'][$k],$f['drafts'][$k],$f['challenges'][$k]),'업무함에서 담당 지정, 대조, 반례와 문안 제출을 마치세요.');
        require_demo(in_array($status,['미전달','사용 중지'],true),'이미 전달한 판본입니다.');
        $state='전달';
        $link['sender']=$actor;$link['due']=fq_date($d['due']??'');
        $link['recipient']=$f['profile']['구매 검토'];
        if(($f['market']['code']??null)===$k)$link['marketId']=$f['market']['id'];
        $link['rev']=$decision['adoptedRev'];$link['text']=$decision['wording'];
        $link['adopt']=$decision['value'];
        $link['ref']=$j['id'].'-'.strtoupper($k).'-'.$link['rev'];
    }else{
        $state=fq_choice($d['result']??'',['수신','보완 요청','검토 완료']);
        require_demo($decision['adoptedRev']===$link['rev']&&($state==='수신'?$status==='전달':$status==='수신'),'전달과 수신 순서 또는 판본을 확인하세요.');
        if($state==='수신')$link['receiver']=$actor;
        else require_demo(($link['receiver']??'')===$actor,'수신 검토자가 판정하세요.');
    }
    require_demo(count($link['history'])<70,'증빙을 보관하고 새 사례를 만드세요.');
    $link['state']=$state;$link['history'][]=['state'=>$state,'at'=>date('Y-m-d H:i:s'),'actor'=>$actor,
        'note'=>$memo,'ref'=>$link['ref'],'recipient'=>$link['recipient'],'text'=>$link['text'],'value'=>$link['adopt']];
    $f['handoffs'][$k]=$link;
}
function flow_meter(array &$j,array $data,string $actor):void {
    $f=&$j['flow'];$metrics=&$f['telemetry'][$actor];
    foreach(['open','reopen','input','repeat','edit','active','wait','recovery'] as $k){
        $n=$data[$k]??0;
        require_demo((is_int($n)||(in_array($k,['active','wait','recovery'],true)&&is_float($n)))&&$n>=0&&$n<=86400,'활동 집계 범위를 확인하세요.');
        $sum=($metrics[$k]??0)+$n;
        $metrics[$k]=is_int($sum)?$sum:round($sum,3);
    }
}
function flow_cost(array $j):array {
    $completed=count(array_filter($j['flow']['handoffs'],fn($t)=>$t['state']==='검토 완료'));
    $plan=$j['flow']['cost'];$hi=0;$lo=0;$missing=0;
    foreach($j['api'] as $api){
        if(!isset($api['hi'])){++$missing;continue;}
        $hi+=$api['hi'];$lo+=$api['lo'];
    }
    $labor=null;$total=null;
    if($plan){
        $labor=round(($plan['author']*$plan['rate']+($plan['review']+$plan['rework']+$plan['recovery'])*$plan['reviewRate'])/60,2);
        if(!$missing)$total=$labor+$plan['fixed']+$hi*$plan['fx']/1e9;
    }
    return ['completed'=>$completed,'labor'=>$labor,'unknown'=>$missing,'apiLow'=>$lo,'apiHigh'=>$hi,
        'total'=>$total===null?null:round($total,2),'perCase'=>$completed&&$total!==null?round($total/$completed,2):null];
}
function flow_operations(array &$j,string $op,string $k,array $d,string $actor):void {
    $f=&$j['flow'];
    switch($op){
        case 'send':case 'receipt':flow_transfer($j,$op,$k,$d,$actor);break;
        case 'costPlan':
            $budget=[];
            foreach(['author','review','rework','recovery','rate','reviewRate','fixed','fx'] as $key){
                $n=$d[$key]??'';
                require_demo(is_numeric($n)&&is_finite((float)$n)&&$n>=0&&$n<100000000,'시간과 단가를 0 이상으로 입력하세요.');
                $budget[$key]=round((float)$n,2);
            }
            require_demo($budget['fx']>0,'환율은 양수로 입력하세요.');$f['cost']=$budget;break;
        case 'retire':case 'applyRule':
            $idx=filter_var($d['number']??'',FILTER_VALIDATE_INT);
            require_demo($idx!==false&&isset($j['rules'][$idx]),'등록 기준을 선택하세요.');
            $rule=&$j['rules'][$idx];$tests=$rule['tests'];$last=end($tests);
            require_demo(empty($rule['retired']),'이미 폐기한 기준입니다.');
            $event=['by'=>$actor,'at'=>date('Y-m-d H:i:s'),'memo'=>fq_text($d['memo']??'',180,4)];
            if($op==='retire')$rule['retired']=$event;
            else{
                require_demo(($last['status']??'')==='독립 재현'&&$rule['valid']>=date('Y-m-d'),'독립 재현에 통과하고 유효한 기준만 적용하세요.');
                $target=fq_choice($d['target']??'',array_keys(fq_cases()));
                require_demo(fq_cases()[$target]['key']===$rule['product']&&isset($j['tests'][$target]),'해당 품목의 시험 응답을 먼저 제출하세요.');
                $rule['applied'][]=$event+['target'=>$target,'correct'=>$j['tests'][$target]['pass']];
            }
            break;
        case 'policy':
            $f['policy']=['access'=>fq_choice($d['access']??'',['합성 전용','이용 중지']),'ai'=>fq_choice($d['ai']??'',['차단','내장 예시만 허용']),
                'backup'=>fq_choice($d['backup']??'',['미점검','점검 완료','복구 실패']),
                'regression'=>fq_choice($d['regression']??'',['미점검','재시험 통과','보완 필요']),
                'owner'=>fq_text($d['owner']??'',32,2),'memo'=>fq_text($d['memo']??'',200,4)];
            $f['policyLog'][]=$f['policy']+['by'=>$actor,'at'=>date('Y-m-d H:i:s')];
            break;
        case 'meter':break;
        default:throw new DemoProblem('알 수 없는 분기 업무입니다.',404);
    }
}

