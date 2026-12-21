<?php
require_once __DIR__.'/lib/bootstrap.php';
headers_demo();demo_session();
if(!authenticated()||(!secure_request()&&!loopback_request())){http_response_code(401);exit;}
session_write_close();
$media=['detail'=>['detail','text/plain; charset=utf-8'],'changes'=>['changes','text/plain; charset=utf-8'],'video'=>['mp4','video/mp4'],'ppt'=>['pptx','application/vnd.openxmlformats-officedocument.presentationml.presentation'],'manual'=>['txt','text/plain; charset=utf-8']];
$k=$_GET['file']??'';
if(!is_string($k)||!isset($media[$k])){http_response_code(404);exit;}
[$ext,$type]=$media[$k];$path=__DIR__.'/lib/t3edu.'.$ext;
header('Content-Type: '.$type);
header('Content-Disposition: '.($k==='ppt'?'attachment':'inline').'; filename="team3-r61.'.$ext.'"');
$size=filesize($path);$start=0;$end=$size-1;
header('Accept-Ranges: bytes');
if(preg_match('/^bytes=(\d+)-(\d*)$/D',$_SERVER['HTTP_RANGE']??'',$m)){
    $start=(int)$m[1];if($m[2]!=='')$end=min($end,(int)$m[2]);
    if($start>$end){http_response_code(416);exit;}
    http_response_code(206);header("Content-Range: bytes $start-$end/$size");
}
$len=$end-$start+1;header("Content-Length: $len");
$f=fopen($path,'rb');fseek($f,$start);fpassthru_range($f,$len);
function fpassthru_range($f,$len){while($len>0&&!feof($f)){$s=fread($f,min(65536,$len));if(!$s)break;echo $s;$len-=strlen($s);}}
