<?php
declare(strict_types=1);

// A release may pin a single model without changing the site's private PHP file.
// Clear the pin to use the model from config.php. An explicit non-legacy choice
// in the private config always takes precedence.
function deployment_model(string $configured): string {
    $pin = 'gpt-6.1-terra';
    return $configured === 'gpt-4.1-mini' && $pin !== '' ? $pin : $configured;
}

function prepare_model_payload(array $payload, string $model): array {
    require_demo(($payload['model'] ?? '') === $model, '모델 설정이 변경됐습니다. 새로고침 후 다시 시작하세요.', 409);
    if (!preg_match('/^gpt-6(?:\.\d+)?-(?:terra|luna)(?:-\d{4}-\d\d-\d\d)?$/D', $model)) return $payload;
    require_demo(($payload['response_format']['type'] ?? '') === 'json_schema' &&
        ($payload['response_format']['json_schema']['strict'] ?? false) === true &&
        ($payload['store'] ?? true) === false, '구조화 출력 또는 저장 설정이 올바르지 않습니다.');
    // The shared host limits the time per HTTP request. No tools are required.
    $payload['reasoning_effort'] = 'none';
    foreach ($payload['messages'] as &$message) {
        if ($message['role'] === 'system') $message['role'] = 'developer';
    }
    unset($message);
    return $payload;
}

function validated_model_response(array $obj, string $model): array {
    require_demo(empty($obj['choices'][0]['message']['refusal']), '모델이 요청을 거절해 결과를 보류했습니다.', 422);
    $actual = $obj['model'] ?? '';
    if (str_starts_with($model,'gpt-6')) {
        $dated=preg_match('/-\d{4}-\d\d-\d\d$/D',$model)===1;
        require_demo(is_string($actual) && ($actual===$model || (!$dated && preg_match('/^'.preg_quote($model,'/').'-\d{4}-\d\d-\d\d$/D',$actual) === 1)),
            '응답 모델을 확인하지 못해 결과를 보류했습니다.',502);
    }
    if (PHP_SAPI !== 'cli' && !headers_sent() && is_string($actual) && preg_match('/^gpt-[a-zA-Z0-9._-]+$/D',$actual)) {
        header('X-AI4PM-Model: '.$actual);
        $usage=$obj['usage']??[];
        if (isset($usage['prompt_tokens'],$usage['completion_tokens'])) {
            header('X-AI4PM-Input: '.(int)$usage['prompt_tokens']);
            header('X-AI4PM-Output: '.(int)$usage['completion_tokens']);
            header('X-AI4PM-Cached: '.(int)($usage['prompt_tokens_details']['cached_tokens']??0));
        }
    }
    return $obj;
}

// Short-lived per-session reuse of a TLS-verified OpenAI connection address.
// HTTPS still connects by name with full certificate and hostname verification.
function ai4pm_dispatch($handle) {
    if (!($handle instanceof CurlHandle)) return curl_exec($handle);
    $cached=$_SESSION['ai4pm_openai_dns']??[];
    $reuse=($cached['until']??0)>time() &&
        filter_var($cached['address']??'',FILTER_VALIDATE_IP,FILTER_FLAG_IPV4|FILTER_FLAG_NO_PRIV_RANGE|FILTER_FLAG_NO_RES_RANGE);
    if($reuse)curl_setopt($handle,CURLOPT_RESOLVE,['api.openai.com:443:'.$cached['address']]);
    $begin=microtime(true);
    $body=curl_exec($handle);
    if($body===false&&curl_getinfo($handle,CURLINFO_REQUEST_SIZE)===0&&
        in_array(curl_errno($handle),[CURLE_COULDNT_RESOLVE_HOST,CURLE_COULDNT_CONNECT],true)){
        // A DNS/connection failure with no HTTP request sent can be retried once.
        // Never retry timeouts, HTTP errors or interrupted responses automatically.
        unset($_SESSION['ai4pm_openai_dns']);
        $seconds=(int)floor(24-(microtime(true)-$begin));
        if($seconds>=6){
            curl_setopt($handle,CURLOPT_RESOLVE,['-api.openai.com:443']);
            curl_setopt($handle,CURLOPT_TIMEOUT,$seconds);
            $body=curl_exec($handle);
            $reuse=false;
        }
    }
    if(!$reuse && $body!==false && curl_getinfo($handle,CURLINFO_RESPONSE_CODE)===200 &&
        curl_getinfo($handle,CURLINFO_EFFECTIVE_URL)==='https://api.openai.com/v1/chat/completions'){
        $ip=curl_getinfo($handle,CURLINFO_PRIMARY_IP);
        if(filter_var($ip,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4|FILTER_FLAG_NO_PRIV_RANGE|FILTER_FLAG_NO_RES_RANGE))
            $_SESSION['ai4pm_openai_dns']=['address'=>$ip,'until'=>time()+180];
    }
    return $body;
}
