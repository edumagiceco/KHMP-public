<?php
declare(strict_types=1);
// Anonymous per-document observations. This display must not prevent report generation.
function ux_stats($kind,$nano=null,$elapsed=null){
    try{
        db()->exec("CREATE TABLE IF NOT EXISTS ai4pm_uxstats (seq BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,kind CHAR(8),nano BIGINT,ms INT,stamp DATETIME,INDEX(kind,seq)) ENGINE=InnoDB");
        if($elapsed!==null){
            query_db('DELETE FROM ai4pm_uxstats WHERE stamp<UTC_TIMESTAMP()-INTERVAL 30 DAY LIMIT 100');
            query_db('INSERT INTO ai4pm_uxstats(kind,nano,ms,stamp) VALUES(?,?,?,UTC_TIMESTAMP())',[$kind,$nano,(int)round($elapsed*1000)]);
            return;
        }
        $a=query_db('SELECT COUNT(nano) n,AVG(nano) price,AVG(ms) ms FROM (SELECT nano,ms FROM ai4pm_uxstats WHERE kind=? AND stamp>=UTC_TIMESTAMP()-INTERVAL 30 DAY ORDER BY seq DESC LIMIT 20) x',[$kind])->fetch();
        if(!empty($a['n']))return $a;
        $code=$kind==='team3'?'T3-%':'QD-%';
        return query_db("SELECT COUNT(*) n,AVG(v) price, NULL ms FROM (SELECT SUM(hi) v FROM ai4pm_cost_calls WHERE run_code LIKE ? AND created>=UTC_TIMESTAMP()-INTERVAL 30 DAY GROUP BY run_code HAVING COUNT(*) IN (2,3) AND COUNT(*)=COUNT(hi) ORDER BY MAX(created) DESC LIMIT 20) y",[$code])->fetch();
    }catch(Throwable $e){return ['n'=>0];}
}
function ux_info():array{
    $used=(int)query_db("SELECT amount FROM ai4pm_usage WHERE quota_day=UTC_DATE() AND bucket='all'")->fetchColumn();
    return ['quarter'=>ux_stats('quarter'),'team3'=>ux_stats('team3'),'today'=>date('Y-m-d'),'remaining'=>max(0,(int)(cfg()['calls_day']??300)-$used)];
}
