<?php
declare(strict_types=1);

const MARKET_DOMAINS=[
 'iaea.org'=>'IAEA','oecd-nea.org'=>'OECD NEA','eia.gov'=>'미국 EIA','energy.gov'=>'미국 에너지부',
 'euratom-supply.ec.europa.eu'=>'Euratom Supply Agency','knfc.co.kr'=>'한전원자력연료',
 'cameco.com'=>'Cameco','kazatomprom.kz'=>'Kazatomprom','urenco.com'=>'Urenco',
 'orano.group'=>'Orano','edf.fr'=>'EDF','world-nuclear-news.org'=>'World Nuclear News',
 'world-nuclear.org'=>'World Nuclear Association','encoreuranium.com'=>'enCore Energy',
 'centrusenergy.com'=>'Centrus Energy','khnp.co.kr'=>'한국수력원자력',
 'nrc.gov'=>'미국 NRC','reuters.com'=>'Reuters','nucnet.org'=>'NucNet','fortum.com'=>'Fortum'
];

function research_examples(): array {
    $rows=[
        ['한전원자력연료','2026-11-30','바라카 원전 연료 추가 공급 확정','한전원자력연료가 UAE 바라카 원전에 6개 주기 분량의 연료를 추가 공급하기로 했다.',
        'https://www.knfc.co.kr/board/view?boardStyle=&categoryId=&continent=&country=&linkId=55243&menuId=MENU00473&no1=37&pageNum=1&rowCnt=10&schText=&schType=0','바라카 연료 공급','확정','2026-11-30'],
        ['World Nuclear News','2026-12-01','한국의 바라카 연료 공급 후속 보도','한전원자력연료가 발표한 바라카 원전 추가 6개 주기 공급 사실을 해외 매체가 보도했다.',
        'https://www.world-nuclear-news.org/articles/korea-to-supply-more-nuclear-fuel-for-barakah','바라카 연료 공급','확정','2026-11-30'],
        ['enCore Energy','2026-12-03','미국 Upper Spring Creek 초기 작업 개시','enCore는 12월 1일 초기 작업을 시작했다고 발표했다. 제한된 규모로 시작했으며 전면 가동 실적은 확인되지 않았다.',
        'https://encoreuranium.com/news/encore-energy-commences-initial-uranium-extraction-operations-at-upper-spring-creek/','Upper Spring Creek 가동','초기 착수','2026-12-01'],
        ['EDF','2026-12-08','프랑스 EPR2 후속 사업 준비','프랑스는 원자로 8기 추가 건설 준비를 추진한다. 최종 투자결정 목표는 2030년으로 아직 확정 단계가 아니다.',
        'https://www.edf.fr/en/the-edf-group/dedicated-sections/journalists/all-press-releases/edf-welcomes-the-outcomes-of-the-sixth-nuclear-policy-council','프랑스 원전 후속 사업','계획','2026-12-08']
    ];
    return array_map(static function($r){
        [$org,$date,$title,$text,$url,$key,$status,$eventDate]=$r;
        return compact('org','date','title','text','url','key','status','eventDate')+['kind'=>'web'];
    },$rows);
}

function research_url(string $url): ?array {
    $url=trim(html_entity_decode($url,ENT_QUOTES|ENT_HTML5,'UTF-8'));
    $u=parse_url($url);
    if (!$u || ($u['scheme']??'')!=='https' || isset($u['user']) || isset($u['pass']) || isset($u['port']) ||
        strlen($url)>1600 || preg_match('~[\x00-\x20<>"]~',$url) || strlen($u['path']??'')<2) return null;
    $host=strtolower($u['host']??'');
    foreach (MARKET_DOMAINS as $domain=>$org) {
        if ($host===$domain || str_ends_with($host,'.'.$domain)) {
            $url=preg_replace('~[?&]utm_[^&#]+~i','',$url);
            return [$url,$org];
        }
    }
    return null;
}

function research_date(string $s): bool {
    return (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/D',$s) && checkdate((int)substr($s,5,2),(int)substr($s,8,2),(int)substr($s,0,4));
}

function research_pdf(array $u,string $to): array {
    $title=trim($u['title']??'');
    require_demo(($u['consent']??false)===true && mb_strlen($title)>=1 && mb_strlen($title)<=100 &&
        research_date($u['date']??'') && $u['date']<=$to && preg_match('/^[a-f0-9]{64}$/D',$u['hash']??''),
        '선택한 PDF의 제목·발행일·전송 동의를 확인하세요.');
    require_demo(is_array($u['pages']??null) && count($u['pages'])>=1 && count($u['pages'])<=5,'한 쪽에서 다섯 쪽까지 선택하세요.');
    $rows=[];$seen=[];
    foreach ($u['pages'] as $p) {
        $page=$p['page']??0;$text=trim($p['text']??'');
        require_demo(is_int($page) && $page>=1 && $page<=500 && !isset($seen[$page]) && mb_strlen($text)>=15 && mb_strlen($text)<=800,
                'PDF 쪽 번호와 발췌 분량을 확인하세요.');
        $seen[$page]=true;
        $rows[]=['id'=>sprintf('U%02d',count($rows)+1),'title'=>$title,'date'=>$u['date'],'kind'=>'uxc',
                'org'=>'UxC · 사용자 발췌','url'=>'','hash'=>$u['hash'],'page'=>$page,'text'=>$text,
                'key'=>'PDF '.$page.'쪽','status'=>'담당자 대조','eventDate'=>''];
    }
    return $rows;
}

function research_transport(string $route,array $payload,?string $receipt=null,?string $selected=null): array {
    $c=cfg();
    if($selected!==null)$c['model']=run_model($selected);
    require_demo($c['mode']==='api' && $route==='chat/completions','실시간 조사가 꺼져 있습니다.');
    $payload=prepare_model_payload($payload,$c['model']);
    $ch=curl_init('https://api.openai.com/v1/'.$route);
    curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>encode_data($payload),
        CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CONNECTTIMEOUT=>11,CURLOPT_IPRESOLVE=>CURL_IPRESOLVE_V4,
        CURLOPT_TIMEOUT=>24,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,
        CURLOPT_HTTPHEADER=>['Content-Type: application/json','Authorization: Bearer '.trim($c['openai_key'])]]);
    $raw=ai4pm_dispatch($ch);
    $code=curl_getinfo($ch,CURLINFO_RESPONSE_CODE);
    $errno=curl_errno($ch);
    if ($code!==200 || !is_string($raw)) {
        $detail=match($code){
          401,403,404=>'모델 또는 API 프로젝트의 접근 권한을 확인하세요.',
          429=>'API 한도 또는 요청 빈도를 확인하세요.',
          400=>'모델의 구조화 출력 지원 여부를 확인하세요.',
          0=>'API 응답 시간이 지났거나 연결되지 않았습니다. 연결 코드 '.$errno,
          default=>'서비스가 요청을 처리하지 못했습니다.'};
        throw new DemoProblem('OpenAI 요청 보류 ('.$code.'). '.$detail,502);
    }
    require_demo(strlen($raw)<1500000 && is_array($obj=json_decode($raw,true,48)),'API 응답을 읽지 못했습니다.');
    if($receipt)cost_finish($receipt,$obj);
    return validated_model_response($obj,$c['model']);
}
