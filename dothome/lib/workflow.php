<?php
declare(strict_types=1);
require_once __DIR__.'/bulletins.php';
require_once __DIR__.'/cost.php';

function input_pdf(string $key): string {
    $file=$_FILES[$key]??[];
    require_demo(($file['error']??-1)===UPLOAD_ERR_OK && $file['size']<=3000000 && is_uploaded_file($file['tmp_name']),
       '이전 호와 최신 호를 한 권씩 선택하세요. PHP 업로드 한도도 확인하세요.');
    return file_get_contents($file['tmp_name']);
}
function run_snapshot(string $id): array {
    require_demo((bool)preg_match('/^[a-f0-9]{24}$/D',$id),'실행 번호를 확인하세요.');
    $json=query_db('SELECT snapshot FROM ai4pm_runs WHERE id=? AND owner_id=? AND touched>NOW()-INTERVAL 30 MINUTE',
                [$id,owner_id()])->fetchColumn();
    require_demo(is_string($json),'보고서가 만료되었거나 존재하지 않습니다. 두 호를 다시 선택하세요.');
    query_db('UPDATE ai4pm_runs SET touched=NOW() WHERE id=? AND owner_id=?',[$id,owner_id()]);
    return json_decode($json,true,40,JSON_THROW_ON_ERROR);
}
function public_run(array $r): array {
    unset($r['_analysis'],$r['_feedback'],$r['_previous'],$r['_started'],$r['_busy']);
    if (time()>($r['_until']??0)) unset($r['token']);
    unset($r['_until']);
    return $r;
}
function create_run(array $r,string $a,string $b): void {
    $n=query_db('SELECT COUNT(*) FROM ai4pm_runs WHERE owner_id=?',[owner_id()])->fetchColumn();
    if ((int)$n>=32) {
        $count=query_db("DELETE FROM ai4pm_runs WHERE owner_id=? AND state NOT IN ('running','approved') ORDER BY touched LIMIT 1",[owner_id()])->rowCount();
        require_demo($count===1,'저장된 보고서를 내려받은 후 실습 기록을 초기화하세요.');
    }
    query_db('INSERT INTO ai4pm_runs(id,owner_id,state,snapshot,first_pdf,second_pdf) VALUES(?,?,?,?,?,?)',
        [$r['id'],owner_id(),$r['state'],encode_data($r),$a,$b]);
}
function save_run(array $r): void {
    query_db('UPDATE ai4pm_runs SET snapshot=?,state=?,approved_version=?,touched=NOW() WHERE id=? AND owner_id=?',
        [encode_data($r),$r['state'],$r['report']['version']??null,$r['id'],owner_id()]);
}
function preview_pdf(): array {
    $start=microtime(true);
    $a=input_pdf('first'); $b=input_pdf('second');
    $docs=[bulletin_extract($a,'X'),bulletin_extract($b,'Y')];
    require_demo($docs[0]['date']==='2026-05-15' && $docs[1]['date']==='2026-12-08','5월호와 12월호 순서로 선택하세요.');
    $c=cfg();
    $r=['id'=>bin2hex(random_bytes(12)),'token'=>bin2hex(random_bytes(24)),'_until'=>time()+180,
        'mode'=>$c['mode'],'model'=>$c['mode']==='api'?assigned_model('pdf'):'합성 보고서 예시',
        'state'=>'preview','stage'=>'자료 확인','calls'=>0,'seconds'=>0,'docs'=>$docs,
        'extractSeconds'=>round(microtime(true)-$start,3)];
    create_run($r,$a,$b);
    return public_run($r);
}
function report_action(string $action, array $data): array {
    if ($action==='report/preview') return preview_pdf();
    $r=run_snapshot($action==='report/status'?($_GET['id']??''):($data['id']??''));
    if ($action==='report/status') return public_run($r);
    require_once __DIR__.'/analysis.php';
    if ($action==='report/export') {
        require_demo(in_array($r['state'],['ready','approved'],true) && ($data['revision']??'')===$r['report']['revision'],'최신 판본을 확인하세요.');
        verify_report($r);
        require_once __DIR__.'/office.php';
        binary_response(report_hwpx($r),'application/hwp+zip');
    }
    if ($action==='report/run') {
        require_demo($r['state']==='preview' && time()<=$r['_until'] && hash_equals($r['token'],$data['token']??''),
            '확인이 만료되었거나 이미 사용되었습니다. 정보지를 다시 선택하세요.');
        $c=cfg();
        require_demo($r['mode']===$c['mode'] && ($r['mode']!=='api' || $r['model']===assigned_model('pdf')),'실행 설정 변경으로 자료를 다시 선택하세요.');
        if (!empty($data['previous'])) {
            try {
                $old=run_snapshot($data['previous']);
                if ($old['state']==='approved') {
                    $r['previous']=$old['id'];
                    $r['_previous']=$old['report']['status'];
                }
            } catch (DemoProblem) {}
        }
        unset($r['token'],$r['_until']);
        $r['_started']=microtime(true);
        try {
            market_facts($r['docs']);
            if ($r['mode']==='examples') finish_example($r);
            else {
                reserve_usage('visitor-'.owner_id(),$c['runs_session']);
                $r['state']='running';
                $r['stage']='원문 분석';
            }
        } catch (DemoProblem $e) {hold_run($r,$e->getMessage());}
    } elseif ($action==='report/step') {
        require_demo($r['state']==='running' && $r['mode']==='api','진행 중인 요청이 없습니다.');
        try { advance_model($r); }
        catch (DemoProblem $e) {hold_run($r,$e->getMessage());}
    } elseif (in_array($action,['report/review','report/approve'],true)) {
        change_report($r,$data,$action==='report/approve');
    } else throw new DemoProblem('지원하지 않는 요청입니다.',404);
    save_run($r);
    return public_run($r);
}
function hold_run(array &$r,string $why): void {
    $r['state']='held'; $r['stage']='작성 보류'; $r['error']=$why;
}
function change_report(array &$r,array $data,bool $approve): void {
    $role=$data['role']??''; $reason=trim($data['reason']??'');
    require_demo(in_array($r['state'],['ready','approved'],true) && $r['report']['revision']===($data['revision']??''),'최신 판본을 확인하세요.');
    require_demo(in_array($role,ROLES,true) && $reason!=='' && mb_strlen($reason)<=240 && !preg_match('/[\x00-\x1f]/',$reason),'역할과 사유를 확인하세요.');
    require_demo(count($r['history']??[])<40,'수정 이력이 많습니다. 새로 분석하세요.');
    $prior=$r['report'];
    if ($approve) {
        require_demo($r['state']==='ready' && $role!=='작성자','검토자만 미승인 초안을 승인할 수 있습니다.',403);
        $v=$data['version']??'';
        require_demo((bool)preg_match('/^M[0-9]{2,6}$/D',$v) && (int)substr($v,1)>0,'승인 번호를 확인하세요.');
        $r['report']['version']=$v;
        $r['state']='approved'; $r['stage']='승인 완료';
    } else {
        require_demo($role!=='검토자','작성자로 전환하세요.',403);
        $texts=$data['texts']??[];
        require_demo(is_array($texts) && array_is_list($texts) && count($texts)===count($prior['sections']),'전체 항목을 확인하세요.');
        foreach ($texts as $i=>$t) $r['report']['sections'][$i]['text']=checked_text($t);
        require_demo($r['report']['sections']!==$prior['sections'],'수정 사항이 없습니다.');
        if ($r['state']==='approved') {
            $pdf=query_db('SELECT first_pdf,second_pdf FROM ai4pm_runs WHERE id=? AND owner_id=?',[$r['id'],owner_id()])->fetch();
            $r['previous']=$r['id']; $r['id']=bin2hex(random_bytes(12));
            unset($r['report']['version']);
            $r['state']='ready';
            create_run($r,$pdf['first_pdf'],$pdf['second_pdf']);
        }
        $r['stage']='수정본 검토 대기';
    }
    verify_report($r);
    $r['history'][]=['previous'=>$prior,'role'=>$role,'reason'=>$reason,'action'=>$approve?'approve':'review'];
    $r['report']['reason']=$reason;
    $r['report']['revision']=hash('sha256',encode_data($r['report']));
}
