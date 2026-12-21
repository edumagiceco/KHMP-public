<?php
declare(strict_types=1);
require_once __DIR__.'/lib/bootstrap.php';
page_start();
$nonce=base64_encode(random_bytes(24));
header("Content-Security-Policy: default-src 'none'; script-src 'nonce-$nonce'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts");
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
?>
<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>연료실 · 기기 전용 자료 대조</title>
<style><?php readfile(__DIR__.'/assets/readerLocal.css'); ?></style></head>
<body><main><div class="top"><b>사내 한정　/　외부 전송 없음</b><button id="clear">화면 비우기</button></div>
<div id="open"><h2>기기 전용 분석자료 열기</h2><p>자료 담당자가 이 기기에서 준비한 ‘연료실_기기전용.json’을 선택하세요. 별도 파일 없이 시연할 때는 공개 실적 메뉴를 사용하세요.</p>
<input type="file" accept=".json" id="file" aria-label="기기 전용 JSON 선택"></div>
<div role="status" id="status"></div><div id="body"></div></main>
<script nonce="<?=h($nonce)?>"><?php readfile(__DIR__.'/assets/readerLocal.js'); ?></script></body></html>
