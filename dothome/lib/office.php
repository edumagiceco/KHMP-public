<?php
declare(strict_types=1);

/**
 * Shared-hosting Office files. Only our own templates are modified. Uploaded
 * workbooks are read in-place without extracting any archive path to disk.
 */
const OFFICE_ASSETS = __DIR__ . '/../assets/office/';

function office_require(bool $ok, string $message = '예제 파일의 열 이름과 입력값을 확인하세요.'): void
{
    if (!$ok) {
        throw new InvalidArgumentException($message);
    }
}

/** ZipArchive requires a file path. Always remove the private temporary copy. */
function office_archive(string $bytes, callable $operation, bool $write = false): mixed
{
    $path = tempnam(sys_get_temp_dir(), 'khmp-');
    office_require($path !== false, '문서 임시 공간을 사용할 수 없습니다.');
    $zip = new ZipArchive();
    $opened = false;
    try {
        office_require(file_put_contents($path, $bytes) === strlen($bytes), '파일을 임시로 저장할 수 없습니다.');
        $flags = $write ? ($bytes === '' ? ZipArchive::CREATE | ZipArchive::OVERWRITE : 0) : ZipArchive::RDONLY;
        $opened = $zip->open($path, $flags) === true;
        office_require($opened, '압축 문서를 열 수 없습니다. 원본 파일을 확인하세요.');
        $result = $operation($zip);
        $closed = $zip->close();
        $opened = false;
        office_require($closed, '문서를 마무리할 수 없습니다.');
        if (!$write) {
            return $result;
        }
        $output = file_get_contents($path);
        office_require(is_string($output) && $output !== '', '문서를 출력하지 못했습니다.');
        return $output;
    } finally {
        if ($opened) {
            $zip->close();
        }
        if (is_file($path)) {
            unlink($path);
        }
    }
}

function office_template(string $name, callable $build): string
{
    $bytes = file_get_contents(OFFICE_ASSETS . $name);
    office_require($bytes !== false && $bytes !== '', '배포본의 문서 양식을 확인하세요.');
    return office_archive($bytes, $build, true);
}

function office_add(ZipArchive $zip, string $name, string $bytes): void
{
    office_require($zip->addFromString($name, $bytes), '문서에 필요한 항목을 추가하지 못했습니다.');
}

function office_part(ZipArchive $zip, string $name): string
{
    $xml = $zip->getFromName($name, 1_000_001);
    office_require(is_string($xml) && strlen($xml) <= 1_000_000, '엑셀 구성 파일이 없거나 허용 크기를 넘었습니다.');
    return $xml;
}

function office_xml(ZipArchive $zip, string $name): DOMDocument
{
    $raw = office_part($zip, $name);
    office_require($raw !== '' && !str_contains($raw, "\0") && !preg_match('/<!DOCTYPE|<!ENTITY/i', $raw),
        '지원하지 않는 XML 문서입니다.');
    $doc = new DOMDocument();
    $old = libxml_use_internal_errors(true);
    try {
        office_require($doc->loadXML($raw, LIBXML_NONET | LIBXML_COMPACT) && $doc->doctype === null,
            '엑셀 문서 구조가 올바르지 않습니다.');
    } finally {
        libxml_clear_errors();
        libxml_use_internal_errors($old);
    }
    return $doc;
}

function office_text(DOMElement $node): string
{
    // Include formatted runs, but do not append East Asian phonetic annotations.
    $value = '';
    foreach ($node->getElementsByTagName('t') as $t) {
        if ($t->parentNode->localName !== 'rPh') {
            $value .= $t->textContent;
        }
    }
    return trim($value);
}

function office_first_sheet(ZipArchive $zip): DOMDocument
{
    $book = office_xml($zip, 'xl/workbook.xml');
    $sheet = $book->getElementsByTagName('sheet')->item(0);
    office_require($sheet !== null, '첫 시트를 찾을 수 없습니다.');
    $rid = $sheet->getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    office_require($rid !== '');
    $rels = office_xml($zip, 'xl/_rels/workbook.xml.rels');
    $path = null;
    foreach ($rels->getElementsByTagName('Relationship') as $rel) {
        if ($rel->getAttribute('Id') !== $rid) {
            continue;
        }
        $target = $rel->getAttribute('Target');
        office_require($path === null && str_ends_with($rel->getAttribute('Type'), '/worksheet')
            && strtolower($rel->getAttribute('TargetMode')) !== 'external'
            && preg_match('~^(?:/xl/)?worksheets/[a-zA-Z0-9_-]+\.xml$~D', $target) === 1,
            '첫 시트가 일반 엑셀 시트인지 확인하세요.');
        $path = str_starts_with($target, '/') ? substr($target, 1) : 'xl/' . $target;
    }
    office_require($path !== null, '첫 시트를 읽을 수 없습니다.');
    return office_xml($zip, $path);
}

function office_cell(DOMElement $cell, array $shared): string
{
    office_require(!$cell->getElementsByTagName('f')->length, '수식 대신 계산된 값을 붙여넣어 제출하세요.');
    $type = $cell->getAttribute('t');
    if ($type === 'inlineStr') {
        return office_text($cell);
    }
    $value = trim($cell->getElementsByTagName('v')->item(0)?->textContent ?? '');
    if ($type === 's') {
        office_require(preg_match('/^\d{1,5}$/D', $value) === 1 && isset($shared[(int)$value]));
        return $shared[(int)$value];
    }
    if ($type === 'str' || $type === 'd' || $value === '') {
        return $value;
    }
    office_require(in_array($type, ['', 'n'], true) && is_numeric($value) && is_finite((float)$value),
        '값이 없거나 오류가 있는 셀을 확인하세요.');
    return (string)(float)$value;
}

function office_read_xlsx(string $raw,array $custom=[]): array
{
    office_require(str_starts_with($raw, "PK\x03\x04") && strlen($raw) <= 3_000_000,
        '3MB 이하의 XLSX 파일을 선택하세요.');
    return office_archive($raw, static function (ZipArchive $zip) use ($custom): array {
        office_require($zip->numFiles <= 150, '구성 파일이 너무 많습니다.');
        $size = 0;
        $names = [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $entry = $zip->statIndex($i);
            office_require($entry !== false);
            $name = strtolower($entry['name']);
            $size += $entry['size'];
            office_require($size <= 8_000_000 && !isset($names[$name]), '압축 해제 용량을 넘었거나 항목이 중복됩니다.');
            office_require(!preg_match('~vba|macrosheets/|activex/|\.bin$~', $name),
                '매크로가 없는 XLSX 파일을 사용하세요.');
            $names[$name] = true;
        }
        $types = office_xml($zip, '[Content_Types].xml');
        foreach ($types->getElementsByTagName('*') as $type) {
            office_require(!preg_match('/macro|vba|activex/i', $type->getAttribute('ContentType')),
                '매크로가 없는 XLSX 파일을 사용하세요.');
        }
        $shared = [];
        if (isset($names['xl/sharedstrings.xml'])) {
            foreach (office_xml($zip, 'xl/sharedStrings.xml')->getElementsByTagName('si') as $si) {
                office_require(count($shared) < 10000, '엑셀 문자열 수가 너무 많습니다.');
                $shared[] = office_text($si);
            }
        }

        // Never trust the active tab or dimension metadata. Count every non-empty
        // row, including hidden or distant rows beyond the advertised range.
        $sheet = office_first_sheet($zip);
        $rows = [];
        foreach ($sheet->getElementsByTagName('row') as $row) {
            $n = $row->getAttribute('r');
            office_require(preg_match('/^[1-9]\d{0,6}$/D', $n) === 1);
            foreach ($row->getElementsByTagName('c') as $cell) {
                $value = office_cell($cell, $shared);
                if ($value === '') {
                    continue;
                }
                $addr = $cell->getAttribute('r');
                office_require(preg_match('/^([A-E])' . $n . '$/D', $addr, $m) === 1
                    && !isset($rows[$n][$m[1]]) && strlen($value) <= 300,
                    '예제에 없는 열 또는 중복된 값을 확인하세요.');
                $rows[$n][$m[1]] = $value;
            }
            office_require(count($rows) <= 27, '데이터는 26행까지 허용합니다.');
        }
        $aliases=['부서'=>'UNIT','부서코드'=>'UNIT','분기'=>'PERIOD','기간'=>'PERIOD','건수'=>'COUNT','유효건수'=>'COUNT','일수'=>'DAYS','문서'=>'DOCUMENT','수량'=>'VOLUME','제출기한'=>'DEADLINE','통화'=>'CURRENCY','인도일'=>'DELIVERY'];
        if($custom){
            $fields=array_keys($custom);
            office_require(in_array($fields,[['UNIT','PERIOD','COUNT','DAYS'],['DOCUMENT','VOLUME','DEADLINE','CURRENCY','DELIVERY'],['MONTH','TABLE','TYPE','YEAR','INDEX']],true),'양식 구성을 확인하세요.');
            $aliases=[];
            foreach($custom as $field=>$label){
                office_require(is_string($label)&&trim($label)!==''&&mb_strlen($label)<=36&&!isset($aliases[trim($label)]),'열 이름을 중복 없이 입력하세요.');
                $aliases[trim($label)]=$field;
            }
            office_require(!array_diff(array_map('trim',$rows[1]??[]),array_keys($aliases)),'등록한 열 이름과 첫 행이 다릅니다. 양식을 다시 선택하세요.');
        }
        $header=array_map(static fn($v)=>$aliases[trim($v)]??strtoupper(trim($v)),$rows[1]??[]);
        unset($rows[1]);
        $market = ['MONTH', 'TABLE', 'TYPE', 'YEAR', 'INDEX'];
        $purchase = ['DOCUMENT', 'VOLUME', 'DEADLINE'];
        if (in_array('CURRENCY',$header,true)||in_array('DELIVERY',$header,true))array_push($purchase,'CURRENCY','DELIVERY');
        $fields = ['UNIT', 'PERIOD', 'COUNT', 'DAYS'];
        $keys = in_array('MONTH', $header, true) ? $market :
            (in_array('DOCUMENT', $header, true) ? $purchase : $fields);
        office_require(count($keys) === count($header) && !array_diff($keys, $header), '첫 시트의 열 이름을 확인하세요.');
        office_require(($keys===$purchase?count($rows)===3:count($rows)>=($keys===$fields?1:3)), '첫 시트의 입력 행 수를 확인하세요.');
        $cols = array_flip($header);
        $items = [];
        foreach ($rows as $row) {
            office_require(!array_diff_key($row, $header), '열 제목이 없는 값이 있습니다.');
            $values = array_map(static fn($key) => $row[$cols[$key]] ?? '', $keys);
            if ($keys === $fields) {
                office_require(preg_match('/^[A-Z]$/D',$values[0])===1&&!isset($items[$values[0]]),'부서 코드가 중복됐거나 형식이 잘못됐습니다.');
                $items[$values[0]]=$values;
                continue;
            }
            if ($keys === $purchase) {
                [$doc, $count, $date] = $values;
                $doc=['구매계획'=>'PLAN','조건표'=>'SHEET','안내서'=>'NOTICE'][$doc]??$doc;
                office_require(in_array($doc, ['PLAN','SHEET','NOTICE'], true) && !isset($items[$doc]));
                $items[$doc] = array_slice($values,1);
                continue;
            }
            [$month, $table, $term, $year, $index] = $values;
            office_require(preg_match('/^([1-9]|1[0-2])$/D',$month)&&preg_match('/^[1-9]\d{0,2}$/D',$table)
                &&in_array($term,['LONG','SPOT'],true)&&preg_match('/^20\d\d$/D',$year)&&($year===($target??$year))
                &&!isset($items[$term][$month])&&preg_match('/^\d+(?:\.\d{1,2})?$/D',$index)&&$index>0&&$index<=99999,
                '월·표 번호·유형·대상 연도·지수를 확인하세요. 같은 월과 유형은 한 번만 허용합니다.');
            $target=$year;
            $items[$term][(int)$month]=[(int)$table,(float)$index];
        }
        if($keys===$fields)return ['row'=>reset($items),'rows'=>array_values($items),'mode'=>'Excel'];
        if($keys===$purchase)return ['purchase'=>$items];
        $long=$items['LONG']??[];ksort($long);
        $base=array_key_first($long);$month=array_key_last($long);
        office_require(count($long)>=2&&count($items['SPOT']??[])===1&&isset($items['SPOT'][$month])
            &&$items['SPOT'][$month][0]!==$long[$month][0],'장기 지수 2개월 이상과 마지막 달의 현물 표 1개를 서로 다른 표 번호로 제출하세요.');
        return ['market'=>[$long[$base][1],$items['SPOT'][$month][1],$long[$month][1]],
            'info'=>compact('base','month')+['year'=>(int)$target,'first'=>$long[$base][0],'spot'=>$items['SPOT'][$month][0],
                'last'=>$long[$month][0],'values'=>array_map(fn($v)=>$v[1],$long)]];
    });
}

function office_escape(mixed $value): string
{
    office_require(is_string($value) || is_int($value) || is_float($value), '문서에는 문자와 숫자만 넣을 수 있습니다.');
    return htmlspecialchars((string)$value, ENT_XML1 | ENT_QUOTES | ENT_SUBSTITUTE | ENT_DISALLOWED, 'UTF-8');
}

function office_workbook(array $rows, bool $quarter = false): string
{
    office_require(array_is_list($rows) && $rows && count($rows) <= 2000, '엑셀 행 수가 허용 범위를 벗어났습니다.');
    $widths = [];
    $data = '';
    $sum = 0;
    foreach ($rows as $rowIndex => $row) {
        office_require(is_array($row) && array_is_list($row) && $row && count($row) <= 12);
        $n = $rowIndex + 1;
        $style = $n === 1 ? 1 : ($n % 2 === 0 ? 2 : 3);
        $cells = '';
        $lines = 1;
        foreach ($row as $i => $value) {
            $address = chr(65 + $i) . $n;
            $text = office_escape($value);
            office_require(mb_strlen((string)$value, 'UTF-8') <= 32767, '엑셀 셀의 글자 수 제한을 넘었습니다.');
            $width = mb_strwidth((string)$value, 'UTF-8');
            $widths[$i] = min(82, max($widths[$i] ?? 18, $width + 4));
            $lines = max($lines, (int)ceil($width / 78));
            if ($quarter && $n > 1 && $i === 2) {
                office_require(is_int($value) && $value >= 0 && $value <= 999999, '분기별 건수를 확인하세요.');
                $sum += $value;
            }
            // Strings always remain inline text, including cells starting with "=".
            $cells .= is_string($value)
                ? '<c r="'.$address.'" s="'.$style.'" t="inlineStr"><is><t xml:space="preserve">'.$text.'</t></is></c>'
                : '<c r="'.$address.'" s="'.$style.'" t="n"><v>'.$text.'</v></c>';
        }
        $data .= '<row r="'.$n.'" ht="'.min(400, 24 * $lines).'" customHeight="1">'.$cells.'</row>';
    }
    if ($quarter) {
        $n=count($rows)+1;
        $period=$rows[1][1]??'';
        office_require($n>=3&&$n<=28&&is_string($period)&&preg_match('/^20\d\dQ[1-4]$/D',$period)
            &&!array_diff(array_map('count',$rows),[4]),'분기와 열 수를 확인하세요.');
        foreach(array_slice($rows,1) as $v)office_require($v[1]===$period,'분기가 서로 다릅니다.');
        $data .= '<row r="'.$n.'" ht="24" customHeight="1">'
            . '<c r="A'.$n.'" s="1" t="inlineStr"><is><t>합계</t></is></c>'
            . '<c r="B'.$n.'" s="1" t="inlineStr"><is><t>'.$period.'</t></is></c>'
            . '<c r="C'.$n.'" s="1"><f>SUM(C2:C'.($n-1).')</f><v>'.$sum.'</v></c></row>';
    }
    $cols = '';
    foreach ($widths as $i => $width) {
        $n = $i + 1;
        $cols .= '<col min="'.$n.'" max="'.$n.'" width="'.$width.'" customWidth="1"/>';
    }
    $sheet = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        . '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" '
        . 'state="frozen"/></sheetView></sheetViews><cols>'.$cols.'</cols><sheetData>'.$data.'</sheetData></worksheet>';
    return office_template('table.xlsx', static function (ZipArchive $zip) use ($sheet) {
        office_add($zip, 'xl/worksheets/sheet1.xml', $sheet);
    });
}

/** HWPX style and paragraph numbers reference the fuel-demo HWPX header. */
function office_para(int &$seq, int $style, array $runs): string
{
    $xml = '<hp:p id="'.(++$seq).'" paraPrIDRef="'.$style.'" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">';
    foreach ($runs as [$char, $text]) {
        $xml .= '<hp:run charPrIDRef="'.$char.'"><hp:t>'.office_escape($text).'</hp:t></hp:run>';
    }
    return $xml.'</hp:p>';
}

/** Insert XML-escaped field values and generated paragraphs into trusted HWPX templates. */
function office_hwpx(string $template, array $fields, array $blocks, string $preview): string
{
    return office_template($template, static function (ZipArchive $zip) use ($fields, $blocks, $preview) {
        $replacements = $blocks;
        $fields['STAMP'] = gmdate('Y-m-d\TH:i:s\Z');
        foreach ($fields as $key => $value) {
            $replacements['{{'.$key.'}}'] = office_escape($value);
        }
        foreach (['Contents/content.hpf', 'Contents/section0.xml'] as $name) {
            office_add($zip, $name, strtr(office_part($zip, $name), $replacements));
        }
        office_add($zip, 'Preview/PrvText.txt', mb_substr($preview, 0, 1024, 'UTF-8'));
    });
}

function office_document(string $title, array $lines, bool|string $publicData=false): string
{
    office_require(trim($title) !== '' && strlen($title) <= 600 && $lines && count($lines) <= 500);
    $seq = 1010000000;
    $body = office_para($seq,58,[[mb_strwidth($title)>41?124:115,$title]]);
    $intro=true;
    $preview = $title;
    foreach ($lines as $text) {
        office_require(is_string($text) || is_int($text) || is_float($text));
        foreach (preg_split('/\R/u', (string)$text) as $line) {
            office_require($seq < 1010002000, '한글 문서에 너무 많은 줄이 있습니다.');
            if($intro){
                $body .= office_para($seq,65,[[125,$line]]);
                $intro=false;
            } elseif (preg_match('/^(기존 |검토 수량 |대상 \/ |시장 근거 )/u',$line)) {
                $body .= office_para($seq,59,[[116,$line]]);
            } elseif (preg_match('/^(검토 의견|부족 표시|일정 변경|기준일 경계|승인 요청)/u',$line)){
                $body .= office_para($seq,61,[[121,$line]]);
            } else {
                $body .= office_para($seq,60,[[118,$line]]);
            }
            $preview .= "\n".$line;
        }
    }
    $date = (new DateTimeImmutable('now', new DateTimeZone('Asia/Seoul')))->format('Y. n. j.');
    $body .= office_para($seq,63,[[120,($publicData==='quarter'?'공개 통계 · 교육용 판단   /   ':($publicData?'미국 EIA 공개 통계   /   검토용   /   ':'합성 자료   /   행정 검토용   /   ')).$date]]);
    return office_hwpx('briefing.hwpx', [
        'META_TITLE' => $title, 'IDENTITY' => '연료실    /    AI4PM    ·    업무 검토 자료    /    '.$date,
    ], ['<!--BODY-->' => $body], $preview);
}

function office_export(array $payload): string
{
    $rows = $payload['rows'] ?? null;
    $kind = $payload['kind'] ?? 'xlsx';
    office_require(is_array($rows) && array_is_list($rows) && in_array($kind, ['bundle','hwpx','quarter','xlsx'], true));
    if ($kind === 'hwpx') {
        office_require(is_string($payload['title'] ?? null));
        return office_document($payload['title'], $rows);
    }
    if ($kind !== 'bundle') {
        return office_workbook($rows, $kind === 'quarter');
    }
    $docs = $payload['docs'] ?? null;
    $titles = ['구매계약 추진안', '입찰안내서', '신구조문대비표', '결재 요약본'];
    office_require(is_array($docs) && array_is_list($docs) && count($docs) === count($titles),
        '구매 문서 네 종류가 모두 필요합니다.');
    return office_archive('', static function (ZipArchive $zip) use ($docs, $titles, $rows) {
        foreach ($titles as $i => $title) {
            office_require(is_array($docs[$i]) && array_is_list($docs[$i]));
            office_add($zip, $title.'.hwpx', office_document($title, $docs[$i]));
        }
        office_add($zip, '조건대조표.xlsx', office_workbook($rows));
    }, true);
}

/** Render a previously verified server snapshot, never an arbitrary browser-supplied report. */
function report_hwpx(array $run): string
{
    $approved = ($run['state'] ?? '') === 'approved';
    office_require($approved || ($run['state'] ?? '') === 'ready', '보고서가 아직 준비되지 않았습니다.');
    $report = $run['report'];
    $comparison = $report['comparison'];
    $title = '유럽 변환시장 장기 전망 보고서';
    $example = ($run['mode'] ?? '') === 'examples';
    $status = $approved ? '승인본 '.$report['version'] : ($example ? '검토본' : '검토용 AI 초안');
    if ($example) {
        $status = '예시 문안 · '.$status;
    }
    $fields = [
        'TITLE' => $title,
        'META_TITLE' => $title.' · '.$status,
        'LABEL' => '연료실  ·  합성 자료  ·  '.$status,
        'BEFORE' => $comparison['before'], 'AFTER' => $comparison['after'], 'DELTA' => $comparison['delta'],
        'MODEL' => $run['model'], 'CALLS' => $run['calls'], 'SECONDS' => number_format((float)$run['seconds'], 1),
        'ID' => $run['id'], 'REVISION' => substr($report['revision'], 0, 12),
    ];
    $refs = [];
    foreach ($run['docs'] as $doc) {
        foreach ($doc['evidence'] as $item) {
            $refs[$item['id']] = [$doc['date'], $item];
        }
    }
    $cited = [];
    foreach ([$comparison, ...$report['sections']] as $entry) {
        office_require(!empty($entry['refs']) && !array_diff($entry['refs'], array_keys($refs)),
            '문서의 근거 번호를 확인하세요.');
        foreach ($entry['refs'] as $id) {
            $cited[$id] = true;
        }
    }
    office_require(count($comparison['refs']) === 2, '비교에 필요한 표가 부족합니다.');
    foreach ($comparison['refs'] as $i => $id) {
        [$date, $item] = $refs[$id];
        office_require($item['kind'] === 'table' && $item['term'] === 'long', '장기 전망표를 확인하세요.');
        $fields[$i === 0 ? 'HEAD_X' : 'HEAD_Y'] = $date.'  표 '.$item['number'].'  ['.$id.']';
    }
    $seq = 1010000000;
    $body = $sources = $reason = '';
    $preview = $title."\n".$fields['LABEL']."\n".$fields['BEFORE'].' → '.$fields['AFTER'].' ('.$fields['DELTA'].')';
    $lines = 0;
    foreach ($report['sections'] as $section) {
        $lines += (int)ceil(mb_strlen($section['text'], 'UTF-8') / 36);
    }
    foreach ($report['sections'] as $i => $section) {
        $heading = ($i + 1).'. '.$section['title'];
        $citations = '   ['.implode(']  [', $section['refs']).']';
        $body .= office_para($seq, 21, [[$lines > 16 ? 32 : 9, $heading], [111, $citations]]);
        $body .= office_para($seq, 35, [[$lines > 16 ? 12 : 7, $section['text']]]);
        $preview .= "\n".$heading."\n".$section['text'];
    }
    foreach ($run['docs'] as $doc) {
        $sources .= office_para($seq, 21, [[32, $doc['title']], [111, '    '.$doc['date'].'  ·  PDF '.$doc['pages'].'쪽']]);
        foreach ($doc['evidence'] as $item) {
            if (!isset($cited[$item['id']])) {
                continue;
            }
            $text = $item['text'];
            if ($item['kind'] === 'table') {
                $text = '표 '.$item['number'].'  ·  '.($item['term'] === 'long' ? '장기' : '현물')
                    .'  ·  2029년 기본 시나리오  ·  지수 '.$item['value'];
            }
            $sources .= office_para($seq, 35, [[44, '['.$item['id'].']  '.$item['page'].'쪽    '], [12, $text]]);
        }
    }
    if (!empty($report['reason'])) {
        $reason = office_para($seq, 35, [[44, $approved ? '승인 사유    ' : '수정 사유    '], [12, $report['reason']]]);
    }
    return office_hwpx('report.hwpx', $fields, [
        '<!--BODY-->' => $body, '<!--SOURCES-->' => $sources, '<!--REASON-->' => $reason,
    ], $preview);
}
