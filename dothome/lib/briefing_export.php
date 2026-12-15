<?php
declare(strict_types=1);
require_once __DIR__.'/office.php';

function brief_clean(string $s):string {
    return trim(preg_replace('/\s+/u',' ',$s));
}
function briefing_refs(array $refs,array $sources):string {
    office_require($refs && !array_diff($refs,array_keys($sources)),'보고서의 근거 번호를 확인하세요.');
    return '['.implode('] [',array_unique($refs)).']';
}
function brief_rank(array $job,array $c):int {
    if(in_array($c['id'],$job['pins']??[],true))return 0;
    $base=match($c['type']){'판단','변경점'=>1,'확인사항'=>2,'사실'=>isset($c['priority'])?4:2,default=>3};
    if(preg_match('/보류|미확정|확인 필요|취소|철회|지연|상충|승인 대기/u',$c['text']))$base=1;
    return min($base,(int)($c['priority']??$base));
}
// Shorten only boilerplate and verbatim repetition. Preserve all qualifiers
// and the original paragraph in the appendix, with the same source IDs.
function brief_digest(array $job,array $c):?string {
    if($job['pages']!==1||brief_rank($job,$c)<2)return null;
    $text=brief_clean($c['text']);
    $short=strtr($text,['확인할 필요가 있다.'=>'확인할 필요 있음.','검토할 필요가 있다.'=>'검토할 필요 있음.','발표한 바 있다.'=>'발표했다.']);
    $short=preg_replace('/(.{6,}?[.?!])\s+\1(?=\s|$)/u','$1',$short);
    return $short!==$text?$short:null;
}
function brief_notice(array $j,array $v):string {
    $item=$j['decisions'][$v['id']]??null;
    return trim(($v['level']??'주의').' · '.$v['label'].' '.($v['claim']??'').' '.implode(' ',$v['refs']??[]).' / '.
        $v['detail'].($item?' / '.$item['state'].' · '.$item['note'].' · '.$item['at']:''));
}
function brief_review(array $j):array {
    $r=$j['review']??null;
    if(!$r||!$r['initial'])return [];
    $rows=['AI-검토'=>'최초 '.$r['initial'].'건 · 대조 완료 '.$r['resolved'].'건 · 보완 '.count($r['changes']).'문장 · 추가 요청 '.$r['calls'].'회. 재인용은 독립 확인으로 보지 않습니다. '.($r['note']??'')];
    foreach($r['issues'] as $id=>$v){
        $rows['AI-'.$id]=trim(implode(' · ',array_filter([$v['status'],$v['arbitration']??'',$v['label'],$v['claim'],implode(', ',$v['evidence']),$v['reason'],$v['status']==='대조 완료'?'':$v['question']])));
    }
    foreach($r['extra'] as $ref)$rows['AI-'.$ref]=$r['docs'][$ref]['title'].' '.$r['docs'][$ref]['url'];
    foreach($r['changes'] as $change)$rows['수정전-'.$change['claim']]=$change['before'];
    return $rows;
}
function brief_origin(array $s):string {
    return $s['date'].' · '.$s['org'].' · '.$s['title'].($s['kind']==='uxc'?' · '.$s['page'].'쪽':' · '.($s['basis']??'공개 사례'));
}
// Independently read the final ZIP and compare complete XML paragraphs, not
// text from the layout plan, Preview/PrvText.txt, or an ID anywhere in the file.
final class BriefingMismatch extends InvalidArgumentException {
    public function __construct(public array $missing){
        parent::__construct('출력 보류 · 본문 또는 근거 대조 실패 '.implode(', ',$missing));
    }
}
function brief_can_hold(array $j):bool {
    if($j['state']!=='ready')return false;
    $found=false;
    foreach($j['checks'] as $v)if($v['state']==='fail'){
        if(in_array($v['label'],['원문 인용 범위','인용 누락','발표일과 출처 도메인'],true))return false;
        $found=true;
    }
    return $found;
}
function brief_verify(string $bytes,array $j):array {
    return office_archive($bytes,static function(ZipArchive $z)use($j,$bytes){
        $xml=office_xml($z,'Contents/section0.xml');
        $sourceMap=array_column($j['sources'],null,'id');
        $lines=[];$pages=1;$appendix=0;$raw='';
        foreach($xml->getElementsByTagNameNS('*','p') as $p){
            if($p->getAttribute('pageBreak')==='1')++$pages;
            $s=brief_clean($p->textContent);
            if(str_starts_with($s,'부록 · '))$appendix++;
            $lines[$s][]=$pages;
            $raw.=' '.$s;
        }
        if(!empty($j['_warningCopy'])){
            $pageWarnings=[];
            foreach($lines as $s=>$nums)if(str_contains($s,'검증 보류 · 미승인')&&str_contains($s,'조사 기록'))array_push($pageWarnings,...$nums);
            office_require(count(array_unique($pageWarnings))===$pages,'미승인 표시 누락');
        }
        $index=[];$lost=[];$digest=[];$ranks=[];$core=$pages-$appendix;
        $has=function($id,$text)use(&$index,&$lost,$lines){
            $found=$lines[brief_clean($text)]??[];
            if(count($found)!==1)$lost[]=$id;
            else $index[$id]=$found[0];
        };
        foreach($j['claims'] as $c){
            $id=$c['id'];$rank=brief_rank($j,$c);
            $has($id,"$id P$rank ".$c['type'].' '.$c['text'].' '.briefing_refs($c['refs'],$sourceMap));
            $ranks[$id]=$rank;
            if(($short=brief_digest($j,$c))!==null){
                $has('요약-'.$id,"요약-$id P$rank ".$c['type'].' '.$short.' '.briefing_refs($c['refs'],$sourceMap));
                $digest[$id]=$short;
                if(($index['요약-'.$id]??PHP_INT_MAX)>$core)$lost[]=$id.' 축약';
            }
            if($rank<=1&&($index[$id]??PHP_INT_MAX)>$core)$lost[]=$id.' 본문';
        }
        foreach($j['markers']??[] as $k){
            $id=$k['id'];
            $has($id,$id.' P1 '.$k['text'].' '.briefing_refs($k['refs'],$sourceMap));
            if(($index[$id]??PHP_INT_MAX)>$core)$lost[]=$id.' 본문';
        }
        foreach($j['events'] as $v)
            $has($v['id'],$v['id'].' '.$v['date'].' · '.$v['title'].' / '.$v['status'].' '.briefing_refs($v['refs'],$sourceMap));
        $n=0;
        foreach($j['checks'] as $v)if($v['state']==='warn'||(!empty($j['_warningCopy'])&&$v['state']==='fail')){
            ++$n;$has($v['id'],$v['id'].' '.brief_notice($j,$v));
        }
        foreach(brief_review($j) as $key=>$line)$has($key,$key.' '.$line);
        $urls=0;
        foreach($j['sources'] as $s){
            $id=$s['id'];$has($id,'['.$id.'] '.brief_origin($s));
            if($s['kind']==='web'){
                $urls++;
                $has('URL-'.$id,'URL-'.$id.' '.$s['url']);
            }else{
                $excerpt=brief_clean($s['text']);
                office_require($excerpt===''||(!str_contains($raw,$excerpt)&&!str_contains(brief_clean(office_part($z,'Preview/PrvText.txt')),$excerpt)
                    &&!str_contains(brief_clean(office_xml($z,'Contents/content.hpf')->textContent),$excerpt)),'구독 발췌문 전체 인용을 제외하세요.');
            }
        }
        if($lost)throw new BriefingMismatch(array_values(array_unique($lost)));
        return ['claims'=>count($j['claims']),'events'=>count($j['events']),'warnings'=>$n,'sources'=>count($sourceMap),'urls'=>$urls,
            'markers'=>count($j['markers']??[]),'index'=>$index,'digest'=>$digest,'ranks'=>$ranks,'missing'=>$lost,'pages'=>$pages,'body'=>$core,'appendix'=>$appendix,'sha256'=>hash('sha256',$bytes)];
    });
}

// Content rolls forward intact when it exceeds the conservative page budget.
final class BriefingSheet {
    public array $rows=[];
    private int $used=0;
    public function __construct(public string $heading,public bool $appendix=false){}
    public function add(array $item):bool {
        [$group,$label,$text,$style]=$item;
        $new=(!$this->rows||end($this->rows)[0]!==$group);
        $width=mb_strwidth($label.'    '.$text,'UTF-8');
        $height=($new?3280:0)+((int)ceil($width/($style==='link'?72:77)))*1690+410;
        if($this->used+$height>($this->appendix?47800:55200))return false;
        $this->used+=$height;$this->rows[]=$item;
        return true;
    }
    public function render(int &$seq,string $identity,bool $first,string $scope,string $signature):string {
        $xml=$first?'':str_replace('pageBreak="0"','pageBreak="1"',office_para($seq,57,[[114,$identity]]));
        $xml.=office_para($seq,58,[[mb_strwidth($this->heading)>41?124:115,$this->heading]]);
        $xml.=office_para($seq,65,[[120,$scope]]);
        $last=null;$i=0;
        foreach($this->rows as [$group,$label,$text,$style]){
            if($group!==$last){
                $last=$group;
                $xml.=office_para($seq,59,[[114,sprintf('%02d    ',++$i)],[116,$group]]);
            }
            $xml.=office_para($seq,$style==='link'?62:61,[[$style==='warn'?121:122,$label.'    '],[$style==='link'?120:119,$text]]);
        }
        return $xml.office_para($seq,63,[[120,$signature]]);
    }
}
function briefing_hwpx(array $job,?array &$audit=null,bool $warningCopy=false):string {
    if($warningCopy){
        office_require(brief_can_hold($job),'경고 검토본을 생성할 수 없습니다.');
        $job['_warningCopy']=true;
    }
    $target=$job['pages'];$approved=$job['state']==='approved';
    office_require($approved||$job['state']==='ready','먼저 보고서를 작성하세요.');
    office_require(in_array($target,[1,2,5],true),'지원하는 본문 목표는 1·2·5쪽입니다.');
    $sources=array_column($job['sources'],null,'id');
    office_require($job['claims']&&$sources&&count($sources)===count($job['sources']),'근거와 문장을 확인하세요.');
    $warnings=[];$blocks=[];
    foreach($job['checks'] as $v){
        if($warningCopy&&$v['state']==='fail'){
            $warnings[]=$v;
            $blocks[$v['claim']?:'전체'][]=$v['id'].' '.$v['label'];
            continue;
        }
        office_require(in_array($v['state'],['pass','warn'],true),'검증 보류 항목이 남아 있습니다.');
        if($v['state']==='warn')$warnings[]=$v;
    }
    $roles=[
      '경영진'=>['경영 판단과 결정 조건','경영 판단','승인 전 확인','전망과 이미 이행된 사항을 구분하고 의사결정에 필요한 조건을 확인합니다.'],
      '부서장'=>['시장 동향과 업무 영향','부서 업무에 미치는 영향','담당자별 후속 조치','시장 담당자는 원 발표를 확인하고 계약 담당자는 적용 시점과 의무를 대조합니다.'],
      '실무자'=>['원문 대조와 실행 점검','근거별 해석','실무 확인 절차','원문 개정일과 적용 범위를 대조한 뒤 변경 사항과 다음 확인일을 기록합니다.']
    ];
    office_require(isset($roles[$job['audience']]));
    [$title,$impact,$follow,$purpose]=$roles[$job['audience']];
    $headings=match($target){
        1=>[$title],2=>[$title,$follow],5=>[$title,'발표된 사실',$impact,$follow,'사건과 판단의 한계']
    };
    $parts=array_fill(0,$target,[]);
    $extra=[];
    if($warningCopy){
        $parts[0][]=['검증 보류 · 미승인','검토 전용','오류가 남아 있습니다. 승인·제출·의사결정에 사용하지 마세요.','warn'];
        foreach($blocks as $id=>$reasons)$parts[0][]=['검증 보류 · 미승인',$id.' 확인',implode(' / ',$reasons),'warn'];
    }
    $parts[0][]=['조사 개요','주제',$job['topic'],'body'];
    $parts[0][]=['조사 개요','범위',$job['region'].' / '.$job['field'].' · 사건 '.count($job['events']).'건 · 자료 '.count($sources).'건 · 검토 '.count($warnings).'건','body'];
    $parts[0][]=['조사 개요','검토 기준',$purpose,'body'];
    $labels=['사실'=>'확인된 사실','판단'=>$impact,'변경점'=>isset($job['previous'])?'주요 변경점':'발표 시점별 변경점','확인사항'=>$follow];
    $claims=$job['claims'];
    $order=match($job['audience']){
        '실무자'=>['사실','확인사항','변경점','판단'],
        '부서장'=>['판단','사실','변경점','확인사항'],
        '경영진'=>['판단','사실','확인사항','변경점']
    };
    $sort=fn($c)=>[brief_rank($job,$c),array_search($c['type'],$order,true)];
    usort($claims,fn($a,$b)=>$sort($a)<=>$sort($b));
    $refs=[];
    foreach($claims as $c){
        $rank=brief_rank($job,$c);$type=$c['type'];
        office_require(isset($labels[$type])&&$rank>=0&&$rank<=4);
        $position=match($target){
            1=>0,2=>$type==='확인사항'?1:0,
            5=>match($type){'사실'=>1,'판단'=>2,'확인사항'=>3,'변경점'=>4}
        };
        $label=$c['id'].' P'.$rank.' '.$type;
        $group=$labels[$type];
        if(isset($blocks[$c['id']]))$group='검증 보류 · '.$c['id'].' · 원문 확인 필요';
        if(preg_match('/^(?:이는|이러한|이에 따라|다만|해당|이 같은)\s/u',$c['text'])){
            $prior=($job['claims'][(int)substr($c['id'],1)-2]??null);
            if($prior&&array_intersect($prior['refs'],$c['refs']))$group.=' · '.$prior['id'].' 관련';
        }
        $suffix='  '.briefing_refs($c['refs'],$sources);
        if(($short=brief_digest($job,$c))!==null){
            $parts[$position][]=[$group,'요약-'.$label,$short.$suffix,'claim'];
            $extra[]=['축약 전 문장 전문',$label,$c['text'].$suffix,'claim'];
        }else $parts[$position][]=[$group,$label,$c['text'].$suffix,'claim'];
        $refs=array_merge($refs,$c['refs']);
    }
    $last=$target-1;
    foreach($job['markers']??[] as $k){
        $parts[$last][]=['원문 핵심 단서 · 대상과 조건 대조',$k['id'].' P1',$k['text'].'  '.briefing_refs($k['refs'],$sources),'claim'];
    }
    $parts[$last][]=['검토 범위','한계','발표만으로 향후 가격이나 개별 납기 이행을 확정할 수 없습니다. 검증 기록과 출처는 부록을 확인하세요.','warn'];
    foreach($job['events'] as $event){
        $row=['사건별 근거',$event['id'],$event['date'].' · '.$event['title'].' / '.$event['status'].'  '.briefing_refs($event['refs'],$sources),'body'];
        if(!array_intersect($event['refs'],$refs))$parts[$last][]=['추가 조사 필요',$event['id'].' 미인용',$event['title'].'  '.briefing_refs($event['refs'],$sources),'warn'];
        $extra[]=$row;
    }
    foreach(brief_review($job) as $key=>$line)$extra[]=['AI 원문 재검증 이력',$key,$line,'body'];
    foreach($warnings as $w)$extra[]=['주의와 검토 기록',$w['id'],brief_notice($job,$w),'warn'];
    if(!empty($job['reason']))$extra[]=['판본 기록',$approved?'승인 사유':'수정 사유',$job['reason'],'body'];
    foreach($sources as $s){
        $extra[]=['자료와 원문 주소','['.$s['id'].']',brief_origin($s),'source'];
        if($s['kind']==='web'){
            office_require(preg_match('~^https://~',$s['url'])===1,'원문 주소를 확인하세요.');
            $extra[]=['자료와 원문 주소','URL-'.$s['id'],$s['url'],'link'];
        }
    }
    $pages=[];
    foreach([...$parts,$extra] as $n=>$rows){
        if(!$rows)continue;
        $append=$n===$target;
        $heading=$append?'부록 · 검증과 원문 근거':$headings[$n];
        $sheet=new BriefingSheet($heading,$append);
        $pages[]=$sheet;
        foreach($rows as $line){
            if($sheet->add($line))continue;
            office_require(count($sheet->rows)>0,'단일 항목 분량 초과 · 원문을 나누어 주세요.');
            $sheet=new BriefingSheet($heading.' (계속)',$append);
            $pages[]=$sheet;
            office_require($sheet->add($line),'항목을 보존할 수 없어 출력을 중단했습니다.');
        }
    }
    $seq=1040000000;$body='';
    $mode=$job['mode']==='api'?'실시간 조사 · AI 작성':'공개 사례 · 예시';
    if(($job['reviewMode']??'')==='case')$mode='기존 공개 사례 · 원문 재조회';
    if(!empty($job['review']['changes']))$mode.=' · AI 보완';
    if(!empty($job['parent']))$mode.=' 후 편집';
    $version=$warningCopy?'검증 보류 · 미승인 '.$job['version']:($approved?'승인본 ':'검토본 ').$job['version'];
    $scope=$mode.' / '.$job['from'].' ~ '.$job['to'];
    $signature='조사 기록  '.$job['created'].'  ·  '.$version.'  ·  판본  '.substr($job['revision'],0,12);
    foreach($pages as $idx=>$sheet){
        $identity='연료실    /    시장정보 조사실      ·      '.$job['audience'].'용      ·      '.$version.'       '.sprintf('%02d / %02d',$idx+1,count($pages));
        $firstIdentity??=$identity;
        $body.=$sheet->render($seq,$identity,$idx===0,$scope,$signature);
    }
    $bytes=office_hwpx('briefing.hwpx',['IDENTITY'=>$firstIdentity,'META_TITLE'=>$job['topic'].' · '.$version],
        ['<!--BODY-->'=>$body],$job['topic']."\n".$scope."\n".$version);
    $audit=brief_verify($bytes,$job);
    office_require($audit['pages']===count($pages),'쪽 구성 대조 실패');
    $audit['warningCopy']=$warningCopy;
    $audit['target']=$target;
    $audit['expanded']=max(0,$audit['body']-$target);
    return $bytes;
}

