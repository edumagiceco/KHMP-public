"""Local LLM (OpenAI-compatible chat completions on the operator's own network) and provider selection.

Three providers: 'terra' (ChatGPT subscription), 'anthropic' (paid, Claude Sonnet 5.5) and 'local' (no charge, e.g. Qwen on a LAN GPU server).
The operator picks one in the usage screen. Each new v2 run pins the provider active at creation, so a run
never mixes models. Connection details (address, model, key) come only from .env.

Separation rules:
- The local key goes only to the local endpoint, the Anthropic key only to Anthropic. Neither config reads
  the other's key variable.
- Local calls never reserve, settle or hold the Anthropic cost ledger. They are recorded in the run's
  request/response artifacts and model record instead.
- The local endpoint must be http(s) on loopback, a private address or host.docker.internal; no
  credentials or query in the URL, and redirects are refused.
"""

from __future__ import annotations

import ipaddress
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field

from .store import PilotError, Store, now

PROVIDERS = ('terra', 'anthropic', 'local')
LABELS = {
    'terra': 'GPT-6.1 Terra (ChatGPT 구독)',
    'anthropic': 'Anthropic (Claude Sonnet 5.5, 유료)',
    'local': '로컬 LLM (무료, 내부망)',
}
LOCAL_HOSTNAMES = {'localhost', 'host.docker.internal'}


@dataclass
class LocalConfig:
    endpoint: str = ''
    model: str = ''
    key: str = field(default='', repr=False)
    timeout: int = 900
    reasoning_effort: str = 'none'

    @classmethod
    def environment(cls):
        try:
            timeout = int(os.environ.get('KHMP_LOCAL_LLM_TIMEOUT', '900'))
        except ValueError:
            raise PilotError('KHMP_LOCAL_LLM_TIMEOUT은 초 단위 정수여야 합니다.', 'invalid_local_llm_config', 503)
        return cls(
            endpoint=os.environ.get('KHMP_LOCAL_LLM_ENDPOINT', '').strip().rstrip('/'),
            model=os.environ.get('KHMP_LOCAL_LLM_MODEL', '').strip(),
            key=os.environ.get('KHMP_LOCAL_LLM_API_KEY', '').strip(),
            timeout=timeout,
            reasoning_effort=os.environ.get('KHMP_LOCAL_LLM_REASONING', 'none').strip() or 'none',
        )

    @property
    def configured(self):
        return bool(self.endpoint and self.model)

    def validate(self):
        if not self.configured:
            raise PilotError(
                '로컬 LLM 주소(KHMP_LOCAL_LLM_ENDPOINT)와 모델(KHMP_LOCAL_LLM_MODEL)을 .env에 설정하세요.',
                'local_llm_not_configured',
                503,
            )
        check_endpoint(self.endpoint)
        if not 30 <= self.timeout <= 7200:
            raise PilotError('로컬 LLM 응답 대기 시간은 30~7200초여야 합니다.', 'invalid_local_llm_config', 503)
        if self.reasoning_effort not in {'none', 'low', 'medium', 'high'}:
            raise PilotError(
                'KHMP_LOCAL_LLM_REASONING은 none·low·medium·high 중 하나입니다.', 'invalid_local_llm_config', 503
            )

    def host(self):
        parsed = urllib.parse.urlparse(self.endpoint)
        return f'{parsed.hostname}:{parsed.port}' if parsed.port else (parsed.hostname or '')

    def public(self):
        return {
            'configured': self.configured,
            'model': self.model or None,
            'host': self.host() or None,
            'key_configured': bool(self.key),
            'timeout_seconds': self.timeout,
            'reasoning_effort': self.reasoning_effort,
        }


def check_endpoint(endpoint):
    parsed = urllib.parse.urlparse(endpoint)
    host = parsed.hostname or ''
    local = host in LOCAL_HOSTNAMES
    if not local:
        try:
            ip = ipaddress.ip_address(host)
            local = ip.is_private or ip.is_loopback
        except ValueError:
            local = False
    if (
        parsed.scheme not in {'http', 'https'}
        or not local
        or parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
    ):
        raise PilotError(
            '로컬 LLM 주소는 인증정보·쿼리가 없는 내부망(사설 IP·localhost·host.docker.internal) 주소여야 합니다.',
            'invalid_local_endpoint',
            503,
        )


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise PilotError('로컬 LLM 리디렉션을 차단했습니다. 주소를 직접 설정하세요.', 'local_llm_redirect', 502)


def post(config: LocalConfig, payload: dict) -> dict:
    """POST {endpoint}/chat/completions with the local key only. Returns the parsed JSON body."""
    if os.environ.get('KHMP_EXECUTION_MODE', 'internal') not in ('internal', 'research'):
        raise PilotError('이 실행 환경에서는 모델을 호출할 수 없습니다.', 'model_disabled', 403)
    config.validate()
    headers = {'content-type': 'application/json'}
    if config.key:
        headers['authorization'] = 'Bearer ' + config.key
    request = urllib.request.Request(
        config.endpoint + '/chat/completions',
        data=json.dumps(payload, ensure_ascii=False).encode(),
        method='POST',
        headers=headers,
    )
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=config.timeout) as response:
            raw = response.read(8_000_001)
            if len(raw) > 8_000_000:
                raise PilotError('로컬 LLM 응답 크기 제한을 초과했습니다.', 'local_llm_response_too_large', 502)
            return json.loads(raw)
    except urllib.error.HTTPError as exc:
        code = exc.code
        detail = server_message(exc)
        exc.close()
        hint = ' KHMP_LOCAL_LLM_API_KEY를 확인하세요.' if code in {401, 403} else ''
        raise PilotError(
            f'로컬 LLM HTTP {code}.{hint}' + (f' 서버 응답: {detail}' if detail else ''), f'local_llm_http_{code}', 502
        )
    except (urllib.error.URLError, TimeoutError, ConnectionError):
        raise PilotError(
            '로컬 LLM에 연결하지 못했거나 응답 시간이 초과되었습니다. 서버·터널과 KHMP_LOCAL_LLM_TIMEOUT을 확인하세요.',
            'local_llm_connection',
            502,
        )
    except json.JSONDecodeError:
        raise PilotError('로컬 LLM이 JSON 응답을 반환하지 않았습니다.', 'local_llm_invalid_json', 502)


def server_message(exc) -> str:
    """A short, single-line excerpt of the server's error body (its error.message when it is JSON)."""
    try:
        raw = exc.read(4000).decode('utf-8', 'replace')
    except Exception:
        return ''
    try:
        body = json.loads(raw)
        error = body.get('error') if isinstance(body, dict) else None
        raw = error.get('message', '') if isinstance(error, dict) else str(error or body.get('detail') or raw)
    except (ValueError, AttributeError):
        pass
    return ' '.join(raw.split())[:300]


def health(config: LocalConfig) -> dict:
    """Ask the server which models it serves (GET {endpoint}/models). Never raises."""
    if os.environ.get('KHMP_EXECUTION_MODE', 'internal') not in ('internal', 'research'):
        return {'reachable': False, 'message': '모델 연결이 차단된 실행 환경입니다.'}
    if not config.configured:
        return {'reachable': False, 'message': '로컬 LLM 주소·모델이 설정되지 않았습니다.'}
    try:
        check_endpoint(config.endpoint)
        headers = {'authorization': 'Bearer ' + config.key} if config.key else {}
        request = urllib.request.Request(config.endpoint + '/models', headers=headers)
        with urllib.request.build_opener(NoRedirect).open(request, timeout=5) as response:
            body = json.loads(response.read(200_000))
        models = [m.get('id') for m in body.get('data', []) if isinstance(m, dict)]
        found = config.model in models
        if found:
            message = '연결됨'
        elif not models:
            message = '서버는 응답하지만 올라와 있는 모델이 없습니다(모델 로드 실패·대기). 서버 상태를 확인하세요.'
        else:
            message = f'서버에 {config.model} 모델이 없습니다(있는 모델: {", ".join(map(str, models[:3]))}).'
        return {'reachable': True, 'model_available': found, 'models': models[:10], 'message': message}
    except PilotError as exc:
        return {'reachable': False, 'message': str(exc)}
    except urllib.error.HTTPError as exc:
        exc.close()
        return {'reachable': False, 'message': f'HTTP {exc.code}' + (' (키 확인)' if exc.code in {401, 403} else '')}
    except Exception:
        return {'reachable': False, 'message': '연결할 수 없습니다. 서버·터널을 확인하세요.'}


def default_provider():
    value = os.environ.get('KHMP_LLM_PROVIDER', 'terra').strip().lower() or 'terra'
    if value not in PROVIDERS:
        raise PilotError('KHMP_LLM_PROVIDER는 terra, anthropic 또는 local이어야 합니다.', 'invalid_llm_provider', 503)
    return value


def _settings(store: Store) -> dict:
    # The table is part of the store schema (Store.__init__ creates it).
    with store.connect() as conn:
        return dict(conn.execute('SELECT * FROM llm_provider_settings WHERE id=1').fetchone())


def active_in(conn) -> str:
    """active() on an open connection (no schema change inside a caller's transaction)."""
    if not conn.execute("SELECT 1 FROM sqlite_master WHERE name='llm_provider_settings'").fetchone():
        return default_provider()
    row = conn.execute('SELECT provider FROM llm_provider_settings WHERE id=1').fetchone()
    return (row[0] if row else None) or default_provider()


def active(store: Store) -> str:
    """The provider new runs will pin: the operator's choice, else KHMP_LLM_PROVIDER, else terra."""
    return _settings(store)['provider'] or default_provider()


def select(store: Store, payload: dict) -> dict:
    if not isinstance(payload, dict) or set(payload) != {'provider', 'operator', 'reason', 'expected_revision'}:
        raise PilotError('공급자·변경자·이유·현재 설정 버전을 보내세요.', 'invalid_llm_provider_change')
    provider, operator, reason = payload['provider'], payload['operator'], payload['reason']
    if provider not in PROVIDERS:
        raise PilotError('terra, anthropic 또는 local 중에서 고르세요.', 'invalid_llm_provider')
    if not isinstance(operator, str) or not operator.strip() or len(operator) > 100:
        raise PilotError('변경자를 입력하세요.', 'review_required')
    if not isinstance(reason, str) or len(reason.strip()) < 3 or len(reason) > 1000:
        raise PilotError('변경 이유(3자 이상)를 입력하세요.', 'review_required')
    if provider == 'local':
        LocalConfig.environment().validate()
    with store.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row = dict(conn.execute('SELECT * FROM llm_provider_settings WHERE id=1').fetchone())
        if payload['expected_revision'] != row['revision']:
            raise PilotError('다른 곳에서 설정이 바뀌었습니다. 새로고침하세요.', 'llm_provider_conflict', 409)
        previous = row['provider'] or default_provider()
        conn.execute(
            'UPDATE llm_provider_settings SET provider=?,revision=revision+1,updated_at=?,updated_by=?,change_reason=? WHERE id=1',
            (provider, now(), operator.strip(), reason.strip()),
        )
        store.event(
            'llm_provider_changed',
            'llm',
            {'from': previous, 'to': provider, 'operator': operator.strip(), 'reason': reason.strip()},
            conn,
        )
    return status(store)


def identity(provider: str) -> dict:
    """What fixes a run's model environment: compared by evaluation groups and interview preparations."""
    if provider == 'terra':
        from .terra import MODEL

        return {'provider': 'terra', 'model': MODEL, 'endpoint': 'codex-cli', 'api_version': 'chatgpt-subscription'}
    if provider not in PROVIDERS:
        raise PilotError('지원하지 않는 공급자입니다.', 'unknown_llm_provider')
    if provider == 'local':
        config = LocalConfig.environment()
        return {'provider': 'local', 'model': config.model, 'endpoint': config.endpoint, 'api_version': 'openai-chat'}
    from .llm import Config

    config = Config.environment()
    return {
        'provider': 'anthropic',
        'model': config.model,
        'endpoint': config.endpoint,
        'api_version': config.api_version,
    }


def ready(provider: str, store: Store | None = None) -> bool:
    """Subscription and private model readiness. Anthropic has its own budget checks."""
    if provider == 'terra':
        from . import terra

        return (terra.writer_status(store) if store is not None else terra.status()) == "ChatGPT 인증됨"
    if provider == 'local':
        try:
            LocalConfig.environment().validate()
        except PilotError:
            return False
        if store is not None:
            with store.connect() as conn:
                return not conn.execute('SELECT paused FROM llm_budget_settings WHERE id=1').fetchone()[0]
        return True
    return False  # the Anthropic side keeps its own key/budget checks


def status(store: Store, probe=False, *, allow_subscription=False) -> dict:
    from . import terra

    row = _settings(store)
    local = LocalConfig.environment()
    result = {
        'active': row['provider'] or default_provider(),
        'default': default_provider(),
        'revision': row['revision'],
        'updated_at': row['updated_at'],
        'updated_by': row['updated_by'],
        'change_reason': row['change_reason'],
        'labels': LABELS,
        'local': local.public(),
        'terra': terra.writer_status(store) if allow_subscription else '로컬 접속 전용',
    }
    if probe:
        result['local']['health'] = health(local)
    return result
