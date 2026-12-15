<?php
declare(strict_types=1);
// config.php로 복사한 후 서버에서만 수정합니다. UTF-8, BOM 없이 저장하세요.
return [
    'db_host' => 'localhost',
    'db_port' => 3306,
    'db_name' => 'example_user',
    'db_user' => 'example_user',
    'db_password' => '',
    // 공용 웹에서는 https://로 접속합니다. 16자 이상 영문·숫자 조합을 권장합니다.
    'visitor_password' => '',
    'mode' => 'examples', // 유료 전환 시에만 api
    'openai_key' => '',
    'model' => 'gpt-6.1-terra',
    'calls_day' => 300,
    'runs_session' => 3,
];
