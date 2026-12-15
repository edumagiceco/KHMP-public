<?php
declare(strict_types=1);
// Preflight does not create tables, display database credentials or send a model request.
require_once __DIR__.'/lib/bootstrap.php';
headers_demo();
header('X-Robots-Tag: noindex, nofollow');
$items=[];
function check_item(string $label,bool $ok,string $note): void {
    global $items;
    $items[]=[$label,$ok,$note];
}
check_item('PHP',PHP_VERSION_ID>=80200,'8.2 이상 필요 · 현재 '.PHP_MAJOR_VERSION.'.'.PHP_MINOR_VERSION);
check_item('보안 접속',secure_request()||loopback_request(),'외부에서는 https 주소를 사용하세요.');
foreach (['pdo_mysql'=>'MySQL 접속','session'=>'방문자 구분','zip'=>'한글·엑셀 생성','dom'=>'엑셀 읽기','mbstring'=>'한국어 검증'] as $ext=>$label)
    check_item($label,extension_loaded($ext),$ext);
check_item('임시 문서 생성',is_writable(sys_get_temp_dir()),'PHP 임시 폴더');
$max=ini_parse_quantity(ini_get('upload_max_filesize'));$post=ini_parse_quantity(ini_get('post_max_size'));
check_item('파일 업로드',($max===0||$max>=3000000)&&($post===0||$post>=6010000),
    '파일당 '.ini_get('upload_max_filesize').' · 전체 '.ini_get('post_max_size').' · 예제 PDF는 10KB 이내');
check_item('배포 파일',is_readable(__DIR__.'/assets/bulletins/A.pdf') && is_readable(__DIR__.'/assets/office/report.hwpx')
    && is_readable(__DIR__.'/assets/vendor/ocr/eng.traineddata.gz'),'정보지, 문서 양식, OCR 자료');
try {
    $c=cfg();
    check_item('서버 설정',true,'비밀 값은 화면에 표시하지 않습니다.');
    $pdo=new PDO(sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',$c['db_host'],$c['db_port']??3306,$c['db_name']),
        $c['db_user'],$c['db_password'],[PDO::ATTR_TIMEOUT=>4,PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
    check_item('데이터베이스 연결',true,'MySQL 접속 성공');
    $pdo->query('SELECT (SELECT 1 FROM ai4pm_runs LIMIT 1), (SELECT 1 FROM ai4pm_usage LIMIT 1), (SELECT 1 FROM ai4pm_events LIMIT 1)');
    check_item('데모 테이블',true,'3개 테이블 확인');
} catch (Throwable $ex) {
    if (!isset($c)) check_item('서버 설정',false,'설정 파일과 모드를 확인하세요.');
    elseif (!isset($pdo)) check_item('DB 연결',false,'호스트, DB명, DB 아이디와 DB 암호를 확인하세요.');
    else check_item('데모 테이블',false,'체험판 첫 화면을 열면 자동으로 생성됩니다. 생성 권한이 없다면 SQL을 직접 가져오세요.');
}
check_item('유료 API 확장',extension_loaded('curl'),'cURL · 기본 예시판에는 필요하지 않습니다. 외부 통신은 시험하지 않습니다.');
?>
<!doctype html><html lang="ko"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI4PM 설치 점검</title>
<style>body{font:16px/1.5 system-ui;background:#f0f5f8;color:#16374c}main{margin:3vw auto;max-width:720px;padding:24px;background:white;border-top:5px solid #007164}b,a{color:#006859}strong{color:#954507}section{display:grid;grid-template-columns:100px minmax(120px,1fr) 2fr;gap:.5em;padding:.65em 0;border-top:1px solid #d7e1e9}small{font-size:14px}@media(max-width:550px){section{grid-template-columns:70px 1fr}small{grid-column:2}}</style>
<main><b>AI4PM · PHP 웹 체험판</b><h1>설치 환경 확인</h1>
<?php foreach($items as [$label,$ok,$note]): ?>
<section><?=$ok?'<b>정상</b>':'<strong>확인</strong>'?><span><?=h($label)?></span><small><?=h($note)?></small></section>
<?php endforeach ?>
<p>설치 확인 후 서버에서 check.php를 삭제해 주세요. 설정 내용과 비밀번호는 공유하지 마세요.</p>
<a href="./">데모 열기</a></main></html>
