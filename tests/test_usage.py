import json
import os
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import test_pipeline as fixtures
from pilot import usage
from pilot.llm import Config, count_tokens
from pilot.modelcall import request_json
from pilot.store import PilotError, Store, json_text


class UsageTests(fixtures.Fixture):
    def config(self):
        return Config(key='synthetic-key', budget=1)

    def reserve(self, amount='.05', run='test-run', **kwargs):
        config = self.config()
        return usage.reserve_call(
            self.store,
            config,
            run,
            usage.money(amount),
            rates=usage.rate_snapshot(config),
            input_ceiling=10000,
            output_ceiling=6000,
            **kwargs,
        )

    def settings(self, **kwargs):
        revision = usage.summary(self.store, self.config())['settings']['revision']
        data = {
            'limit_usd': None,
            'per_call_limit_usd': None,
            'max_output_tokens': None,
            'paused': False,
            'expected_revision': revision,
            'operator': 'Synthetic operator',
            'reason': 'Synthetic policy test',
        }
        data.update(kwargs)
        return usage.settings_update(self.store, self.config(), data)

    def test_actual_usage_cache_accounting_and_daily_kst(self):
        cid = self.reserve()
        usage.dispatch(self.store, self.config(), cid)
        amount = usage.settle(
            self.store,
            cid,
            {
                'input_tokens': 100,
                'output_tokens': 200,
                'cache_read_input_tokens': 50,
                'cache_creation_input_tokens': 30,
                'cache_creation': {'ephemeral_5m_input_tokens': 10, 'ephemeral_1h_input_tokens': 20},
            },
            'synthetic-request',
        )
        self.assertEqual(amount, 2_310_000)
        with self.store.connect() as conn:
            conn.execute("UPDATE api_calls SET created_at='2026-11-12T15:30:00+00:00' WHERE id=?", (cid,))
        result = usage.summary(self.store, self.config())
        self.assertEqual(result['totals']['tokens']['total_tokens'], 380)
        self.assertEqual(result['totals']['tokens']['total_input_tokens'], 180)
        self.assertEqual(result['totals']['pending_nano'], 0)
        self.assertEqual(result['settings']['remaining_nano'], 1_000_000_000 - amount)
        self.assertEqual(result['daily'][0]['date'], '2026-11-13')

    def test_concurrent_reservations_cannot_overbook_exact_limit(self):
        config = Config(budget=0.1)

        def worker(i):
            try:
                return usage.reserve_call(self.store, config, 'parallel', 25_000_000)
            except PilotError:
                return None

        with ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(worker, range(12)))
        self.assertEqual(sum(r is not None for r in results), 4)
        result = usage.summary(self.store, config)
        self.assertEqual(result['totals']['committed_nano'], 100_000_000)
        self.assertEqual(result['settings']['remaining_nano'], 0)
        # The final admitted request may dispatch even though its own reservation filled the budget.
        usage.dispatch(self.store, config, next(r for r in results if r))

    def test_integer_money_and_invalid_amounts(self):
        self.assertEqual(usage.money('0.0000000001'), 1)
        self.assertEqual(usage.money('0.0000000001', limit=True), 0)
        for invalid in [-1, 'NaN', 'Infinity', True, '1e20']:
            self.assertCode('invalid_budget', usage.money, invalid)

    def test_policy_limits_pause_revision_and_env_ceiling(self):
        result = self.settings(limit_usd='.2', per_call_limit_usd='.03', max_output_tokens=512)
        self.assertEqual(result['settings']['effective_limit_nano'], 200_000_000)
        self.assertCode(
            'per_call_limit', usage.reserve_call, self.store, self.config(), 'test', 40_000_000, output_ceiling=512
        )
        self.assertCode(
            'settings_changed', usage.reserve_call, self.store, self.config(), 'test', 20_000_000, output_ceiling=1024
        )
        cid = usage.reserve_call(self.store, self.config(), 'test', 20_000_000, output_ceiling=512)
        self.assertCode('below_committed_budget', self.settings, limit_usd='.01')
        self.assertCode('above_admin_budget', self.settings, limit_usd='2')
        self.assertCode('settings_conflict', self.settings, expected_revision=0)
        self.settings(paused=True)
        self.assertCode('paused', self.reserve, '.01')
        self.assertCode('policy_changed', usage.dispatch, self.store, self.config(), cid)
        result = usage.summary(self.store, self.config())
        self.assertEqual(result['totals']['committed_nano'], 0)
        self.assertEqual(result['totals']['cancelled_calls'], 1)
        self.assertEqual(result['totals']['usage_unknown_calls'], 0)

    def test_unknown_response_keeps_reserve_after_restart(self):
        cid = self.reserve('.2')
        usage.dispatch(self.store, self.config(), cid)
        usage.fail(self.store, cid, 'api_connection')
        restarted = Store(self.root, self.store.state)
        result = usage.summary(restarted, self.config())
        self.assertEqual(result['totals']['uncertain_nano'], 200_000_000)
        self.assertEqual(result['totals']['usage_unknown_calls'], 1)
        self.assertIsNone(result['calls'][0]['tokens']['input_tokens'])
        self.assertCode('budget_exceeded', self.reserve, '.9')

    def test_missing_or_invalid_usage_holds_funds_and_stops(self):
        cid = self.reserve('.2')
        self.assertCode('invalid_usage', usage.settle, self.store, cid, {'input_tokens': True, 'output_tokens': 10})
        result = usage.summary(self.store, self.config())
        self.assertEqual(result['totals']['uncertain_nano'], 200_000_000)
        self.assertEqual(result['settings']['blocked_reason'], 'safety_hold')
        self.settings(paused=False)
        self.assertCode('safety_hold', self.reserve, '.01')

    def test_reservation_overrun_records_cost_and_persistent_safety_hold(self):
        cid = self.reserve('.001')
        self.assertCode(
            'reservation_exceeded', usage.settle, self.store, cid, {'input_tokens': 1000, 'output_tokens': 100}
        )
        result = usage.summary(Store(self.root, self.store.state), self.config())
        self.assertEqual(result['totals']['observed_nano'], 3_000_000)
        self.assertEqual(result['settings']['blocked_reason'], 'safety_hold')
        self.assertCode('safety_hold', self.reserve, '.01')

    def test_known_usage_billed_even_if_output_is_invalid_and_settled_once(self):
        cid = self.reserve()
        raw = {'input_tokens': 100, 'output_tokens': 100}
        first = usage.settle(self.store, cid, raw)
        self.assertEqual(usage.settle(self.store, cid, raw), first)
        self.assertCode(
            'settlement_conflict', usage.settle, self.store, cid, {'input_tokens': 101, 'output_tokens': 100}
        )
        usage.fail(self.store, cid, 'invalid_model_output')
        result = usage.summary(self.store, self.config())
        self.assertEqual(result['calls'][0]['state'], 'completed_invalid')
        self.assertEqual(result['totals']['tokens']['total_tokens'], 200)
        self.assertEqual(result['totals']['observed_nano'], first)

    def test_rate_snapshot_and_unknown_cache_ttl_use_maximum_price(self):
        cid = self.reserve()
        actual = usage.settle(
            self.store, cid, {'input_tokens': 0, 'output_tokens': 0, 'cache_creation_input_tokens': 1000}
        )
        self.assertEqual(actual, 4_000_000)
        changed = Config(budget=1, input_rate=200, output_rate=1000)
        result = usage.summary(self.store, changed)
        self.assertEqual(result['totals']['observed_nano'], 4_000_000)
        self.assertEqual(result['totals']['tokens']['cache_write_unknown_tokens'], 1000)

    def test_legacy_cost_and_token_rows_are_not_reset(self):
        with self.store.connect() as conn:
            conn.execute(
                "INSERT INTO api_calls VALUES('legacy','old','2026-11-13T00:00:00Z','completed',.1,.00014,?,NULL,NULL)",
                (json_text({'input_tokens': 20, 'output_tokens': 10}),),
            )
        result = usage.summary(self.store, self.config())
        self.assertEqual(result['totals']['observed_nano'], 140_000)
        self.assertEqual(result['calls'][0]['tokens']['input_tokens'], 20)
        self.assertEqual(result['totals']['tokens']['total_tokens'], 30)

    def test_cached_legacy_cost_without_price_snapshot_blocks_new_calls(self):
        with self.store.connect() as conn:
            conn.execute(
                "INSERT INTO api_calls VALUES('legacy','old','2026-11-13T00:00:00Z','completed',.1,.00014,?,NULL,NULL)",
                (json_text({'input_tokens': 20, 'output_tokens': 10, 'cache_read_input_tokens': 100}),),
            )
        self.assertCode('safety_hold', self.reserve, '.01')

    def test_count_endpoint_uses_schema_and_never_max_output_argument(self):
        payload = {
            'model': 'claude-sonnet-5-5',
            'system': 'fixture',
            'messages': [{'role': 'user', 'content': 'fixture'}],
            'output_config': {'format': {'type': 'json_schema', 'schema': {'type': 'object'}}},
            'max_tokens': 6000,
        }
        with patch('pilot.llm.post', return_value=({'input_tokens': 321}, 'count-request')) as post:
            self.assertEqual(count_tokens(self.config(), payload), 321)
            cfg, body = post.call_args.args
            self.assertTrue(cfg.endpoint.endswith('/messages/count_tokens'))
            self.assertNotIn('max_tokens', body)
            self.assertEqual(body['output_config'], payload['output_config'])

    def call(self, transport, **kwargs):
        return request_json(
            self.store, 'test-run', 'agent_sections', 'system', [{'text': 'packet'}],
            {'type': 'object'}, provider='anthropic', config=self.config(), transport=transport, **kwargs,
        )  # fmt: skip

    def test_preflight_failure_and_reservation_block_prevent_generation(self):
        called = []

        def transport(c, p):
            called.append(True)
            raise AssertionError('Must not send')

        def bad_counter(c, p):
            raise PilotError('fixture count failure', 'token_count_invalid')

        self.assertCode('token_count_invalid', self.call, transport, token_counter=bad_counter)
        self.assertEqual(called, [])
        self.assertEqual(self.store.rows('SELECT count(*) AS n FROM api_calls')[0]['n'], 0)
        self.settings(limit_usd='.000001')
        self.assertCode('budget_exceeded', self.call, transport, token_counter=lambda c, p: 100)
        self.assertEqual(called, [])

    def test_output_policy_is_passed_to_model_and_retries_are_aggregated(self):
        self.settings(max_output_tokens=512)
        attempts = []

        def transport(config, payload):
            self.assertEqual(payload['max_tokens'], 512)
            attempts.append(True)
            if len(attempts) == 1:
                e = PilotError('fixture timeout', 'api_connection', 502)
                e.retryable = True
                raise e
            return {
                'model': config.model,
                'stop_reason': 'end_turn',
                'content': [{'type': 'text', 'text': json.dumps({'result_json': '{"ok": true}'})}],
                'usage': {'input_tokens': 100, 'output_tokens': 100},
            }, 'fixture'

        with patch('pilot.modelcall.time.sleep'):
            result, meta, _ = self.call(transport)
        self.assertEqual(result, {'ok': True})
        self.assertEqual(len(meta['call_ids']), 2)
        account = usage.run_summary(self.store, 'test-run')
        self.assertEqual(account['calls'], 2)
        self.assertEqual(account['tokens']['total_tokens'], 200)
        self.assertGreater(account['uncertain_nano'], 0)
        self.assertEqual(account['usage_unknown_calls'], 1)

    def test_model_mismatch_stops_without_applying_wrong_price(self):
        def transport(config, payload):
            return {'model': 'claude-sonnet-5-5-fast', 'usage': {'input_tokens': 100, 'output_tokens': 100}}, 'fixture'

        self.assertCode('response_model_mismatch', self.call, transport)
        result = usage.summary(self.store, self.config())
        self.assertEqual(result['totals']['observed_nano'], 0)
        self.assertGreater(result['totals']['uncertain_nano'], 0)
        self.assertEqual(result['settings']['blocked_reason'], 'safety_hold')

    def test_unpriced_tools_and_cache_mismatch_fail_closed(self):
        self.assertCode(
            'unpriced_usage',
            usage.parse_usage,
            {'input_tokens': 10, 'output_tokens': 10, 'server_tool_use': {'web_search_requests': 1}},
        )
        self.assertCode(
            'unpriced_usage',
            usage.parse_usage,
            {'input_tokens': 10, 'output_tokens': 10, 'server_tool_use': 'unexpected'},
        )
        self.assertCode(
            'invalid_usage',
            usage.parse_usage,
            {
                'input_tokens': 10,
                'output_tokens': 10,
                'cache_creation_input_tokens': 100,
                'cache_creation': {'ephemeral_5m_input_tokens': 90},
            },
        )
        self.assertCode(
            'unpriced_usage',
            usage.parse_usage,
            {'input_tokens': 10, 'output_tokens': 10, 'service_tier': {'unknown': 1}},
        )
        self.assertCode(
            'unpriced_usage',
            usage.parse_usage,
            {
                'input_tokens': 10,
                'output_tokens': 10,
                'cache_creation_input_tokens': 0,
                'cache_creation': {'ephemeral_unknown_input_tokens': 10},
            },
        )


class UsageHTTPTests(fixtures.HTTPTests):
    def test_usage_and_policy_api_with_secret_redaction(self):
        with patch.dict(os.environ, {'KHMP_LLM_BUDGET_USD': '1', 'ANTHROPIC_API_KEY': 'synthetic-private-key'}):
            status, body, _ = self.request('/api/llm/usage')
            self.assertEqual(status, 200)
            data = json.loads(body)
            self.assertEqual(data['settings']['admin_ceiling_usd'], 1)
            self.assertNotIn('synthetic-private-key', body.decode())
            settings = {
                'limit_usd': '.2',
                'per_call_limit_usd': '.05',
                'max_output_tokens': 1000,
                'paused': True,
                'expected_revision': 0,
                'operator': 'Test',
                'reason': 'Pause fixture calls',
            }
            status, body, _ = self.request('/api/llm/settings', settings)
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body)['settings']['blocked_reason'], 'paused')
            self.assertEqual(self.request('/api/llm/settings', settings)[0], 409)
            self.assertEqual(self.request('/api/llm/settings', settings, {'Origin': 'https://evil.test'})[0], 403)
            self.assertEqual(self.request('/api/llm/usage?limit=10000')[0], 400)
            status, body, _ = self.request('/api/status')
            self.assertFalse(json.loads(body)['llm']['ready'])
            self.assertNotIn('synthetic-private-key', body.decode())


class UnknownCostResolutionTests(fixtures.Fixture):
    """A-4 (approved 2026-11-14): an administrator records the provider-confirmed amount of a call
    whose usage never arrived. The reservation is never expired automatically."""

    config = UsageTests.config
    reserve = UsageTests.reserve

    def unknown(self, amount='.30'):
        cid = self.reserve(amount)
        usage.dispatch(self.store, self.config(), cid)
        usage.fail(self.store, cid, 'api_http_400')
        return cid

    def body(self, **changes):
        b = {
            'actual_usd': 0,
            'evidence': 'Anthropic 콘솔 Usage 화면 2026-11-13 요청 ID 대조, 청구 0건 확인(합성 시험)',
            'operator': 'admin',
            'reason': 'HTTP 400 응답은 과금되지 않음을 확인',
        }
        b.update(changes)
        return b

    def test_resolution_releases_reservation_and_keeps_record(self):
        cid = self.unknown()
        before = usage.summary(self.store, self.config())['totals']
        self.assertEqual(before['uncertain_nano'], 300_000_000)
        result = usage.resolve_unknown(self.store, cid, self.body(actual_usd='0.05'))
        self.assertEqual((result['resolved_usd'], result['released_usd']), (0.05, 0.25))
        after = usage.summary(self.store, self.config())
        t = after['totals']
        self.assertEqual((t['uncertain_nano'], t['observed_nano'], t['resolved_nano']), (0, 50_000_000, 50_000_000))
        self.assertEqual(t['committed_nano'], before['committed_nano'] - 250_000_000)
        call = after['calls'][0]
        self.assertEqual(call['state'], 'resolved_by_admin')
        self.assertEqual(call['reserved_usd'], 0.3)  # original reservation is not rewritten
        self.assertEqual(call['resolution']['previous_reserved_usd'], 0.3)
        self.assertEqual(call['error_code'], 'api_http_400')
        events = self.store.rows(
            "SELECT payload FROM audit_events WHERE event='api_unknown_cost_resolved' AND target=?", (cid,)
        )
        self.assertEqual(json.loads(events[0]['payload'])['released_nano'], 250_000_000)

    def test_resolution_is_refused_without_evidence_or_for_other_states(self):
        cid = self.unknown()
        self.assertCode(
            'resolution_evidence_required', usage.resolve_unknown, self.store, cid, self.body(evidence='짧음')
        )
        self.assertCode('invalid_resolution', usage.resolve_unknown, self.store, cid, {'actual_usd': 0})
        self.assertCode(
            'resolution_exceeds_reservation', usage.resolve_unknown, self.store, cid, self.body(actual_usd='0.31')
        )
        usage.resolve_unknown(self.store, cid, self.body())
        self.assertCode('resolution_exists', usage.resolve_unknown, self.store, cid, self.body())
        done = self.reserve()
        usage.dispatch(self.store, self.config(), done)
        usage.settle(self.store, done, {'input_tokens': 10, 'output_tokens': 10}, 'req')
        self.assertCode('not_unknown_cost', usage.resolve_unknown, self.store, done, self.body())
        self.assertCode('unknown_call', usage.resolve_unknown, self.store, 'call-missing', self.body())

    def test_cli_records_resolution(self):
        import io
        import sys
        from contextlib import redirect_stdout
        from unittest.mock import patch
        from pilot import cli

        cid = self.unknown()
        argv = [
            'pilot',
            '--state',
            str(self.store.state),
            'resolve-unknown',
            cid,
            '--actual-usd',
            '0',
            '--evidence',
            '콘솔 청구 0건 확인(합성 시험 근거입니다)',
            '--operator',
            'admin',
            '--reason',
            '청구 없음 확인',
        ]
        out = io.StringIO()
        with patch.object(sys, 'argv', argv), redirect_stdout(out):
            cli.main()
        self.assertEqual(json.loads(out.getvalue())['state'], 'resolved_by_admin')
