<?php
declare(strict_types=1);
require_once __DIR__.'/lib/bootstrap.php';
headers_demo();
try {
    demo_session();
    $cfg=cfg();
    require_demo(authenticated(),'방문 암호를 확인하세요.',401);
    $action=$_GET['action']??'';
    $method=$_SERVER['REQUEST_METHOD'];
    $get=in_array($action,['health','report/sample','report/page','report/status','events'],true);
    require_demo($method===($get?'GET':'POST'),'요청 방식을 확인하세요.',405);
    if (!$get) {
        require_demo(($_SERVER['HTTP_X_DEMO']??'')==='1' && hash_equals($_SESSION['csrf'],$_SERVER['HTTP_X_CSRF_TOKEN']??'')
            && in_array($_SERVER['HTTP_SEC_FETCH_SITE']??'same-origin',['same-origin','none'],true),
            '요청 확인 시간이 지났습니다.',403);
        $length=(int)($_SERVER['CONTENT_LENGTH']??0);
        $limit=match($action){'report/preview'=>6010000,'read'=>3000000,'export'=>3500000,default=>str_starts_with($action,'t3/')?1000000:40000};
        require_demo($length>0 && $length<=$limit,'파일 크기나 전송 한도를 확인하세요.',413);
    }
    if(str_starts_with($action,'cost/')){
        require_once __DIR__.'/lib/cost.php';
        $args=json_decode(file_get_contents('php://input'),true,4);
        require_demo(is_array($args),'조회 양식을 확인하세요.');
        response_json(cost_action(substr($action,5),$args));
    }
    $pilot=pilot_uid();
    if(str_starts_with($action,'relay/')){
        require_once __DIR__.'/lib/relay.php';
        $args=json_decode(file_get_contents('php://input'),true,12);
        require_demo(is_array($args),'양식 오류');
        try{response_json(relay_action(substr($action,6),$args,$pilot));}
        catch(DemoProblem $e){
            if(($e->getCode()===409||$e->getCode()===422)&&isset($_GET['feedback']))response_json(['validation'=>$e->getMessage()]);
            throw $e;
        }
    }
    if($pilot!==null){
        $view=$pilot[1]==='R';
        if($view&&!in_array($action,['health','ux/info','events','logout','field/list','field/leave','field/review','t3/list','t3/brief','t3/hwpx','t3/bundle','t3/open','t3/review','qd/load','qd/replay','qd/asof','qd/history','qd/review','qd/receive','qd/hwpx','qd/print','qd/xlsx','actual/read','actual/check','actual/print','actual/hwpx','actual/xlsx','t1/deactivate','t1/approve','t1/reject','t1/load','t1/review','t1/export','t1/print','t1/bundle','t1/xlsx','forecast/load','forecast/regress','forecast/document','forecast/meter','forecast/releaseExam','forecast/cancelExam','forecast/receipt','forecast/retire','forecast/previous','forecast/policy','forecast/costPlan','forecast/decide','forecast/observe','forecast/reuse','forecast/gate','forecast/export','forecast/archive','connect/load','connect/summary','research/list','research/status','research/compare','research/export','report/status','report/sample','report/page','report/export'],true))
            throw new DemoProblem('검토자는 실증함에서 제출본만 판정할 수 있습니다.',403);
        if(!$view&&in_array($action,['field/review','research/approve','report/approve'],true))
            throw new DemoProblem('작성자는 자신의 검토본을 판정할 수 없습니다.',403);
    }
    require_once __DIR__.'/lib/uxplus.php';
    if($action==='ux/info')response_json(ux_info());
    if ($action==='health') {
        purge_expired();
        require_once __DIR__.'/lib/cost.php';
        $models=$cfg['mode']==='api'?routes_state()['models']:[];
        response_json(['ok'=>true,'csrf'=>$_SESSION['csrf'],'storageId'=>substr(owner_id(),0,16),'pilot'=>$pilot,
            'protected'=>($cfg['visitor_password']??'')!=='','reportEnabled'=>true,'model'=>'',
            'reportMode'=>$cfg['mode'],'models'=>$models,'reportModel'=>$cfg['mode']==='api'?$models['pdf']:'합성 보고서 예시',
            'sessionLimit'=>(int)($cfg['runs_session']??3)]);
    }
    if(!$pilot&&in_array($action,['logout','report/clear'],true)){
        foreach(['DELETE f FROM ai4pm_doc_files f JOIN ai4pm_pass p ON f.job=p.id WHERE p.writer=?',
                 'DELETE v FROM ai4pm_doc_versions v JOIN ai4pm_pass p ON v.child=p.id OR v.origin=p.id WHERE p.writer=?',
                 'DELETE FROM ai4pm_pass WHERE writer=?'] as $sql)
        try{query_db($sql,[owner_id()]);}
        catch(PDOException $e){if($e->getCode()!=='42S02')throw $e;}
    }
    if(!$pilot&&in_array($action,['logout','report/clear'],true)){
        require_once __DIR__.'/lib/practice.php';px_clear();
        require_once __DIR__.'/lib/quarterdesk.php';qd_clear();
    }
    if ($action==='logout') {
        clean_session_data();
        $_SESSION=[];
        session_regenerate_id(true);
        response_json(['ok'=>true]);
    }
    if ($action==='report/clear') {
        clean_session_data();unset($_SESSION['eia'],$_SESSION['outlooks'],$_SESSION['t1']);
        response_json(['ok'=>true]);
    }
    if ($action==='events') {
        response_json(['events'=>query_db('SELECT role_name,title,detail,recorded FROM ai4pm_events WHERE owner_id=? AND recorded >= NOW() - INTERVAL 1 DAY ORDER BY event_id DESC LIMIT 200',[owner_id()])->fetchAll()]);
    }
    if ($action==='report/sample') {
        require_once __DIR__.'/lib/bulletins.php';
        $kind=(string)($_GET['kind']??'');
        $number=filter_var($_GET['number']??41,FILTER_VALIDATE_INT);
        require_demo($number>=34 && $number<=99,'새 표 번호는 34~99에서 선택하세요.');
        binary_response(bulletin_pdf($kind,(string)($_GET['value']??'30.70'),$number),'application/pdf','market.pdf');
    }
    if ($action==='report/page') {
        $doc=$_GET['doc']??'';
        require_demo(in_array($doc,['X','Y'],true),'정보지 구분을 확인하세요.');
        $field=$doc==='X'?'first_pdf':'second_pdf';
        $raw=query_db("SELECT $field FROM ai4pm_runs WHERE id=? AND owner_id=? AND touched>NOW()-INTERVAL 30 MINUTE",
                      [$_GET['id']??'',owner_id()])->fetchColumn();
        require_demo(is_string($raw),'유효한 정보지를 다시 선택하세요.');
        session_write_close();
        binary_response($raw,'application/pdf');
    }
    if ($action==='read') {
        require_once __DIR__.'/lib/office.php';
        response_json(office_read_xlsx(file_get_contents('php://input'),json_decode(rawurldecode($_SERVER['HTTP_X_COLUMNS']??'%5B%5D'),true,4,JSON_THROW_ON_ERROR)));
    }
    $data=[];
    if (!$get && $action!=='report/preview') {
        $data=json_decode(file_get_contents('php://input'),true,30,JSON_THROW_ON_ERROR);
        require_demo(is_array($data),'요청 양식이 잘못되었습니다.');
    }
    if($pilot!==null&&!str_starts_with($action,'field/')){
        $expected=$pilot[1]==='R'?'검토자':'작성자';
        if(isset($data['role']))require_demo($data['role']===$expected,'개인키 역할과 일치하지 않습니다.',403);
        $data['role']=$expected;
    }
    if(str_starts_with($action,'field/')){
        require_once __DIR__.'/lib/field.php';
        if(in_array($action,['field/enter','field/leave'],true))unset($_SESSION['cost_key'],$_SESSION['cost_until']);
        response_json(field_action(substr($action,6),$data));
    }
    if(str_starts_with($action,'t3/')){
        require_once __DIR__.'/lib/t3work.php';
        try{response_json(t3action(substr($action,3),$data,$pilot));}
        catch(DemoProblem $e){response_json(['error'=>$e->getMessage(),'status'=>$e->getCode()?:422]);}
    }
    if(str_starts_with($action,'qd/')){
        require_once __DIR__.'/lib/quarterdesk.php';
        try{response_json(qd_action(substr($action,3),$data,$pilot));}
        catch(DemoProblem $ex){
            // The shared host replaces HTTP error bodies. Preserve field feedback for the JSON UI only.
            if(($_GET['feedback']??'')==='1'&&in_array($ex->getCode(),[409,422],true))
                response_json(['ok'=>false,'validation'=>$ex->getMessage(),'status'=>$ex->getCode()]);
            throw $ex;
        }
    }
    if(str_starts_with($action,'actual/')){
        require_once __DIR__.'/lib/actual.php';
        response_json(actual_action(substr($action,7),$data));
    }
    if(str_starts_with($action,'t1/')){
        require_once __DIR__.'/lib/team1.php';
        response_json(t1_action(substr($action,3),$data,$pilot));
    }
    if(str_starts_with($action,'forecast/')){
        require_once __DIR__.'/lib/forecast.php';
        response_json(fq_action(substr($action,9),$data,$pilot));
    }
    if ($action==='event') {
        add_event($data['role']??'',$data['title']??'',$data['detail']??'');
        response_json(['ok'=>true]);
    }
    if ($action==='export') {
        require_once __DIR__.'/lib/office.php';
        $format=match($data['kind']??''){'bundle'=>'application/zip','hwpx'=>'application/hwp+zip',
                default=>'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
        binary_response(office_export($data),$format);
    }
    if (str_starts_with($action,'connect/')) {
        require_once __DIR__.'/lib/connect.php';
        response_json(cn_action(substr($action,8),$data));
    }
    if (str_starts_with($action,'research/')) {
        require_once __DIR__.'/lib/research.php';
        response_json(research_action(substr($action,9),$data));
    }
    require_once __DIR__.'/lib/workflow.php';
    response_json(report_action($action,$data));
} catch (Throwable $e) {
    if ($e instanceof DemoProblem) response_json(['error'=>$e->getMessage()], $e->getCode()?:422);
    if ($e instanceof InvalidArgumentException) response_json(['error'=>$e->getMessage()],422);
    if ($e instanceof PDOException && $e->getCode()==='23000') response_json(['error'=>'중복된 승인 번호입니다. 최신 이력을 확인하세요.'],409);
    if ($e instanceof PDOException) response_json(['error'=>'데이터베이스 연결과 테이블 설정을 확인하세요.'],503);
    response_json(['error'=>'자료 형식과 설치 환경을 확인하세요.'],422);
}
