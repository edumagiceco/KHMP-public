<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once __DIR__.'/../lib/office.php';

function office_test(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

function office_invalid(callable $action): void
{
    try {
        $action();
    } catch (InvalidArgumentException $error) {
        office_test(preg_match('/[가-힣]/u', $error->getMessage()) === 1, 'Korean error required');
        return;
    }
    throw new RuntimeException('Invalid document was accepted.');
}

function office_check_hwpx(string $raw, array $terms): void
{
    office_archive($raw, static function (ZipArchive $zip) use ($terms) {
        office_test($zip->getNameIndex(0) === 'mimetype' && $zip->statIndex(0)['comp_method'] === ZipArchive::CM_STORE,
            'HWPX mimetype must be first and uncompressed.');
        $section = office_xml($zip, 'Contents/section0.xml');
        $meta = office_xml($zip, 'Contents/content.hpf');
        $text = $section->textContent;
        office_test(!str_contains($text, '{{') && !str_contains($meta->textContent, '{{'), 'Template marker leaked');
        $ids = [];
        foreach ($section->getElementsByTagName('p') as $p) {
            $id = $p->getAttribute('id');
            office_test(!isset($ids[$id]), 'Duplicate HWPX paragraph ID');
            $ids[$id] = true;
        }
        foreach ($terms as $term) {
            office_test(str_contains($text, $term), 'Missing HWPX text '.$term);
        }
    });
}

$samples = new ZipArchive();
office_test($samples->open(__DIR__.'/../assets/samples/samples.zip', ZipArchive::RDONLY) === true, 'Missing samples');
foreach (['A'=>20,'B2'=>32,'C'=>25,'D'=>25] as $name=>$count) {
    office_test(office_read_xlsx($samples->getFromName($name.'.xlsx')) === [
        'row'=>[$name[0],'2026Q3',(string)$count,'18'], 'mode'=>'Excel'
    ], 'Quarterly data mismatch');
}
office_test(office_read_xlsx($samples->getFromName('market.xlsx'))['market'] === [31.2,28.5,33.1], 'Index mismatch');
office_test(office_read_xlsx($samples->getFromName('purchase.xlsx'))['purchase'] === [
    'PLAN'=>['100','2026-12-18'],'SHEET'=>['110','2026-12-18'],'NOTICE'=>['100','2026-12-20']
], 'Purchase mismatch');
$source = $samples->getFromName('C.xlsx');
$samples->close();
$sheet = 'xl/worksheets/sheet1.xml';
$multiple = office_archive($source, static function (ZipArchive $zip) use ($sheet) {
    $book = office_part($zip, 'xl/workbook.xml');
    $relationships = office_part($zip, 'xl/_rels/workbook.xml.rels');
    $book = str_replace(['activeTab="0"','</sheets>'], [
        'activeTab="1"','<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        .'name="다른 시트" sheetId="2" r:id="rId24"/></sheets>'
    ],$book);
    $relationships = str_replace('</Relationships>', '<Relationship Id="rId24" Target="worksheets/sheet2.xml" '
        .'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"/></Relationships>',
        $relationships);
    office_add($zip, 'xl/workbook.xml', $book);
    office_add($zip, 'xl/_rels/workbook.xml.rels', $relationships);
    $xml = office_part($zip, $sheet);
    office_add($zip,'xl/worksheets/sheet2.xml',str_replace('<v>25</v>', '<v>43</v>', $xml));
    $xml = str_replace('t="inlineStr"><is><t>2026Q3</t></is>', 't="s"><v>0</v>', $xml);
    office_add($zip,$sheet,$xml);
    office_add($zip,'xl/sharedStrings.xml','<sst><si><r><t>2026</t></r><r><t>Q3</t></r></si></sst>');
}, true);
office_test(office_read_xlsx($multiple)['row'] === ['C','2026Q3','25','18'], 'Read active tab or missed shared strings');
foreach (['vba','macro','extra','formula','malformed','big'] as $bad) {
    $edited = office_archive($source, static function (ZipArchive $zip) use ($bad,$sheet) {
        $xml = office_part($zip,$sheet);
        match ($bad) {
            'vba' => office_add($zip, 'xl/vbaProject.bin', 'not a workbook'),
            'macro' => office_add($zip,'[Content_Types].xml','<Types><Override ContentType="macroEnabled"/></Types>'),
            'extra' => office_add($zip,$sheet,str_replace('</sheetData>',
                '<row r="600" hidden="1"><c r="C600"><v>43</v></c></row></sheetData>', $xml)),
            'formula' => office_add($zip,$sheet,str_replace('<v>25</v>', '<f>SUM(24,1)</f><v>25</v>', $xml)),
            'malformed' => office_add($zip, $sheet, '<not-a-sheet'),
            'big' => office_add($zip, 'xl/large.xml', str_repeat('a',8_000_001)),
        };
    }, true);
    office_invalid(static fn()=>office_read_xlsx($edited));
}
office_invalid(static fn()=>office_read_xlsx($source.str_repeat('x',3_000_000)));
office_invalid(static fn()=>office_read_xlsx('bad document'));
echo "PASS · 엑셀 6종, 첫 시트, 서식 문자열, 매크로·초과 행·수식·용량 거절\n";

$quarter = office_export(['kind'=>'quarter','rows'=>[
    ['부서','분기','건수','일수'], ['A','2026Q3',20,18], ['B','2026Q3',32,18], ['C','2026Q3',25,18], ['D','2026Q3',25,18],
]]);
office_archive($quarter,static function (ZipArchive $zip) use ($sheet) {
    $xml = office_part($zip, $sheet);
    office_test(str_contains($xml, '<f>SUM(C2:C5)</f><v>102</v>'), 'Excel total missing');
});
$events = office_export(['rows'=>[['구분','세부'],['예시','=1+1']]]);
office_archive($events,static function (ZipArchive $zip) use ($sheet) {
    $doc = office_xml($zip,$sheet);
    office_test($doc->getElementsByTagName('f')->length === 0 && str_contains($doc->textContent,'=1+1'),'Untrusted formula');
});
$hwpx = office_export(['kind'=>'hwpx','title'=>'면담지','rows'=>['가상 & 업체', "한글 <질문>\nFollow-up?"]]);
office_check_hwpx($hwpx,['면담지','가상 & 업체','한글 <질문>','Follow-up?']);
$bundle = office_export(['kind'=>'bundle','docs'=>[['100개'],['100개'],['100개'],['100개']],
    'rows'=>[['문서','수량','마감일','시장 판본'],['구매계획','100','2026-12-18','M01']]]);
office_archive($bundle,static function (ZipArchive $zip) {
    office_test($zip->numFiles===5, 'Bundle count');
    foreach (['구매계약 추진안', '입찰안내서', '신구조문대비표', '결재 요약본'] as $title) {
        office_check_hwpx($zip->getFromName($title.'.hwpx'), [$title, '100개']);
    }
    office_test(str_starts_with($zip->getFromName('조건대조표.xlsx'),'PK'),'Missing comparison');
});
echo "PASS · 검토표, 수식 및 합계 102건, 면담지, 구매 문서 4종과 조건대조표\n";

$run = [
    'id'=>'test-01','model'=>'준비 문안','state'=>'ready','calls'=>0,'seconds'=>0.1,'mode'=>'examples',
    'docs'=>[
        ['title'=>'5월호','date'=>'2026-05-15','pages'=>2,'evidence'=>[
            ['id'=>'X4','kind'=>'table','number'=>31,'term'=>'long','page'=>2,'value'=>'31.20','text'=>'Table 31']]],
        ['title'=>'12월호','date'=>'2026-12-08','pages'=>2,'evidence'=>[
            ['id'=>'Y1','kind'=>'text','page'=>1,'text'=>'Correction Notice.'],
            ['id'=>'Y5','kind'=>'table','number'=>33,'term'=>'long','page'=>2,'value'=>'33.10','text'=>'Table 33']]]
    ],
    'report'=>[
        'comparison'=>['before'=>'31.20','after'=>'33.10','delta'=>'+1.90','refs'=>['X4','Y5']],
        'sections'=>[['title'=>'핵심 판단','text'=>'공급 우려가 완화되었다.','refs'=>['Y1']]],
        'revision'=>'abc-1234','reason'=>'정정 공지 확인'
    ]
];
$terms = ['33.10 − 31.20 = +1.90', '표 31', '표 33', '공급 우려가 완화되었다.', '[Y1]  1쪽', 'Correction Notice.', '정정 공지 확인'];
$example = report_hwpx($run);
office_check_hwpx($example, [...$terms,'예시 문안 · 검토본','0회 호출']);
$run['state'] = 'approved';
$run['report']['version']='M02';
$run['mode']='api';
$run['model']='synthetic-test';
$run['calls']=2;
$approved = report_hwpx($run);
office_check_hwpx($approved,[...$terms,'승인본 M02','2회 호출','synthetic-test']);
$run['report']['sections'][0]['refs']=['missing'];
office_invalid(static fn()=>report_hwpx($run));
echo "PASS · 시장보고서 검토본·승인본, 출처와 수치 대조, 미확인 근거 거절\n";
