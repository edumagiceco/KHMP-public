<?php
declare(strict_types=1);
ini_set('display_errors', '0');
date_default_timezone_set('Asia/Seoul');
const ROOT_DIR = __DIR__ . '/..';
const ROLES = ['통합 시연','작성자','검토자'];
const MAX_AGE = 1800;

class DemoProblem extends RuntimeException {}
function require_demo(bool $ok, string $msg, int $status=422): void {
    if (!$ok) throw new DemoProblem($msg, $status);
}
function encode_data(mixed $v): string {
    return json_encode($v, JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
}
function h(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES|ENT_SUBSTITUTE, 'UTF-8');
}
function response_json(array $data, int $status=200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo encode_data($data);
    exit;
}
function binary_response(string $bytes, string $type, string $name=''): never {
    header('Content-Type: '.$type);
    if ($name!=='') header('Content-Disposition: attachment; filename="'.$name.'"');
    header('Content-Length: '.strlen($bytes));
    echo $bytes;
    exit;
}
function secure_request(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS']!=='off') || (int)($_SERVER['SERVER_PORT']??0)===443;
}
function loopback_request(): bool {
    return in_array($_SERVER['SERVER_NAME']??'',['127.0.0.1','localhost','::1'],true)
        && in_array($_SERVER['REMOTE_ADDR']??'',['127.0.0.1','::1'],true);
}
function headers_demo(): void {
    header('Cache-Control: private, no-store');
    header('Referrer-Policy: no-referrer');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header("Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; base-uri 'self'; object-src 'none'; font-src 'self' data: blob:; frame-ancestors 'none'; form-action 'self'");
}
function demo_session(): void {
    if (session_status()===PHP_SESSION_ACTIVE) return;
    $dir=rtrim(str_replace('\\','/',dirname($_SERVER['SCRIPT_NAME']??'/')),'/').'/';
    session_name('AI4PM'.substr(hash('sha256',$dir),0,10));
    session_start(['use_strict_mode'=>1, 'use_only_cookies'=>1,'cookie_httponly'=>true,
        'cookie_path'=>$dir,'cookie_secure'=>secure_request(),'cookie_samesite'=>'Lax','gc_maxlifetime'=>MAX_AGE]);
    if (isset($_SESSION['last']) && time()-$_SESSION['last']>MAX_AGE) {
        $_SESSION=[];
        session_regenerate_id(true);
    }
    $_SESSION['owner']??=bin2hex(random_bytes(32));
    $_SESSION['csrf']??=bin2hex(random_bytes(24));
    $_SESSION['last']=time();
}
function pilot_uid():?string {
    if(!isset($_SESSION['field']))return null;
    $keys=require __DIR__.'/field_ids.php';
    require_demo(isset($keys[$_SESSION['field']]),'만료된 실증키입니다. 다시 접속하세요.',403);
    return $keys[$_SESSION['field']];
}
function owner_id(): string {return hash('sha256',$_SESSION['owner'].($_SESSION['field']??''));}
function config_file(): string {
    $external=dirname(rtrim($_SERVER['DOCUMENT_ROOT']??'', '/')).'/ai4pm-private.php';
    return @is_file($external) ? $external : ROOT_DIR.'/config.php';
}
function cfg(): array {
    static $settings;
    if (isset($settings)) return $settings;
    $file=config_file();
    require_demo(is_file($file),'설정 파일이 없습니다. config.sample.php를 복사해 서버에 config.php를 준비하세요.',503);
    $c=require $file;
    require_demo(is_array($c),'설정 파일 형식을 확인하세요.',503);
    foreach (['db_host','db_name','db_user','db_password','mode'] as $k)
        require_demo(is_string($c[$k]??null) && $c[$k]!=='','데이터베이스 설정을 확인하세요.',503);
    require_demo(in_array($c['mode'],['api','examples'],true),'체험 모드 설정을 확인하세요.',503);
    if ($c['mode']==='api') {
        require_once __DIR__.'/model.php';
        if (($c['use_release_model']??true)===true) {
            $c['model']=deployment_model((string)($c['model']??''));
        }
        require_demo(strlen(trim($c['openai_key']??''))>=16 && strlen($c['visitor_password']??'')>=16
            && preg_match('/^gpt-[a-zA-Z0-9._-]+$/D',$c['model']??'') && extension_loaded('curl'),
            '유료 모드에는 API 키, 모델명, 16자 이상 방문 암호와 cURL이 필요합니다.',503);
        foreach (['calls_day','runs_session'] as $k)
            require_demo(is_int($c[$k]??null) && $c[$k]>0 && $c[$k]<=10000,'일일 사용 한도를 확인하세요.',503);
    }
    return $settings=$c;
}
function db(): PDO {
    static $pdo;
    if ($pdo) return $pdo;
    $c=cfg();
    $dsn=sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',$c['db_host'],$c['db_port']??3306,$c['db_name']);
    $pdo=new PDO($dsn,$c['db_user'],$c['db_password'],[
        PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false,
        PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_TIMEOUT=>5]);
    try {
        $pdo->query("SELECT (SELECT 1 FROM ai4pm_runs LIMIT 1), (SELECT 1 FROM ai4pm_events LIMIT 1), (SELECT 1 FROM ai4pm_usage LIMIT 1)");
    } catch (PDOException $e) {
        if ($e->getCode()!=='42S02') throw $e;
        foreach (explode(';',file_get_contents(__DIR__.'/schema.sql')) as $sql)
            if (trim($sql)!=='') $pdo->exec($sql);
    }
    return $pdo;
}
function query_db(string $sql, array $params=[]): PDOStatement {
    $q=db()->prepare($sql);
    $q->execute($params);
    return $q;
}
function research_clean(bool $all):void {
    try {
        if ($all) query_db('DELETE FROM ai4pm_connect WHERE owner_id=?',[owner_id()]);
        else query_db('DELETE FROM ai4pm_connect WHERE updated < NOW() - INTERVAL 1 DAY LIMIT 100');
    } catch(PDOException $e){if($e->getCode()!=='42S02')throw $e;}
    try {
        if ($all) query_db('DELETE FROM ai4pm_research WHERE owner_id=?',[owner_id()]);
        else query_db('DELETE FROM ai4pm_research WHERE updated < NOW() - INTERVAL 1 DAY LIMIT 100');
    } catch(PDOException $e){if($e->getCode()!=='42S02')throw $e;}
}
function purge_expired(): void {
    research_clean(false);
    try {
        query_db("DELETE FROM ai4pm_cost_calls WHERE created < DATE_FORMAT(UTC_DATE() - INTERVAL 2 MONTH,'%Y-%m-01') LIMIT 500");
    } catch(PDOException $e){if($e->getCode()!=='42S02')throw $e;}
    query_db('DELETE FROM ai4pm_runs WHERE touched < NOW() - INTERVAL 30 MINUTE LIMIT 100');
    query_db('DELETE FROM ai4pm_events WHERE recorded < NOW() - INTERVAL 1 DAY LIMIT 500');
    query_db("DELETE FROM ai4pm_usage WHERE (bucket<>'all' AND quota_day<UTC_DATE())
        OR quota_day < DATE_FORMAT(UTC_DATE() - INTERVAL 2 MONTH,'%Y-%m-01') LIMIT 500");
}
function clean_session_data(): void {
    research_clean(true);
    try {query_db("DELETE FROM ai4pm_t3v WHERE owner=? AND team='-'",[owner_id()]);}
    catch(PDOException $e){if($e->getCode()!=='42S02')throw $e;}
    foreach (['ai4pm_events','ai4pm_runs'] as $table) query_db("DELETE FROM $table WHERE owner_id=?",[owner_id()]);
}
function add_event(string $role,string $title,string $detail): void {
    require_demo(in_array($role,ROLES,true) && $title!=='' && mb_strlen($title)<=160 && mb_strlen($detail)<=5000,
        '실습 이력의 길이와 역할을 확인하세요.');
    query_db('INSERT INTO ai4pm_events(owner_id, role_name, title, detail) VALUES(?,?,?,?)',[owner_id(),$role,$title,$detail]);
}
function authenticated(): bool {
    $password=cfg()['visitor_password']??'';
    return $password==='' || hash_equals(hash('sha256',$password), $_SESSION['auth']??'');
}
function page_start(): void {
    headers_demo();
    $error='';
    $setup=false;
    try {
        demo_session();
        $c=cfg();
        if (!secure_request() && !loopback_request() && ($c['visitor_password']??'')!==''
            && in_array($_SERVER['REQUEST_METHOD']??'',['GET','HEAD'],true)
            && preg_match('/^[a-z0-9.-]{1,120}$/iD',$host=(string)($_SERVER['HTTP_HOST']??''))) {
            header('Location: https://'.$host.strtok((string)($_SERVER['REQUEST_URI']??'/'),'#'),true,302);
            exit;
        }
        if (!secure_request() && !loopback_request() && ($c['visitor_password']??'')!=='')
            throw new DemoProblem('방문 암호를 사용하려면 HTTPS 주소로 접속하세요.');
        db();
        purge_expired();
        if (authenticated()) return;
        if ($_SERVER['REQUEST_METHOD']==='POST') {
            require_demo(hash_equals($_SESSION['csrf'],$_POST['csrf']??''),'화면을 새로고침하세요.');
            if (hash_equals($c['visitor_password'],(string)($_POST['password']??''))) {
                session_regenerate_id(true);
                $_SESSION['auth']=hash('sha256',$c['visitor_password']);
                header('Location: ./',true,303);
                exit;
            }
            usleep(400000);
            $error='방문 암호를 확인하세요.';
        }
    } catch (Throwable $ex) {
        $setup=true;
        http_response_code(503);
        $error=$ex instanceof DemoProblem ? $ex->getMessage() : 'PHP 확장 모듈과 MySQL 연결 설정을 확인하세요.';
    }
    ?>
<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>연료실 AI4PM · 방문자 접속</title>
<style>body{background:#eff4f7;color:#15354a;margin:0;display:grid;place-items:center;font:16px/1.6 system-ui;min-height:100vh}main{background:white;padding:2rem;border-radius:14px;width:min(79vw,400px);border-top:5px solid #00776d}label{display:block}b,a{color:#00685e}h1{font-size:1.55rem}input,button{font:inherit;padding:.7rem;width:100%;box-sizing:border-box;border:1px solid #bacdd7;border-radius:6px;margin-top:10px}button{background:#00685e;color:white;cursor:pointer}p{color:#9a4719}</style>
<main><b>연료실 · AI4PM</b><h1><?= $setup?'웹 체험판 설정이 필요합니다':'연료실 AI 통합 업무 체험' ?></h1>
<p><?=h($error)?></p>
<?php if ($setup): ?><a href="check.php">설치 환경 확인</a>
<?php else: ?><form method="post"><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><label>방문 암호<input name="password" type="password" required autocomplete="current-password"></label><button>체험 시작</button></form><?php endif ?>
</main></html><?php
    exit;
}
