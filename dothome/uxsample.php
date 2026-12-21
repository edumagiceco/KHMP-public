<?php
require_once __DIR__.'/lib/bootstrap.php';
headers_demo();demo_session();
if(!authenticated()||(!secure_request()&&!loopback_request())){http_response_code(401);exit;}
session_write_close();
$keys=['hwpx'=>['quarter.hwpx','application/hwp+zip'],'brief'=>['team3.hwpx','application/hwp+zip'],
       'xlsx'=>['quarter.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
       'pptx'=>['team3.pptx','application/vnd.openxmlformats-officedocument.presentationml.presentation']];
$key=$_GET['kind']??'';
if(!is_string($key)||!isset($keys[$key])){http_response_code(404);exit;}
[$file,$type]=$keys[$key];
binary_response(file_get_contents(__DIR__.'/lib/ux-'.$file),$type,'AI4PM-example-'.$file);
