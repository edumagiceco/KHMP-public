<?php
declare(strict_types=1);
require_once __DIR__.'/research.php';

const FQ_SERIES=['umo'=>["12/12", "12/12", "10/12", "10/12", "11/12", null, null],'cmo'=>["7/9", null, "7/9", "8/10", null, null],'emo'=>["14/14", "14/14", "14/14", "10/13", "7/13", "6/13", "4/12"]];
const FQ_PRODUCTS=['umo'=>'정광','cmo'=>'변환','emo'=>'농축'];
const FQ_AXES=['market'=>'품목','region'=>'권역','term'=>'계약 유형','unit'=>'단위','year'=>'대상 연도','scenario'=>'시나리오'];
const FQ_STAGES=['원문 대조','시장 해석','전망 작성','교차 검토','지원·복구'];
const FQ_OPTIONS=['정상','누락','조건 충돌','정정'];
const FQ_GROUPS=['공급','수요','재고','정책'];

function fq_text($x,int $max=160,int $min=1):string {
    $v=research_string($x,$max,$min);
    require_demo(!preg_match('/(?:sk-[a-zA-Z0-9_-]{12,}|https?:\/\/|[\w.+-]+@[\w.-]+)/iu',$v),'키, 연락처, 외부 주소를 제외한 실습 문구만 입력하세요.');
    return trim(preg_replace('/\s+/u',' ',$v));
}
function fq_choice($v,array $allowed):string {
    require_demo(is_string($v)&&in_array($v,$allowed,true),'선택한 항목을 다시 확인하세요.');
    return $v;
}
function fq_number($v,bool $blank=false):?float {
    if($blank&&($v===null||$v===''))return null;
    require_demo((is_numeric($v)&&preg_match('/^\d{1,6}(?:\.\d{1,2})?$/D',(string)$v) && (float)$v>0),'0보다 큰 수를 소수점 두 자리 이내로 입력하세요.');
    return round((float)$v,2);
}
function fq_date($v):string {
    require_demo(is_string($v)&&research_date($v),'날짜를 확인하세요.');
    return $v;
}
function fq_period(string $d):string {
    return substr($d,0,4).' Q'.(1+intdiv((int)substr($d,5,2)-1,3));
}
function fq_arrow(float $n):string{return $n>0?'상승':($n<0?'하락':'유지');}
function fq_num($n):string{return $n===null?'미실행':number_format($n,2,'.','');}
function fq_seed(string $k):array {
    [$region,$old,$new,$prev,$last,$table,$factors]=match($k){
        'umo'=>['글로벌',100,104,99,102,12,[
            '가상 공급 일정 재검토 공지','수요 설문은 이전 수준 유지','장기 배정 정보 미확인','정책 변화의 적용 시점 미확인']],
        'cmo'=>['유럽',31.2,33.1,30.8,31.5,33,[
            '정비 연장 공지 철회, 정상 출하 확인','연간 수요와 주문 시점 유지','현재 납품 기간 이후 배정 미확약','직접 연결되는 공지 미확인']],
        'emo'=>['글로벌',110,115,107,110,45,[
            '신규 공급 계획은 발표 단계','수요 변화 시점 추가 확인','이전 기간 자료만 확보','시행일과 적용 대상 확인 필요']]
    };
    $axes=['market'=>$k,'region'=>$region,'term'=>'장기','unit'=>'지수','year'=>'2029','scenario'=>'기본'];
    $a=$axes+['date'=>'2026-05-15','seen'=>'2026-05-15','table'=>'31','page'=>'2','value'=>$old,'edition'=>'5월호','hash'=>''];
    $b=$axes+['date'=>'2026-12-08','seen'=>'2026-12-08','table'=>(string)$table,'page'=>'2','value'=>$new,'edition'=>'12월 정정호','hash'=>''];
    return ['prior'=>$a,'current'=>$b,'previous'=>$prev,'last'=>$last,'closing'=>'2026-11-30',
        'factors'=>$factors,'news'=>'없음','method'=>'none','evidence'=>'교육용 가상 자료 · 실거래가 아님','opposition'=>'관측된 변화만으로 원인을 확정할 수 없음'];
}
function fq_entry(array $src,string $k):array {
    $out=[];
    foreach(['prior','current'] as $key){
        $r=$src[$key]??null;require_demo(is_array($r),'두 발행호를 지정하세요.');
        $hash=$r['hash']??'';
        require_demo(is_string($hash)&&($hash===''||preg_match('/^[a-f0-9]{64}$/D',$hash)),'원본 지문을 확인하세요.');
        foreach(['page','table'] as $name)require_demo((bool)preg_match('/^[1-9]\d{0,3}$/D',(string)($r[$name]??'')),'쪽과 표 번호는 1 이상이어야 합니다.');
        require_demo((bool)preg_match('/^20[0-9]{2}$/D',(string)($r['year']??'')),'전망 연도를 확인하세요.');
        $row=['market'=>fq_choice($r['market']??'',array_keys(FQ_PRODUCTS)),'region'=>fq_text($r['region']??'',20),
          'term'=>fq_choice($r['term']??'',['장기','현물']),'unit'=>fq_text($r['unit']??'',18),'year'=>(string)$r['year'],
          'scenario'=>fq_choice($r['scenario']??'',['기본','상방','하방']),'page'=>(string)$r['page'],'table'=>(string)$r['table'],
          'date'=>fq_date($r['date']??''),'seen'=>fq_date($r['seen']??''),'hash'=>$hash,'edition'=>fq_text($r['edition']??'',36),
          'value'=>fq_number($r['value']??null,true)];
        require_demo($row['seen']>=$row['date'],'열람 가능일이 발행일보다 빠릅니다.');
        $out[$key]=$row;
    }
    $f=$src['factors']??[];
    require_demo(is_array($f)&&array_is_list($f)&&count($f)===4,'공급·수요·재고·정책 근거를 확인하세요.');
    $out['factors']=array_map(fn($s)=>fq_text($s,100),$f);
    $out['news']=fq_choice($src['news']??'',['없음','상승 압력','하락 압력','상충 회신']);
    $out['method']=fq_choice($src['method']??'',['none','carry','trend']);
    foreach(['previous','last'] as $v)$out[$v]=fq_number($src[$v]??null);
    $out['closing']=fq_date($src['closing']??'');
    foreach(['evidence','opposition'] as $name)$out[$name]=fq_text($src[$name]??'',120);
    return $out;
}
function fq_assess(array $src,string $cut,string $k):array {
    $a=$src['prior'];$b=$src['current'];$why=[];
    foreach(['이전호'=>$a,'최신호'=>$b] as $name=>$doc){
        if(max($doc['date'],$doc['seen'])>$cut)$why[]=$name.' 기준일 이후 자료';
        if($doc['value']===null)$why[]=$name.' 지표 누락';
    }
    if($b['date']<=$a['date'])$why[]='발행 순서 확인';
    if($src['closing']>$cut)$why[]='비교 기준 관측일이 기준일 이후';
    if($a['market']!==$k||$b['market']!==$k)$why[]='분석 품목 불일치';
    foreach(FQ_AXES as $field=>$label)if($a[$field]!==$b[$field])$why[]=$label.' 불일치';
    if($b['term']!=='장기')$why[]='장기 지표 필요';
    if($src['news']==='상충 회신')$why[]='상충 회신의 적용 범위 미결';
    if($b['year'].'-12-31'<=$cut)$why[]='대상 연도 경과';
    if($a['hash']!==''&&$a['hash']===$b['hash'])$why[]='동일 파일 중복';
    if($why)return ['hold'=>array_unique($why),'delta'=>null,'direction'=>'보류','proposal'=>null,'basis'=>'산출 보류','summary'=>'자료를 바로잡은 뒤 재검토하세요.'];
    $diff=round($b['value']-$a['value'],2);
    $value=match($src['method']){
        'carry'=>$src['last'],'trend'=>round(2*$src['last']-$src['previous'],2),default=>null
    };
    if($value!==null&&($value<=0||$value>=1000000))$value=null;
    $basis=$value===null?'외부 전망 인용만 · 독립 수치 미실행':($src['method']==='carry'?'직전 관측값 유지':'직전 관측값 + 최근 두 관측값의 차이');
    $dir=fq_arrow($diff);
    $conditional=match($src['news']){
        '상승 압력'=>'상방 전제가 유효한지 확인 후 재검토합니다.',
        '하락 압력'=>'하방 전제와 반대 근거를 함께 대조합니다.',
        default=>'후속 정정이나 조건 변경 때 재검토합니다.'
    };
    return ['hold'=>[],'delta'=>$diff,'direction'=>$dir,'proposal'=>$value,'basis'=>$basis,
        'summary'=>FQ_PRODUCTS[$k].' '.$b['year'].'년 '.$b['region'].' 장기 '.$b['unit'].'의 두 발행호 차이는 '.sprintf('%+.2f',$diff).'입니다. 실제 가격 변동이나 원인은 확정하지 않습니다. '.$conditional];
}
function fq_build(string $cut):array {
    $items=[];
    foreach(FQ_PRODUCTS as $k=>$label){
        $src=fq_seed($k);
        $items[$k]=['source'=>$src,'result'=>fq_assess($src,$cut,$k),'rev'=>1,'decision'=>null,'obs'=>null,'ai'=>null,'log'=>[]];
    }
    return ['id'=>'F-'.strtoupper(bin2hex(random_bytes(4))),'period'=>fq_period($cut),'cutoff'=>$cut,'items'=>$items,
       'revision'=>1,'created'=>date('Y-m-d H:i:s'),'reasons'=>[],'tests'=>[],'measures'=>[],'rules'=>[],'gates'=>[],'api'=>[]];
}


function fq_ai_payload(string $model,array $input):array {
    $schema=['type'=>'object','additionalProperties'=>false,'properties'=>[
        'method'=>['type'=>'string','enum'=>['none','carry','trend']],
        'reason'=>['type'=>'string'],'risk'=>['type'=>'string'],'ask'=>['type'=>'string'],'counter'=>['type'=>'string']
    ],'required'=>['method','reason','risk','ask','counter']];
    return ['model'=>$model,'store'=>false,'max_completion_tokens'=>550,'messages'=>[
        ['role'=>'system','content'=>'교육용 시장분석 검토자다. 아래 가상 지표를 비교하고 reason은 전제, risk는 누락되거나 불확실한 조건, counter는 기존 판단을 반박할 수 있는 근거 또는 확인할 반례, ask는 담당자의 채택·제외 근거와 조정 폭을 점검하는 질문으로 각 100자 이내 한국어로 쓴다. 수치와 날짜는 프로그램이 계산하므로 숫자를 출력하지 않는다. 거래 권고 금지. 독립 기준선은 관측이 충분하지 않으면 none, 직전값 유지 시 carry, 최근 두 관측값 차이를 한 번 반영할 때만 trend다. 외부 전망 변경을 실제값이나 원인으로 단정하지 않는다.'],
        ['role'=>'user','content'=>encode_data($input)]],
        'response_format'=>['type'=>'json_schema','json_schema'=>['name'=>'quarter_outlook','strict'=>true,'schema'=>$schema]]];
}
function fq_read_ai(array $answer):array {
    $choice=$answer['choices'][0]??[];
    require_demo(($choice['finish_reason']??'')==='stop'&&empty($choice['message']['refusal']),'분석 응답이 완전하지 않습니다.');
    $obj=json_decode($choice['message']['content']??'',true,8);
    $out=['method'=>fq_choice($obj['method']??'', ['none','carry','trend'])];
    foreach(['reason','risk','ask','counter'] as $tag){
        $s=fq_text($obj[$tag]??'',170,5);
        require_demo((bool)preg_match('/[가-힣]/u',$s)&&!preg_match('/\p{N}|확실히|보장한다/u',$s),'분석 문장의 수치 또는 단정 표현을 확인하세요.');
        $out[$tag]=$s;
    }
    return $out;
}
function fq_history():array {
    // Only anonymised counts. No source reports, case IDs or price observations.
    $out=[];$totals=['reports'=>0,'eligible'=>0,'pairs'=>0,'same'=>0,'perfect'=>0];$pct=[];
    foreach(FQ_SERIES as $key=>$data){
        $i=0;
        foreach($data as $ratio){
            $id=strtoupper($key).'-'.sprintf('%02d',++$i);
            [$n,$d]=$ratio?array_map('intval',explode('/',$ratio)):[null,null];
            ++$totals['reports'];
            if($d){
                ++$totals['eligible'];$totals['pairs']+=$d;$totals['same']+=$n;
                $totals['perfect']+=(int)($n===$d);$pct[]=$n/$d;
            }
            $out[]=['key'=>$key,'id'=>$id,'same'=>$n,'pairs'=>$d];
        }
    }
    return ['rows'=>$out,'total'=>$totals+['mean'=>round(array_sum($pct)/count($pct)*100,1)]];
}
function fq_cases():array {
    $cases=[];
    foreach(FQ_PRODUCTS as $key=>$label)foreach(FQ_OPTIONS as $i=>$kind)foreach(['A','B'] as $copy){
        $s=fq_seed($key);$b=&$s['current'];
        if($copy==='B'){$b['value']=round($b['value']+0.5,2);$b['table']='48';}
        if($i===1)$b['value']=null;
        if($i===2){if($copy==='A')$b['term']='현물';else $b['unit']='다른 단위';}
        if($i===3){$b['value']=round($b['value']+1,2);$b['table']=$copy==='A'?'47':'49';$b['edition']='12월 재정정호';}
        $id=strtoupper($key).'-'.($i+1).$copy;
        $calc=fq_assess($s,'2026-12-15',$key);
        $answer=['umo'=>4,'cmo'=>1.9,'emo'=>5][$key]+($copy==='B'?0.5:0)+($i===3?1:0);
        $cases[$id]=['key'=>$key,'id'=>$id,'copy'=>$copy,'kind'=>$kind,'a'=>$s['prior'],'b'=>$b,'calc'=>$calc,
            'answer'=>in_array($i,[1,2],true)?null:round($answer,2)];
        unset($b);
    }
    return $cases;
}
function fq_observe(array $j,array $item,array $d):array {
    $decision=$item['decision'];$s=$item['source'];$current=$s['current'];
    require_demo(in_array($decision['result']??'',['채택','수정 후 채택'],true),'채택한 전망을 먼저 고정하세요.');
    $when=fq_date($d['when']??'');$state=fq_choice($d['status']??'',['확정','관측 대기','정의 불일치']);
    require_demo($when>$j['cutoff'],'기준일 이후에 확정되거나 재검토할 자료만 기록하세요.');
    if($state==='확정'){
        require_demo($when>=$current['year'].'-12-31','연간 관측은 대상 연도 종료 후 확정하세요.');
        foreach(FQ_AXES as $k=>$name)require_demo(($d[$k]??'')===$current[$k],$name.' 정의가 다릅니다. 정의 불일치로 기록하세요.');
    }
    $actual=$state==='확정'?fq_number($d['actual']??null):null;
    $base=$s['last'];$errors=[];$direction=[];
    foreach(['직전 관측'=>$base,'이전 승인'=>$decision['priorApproved'],'발행처'=>$current['value'],'도구'=>$item['result']['proposal'],'담당자'=>$decision['value']] as $type=>$n){
        $errors[$type]=($actual===null||$n===null)?null:round(abs($n-$actual),2);
        $direction[$type]=$errors[$type]===null?null:fq_arrow(round($n-$base,2))===fq_arrow(round($actual-$base,2));
    }
    return ['when'=>$when,'status'=>$state,'actual'=>$actual,'source'=>fq_text($d['observedSource']??'',130,3),'errors'=>$errors,'direction'=>$direction,
        'gain'=>$errors['도구']===null?null:round($errors['도구']-$errors['담당자'],2)];
}
function fq_change(array &$item,string $action,string $actor):void {
    require_demo(count($item['log'])<45,'판본이 많습니다. 증빙을 내보낸 후 새 분기를 시작하세요.');
    $item['log'][]=['at'=>date('Y-m-d H:i:s'),'actor'=>$actor,'action'=>$action]+array_diff_key($item,['log'=>true]);
    ++$item['rev'];
}
function fq_decision(array $item,array $data,string $cut,string $actor):array {
    $decision=fq_choice($data['result']??'',['채택','수정 후 채택','보류']);
    $a=$item['result'];$v=$item['source']['current']['value'];
    require_demo(!$a['hold']||$decision==='보류','보류 조건을 해소하기 전에는 채택할 수 없습니다.');
    $base=fq_choice($data['use']??'',['발행처','도구']);
    if($base==='도구')$v=$a['proposal'];
    if($decision==='수정 후 채택')$v=fq_number($data['adopt']??null);
    require_demo($decision==='보류'||$v!==null,'독립 제안값이 없습니다.');
    $row=['result'=>$decision,'use'=>$base,'value'=>$decision==='보류'?null:$v,'actor'=>$actor,'at'=>date('Y-m-d H:i:s'),
        'priorApproved'=>fq_number($data['priorApproved']??null,true),'next'=>fq_date($data['next']??'')];
    foreach(['owner'=>26,'reason'=>180,'assumption'=>150,'risk'=>150,'question'=>150,'wording'=>240] as $k=>$n)
        $row[$k]=fq_text($data[$k]??'',$n,2);
    $row['direction']=$row['value']===null?'보류':fq_arrow(round($v-$item['source']['last'],2));
    require_demo($row['next']>$cut,'회신 기한은 기준일 이후로 지정하세요.');
    return $row;
}

