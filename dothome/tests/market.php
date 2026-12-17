<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
chdir(dirname(__DIR__,2));
require 'dothome/lib/bootstrap.php';
require 'dothome/lib/team1.php';
$d=json_decode(gzdecode(file_get_contents('dothome/lib/team1.json.gz')),true);
$d['version']=substr(hash_file('sha256','dothome/lib/team1.json.gz'),0,16);
$d['edition']=0;$ok=[];$total=0;$few=0;
foreach($d['months'] as $k=>$series){
 $tag=['정광'=>'u3o8','변환'=>'conv','농축'=>'swu'][mb_substr($k,0,2)];$list=[];
 foreach($d['news'] as $id=>$item)if(in_array($tag,$item[6]))$list[$item[5]]=$id;
 foreach(array_slice($series,1) as $r)foreach([3,6,12] as $h){
   $total++;$in=['target'=>$k,'h'=>$h,'month'=>$r[0],'articles'=>isset($list[$r[0]])?[$list[$r[0]]]:[]];
   foreach(['종합','가격','뉴스','모형','원인'] as $kind){
      try{$f=t1_facts($d,$in+['kind'=>$kind]);$ok[$kind]=1+($ok[$kind]??0);}
      catch(DemoProblem $e){
          if(in_array($kind,['종합','가격'])||($kind==='뉴스'||$kind==='원인')&&$in['articles'])throw $e;
          continue;
      }
      if($kind==='종합'&&!$in['articles']&&!str_contains($f['신호 대조'],'보류'))throw new Exception('missing warning');
      if($kind==='모형'&&str_contains($f['방향 적중'],'판단 보류'))$few++;
   }
 }
}
echo encode_data([$total,$ok,'small'=>$few]).PHP_EOL;

if($total!==2760 || $ok['종합']!==2760 || $ok['가격']!==2760 || $ok['모형']!==1464 || $few!==115)throw new Exception('coverage');
$test=px_apply($d,[]);
if(count($d['news'])!==9000 || $test['count']!==0)throw new Exception('scores');
$change=px_apply($d,['weights'=>['R01'=>3],'analysis'=>wk_candidate(true)['digest']]);
if($change['count']!==287)throw new Exception('R01');
echo "PASS 2760 combinations, 9000 original scores and alternate analysis".PHP_EOL;
