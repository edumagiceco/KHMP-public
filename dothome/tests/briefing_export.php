<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once __DIR__.'/../lib/briefing_export.php';

function briefing_expect(bool $condition, string $what): void
{
    if (!$condition) {
        throw new RuntimeException('한글 검증 실패 · '.$what);
    }
}

function briefing_sample(): array
{
    $sources = [
        ['id'=>'S01','org'=>'가상 공시원','title'=>'정기 점검 안내','date'=>'2026-12-01','kind'=>'web',
            'url'=>'https://example.org/notice?year=2026&id=15','text'=>'공급사의 정기 점검 공지'],
        ['id'=>'S02','org'=>'가상 연구소','title'=>'출하 계획 정정','date'=>'2026-12-08','kind'=>'web',
            'url'=>'https://example.org/correction','text'=>'공급사의 출하 계획 정정'],
        ['id'=>'U01','org'=>'UxC','title'=>'교육용 합성 시장정보지','date'=>'2026-12-02','kind'=>'uxc','page'=>12,
            'url'=>'','text'=>'DO NOT EXPORT THIS RAW PDF PASSAGE & ITS CONTENTS'],
    ];
    $claims = [
        ['id'=>'C01','type'=>'사실','text'=>'공급사는 정기 점검 기간을 발표했다.','refs'=>['S01']],
        ['id'=>'C02','type'=>'사실','text'=>'후속 발표에서는 출하 일정을 정정했다.','refs'=>['S02']],
        ['id'=>'C03','type'=>'판단','text'=>'정정 공지로 단기 출하 지연 우려가 줄었으나 공급 가능 물량은 추가 확인이 필요하다.',
            'refs'=>['S01','S02']],
        ['id'=>'C04','type'=>'확인사항','text'=>'정기 점검 종료일과 실제 출하일을 계약별로 대조한다.','refs'=>['S02','U01']],
        ['id'=>'C05','type'=>'변경점','text'=>'최신 공지를 반영해 확인 대상을 출하일로 좁혔다.','refs'=>['S02']],
    ];
    return [
        'id'=>'demo-briefing','topic'=>'글로벌 원자력 연료시장 주요 동향','from'=>'2026-11-30','to'=>'2026-12-13',
        'region'=>'전 세계','field'=>'수급','audience'=>'부서장','pages'=>2,'mode'=>'examples','state'=>'approved',
        'created'=>'2026-12-13 09:12:14','version'=>'R-1234','reason'=>'공급사 & 대리점 확인','revision'=>'a32be122a5a48cd9',
        'claims'=>$claims,'sources'=>$sources,'excluded'=>1,'summary'=>$claims[2]['text'],
        'events'=>[['id'=>'E01','date'=>'2026-12-08','title'=>'출하 일정 정정','refs'=>['S02'],'status'=>'변경']],
        'checks'=>[['id'=>'T01','state'=>'pass','label'=>'근거 연결','detail'=>'모든 근거를 확인했다.'],
            ['id'=>'T02','state'=>'warn','label'=>'시점','detail'=>'정정 공지의 실제 효력일을 별도로 확인한다.']],
        'diff'=>[['before'=>'연장 예정','after'=>'정상 출하 확인']],
    ];
}

function briefing_check(array $job): string
{
    $file = briefing_hwpx($job);
    office_archive($file, static function (ZipArchive $zip) use ($job) {
        briefing_expect($zip->getNameIndex(0) === 'mimetype' && $zip->statIndex(0)['comp_method'] === ZipArchive::CM_STORE,
            'mimetype');
        for ($idx=0; $idx<$zip->numFiles; $idx++) {
            briefing_expect(!str_contains($zip->getFromIndex($idx),'DO NOT EXPORT'), '원문 포함');
        }
        $section = office_xml($zip, 'Contents/section0.xml');
        $header = office_xml($zip, 'Contents/header.xml');
        $types = [];
        foreach (['charPr','paraPr'] as $type) {
            foreach ($header->getElementsByTagName($type) as $tag) {
                $types[$type][$tag->getAttribute('id')] = true;
            }
        }
        $seen = [];
        $pages = 1;
        foreach ($section->getElementsByTagName('p') as $para) {
            $id = $para->getAttribute('id');
            briefing_expect(!isset($seen[$id]), '문단 번호 중복');
            $seen[$id] = true;
            $pages += (int)$para->getAttribute('pageBreak');
            briefing_expect(isset($types['paraPr'][$para->getAttribute('paraPrIDRef')]), '문단 서식');
        }
        foreach ($section->getElementsByTagName('run') as $run) {
            briefing_expect(isset($types['charPr'][$run->getAttribute('charPrIDRef')]), '글자 서식');
        }
        briefing_expect($pages === $job['pages'], '명시한 쪽 나눔 수');
        $text = $section->textContent;
        foreach ([$job['audience'].'용', $job['state'] === 'approved' ? '승인본 R-1234' : '검토본',
            $job['mode'] === 'examples' ? '공개 사례 · 예시 문안' : '실시간 웹 조사 · AI 작성',
            '불확실성', '[S01]', '[S02]', '[U01]', 'UxC 12쪽', '2026-12-08', '주의 1건',
            '2026-11-30', '2026-12-13'] as $term) {
            briefing_expect(str_contains($text, $term), '항목 누락 '.$term);
        }
        if (count($job['claims']) === 5) {
            foreach ($job['claims'] as $claim) {
                briefing_expect(str_contains($text, $claim['text']), '문장 누락 '.$claim['id']);
            }
            briefing_expect(str_contains($text, $job['reason']), '검토 사유');
            if ($job['pages'] > 1) {
                briefing_expect(str_contains($text, $job['sources'][0]['url']), '공개 주소');
            }
        } else {
            briefing_expect(str_contains($text, '일부 항목을 줄였습니다.'), '축약 표시');
        }
    });
    return $file;
}

$base = briefing_sample();
foreach (['경영진','부서장','실무자'] as $role) {
    foreach ([1,2,5] as $pages) {
        $job = array_replace($base,['audience'=>$role,'pages'=>$pages]);
        if ($role === '실무자') {
            $job['mode'] = 'api';
            $job['state'] = 'ready';
        }
        briefing_check($job);
    }
}
echo "PASS · 대상 3종 × 분량 3종, 공개·구독 자료 구분, 승인·검토본과 경고 표시\n";

$dense = $base;
for ($i=3;$i<=8;$i++) {
    $other = $base['sources'][0];
    $other['id'] = sprintf('S%02d',$i);
    $other['title'] = str_repeat('앰퍼샌드와 꺾쇠 & 대조 <예시> ',6);
    $dense['sources'][] = $other;
}
for ($i=2;$i<=3;$i++) {
    $other = $base['sources'][2];
    $other['id'] = sprintf('U%02d',$i);
    $other['page'] = $i;
    $dense['sources'][] = $other;
}
$dense['claims'] = [];
for ($i=0;$i<12;$i++) {
    $claim = $base['claims'][$i%5];
    $claim['id'] = sprintf('C%02d',$i+1);
    $claim['text'] = mb_substr(str_repeat($claim['text'].' ',16),0,300);
    $dense['claims'][] = $claim;
}
foreach ([1,2,5] as $pages) {
    $dense['pages'] = $pages;
    briefing_check($dense);
}
echo "PASS · 출처 11건, 300자 문장 12개 시험과 축약 고지\n";
foreach (['state','refs','fail','excerpt'] as $invalid) {
    $bad = $base;
    switch ($invalid) {
        case 'state': $bad['state']='held';break;
        case 'refs': $bad['claims'][0]['refs']=['S99'];break;
        case 'fail': $bad['checks'][0]['state']='fail';break;
        case 'excerpt': $bad['claims'][0]['text']=$bad['sources'][2]['text'];break;
    }
    try {
        briefing_hwpx($bad);
        throw new RuntimeException('잘못된 보고서가 출력됨 · '.$invalid);
    } catch (InvalidArgumentException $e) {
        briefing_expect($e->getMessage() !== '', '오류 문구');
    }
}
echo "PASS · 작성 보류, 잘못된 출처, 검증 실패, 원문 복사 차단\n";
