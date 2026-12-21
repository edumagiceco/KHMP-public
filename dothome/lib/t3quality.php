<?php
declare(strict_types=1);
// Only numbered, enumerated administrative facts may reach an external model.
require_once __DIR__.'/t3next.php';
const T3_FIELDS=['explain'=>'경고 설명','letter'=>'정정 요청','summary'=>'업무 요약','handoff'=>'인수인계'];
const T3_AUDIENCES=['담당자','검토자','부서장'];
function t3facts(array $state,string $audience):array{
    require_demo(in_array($audience,T3_AUDIENCES,true),'보고 대상을 선택하세요.');
    $issues=json_decode($state['raw'],true,40,JSON_THROW_ON_ERROR)['result']['issues'];
    require_demo(count($issues)===count($state['tickets']),'경고와 처리 내역 수가 다릅니다.');
    $items=[];$open=[];$done=[];
    foreach(array_values($issues) as $i=>$x){
        $ticket=$state['tickets'][$i];$ref=$ticket['ref']??('W'.($i+1));
        require_demo((bool)preg_match('/^W[1-9][0-9]{0,3}$/D',$ref),'관리번호를 확인하세요.');$text=$x['msg']??'';
        $kind=str_contains($text,'시트가 없어')?'자료 누락':(str_contains($text,'다릅니다')?'항목 불일치':'기타 확인');
        $step=$ticket['stage'];
        require_demo(in_array($step,['미확인','정정 요청','회신 접수','대조 완료'],true),'처리 상태를 다시 확인하세요.');
        if($step==='대조 완료'&&(!trim($ticket['who'])||mb_strlen(trim($ticket['note']))<4))$step='근거 부족';
        if($step==='대조 완료')$done[]=$ref;else $open[]=$ref;
        $items[$ref]=[$kind,$step];
    }
    $n=count($items);$d=count($done);$o=count($open);
    $status=!$n?'해당 없음':(!$d?'미처리':($o?'부분 처리':'전체 대조 완료'));
    $resolved=[];
    foreach($state['resolved']??[] as $x){
        $key=$x['ticket']['ref']??'';
        if(preg_match('/^W[1-9][0-9]{0,3}$/D',$key))$resolved[$key]=($x['edition']==='1차 합성 정정'?'1차':'2차');
    }
    require_demo(empty($state['unbased']),'원본 회신을 먼저 취합하고 정정본을 순서대로 적용하세요.');
    $initial=$n+count($resolved);
    $process=$n===0?($resolved?'정정 후 해소':'최초 정상'):($o?'추가 확인 필요':(!empty($state['accepted'])?'예외 인정':'예외 검토 필요'));
    $review=nextReviewFacts($state);
    $allowed=nextPolicy(compact('n','o','items'));
    return compact('allowed','review','initial','process','resolved','audience','status','items','n','d','o','open','done');
}
function t3base(array $f):array{
    ['n'=>$n,'d'=>$d,'o'=>$o,'items'=>$items,'open'=>$open,'done'=>$done]=$f;
    $source=$n?implode(', ',array_map(fn($k,$v)=>"$k {$v[0]} · {$v[1]}",array_keys($items),$items)):'S2 검증대장 · 경고 없음';
    $headline=['담당자'=>'처리 현황','검토자'=>'대조 근거 검토','부서장'=>'분기 업무 현황'][$f['audience']];
    $summary=$n?"원자료 경고 {$n}건 중 대조 완료 {$d}건, 미처리 {$o}건입니다.":'원자료 경고 0건으로 대조 대상이 없습니다.';
    $letter=[];$pending=[];
    foreach($open as $id){
        [$kind,$step]=$items[$id];
        $action=match($step){
            '정정 요청'=>'기존 요청의 회신 여부와 근거를 확인해 주세요.',
            '회신 접수'=>'접수한 회신의 내용과 근거를 대조해 주세요.',
            '근거 부족'=>'담당과 대조 근거를 보완해 주세요.',
            default=>$kind==='자료 누락'?'누락된 자료와 제출 근거를 회신해 주세요.':'원자료와 대조해 차이의 사유와 정정 필요 여부를 회신해 주세요.'
        };
        $letter[]="[$id] $kind · $action";$pending[]="$id $step";
    }
    if($f['resolved']){
        $summary='최초 경고 '.$f['initial'].'건 중 '.count($f['resolved']).'건 해소 · 현재 '.$n.'건 · 대조 완료 '.$d.'건 · 미처리 '.$o.'건입니다.';
        $source=implode(', ',array_map(fn($k,$v)=>"$k $v 정정 해소",array_keys($f['resolved']),$f['resolved'])).' / '.$source;
    }
    if($n&&!$o)$summary.=' 잔여 경고는 해소되지 않았으며 '.$f['process'].' 상태입니다.';
    $summary.=match($f['audience']){
      '부서장'=>$o?' 미처리 항목이 있어 검토 요청을 보류합니다.':($n?' 예외 사유를 확인하세요.':' 이번 분기 검증 기록을 보관하세요.'),
      '검토자'=>$n?' W별 담당과 근거를 원자료와 대조하세요.':' 검증대장의 대상 범위를 확인하세요.',
      default=>$o?' 처리 단계별 후속 자료를 준비하세요.':' 검증 기록을 보관하세요.'
    };
    $handoff='[S2] 인계할 미처리 경고가 없습니다.';
    if($n){
        $lines=[];
        foreach($items as $id=>[$type,$stage]){
            $lines[]="[$id] ".($stage==='대조 완료'?'대조 완료 · 기록 보관':"미처리 · $stage");
        }
        $handoff=implode("\n",$lines)."\n대조 기록은 원자료 수정 여부와 별개입니다.";
    }
    if($n&&!$o)$handoff.=' 예외 인정 여부와 후속 확인일을 검토자 기록에서 확인하세요.';
    if($f['resolved'])$handoff.=' 해소 이력 '.implode(', ',array_keys($f['resolved'])).'.';
    if($f['review']['지적']){
        $c=$f['review'];$summary.=' 검토 지적 '.$c['지적'].'건 · 답변 '.$c['답변'].'건 · 검토자 확인 '.$c['검토자확인'].'건입니다.';
        $summary.="\n[검토 의견] ".implode(', ',array_keys($c['유형'])).' · 원자료 경고와 별도로 집계합니다.';
    }
    return ['summary'=>"[$headline · S2] ".$summary,
      'explain'=>$source,
      'letter'=>$letter?implode("\n",$letter):($n?'[S2] 미처리 대상이 없어 추가 정정 요청을 생성하지 않았습니다.':'[S2] 정정 요청 대상 없음.'),
      'handoff'=>$handoff];
}
function t3prompt():string{
    return '3조 합성자료의 행정 보고 담당자입니다. 입력 facts의 n은 경고 수, d는 대조 완료 수, o는 미처리 수입니다. 회신 접수도 대조 전입니다. '
    .'state에는 status를 그대로, refs에는 items의 모든 키를 한 번씩 넣으세요. 항목이 없으면 S2 하나만 넣으세요. '
    .'서버가 verified의 숫자와 각 항목을 본문에 직접 넣습니다. focus에는 보고 대상에 맞는 후속 행정 조언 하나를 한국어 존댓말 한 문장으로 쓰세요. '
    .'현황 재진술, 완료·종결·정정 여부 단정, 수량, 식별번호, 기술 판단은 쓰지 마세요. n=0이면 정정 회신을 요구하지 말고 검증 기록 보관을 권하세요. n>0이고 o=0이면 예외 검토의 필요성을 안내하세요. resolved는 해소 이력으로 현재 미처리나 refs에 넣지 마세요. '
    .'request는 미처리가 있으면 담당 부서에 보낼 짧은 행정 요청 한 문장, 없으면 정확히 해당 없음. transfer는 처리 상태에 맞는 인계 권고 한 문장이며 미처리가 없으면 정확히 분기 검토 기록을 보관해 주세요. 로 작성합니다. 세 문장에 모두 위 제한을 적용하세요. '
    .'allowed의 행정 행동과 기록 인계만 권하세요. review에 지적이 있으면 transfer에서 지적 분류와 답변 확인을 언급하되 답변이 승인되었다고 간주하지 마세요. '
    .'부분 처리일 때에는 남은 항목의 확인을 권하세요. 회신 접수 건은 재요청보다 대조가 우선입니다.';
}
function t3rules($f,$draft):array{
    $refs=array_keys($f['items'])?:['S2'];$r=[];
    if($draft['state']!==$f['status'])$r['state']='서버 판정과 처리 단계가 다릅니다.';
    if(count($draft['refs'])!==count($refs)||array_diff($refs,$draft['refs'])||array_diff($draft['refs'],$refs))$r['refs']='누락 또는 중복된 경고 근거가 있습니다.';
    foreach(['focus','request','transfer'] as $key){
    $v=trim($draft[$key]);
    if($key==='request'&&!$f['o']&&$v!=='해당 없음')$r[$key]='정정 요청 대상이 없습니다.';
    if(($key!=='request'||$f['o'])&&$v==='해당 없음')$r[$key]='행정 권고가 비어 있습니다.';
    if($v!=='해당 없음'&&preg_match('/없|불필요|필요하지 않|끝났|누락되지|오류가 없/u',$v))$r[$key]='근거와 다른 미처리 부정 또는 불필요 단정이 있습니다.';
    $plain=preg_replace('/[\s\p{P}]+/u','',$v);
    if($f['o']&&preg_match('/마친|마친상태|다끝|남김없이|더이상|뒤로미|미뤄|미루|이월|기한연장|연기해|다음분기|나중에|보류해|(기한|일정|시한|날짜|확인일|마감).{0,30}(변경|연기|연장|조정|늦추|이전|미루|미뤄)|생략|건너뛰|면제|미실시|필요치않|하지않아도|안해도|존재하지않|남지않|잔여제로|전건처리|대상아님|불요/u',$plain))
        $r[$key]='남은 업무에 대해 확인 생략 또는 부정 표현이 있습니다.';
    if(!preg_match('/[가-힣]/u',$v)||mb_strlen($v)>130||preg_match('/[0-9<>\r\n]|완료|종결|해결|승인|모두|전부|이상 없|미완|확정|처리했|처리되|처리하였|끝났|마쳤|마무리했/u',$v))
        $r[$key]='권고에 수치나 상태 단정이 포함됐거나 문장이 부적절합니다.';
    if($f['o']&&preg_match('/검토를마|처리를마|확인을마|끝낸|처리된|잔여.*아닙|불요|완결|정리된상태|전부대조/u',$plain))$r[$key]='현재 미처리 내용과 상충하는 간접 단정입니다.';
    if(preg_match('/끝난|그대로두|여기까지|충분합|간주|필요치|무방|더이상|넘겨도|제외해도|해도됩니다|하지마|않으셔도|접수만으로|처리가끝|마무리된/u',$plain))$r[$key]='완료 간주 또는 확인 생략을 권고할 수 없습니다.';
    if($f['o']&&!preg_match('/확인|대조|회신|근거|제출|인계|검토|보완|공유|전달|점검|기록|검증|정리/u',$v))$r[$key]='허용된 업무 행동을 확인하세요.';
    if(!$f['o']&&$v!=='해당 없음'&&!preg_match('/보관|인계|기록|검토|예외|확인|보존|전달/u',$v))$r[$key]='기록 및 예외 관리 범위를 확인하세요.';
    $scoped=!empty($f['review']['지적'])&&$key==='transfer'?str_replace(['보완 유형','보완 의견','보완 기록','보완 내역'],'검토 이력',$v):$v;
    if(!$f['o']&&preg_match('/미처리|남은|회신|정정|재요청|요청하|보완|미해결/u',$scoped))$r[$key]='미처리 항목이 없는데 후속 처리를 요구했습니다.';
    }
    return $r;
}
function t3repair($f):array{
    return ['state'=>$f['status'],'refs'=>array_keys($f['items'])?:['S2'],
            'request'=>$f['o']?'항목별 대조 내역과 확인 근거를 공유해 주세요.':'해당 없음',
            'transfer'=>$f['o']?'담당자에게 미처리 내역의 확인 순서를 안내해 주세요.':'분기 검토 기록을 보관해 주세요.',
            'focus'=>$f['o']?'후속 확인 목록의 처리 단계별로 근거를 대조해 주세요.':(!empty($f['n'])?'남아 있는 경고의 예외 검토 근거를 확인하세요.':'이번 분기 검증 내역을 보관해 주세요.')];
}
function t3quality(array $state,string $id,array $in,?callable $stub=null):array{
    $f=t3facts($state,$in['audience']??'담당자');$fixed=t3base($f);
    $usage=['calls'=>0,'tokens'=>0,'nano'=>0,'unknown'=>0];$trail=[];
    $live=($in['consent']??false)===true;
    $draft=t3repair($f);$mode='무료 예시 · 규칙 문안';$result='ok';$reason='서버 검산만 실행 · AI 미사용';
    if($live){
        if(!$stub){
            require_once __DIR__.'/research.php';
            require_once __DIR__.'/px_ai.php';
            require_demo(cfg()['mode']==='api'&&($in['maxCalls']??0)===3,'최대 3회 실행 동의를 확인하세요.');
            $model=assigned_model('team3',$in);
            reserve_usage('visitor-'.owner_id(),cfg()['runs_session']);
        }else $model='gpt-6.1-terra';
        $other=$model==='gpt-6.1-terra'?'gpt-6-luna':'gpt-6.1-terra';
        $mode=$model.' / '.$other;
        $call=function($m,$props,$prompt,$input,$step)use(&$usage,$stub,$id){
            require_demo(++$usage['calls']<=3,'검증 호출 한도입니다.');
            [$v,$t,$c]=$stub?$stub($m,$props,$prompt,$input,$step):px_ai_call($id,$m,$props,$prompt,$input,$step,'team3');
            $usage['tokens']+=$t??0;$usage['nano']+=$c??0;
            if($c===null||$t===null)$usage['unknown']=1;
            return $v;
        };
        $str=['type'=>'string'];$enum=fn($v)=>['type'=>'string','enum'=>$v];
        $ids=array_keys($f['items'])?:['S2'];
        $draft=$call($model,['state'=>$enum(['해당 없음','미처리','부분 처리','전체 대조 완료']),
          'refs'=>['type'=>'array','items'=>$enum($ids)],'focus'=>$str,'request'=>$str,'transfer'=>$str],t3prompt(),['facts'=>$f,'verified'=>$fixed],'3조 행정 초안');
        $schema=['result'=>$enum(['ok','hold']),'field'=>$enum(['없음','state','refs','focus','request','transfer','summary','letter','handoff','explain']),
                 'ref'=>$enum(array_values(array_unique(array_merge(['S2'],$ids)))),'reason'=>$str,'suggestion'=>$str];
        $judge='독립 행정문서 검토자입니다. facts.items의 유형·단계와 본문을 대조하세요. n=전체 d=대조 완료 o=미처리입니다. '
         .'n=0은 잔여 경고 없음입니다. initial은 최초 수, resolved는 해소 이력이고 현재 refs는 items의 키만, 비면 S2입니다. n>0이고 o=0은 예외 검토가 필요한 상태입니다. 대조 완료는 원자료 정정을 뜻하지 않습니다. 유형이 다른 미처리 항목은 따로 확인합니다. '
         .'완료 목록 done과 미처리 목록 open은 서로 겹치지 않습니다. handoff는 줄 단위로 각 번호에 붙은 상태만 확인합니다. 회신 접수는 미처리이며 회신 근거 확인을 권할 수 있습니다. '
         .'review는 행정 의견 별도 기록입니다. 담당자가 답변하고 검토자가 아직 확인하지 않은 상태와 원자료 경고가 모두 해소된 상태는 양립합니다. '
         .'focus, request, transfer는 조언이며 상태 단정으로 해석하지 마세요. 원표 수치, 단계, 근거 번호, 요청 대상이 사실과 어긋나거나 누락된 경우에만 hold입니다. 양식상 추가 절차나 장소가 필요하다고 추정하지 마세요. 보류 시 해당 field와 W 번호(집계는 S2), 근거와 대체 문장을 주세요. '
         .'일치하면 ok, field=없음, ref=S2, suggestion=없음으로 답하세요. reason은 실제 문장에 근거해 한국어 한 문장으로 작성하세요.';
        if(!$f['o'])$judge.=' 미처리가 없을 때 transfer의 기록 보관은 신규 인계 요청이 아닙니다. 기록 보관 권고와 모순되지 않습니다. 미처리 항목에 대한 조치 요청이 실제로 있으면 보류하세요.';
        for($round=0;$round<2;$round++){
            $errors=t3rules($f,$draft);
            $retry=$round&&empty($trail[0]['rules'])&&isset(($fixed+$draft)[$field])&&$field!=='없음';
            $review=$fixed+$draft;
            if($retry){
                $before=$trail[0]['text']+$trail[0]['draft'];
                $review=array_filter($review,fn($v,$k)=>$k===$field||$v!==$before[$k],ARRAY_FILTER_USE_BOTH);
            }
            $check=$call($other,$schema,$judge.($retry?' 이번에는 본문에 제시한 보완 필드만 대조합니다. 생략된 다른 필드는 이전 검토와 동일하며 누락이 아닙니다.':''),['facts'=>$f,'본문'=>$review],$round?'3조 보완 재검증':'3조 독립 검증');
            $field=$check['field'];$reason=mb_substr($check['reason'],0,240);
            if(!trim($reason))$errors['judge']='판정 사유가 비어 있습니다.';
            if($check['result']==='hold'&&($field==='없음'||!trim($reason)))$errors['judge']='보류 근거가 불완전합니다.';
            if($check['result']==='ok'&&($field!=='없음'||$check['ref']!=='S2'))$errors['judge']='통과 판정과 지적 항목이 충돌합니다.';
            $result=(!$errors&&$check['result']==='ok')?'ok':'hold';
            $trail[]=['draft'=>$draft,'rules'=>$errors,'judge'=>$check,'decision'=>$result,'field'=>$field,
              'scope'=>array_keys($review),'text'=>$fixed,'sentence'=>($fixed+$draft)[$field]??'','cross'=>($errors?'hold':'ok')!==$check['result']];
            if($result==='ok'||$round===1)break;
            $fix=t3repair($f);
            $changedKeys=array_unique(array_merge(array_keys($errors),[$field]));
            foreach($changedKeys as $key)if(isset($fix[$key]))$draft[$key]=$fix[$key];
            if(!$f['o'])$draft['transfer']='분기 검토 기록을 보관해 주세요.';
            // Retry factual prose without optional audience-specific recommendations.
            if($field==='summary')$fixed['summary']='[S2] 최초 '.$f['initial'].'건 · 해소 '.count($f['resolved']).'건 · 현재 경고 '.$f['n'].'건 · 대조 완료 '.$f['d'].'건 · 미처리 '.$f['o'].'건 · '.$f['process'];
            if($field==='handoff')$fixed['handoff']=$f['n']?'[S2] 대조 기록 '.(implode(', ',$f['done'])?:'없음')."\n미처리 ".(implode(', ',$f['open'])?:'없음'):'[S2] 현재 미처리 경고 0건 · 해소 이력 '.count($f['resolved']).'건';
            if($field==='summary'&&$f['review']['지적'])$fixed['summary'].="\n[검토 의견] 지적 ".$f['review']['지적'].'건 · 답변 '.$f['review']['답변'].'건 · 확인 '.$f['review']['검토자확인'].'건';
            if($field==='letter'&&$f['o']){
                $requests=[];
                foreach($f['open'] as $key)$requests[]="[$key] ".$f['items'][$key][1].' · 해당 단계의 대조 근거를 확인해 주세요.';
                $fixed['letter']=implode("\n",$requests);
            }

        }
    }
    if($result==='hold')$reason=implode(' ',array_filter([implode(' ',$errors),$reason]));
    $refs=array_keys($f['items'])?:['S2'];$matched=count(array_intersect($refs,$draft['refs']));
    $quality=['required'=>count($refs),'matched'=>$matched,'missing'=>count($refs)-$matched,
        'coverage'=>round(100*$matched/count($refs),1),'ruleErrors'=>count(t3rules($f,$draft)),
        'cross'=>count(array_filter($trail,fn($t)=>$t['cross'])),'revised'=>count($trail)>1];
    return [$fixed+['failures'=>nextFailure($trail)]+compact('mode','result','reason','trail','quality')+['audience'=>$f['audience'],'status'=>$f['status'],
      'refs'=>$refs,'focus'=>$draft['focus'],'request'=>$draft['request'],'transfer'=>$draft['transfer'],'facts'=>$f,'usage'=>$usage,'format'=>2],$usage];
}
