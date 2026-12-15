<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once __DIR__ . '/../lib/bulletins.php';

function bulletin_check(bool $ok, string $what): void
{
    if (!$ok) {
        throw new RuntimeException("검증 실패 · $what");
    }
}

function bulletin_denied(callable $call): void
{
    try {
        $call();
    } catch (InvalidArgumentException $error) {
        bulletin_check((bool)preg_match('/[가-힣]/u', $error->getMessage()), '입력 오류 안내');
        return;
    }
    throw new RuntimeException('올바르지 않은 입력이 허용됐습니다.');
}

function bulletin_validate_structure(string $pdf): void
{
    bulletin_check((bool)preg_match('~startxref\n(\d+)\n%%EOF\n$~D', $pdf, $match), 'PDF 끝');
    bulletin_check(substr($pdf, (int)$match[1], 4) === 'xref', '교차 참조 위치');
    $count = preg_match_all('~^(\d{10}) 00000 n $~m', $pdf, $matches);
    bulletin_check($count === 11, '객체 수');
    foreach ($matches[1] as $i => $offset) {
        $label = ($i + 1) . ' 0 obj';
        bulletin_check(substr($pdf, (int)$offset, strlen($label)) === $label, '객체 위치 ' . $label);
    }
}

function bulletin_read(string $kind, string $value = '30.70', int $number = 41): array
{
    $doc = $kind === 'MAY' ? 'X' : 'Y';
    $pdf = bulletin_pdf($kind, $value, $number);
    bulletin_check($pdf === bulletin_pdf($kind, $value, $number), '동일 입력의 발행본 재현');
    bulletin_validate_structure($pdf);
    $result = bulletin_extract($pdf, $doc);
    bulletin_check($result['date'] === ($doc === 'X' ? '2026-05-15' : '2026-12-08'), '발행일');
    bulletin_check($result['hash'] === hash('sha256', $pdf), '파일 지문');
    bulletin_check($result['pages'] === 2, '페이지 수');
    bulletin_check(array_column($result['evidence'], 'topic') === ['supply', 'demand', 'stock'], '해설 주제');
    foreach ($result['evidence'] as $index => $source) {
        bulletin_check($source['id'] === $doc . ($index + 1), '인용 ID');
        [$x, $y, $right, $bottom] = $source['box'];
        bulletin_check(0 <= $x && $x < $right && $right <= 1 && 0 <= $y && $y < $bottom && $bottom <= 1, '인용 위치');
        if ($source['kind'] === 'table') {
            [$x1, $y1, $x2, $y2] = $source['cellBox'];
            bulletin_check($x1 > $x && $x2 < $right && $y1 > $y && $y2 <= $bottom, '수치가 해당 표 안에 위치함');
            bulletin_check($source['year'] === 2029 && $source['scenario'] === 'base', '기본 시나리오의 연도');
        }
    }
    return $result;
}

$may = bulletin_read('MAY');
$a = bulletin_read('A');
$b = bulletin_read('B');
$c = bulletin_read('C');
bulletin_check($may['evidence'][3]['value'] === '31.20' && $may['evidence'][3]['term'] === 'long', '5월 장기 표');
bulletin_check($a['evidence'][3]['term'] === 'spot' && $a['evidence'][3]['value'] === '28.50', '12월 현물 표');
bulletin_check($a['evidence'][4]['value'] === '33.10' && $a['evidence'][4]['number'] === 33, '12월 장기 표');
bulletin_check(array_slice($a['evidence'], 1) === array_slice($b['evidence'], 1), '정정호의 동일 지수·수요·재고');
bulletin_check(str_contains($a['evidence'][0]['text'], 'no replacement shipments'), '공급사 최초 공지');
bulletin_check(str_contains($b['evidence'][0]['text'], 'Correction Notice')
    && str_contains($b['evidence'][0]['text'], 'confirmed normal shipments'), '공급사 정정 공지');
bulletin_check(array_column($c['evidence'], 'term') === ['spot'], '장기 표 누락');
bulletin_check(bulletin_read('D')['sha256'] === BULLETIN_DIGESTS['D'], '기본 변형본 재현');

// Variable-width values, repeated neighboring values, three editorial versions, different page order.
$values = ['0.01', '1', '30.70', '32.00', '34.30', '999.99'];
foreach (range(1, 99) as $n) {
    if ($n === 31) {
        continue;
    }
    $value = $values[$n % count($values)];
    $d = bulletin_read('D', $value, $n);
    $first = $d['evidence'][0];
    bulletin_check($first['term'] === 'long' && $first['page'] === 1 && $d['evidence'][2]['page'] === 2, '변형 쪽 순서');
    bulletin_check($first['number'] === $n && $first['value'] === number_format((float)$value, 2, '.', ''), '변형 지수');
}
bulletin_check(bulletin_pdf('D', '1.2', 8) === bulletin_pdf('D', '001.20', 8), '지수 정규화');
foreach (['0', '-3.4', '1.000', '1000', 'nan', '3e1', "1\n"] as $bad) {
    bulletin_denied(fn() => bulletin_pdf('D', $bad, 41));
}
foreach ([0, 31, 100] as $bad) {
    bulletin_denied(fn() => bulletin_pdf('D', '30', $bad));
}
bulletin_denied(fn() => bulletin_pdf('D39'));
bulletin_denied(fn() => bulletin_extract(bulletin_pdf('A'), 'Z'));
$variant = bulletin_pdf('D', '32.50', 39);
foreach ([
    '',
    str_repeat('0', 3000001),
    bulletin_pdf('MAY') . 'extra',
    str_replace('2029', '2031', bulletin_pdf('B')),
    str_replace('33.10', '31.00', bulletin_pdf('A')),
    str_replace('32.50', '2.50', $variant),
    str_replace('operator', 'outsider', $variant),
    str_replace('Table 39.', 'Table 40.', $variant),
] as $unapproved) {
    bulletin_denied(fn() => bulletin_extract($unapproved, 'Y'));
}
echo "PASS · MAY/A/B/C, D 표 번호 98종, 원문 인용·좌표·지문·교차 참조·변조 차단\n";
