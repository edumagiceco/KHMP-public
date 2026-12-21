<?php
declare(strict_types=1);

// The latest committed revision is the complete policy. Only server-side
// snapshots pin a model; a visitor may assert what was shown, never choose it.
const AI_OPTIONS=['gpt-6.1-terra'=>'Terra','gpt-6-luna'=>'Luna'];
function routes_schema():void {
    static $ready=false;
    if($ready)return;
    try{query_db('SELECT revision FROM ai4pm_model_routes LIMIT 0');}
    catch(PDOException $ex){
        if($ex->getCode()!=='42S02')throw $ex;
        db()->exec("CREATE TABLE IF NOT EXISTS ai4pm_model_routes(
            revision BIGINT UNSIGNED PRIMARY KEY, applied DATETIME NOT NULL,
            models TEXT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }
    $ready=true;
}
function checked_routes(mixed $choices):array {
    require_demo(is_array($choices)&&count($choices)===count(COST_TASKS),'전체 업무의 모델을 모두 지정하세요.');
    $ordered=[];
    foreach(COST_TASKS as $task=>$label){
        $id=$choices[$task]??null;
        require_demo(is_string($id)&&isset(AI_OPTIONS[$id]),$label.' 모델을 확인하세요.');
        $ordered[$task]=$id;
    }
    return $ordered;
}
function routes_state(bool $history=false):array {
    routes_schema();
    $rows=query_db('SELECT revision,applied,models FROM ai4pm_model_routes ORDER BY revision DESC LIMIT '.($history?'6':'1'))->fetchAll();
    $default=cfg()['model']??'gpt-6.1-terra';
    $initial=array_fill_keys(array_keys(COST_TASKS),isset(AI_OPTIONS[$default])?$default:'gpt-6.1-terra');
    $recent=[];
    foreach($rows as $r){
        $models=json_decode($r['models'],true,4,JSON_THROW_ON_ERROR);
        // Pre-team3 policies used the research assignment for administrative writing.
        $models['team3']??=$models['research'];
        $recent[]=['revision'=>(int)$r['revision'],'applied'=>$r['applied'],'models'=>checked_routes($models)];
    }
    $recent[]=['revision'=>0,'applied'=>null,'models'=>$initial];
    $current=array_shift($recent);
    if($history)$current['history']=array_slice($recent,0,5);
    return $current;
}
function routes_save(array $data):array {
    $choices=checked_routes($data['models']??null);
    $revision=$data['revision']??null;
    $current=routes_state();
    $conflict='다른 창에서 설정을 변경했습니다. 새로고침 후 다시 확인하세요.';
    require_demo(is_int($revision)&&$current['revision']===$revision,$conflict,409);
    require_demo($choices!==$current['models'],'변경할 항목이 없습니다.');
    // Competing saves of revision N both try N+1. The unique key prevents a lost update.
    try{
        query_db('INSERT INTO ai4pm_model_routes (revision,applied,models) VALUES(?,UTC_TIMESTAMP(),?)',
            [$revision+1,encode_data($choices)]);
    }catch(PDOException $e){
        if($e->getCode()==='23000')throw new DemoProblem($conflict,409);
        throw $e;
    }
    return routes_state(true);
}
function assigned_model(string $task,array $input=[]):string {
    require_demo(isset(COST_TASKS[$task]),'지원하지 않는 업무입니다.');
    $model=routes_state()['models'][$task];
    require_demo(!array_key_exists('expectedModel',$input)||$input['expectedModel']===$model,
        '선택된 업무 모델이 바뀌었습니다. 새로고침 후 모델을 확인하세요.',409);
    return $model;
}
function run_model(string $model):string {
    require_demo(isset(AI_OPTIONS[$model]),'저장된 모델을 사용할 수 없습니다. 새로 시작하세요.',409);
    return $model;
}
function model_family_sql():string {
    return "CASE
      WHEN model_name REGEXP '^gpt-6[.]1-terra(-[0-9]{4}-[0-9]{2}-[0-9]{2})?$' THEN 'gpt-6.1-terra'
      WHEN model_name REGEXP '^gpt-6-luna(-[0-9]{4}-[0-9]{2}-[0-9]{2})?$' THEN 'gpt-6-luna'
      ELSE 'other' END";
}

