<?php
declare(strict_types=1);
require_once __DIR__.'/lib/bootstrap.php';
headers_demo();
demo_session();
if(!authenticated()||(!secure_request()&&!loopback_request())){http_response_code(401);exit;}
session_write_close();
header('Content-Type: text/html; charset=utf-8');
header("Content-Security-Policy: sandbox allow-scripts allow-downloads allow-modals; default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src data: blob:; base-uri 'none'; frame-ancestors 'self'; form-action 'none'");
if(!is_file(__DIR__.'/lib/team5demo.gz')){
 echo '<meta charset="utf-8"><p>5조 자료는 별도 준비가 필요합니다. 저장소 README를 확인하세요.</p>';exit;
}
if(isset($_GET['reader'])){
 echo str_replace('</body>','<script>'.file_get_contents(__DIR__.'/lib/cycleReader.js').'</script></body>',gzdecode(file_get_contents(__DIR__.'/lib/team3.gz')));
}else{
 $b=file_get_contents(__DIR__.'/lib/team5demo.gz');
 if(str_contains($_SERVER['HTTP_ACCEPT_ENCODING']??'','gzip')&&!ini_get('zlib.output_compression')){header('Content-Encoding: gzip');echo $b;}else echo gzdecode($b);
}
