"""Anthropic Messages transport and configuration. Requests are built by pilot.modelcall."""

from __future__ import annotations

import json
import math
import os
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field, replace

from .store import PilotError
from . import usage as billing

MODEL = "claude-sonnet-5-5"
DEFAULT_MAX_OUTPUT_TOKENS = 12000


def incomplete_response(response, max_tokens):
    """A response that did not end normally is never used. Say why and what to change."""
    reason = response.get('stop_reason') if isinstance(response, dict) else None
    if reason == 'max_tokens':
        message = (
            f'모델 응답이 출력 상한 {max_tokens}토큰에서 잘려 결과를 채택하지 않았습니다(사용량·비용은 기록됨). '
            '.env의 KHMP_LLM_MAX_OUTPUT_TOKENS를 올리고 컨테이너를 재생성(docker compose up -d --force-recreate)한 뒤 재시도하세요. '
            'LLM 사용량 화면의 운영 최대 출력 토큰이나 실행별 출력 상한이 더 낮으면 그 값이 적용됩니다.'
        )
    else:
        message = (
            f'모델 응답이 정상 종료되지 않아(stop_reason={reason}) 결과를 채택하지 않았습니다(사용량·비용은 기록됨).'
        )
    return PilotError(message, 'incomplete_response', 422)


@dataclass
class Config:
    key: str = field(default="", repr=False)
    model: str = MODEL
    endpoint: str = "https://api.anthropic.com/v1/messages"
    api_version: str = "2026-10-21"
    budget: float = 0.0
    input_rate: float = 2.0
    output_rate: float = 10.0
    # 2026-11-14 실제 원장 최대 출력 8,875토큰(AG04)에 약 35% 여유. AG01은 6,000에서 잘린 기록이 있다.
    max_tokens: int = DEFAULT_MAX_OUTPUT_TOKENS
    cache_read_rate: float = 0.1
    cache_write_5m_rate: float = 2.5
    cache_write_1h_rate: float = 4.0
    # v2 AG01~AG05: put the evidence block first and cache it across stages (KHMP_LLM_PROMPT_CACHE=1).
    # Off by default until a real five-stage run confirms quality and cache reads.
    prompt_cache: bool = False

    @classmethod
    def environment(cls):
        try:
            config = cls(
                key=os.environ.get("ANTHROPIC_API_KEY", ""),
                model=os.environ.get("KHMP_LLM_MODEL", MODEL),
                endpoint=os.environ.get("KHMP_LLM_ENDPOINT", "https://api.anthropic.com/v1/messages"),
                api_version=os.environ.get("KHMP_LLM_API_VERSION", "2026-10-21"),
                budget=float(os.environ.get("KHMP_LLM_BUDGET_USD", "0")),
                input_rate=float(os.environ.get("KHMP_LLM_INPUT_USD_PER_MTOK", "2")),
                output_rate=float(os.environ.get("KHMP_LLM_OUTPUT_USD_PER_MTOK", "10")),
                cache_read_rate=float(
                    os.environ.get(
                        "KHMP_LLM_CACHE_READ_USD_PER_MTOK",
                        str(float(os.environ.get("KHMP_LLM_INPUT_USD_PER_MTOK", "2")) * 0.05),
                    )
                ),
                cache_write_5m_rate=float(
                    os.environ.get(
                        "KHMP_LLM_CACHE_WRITE_5M_USD_PER_MTOK",
                        str(float(os.environ.get("KHMP_LLM_INPUT_USD_PER_MTOK", "2")) * 1.25),
                    )
                ),
                cache_write_1h_rate=float(
                    os.environ.get(
                        "KHMP_LLM_CACHE_WRITE_1H_USD_PER_MTOK",
                        str(float(os.environ.get("KHMP_LLM_INPUT_USD_PER_MTOK", "2")) * 2),
                    )
                ),
                max_tokens=int(os.environ.get("KHMP_LLM_MAX_OUTPUT_TOKENS", str(DEFAULT_MAX_OUTPUT_TOKENS))),
                prompt_cache=os.environ.get("KHMP_LLM_PROMPT_CACHE", "0").strip().lower() in {"1", "true", "yes", "on"},
            )
        except ValueError:
            raise PilotError("API 예산·단가 설정은 숫자여야 합니다.", "invalid_llm_config", 503)
        for value in [config.budget, config.input_rate, config.output_rate]:
            if not math.isfinite(value) or value < 0:
                raise PilotError("API 예산·단가에 유효한 음이 아닌 값을 설정하세요.", "invalid_llm_config", 503)
        config.validate()
        return config

    def validate(self):
        billing.money(self.budget, limit=True)
        billing.rate_snapshot(self)
        if (
            isinstance(self.max_tokens, bool)
            or not isinstance(self.max_tokens, int)
            or not 128 <= self.max_tokens <= 128000
        ):
            raise PilotError('최대 출력 토큰은 128~128000 범위여야 합니다.', 'invalid_llm_config', 503)

    def public(self):
        return {
            "provider": "Anthropic",
            "model": self.model,
            "key_configured": bool(self.key),
            "budget_usd": self.budget,
            "ready": bool(self.key) and self.budget > 0,
            "api_version": self.api_version,
            "message": "사용 가능"
            if self.key and self.budget > 0
            else "API 키와 호출 예산을 로컬 환경변수에 설정하세요.",
        }


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise PilotError("API 리디렉션을 차단했습니다. 승인된 주소를 직접 설정하세요.", "api_redirect", 502)


def post(config: Config, payload: dict, timeout: int = 90) -> tuple[dict, str | None]:
    if os.environ.get("KHMP_EXECUTION_MODE") != "research":
        raise PilotError("외부 모델은 연구 환경에서만 사용할 수 있습니다.", "external_disabled", 403)
    parsed = urllib.parse.urlparse(config.endpoint)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
    ):
        raise PilotError("API 주소는 인증정보·쿼리가 없는 승인 HTTPS 주소여야 합니다.", "invalid_endpoint", 503)
    request = urllib.request.Request(
        config.endpoint,
        data=json.dumps(payload, ensure_ascii=False).encode(),
        method="POST",
        headers={"x-api-key": config.key, "anthropic-version": config.api_version, "content-type": "application/json"},
    )
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=timeout) as response:
            raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise PilotError("API 응답 크기 제한을 초과했습니다.", "api_response_too_large", 502)
            return json.loads(raw), response.headers.get("request-id")
    except urllib.error.HTTPError as exc:
        error = PilotError(f"Anthropic API HTTP {exc.code}. 설정·할당량을 확인하세요.", f"api_http_{exc.code}", 502)
        error.retryable = exc.code in {429, 500, 502, 503, 529}
        error.request_id = exc.headers.get("request-id")
        exc.close()
        raise error
    except (urllib.error.URLError, TimeoutError):
        error = PilotError("API 연결 또는 응답 시간이 초과되었습니다.", "api_connection", 502)
        error.retryable = True
        raise error
    except json.JSONDecodeError:
        raise PilotError("API가 JSON 응답을 반환하지 않았습니다.", "api_invalid_json", 502)


def count_tokens(config: Config, payload: dict) -> int:
    count_payload = {k: payload[k] for k in ['model', 'messages', 'system', 'output_config']}
    response, _ = post(replace(config, endpoint=config.endpoint.rstrip('/') + '/count_tokens'), count_payload)
    count = response.get('input_tokens') if isinstance(response, dict) else None
    if isinstance(count, bool) or not isinstance(count, int) or not 0 <= count <= 1_000_000:
        raise PilotError(
            '사전 입력 토큰 수를 확인할 수 없어 유료 생성을 시작하지 않았습니다.', 'token_count_invalid', 502
        )
    return count
