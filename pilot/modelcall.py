"""One structured JSON request to the selected model provider, with provider-specific authentication and accounting.

Restored from the deleted v2 provider (Git c2e4eda) without its v2 run/attempt machinery:
- Terra: ChatGPT subscription in a temporary, read-only Codex session, no API key fallback.
- Anthropic: provider token count → conservative reservation → dispatch → settle (same ledger as before),
  a simple `result_json` wire envelope with the full schema enforced by the caller, prompt caching on the
  large stable blocks when KHMP_LLM_PROMPT_CACHE=1.
- Local LLM: OpenAI-compatible chat completion; no charge, but the operator pause switch and output cap apply.
The provider is the one selected on the usage screen at the time of the call (local_llm.active).
"""

from __future__ import annotations

import base64
import json
import os
import re
import time
from decimal import ROUND_CEILING, Decimal

from . import llm, local_llm
from . import usage as billing
from .store import PilotError, Store

THINK = re.compile(r'<think>.*?</think>', re.S)
ENVELOPE = {
    'type': 'object',
    'properties': {'result_json': {'type': 'string'}},
    'required': ['result_json'],
    'additionalProperties': False,
}


def _parse(text: str) -> dict:
    text = THINK.sub('', text or '').strip()
    if text.startswith('```'):
        text = text.strip('`').removeprefix('json').strip()
    try:
        value = json.loads(text)
    except ValueError as exc:
        raise PilotError('모델 응답을 JSON으로 읽을 수 없습니다.', 'invalid_model_output', 422) from exc
    if isinstance(value, dict) and isinstance(value.get('result_json'), str):
        return _parse(value['result_json'])
    if not isinstance(value, dict):
        raise PilotError('모델 응답이 JSON 객체가 아닙니다.', 'invalid_model_output', 422)
    return value


def request_json(
    store: Store,
    run_id: str,
    stage: str,
    system: str,
    blocks: list[dict],
    schema: dict,
    *,
    max_tokens: int = 8000,
    provider: str | None = None,
    transport=None,
    timeout: int = 300,
    stage_instruction: str | None = None,
    config=None,
    token_counter=None,
) -> tuple[dict, dict, dict]:
    """blocks: [{'text': str, 'cache': bool}]. Returns (parsed result, call metadata, request payload).

    With stage_instruction, the system prompt stays identical across stages and the stage's task and JSON
    contract go in a final user block, so the shared input blocks before it can be read from the prompt cache.
    """
    provider = provider or local_llm.active(store)
    if provider == 'terra':
        from . import terra

        return terra.writer_request(store, run_id, stage, system, blocks, schema, stage_instruction, timeout, transport)
    contract = '출력: result_json 문자열 안에 다음 JSON 계약의 객체 하나를 직렬화한다.\n' + json.dumps(
        schema, ensure_ascii=False
    )
    if stage_instruction is not None:
        instruction = system
        blocks = blocks + [{'text': '이번 단계 작업:\n' + stage_instruction + '\n\n' + contract}]
    else:
        instruction = system + '\n\n' + contract
    if provider == 'local':
        response = _local(store, run_id, stage, instruction, blocks, max_tokens, transport)
    elif provider == 'anthropic':
        response = _anthropic(
            store, run_id, stage, instruction, blocks, max_tokens, transport, timeout, config, token_counter
        )
    else:
        raise PilotError(f'알 수 없는 공급자입니다: {provider}', 'unknown_llm_provider', 400)
    from jsonschema import Draft202012Validator

    try:
        json.dumps(response[0], allow_nan=False)
    except (TypeError, ValueError):
        raise PilotError("응답 수치가 유효하지 않습니다.", "invalid_model_output", 422) from None
    if not Draft202012Validator(schema).is_valid(response[0]):
        raise PilotError("모델의 응답 항목이 요청한 형식과 다릅니다.", "invalid_model_output", 422)
    return response


def _anthropic(store, run_id, stage, system, blocks, max_tokens, transport, timeout, config=None, token_counter=None):
    config = config or llm.Config.environment()
    if not config.key:
        raise PilotError('ANTHROPIC_API_KEY를 .env에 설정하세요.', 'api_key_missing', 503)
    if config.model != llm.MODEL:
        raise PilotError('승인된 모델(claude-sonnet-5-5)만 사용합니다.', 'model_not_approved', 503)
    with store.connect() as conn:
        policy = billing.policy(conn, config)
    billing.require_available(policy)
    content = []
    for block in blocks:
        if 'image_png' in block:
            # 그림 판독(정광 전망표 그림): PNG를 base64로 싣는다.
            data = base64.b64encode(block['image_png']).decode()
            content.append({'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': data}})
            continue
        part = {'type': 'text', 'text': block['text']}
        if block.get('cache') and config.prompt_cache:
            part['cache_control'] = {'type': 'ephemeral'}
        content.append(part)
    payload = {
        'model': config.model,
        'max_tokens': min(max_tokens, policy['effective_max_output_tokens']),
        'system': system,
        'messages': [{'role': 'user', 'content': content}],
        'output_config': {'effort': 'medium', 'format': {'type': 'json_schema', 'schema': ENVELOPE}},
    }
    size = len(json.dumps(payload, ensure_ascii=False).encode())
    if size > 400_000:
        raise PilotError('모델에 보낼 입력이 크기 제한을 넘었습니다.', 'context_too_large', 422)
    is_live = transport is None
    if token_counter is not None:
        estimated = token_counter(config, payload)
    elif is_live:
        estimated = llm.count_tokens(config, payload)
    else:
        estimated = max(1, size // 3)
    rates = billing.rate_snapshot(config)
    ceiling = max(size // 2 + 4096, estimated + 4096)
    reserved = int(
        (
            (
                Decimal(ceiling) * max(Decimal(v) for k, v in rates.items() if k != 'output')
                + Decimal(payload['max_tokens']) * Decimal(rates['output'])
            )
            * 1000
        ).to_integral_value(rounding=ROUND_CEILING)
    )
    send = transport or (lambda c, p: llm.post(c, p, timeout=timeout))
    attempts = []
    for attempt in range(3):
        call_id = billing.reserve_call(
            store,
            config,
            run_id,
            reserved,
            estimate=estimated,
            input_ceiling=ceiling,
            output_ceiling=payload['max_tokens'],
            rates=rates,
            attempt=attempt + 1,
            stage=stage,
            basis='provider_count_plus_conservative_bound' if is_live else 'synthetic_transport',
        )
        attempts.append(call_id)
        started = time.monotonic()
        try:
            billing.dispatch(store, config, call_id)
            response, request_id = send(config, payload)
            if not isinstance(response, dict):
                raise PilotError('모델 응답 형식이 유효하지 않습니다.', 'invalid_model_response', 502)
            response_model = response.get('model', config.model if not is_live else None)
            if response_model != config.model:
                billing.fail(store, call_id, 'response_model_mismatch', request_id, safety=True)
                raise PilotError(
                    '응답 모델의 단가를 확인할 수 없어 호출을 중지했습니다.', 'response_model_mismatch', 502
                )
            actual = billing.settle(store, call_id, response.get('usage'), request_id)
            if response.get('stop_reason') != 'end_turn':
                raise llm.incomplete_response(response, payload['max_tokens'])
            text = ''.join(b.get('text', '') for b in response.get('content', []) if b.get('type') == 'text')
            result = _parse(text)
            return (
                result,
                {
                    'provider': 'anthropic',
                    'model': response_model,
                    'request_id': request_id,
                    'call_ids': attempts,
                    'usage': response.get('usage'),
                    'cost_usd': billing.usd(actual),
                    'seconds': round(time.monotonic() - started, 2),
                    'estimated_input_tokens': estimated,
                    'live_api': is_live,
                    'prompt_cache': config.prompt_cache,
                },
                payload,
            )
        except Exception as exc:
            code = exc.code if isinstance(exc, PilotError) else 'api_unexpected_error'
            if code not in {'response_model_mismatch'}:
                billing.fail(store, call_id, code, getattr(exc, 'request_id', None))
            if getattr(exc, 'retryable', False) and attempt < 2:
                time.sleep(min(2**attempt, 4))
                continue
            if isinstance(exc, PilotError):
                raise
            raise PilotError('모델 호출 중 오류가 발생했습니다. 비용 미확정 예약은 유지됩니다.', code, 502) from exc
    raise PilotError('모델 호출에 실패했습니다.', 'api_failed', 502)


def _local(store, run_id, stage, system, blocks, max_tokens, transport):
    if any('image_png' in b for b in blocks):
        raise PilotError(
            '로컬 LLM 경로는 그림 판독을 지원하지 않습니다. Anthropic으로 실행하세요.', 'local_llm_no_image', 400
        )
    config = local_llm.LocalConfig.environment()
    config.validate()
    with store.connect() as conn:
        policy = billing.policy(conn, llm.Config.environment())
    if policy['paused']:
        raise PilotError('LLM 호출이 일시중지되어 있습니다. 사용량 화면에서 해제하세요.', 'local_llm_paused', 409)
    payload = {
        'model': config.model,
        'max_tokens': min(max_tokens, policy['effective_max_output_tokens']),
        'messages': [
            {'role': 'system', 'content': system + '\nJSON 객체 하나만 출력한다.'},
            {'role': 'user', 'content': '\n\n'.join(b['text'] for b in blocks if 'text' in b)},
        ],
        'response_format': {'type': 'json_object'},
        'reasoning_effort': config.reasoning_effort,
    }
    started = time.monotonic()
    response = (transport or local_llm.post)(config, payload)
    seconds = round(time.monotonic() - started, 2)
    if not isinstance(response, dict) or response.get('model') != config.model:
        raise PilotError('로컬 LLM 응답 모델이 설정과 다릅니다.', 'response_model_mismatch', 502)
    choice = (response.get('choices') or [{}])[0]
    if choice.get('finish_reason') != 'stop':
        raise PilotError(
            f"로컬 LLM 응답이 정상 종료되지 않았습니다(finish_reason={choice.get('finish_reason')}).",
            'incomplete_response',
            422,
        )
    result = _parse((choice.get('message') or {}).get('content') or '')
    store.event('local_llm_call', run_id, {'stage': stage, 'seconds': seconds, 'model': config.model})
    return (
        result,
        {
            'provider': 'local',
            'model': config.model,
            'endpoint_host': config.host(),
            'request_id': response.get('id') or 'local-' + os.urandom(6).hex(),
            'usage': response.get('usage'),
            'cost_usd': 0,
            'seconds': seconds,
            'live_api': transport is None,
        },
        payload,
    )
