<?php
declare(strict_types=1);

/**
 * Channel Market Review, public demonstration edition only.
 * These are the invariant, uncompressed outputs of fuel-demo/market_report/documents.py.
 * Rebuild any variable issue and check every byte BEFORE interpreting its text operators.
 */
const BULLETIN_DIGESTS = [
    'MAY' => 'fffa34cc7d7861d8c281d9096f4d05491a3381a30fbecb714e157ae59bc509ce',
    'A'   => 'bf0b6dd1be9d986db2f1d136cbd23e81bfeeba790f4a884509bb83c90fcf7f60',
    'B'   => '159ca4404332a30abea471b2052b3ae12b6e1dfa9368c8f4ee83b1adce7eaeb1',
    'C'   => 'f45bcad4877aee9daac9c1ebb526db22615eb80818c811cebadf98cb38c918c2',
    'D39' => '9d7a9f3453fc52af69d218267d2f9ef2c136ed60cc95e43f73a4757f07a120d9',
    'D40' => '5b9ca91ad1357c2f67985cef90ec26baf7e52bc524ac53eb1b9adff3d2840e07',
    'D'   => '2b66b53591a76cefb2f05324d8ff8604e64c3b844809e7f9d299ad4de7d2dc62',
];

function bulletin_pdf(string $kind, string $value = '30.70', int $number = 41): string
{
    if (!in_array($kind, ['MAY', 'A', 'B', 'C', 'D'], true)) {
        throw new InvalidArgumentException('정보지 종류를 확인하세요.');
    }
    $template = $kind;
    if ($kind === 'D') {
        if (!preg_match('/^[0-9]{1,3}(?:\.[0-9]{1,2})?$/D', $value) || (float)$value <= 0) {
            throw new InvalidArgumentException('지수는 0.01~999.99 사이로 입력하세요.');
        }
        if ($number < 1 || $number > 99 || $number === 31) {
            throw new InvalidArgumentException('표 번호는 31을 제외한 1~99 사이로 입력하세요.');
        }
        $template = ['D39', 'D40', 'D'][$number % 3];
    }
    $raw = @file_get_contents(__DIR__ . '/../assets/bulletins/' . $template . '.pdf');
    if ($raw === false || !hash_equals(BULLETIN_DIGESTS[$template], hash('sha256', $raw))) {
        throw new InvalidArgumentException('정보지 원본 파일을 확인하세요. PDF는 바이너리 모드로 업로드하세요.');
    }
    if ($kind !== 'D') {
        return $raw;
    }

    // Only the first table's number and right-aligned 2029 cell vary. Preserve the
    // exact document layout, stream lengths and xref even when the digit count changes.
    $value = number_format((float)$value, 2, '.', '');
    $x = sprintf('%.3F', 398 - 13 * (0.556 * (strlen($value) - 1) + 0.278));
    $original = 39 + $number % 3;
    $pdf = str_replace(
        ["(Table $original. European Conversion / Long-term)", '365.474 413 Tm (30.70)'],
        ["(Table $number. European Conversion / Long-term)", "$x 413 Tm ($value)"],
        $raw
    );
    $shift = strlen($pdf) - strlen($raw);
    if ($shift === 0) {
        return $pdf;
    }
    $pdf = preg_replace_callback('~/Length (\d+)~', fn($m) => '/Length ' . ($m[1] + $shift), $pdf, 1);
    $xref = strpos($pdf, "\nxref\n") + 1;
    $offset = strpos($pdf, "\n11 0 obj\n") + 1;
    $pdf = preg_replace('~^\d{10} 00000 n \ntrailer~m', sprintf("%010d 00000 n \ntrailer", $offset), $pdf);
    return preg_replace('~startxref\n\d+~', "startxref\n$xref", $pdf);
}

function bulletin_authorize(string $raw): string
{
    $reject = '이 시연에서 발행한 합성 PDF만 허용합니다. 예제 파일을 다시 선택하세요.';
    // Even the largest variable edition is under 8 KiB.
    if (strlen($raw) > 16384 || !str_starts_with($raw, '%PDF-1.4')) {
        throw new InvalidArgumentException($reject);
    }
    $hash = hash('sha256', $raw);
    if (in_array($hash, BULLETIN_DIGESTS, true)) {
        return $hash;
    }
    if (!preg_match('~34 502 Tm \(Table ([1-9]\d?)\. European Conversion / Long-term\)~', $raw, $heading)
        || !preg_match('~ 413 Tm \(\d+\.\d{2}\) Tj T\* ET\n.*? 413 Tm \((\d{1,3}\.\d{2})\)~s', $raw, $cell)
        || !hash_equals(bulletin_pdf('D', $cell[1], (int)$heading[1]), $raw)) {
        throw new InvalidArgumentException($reject);
    }
    return $hash;
}

/** Widths in thousandths of one em, ASCII 32–126, standard PDF Helvetica and Helvetica Bold. */
function bulletin_width(string $text, int $font, int $size): float
{
    static $widths = [
        1 => [
            278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
            556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,
            1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,
            667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,
            333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,
            556,556,333,500,278,556,500,722,500,500,500,334,260,334,584
        ],
        2 => [
            278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,
            556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,
            975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,
            667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,
            333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,
            611,611,389,556,333,611,556,778,556,556,500,389,280,389,584
        ],
    ];
    $total = 0;
    foreach (str_split($text) as $c) {
        $total += $widths[$font][ord($c) - 32];
    }
    return $total * $size / 1000;
}

/** Same top-left, padded fractional bounds as the Poppler-backed desktop edition. */
function bulletin_bounds(array $lines): array
{
    $left = 560;
    $top = 720;
    $right = $bottom = 0;
    foreach ($lines as $line) {
        $left = min($left, $line['x']);
        $top = min($top, $line['y'] - 0.718 * $line['size']);
        $right = max($right, $line['x'] + bulletin_width($line['text'], $line['font'], $line['size']));
        $bottom = max($bottom, $line['y'] + 0.207 * $line['size']);
    }
    return [($left - 4) / 560, ($top - 4) / 720, ($right + 4) / 560, ($bottom + 4) / 720];
}

function bulletin_tables(array $lines, int $page): array
{
    $result = [];
    foreach ($lines as $i => $heading) {
        if (!preg_match('~^Table (\d+)\. European Conversion / (Long-term|Spot)$~', $heading['text'], $m)) {
            continue;
        }
        // ReportLab writes the title, unit, two row labels, then each year and its value.
        $table = array_slice($lines, $i, 10);
        $texts = array_column($table, 'text');
        if (count($table) !== 10 || array_slice($texts, 1, 3) !== ['(Index)', 'Scenario', 'Base']
            || [$texts[4], $texts[6], $texts[8]] !== ['2028', '2029', '2030']) {
            throw new InvalidArgumentException('표 단위·시나리오와 연도 열을 확인하세요.');
        }
        $cell = $table[7];
        $yearBox = bulletin_bounds([$table[6]]);
        $cellBox = bulletin_bounds([$cell]);
        if (!preg_match('/^\d{1,3}\.\d{2}$/D', $cell['text']) || (float)$cell['text'] <= 0
            || abs($yearBox[2] - $cellBox[2]) > 0.001 || $yearBox[3] >= $cellBox[1]) {
            throw new InvalidArgumentException('원문 표의 연도와 지수 위치가 일치하지 않습니다.');
        }
        $result[] = [
            'kind' => 'table', 'page' => $page, 'box' => bulletin_bounds($table), 'cellBox' => $cellBox,
            'text' => $heading['text'] . ' (Index) | Base | 2029 | ' . $cell['text'],
            'number' => (int)$m[1], 'term' => $m[2] === 'Long-term' ? 'long' : 'spot',
            'value' => $cell['text'], 'unit' => 'index', 'year' => 2029,
            'region' => 'EU', 'market' => 'conversion', 'scenario' => 'base',
        ];
    }
    if (!$result) {
        throw new InvalidArgumentException('비교할 지수표를 찾을 수 없습니다.');
    }
    return $result;
}

function bulletin_commentary(array $lines, int $page): array
{
    $topics = ['Supplier dispatch' => 'supply', 'Demand survey' => 'demand', 'Inventory cover' => 'stock'];
    $result = [];
    foreach ($lines as $i => $heading) {
        if (!isset($topics[$heading['text']])) {
            continue;
        }
        $paragraph = [];
        for ($j = $i + 1; isset($lines[$j]) && $lines[$j]['font'] === 1 && $lines[$j]['size'] === 13; ++$j) {
            $paragraph[] = $lines[$j];
        }
        $body = implode(' ', array_column($paragraph, 'text'));
        if (!str_ends_with($body, '.')) {
            throw new InvalidArgumentException('시장 해설 문단이 불완전합니다.');
        }
        $result[] = [
            'kind' => 'text', 'page' => $page, 'box' => bulletin_bounds($paragraph),
            'text' => $body, 'topic' => $topics[$heading['text']],
        ];
    }
    if (array_column($result, 'topic') !== array_values($topics)) {
        throw new InvalidArgumentException('공급·수요·재고 문단을 확인하세요.');
    }
    return $result;
}

function bulletin_extract(string $raw, string $doc): array
{
    if (!in_array($doc, ['X', 'Y'], true)) {
        throw new InvalidArgumentException('정보지 구분을 확인하세요.');
    }
    $hash = bulletin_authorize($raw);
    $pages = preg_match_all('~/Length (\d+)\n>>\nstream\n(.*?)endstream~s', $raw, $streams, PREG_SET_ORDER);
    if ($pages !== 2) {
        throw new InvalidArgumentException('정보지의 두 쪽을 확인하세요.');
    }
    $date = null;
    $evidence = [];
    foreach ($streams as $index => [, $length, $contents]) {
        if (strlen($contents) !== (int)$length) {
            throw new InvalidArgumentException('정보지 본문 길이가 일치하지 않습니다.');
        }
        $pattern = '~BT /F([123]) (\d+) Tf [\d.]+ TL ET\nBT 1 0 0 1 ([\d.]+) ([\d.]+) Tm \((.*?)\) Tj T\* ET~';
        preg_match_all($pattern, $contents, $operators, PREG_SET_ORDER);
        $lines = [];
        foreach ($operators as [, $font, $size, $x, $y, $text]) {
            $lines[] = [
                'font' => (int)$font, 'size' => (int)$size, 'x' => (float)$x, 'y' => 720 - (float)$y,
                'text' => strtr($text, ['\(' => '(', '\)' => ')']),
            ];
        }
        $texts = array_column($lines, 'text');
        if (!preg_match('/^Issued (2026-05-15|2026-12-08)$/D', $texts[1] ?? '', $match)
            || ($date !== null && $date !== $match[1]) || $texts[2] !== 'EUROPE     /     CONVERSION') {
            throw new InvalidArgumentException('각 쪽의 발행일과 대상 시장이 일치하지 않습니다.');
        }
        $date = $match[1];
        $entries = match ($texts[3]) {
            'Market commentary' => bulletin_commentary($lines, $index + 1),
            'Indicator tables' => bulletin_tables($lines, $index + 1),
            default => throw new InvalidArgumentException('지원하지 않는 정보지 형식입니다.'),
        };
        foreach ($entries as $entry) {
            $evidence[] = $entry + ['id' => $doc . (count($evidence) + 1), 'doc' => $doc];
        }
    }
    $correction = str_contains(implode(' ', array_column($evidence, 'text')), 'Correction Notice');
    $month = (int)substr($date, 5, 2);
    return [
        'doc' => $doc, 'date' => $date, 'title' => "유럽 변환시장 {$month}월" . ($correction ? ' 정정호' : '호'),
        'pages' => $pages, 'evidence' => $evidence, 'sha256' => $hash, 'hash' => $hash,
    ];
}
